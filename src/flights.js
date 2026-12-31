// Vigilancia de aviones militares cerca de Cuba.
// Fuente: adsb.lol (https://api.adsb.lol/v2/mil), gratis, sin clave.
//   - Devuelve SOLO aviones militares del mundo que transmiten ADS-B, con
//     tipo de aeronave (t, p. ej. K35R, C17), indicativo (flight), matrícula
//     (r), hex ICAO24, lat/lon, altitud (alt_baro, pies), velocidad (gs,
//     nudos) y rumbo (track). Por eso detecta militares SIN indicativo:
//     el propio endpoint ya solo lista militares, no hace falta el
//     indicativo para saber que lo es.
//   - La lista de prefijos de indicativo de sources.json
//     (flights.callsignPrefixes) queda como referencia secundaria: se
//     guarda en el registro del avión, pero NO es el criterio de
//     detección. Un avión militar sin indicativo también se detecta.
//   - OpenSky se ELIMINÓ como fuente el 2026-12-31: no veía los KC-135R
//     que FlightRadar24 sí mostraba cerca de Moa (0 militares en la zona
//     mientras FR24 veía 2 KC-135R), no da el tipo de aeronave (su
//     endpoint de metadatos ya no existe, 410 Gone) y su cuota anónima
//     fallaba desde GitHub Actions (429). adsb.lol ve más militares y da
//     el tipo; aun así NO lo ve todo: los 2 KC-135R de Moa del 2026-12-31
//     tampoco aparecían en adsb.lol /v2/mil (solo FR24 los veía), porque
//     cada red ADS-B depende de sus propios receptores en la zona. Por
//     eso el bot acepta además avistamientos manuales (ver index.js,
//     MANUAL_FLIGHTS) para lo que solo se ve en FR24.
//   - LÍMITES HONESTOS: solo se ven los aviones militares que transmiten
//     ADS-B y que la red de adsb.lol capta. Con el transpondedor apagado
//     no se ve en ninguna fuente gratuita (el bot lo registra cuando
//     desaparece y cuando vuelve; ver abajo). FR24 no tiene API gratuita
//     y ADS-B Exchange no tiene plan gratuito (Community 10 USD/mes).
//     No es un radar: es ADS-B crowdsourcing.
//
// ZONA: 200 millas náuticas (~370 km) desde la COSTA de Cuba, no desde un
// rectángulo: se calcula la distancia al punto más cercano de una lista de
// puntos de la costa (CUBA_COAST_POINTS). Así un avión al norte de Cuba,
// cerca de Florida, cuenta si está a menos de 200 mn de la costa aunque
// quede fuera del bbox antiguo, y uno al este, cerca de Haití, también.
//
// ANTI-SPAM Y REGISTRO DEL TRANSPONDEDOR (estado en data/seen-flights.json):
//   - Cada avión detectado se publica UNA SOLA VEZ, en UN SOLO mensaje.
//   - Si desaparece: NO se avisa de inmediato. Se marca "gone-pending" y
//     solo si falta en 2 revisiones seguidas (~10 min con el ciclo de
//     5 min) se publica «apagó el transpondedor», con su ÚLTIMA UBICACIÓN
//     conocida (lat/lon, altitud, velocidad, rumbo y hora de la última
//     vista). Así un fallo puntual del feed no genera una falsa alarma.
//   - Si reaparece tras haber sido anunciado como apagado: se publica
//     «encendió el transpondedor», con la ubicación donde reapareció.
//     Esto SUSTITUYE la regla anterior de «reaviso solo si desaparece
//     más de 24 h»: la reaparición siempre se avisa con su mensaje
//     propio, y la desaparición también.
//   - Un avión que falta 1 sola revisión y vuelve no genera ningún
//     mensaje (se entiende que fue un fallo puntual del feed).
//   - Los registros de aviones apagados se guardan 7 días
//     (stateRetentionHours, 168 h) para detectar su reaparición; después
//     se podan y una vuelta posterior contaría como detección nueva.
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const FLIGHTS_SEEN_PATH = path.join(ROOT, 'data', 'seen-flights.json');

const ADSB_LOL_MIL = 'https://api.adsb.lol/v2/mil';

