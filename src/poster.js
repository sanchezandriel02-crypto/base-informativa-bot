// Construcción y envío de los mensajes a Discord.
//
// FORMATO (a petición del usuario): la noticia se lee COMPLETA y escrita en
// el canal, sin enlaces visibles dentro del mensaje: ni la URL ni un «leer
// más» con enlace. El mensaje es un embed de solo texto (título + cuerpo +
// pie con fuente y fecha) y debajo va un BOTÓN de enlace «Verificar» que al
// pulsarlo abre la página de la fuente original. Si el texto no cabe en un
// solo embed (límite de Discord: 4.096 caracteres por descripción), se
// divide en varios mensajes seguidos de la misma noticia y el botón va en
// el último. Nada se inventa: el cuerpo sale del RSS o de la propia página
// del artículo (ver poller.js).
const fs = require('fs');
const path = require('path');
const { EmbedBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle, AttachmentBuilder } = require('discord.js');

const CHANNEL_COLORS = {
  'presidencia-cuba': 0xce1126, // rojo
  'minrex': 0x0d5c63, // verde azulado oscuro
  'granma': 0xb71c1c, // rojo oscuro
  'cubadebate': 0x1565c0, // azul
  'casa-blanca-noticias': 0x1f4e9c, // azul
  'casa-blanca-acciones': 0x3949ab, // índigo
  'departamento-de-estado': 0x5d4037, // marrón
  'embajada-eeuu-habana': 0x00695c, // verde azulado
  'faa': 0x0277bd, // azul cielo
  'dvids': 0x4a148c, // morado oscuro
  'southcom': 0x827717, // oliva
  'telemundo-51': 0x2e7d32, // verde
  'ataques-militares': 0x9b1c1c, // rojo oscuro
  alertas: 0xff8c00, // naranja
  'vuelos-militares': 0x8e44ad, // morado
};

const CHANNEL_LABELS = {
  'presidencia-cuba': 'Presidencia de Cuba',
  'minrex': 'MINREX',
  'granma': 'Granma',
  'cubadebate': 'Cubadebate',
  'casa-blanca-noticias': 'Casa Blanca — Noticias',
  'casa-blanca-acciones': 'Casa Blanca — Acciones',
  'departamento-de-estado': 'Departamento de Estado',
  'embajada-eeuu-habana': 'Embajada EEUU en La Habana',
  'faa': 'FAA',
  'dvids': 'DVIDS',
  'southcom': 'SOUTHCOM',
  'telemundo-51': 'Telemundo 51',
  'ataques-militares': 'Ataques militares',
  alertas: 'Alertas',
  'vuelos-militares': 'Vuelos militares',
};

// Descripción de embed: 4.096 es el límite de Discord; se deja margen.
const MAX_EMBED_DESC = 3800;
// Máximo de mensajes por noticia (5 x ~3.800 ≈ 19.000 caracteres). Si el
// texto es aún más largo, el último trozo se corta con « …» y el botón
// Verificar lleva a la fuente completa. No se resume con IA ni se inventa.
const MAX_PARTS = 5;

function formatDate(pubDate) {
  if (!pubDate) return 'sin fecha';
  const d = new Date(pubDate);
  if (Number.isNaN(d.getTime())) return String(pubDate);
  return d.toLocaleString('es-ES', { timeZone: 'America/New_York', dateStyle: 'medium', timeStyle: 'short' }) + ' (ET)';
}

// Divide el texto en trozos de hasta `max` caracteres, cortando por
// párrafos, luego por frases y por último por palabras (nunca a mitad de
// palabra salvo que no quede otra opción).
function splitText(text, max) {
  const parts = [];
  let rest = (text || '').trim();
  while (rest.length > max) {
    let cut = rest.lastIndexOf('\n\n', max);
    if (cut < max * 0.4) cut = rest.lastIndexOf('. ', max);
    if (cut < max * 0.4) cut = rest.lastIndexOf(' ', max);
    if (cut <= 0) cut = max;
    parts.push(rest.slice(0, cut).trim());
    rest = rest.slice(cut).trim();
  }
  if (rest) parts.push(rest);
  return parts;
}

