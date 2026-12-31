// Construcción y envío de los mensajes a Discord (embeds con fuente, enlace y hora).
const { EmbedBuilder } = require('discord.js');

const CHANNEL_COLORS = {
  'comunicados-cuba': 0xce1126, // rojo
  'eeuu-cuba': 0x1f4e9c, // azul
  'prensa-verificada': 0x2e7d32, // verde
  alertas: 0xff8c00, // naranja
  'vuelos-militares': 0x8e44ad, // morado
};

const CHANNEL_LABELS = {
  'comunicados-cuba': 'Comunicados Cuba',
  'eeuu-cuba': 'EEUU · Cuba',
  'prensa-verificada': 'Prensa verificada',
  alertas: 'Alertas',
  'vuelos-militares': 'Vuelos militares',
};

function formatDate(pubDate) {
  if (!pubDate) return 'sin fecha';
  const d = new Date(pubDate);
  if (Number.isNaN(d.getTime())) return String(pubDate);
  return d.toLocaleString('es-ES', { timeZone: 'America/New_York', dateStyle: 'medium', timeStyle: 'short' }) + ' (ET)';
}

function buildEmbed(item, source, { urgent = false } = {}) {
  const title = (urgent ? '🚨 ' : '') + (item.title || 'Sin título');
  const embed = new EmbedBuilder()
    .setTitle(title.slice(0, 256))
    .setURL(item.link)
    .setColor(CHANNEL_COLORS[source.channel] || 0x5865f2)
    .setAuthor({ name: source.name })
    .setDescription(item.summary ? item.summary.slice(0, 300) : 'Comunicado oficial. Pulsa el título para leerlo completo.')
    .addFields(
      { name: 'Fuente oficial', value: source.name, inline: true },
      { name: 'Publicado', value: formatDate(item.pubDate), inline: true },
      { name: 'Enlace original', value: item.link, inline: false },
    )
    .setFooter({ text: 'Base Informativa · solo fuentes oficiales · verifica siempre en el enlace original' })
    .setTimestamp(item.pubDate ? new Date(item.pubDate) : new Date());
  return embed;
}

async function postItem(client, channelId, item, source, { urgent = false } = {}) {
  const channel = await client.channels.fetch(channelId);
  if (!channel || !channel.isTextBased()) throw new Error(`canal ${channelId} no encontrado o no es de texto`);
  const embed = buildEmbed(item, source, { urgent });
  await channel.send({ embeds: [embed] });
}

// Aviso de avión militar (OpenSky). El tipo no se conoce: la API de
// metadatos de OpenSky ya no existe (410 Gone); el enlace de seguimiento
// lleva a la ficha del avión, donde se ve el modelo.
function buildFlightEmbed(flight) {
  const name = flight.callsign || flight.icao24.toUpperCase();
  const embed = new EmbedBuilder()
    .setTitle(`✈️ Avión militar cerca de Cuba: ${name}`)
    .setURL(flight.trackUrl)
    .setColor(CHANNEL_COLORS['vuelos-militares'])
    .setAuthor({ name: 'Vigilancia aérea · OpenSky Network (ADS-B)' })
    .setDescription('Avión con indicativo militar detectado dentro del radio de 200 millas náuticas de Cuba. Se avisa solo la primera vez que se detecta.')
    .addFields(
      { name: 'Indicativo', value: flight.callsign || 'sin indicativo', inline: true },
      { name: 'Tipo de aeronave', value: 'no disponible (OpenSky no da el modelo)', inline: true },
      { name: 'Altitud', value: flight.altFt != null ? `${flight.altFt.toLocaleString('es-ES')} ft` : '—', inline: true },
      { name: 'Velocidad', value: flight.speedKt != null ? `${flight.speedKt} kt` : '—', inline: true },
      { name: 'Posición', value: `${Number(flight.lat).toFixed(2)}, ${Number(flight.lon).toFixed(2)}`, inline: true },
      { name: 'Rumbo', value: flight.track != null ? `${flight.track}°` : '—', inline: true },
      { name: 'Seguimiento en vivo', value: flight.trackUrl, inline: false },
    )
    .setFooter({ text: 'Base Informativa · fuente: OpenSky Network · solo se ven los aviones que transmiten ADS-B' })
    .setTimestamp(new Date());
  return embed;
}

async function postFlight(client, channelId, flight) {
  const channel = await client.channels.fetch(channelId);
  if (!channel || !channel.isTextBased()) throw new Error(`canal ${channelId} no encontrado o no es de texto`);
  const embed = buildFlightEmbed(flight);
  await channel.send({ embeds: [embed] });
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

module.exports = { buildEmbed, postItem, formatDate, CHANNEL_LABELS, sleep, buildFlightEmbed, postFlight };
