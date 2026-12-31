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
const { fetchSource, fetchSitemap, fetchArticleText, SHORT_BODY_CHARS, MIN_BODY_CHARS } = require('./poller');
const { passesFilter, isUrgent, isAttack } = require('./filter');
const store = require('./store');
const { checkFlights, loadFlightSeen, saveFlightSeen, pruneFlightSeen, modelName, distToCoastNm } = require('./flights');
const { postItem, postFlight, buildMessageParts, renderFlight, CHANNEL_LABELS, sleep } = require('./poster');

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
  'CHANNEL_ALERTAS',
  'CHANNEL_VUELOS_MILITARES',
  'CHANNEL_ATAQUES',
  'CHANNEL_PRESIDENCIA_CUBA',
  'CHANNEL_MINREX',
  'CHANNEL_GRANMA',
  'CHANNEL_CUBADEBATE',
  'CHANNEL_CASA_BLANCA_NOTICIAS',
  'CHANNEL_CASA_BLANCA_ACCIONES',
  'CHANNEL_DEPARTAMENTO_ESTADO',
  'CHANNEL_EMBAJADA_HABANA',
  'CHANNEL_FAA',
  'CHANNEL_DVIDS',
  'CHANNEL_SOUTHCOM',
  'CHANNEL_TELEMUNDO51',
  'POLL_INTERVAL_MINUTES',
  'MAX_ITEMS_PER_SOURCE',
  'DRY_RUN',
  'MANUAL_FLIGHTS',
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
    'presidencia-cuba': env.CHANNEL_PRESIDENCIA_CUBA,
    'minrex': env.CHANNEL_MINREX,
    'granma': env.CHANNEL_GRANMA,
    'cubadebate': env.CHANNEL_CUBADEBATE,
    'casa-blanca-noticias': env.CHANNEL_CASA_BLANCA_NOTICIAS,
    'casa-blanca-acciones': env.CHANNEL_CASA_BLANCA_ACCIONES,
    'departamento-de-estado': env.CHANNEL_DEPARTAMENTO_ESTADO,
    'embajada-eeuu-habana': env.CHANNEL_EMBAJADA_HABANA,
    'faa': env.CHANNEL_FAA,
    'dvids': env.CHANNEL_DVIDS,
    'southcom': env.CHANNEL_SOUTHCOM,
    'telemundo-51': env.CHANNEL_TELEMUNDO51,
    'ataques-militares': env.CHANNEL_ATAQUES,
    alertas: env.CHANNEL_ALERTAS,
    'vuelos-militares': env.CHANNEL_VUELOS_MILITARES,
  };
  return map[key] || null;
}

// Completa el cuerpo de las noticias que lo traen corto o vacío en el feed:
// descarga la página del artículo y extrae su texto principal (poller.js).
// Los RSS oficiales suelen traer solo un extracto (200-700 caracteres);
// Telemundo 51 llega por sitemap y no trae descripción. Si la página aporta
// un texto más largo que el del feed, se usa el de la página; si no se puede
// leer nada útil, el ítem queda marcado para revisión y NO se publica vacío.
// Concurrencia limitada a 3 descargas a la vez para no saturar las fuentes.
async function ensureBodies(items, logFn) {
  const pending = items.filter((e) => !(e.item.body && e.item.body.length >= SHORT_BODY_CHARS));
  let idx = 0;
  async function worker() {
    while (idx < pending.length) {
      const entry = pending[idx++];
      const { text, error } = await fetchArticleText(entry.item.link);
      if (text && text.length > (entry.item.body || '').length) {
        entry.item.body = text;
        entry.item.summary = text.slice(0, 500);
      } else if (!entry.item.body) {
        entry.item.bodyError = error || 'sin texto';
      }
    }
  }
  await Promise.all([worker(), worker(), worker()]);
  const review = [];
  const ready = [];
  for (const e of items) {
    if ((e.item.body || '').trim().length >= MIN_BODY_CHARS) ready.push(e);
    else {
      review.push(e);
      logFn(`  ⚠ REVISIÓN (no se publica, queda pendiente): "${e.item.title}" — ${e.item.bodyError || 'sin texto legible en el feed ni en la página'} — ${e.item.link}`);
    }
  }
  return { ready, review };
}

