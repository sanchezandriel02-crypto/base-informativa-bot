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
 * filter 'cuba'        -> menciona Cuba (o cubano/a, La Habana, Díaz-Canel).
 * filter 'cuba-us'     -> menciona Cuba Y además un término de EEUU / política exterior.
 * filter 'cuba-crisis' -> menciona Cuba Y además un término de crisis Cuba-EEUU
 *                         (EEUU / ataque / urgencia). Para Telemundo 51: su sitemap
 *                         no trae descripción y el filtro solo ve el slug; con 'cuba'
 *                         a secas colaba cualquier noticia local donde apareciera un
 *                         cubano (p. ej. una madre cubana arrestada por ICE), que no
 *                         tiene nada que ver con Cuba ni con la crisis. Con
 *                         'cuba-crisis' esas historias quedan fuera.
 * filter 'none'        -> pasa siempre (para fuentes que YA son específicas,
 *                         como el feed de la unidad SOUTHCOM en DVIDS: todo lo
 *                         que publica SOUTHCOM va a #southcom).
 * Devuelve { pass: boolean, reason: string }.
 */
function passesFilter(item, source, keywords) {
  if (source.filter === 'none') return { pass: true, reason: 'ok (fuente específica, sin filtro)' };
  const text = `${item.title || ''} ${item.summary || ''}`;
  const mentionsCuba = containsAny(text, keywords.cuba);
  if (!mentionsCuba) return { pass: false, reason: 'no menciona Cuba' };
  if (source.filter === 'cuba-us') {
    const mentionsUs = containsAny(text, keywords.cubaUs);
    if (!mentionsUs) return { pass: false, reason: 'menciona Cuba pero no el tema Cuba-EEUU' };
  }
  if (source.filter === 'cuba-crisis') {
    const mentionsCrisis = containsAny(text, keywords.cubaUs)
      || containsAny(text, keywords.crisis || [])
      || containsAny(text, keywords.urgent || []);
    if (!mentionsCrisis) return { pass: false, reason: 'menciona Cuba pero no la crisis Cuba-EEUU (ni EEUU, ni ataque, ni urgencia)' };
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
 * ¿Es una agresión militar física REAL contra Cuba? Entonces va ADEMÁS una
 * copia a #ataques-militares (además de su canal de origen, que siempre la
 * recibe). #ataques-militares es un canal de ALERTA, no un archivo de todo
 * lo que menciona un ataque: solo entra lo que anuncia un hecho físico
 * real y actual contra Cuba.
 *
 * Regla ESTRECHA (decisión del usuario, 2026-12-31):
 * - El TITULAR debe anunciar el hecho físico: ataque aéreo, bombardeo,
 *   lanzamiento de misiles, invasión (del territorio o del espacio aéreo),
 *   desembarco, o captura/detención de dirigentes (Díaz-Canel y su gente).
 *   Se mira el titular a propósito: el cuerpo de una reacción, un análisis
 *   o una declaración también menciona el ataque, y eso no lo convierte
 *   en alerta. Las frases están en keywords.attackReal.
 * - El titular NO debe enmarcarlo como plan, declaración, reacción,
 *   opinión o análisis: si lo hace, NO es alerta aunque mencione el hecho
 *   (p. ej. «Trump confirma ataque...» SÍ es alerta; «Sesiona el Consejo
 *   de Seguridad tras el ataque...» NO, es una reacción). Las frases de
 *   exclusión están en keywords.attackExclude.
 * - «Agresión» sola NO califica: es retórica («la agresión imperial»),
 *   no un hecho físico anunciado.
 * - Captura/detención solo cuenta con un dirigente en el titular
 *   (keywords.attackCapture + keywords.attackLeaders): un «detenido por
 *   ICE» cualquiera no es captura de un dirigente.
 * NO van a #ataques-militares: planes de contingencia, declaraciones,
 * opiniones, análisis, sanciones, reacciones diplomáticas, movimientos
 * militares generales ni piezas que usen «agresión» en sentido retórico.
 * Todo eso va a su canal de origen (y a #alertas si es urgente), que es
 * donde pertenece.
 */
function isRealAttack(item, keywords) {
  const title = item.title || '';
  const titleNorm = norm(title);
  if (!titleNorm) return false;
  // Captura/detención de dirigentes: verbo + dirigente en el titular.
  const captureVerbs = keywords.attackCapture || [];
  const leaders = keywords.attackLeaders || [];
  if (containsAny(title, captureVerbs) && containsAny(title, leaders)) return true;
  // Exclusiones por el encuadre del titular (plan, declaración, reacción,
  // opinión, análisis, sanciones...): antes que el positivo, para que una
  // reacción no entre solo porque mencione el hecho.
  if (containsAny(title, keywords.attackExclude || [])) return false;
  // Positivo: el titular anuncia el hecho físico.
  return containsAny(title, keywords.attackReal || []);
}

/**
 * ¿Era un ataque según la regla ANCHA anterior (hasta 2026-12-31)? Se usa
 * SOLO para decidir la republicación: un ítem ya visto que en su día fue a
 * #ataques-militares (y solo ahí) necesita publicarse en su canal de origen;
 * uno que ya fue a su canal de origen no se republica. Reproduce exactamente
 * la regla vieja: cualquier término de keywords.attackOld (lista CONGELADA,
 * tal como estaba antes del 2026-12-31; NO añadir términos aquí, o un ítem
 * que en su día fue a su canal de origen se republicaría y duplicaría) en
 * título, resumen o cuerpo completo. NO usar para decidir las copias nuevas
 * a #ataques-militares: para eso está isRealAttack (definición estrecha).
 */
function isBroadAttack(item, keywords) {
  return containsAny(fullText(item), keywords.attackOld || []);
}

module.exports = { norm, containsAny, passesFilter, isUrgent, isRealAttack, isBroadAttack };
