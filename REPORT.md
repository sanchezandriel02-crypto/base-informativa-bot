# Informe: bot de Discord «Base Informativa»

Fecha: 2026-12-31. Estado: **código construido y verificado en modo de prueba (dry-run). Sin publicar nada en el servidor real.** Actualizado el 2026-12-31 por la tarde: hosting gratis (GitHub Actions), backfill 28–31 y módulo de vuelos militares (ver «Actualización 2026-12-31» al final).

## Archivos creados

`workspace/base-informativa-bot/`:

- `package.json` — Node.js, dependencias `discord.js` y `rss-parser`.
- `src/index.js` — arranque, ciclo de revisión, primera ejecución (siembra sin publicar), `--dry-run`, `--once`, `--backfill N`.
- `src/poller.js` — descarga de RSS (30 s de tiempo límite, validación de que la respuesta es un feed) y de sitemaps (Telemundo 51).
- `src/filter.js` — filtro Cuba / Cuba-EEUU y detección de urgencia (insensible a mayúsculas, acentos, espacios y puntuación).
- `src/store.js` — `data/seen.json`, anti-duplicados (7 días, máx. 2000 entradas).
- `src/poster.js` — embeds de Discord con fuente, enlace original y hora (ET).
- `config/sources.json` — allowlist cerrada: 19 fuentes, 12 activas. Cada una con método, canal, filtro, estado de verificación y notas.
- `.env.example`, `.gitignore`, `base-informativa.service` (systemd), `README.md` (instalación paso a paso), `REPORT.md` (este archivo).

## Prueba realizada (dry-run, sin tocar Discord)

Comando: `node src/index.js --dry-run --once --limit 3` (repetido en 3 ciclos tras corregir fallos).