// Botón de enlace «Verificar»: abre la fuente original. Es el ÚNICO enlace
// de la publicación; dentro del mensaje no hay ninguna URL visible.
function verifyRow(url) {
  return new ActionRowBuilder().addComponents(
    new ButtonBuilder().setLabel('Verificar').setStyle(ButtonStyle.Link).setURL(url),
  );
}

/**
 * Construye las partes de una noticia: un array de payloads para
 * channel.send(), cada uno con un embed de solo texto. La última parte
 * lleva el pie (fuente + fecha) y el botón «Verificar».
 * `channelKey` es el canal de destino (para el color del embed).
 * Devuelve [] si el ítem no tiene cuerpo publicable.
 */
function buildMessageParts(item, source, { urgent = false, channelKey = null } = {}) {
  const body = (item.body || item.summary || '').trim();
  if (!body) return [];
  const dest = channelKey || source.channel;
  const title = (urgent ? '🚨 ' : '') + (item.title || 'Sin título');
  let chunks = splitText(body, MAX_EMBED_DESC);
  let truncated = false;
  if (chunks.length > MAX_PARTS) {
    chunks = chunks.slice(0, MAX_PARTS);
    chunks[MAX_PARTS - 1] = `${chunks[MAX_PARTS - 1].replace(/\s+…?$/, '')} …`;
    truncated = true;
  }
  const footer = `Fuente: ${source.name} · Publicado: ${formatDate(item.pubDate)}`;
  return chunks.map((text, i) => {
    const embed = new EmbedBuilder()
      .setColor(CHANNEL_COLORS[dest] || 0x5865f2)
      .setDescription(text);
    if (i === 0) {
      embed.setTitle(title.slice(0, 256));
      embed.setAuthor({ name: source.name });
    }
    const last = i === chunks.length - 1;
    if (last) {
      embed.setFooter({ text: `Base Informativa · solo fuentes oficiales · ${footer}${truncated ? ' · texto completo en la fuente' : ''}` });
    }
    const payload = { embeds: [embed] };
    if (last && item.link && /^https?:\/\//i.test(item.link)) {
      payload.components = [verifyRow(item.link)];
    }
    return payload;
  });
}

// Devuelve el texto renderizado de una noticia tal como se vería en
// Discord (para el dry-run y las pruebas): título, cuerpo, pie y botón.
function renderMessage(item, source, { urgent = false, channelKey = null } = {}) {
  const parts = buildMessageParts(item, source, { urgent, channelKey });
  if (!parts.length) return '(sin cuerpo publicable)';
  return parts.map((p, i) => {
    const e = p.embeds[0].toJSON();
    const lines = [];
    lines.push(`— Mensaje ${i + 1}/${parts.length} —`);
    if (e.author) lines.push(`[${e.author.name}]`);
    if (e.title) lines.push(`**${e.title}**`);
    lines.push(e.description || '');
    if (e.footer) lines.push(`_${e.footer.text}_`);
    if (p.components) lines.push('[ Botón: Verificar → abre la fuente original ]');
    return lines.join('\n');
  }).join('\n\n');
}

async function postItem(client, channelId, item, source, { urgent = false, channelKey = null } = {}) {
  const channel = await client.channels.fetch(channelId);
  if (!channel || !channel.isTextBased()) throw new Error(`canal ${channelId} no encontrado o no es de texto`);
  const parts = buildMessageParts(item, source, { urgent, channelKey });
  if (!parts.length) throw new Error('ítem sin cuerpo publicable');
  for (let i = 0; i < parts.length; i++) {
    await channel.send(parts[i]);
    if (i < parts.length - 1) await sleep(400);
  }
  return parts.length;
}