// Canal de destino de un ítem: los ataques militares van a
// #ataques-militares como canal principal (los urgentes se copian además a
// #alertas, como siempre). Si el canal de ataques aún no está configurado
// (CHANNEL_ATAQUES vacío), el ítem cae en su canal de origen para no perderse.
function resolveDestination(env, source, item, keywords, logFn) {
  const attack = isAttack(item, keywords);
  if (!attack) return { key: source.channel, id: channelIdFor(env, source.channel), attack: false };
  const attackId = channelIdFor(env, 'ataques-militares');
  if (!attackId) {
    logFn(`  · Ataque sin canal configurado (CHANNEL_ATAQUES vacío): "${item.title}" va a #${CHANNEL_LABELS[source.channel] || source.channel} hasta que se cree #ataques-militares.`);
    return { key: source.channel, id: channelIdFor(env, source.channel), attack: true };
  }
  return { key: 'ataques-militares', id: attackId, attack: true };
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

// Un avistamiento manual (JSON del workflow_dispatch, MANUAL_FLIGHTS) →
// objeto de vuelo del bot. Campos: type (código, p. ej. K35R) o model,
// callsign, registration, hex, altFt, speedKt, track, lat, lon, distNm
// (si falta, se calcula a la costa de Cuba) y source (p. ej.
// "FlightRadar24"). Sin lat/lon no se puede publicar: devuelve null.
function manualToFlight(m) {
  if (!m || m.lat == null || m.lon == null) return null;
  const type = String(m.type || '').trim().toUpperCase() || null;
  const dist = distToCoastNm(Number(m.lat), Number(m.lon));
  const distNm = m.distNm != null ? Number(m.distNm) : Math.round(dist.nm * 10) / 10;
  const speedKt = m.speedKt != null ? Number(m.speedKt) : null;
  return {
    icao24: String(m.hex || '').toLowerCase() || null,
    callsign: String(m.callsign || '').trim(),
    registration: String(m.registration || '').trim() || null,
    type,
    model: String(m.model || '').trim() || modelName(type),
    lat: Number(m.lat),
    lon: Number(m.lon),
    altFt: m.altFt != null ? Number(m.altFt) : null,
    speedKt,
    track: m.track != null ? Number(m.track) : null,
    squawk: null,
    distNm,
    etaMin: (speedKt > 0) ? Math.round((distNm / speedKt) * 60) : null,
    source: String(m.source || 'FlightRadar24'),
    firstSeen: Date.now(),
    lastSeen: Date.now(),
    timeInZoneMin: null,
  };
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
    console.log('Formato de publicación: texto completo de la noticia escrito en el canal');
    console.log('(embed de solo texto, sin enlaces visibles) + botón «Verificar» que abre');
    console.log('la fuente original. Los ataques militares van a #ataques-militares');
    console.log('(CHANNEL_ATAQUES); los urgentes se copian además a #alertas.');
    console.log('MANUAL_FLIGHTS=\'[{"type":"K35R",...}]\'  Avistamientos manuales (JSON,');
    console.log('variable de entorno) para publicar como embeds en #vuelos-militares.');
    return;
  }
  const env = loadEnv();
  const cfg = loadConfig();
  const intervalMin = parseInt(env.POLL_INTERVAL_MINUTES || '5', 10);
  const maxPerSource = parseInt(env.MAX_ITEMS_PER_SOURCE || '5', 10);
  const isFirstRun = Object.keys(store.load()).length === 0;

  let client = null;
  if (!args.dryRun) {
    const missing = [];
    if (!env.DISCORD_TOKEN) missing.push('DISCORD_TOKEN');
    if (!env.GUILD_ID) missing.push('GUILD_ID');
    // Solo #alertas es imprescindible al arrancar: cada fuente tiene su
    // propio canal y, si alguno aún no está creado/configurado, sus ítems
    // fallan al publicar con un error claro y se reintentan en el próximo
    // ciclo; el resto de canales sigue funcionando.
    if (!channelIdFor(env, 'alertas')) missing.push('canal alertas');
    if (missing.length) {
      console.error(`Faltan variables en .env: ${missing.join(', ')}. Copia .env.example a .env y rellénalo.`);
      process.exit(1);
    }
    const unconfigured = [...new Set(cfg.sources.filter((s) => s.enabled).map((s) => s.channel))]
      .filter((ch) => !channelIdFor(env, ch));
    if (unconfigured.length) {
      log(`AVISO: canales sin configurar (sus ítems no se publicarán hasta crearlos y poner su ID): ${unconfigured.map((c) => `#${c}`).join(', ')}`);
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
      const destCounts = {};
      let reviewCount = 0;
      let attackCount = 0;
      let urgentCount = 0;
      for (const r of results) {
        if (r.error || !r.kept.length) continue;
        let toPost = r.kept;
        if (args.backfill !== null && cycle === 1 && !args.dryRun) toPost = toPost.slice(-args.backfill);
        else if (!args.dryRun) toPost = toPost.slice(0, maxPerSource);
        else if (args.limit) toPost = toPost.slice(0, args.limit);
        // Texto completo: completar los cuerpos cortos o vacíos con la
        // página del artículo antes de publicar (o de contar en dry-run).
        const { ready, review } = await ensureBodies(toPost, log);
        reviewCount += review.length;
        for (const { item, key, urgent: urgentFlag } of ready) {
          // La urgencia y el desvío a #ataques-militares se deciden con el
          // texto completo, no solo con el titular: un artículo cuyo titular
          // no dice «ataque» pero cuyo texto describe un bombardeo también
          // se desvía (y se copia a #alertas si es urgente).
          const urgent = urgentFlag || isUrgent(item, cfg.keywords);
          const dest = resolveDestination(env, r.source, item, cfg.keywords, log);
          if (urgent) urgentCount += 1;
          if (dest.attack) attackCount += 1;
          const label = CHANNEL_LABELS[dest.key] || dest.key;
          if (args.dryRun) {
            shown += 1;
            destCounts[dest.key] = (destCounts[dest.key] || 0) + 1;
            const when = item.pubDate ? ` [${new Date(item.pubDate).toISOString().slice(0, 16).replace('T', ' ')} UTC]` : '';
            const parts = buildMessageParts(item, r.source, { urgent, channelKey: dest.key });
            const chars = (item.body || '').length;
            console.log(`  [PUBLICARÍA] #${label} <- ${r.source.name}: "${item.title}"${when}`);
            console.log(`             texto: ${parts.length} mensaje(s) · ${chars} caracteres · botón Verificar (sin enlaces visibles)${urgent ? ' · 🚨 URGENTE -> también a #Alertas' : ''}${dest.attack ? ' · 🎯 ATAQUE' : ''}`);
          } else {
            try {
              const n = await postItem(client, dest.id, item, r.source, { urgent, channelKey: dest.key });
              if (urgent) {
                await sleep(500);
                await postItem(client, channelIdFor(env, 'alertas'), item, r.source, { urgent: true, channelKey: 'alertas' });
              }
              log(`  ✓ Publicado en #${label} (${n} mensaje(s)): "${item.title}"${urgent ? ' (+ #Alertas)' : ''}${dest.attack ? ' [ATAQUE]' : ''}`);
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
      if (args.dryRun) {
        const byChannel = Object.entries(destCounts).map(([k, v]) => `#${CHANNEL_LABELS[k] || k} ${v}`).join(', ');
        log(`Desglose dry-run: por canal: ${byChannel || '—'} · urgentes: ${urgentCount} · a #ataques-militares: ${attackCount} · en revisión (sin texto, no se publicarían): ${reviewCount}.`);
      }
    }

    // Vuelos militares cerca de Cuba (adsb.lol), en cada ciclo.
    if (cfg.flights && cfg.flights.enabled) {
      const flightChannel = channelIdFor(env, 'vuelos-militares');
      if (!flightChannel) {
        log('  · Vuelos militares: sin canal CHANNEL_VUELOS_MILITARES configurado; se salta (crea #vuelos-militares y pon su ID en .env).');
      } else {
        try {
          const fseen = pruneFlightSeen(loadFlightSeen(), cfg.flights.stateRetentionHours || 168);
          const fr = await checkFlights(cfg.flights, fseen);
          if (fr.error) {
            log(`  ✗ Vuelos militares: ${fr.error}`);
          } else {
            log(`  · Vuelos militares: ${fr.total} militares en el mundo según adsb.lol, ${fr.inZone} dentro de 200 mn de Cuba, ${fr.fresh.length} nuevos, ${fr.reappeared.length} reaparecidos (encendieron el transpondedor), ${fr.gone.length} apagados`);
            const events = [
              ...fr.fresh.map((f) => ({ flight: f, event: 'detected' })),
              ...fr.reappeared.map((f) => ({ flight: f, event: 'back' })),
              ...fr.gone.map((f) => ({ flight: f, event: 'gone' })),
            ];
            for (const { flight, event } of events) {
              if (args.dryRun) {
                console.log(renderFlight(flight, event));
              } else {
                try {
                  await postFlight(client, flightChannel, flight, event);
                  log(`  ✓ Avión militar publicado en #Vuelos militares (${event}): ${flight.model} ${flight.callsign || flight.icao24}`);
                  posted += 1;
                } catch (err) {
                  log(`  ✗ Error publicando avión ${flight.callsign || flight.icao24} (${event}): ${err.message}`);
                  // No se pierde el aviso: se revierte el estado para que el
                  // próximo ciclo lo reintente (nuevo, reaparecido o apagado).
                  if (event === 'detected') delete fseen[flight.icao24];
                  else if (event === 'back' && fseen[flight.icao24]) fseen[flight.icao24].status = 'gone';
                  else if (event === 'gone' && fseen[flight.icao24]) { fseen[flight.icao24].status = 'gone-pending'; fseen[flight.icao24].missedCycles = 1; }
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

    // Avistamientos manuales (workflow_dispatch: MANUAL_FLIGHTS, JSON).
    // Para publicar lo que solo se ve en FR24 (u otra fuente visual), con
    // el MISMO embed (con su PNG) que los detectados automáticamente.
    // NO toca el anti-duplicados de los automáticos: cada avistamiento
    // manual se publica tal cual, una vez por ejecución.
    if (env.MANUAL_FLIGHTS) {
      const flightChannel = channelIdFor(env, 'vuelos-militares');
      let manual = [];
      try {
        const parsed = JSON.parse(env.MANUAL_FLIGHTS);
        manual = Array.isArray(parsed) ? parsed : [];
      } catch (err) {
        log(`  ✗ MANUAL_FLIGHTS no es un JSON válido: ${err.message}`);
      }
      if (manual.length && !flightChannel) {
        log('  · Avistamientos manuales: sin canal CHANNEL_VUELOS_MILITARES configurado; se saltan.');
      } else for (const m of manual) {
        const flight = manualToFlight(m);
        if (!flight) { log(`  ✗ Avistamiento manual sin lat/lon: ${JSON.stringify(m).slice(0, 120)}`); continue; }
        if (args.dryRun) {
          console.log(renderFlight(flight, 'manual'));
        } else {
          try {
            await postFlight(client, flightChannel, flight, 'manual');
            log(`  ✓ Avistamiento manual publicado en #Vuelos militares: ${flight.model} ${flight.registration || flight.icao24}`);
            posted += 1;
          } catch (err) {
            log(`  ✗ Error publicando avistamiento manual ${flight.registration || flight.icao24}: ${err.message}`);
          }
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
