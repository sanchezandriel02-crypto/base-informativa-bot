// Descarga y parseo de un feed RSS. Sin dependencias de scraping: solo el feed oficial.
const Parser = require('rss-parser');

const parser = new Parser({
  timeout: 30000,
  headers: { 'User-Agent': 'Mozilla/5.0 (compatible; BaseInformativaBot/1.0; +https://www.presidencia.gob.cu/)' },
  customFields: { item: [['media:content', 'mediaContent']] },
});

async function fetchText(url) {
  const res = await fetch(url, {
    headers: {
      'User-Agent': 'Mozilla/5.0 (compatible; BaseInformativaBot/1.0)',
      Accept: 'application/rss+xml, application/xml, text/xml, */*',
    },
    signal: AbortSignal.timeout(30000),
    redirect: 'follow',
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return await res.text();
}

/**
 * Devuelve { items: [...], error: null } o { items: [], error: '...' }.
 * items: { title, link, guid, pubDate, summary }
 */
async function fetchSource(source) {
  try {
    const text = await fetchText(source.url);
    const low = text.toLowerCase();
    if (!low.includes('<rss') && !low.includes('<feed')) {
      return { items: [], error: 'la respuesta no es un feed RSS (posible página de bloqueo o error del sitio)' };
    }
    const feed = await parser.parseString(text);
    const items = (feed.items || []).map((it) => ({
      title: (it.title || '').trim(),
      link: (it.link || '').trim(),
      guid: (it.guid || it.id || '').trim(),
      pubDate: it.isoDate || it.pubDate || null,
      summary: (it.contentSnippet || it.content || it.summary || '').replace(/\s+/g, ' ').trim().slice(0, 500),
    })).filter((it) => it.title && it.link);
    return { items, error: null };
  } catch (err) {
    return { items: [], error: String(err && err.message ? err.message : err) };
  }
}

// Sitemap como fuente (para medios cuyo RSS está vacío, como Telemundo 51):
// lee el índice de sitemaps, toma el del mes más reciente y extrae las URLs
// con su fecha de última modificación. El título se deriva del slug de la URL.
function slugToTitle(url) {
  try {
    const parts = new URL(url).pathname.split('/').filter(Boolean);
    let slug = parts[parts.length - 1] || '';
    // Telemundo/NBCU terminan la URL con el ID numérico del artículo: usar el segmento anterior.
    if (/^\d+$/.test(slug) && parts.length > 1) slug = parts[parts.length - 2];
    return slug.replace(/[-_]+/g, ' ').replace(/\.\w+$/, '').trim();
  } catch {
    return url;
  }
}

function decodeEntities(s) {
  return s.replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'");
}

function extractTag(block, tag) {
  const m = block.match(new RegExp(`<${tag}>([\\s\\S]*?)</${tag}>`, 'i'));
  return m ? decodeEntities(m[1].trim()) : '';
}

async function fetchSitemap(source) {
  try {
    const index = await fetchText(source.url);
    const sitemapLocs = [...index.matchAll(/<sitemap>([\s\S]*?)<\/sitemap>/gi)]
      .map((m) => extractTag(m[1], 'loc'))
      .filter(Boolean);
    if (!sitemapLocs.length) return { items: [], error: 'índice de sitemap sin entradas' };
    const latest = sitemapLocs[0];
    const body = await fetchText(latest);
    const items = [...body.matchAll(/<url>([\s\S]*?)<\/url>/gi)].map((m) => {
      const loc = extractTag(m[1], 'loc');
      // Muchos artículos de Telemundo son vídeos y no traen <lastmod>,
      // pero sí <video:publication_date>: sin ese respaldo se perdía la fecha
      // de 138 ítems de diciembre (casi todos sobre Cuba).
      const lastmod = extractTag(m[1], 'lastmod') || extractTag(m[1], 'video:publication_date');
      return { title: slugToTitle(loc), link: loc, guid: loc, pubDate: lastmod || null, summary: '' };
    }).filter((it) => it.link);
    return { items, error: null };
  } catch (err) {
    return { items: [], error: String(err && err.message ? err.message : err) };
  }
}

module.exports = { fetchSource, fetchSitemap };