// Aviso de avión militar (adsb.lol). UN SOLO mensaje por avión, en forma
// de EMBED de Discord (no un mensaje de texto normal), con el modelo, toda
// la información disponible y la FOTO del modelo SUBIDA como archivo PNG
// adjunto al mensaje (AttachmentBuilder + attachment://, nunca un enlace).
// NO hay enlace ni campo de seguimiento en vivo: no es rastreo 24/7.
// Eventos: 'detected' (primera detección), 'gone' (apagó el
// transpondedor, confirmado tras 2 revisiones seguidas), 'back' (volvió a
// encenderlo) y 'manual' (avistamiento manual, p. ej. solo visible en FR24).
const FLIGHT_PHOTOS = {
  K35R: 'k35r.png',
  C17: 'c17.png',
  C130: 'c130.png',
  C30J: 'c130.png',
  P8: 'p8.png',
  RQ4: 'rq4.png',
  RC135: 'rc135.png',
  U2: 'u2.png',
  E3: 'e3.png',
  E6: 'e6.png',
  KC46: 'kc46.png',
  E4: 'e4.png',
  TUCR: 'tucr.png',
};
const GENERIC_FLIGHT_PHOTO = 'generic.png';

function flightPhotoFile(type) {
  return FLIGHT_PHOTOS[(type || '').trim().toUpperCase()] || GENERIC_FLIGHT_PHOTO;
}

function flightPhotoPath(type) {
  const p = path.join(__dirname, '..', 'assets', 'flights', flightPhotoFile(type));
  if (fs.existsSync(p)) return p;
  return path.join(__dirname, '..', 'assets', 'flights', GENERIC_FLIGHT_PHOTO);
}

function formatClock(ms) {
  if (!ms) return '—';
  return new Date(ms).toLocaleString('es-ES', { timeZone: 'America/New_York', hour: '2-digit', minute: '2-digit', hour12: false }) + ' (ET)';
}

function formatDurationMin(min) {
  if (min == null) return '—';
  if (min < 1) return 'menos de 1 min';
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60);
  const m = min % 60;
  return m ? `${h} h ${m} min` : `${h} h`;
}

function formatLatLon(lat, lon) {
  if (lat == null || lon == null) return '—';
  const la = `${Math.abs(lat).toFixed(2).replace('.', ',')}°${lat >= 0 ? 'N' : 'S'}`;
  const lo = `${Math.abs(lon).toFixed(2).replace('.', ',')}°${lon >= 0 ? 'E' : 'O'}`;
  return `${la}, ${lo}`;
}

