// Filtro de contenido: solo lo que mencione Cuba (y, según la fuente, el tema Cuba-EEUU).
// Todo en minúsculas y sin acentos para que «sanción» y «sancion» coincidan igual.
function norm(text) {
  return (text || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

// Versión compacta (sin espacios ni puntuación) para comparar: así «EE. UU.»,
// «EE.UU.» y «EEUU» coinciden igual, y «sanción» coincide con «sancion».
function compact(text) {
  return norm(text).replace(/[^a-z0-9]/g, '');
}

function containsAny(haystack, keywords) {
  const h = compact(haystack);
  return keywords.some((k) => h.includes(compact(k)));
}

/**
 * Decide si un ítem pasa el filtro de su fuente.
 * filter 'cuba'    -> menciona Cuba (o cubano/a, La Habana, Díaz-Canel).
 * filter 'cuba-us' -> menciona Cuba Y además un término de EEUU / política exterior.
 * Devuelve { pass: boolean, reason: string }.
 */
function passesFilter(item, source, keywords) {
  const text = `${item.title || ''} ${item.summary || ''}`;
  const mentionsCuba = containsAny(text, keywords.cuba);
  if (!mentionsCuba) return { pass: false, reason: 'no menciona Cuba' };
  if (source.filter === 'cuba-us') {
    const mentionsUs = containsAny(text, keywords.cubaUs);
    if (!mentionsUs) return { pass: false, reason: 'menciona Cuba pero no el tema Cuba-EEUU' };
  }
  return { pass: true, reason: 'ok' };
}

/** ¿Es un comunicado urgente? Entonces también va a #alertas. */
function isUrgent(item, keywords) {
  const text = `${item.title || ''} ${item.summary || ''}`;
  return containsAny(text, keywords.urgent);
}

module.exports = { norm, containsAny, passesFilter, isUrgent };
