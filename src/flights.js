// Vigilancia de aviones militares cerca de Cuba.
// Fuente: OpenSky Network (gratis, API REST pública).
//   - Sin credenciales (anónimo): 400 créditos/día; cada consulta de la zona
//     de Cuba (187 grados²) cuesta 3 créditos. A 1 consulta cada 15 min son
//     96 consultas/día = 288 créditos/día, dentro del límite, PERO la cuota
//     anónima es por IP y en GitHub Actions la IP de salida es compartida:
//     puede dar 429 aunque el límite propio no se haya agotado.
//   - Con cuenta gratuita de OpenSky (OAuth2 client credentials):
//     4.000 créditos/día por cuenta. Recomendado para el despliegue.
//     Variables: OPENSKY_CLIENT_ID y OPENSKY_CLIENT_SECRET.
//   - FlightRadar24 no tiene API gratuita y ADS-B Exchange no tiene plan
//     gratuito (su API Community cuesta 10 USD/mes); por eso no se usan.
// Detección: solo por indicativo (callsign) militar conocido. OpenSky no
// marca qué avión es militar y su endpoint de metadatos de aeronave ya no
// existe (410 Gone, comprobado 2026-12-31), así que el tipo de aeronave no
// se puede conocer desde la API: el aviso lo dice y deja el enlace de
// seguimiento (ADS-B Exchange Globe, visor público sin clave).
// Límites honestos: solo se ven los aviones militares que transmiten ADS-B
// con indicativo militar; los que llevan el transpondedor apagado o usan
// indicativo civil no aparecen. No es un radar: es ADS-B crowdsourcing.
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const FLIGHTS_SEEN_PATH = path.join(ROOT, 'data', 'seen-flights.json');

const OPENSKY_STATES = 'https://opensky-network.org/api/states/all';
const OPENSKY_TOKEN_URL = 'https://opensky-network.org/api/auth/token';

let cachedToken = null; // { token, expiresAt }

async function getToken(clientId, clientSecret) {
  if (cachedToken && Date.now() < cachedToken.expiresAt) return cachedToken.token;
  const body = new URLSearchParams({
    grant_type: 'client_credentials',
    client_id: clientId,
    client_secret: clientSecret,
  });
  const res = await fetch(OPENSKY_TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body,
    signal: AbortSignal.timeout(20000),
  });
  if (!res.ok) throw new Error(`OpenSky auth HTTP ${res.status}`);
  const data = await res.json();
  if (!data.access_token) throw new Error('OpenSky auth sin access_token');
  cachedToken = {
    token: data.access_token,
    expiresAt: Date.now() + (Math.min(data.expires_in || 1800, 1800) - 60) * 1000,
  };
  return cachedToken.token;
}

async function fetchStates(bbox, env) {
  const q = new URLSearchParams({
    lamin: String(bbox.lamin),
    lamax: String(bbox.lamax),
    lomin: String(bbox.lomin),
    lomax: String(bbox.lomax),
    extended: '1',
  });
  const headers = { 'User-Agent': 'BaseInformativaBot/1.0' };
  if (env.OPENSKY_CLIENT_ID && env.OPENSKY_CLIENT_SECRET) {
    headers.Authorization = `Bearer ${await getToken(env.OPENSKY_CLIENT_ID, env.OPENSKY_CLIENT_SECRET)}`;
  }
  const res = await fetch(`${OPENSKY_STATES}?${q}`, {
    headers,
    signal: AbortSignal.timeout(30000),
  });
  if (res.status === 429) {
    return { states: [], error: 'OpenSky 429: cuota diaria agotada (crea la cuenta gratuita de OpenSky y pon OPENSKY_CLIENT_ID/OPENSKY_CLIENT_SECRET, o espera al día siguiente)' };
  }
  if (!res.ok) return { states: [], error: `OpenSky HTTP ${res.status}` };
  const data = await res.json();
  return { states: data.states || [], error: null };
}

function isMilitaryCallsign(callsign, prefixes) {
  const cs = (callsign || '').trim().toUpperCase();
  if (!cs) return false;
  return (prefixes || []).some((p) => cs.startsWith(String(p).toUpperCase()));
}

// Vector de estado OpenSky (índices documentados en la API):
// 0 icao24, 1 callsign, 2 origin_country, 3 time_position, 4 last_contact,
// 5 longitude, 6 latitude, 7 baro_altitude (m), 8 on_ground, 9 velocity (m/s),
// 10 true_track, 11 vertical_rate, 12 sensors, 13 geo_altitude (m),
// 14 squawk, 15 spi, 16 position_source, 17 category (con extended=1).
function toFlight(state) {
  const f = {
    icao24: String(state[0] || '').toLowerCase(),
    callsign: String(state[1] || '').trim(),
    originCountry: state[2] || '',
    lon: state[5],
    lat: state[6],
    altFt: state[7] != null ? Math.round(state[7] * 3.28084) : (state[13] != null ? Math.round(state[13] * 3.28084) : null),
    speedKt: state[9] != null ? Math.round(state[9] * 1.94384) : null,
    track: state[10] != null ? Math.round(state[10]) : null,
    squawk: state[14] || null,
    onGround: !!state[8],
    category: state.length > 17 ? state[17] : null,
    lastContact: state[4] || null,
  };
  f.trackUrl = `https://globe.adsbexchange.com/?icao=${f.icao24}`;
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

function pruneFlightSeen(seen, hours) {
  const cutoff = Date.now() - hours * 3600 * 1000;
  for (const k of Object.keys(seen)) {
    if (!seen[k] || !seen[k].lastSeen || seen[k].lastSeen < cutoff) delete seen[k];
  }
  return seen;
}

// Revisa la zona y devuelve { fresh, total, error }.
// fresh: aviones militares detectados por primera vez (no avisados antes).
// seen: mapa icao24 -> { firstSeen, lastSeen, callsign }; el llamador lo
// guarda (salvo en dry-run). Un avión que sigue en la zona no se vuelve a
// avisar; si desaparece más de alertOnceHours, puede volver a avisar.
async function checkFlights(flightsCfg, env, seen) {
  const { states, error } = await fetchStates(flightsCfg.bbox, env);
  if (error) return { fresh: [], total: 0, error };
  const now = Date.now();
  const fresh = [];
  for (const st of states) {
    const f = toFlight(st);
    if (!f.icao24 || f.lat == null || f.lon == null) continue;
    if (f.onGround) continue; // en tierra (p. ej. aparcado en Miami) no es "acercándose"
    if (!isMilitaryCallsign(f.callsign, flightsCfg.callsignPrefixes)) continue;
    if (seen[f.icao24]) {
      seen[f.icao24].lastSeen = now;
      seen[f.icao24].callsign = f.callsign;
      continue;
    }
    seen[f.icao24] = { firstSeen: now, lastSeen: now, callsign: f.callsign };
    fresh.push(f);
  }
  return { fresh, total: states.length, error: null };
}

module.exports = { checkFlights, loadFlightSeen, saveFlightSeen, pruneFlightSeen, isMilitaryCallsign, toFlight };