- **Ciclo final: 17 ítems que se publicarían** (con límite 3 por fuente): 2 de Presidencia, 3 de Granma, 2 de Cubadebate, 3 de Casa Blanca, 1 de acciones presidenciales, 1 de SOUTHCOM vía DVIDS, 3 de Telemundo 51. Varios marcados 🚨 urgentes (también a #alertas) por mencionar ataque/sanciones.
- **Filtro comprobado con 5/5 casos unitarios**: pasa «Sesiona el Consejo de Seguridad de la ONU tras agresión del gobierno de EE. UU. contra Cuba», rechaza «El Real Madrid gana la liga» y «Air National Guard 2026: Record deployments».
- **Fallos encontrados y corregidos durante la prueba**: timeout de 20 s insuficiente para Cubadebate (ahora 30 s); contador de dry-run que siempre decía 0; validación de que la respuesta es un feed RSS (la página de error 403 de state.gov se colaba como «0 ítems»); Telemundo: RSS vacío → sitemap, y título derivado del slug fallaba porque la URL termina en ID numérico; filtro que no reconocía «EE. UU.» con espacios (ahora comparación compacta sin puntuación).
- **No se publicó nada en el servidor real**, como se pidió. No hay token configurado: `.env` no existe, solo `.env.example`.

## Cobertura de fuentes — qué funciona y qué no

| Fuente | Método | Estado el 2026-12-31 | Evidencia |
|---|---|---|---|
| Presidencia de Cuba | RSS directo | ✅ Verificado | HTTP 200, 10 ítems |
| Granma | RSS directo | ✅ Verificado | HTTP 200, 30 ítems |
| Cubadebate | RSS directo | ✅ Verificado | HTTP 200, 10 ítems (lento; 30 s) |
| Casa Blanca — Noticias | RSS directo | ✅ Verificado | HTTP 200, 30 ítems |
| Casa Blanca — Acciones presidenciales | RSS directo | ✅ Verificado | HTTP 200, 30 ítems |
| DVIDS — Noticias del Depto. de Defensa | RSS directo | ✅ Verificado | HTTP 200, 20 ítems |
| Telemundo 51 | Sitemap | ✅ Verificado | RSS vacío (0 ítems); sitemap 200 con 1184 URLs en diciembre, 236 sobre Cuba |
| SOUTHCOM vía DVIDS | RSS directo | ⚠️ Parcial | HTTP 200, ~420 ítems, pero el feed por slug no parece filtrar por unidad (devuelve contenido general). Lo cubre DVIDS News + filtro Cuba |
| MINREX (Cancillería de Cuba) | RSS directo | ❌ No verificado | Servidor corta la conexión (curl exit 52). Reintentar desde el VPS |
| Departamento de Estado de EEUU | RSS directo | ❌ No verificado | Feed 200 pero VACÍO (0 ítems) y 403 intermitente «Technical Difficulties» |
| Embajada de EEUU en La Habana | RSS directo | ❌ No verificado | 403 «Technical Difficulties» |
| FAA | RSS directo | ❌ No verificado | Akamai 403; ruta exacta sin confirmar |
| southcom.mil directo | RSS directo | ❌ No verificado | Akamai 403 |
| jcs.mil / navy.mil / af.mil | RSS directo | ❌ No verificado | Akamai 403; army.mil/rss 404 |
| Trump en X (@realDonaldTrump) | RSSHub | ❌ Sin cobertura | RSSHub público 404 para Twitter |
| Rubio en X (@SecRubio) | RSSHub | ❌ Sin cobertura | RSSHub público 404. Cubierto por RSS del Depto. de Estado |
| SOUTHCOM en X (@Southcom) | RSSHub | ❌ Sin cobertura | RSSHub público 404. Cubierto por DVIDS |
| DoD en X (@DeptofDefense) | RSSHub | ❌ Sin cobertura | RSSHub público 404. Cubierto por DVIDS |
| Estado Mayor Conjunto en X (@thejointstaff) | RSSHub | ❌ Sin cobertura | RSSHub público 404. Cubierto por DVIDS |
| Díaz-Canel en Instagram | RSSHub | ❌ Sin cobertura | RSSHub público restringe Instagram (403) |
| Presidencia de Cuba en Facebook | RSSHub | ❌ Sin cobertura | Facebook no tiene RSS; RSSHub no fiable |

**Conclusión honesta sobre X/Instagram/Facebook:** sin API de pago de X (plan Basic, ~100 USD/mes) ni RSSHub propio (fiabilidad baja por el muro de login de X desde 2023), esas cuentas **no se pueden seguir de forma fiable**. Sus comunicados llegan igualmente por las vías oficiales con RSS: Casa Blanca, Departamento de Estado, DVIDS y Presidencia. El feed de búsqueda de DVIDS (`/rss/search?q=cuba`) **no se usa**: comprobado que ignora la consulta y devuelve lo último sin filtrar.

## HECHO por el agente principal (tarea de navegador, 2026-12-31)

- Aplicación «Base Informativa» creada (ID 1588128320007184407), bot #9771, sin intents privilegiados. Token generado y visible en la página del Bot del Portal de Desarrolladores para que Mr Sanchez lo copie (nunca por chat).
- Bot invitado al servidor «Base Informativa» (guild 1588122568072761396, verificado que Mr Sanchez es el propietario) con permisos Ver canales, Enviar mensajes, Insertar enlaces y Gestionar canales. Aparece desconectado hasta que se ponga en marcha con su token.
- Canales creados: #comunicados-cuba (1588130336548593774), #eeuu-cuba (1588130366814814358), #prensa-verificada (1588130396699369663), #alertas (1588130426994819083).
- `.env` creado con el servidor y los 4 canales; solo falta `DISCORD_TOKEN`.

## Lo que falta del propietario (actualizado)

1. **Token del bot: NO va en el `.env`.** Va como secreto `DISCORD_TOKEN` del repositorio de GitHub (Settings → Secrets and variables → Actions → New repository secret). Lo coloca el agente principal por navegador, nunca por chat. Sin ese secreto el workflow no puede publicar.
2. **Cuenta gratuita de GitHub** (si no tiene una) y crear el repositorio `base-informativa-bot` (público, recomendado) con este código. Ver el paso a paso en el README, sección «Hosting gratis con GitHub Actions».
3. **Canal #vuelos-militares por crear** en el servidor (tarea de navegador) y su ID como variable del repo `CHANNEL_VUELOS_MILITARES`. Sin él, el bot salta los avisos de vuelos sin fallar.
4. **(Opcional, recomendado) Cuenta gratuita de OpenSky** para los vuelos militares (secretos `OPENSKY_CLIENT_ID` y `OPENSKY_CLIENT_SECRET`). Sin ella funciona en modo anónimo, pero en GitHub la IP es compartida y la cuota anónima puede agotarse.
5. **Reintentar desde GitHub Actions** las fuentes no verificadas (MINREX, Departamento de Estado, Embajada en La Habana, FAA, southcom.mil): si allí responden, se pone `verified: true` en `config/sources.json`; si no, `enabled: false`. El VPS ya no hace falta para esto: el hosting elegido es GitHub Actions.

## Actualización 2026-12-31 (tarde): hosting gratis, backfill 28–31 y vuelos militares

### Hosting elegido: GitHub Actions (gratis, sin VPS)

- Workflow en `.github/workflows/poll.yml`: cron cada 15 min + ejecución manual con backfill. Persiste lo visto (`data/seen.json`, `data/seen-flights.json`) con commit al repo y un heartbeat diario (`data/last-run.json`) para que GitHub no desactive el cron a los 60 días sin actividad.
- Cambios para que funcione: `src/index.js` ahora lee también las variables del entorno del proceso (el workflow pasa los secretos/variables sin escribir `.env`); `.gitignore` ya NO ignora `data/seen.json` (antes sí: con Actions eso habría hecho que republicara todo en cada ciclo).
- Evaluadas y descartadas: Cloudflare Workers (habría que reescribir el bot: no corre discord.js) y Netlify Scheduled Functions (habría que añadir otro almacén para lo visto). Ambas viables, pero con más fricción.
- Coste: 0 con repo público (Actions ilimitadas). En repo privado el plan gratis da 2.000 min/mes y 96 ejecuciones/día lo superan: habría que pasar el cron a cada hora.

### Backfill 28–31 de diciembre (dry-run)

- Comando: `node src/index.js --dry-run --once --since 2026-12-28` (nueva opción `--since`, filtra por fecha de publicación).
- **Resultado: 132 ítems se publicarían** (55 de ellos urgentes → también a #alertas; 187 mensajes en total en la primera ejecución). Por canal: #prensa-verificada 99, #comunicados-cuba 27, #eeuu-cuba 6. Por día: 28 dic 36, 29 dic 37, 30 dic 47, 31 dic 12. Por fuente: Telemundo 51 (99), Granma (13), Presidencia (7), Cubadebate (7), Casa Blanca Noticias (4), Casa Blanca Acciones (1), SOUTHCOM vía DVIDS (1). Lista exacta en `BACKFILL-2026-12-31.md`.
- **Corrección del lector de sitemaps** (`src/poller.js`): los artículos de Telemundo que son vídeos no traen `<lastmod>` pero sí `<video:publication_date>`; ahora se usa esa fecha como respaldo. Antes 138 ítems quedaban sin fecha; ahora todos tienen fecha.
- **Lo que NO se pudo recuperar:** MINREX (corta la conexión), Departamento de Estado (feed vacío), Embajada en La Habana (403), FAA (403), Granma solo llega al 29-12 y Cubadebate al 30-12 (lo del 28-12 ya salió de sus feeds), DVIDS solo 1 ítem con Cuba en la ventana, y X/Instagram/Facebook sin cobertura sin pagar. Detalle en `BACKFILL-2026-12-31.md`.
- La primera ejecución real (o del workflow) usa `--backfill 150 --since 2026-12-28`: publica los 132 y a partir de ahí solo lo nuevo cada 15 minutos.

### Vuelos militares cerca de Cuba (nuevo módulo)

- Código: `src/flights.js` + `src/poster.js` (`buildFlightEmbed`/`postFlight`), config en `config/sources.json` → `flights`.
- Fuente: **OpenSky Network** (gratis). Zona: 200 millas náuticas (~370 km) desde la costa de Cuba (bbox lat 16,4–26,7, lon −88,6–−70,4; ~187 grados² = 3 créditos por consulta; 96 consultas/día = 288 créditos/día; anónimo 400/día, cuenta gratuita 4.000/día por OAuth2). Detección por indicativo militar (RCH, CNV, PAT, SAM, SPAR, JOSA, VV, RFR, RRR, CTM, BAF). Anti-spam: un avión se avisa una sola vez; reaviso solo si desaparece más de 24 h (`data/seen-flights.json`).
- Aviso en **#vuelos-militares** (canal por crear): indicativo, altitud, velocidad, posición, rumbo y enlace de seguimiento. Tipo de aeronave: «no disponible» (el endpoint de metadatos de OpenSky ya no existe, 410 Gone).
- **Prueba en seco (2026-12-31 ~05:02 EST): 19 aviones en la zona, 0 militares.** En ese momento solo había tráfico civil (AAL, DAL, UAL, JBU…). Detección de indicativos comprobada 18/18 en pruebas unitarias.
- **Límites honestos:** FlightRadar24 no tiene API gratuita; ADS-B Exchange no tiene plan gratuito (Community 10 USD/mes). OpenSky solo ve aviones que transmiten ADS-B con indicativo militar; los que llevan el transpondedor apagado o usan indicativo civil no aparecen. No es un radar.
- Variables: `CHANNEL_VUELOS_MILITARES` (vacía hasta crear el canal), `OPENSKY_CLIENT_ID` / `OPENSKY_CLIENT_SECRET` (opcionales, cuenta gratuita).

## Actualización 2026-12-31 (noche): texto completo + botón Verificar, #ataques-militares y canal por fuente

### Formato nuevo: la noticia se lee entera en el canal

- **Antes (formato de la primera ejecución):** embed con solo título + enlace a la fuente. Mr Sanchez exigió que la información se lea completa directamente en el canal, escrita, y que no haya enlaces visibles en el mensaje.
- **Ahora:** cada noticia se publica como un embed de solo texto: título (con 🚨 si es urgente), el cuerpo completo de la noticia escrito, y al pie solo «Fuente: X · Publicado: fecha (ET)». **Ningún enlace visible** en el mensaje: ni la URL, ni un «leer más» con enlace. Debajo del embed va un **botón de enlace «Verificar»** (discord.js `ActionRow` + `Button` estilo Link) que abre la página de la fuente original. Si el texto supera ~3.800 caracteres se divide en varios mensajes seguidos (hilo de la misma noticia), hasta 5 partes (~19.000 caracteres); si aún sobra, el último trozo se corta con « …» y el pie añade «texto completo en la fuente». Nada se inventa: todo el texto sale de la fuente.
- **Cuerpo completo:** los RSS oficiales traen solo extracto (Granma ~400 caracteres, Presidencia ~215, Cubadebate ~682, Casa Blanca ~647). Cuando el extracto es corto (<800 caracteres) o vacío, el bot descarga la página del artículo y extrae el texto principal (sin dependencias: JSON-LD `articleBody` → párrafos de `<article>`/`<main>` filtrando boilerplate → `og:description`). Los vídeos de Telemundo (62 de sus 99 ítems del backfill) no tienen artículo de texto: se publica su `og:description`. Si tras RSS + página no hay texto legible (<40 caracteres), el ítem queda **en revisión: no se publica vacío y no se marca como visto**, para reintentarlo en el próximo ciclo.
- **Cambios de código:** `src/poller.js` reescrito (extracción de artículo, `fetchArticleText`, `extractArticleText`, constantes `SHORT_BODY_CHARS=800`, `MIN_BODY_CHARS=40`, `MAX_BODY_CHARS=12000`); `src/poster.js` reescrito (`buildMessageParts`, `renderMessage`, botón Verificar, `MAX_EMBED_DESC=3800`, `MAX_PARTS=5`); `src/index.js` (`ensureBodies` con 3 descargas a la vez, urgencia recalculada con el cuerpo, desglose por canal); `src/filter.js` (urgencia y ataques miran título + resumen + cuerpo).

### Canal nuevo #ataques-militares

- Todo lo relacionado con ataques militares en Cuba, de Cuba a EEUU o de EEUU a Cuba va a **#ataques-militares** como canal principal, por detección de palabras clave (`keywords.attack` en `config/sources.json`, en español e inglés: ataque, ataque aéreo, bombardeo, misil, caza, F-35, incursión, agresión militar, invasión, operación militar, airstrike, missile, fighter jet, bombing, etc.). «Caza» solo cuenta en compuestos («avión de caza», «caza bombardero», «caza F-35»); «agresión» sola no cuenta, solo «agresión militar». Los urgentes se copian además a #alertas, como hasta ahora. Si `CHANNEL_ATAQUES` está vacío, el ataque cae en su canal de origen con aviso en el log (no se pierde). Variable del repo: `CHANNEL_ATAQUES` (canal por crear en Discord).

### Cada fuente en su propio canal (los canales agrupados desaparecen)

- Ya no hay #comunicados-cuba, #eeuu-cuba ni #prensa-verificada: **se borran** en Discord. Cada fuente publica en su propio canal: presidencia-cuba → #presidencia-cuba, minrex → #minrex, granma → #granma, cubadebate → #cubadebate, whitehouse-news → #casa-blanca-noticias, whitehouse-actions → #casa-blanca-acciones, state-dept → #departamento-de-estado, us-embassy-havana → #embajada-eeuu-habana, faa → #faa, dvids-news → #dvids, southcom-dvids → #southcom, telemundo51 → #telemundo-51. Se mantienen #alertas (copias de los urgentes), #ataques-militares y #vuelos-militares.
- Variables del repo (una por canal, vacías hasta crear el canal y poner su ID): `CHANNEL_PRESIDENCIA_CUBA`, `CHANNEL_MINREX`, `CHANNEL_GRANMA`, `CHANNEL_CUBADEBATE`, `CHANNEL_CASA_BLANCA_NOTICIAS`, `CHANNEL_CASA_BLANCA_ACCIONES`, `CHANNEL_DEPARTAMENTO_ESTADO`, `CHANNEL_EMBAJADA_HABANA`, `CHANNEL_FAA`, `CHANNEL_DVIDS`, `CHANNEL_SOUTHCOM`, `CHANNEL_TELEMUNDO51` (+ `CHANNEL_ATAQUES`, `CHANNEL_ALERTAS`, `CHANNEL_VUELOS_MILITARES`). Si el canal de una fuente no está configurado, sus ítems fallan al publicar con un error claro y se reintentan en el próximo ciclo; el resto de canales sigue funcionando (el bot ya no se niega a arrancar por un canal sin configurar; solo #alertas sigue siendo obligatorio al arrancar).

### Verificación dry-run con el formato nuevo (2026-12-31 ~05:34 EST)

- Comando: `node src/index.js --dry-run --once --since 2026-12-28` (con los canales por fuente y el formato nuevo). Sintaxis OK en los 7 JS, `sources.json` válido, `poll.yml` y `purge.yml` YAML válidos.
- **Resultado: 131 ítems se publicarían** (132 pasan el filtro; 1 queda en revisión por no tener texto legible: el vídeo de Telemundo «en video asi se vio el ataque de estados unidos en cuba», cuya página no trae `og:description` ni texto). Por canal de origen: #Telemundo 51 98, #Granma 13, #Presidencia de Cuba 7, #Cubadebate 7, #Casa Blanca — Noticias 4, #Casa Blanca — Acciones 1, #SOUTHCOM 1. **Urgentes: 93** (copias a #alertas). **Ataques detectados: 100.** Total de mensajes Discord en la republicación: 308 (176 mensajes principales contando trozos divididos + 132 copias a #alertas).
- **Consecuencia importante a decidir:** con `CHANNEL_ATAQUES` configurado, los 100 ataques irían a #ataques-militares y **6 canales por fuente quedarían vacíos en este backfill** (#Granma 0, #Presidencia 0, #Cubadebate 0, #Casa Blanca — Noticias 0, #Casa Blanca — Acciones 0, #SOUTHCOM 0; solo #Telemundo 51 conservaría 31 de sus 98). Es lo que pide la regla tal como está definida («todo lo relacionado con ataques militares»): en la ventana 28–31 de diciembre, justo después del ataque, prácticamente todo lo oficial es sobre el ataque. Si se quiere que los canales por fuente conserven contenido en semanas así, habría que estrechar la detección de ataques (por ejemplo, solo por el titular, o solo cuando el ataque es el tema principal del artículo), pero eso es una decisión del propietario, no un cambio aplicado.
- **4 ejemplos renderizados y verificados** (título, cuerpo completo, pie y botón Verificar; sin enlaces visibles en el embed): Granma «El problema entre los dos países es la agresión de EE. UU. contra Cuba» (1.409 caracteres, 1 mensaje, urgente + ataque); Telemundo 51 «eeuu prepara planes de contingencia ante posibles represalias de cuba y un eventual colapso del regimen» (1.363 caracteres, 1 mensaje, urgente + ataque); urgente: discurso de Díaz-Canel en la Tribuna Antimperialista (12.000 caracteres, 4 mensajes, urgente + ataque); ataque sin urgencia: «Un año que cabe en las manos de un pueblo» (6.661 caracteres, 2 mensajes, ataque sí, urgente no → solo a #ataques-militares, sin copia a #alertas).
- **Fiabilidad de la extracción:** Granma devuelve HTTP 500 de forma intermitente (comprobado en las pruebas); cuando la página falla, el bot publica el extracto del RSS en vez de nada (nunca un mensaje vacío). La deduplicación de la entradilla repetida de Granma y el filtrado de líneas de boilerplate («Noticias de Florida 24/7…») están comprobados.

### Archivos cambiados (listos para re-subir al repo)

- `src/poller.js` (reescrito: extracción de artículo + constantes), `src/poster.js` (reescrito: embed solo texto + botón Verificar + colores/etiquetas de los 12 canales nuevos), `src/filter.js` (urgencia y ataques con el cuerpo completo), `src/index.js` (cuerpos, destino por ítem, 12 variables nuevas, arranque sin exigir los 12 canales), `config/sources.json` (canal por fuente + `keywords.attack` + nota de Telemundo), `.github/workflows/poll.yml` (12 variables de canal), `.env.example` (12 variables), `scripts/purge-channels.js` (creado: limpieza única), `.github/workflows/purge.yml` (creado: workflow manual de limpieza), `README.md` y `REPORT.md` (este informe).

### Limpieza ÚNICA de lo publicado en formato antiguo + republicación del backfill

1. **Crear los 13 canales nuevos** en Discord (#presidencia-cuba, #minrex, #granma, #cubadebate, #casa-blanca-noticias, #casa-blanca-acciones, #departamento-de-estado, #embajada-eeuu-habana, #faa, #dvids, #southcom, #telemundo-51, #ataques-militares) y poner sus IDs como variables del repo (las 12 `CHANNEL_*` + `CHANNEL_ATAQUES`).
2. **Re-invitar al bot añadiendo «Gestionar mensajes»**: `https://discord.com/oauth2/authorize?client_id=1588128320007184407&permissions=27664&scope=bot` (27664 = 19472 actuales + 8192). Sin ese permiso el bot no puede borrar mensajes. Comprobar en Ajustes del servidor → Roles → «Base Informativa» que «Gestionar mensajes» está activado.
3. **Borrar los 3 canales agrupados antiguos** en Discord (clic derecho → Eliminar canal): #comunicados-cuba, #eeuu-cuba, #prensa-verificada. Al borrar un canal se borran todos sus mensajes a la vez: no hace falta purgarlos. Es la opción recomendada frente a purgarlos y mantenerlos, porque esos canales ya no existen en la configuración y habría que actualizar sus IDs en el repo y en el workflow si se recrearan.
4. **Subir el código nuevo al repo** (incluidos `scripts/purge-channels.js` y `.github/workflows/purge.yml`).
5. **Correr la limpieza UNA vez**: GitHub → repo → Actions → «Limpiar canales (una sola vez)» → Run workflow. Borra todos los mensajes de #alertas (~55 copias urgentes en formato antiguo; #vuelos-militares está vacío, se incluye por seguridad). Es un workflow manual sin cron: no se vuelve a limpiar; las publicaciones nuevas simplemente se añaden. Después de usarlo se pueden borrar `purge.yml` y `scripts/purge-channels.js`.
6. **Resetear `data/seen.json` en el repo** (vaciarlo o borrarlo, por ejemplo desde la web de GitHub: abrir el archivo → botón de papelera → Commit). Es imprescindible: la primera ejecución ya marcó los 132 ítems como vistos, y el bot salta los ítems vistos antes de mirar el backfill; solo poner el input `backfill` NO basta. Con `seen.json` vacío, la siguiente ejecución (programada o manual) hace el backfill sola.
7. **Republicar**: Actions → «Publicar noticias (Base Informativa)» → Run workflow → poner `backfill` = 150 (y `since` = 2026-12-28). Publica los 131 ítems con el formato nuevo en sus canales (100 a #ataques-militares, 31 a #telemundo-51, 93 copias a #alertas). Verificar que la ejecución sale en verde y que los mensajes llegan con texto completo + botón Verificar.
- **Orden:** purgar y borrar los canales viejos PRIMERO, y resetear `seen.json` DESPUÉS (si se resetea antes, la siguiente ejecución programada republicaría en canales aún sucios).
