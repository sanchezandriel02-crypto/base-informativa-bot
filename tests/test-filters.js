// Pruebas unitarias del filtro (sin frameworks): node tests/test-filters.js
// Cubre: filtro 'cuba-crisis' de Telemundo 51 y la definición ESTRECHA de
// ataque real (isRealAttack) para #ataques-militares. Los casos son titulares
// reales del backfill 28-31 dic 2026 y de la ejecución #5.
const assert = require('assert');
const { passesFilter, isRealAttack, isBroadAttack } = require('../src/filter');
const cfg = require('../config/sources.json');
const K = cfg.keywords;

const telemundo = cfg.sources.find((s) => s.id === 'telemundo51');
const southcom = cfg.sources.find((s) => s.id === 'southcom-dvids');

let n = 0;
function check(name, got, want) {
  n += 1;
  assert.strictEqual(got, want, `${name}: esperado ${want}, obtenido ${got}`);
  console.log(`  ok ${n}. ${name}`);
}

// --- Filtro 'cuba-crisis' de Telemundo: lo ajeno queda fuera ---
console.log('Filtro cuba-crisis (Telemundo 51):');
check('madre cubana arrestada por ICE -> fuera', passesFilter({ title: 'madre cubana pasa su segunda navidad sin su hijo detenido por ice desde hace mas de 18 meses', summary: '' }, telemundo, K).pass, false);
check('padre cubano detenido por ICE -> fuera', passesFilter({ title: 'padre cubano detenido por ice tras accidente de auto', summary: '' }, telemundo, K).pass, false);
check('cubano detenido por ICE en Mississippi -> fuera', passesFilter({ title: 'cubano detenido por ice en mississippi lleva mas de 6 meses sin respuesta a peticion de habeas corpus', summary: '' }, telemundo, K).pass, false);
check('pintor cubano en Miami -> fuera', passesFilter({ title: 'se exhibe en miami la pintura mas cara de un artista cubano vendida en subasta', summary: '' }, telemundo, K).pass, false);
check('cobro de basura en Cuba -> fuera', passesFilter({ title: 'cuba establece cobro obligatorio por recogida de basura que dice el decreto 180', summary: '' }, telemundo, K).pass, false);
check('buque hundido en las costas -> fuera', passesFilter({ title: 'cubanos acuden en masa por mercancia de buque hundido en las costas', summary: '' }, telemundo, K).pass, false);
check('trump confirma ataque militar en cuba -> pasa', passesFilter({ title: 'trump confirma ataque militar en cuba', summary: '' }, telemundo, K).pass, true);
check('eeuu prepara planes de contingencia -> pasa (es crisis, va a su canal)', passesFilter({ title: 'eeuu prepara planes de contingencia ante posibles represalias de cuba y un eventual colapso del regimen', summary: '' }, telemundo, K).pass, true);
check('eeuu pide a sus ciudadanos salir de cuba -> pasa', passesFilter({ title: 'eeuu pide a sus ciudadanos salir de cuba', summary: '' }, telemundo, K).pass, true);
check('cubanos celebran tras anuncio de trump -> pasa', passesFilter({ title: 'cubanos celebran en la pequena habana tras anuncio de trump', summary: '' }, telemundo, K).pass, true);
check('exilio convoca protesta por libertad en cuba -> fuera (sin termino de crisis en el slug)', passesFilter({ title: 'exilio cubano convoca protesta en el versailles para exigir libertad en cuba', summary: '' }, telemundo, K).pass, false);
check('faa extiende restricciones del espacio aéreo -> pasa', passesFilter({ title: 'faa extiende restricciones del espacio aereo sobre el oriente de cuba', summary: '' }, telemundo, K).pass, true);
check('tensión a 90 millas, crisis en cuba -> pasa', passesFilter({ title: 'tension a 90 millas cayo hueso sigue de cerca crisis en cuba', summary: '' }, telemundo, K).pass, true);
check('video capta explosiones en la habana -> pasa', passesFilter({ title: 'video de vigilancia capta fuertes explosiones y destellos en la habana', summary: '' }, telemundo, K).pass, true);
check('amenaza de drones de cuba -> pasa', passesFilter({ title: 'cayo hueso ante amenaza de drones de cuba 90 millas no es gran distancia', summary: '' }, telemundo, K).pass, true);
check('exilio reacciona a intervención militar -> pasa', passesFilter({ title: 'el exilio cubano reacciona a historica intervencion militar en la isla', summary: '' }, telemundo, K).pass, true);
check('miedo de cubanos cerca de la zona atacada -> pasa', passesFilter({ title: 'ibamos a desaparecer todos el miedo de cubanos que viven cerca de la zona atacada', summary: '' }, telemundo, K).pass, true);
check('yo sentí las detonaciones -> pasa', passesFilter({ title: 'yo senti las detonaciones camila acosta relata lo ocurrido en cuba', summary: '' }, telemundo, K).pass, true);

