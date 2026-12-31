// Descarga y parseo de feeds RSS y sitemaps, con extracción del texto
// completo de la noticia (del propio RSS cuando lo trae, o de la página del
// artículo cuando el feed solo trae un extracto o nada, como Telemundo 51).
// Sin dependencias de scraping: solo fetch + regex sobre HTML.
const Parser = require('rss-parser');

const parser = new Parser({
  timeout: 30000,
  headers: { 'User-Agent': 'Mozilla/5.0 (compatible; BaseInformativaBot/1.0; +https://www.presidencia.gob.cu/)' },
  customFields: { item: [['media:content', 'mediaContent']] },
});

// El cuerpo de una noticia puede ser largo: se guarda hasta 12.000
// caracteres (en Discord se divide en varios mensajes de hasta 2.000).
const MAX_BODY_CHARS = 12000;
// Si el RSS trae menos de esto, se intenta completar con la página del
// artículo (los RSS oficiales suelen traer solo un extracto de 200-700).
const SHORT_BODY_CHARS = 800;
// Un cuerpo con menos de esto no se puede publicar como texto (sería
// solo el título + enlace): el ítem queda para revisión y no se publica.
const MIN_BODY_CHARS = 40;

const NAMED_ENTITIES = {
  nbsp: ' ', amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", '#39': "'",
  rsquo: '’', lsquo: '‘', rdquo: '”', ldquo: '“', mdash: '—', ndash: '–',
  hellip: '…', aacute: 'á', eacute: 'é', iacute: 'í', oacute: 'ó', uacute: 'ú',
  Aacute: 'Á', Eacute: 'É', Iacute: 'Í', Oacute: 'Ó', Uacute: 'Ú',
  ntilde: 'ñ', Ntilde: 'Ñ', uuml: 'ü', Uuml: 'Ü', iquest: '¿', iexcl: '¡',
  copy: '©', reg: '®', middot: '·', laquo: '«', raquo: '»', ordf: 'ª', ordm: 'º',
};

