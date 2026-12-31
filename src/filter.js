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

/** Texto completo del ítem (título + resumen + cuerpo cuando ya se descargó). */
function fullText(item) {
  return `${item.title || ''} ${item.summary || ''} ${item.body || ''}`;
}

/** ¿Es un comunicado urgente? Entonces también va a #alertas. */
function isUrgent(item, keywords) {
  return containsAny(fullText(item), keywords.urgent);
}

/**
 * ¿Es un ataque militar relacionado con Cuba? Entonces su canal principal
 * pasa a ser #ataques-militares (los urgentes siguen copiándose además a
 * #alertas). Se mira título, resumen y cuerpo: así un artículo cuyo titular
 * no dice «ataque» pero cuyo texto describe un bombardeo también se desvía.
 * Las palabras están en keywords.attack (español e inglés) en
 * config/sources.json. «Caza» solo cuenta en compuestos («avión de caza»,
 * «caza bombardero», «caza F-35»): sola podría ser caza deportiva.
 */
function isAttack(item, keywords) {
  return containsAny(fullText(item), keywords.attack || []);
}

module.exports = { norm, containsAny, passesFilter, isUrgent, isAttack };