// --- Filtro 'none' de SOUTHCOM: pasa todo lo de la unidad ---
console.log("Filtro none (SOUTHCOM):");
check('foto de Guantánamo -> pasa', passesFilter({ title: 'Supporting Daily Operations at Naval Station Guantanamo Bay', summary: '' }, southcom, K).pass, true);
check('video de strike kinético -> pasa', passesFilter({ title: 'Lethal Kinetic Strike, December 22, 2026', summary: '' }, southcom, K).pass, true);

// --- Ataque ANCHO (regla vieja): solo para decidir la republicación ---
console.log('Ataque ancho (isBroadAttack, regla vieja):');
const BA = (title, body) => isBroadAttack({ title, summary: '', body: body || '' }, K);
check('declaración de Díaz-Canel -> SÍ (fue a #ataques-militares)', BA('declaracion de miguel mario diaz-canel bermudez en rechazo al artero ataque militar del gobierno de estados unidos contra la nacion cubana'), true);
check('Greta Thunberg -> NO (ya fue a su canal de origen)', BA('Greta Thunberg denuncia hostilidad de EE.UU. contra Cuba y promueve brigadas de ayuda'), false);
check('fact sheet con airstrikes en el cuerpo -> SÍ', BA("Fact Sheet: President Trump Takes Decisive Action to Eliminate Cuba's Drone and Missile Threat to the American Homeland", 'U.S. military forces conducted precision airstrikes against military facilities in Cuba.'), true);
check('foto Guantánamo -> NO', BA('Supporting Daily Operations at Naval Station Guantanamo Bay'), false);
check('Greta con "crisis" en el cuerpo -> NO (la lista vieja no tenía "crisis"; en su día fue a su canal)', BA('Greta Thunberg denuncia hostilidad de EE.UU. contra Cuba y promueve brigadas de ayuda', 'en medio de la crisis que vive la isla, la activista sueca promueve brigadas de ayuda'), false);
check('cuerpo con "nación atacada" -> NO (la lista vieja no tenía "atacad")', BA('un titular cualquiera sobre cuba', 'la nación atacada por el bloqueo sufre escasez'), false);

