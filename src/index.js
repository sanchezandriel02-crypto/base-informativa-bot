// Base Informativa — bot de Discord.
// Solo publica comunicados oficiales sobre Cuba desde la allowlist de config/sources.json.
// Uso:
//   node src/index.js                        -> modo normal (se conecta a Discord, revisa cada POLL_INTERVAL_MINUTES)
//   node src/index.js --dry-run --once      -> prueba: revisa las fuentes e imprime lo que publicaría, sin tocar Discord
//   node src/index.js --dry-run --once --limit 3 -> prueba mostrando hasta 3 por fuente
//   node src/index.js --once                -> un solo ciclo real y sale
//   node src/index.js --backfill 3          -> en la primera ejecución, publica hasta 3 recientes por fuente (luego sigue normal)
//   node src/index.js --backfill 150 --since 2026-12-28 -> backfill del 28-12-2026 en adelante (solo ítems con fecha en esa ventana)
//   node src/index.js --once --republish presidencia-cuba,minrex,granma --since 2026-12-28 -> republicar UNA VEZ los ítems ya vistos de esas fuentes en su canal de origen (sin copiar a #ataques-militares ni #alertas, que ya los tienen)
const fs = require('fs');
const path = require('path');
const { Client, GatewayIntentBits } = require('discord.js');
const { fetchSource, fetchSitemap, fetchArticleText, SHORT_BODY_CHARS, MIN_BODY_CHARS } = require('./poller');
const { passesFilter, isUrgent, isRealAttack, isBroadAttack } = require('./filter');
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
  'REPUBLISH_SOURCES',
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
  const a = { dryRun: false, once: false, limit: null, backfill: null, since: null, sinceDate: null, republish: null, help: false };
  for (let i = 0; i < argv.length; i++) {
    const v = argv[i];
    if (v === '--dry-run') a.dryRun = true;
    else if (v === '--once') a.once = true;
    else if (v === '--limit') a.limit = parseInt(argv[++i], 10) || null;
    else if (v === '--backfill') a.backfill = parseInt(argv[++i], 10) || null;
    else if (v === '--since') a.since = argv[++i] || null;
    else if (v === '--republish') a.republish = argv[++i] || null;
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

// Destinos de un ítem (DOBLE RUTA): SIEMPRE su canal de origen y, SOLO si
// es una agresión militar física real (isRealAttack, definición estrecha
// por el titular), ADEMÁS una copia en #ataques-militares. Antes el ataque
// SUSTITUÍA al canal de origen: por eso 6 canales quedaron vacíos en el
// backfill 28-31 dic 2026 (todo lo de Presidencia, Granma, Cubadebate,
// Casa Blanca y SOUTHCOM/DVIDS que hablaba del ataque se fue solo a
// #ataques-militares y nunca llegó a su canal).
function resolveDestinations(env, source, item, keywords, logFn) {
  const dests = [{ key: source.channel, id: channelIdFor(env, source.channel), realAttack: false }];
  if (!isRealAttack(item, keywords)) return dests;
  const attackId = channelIdFor(env, 'ataques-militares');
  if (!attackId) {
    logFn(`  · Ataque real sin canal configurado (CHANNEL_ATAQUES vacío): "${item.title}" va solo a #${CHANNEL_LABELS[source.channel] || source.channel} hasta que se cree #ataques-militares.`);
    return dests;
  }
  dests.push({ key: 'ataques-militares', id: attackId, realAttack: true });
  return dests;
}

async function pollCycle({ cfg, env, args, client, seen }) {
  const maxPerSource = parseInt(env.MAX_ITEMS_PER_SOURCE || '5', 10);
  const republishIds = args.republishIds || new Set();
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
      // Republicación única: para las fuentes de la lista, los ítems ya
      // vistos vuelven a entrar (para publicarlos en su canal de origen,
      // donde nunca llegaron porque se desviaron a #ataques-militares); las
      // demás fuentes siguen saltando lo visto, como siempre.
      const republished = republishIds.has(source.id) && !!seen[key];
      if (seen[key] && !republished) continue; // ya publicado
      // Ventana de backfill: con --since solo pasan los ítems con fecha
      // dentro de la ventana; sin fecha no se puede comprobar y se descartan.
      if (args.sinceDate) {
        const t = item.pubDate ? new Date(item.pubDate).getTime() : NaN;
        if (Number.isNaN(t) || t < args.sinceDate.getTime()) continue;
      }
      const f = passesFilter(item, source, cfg.keywords);
      if (!f.pass) continue;
      kept.push({ item, key, urgent: isUrgent(item, cfg.keywords), republished });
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
    console.log('  --republish a,b  Republicar UNA VEZ los ítems ya vistos de esas fuentes (ids');
    console.log('              de config/sources.json) en su canal de origen. Sin copiar a');
    console.log('              #ataques-militares ni #alertas (esas copias ya existen de la');
    console.log('              publicación original). Usar con --since 2026-12-28 y --backfill 150.');
    console.log('Formato de publicación: texto completo de la noticia escrito en el canal');
    console.log('(embed de solo texto, sin enlaces visibles) + botón «Verificar» que abre');
    console.log('la fuente original. Cada ítem va a SU canal de origen; solo los ataques');
    console.log('reales llevan ADEMÁS una copia en #ataques-militares (CHANNEL_ATAQUES);');
    console.log('los urgentes se copian además a #alertas.');
    console.log('MANUAL_FLIGHTS=\'[{"type":"K35R",...}]\'  Avistamientos manuales (JSON,');
    console.log('variable de entorno) para publicar como embeds en #vuelos-militares.');
    return;
  }
  const env = loadEnv();
  const cfg = loadConfig();
  const intervalMin = parseInt(env.POLL_INTERVAL_MINUTES || '5', 10);
  const maxPerSource = parseInt(env.MAX_ITEMS_PER_SOURCE || '5', 10);
  const isFirstRun = Object.keys(store.load()).length === 0;
  // Republicación única: fuentes cuyos ítems ya vistos vuelven a entrar,
  // para publicarlos en su canal de origen (donde nunca llegaron). Se pasa
  // por --republish a,b,c o por la variable REPUBLISH_SOURCES (entrada
  // republish_sources del workflow). Vacía en los ciclos normales: sin ella
  // lo visto se salta como siempre, así que no hay riesgo de republicar dos
  // veces por accidente.
  const republishIds = new Set(
    (args.republish || env.REPUBLISH_SOURCES || '').split(',').map((s) => s.trim()).filter(Boolean),
  );
  args.republishIds = republishIds;
  if (republishIds.size) {
    log(`Republicación única activada para: ${[...republishIds].join(', ')} (solo los ítems ya vistos que en su día fueron SOLO a #ataques-militares; van a su canal de origen, sin copiar a #ataques-militares ni #alertas, que ya los tienen).`);
  }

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
      let republishCount = 0;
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
        for (const { item, key, urgent: urgentFlag, republished } of ready) {
          // En republicación, solo se republica lo que en su día fue SOLO a
          // #ataques-militares (regla ancha vieja) y nunca llegó a su canal
          // de origen. Lo ya visto que ya fue a su canal de origen (p. ej.
          // una noticia nueva publicada por un ciclo normal después del
          // backfill) se salta: republicarlo duplicaría en su canal.
          if (republished && !isBroadAttack(item, cfg.keywords)) {
            log(`  · Ya estaba en su canal de origen, no se republica: "${item.title}"`);
            continue;
          }
          // La urgencia se decide con el texto completo (título + cuerpo).
          // El ataque REAL se decide solo por el titular (isRealAttack):
          // el cuerpo de una reacción o un análisis también menciona el
          // ataque, y eso no lo convierte en alerta.
          const urgent = urgentFlag || isUrgent(item, cfg.keywords);
          // Doble ruta: origen siempre; copia en #ataques-militares solo si
          // es ataque real. En republicación, SOLO el origen: la copia de
          // #ataques-militares y la de #alertas ya existen de la publicación
          // original; volver a mandarlas duplicaría.
          let dests;
          if (republished) {
            dests = [{ key: r.source.channel, id: channelIdFor(env, r.source.channel), realAttack: false }];
          } else {
            dests = resolveDestinations(env, r.source, item, cfg.keywords, log);
          }
          const realAttack = !republished && dests.some((d) => d.key === 'ataques-militares');
          if (urgent) urgentCount += 1;
          if (realAttack) attackCount += 1;
          if (republished) republishCount += 1;
          const destLabel = dests.map((d) => `#${CHANNEL_LABELS[d.key] || d.key}`).join(' + ');
          if (args.dryRun) {
            shown += 1;
            for (const d of dests) destCounts[d.key] = (destCounts[d.key] || 0) + 1;
            if (urgent && !republished) destCounts.alertas = (destCounts.alertas || 0) + 1;
            const when = item.pubDate ? ` [${new Date(item.pubDate).toISOString().slice(0, 16).replace('T', ' ')} UTC]` : '';
            const parts = buildMessageParts(item, r.source, { urgent, channelKey: dests[0].key });
            const chars = (item.body || '').length;
            console.log(`  [PUBLICARÍA] ${destLabel} <- ${r.source.name}: "${item.title}"${when}`);
            console.log(`             texto: ${parts.length} mensaje(s) · ${chars} caracteres · botón Verificar (sin enlaces visibles)${urgent && !republished ? ' · 🚨 URGENTE -> también a #Alertas' : ''}${realAttack ? ' · 🎯 ATAQUE REAL' : ''}${republished ? ' · ♻ REPUBLICACIÓN (solo origen)' : ''}`);
          } else {
            try {
              let n = 0;
              for (const d of dests) {
                n += await postItem(client, d.id, item, r.source, { urgent, channelKey: d.key });
                await sleep(500);
              }
              if (urgent && !republished) {
                await postItem(client, channelIdFor(env, 'alertas'), item, r.source, { urgent: true, channelKey: 'alertas' });
              }
              log(`  ✓ Publicado en ${destLabel} (${n} mensaje(s)): "${item.title}"${urgent && !republished ? ' (+ #Alertas)' : ''}${realAttack ? ' [ATAQUE REAL]' : ''}${republished ? ' [REPUBLICACIÓN]' : ''}`);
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
        log(`Desglose dry-run: por canal: ${byChannel || '—'} · urgentes: ${urgentCount} · ataques reales: ${attackCount} (origen + copia en #ataques-militares) · solo a su canal de origen: ${shown - attackCount} (de ellos, republicados: ${republishCount}) · en revisión (sin texto, no se publicarían): ${reviewCount}.`);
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
