// Base Informativa — bot de Discord.
// Solo publica comunicados oficiales sobre Cuba desde la allowlist de config/sources.json.
// Uso:
//   node src/index.js                        -> modo normal (se conecta a Discord, revisa cada POLL_INTERVAL_MINUTES)
//   node src/index.js --dry-run --once      -> prueba: revisa las fuentes e imprime lo que publicaría, sin tocar Discord
//   node src/index.js --dry-run --once --limit 3 -> prueba mostrando hasta 3 por fuente
//   node src/index.js --once                -> un solo ciclo real y sale
//   node src/index.js --backfill 3          -> en la primera ejecución, publica hasta 3 recientes por fuente (luego sigue normal)
//   node src/index.js --backfill 150 --since 2026-12-28 -> backfill del 28-12-2026 en adelante (solo ítems con fecha en esa ventana)
const fs = require('fs');
const path = require('path');
const { Client, GatewayIntentBits } = require('discord.js');
const { fetchSource, fetchSitemap } = require('./poller');
const { passesFilter, isUrgent } = require('./filter');
const store = require('./store');
const { checkFlights, loadFlightSeen, saveFlightSeen, pruneFlightSeen } = require('./flights');
const { postItem, postFlight, CHANNEL_LABELS, sleep } = require('./poster');

const ROOT = path.join(__dirname, '..');
const SOURCES_PATH = path.join(ROOT, 'config', 'sources.json');
const ENV_PATH = path.join(ROOT, '.env');

function log(msg) {
  console.log(`[${new Date().toISOString()}] ${msg}`);
}