// Puntos de la costa de Cuba (lat, lon), en orden: punta oeste, costa
// norte de oeste a este, punta este (Maisí) y costa sur de este a oeste,
// más la Isla de la Juventud. Suficientes para que la distancia a la
// costa sea una buena aproximación del radio de 200 mn.
const CUBA_COAST_POINTS = [
  [21.86, -84.95], // Cabo San Antonio (punta oeste)
  [21.82, -84.50], // María la Gorda (costa sur, Pinar del Río)
  [22.90, -83.15], // Bahía Honda (norte)
  [23.14, -82.36], // La Habana
  [23.14, -81.28], // Varadero
  [22.52, -78.45], // Cayo Coco (norte)
  [21.54, -77.26], // Nuevitas
  [21.11, -76.13], // Gibara / Holguín
  [20.65, -74.95], // Moa
  [20.35, -74.50], // Baracoa
  [20.24, -74.13], // Punta Maisí (punta este)
  [19.97, -75.85], // Santiago de Cuba (sur)
  [20.34, -77.12], // Manzanillo
  [21.80, -79.98], // Trinidad (sur)
  [22.15, -80.45], // Cienfuegos
  [21.60, -82.90], // Isla de la Juventud (sur)
  [22.68, -82.29], // Batabanó
];

const EARTH_RADIUS_NM = 3440.065;

// Nombres de modelo por código de tipo ICAO (adsb.lol, campo "t").
// Solo los tipos habituales cerca de Cuba/Caribe y los de la lista de
// fotos (assets/flights/). Un código sin entrada aquí se muestra como
// "Tipo <código>"; sin código, "Avión militar".
const MODEL_NAMES = {
  K35R: 'KC-135R Stratotanker',
  C17: 'C-17 Globemaster III',
  C130: 'C-130 Hercules',
  C30J: 'C-130J Super Hercules',
  C27J: 'C-27J Spartan',
  C295: 'C-295',
  P8: 'P-8A Poseidon',
  RQ4: 'RQ-4 Global Hawk',
  RC135: 'RC-135 Rivet Joint',
  U2: 'U-2 Dragon Lady',
  E3: 'E-3 Sentry (AWACS)',
  E6: 'E-6B Mercury',
  KC46: 'KC-46 Pegasus',
  E4: 'E-4B Nightwatch',
  Q9: 'MQ-9 Reaper',
  B350: 'Beechcraft King Air 350',
  TUCR: 'A-29 Super Tucano',
};

function modelName(typeCode) {
  const t = (typeCode || '').trim().toUpperCase();
  if (!t) return 'Avión militar';
  return MODEL_NAMES[t] || `Tipo ${t}`;
}

function haversineNm(lat1, lon1, lat2, lon2) {
  const p = Math.PI / 180;
  const a = Math.sin((lat2 - lat1) * p / 2) ** 2
    + Math.cos(lat1 * p) * Math.cos(lat2 * p) * Math.sin((lon2 - lon1) * p / 2) ** 2;
  return 2 * EARTH_RADIUS_NM * Math.asin(Math.sqrt(a));
}

// Distancia en millas náuticas al punto más cercano de la costa de Cuba.
function distToCoastNm(lat, lon) {
  let best = Infinity;
  let bestPoint = null;
  for (const [clat, clon] of CUBA_COAST_POINTS) {
    const d = haversineNm(lat, lon, clat, clon);
    if (d < best) { best = d; bestPoint = [clat, clon]; }
  }
  return { nm: best, point: bestPoint };
}

async function fetchMilitary() {
  const res = await fetch(ADSB_LOL_MIL, {
    headers: { 'User-Agent': 'BaseInformativaBot/1.0' },
    signal: AbortSignal.timeout(20000),
  });
  if (!res.ok) return { aircraft: [], error: `adsb.lol HTTP ${res.status}` };
  const data = await res.json();
  if (!Array.isArray(data.ac)) return { aircraft: [], error: 'adsb.lol: respuesta sin lista de aviones (ac)' };
  return { aircraft: data.ac, error: null };
}