// --- Ataque REAL (definición estrecha): solo el hecho físico anunciado ---
console.log('Ataque real (isRealAttack):');
const A = (title) => isRealAttack({ title, summary: '', body: '' }, K);
check('trump confirma ataque militar en cuba -> ATAQUE', A('trump confirma ataque militar en cuba'), true);
check('destellos y detonaciones durante el ataque -> ATAQUE', A('impactantes destellos y fuertes detonaciones camara de seguridad registra lo ocurrido durante el ataque a la habana'), true);
check('los 32 minutos entre la orden y las explosiones -> ATAQUE', A('ataque de eeuu a cuba los 32 minutos entre la orden de trump y las explosiones'), true);
check('planes de contingencia -> NO', A('eeuu prepara planes de contingencia ante posibles represalias de cuba y un eventual colapso del regimen'), false);
check('declaración de Díaz-Canel -> NO', A('declaracion de miguel mario diaz-canel bermudez en rechazo al artero ataque militar del gobierno de estados unidos contra la nacion cubana'), false);
check('sesiona el Consejo de Seguridad -> NO', A('sesiona el consejo de seguridad de la onu tras agresion del gobierno de ee. uu. contra cuba'), false);
check('el problema entre los dos países es la agresión -> NO', A('el problema entre los dos paises es la agresion de ee. uu. contra cuba'), false);
check('conversación telefónica Putin-Díaz-Canel -> NO', A('sostienen putin y diaz-canel conversacion telefonica tras ataque de ee. uu. contra cuba'), false);
check('chamanes auguran invasión para 2027 -> NO', A('chamanes de peru auguran para 2027 invasion de eeuu a cuba'), false);
check('eeuu pide a sus ciudadanos salir de cuba -> NO', A('eeuu pide a sus ciudadanos salir de cuba'), false);
check('cuba advierte que responderá -> NO', A('cuba advierte que respondera militarmente cualquier agresion y llama a movilizarse en defensa de la paz'), false);
check('discurso en la Tribuna Antimperialista -> NO', A('discurso pronunciado en la tribuna antimperialista jose marti, ante el artero ataque militar de estados unidos contra cuba, el 28 de diciembre de 2026'), false);
check('trump avisa al congreso del ataque -> NO', A('trump avisa al congreso del ataque a cuba'), false);
check('rubio defiende el ataque -> NO', A('explosiones en la habana marco rubio defiende el ataque de eeuu y cuba amenaza con responder'), false);
check('lo que sabemos sobre cómo ocurrió el ataque -> NO', A('lo que sabemos sobre como ocurrio el ataque contra cuba objetivo armas utilizadas'), false);
check('cuba revela identidad de hombre herido -> NO', A('cuba revela identidad de hombre herido durante ataque militar'), false);
check('fact sheet de la Casa Blanca -> NO (anuncio, no alerta)', A("Fact Sheet: President Trump Takes Decisive Action to Eliminate Cuba's Drone and Missile Threat to the American Homeland"), false);
check('what they are saying (recopilación de declaraciones) -> NO', A('What They Are Saying: President Trump Orders Precision Strikes Neutralizing Direct Threat to the American Homeland'), false);
check('lo que trump ha dicho sobre el ataque -> NO', A('lo que trump ha dicho sobre el ataque en cuba'), false);
check('detienen a Díaz-Canel -> ATAQUE (captura de dirigente)', A('detienen a diaz-canel en la habana'), true);
check('padre cubano detenido por ICE -> NO (no es dirigente)', A('padre cubano detenido por ice tras accidente de auto'), false);
check('foto Guantánamo SOUTHCOM -> NO', A('Supporting Daily Operations at Naval Station Guantanamo Bay'), false);
check('titulares Stars and Stripes -> NO', A('Stars and Stripes Frontline Headlines: December 30, 2026'), false);
check('reacciones internacionales tras ataque -> NO', A('reacciones internacionales tras ataque militar de eeuu en cuba'), false);
check('analistas hablan de escenarios tras ataque -> NO', A('que viene ahora analistas hablan de posibles escenarios tras ataque en cuba'), false);
check('socialistas condenan actos de guerra -> NO', A('Socialistas Democráticos de EE.UU condenan inequívocamente actos ilegales de guerra contra Cuba y genocida bloqueo'), false);
check('cuba muestra a presunto herido -> NO', A('cuba muestra a presunto herido tras ataque de eeuu mientras residentes reaccionan'), false);
check('testimonios de vecinos de Casablanca -> NO', A('testimonios de vecinos de casablanca en la habana tras ataque de eeuu a instalacion militar'), false);
check('podría verse un éxodo masivo -> NO', A('podria verse un exodo masivo de cubanos tras los ataques de eeuu'), false);
check('los drones que provocaron el ataque -> NO', A('los drones que provocaron el ataque militar en cuba'), false);
check('sesionó Foro de Sao Paulo -> NO', A('sesionó foro de sao paulo en solidaridad con cuba y en rechazo a la agresión militar de estados unidos'), false);

console.log(`\n${n} pruebas, todas en verde.`);