// Variables de entorno conocidas. El .env es lo primero; las variables del
// entorno del proceso (GitHub Actions, systemd, Docker...) tienen prioridad,
// para poder desplegar sin escribir un .env con el token.
const ENV_KEYS = [
  'DISCORD_TOKEN',
  'GUILD_ID',
  'CHANNEL_COMUNICADOS_CUBA',
  'CHANNEL_EEUU_CUBA',
  'CHANNEL_PRENSA',
  'CHANNEL_ALERTAS',
  'CHANNEL_VUELOS_MILITARES',
  'POLL_INTERVAL_MINUTES',
  'MAX_ITEMS_PER_SOURCE',
  'DRY_RUN',
  'OPENSKY_CLIENT_ID',
  'OPENSKY_CLIENT_SECRET',
];
function loadEnv() {
  const env = {};
  if (fs.existsSync(ENV_PATH)) {
    for (const line of fs.readFileSync(ENV_PATH, 'utf8').split('\n')) {
      const t = line.trim();
      if (!t || t.startsWith('#')) continue;
      const i = t.indexOf('=');
      if (i > 0) env[t.slice(0, i).trim()] = t.slice(i + 1).trim().replace(/^['"]|['"]$/g, '');
    }
  }
  for (const k of ENV_KEYS) {
    if (process.env[k] !== undefined && process.env[k] !== '') env[k] = process.env[k];
  }
  return env;
}

function parseArgs(argv) {
  const a = { dryRun: false, once: false, limit: null, backfill: null, since: null, sinceDate: null, help: false };
  for (let i = 0; i < argv.length; i++) {
    const v = argv[i];
    if (v === '--dry-run') a.dryRun = true;
    else if (v === '--once') a.once = true;
    else if (v === '--limit') a.limit = parseInt(argv[++i], 10) || null;
    else if (v === '--backfill') a.backfill = parseInt(argv[++i], 10) || null;
    else if (v === '--since') a.since = argv[++i] || null;
    else if (v === '--help' || v === '-h') a.help = true;
  }
  if (process.env.DRY_RUN === 'true') a.dryRun = true;
  if (a.since) {
    const d = new Date(`${a.since}T00:00:00Z`);
    if (Number.isNaN(d.getTime())) {
      console.error(`--since inválido: "${a.since}". Usa el formato AAAA-MM-DD (ej.: --since 2026-12-28).`);
      process.exit(1);
    }
    a.sinceDate = d;
  }
  return a;
}

function loadConfig() {
  const cfg = JSON.parse(fs.readFileSync(SOURCES_PATH, 'utf8'));
  return cfg;
}

function channelIdFor(env, key) {
  const map = {
    'comunicados-cuba': env.CHANNEL_COMUNICADOS_CUBA,
    'eeuu-cuba': env.CHANNEL_EEUU_CUBA,
    'prensa-verificada': env.CHANNEL_PRENSA,
    alertas: env.CHANNEL_ALERTAS,
    'vuelos-militares': env.CHANNEL_VUELOS_MILITARES,
  };
  return map[key] || null;
}

async function pollCycle({ cfg, env, args, client, seen }) {
  const maxPerSource = parseInt(env.MAX_ITEMS_PER_SOURCE || '5', 10);
  const results = [];
  for (const source of cfg.sources) {
    if (!source.enabled) { log(`  · ${source.name}: desactivada en sources.json, se salta`); continue; }
    if (source.type !== 'rss' && source.type !== 'sitemap') { log(`  · ${source.name}: método ${source.type} desactivado, se salta`); continue; }
    const { items, error } = source.type === 'sitemap' ? await fetchSitemap(source) : await fetchSource(source);
    if (error) {
      log(`  ✗ ${source.name}: ERROR al leer el feed: ${error}`);
      results.push({ source, fetched: 0, kept: [], error });
      continue;
    }
    log(`  · ${source.name}: ${items.length} ítems en el feed`);
    // De más antiguo a más reciente, para publicar en orden cronológico.
    const sorted = [...items].sort((x, y) => new Date(x.pubDate || 0) - new Date(y.pubDate || 0));
    const kept = [];
    for (const item of sorted) {
      const key = store.keyOf(item);
      if (!key) continue;
      if (seen[key]) continue; // ya publicado
      // Ventana de backfill: con --since solo pasan los ítems con fecha
      // dentro de la ventana; sin fecha no se puede comprobar y se descartan.
      if (args.sinceDate) {
        const t = item.pubDate ? new Date(item.pubDate).getTime() : NaN;
        if (Number.isNaN(t) || t < args.sinceDate.getTime()) continue;
      }
      const f = passesFilter(item, source, cfg.keywords);
      if (!f.pass) continue;
      kept.push({ item, key, urgent: isUrgent(item, cfg.keywords) });
    }
    results.push({ source, fetched: items.length, kept, error: null });
  }
  return results;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.help) {
    console.log('Uso: node src/index.js [--dry-run] [--once] [--limit N] [--backfill N] [--since AAAA-MM-DD]');
    console.log('  --dry-run   No se conecta a Discord; imprime lo que publicaría.');
    console.log('  --once      Un solo ciclo y sale (útil con --dry-run o para probar).');
    console.log('  --limit N   En dry-run, muestra hasta N ítems por fuente.');
    console.log('  --backfill N En la primera ejecución real, publica hasta N recientes por fuente.');
    console.log('  --since F   Solo ítems con fecha >= F (AAAA-MM-DD). Para backfills con fecha.');
    return;
  }
  const env = loadEnv();
  const cfg = loadConfig();
  const intervalMin = parseInt(env.POLL_INTERVAL_MINUTES || '15', 10);
  const isFirstRun = Object.keys(store.load()).length === 0;

  let client = null;
  if (!args.dryRun) {
    const missing = [];
    if (!env.DISCORD_TOKEN) missing.push('DISCORD_TOKEN');
    if (!env.GUILD_ID) missing.push('GUILD_ID');
    for (const ch of ['comunicados-cuba', 'eeuu-cuba', 'prensa-verificada', 'alertas']) {
      if (!channelIdFor(env, ch)) missing.push(`canal ${ch}`);
    }
    if (missing.length) {
      console.error(`Faltan variables en .env: ${missing.join(', ')}. Copia .env.example a .env y rellénalo.`);
      process.exit(1);
    }
    client = new Client({ intents: [GatewayIntentBits.Guilds] });
    client.once('ready', () => log(`Conectado a Discord como ${client.user.tag}. Servidor: ${env.GUILD_ID}`));
    await client.login(env.DISCORD_TOKEN);
  } else {
    log('MODO DRY-RUN: no se conecta a Discord. Solo se revisan las fuentes.');
  }

  let cycle = 0;
  for (;;) {
    cycle += 1;
    log(`--- Ciclo ${cycle} (${args.dryRun ? 'dry-run' : 'real'}) ---`);
    let seen = store.load();
    seen = store.prune(seen);
    const results = await pollCycle({ cfg, env, args, client, seen });

    // Primera ejecución real: sembrar sin publicar (salvo --backfill).
    const seeding = !args.dryRun && isFirstRun && cycle === 1 && args.backfill === null;
    let posted = 0;
    let shown = 0;
    if (seeding) {
      let n = 0;
      for (const r of results) for (const k of r.kept) { seen[k.key] = new Date().toISOString(); n += 1; }
      store.save(seen);
      log(`Primera ejecución: ${n} ítems actuales marcados como vistos SIN publicar (para no inundar los canales). Los próximos comunicados sí se publicarán. Usa --backfill N si quieres publicar algunos recientes.`);
    } else {
      for (const r of results) {
        if (r.error || !r.kept.length) continue;
        let toPost = r.kept;
        if (args.backfill !== null && cycle === 1 && !args.dryRun) toPost = toPost.slice(-args.backfill);
        else if (!args.dryRun) toPost = toPost.slice(0, maxPerSource);
        else if (args.limit) toPost = toPost.slice(0, args.limit);
        for (const { item, key, urgent } of toPost) {
          const label = CHANNEL_LABELS[r.source.channel] || r.source.channel;
          if (args.dryRun) {
            shown += 1;
            const when = item.pubDate ? ` [${new Date(item.pubDate).toISOString().slice(0, 16).replace('T', ' ')} UTC]` : '';
            console.log(`  [PUBLICARÍA] #${label} <- ${r.source.name}: "${item.title}"${when}`);
            console.log(`             enlace: ${item.link}`);
            if (urgent) console.log('             🚨 URGENTE -> también a #Alertas');
          } else {
            try {
              await postItem(client, channelIdFor(env, r.source.channel), item, r.source, { urgent });
              if (urgent) {
                await sleep(500);
                await postItem(client, channelIdFor(env, 'alertas'), item, r.source, { urgent: true });
              }
              log(`  ✓ Publicado en #${label}: "${item.title}"${urgent ? ' (+ #Alertas)' : ''}`);
              posted += 1;
            } catch (err) {
              log(`  ✗ Error publicando "${item.title}": ${err.message}`);
              continue; // no se marca como visto: se reintentará en el próximo ciclo
            }
          }
          seen[key] = new Date().toISOString();
          if (!args.dryRun) await sleep(800);
        }
      }
      if (!args.dryRun) store.save(seen);
    }

    // Vuelos militares cerca de Cuba (OpenSky), en cada ciclo.
    if (cfg.flights && cfg.flights.enabled) {
      const flightChannel = channelIdFor(env, 'vuelos-militares');
      if (!flightChannel) {
        log('  · Vuelos militares: sin canal CHANNEL_VUELOS_MILITARES configurado; se salta (crea #vuelos-militares y pon su ID en .env).');
      } else {
        try {
          const fseen = pruneFlightSeen(loadFlightSeen(), cfg.flights.alertOnceHours || 24);
          const fr = await checkFlights(cfg.flights, env, fseen);
          if (fr.error) {
            log(`  ✗ Vuelos militares: ${fr.error}`);
          } else {
            log(`  · Vuelos militares: ${fr.total} aviones en la zona, ${fr.fresh.length} militares nuevos`);
            for (const f of fr.fresh) {
              if (args.dryRun) {
                console.log(`  [AVIÓN MILITAR] #Vuelos militares <- ${f.callsign || f.icao24.toUpperCase()} (${f.originCountry || 'origen ?'}) alt ${f.altFt != null ? f.altFt + ' ft' : '—'} vel ${f.speedKt != null ? f.speedKt + ' kt' : '—'} pos ${Number(f.lat).toFixed(2)}, ${Number(f.lon).toFixed(2)}`);
                console.log(`             seguimiento: ${f.trackUrl}`);
              } else {
                try {
                  await postFlight(client, flightChannel, f);
                  log(`  ✓ Avión militar publicado en #Vuelos militares: ${f.callsign || f.icao24}`);
                  posted += 1;
                } catch (err) {
                  log(`  ✗ Error publicando avión ${f.callsign || f.icao24}: ${err.message}`);
                  delete fseen[f.icao24]; // se reintentará en el próximo ciclo
                }
              }
            }
            if (!args.dryRun) saveFlightSeen(fseen);
          }
        } catch (err) {
          log(`  ✗ Vuelos militares: error inesperado: ${err.message}`);
        }
      }
    }

    log(`Ciclo ${cycle} terminado: ${args.dryRun ? `ítems que se publicarían: ${shown}` : `publicados: ${posted}`}.`);

    if (args.once || args.dryRun) break;
    log(`Esperando ${intervalMin} minutos hasta el próximo ciclo...`);
    await sleep(intervalMin * 60 * 1000);
  }

  if (client) await client.destroy();
  log('Fin.');
}

main().catch((err) => { console.error('Error fatal:', err); process.exit(1); });