function buildFlightEmbed(flight, event = 'detected', photoFile = null) {
  const model = flight.model || 'Avión militar';
  const file = photoFile || flightPhotoFile(flight.type);
  const titles = {
    detected: `✈️ Avión militar cerca de Cuba: ${model}`,
    gone: `📡 Avión militar apagó el transpondedor: ${model}`,
    back: `📡 Avión militar encendió el transpondedor: ${model}`,
    manual: `✈️ Avión militar cerca de Cuba: ${model}`,
  };
  const colors = {
    detected: CHANNEL_COLORS['vuelos-militares'],
    gone: 0xb71c1c, // rojo: desapareció
    back: 0x2e7d32, // verde: volvió
    manual: CHANNEL_COLORS['vuelos-militares'],
  };
  const sourceLabel = flight.source || 'adsb.lol';
  const authors = {
    detected: 'Vigilancia aérea · adsb.lol (ADS-B)',
    gone: 'Vigilancia aérea · adsb.lol (ADS-B)',
    back: 'Vigilancia aérea · adsb.lol (ADS-B)',
    manual: `Visto en ${sourceLabel} en vivo`,
  };
  const descriptions = {
    detected: `Avión militar detectado a ${flight.distNm != null ? `${flight.distNm} mn` : '—'} de la costa de Cuba. Se publica una sola vez; si apaga el transpondedor y vuelve a encenderlo, se avisará en este canal.`,
    gone: `Desapareció del radar a las ${formatClock(flight.goneAt)}. Última ubicación conocida abajo. También es posible que haya salido del radio de 200 mn de Cuba en vez de apagar el transpondedor.`,
    back: `Volvió a transmitir ADS-B a las ${formatClock(flight.lastSeen)} tras haber desaparecido a las ${formatClock(flight.goneAt)} (apagado durante ${formatDurationMin(flight.goneAt && flight.lastSeen ? Math.round((flight.lastSeen - flight.goneAt) / 60000) : null)}).`,
    manual: `Avistamiento manual: este avión solo se ve en ${sourceLabel} y no aparece en las fuentes automáticas del bot.`,
  };
  const timeInZone = (() => {
    if (event === 'gone') {
      return `${formatDurationMin(flight.timeInZoneMin)} (visto por última vez a las ${formatClock(flight.lastSeen)})`;
    }
    if (event === 'back') {
      return `Reapareció tras ${formatDurationMin(flight.goneAt && flight.lastSeen ? Math.round((flight.lastSeen - flight.goneAt) / 60000) : null)} apagado`;
    }
    if (flight.timeInZoneMin != null && flight.timeInZoneMin > 0) return formatDurationMin(flight.timeInZoneMin);
    if (event === 'manual') return '—';
    return 'Recién detectado (primer avistamiento)';
  })();
  const embed = new EmbedBuilder()
    .setTitle((titles[event] || titles.detected).slice(0, 256))
    .setColor(colors[event] || colors.detected)
    .setAuthor({ name: authors[event] || authors.detected })
    .setDescription(descriptions[event] || descriptions.detected)
    .addFields(
      { name: 'Modelo', value: model, inline: true },
      { name: 'Indicativo', value: flight.callsign || 'sin indicativo', inline: true },
      { name: 'Matrícula / Hex', value: [flight.registration, String(flight.icao24 || '').toUpperCase()].filter(Boolean).join(' · ') || '—', inline: true },
      { name: 'Altitud', value: flight.altFt != null ? `${flight.altFt.toLocaleString('es-ES')} ft` : '—', inline: true },
      { name: 'Velocidad', value: flight.speedKt != null ? `${flight.speedKt} kt` : '—', inline: true },
      { name: 'Rumbo', value: flight.track != null ? `${flight.track}°` : '—', inline: true },
      { name: 'Posición', value: formatLatLon(flight.lat, flight.lon), inline: true },
      { name: 'Distancia a la costa de Cuba', value: flight.distNm != null ? `${flight.distNm} mn` : '—', inline: true },
      { name: 'Tiempo estimado hasta la costa', value: event === 'gone' ? '— (sin señal)' : (flight.etaMin != null ? `≈ ${formatDurationMin(flight.etaMin)} a la velocidad actual` : '—'), inline: true },
      { name: 'Tiempo detectado en la zona', value: timeInZone, inline: true },
    )
    .setImage(`attachment://${file}`)
    .setFooter({ text: `Base Informativa · fuente: ${sourceLabel} · solo se ven los aviones que transmiten ADS-B` })
    .setTimestamp(new Date());
  return embed;
}

// Texto renderizado de un aviso de vuelo tal como se vería en Discord
// (para el dry-run y las pruebas): título, campos y foto adjunta.
function renderFlight(flight, event = 'detected') {
  const e = buildFlightEmbed(flight, event).toJSON();
  const lines = [];
  lines.push(`— Aviso de vuelo (${event}) —`);
  if (e.author) lines.push(`[${e.author.name}]`);
  if (e.title) lines.push(`**${e.title}**`);
  if (e.description) lines.push(e.description);
  for (const f of e.fields || []) lines.push(`  ${f.name}: ${f.value}`);
  if (e.image) lines.push(`[ Foto adjunta: ${e.image.url} ]`);
  if (e.footer) lines.push(`_${e.footer.text}_`);
  return lines.join('\n');
}

async function postFlight(client, channelId, flight, event = 'detected') {
  const channel = await client.channels.fetch(channelId);
  if (!channel || !channel.isTextBased()) throw new Error(`canal ${channelId} no encontrado o no es de texto`);
  const photoPath = flightPhotoPath(flight.type);
  const photoFile = path.basename(photoPath);
  const embed = buildFlightEmbed(flight, event, photoFile);
  const attachment = new AttachmentBuilder(photoPath, { name: photoFile });
  await channel.send({ embeds: [embed], files: [attachment] });
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

module.exports = { buildMessageParts, renderMessage, postItem, formatDate, CHANNEL_LABELS, sleep, buildFlightEmbed, renderFlight, postFlight, flightPhotoPath, flightPhotoFile, formatClock, formatDurationMin };