// Comprobación secundaria: ¿el indicativo coincide con un prefijo militar
// conocido de sources.json? Solo informativa; la detección NO depende de
// esto (adsb.lol /v2/mil ya solo devuelve militares).
function isMilitaryCallsign(callsign, prefixes) {
  const cs = (callsign || '').trim().toUpperCase();
  if (!cs) return false;
  return (prefixes || []).some((p) => cs.startsWith(String(p).toUpperCase()));
}

// Un avión de adsb.lol (campos: hex, flight, r, t, lat, lon, alt_baro,
// alt_geom, gs, track, squawk) → objeto de vuelo del bot. La distancia a
// la costa y el tiempo estimado hasta ella se calculan aquí.
function toFlight(ac, radiusNm) {
  const f = {
    icao24: String(ac.hex || '').toLowerCase(),
    callsign: String(ac.flight || '').trim(),
    registration: String(ac.r || '').trim() || null,
    type: String(ac.t || '').trim().toUpperCase() || null,
    lat: ac.lat != null ? Number(ac.lat) : null,
    lon: ac.lon != null ? Number(ac.lon) : null,
    altFt: ac.alt_baro != null ? Math.round(ac.alt_baro)
      : (ac.alt_geom != null ? Math.round(ac.alt_geom) : null),
    speedKt: ac.gs != null ? Math.round(ac.gs) : null,
    track: ac.track != null ? Math.round(ac.track) : null,
    squawk: ac.squawk || null,
    source: 'adsb.lol',
  };
  f.model = modelName(f.type);
  if (f.lat != null && f.lon != null) {
    const d = distToCoastNm(f.lat, f.lon);
    f.distNm = Math.round(d.nm * 10) / 10;
    f.coastPoint = d.point;
  } else {
    f.distNm = null;
    f.coastPoint = null;
  }
  // Tiempo estimado hasta la costa a la velocidad actual, en línea recta
  // (sin tener en cuenta el rumbo: es una estimación, no una predicción).
  f.etaMin = (f.distNm != null && f.speedKt > 0)
    ? Math.round((f.distNm / f.speedKt) * 60)
    : null;
  return f;
}

function loadFlightSeen() {
  try {
    const raw = fs.readFileSync(FLIGHTS_SEEN_PATH, 'utf8');
    const data = JSON.parse(raw);
    return data && typeof data === 'object' ? data : {};
  } catch {
    return {};
  }
}

function saveFlightSeen(seen) {
  fs.mkdirSync(path.dirname(FLIGHTS_SEEN_PATH), { recursive: true });
  fs.writeFileSync(FLIGHTS_SEEN_PATH, JSON.stringify(seen, null, 2));
}

// Poda los registros cuya última vista es más antigua que `hours` horas
// (por defecto 168 h = 7 días): pasado ese tiempo, una reaparición contaría
// como detección nueva en vez de «encendió el transpondedor».
function pruneFlightSeen(seen, hours) {
  const cutoff = Date.now() - (hours || 168) * 3600 * 1000;
  for (const k of Object.keys(seen)) {
    if (!seen[k] || !seen[k].lastSeen || seen[k].lastSeen < cutoff) delete seen[k];
  }
  return seen;
}

// Foto instantánea de un vuelo para guardar como "última vista conocida".
function snapshot(f) {
  return {
    callsign: f.callsign || '',
    registration: f.registration || null,
    type: f.type || null,
    model: f.model || modelName(f.type),
    lat: f.lat,
    lon: f.lon,
    altFt: f.altFt,
    speedKt: f.speedKt,
    track: f.track,
    distNm: f.distNm,
    source: f.source || 'adsb.lol',
  };
}

// Vuelo para el mensaje de «apagó el transpondedor», con la última vista
// conocida guardada en el estado (sin posición no se puede publicar).
function lastKnownFlight(hex, prev, now) {
  if (prev.lat == null || prev.lon == null) return null;
  return {
    icao24: hex,
    callsign: prev.callsign || '',
    registration: prev.registration || null,
    type: prev.type || null,
    model: prev.model || modelName(prev.type),
    lat: prev.lat,
    lon: prev.lon,
    altFt: prev.altFt,
    speedKt: prev.speedKt,
    track: prev.track,
    distNm: prev.distNm,
    source: prev.source || 'adsb.lol',
    firstSeen: prev.firstSeen,
    lastSeen: prev.lastSeen,
    goneAt: now,
    timeInZoneMin: prev.firstSeen
      ? Math.max(0, Math.round((prev.lastSeen - prev.firstSeen) / 60000))
      : null,
  };
}