function decodeEntities(s) {
  return String(s || '')
    .replace(/&#(\d+);/g, (_, n) => { const c = Number(n); return c > 0 && c <= 0x10ffff ? String.fromCodePoint(c) : ''; })
    .replace(/&#x([0-9a-fA-F]+);/g, (_, n) => { const c = parseInt(n, 16); return c > 0 && c <= 0x10ffff ? String.fromCodePoint(c) : ''; })
    .replace(/&([a-zA-Z#0-9]+);/g, (_, name) => (name in NAMED_ENTITIES ? NAMED_ENTITIES[name] : `&${name};`));
}

// Limpia HTML a texto plano con párrafos separados por líneas en blanco.
function cleanText(html) {
  if (!html) return '';
  let t = String(html);
  t = t.replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<noscript[\s\S]*?<\/noscript>/gi, ' ')
    .replace(/<!--[\s\S]*?-->/g, ' ');
  t = t.replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/p>/gi, '\n\n')
    .replace(/<\/div>/gi, '\n')
    .replace(/<\/li>/gi, '\n')
    .replace(/<\/h[1-6]>/gi, '\n\n')
    .replace(/<[^>]+>/g, ' ');
  t = decodeEntities(t);
  return t.split('\n').map((line) => line.replace(/[ \t\u00a0]+/g, ' ').trim())
    .join('\n').replace(/\n{3,}/g, '\n\n').trim();
}

async function fetchText(url, accept) {
  const res = await fetch(url, {
    headers: {
      'User-Agent': 'Mozilla/5.0 (compatible; BaseInformativaBot/1.0)',
      Accept: accept || 'application/rss+xml, application/xml, text/xml, */*',
    },
    signal: AbortSignal.timeout(30000),
    redirect: 'follow',
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return await res.text();
}

async function fetchHtml(url) {
  const res = await fetch(url, {
    headers: {
      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36',
      Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
    },
    signal: AbortSignal.timeout(15000),
    redirect: 'follow',
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return await res.text();
}

const BOILERPLATE_RE = /^(compartir|suscr[ií]bete|lee tambi[eé]n|te puede interesar|s[ií]guenos|copyright|todos los derechos|foto\s*:|video\s*:|autor\s*:|noticias de florida|por\s+[A-ZÁÉÍÓÚÑ])/i;

/**
 * Extrae el texto principal de la página HTML de un artículo.
 * Orden de intentos: 1) articleBody de JSON-LD (schema.org), 2) párrafos
 * <p> dentro de <article> (o <main> si no hay <article>), 3) og:description
 * o meta description (resumen escrito por la propia fuente; es lo que hay
 * en las páginas de vídeo de Telemundo, que no tienen artículo de texto).
 * Devuelve texto plano (párrafos separados por línea en blanco), sin
 * inventar nada: todo sale de la propia página. '' si no se pudo leer nada.
 */
function extractArticleText(html) {
  if (!html) return '';
  // 1) JSON-LD articleBody
  const ld = html.match(/"articleBody"\s*:\s*"((?:[^"\\]|\\.)*)"/);
  if (ld) {
    try {
      const text = cleanText(JSON.parse(`"${ld[1]}"`));
      if (text.length >= MIN_BODY_CHARS) return text.slice(0, MAX_BODY_CHARS);
    } catch { /* sigue con los demás intentos */ }
  }
  // 2) Párrafos del <article> (o <main>)
  let scope = html;
  const art = html.match(/<article[\s>][\s\S]*?<\/article>/i);
  if (art) scope = art[0];
  else { const m = html.match(/<main[\s>][\s\S]*?<\/main>/i); if (m) scope = m[0]; }
  scope = scope.replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<noscript[\s\S]*?<\/noscript>/gi, ' ');
  const seen = new Set();
  const paras = [...scope.matchAll(/<p[^>]*>([\s\S]*?)<\/p>/gi)]
    .map((m) => cleanText(m[1]).replace(/\s+/g, ' ').trim())
    .filter((t) => t.length >= 40 && !BOILERPLATE_RE.test(t))
    // Sin duplicados: algunos medios repiten la entradilla al inicio del
    // cuerpo (Granma), a veces con una puntuación final distinta.
    .filter((t) => { const k = t.replace(/[.\s…]+$/, '').toLowerCase(); if (seen.has(k)) return false; seen.add(k); return true; });
  if (paras.join('\n\n').length >= MIN_BODY_CHARS) return paras.join('\n\n').slice(0, MAX_BODY_CHARS);
  // 3) og:description / meta description (resumen de la propia fuente)
  const og = html.match(/<meta[^>]+property=["']og:description["'][^>]+content=["']([^"']*)["']/i)
    || html.match(/<meta[^>]+content=["']([^"']*)["'][^>]+property=["']og:description["']/i)
    || html.match(/<meta[^>]+name=["']description["'][^>]+content=["']([^"']*)["']/i)
    || html.match(/<meta[^>]+content=["']([^"']*)["'][^>]+name=["']description["']/i);
  if (og) {
    const text = decodeEntities(og[1]).replace(/\s+/g, ' ').trim();
    if (text.length >= MIN_BODY_CHARS) return text.slice(0, MAX_BODY_CHARS);
  }
  return '';
}

/**
 * Descarga la página de un artículo y extrae su texto principal.
 * Devuelve { text, error } (text '' si no se pudo leer nada útil).
 */
async function fetchArticleText(url) {
  try {
    const html = await fetchHtml(url);
    const text = extractArticleText(html);
    if (!text) return { text: '', error: 'página sin texto principal legible' };
    return { text, error: null };
  } catch (err) {
    return { text: '', error: String(err && err.message ? err.message : err) };
  }
}

/**
 * Devuelve { items: [...], error: null } o { items: [], error: '...' }.
 * items: { title, link, guid, pubDate, summary, body }
 * - summary: primeros 500 caracteres del texto (lo usa el filtro).
 * - body: texto completo limpio (hasta 12.000 caracteres). Los RSS oficiales
 *   suelen traer solo un extracto; el texto completo se completa después
 *   descargando la página del artículo (ver fetchArticleText).
 */
async function fetchSource(source) {
  try {
    const text = await fetchText(source.url);
    const low = text.toLowerCase();
    if (!low.includes('<rss') && !low.includes('<feed')) {
      return { items: [], error: 'la respuesta no es un feed RSS (posible página de bloqueo o error del sitio)' };
    }
    const feed = await parser.parseString(text);
    const items = (feed.items || []).map((it) => {
      const body = cleanText(it.content || it.contentSnippet || it.summary || '').slice(0, MAX_BODY_CHARS);
      return {
        title: (it.title || '').trim(),
        link: (it.link || '').trim(),
        guid: (it.guid || it.id || '').trim(),
        pubDate: it.isoDate || it.pubDate || null,
        summary: body.slice(0, 500),
        body,
      };
    }).filter((it) => it.title && it.link);
    return { items, error: null };
  } catch (err) {
    return { items: [], error: String(err && err.message ? err.message : err) };
  }
}

// Sitemap como fuente (para medios cuyo RSS está vacío, como Telemundo 51):
// lee el índice de sitemaps, toma el del mes más reciente y extrae las URLs
// con su fecha de última modificación. El título se deriva del slug de la URL.
// El sitemap no trae descripción: el texto se extrae después de la página
// del artículo (fetchArticleText); las páginas de vídeo aportan al menos su
// og:description, escrita por la propia fuente.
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

function decodeEntitiesSimple(s) {
  return decodeEntities(s);
}

function extractTag(block, tag) {
  const m = block.match(new RegExp(`<${tag}>([\\s\\S]*?)</${tag}>`, 'i'));
  return m ? decodeEntitiesSimple(m[1].trim()) : '';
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
      return { title: slugToTitle(loc), link: loc, guid: loc, pubDate: lastmod || null, summary: '', body: '' };
    }).filter((it) => it.link);
    return { items, error: null };
  } catch (err) {
    return { items: [], error: String(err && err.message ? err.message : err) };
  }
}

module.exports = { fetchSource, fetchSitemap, fetchArticleText, extractArticleText, cleanText, SHORT_BODY_CHARS, MIN_BODY_CHARS, MAX_BODY_CHARS };