// Revisa la zona y devuelve { fresh, reappeared, gone, total, inZone, error }.
//   fresh: militares detectados por primera vez en la zona (aviso de detección).
//   reappeared: habían sido anunciados como apagados y volvieron a transmitir
//     (aviso «encendió el transpondedor»).
//   gone: confirmados apagados tras faltar en 2 revisiones seguidas (aviso
//     «apagó el transpondedor», con la última ubicación conocida).
//   total: militares en el mundo según adsb.lol; inZone: dentro de 200 mn.
// El llamador guarda `seen` (salvo en dry-run). Un avión que sigue en la
// zona no se vuelve a avisar; uno que falta 1 sola revisión y vuelve no
// genera ningún mensaje (fallo puntual del feed).
async function checkFlights(flightsCfg, seen) {
  const radiusNm = flightsCfg.radiusNm || 200;
  const { aircraft, error } = await fetchMilitary();
  if (error) return { fresh: [], reappeared: [], gone: [], total: 0, inZone: 0, error };
  const now = Date.now();
  const inZoneMap = new Map(); // icao24 -> vuelo
  for (const ac of aircraft) {
    const f = toFlight(ac, radiusNm);
    if (!f.icao24 || f.lat == null || f.lon == null) continue;
    // En tierra (altitud ~0) no es un avión "cerca de Cuba" en vuelo.
    if (f.altFt != null && f.altFt < 100) continue;
    if (f.distNm == null || f.distNm > radiusNm) continue;
    inZoneMap.set(f.icao24, f);
  }

  const fresh = [];
  const reappeared = [];
  for (const [hex, f] of inZoneMap) {
    const prev = seen[hex];
    if (!prev) {
      seen[hex] = {
        status: 'in-zone', firstSeen: now, lastSeen: now,
        goneAt: null, missedCycles: 0, ...snapshot(f),
      };
      fresh.push({ ...f, firstSeen: now, lastSeen: now, timeInZoneMin: 0 });
    } else if (prev.status === 'gone') {
      // Reapareció tras haber sido anunciado como apagado.
      const goneAt = prev.goneAt || prev.lastSeen;
      seen[hex] = {
        ...prev, status: 'in-zone', firstSeen: now, lastSeen: now,
        goneAt: null, missedCycles: 0, ...snapshot(f),
      };
      reappeared.push({ ...f, firstSeen: now, lastSeen: now, timeInZoneMin: 0, goneAt });
    } else {
      // Seguía en la zona, o faltó 1 revisión y volvió (fallo puntual del
      // feed): se actualiza la última vista sin avisar nada.
      seen[hex] = {
        ...prev, status: 'in-zone', missedCycles: 0, lastSeen: now, ...snapshot(f),
      };
    }
  }

  const gone = [];
  for (const hex of Object.keys(seen)) {
    if (inZoneMap.has(hex)) continue;
    const prev = seen[hex];
    // Registros viejos (formato anterior a adsb.lol, sin status): se tratan
    // como en zona; si ya no están, pasan a gone-pending sin avisar hasta
    // tener una última posición conocida.
    const status = prev.status || 'in-zone';
    if (status === 'gone') continue; // ya anunciado; en espera de reaparición
    if (status === 'gone-pending') {
      prev.missedCycles = (prev.missedCycles || 1) + 1;
      if (prev.missedCycles >= 2) {
        prev.status = 'gone';
        prev.goneAt = now;
        const g = lastKnownFlight(hex, prev, now);
        if (g) gone.push(g);
        // Sin última posición conocida no se puede publicar el aviso, pero
        // el avión queda marcado como apagado igualmente.
      }
    } else {
      prev.status = 'gone-pending';
      prev.missedCycles = 1;
    }
  }

  return { fresh, reappeared, gone, total: aircraft.length, inZone: inZoneMap.size, error: null };
}

module.exports = {
  checkFlights, loadFlightSeen, saveFlightSeen, pruneFlightSeen,
  isMilitaryCallsign, toFlight, modelName, distToCoastNm, CUBA_COAST_POINTS,
};
