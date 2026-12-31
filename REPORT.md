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
3. **Canal #vuelos-militares** en el servidor: ya creado el 2026-12-31 (ID 1588139555641499790, variable del repo `CHANNEL_VUELOS_MILITARES`). Sin él, el bot salta los avisos de vuelos sin fallar.
4. **(Ya no hace falta) Cuenta de OpenSky:** la fuente de vuelos pasó a adsb.lol el 2026-12-31 (gratis, sin clave). Los secretos `OPENSKY_CLIENT_ID` / `OPENSKY_CLIENT_SECRET`, si existen en el repo, ya no se usan y se pueden borrar.
5. **Reintentar desde GitHub Actions** las fuentes no verificadas (MINREX, Departamento de Estado, Embajada en La Habana, FAA, southcom.mil): si allí responden, se pone `verified: true` en `config/sources.json`; si no, `enabled: false`. El VPS ya no hace falta para esto: el hosting elegido es GitHub Actions.

## Actualización 2026-12-31 (tarde): hosting gratis, backfill 28–31 y vuelos militares

### Hosting elegido: GitHub Actions (gratis, sin VPS)

- Workflow en `.github/workflows/poll.yml`: cron cada 5 min + ejecución manual con backfill. Persiste lo visto (`data/seen.json`, `data/seen-flights.json`) con commit al repo y un heartbeat diario (`data/last-run.json`) para que GitHub no desactive el cron a los 60 días sin actividad.
- Cambios para que funcione: `src/index.js` ahora lee también las variables del entorno del proceso (el workflow pasa los secretos/variables sin escribir `.env`); `.gitignore` ya NO ignora `data/seen.json` (antes sí: con Actions eso habría hecho que republicara todo en cada ciclo).
- Evaluadas y descartadas: Cloudflare Workers (habría que reescribir el bot: no corre discord.js) y Netlify Scheduled Functions (habría que añadir otro almacén para lo visto). Ambas viables, pero con más fricción.
- Coste: 0 con repo público (Actions ilimitadas). En repo privado el plan gratis da 2.000 min/mes y 288 ejecuciones/día lo superan: habría que pasar el cron a cada hora.

### Backfill 28–31 de diciembre (dry-run)

- Comando: `node src/index.js --dry-run --once --since 2026-12-28` (nueva opción `--since`, filtra por fecha de publicación).
- **Resultado: 132 ítems se publicarían** (55 de ellos urgentes → también a #alertas; 187 mensajes en total en la primera ejecución). Por canal: #prensa-verificada 99, #comunicados-cuba 27, #eeuu-cuba 6. Por día: 28 dic 36, 29 dic 37, 30 dic 47, 31 dic 12. Por fuente: Telemundo 51 (99), Granma (13), Presidencia (7), Cubadebate (7), Casa Blanca Noticias (4), Casa Blanca Acciones (1), SOUTHCOM vía DVIDS (1). Lista exacta en `BACKFILL-2026-12-31.md`.
- **Corrección del lector de sitemaps** (`src/poller.js`): los artículos de Telemundo que son vídeos no traen `<lastmod>` pero sí `<video:publication_date>`; ahora se usa esa fecha como respaldo. Antes 138 ítems quedaban sin fecha; ahora todos tienen fecha.
- **Lo que NO se pudo recuperar:** MINREX (corta la conexión), Departamento de Estado (feed vacío), Embajada en La Habana (403), FAA (403), Granma solo llega al 29-12 y Cubadebate al 30-12 (lo del 28-12 ya salió de sus feeds), DVIDS solo 1 ítem con Cuba en la ventana, y X/Instagram/Facebook sin cobertura sin pagar. Detalle en `BACKFILL-2026-12-31.md`.
- La primera ejecución real (o del workflow) usa `--backfill 150 --since 2026-12-28`: publica los 132 y a partir de ahí solo lo nuevo cada 5 minutos.

### Vuelos militares cerca de Cuba (nuevo módulo)

- Código: `src/flights.js` + `src/poster.js` (`buildFlightEmbed`/`postFlight`), config en `config/sources.json` → `flights`.
- Fuente: **adsb.lol** (`https://api.adsb.lol/v2/mil`, gratis, sin clave). Zona: 200 millas náuticas (~370 km) desde la **costa** de Cuba (distancia al punto más cercano de una lista de puntos de la costa en `src/flights.js`; el bbox antiguo dejaba fuera aviones al norte de Cuba que sí estaban a menos de 200 mn de la costa). Detección: `/v2/mil` ya solo devuelve militares que transmiten ADS-B, con tipo de aeronave; **no hace falta el indicativo** (un militar sin indicativo también se avisa; la lista de prefijos de `callsignPrefixes` queda como referencia secundaria). Anti-spam: un avión se avisa una sola vez; el estado vive en `data/seen-flights.json` (retención 7 días).
- Aviso en **#vuelos-militares** (canal creado, ID 1588139555641499790): **embed con todos los datos** (modelo, indicativo, matrícula/hex, altitud, velocidad, rumbo, posición, distancia a la costa en mn, tiempo estimado hasta la costa y tiempo detectado en la zona) y la **foto del modelo subida como PNG adjunto** (`assets/flights/`, un PNG por tipo + genérico). Sin enlace ni campo de seguimiento en vivo: no es rastreo 24/7.
- **Prueba en seco (2026-12-31 ~05:02 EST): 19 aviones en la zona, 0 militares.** En ese momento solo había tráfico civil (AAL, DAL, UAL, JBU…). Detección de indicativos comprobada 18/18 en pruebas unitarias.
- **Límites honestos:** FlightRadar24 no tiene API gratuita; ADS-B Exchange no tiene plan gratuito (Community 10 USD/mes). OpenSky solo ve aviones que transmiten ADS-B con indicativo militar; los que llevan el transpondedor apagado o usan indicativo civil no aparecen. No es un radar.
- Variables: `CHANNEL_VUELOS_MILITARES` (canal creado, ID 1588139555641499790). `OPENSKY_CLIENT_ID` / `OPENSKY_CLIENT_SECRET` ya no se usan (fuente cambiada a adsb.lol el 2026-12-31; ver la actualización al final de este informe).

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

## Actualización 2026-12-31 (madrugada): vuelos con adsb.lol, embed + foto PNG, transpondedor y revisión cada 5 minutos

### Por qué se cambió la fuente

OpenSky no veía los aviones que FlightRadar24 sí mostraba: el 2026-12-31 ~05:59 EST, FR24 mostraba un KC-135R (matrícula 63-8888, indicativo MCF) haciendo círculos al este de Cuba cerca de Moa, y OpenSky devolvía 0 militares en la zona. Además OpenSky no da el tipo de aeronave (su endpoint de metadatos ya no existe, 410 Gone) y su cuota anónima fallaba desde GitHub Actions (429, IP compartida). **OpenSky queda eliminado del código** (no se mantiene como respaldo: complicaba el código sin aportar nada que adsb.lol no dé mejor).

### Fuente nueva: adsb.lol

- `https://api.adsb.lol/v2/mil` (gratis, sin clave, timeout 20 s): lista mundial de aviones militares que transmiten ADS-B, con tipo ICAO (`t`: K35R, C17, C130, P8, RQ4…), indicativo (`flight`, puede venir vacío), matrícula (`r`), hex ICAO24, lat/lon, altitud, velocidad, rumbo y squawk. El endpoint `/v2/lat/{lat}/lon/{lon}/dist/{dist}` tiene tope de 250 mn (403 si se pasa): no se usa; se descarga `/v2/mil` y se filtra en el bot.
- **Zona: 200 mn desde la costa** (`flights.js`, `CUBA_COAST_POINTS`, 17 puntos; haversine al punto más cercano). No se usa solo el bbox: un avión al norte de Cuba (p. ej. el C-17 RCH154 a 242,5 mn) puede estar a menos de 200 mn de la costa y el bbox lo dejaba fuera; con la distancia a la costa se mide bien.
- **Detección sin indicativo:** un militar sin indicativo (hex en `/v2/mil`) también se detecta. La lista de 22 prefijos de indicativo (`callsignPrefixes` en `config/sources.json`) queda como referencia secundaria, no como filtro.
- **Modelo:** mapeo de códigos a nombre completo (`MODEL_NAMES` en `src/flights.js`: K35R → KC-135R Stratotanker, C17 → C-17 Globemaster III, C130 → C-130 Hercules, C30J → C-130J Super Hercules, C27J → C-27J Spartan, C295 → C-295, P8 → P-8A Poseidon, RQ4 → RQ-4 Global Hawk, RC135 → RC-135 Rivet Joint, U2 → U-2 Dragon Lady, E3 → E-3 Sentry (AWACS), E6 → E-6B Mercury, KC46 → KC-46 Pegasus, E4 → E-4B Nightwatch, Q9 → MQ-9 Reaper, B350 → Beechcraft King Air 350, TUCR → A-29 Super Tucano; desconocido → «Tipo <código>»).

### Formato del aviso: embed + foto PNG adjunta, un solo mensaje

- Cada avión se publica **una sola vez, en un solo mensaje**: un **embed de Discord** (no un mensaje de texto normal) con modelo, indicativo, matrícula/hex, altitud, velocidad, rumbo, posición, distancia a la costa (mn), tiempo estimado hasta la costa a la velocidad actual y tiempo detectado en la zona. **Sin enlace ni campo de seguimiento en vivo**: no es rastreo 24/7.
- **Foto:** el bot sube automáticamente el PNG del modelo como archivo adjunto (`AttachmentBuilder`) y lo muestra en el embed con `attachment://`. Los PNG viven en el repo, en `assets/flights/` (K35R, C17, C130, P8, RQ4, RC135, U2, E3, E6, KC46, E4, TUCR y `generic.png` como fallback), convertidos desde fotos de Wikimedia Commons (dominio público, del Departamento de Defensa de EEUU; procedencia en `assets/flights/README.md`). Si el tipo no tiene PNG propio, se usa el genérico. Las fotos se suben al repo una vez; en cada ciclo el bot solo adjunta el PNG que corresponde al tipo detectado.
- **Transpondedor apagado/encendido (sustituye la regla anterior de «reaviso solo si desaparece más de 24 h»):** el estado de cada avión vive en `data/seen-flights.json` (`in-zone` / `gone-pending` / `gone`, con última posición, altitud, velocidad, rumbo y hora de última vista; retención 7 días). Si un avión desaparece, se confirma en **2 revisiones seguidas** (~10 min con el ciclo de 5 min) y entonces se publica «apagó el transpondedor» con la **última ubicación conocida** y toda la información que se tenga (se aclara que también pudo salir del radio de 200 mn). Si vuelve a transmitir, se publica «encendió el transpondedor» con la ubicación donde reapareció, el modelo, la matrícula y toda la información. La reaparición siempre se avisa con su mensaje propio.

### Intervalo: cada 5 minutos

- Cron de `.github/workflows/poll.yml`: `'*/15 * * * *'` → `'*/5 * * * *'` (afecta a noticias y vuelos juntos). 5 minutos es lo más rápido que permite GitHub Actions (mínimo de 5 minutos entre ejecuciones programadas); **para revisiones cada 1 minuto haría falta correr el bot en un VPS** en vez de en GitHub Actions. La concurrencia ya está con `cancel-in-progress: false`: si una ejecución tarda más de 5 minutos, GitHub encola la siguiente sin solaparse.
- La confirmación de desaparición del transpondedor en 2 revisiones seguidas pasa de ~30 min a ~10 min con este intervalo.

### Avistamientos manuales (solo visibles en FR24)

- Entrada nueva `manual_flights` en `workflow_dispatch` de `poll.yml` (variable de entorno `MANUAL_FLIGHTS`): un JSON con una lista de avistamientos — `type`, `callsign`, `registration`, `hex`, `altFt`, `speedKt`, `track`, `lat`, `lon`, `distNm` (opcional, se calcula a la costa si no viene), `source` (por defecto «FlightRadar24»). Cada uno se publica con el **mismo embed (con su PNG)** en #vuelos-militares, sin tocar el anti-duplicados de los detectados automáticamente. Se procesa en `src/index.js` (`manualToFlight`); si `MANUAL_FLIGHTS` trae JSON inválido o un avistamiento sin lat/lon, se registra el error y no se publica nada (no rompe el ciclo).
- JSON listo para republicar como embeds los 2 KC-135R de Moa del 2026-12-31 (publicados antes como mensajes de texto con enlace a la foto; estos son los mismos datos, en formato embed con PNG adjunto):
  ```json
  [{"type":"K35R","callsign":"MCF","registration":"63-8888","hex":"","altFt":28000,"speedKt":280,"track":287,"lat":21.36,"lon":-74.63,"distNm":46,"source":"FlightRadar24"},{"type":"K35R","callsign":"","registration":"64-14840","hex":"ae0272","altFt":23975,"speedKt":230,"track":122,"lat":21.16,"lon":-74.78,"distNm":32,"source":"FlightRadar24"}]
  ```

### Verificación (2026-12-31 ~06:30 EST)

- Sintaxis OK: `node --check` en `src/flights.js`, `src/poster.js`, `src/index.js`; `config/sources.json` válido; `poll.yml` YAML válido (cron 5 min, entrada `manual_flights`, sin OPENSKY).
- **Máquina de estados probada con fetch simulado (5 ciclos):** detección de 2 aviones (fresh), silencio en el 2.º ciclo (sin reaviso), 1.ª falta sin aviso (gone-pending), 2.ª falta con aviso «apagó el transpondedor» (con última posición), reaparición con aviso «encendió el transpondedor». Los 4 embeds (detected/gone/back/manual) renderizan con todos los campos, `attachment://<png>` y el PNG existiendo en disco; tipo desconocido → `generic.png`.
- **Dry-run real contra adsb.lol (2026-12-31 ~06:33 EST): 73 militares en el mundo, 0 dentro de 200 mn de Cuba.** En ese momento el más cercano era el KC-135R hex ae07bb a 279,4 mn (al norte, cerca de Florida), seguido del C-17 RCH154 (ae20c7) a 285,0 mn y del KC-135R ae0506 a 398,8 mn. El A-29 Super Tucano dominicano (FAD7507) que a las ~06:19 EST estaba a 182,8 mn ya no aparecía en la lista. **Los 2 KC-135R de Moa (63-8888 y 64-14840) ya no están cerca de Moa: se desplazaron al norte y están fuera del radio; solo FR24 los veía en la zona.** Con el radio de 200 mn, el bot no los avisaría ahora mismo; para verlos también habría que ampliar el radio (decisión del propietario, no aplicada).
- Dry-run completo `node src/index.js --dry-run --once --limit 1` con `CHANNEL_VUELOS_MILITARES` configurado: ciclo completo OK (7 ítems de noticias con límite 1 + sección de vuelos con el log nuevo + los 2 avistamientos manuales renderizados como embeds). Corrección encontrada y aplicada en esa prueba: sin canal de vuelos configurado, los avistamientos manuales se registraban como «se saltan» pero se seguían renderizando; ahora se saltan de verdad.

### Límites honestos (actualizados)

- **adsb.lol tampoco lo ve todo.** Los 2 KC-135R de Moa del 2026-12-31 no aparecían en adsb.lol `/v2/mil` ni en OpenSky: solo FR24 los veía en la zona. Cada red de ADS-B depende de sus propios receptores cerca de Cuba; si ningún receptor de adsb.lol cubre la zona, el avión no sale en la lista aunque transmita. Por eso existen los avistamientos manuales.
- **Con el transpondedor apagado no se ve en ninguna fuente gratuita** (ni adsb.lol, ni OpenSky, ni FR24): el bot solo puede registrar que desapareció y que volvió a aparecer, con la última/primera ubicación.
- **FR24 no tiene API gratuita** y el bot no puede ver lo que solo FR24 ve. ADS-B Exchange tampoco tiene plan gratuito (Community 10 USD/mes).

### Archivos cambiados (listos para re-subir al repo)

- `src/flights.js` (reescrito: fuente adsb.lol, distancia a la costa, modelo por tipo, máquina de estados in-zone/gone-pending/gone con confirmación en 2 revisiones)
- `src/poster.js` (embed de vuelo con foto adjunta: `buildFlightEmbed`, `postFlight`, `renderFlight`, `flightPhotoPath`, `FLIGHT_PHOTOS`)
- `src/index.js` (sección de vuelos reescrita con los 3 eventos, entrada `MANUAL_FLIGHTS` + `manualToFlight`, `POLL_INTERVAL_MINUTES` 5, sin OpenSky)
- `config/sources.json` (sección `flights`: fuente adsb.lol, sin bbox, `stateRetentionHours: 168`, notas actualizadas; lista de prefijos conservada)
- `.github/workflows/poll.yml` (cron `'*/5 * * * *'`, entrada `manual_flights`, `MANUAL_FLIGHTS`, `POLL_INTERVAL_MINUTES: 5`, fuera `OPENSKY_*`)
- `.env.example` (fuera la sección OpenSky, `POLL_INTERVAL_MINUTES=5`)
- `assets/flights/` (13 PNG: `k35r.png`, `c17.png`, `c130.png`, `p8.png`, `rq4.png`, `rc135.png`, `u2.png`, `e3.png`, `e6.png`, `kc46.png`, `e4.png`, `tucr.png`, `generic.png`, 6.568.474 bytes en total; + `assets/flights/README.md` con la procedencia)
- `README.md` y `REPORT.md` (este informe)
- Sin tocar: el token (no está en ningún archivo); `src/store.js`, `.env` (token vacío, sin cambios), `BACKFILL-2026-12-31.md`.

## Actualización 2026-12-31 (mediodía): doble ruta, definición estrecha de ataque, filtro duro de Telemundo, SOUTHCOM por unidad DVIDS y republicación única

### Qué pidió Mr Sanchez (2026-12-31 ~06:54–06:56 EST)

1. Publicar en sus canales los datos de las fuentes con canales vacíos (DVIDS, FAA, Embajada, Departamento de Estado, Casa Blanca Acciones, Casa Blanca Noticias, Cubadebate, Granma, MINREX, Presidencia), que habían quedado vacías porque sus ítems se desviaban a #ataques-militares o porque el feed fallaba.
2. Telemundo 51 publicaba noticias sin relación con Cuba (ejemplo: una madre arrestada por ICE). Solo se publica lo relacionado con Cuba y con los ataques / la crisis Cuba-EEUU.
3. #ataques-militares es un canal de ALERTA, solo para agresión militar física real contra Cuba (ataque aéreo, bombardeo, misiles, invasión del espacio aéreo, invasión o desembarco, captura de dirigentes). No van ahí planes, declaraciones, opiniones, análisis, sanciones, reacciones diplomáticas ni movimientos generales: eso va a su canal de origen.
4. #southcom también estaba vacío y es lo que más le interesa: todo lo que SOUTHCOM haya publicado del 28 al 31 de diciembre.

### Doble ruta (cambio de enrutado)

- Antes: un ítem de ataque se desviaba a #ataques-militares y **no** iba a su canal de origen. Por eso 6 canales por fuente quedaron vacíos.
- Ahora: cada ítem va **siempre a su canal de origen** y, solo si es ataque real según la definición estrecha, **además** una copia en #ataques-militares. Las copias urgentes a #alertas se mantienen como estaban.
- Implementación (`src/index.js`): `resolveDestination` sustituida por `resolveDestinations` (devuelve una lista). El ataque real se decide solo por el titular (`isRealAttack` en `src/filter.js`); la urgencia se sigue decidiendo con el texto completo. Si `CHANNEL_ATAQUES` está vacío, el ítem va solo a origen y se avisa en el log.
- #ataques-militares no pierde nada de lo que ya tiene: la republicación no toca ese canal y no se borra ningún mensaje.

### Definición estrecha de ataque real (`isRealAttack`, solo por titular)

Se decide solo por el titular a propósito: el cuerpo de reacciones, análisis y declaraciones también menciona el ataque. Reglas: si el titular encuadra la pieza como plan, declaración, reacción, opinión, análisis, sanciones, protesta, celebración, discurso o testimonio, no es ataque real aunque mencione el hecho. Si no hay exclusión, el titular debe anunciar el hecho físico (ataque, ataque aéreo, bombardeo, lanzamiento de misiles, invasión, incursión aérea, desembarco, etc.). «Agresión» sola no califica; «F-35» solo no califica; «misil» solo no califica. La captura/detención solo cuenta si en el titular hay verbo de captura/detención **y** un dirigente. La hoja informativa de la Casa Blanca no califica (anuncia una acción/decisión, no el hecho físico); «Trump confirma ataque militar en Cuba» sí califica (el titular anuncia el hecho). Limitación aceptada: si un ataque real se anuncia con un titular neutro que no contiene el hecho físico, no entrará en #ataques-militares (sí irá a su canal de origen). Se prefiere un canal de alerta estricto antes que inundarlo.

**Resultado en la ventana 28–31 dic:** de los 99 ítems que hoy están en #ataques-militares, solo **3 seguirían calificando** y **96 dejarían de calificar** (van a sus canales de origen con la republicación). Los 3 que califican son de Telemundo 51: «trump confirma ataque militar en cuba» (28 dic), «ataque de eeuu a cuba los 32 minutos entre la orden de trump y las explosiones» (28 dic) y «impactantes destellos y fuertes detonaciones camara de seguridad registra lo ocurrido durante el ataque a la habana» (29 dic). **No se borra nada**: la limpieza del canal queda pendiente de la decisión de Mr Sanchez. Advertencia: los 99 ítems ocuparon 142 mensajes de Discord (división en partes); el número exacto de mensajes que dejarían de calificar no puede contarse desde aquí sin revisar el canal en vivo.

### Filtro endurecido de Telemundo 51 (`cuba-crisis`)

- Causa raíz: Telemundo 51 se lee por sitemap mensual (su RSS está vacío). El sitemap de diciembre tiene 1185 URLs y no trae título ni descripción; el filtro solo ve el título derivado del slug y un resumen vacío. Con el filtro antiguo (`cuba`) bastaba que el slug contuviera «cubano», «cubana», «habana» o «diaz-canel». Así pasó la historia de la madre cubana cuyo hijo fue detenido por ICE (el slug contiene «cubana»).
- Además, los ciclos normales no tenían fecha mínima: cualquier ítem de diciembre aún no visto podía publicarse semanas después. Así se publicaron en la ejecución #5 cinco ítems del 1–3 de diciembre (2 detenciones por ICE, 1 pintura cubana en Miami, 1 cobro de basura, 1 buque hundido). **Ya están publicados en #telemundo-51; no se han borrado.** También se publicaron después, por ciclos normales con el filtro viejo, otros 5 ítems de Telemundo que el filtro nuevo bloquearía (entre ellos uno de cocina cubano-americana y dos de una avioneta lanzando panfletos sobre La Habana). En total, **10 ítems de Telemundo publicados con el filtro viejo no pasarían el filtro nuevo**; su borrado queda pendiente de la decisión de Mr Sanchez.
- Filtro nuevo `cuba-crisis` (`src/filter.js`, `passesFilter`): menciona Cuba **y** además un término de EEUU (`keywords.cubaUs`, al que se añadió `faa`), de crisis (`keywords.crisis`, ampliada con `crisis`, `atacad`, `detonacion`, `explosion`, `amenaza de drones`, `intervencion militar`) o de urgencia (`keywords.urgent`). Las demás fuentes no se tocan: Granma y Cubadebate siguen con `cuba-us`, el resto con `cuba`.
- Efecto en la ventana 28–31 dic: Telemundo pasa de 98 a 78 ítems (20 bloqueados). Los 7 ítems de crisis recuperados con los términos añadidos: la restricción del espacio aéreo por la FAA, la amenaza de drones, la tensión en Cayo Hueso, la reacción del exilio a la intervención militar, el miedo cerca de la zona atacada, las detonaciones relatadas por Camila Acosta y el vídeo de las explosiones. Quedan fuera, como limitación aceptada del filtro por slug, piezas de crisis cuyo slug no trae término de crisis (viajes Miami–Cuba cancelados, celebraciones en el Versailles y en la Pequeña Habana, protestas del exilio, el explicador del cobalto, el directo «minuto a minuto»).

### SOUTHCOM por su propio feed de unidad

- La URL anterior, `https://www.dvidshub.net/rss/unit/SOUTHCOM`, **no filtraba por unidad**: devolvió 422 ítems generales de DVIDS, 0 menciones de SOUTHCOM. El único «ítem SOUTHCOM» del backfill era en realidad «Stars and Stripes Frontline Headlines: December 30, 2026», un audio genérico de DVIDS, no un comunicado de SOUTHCOM. Se fue a #ataques-militares por la regla antigua y no se puede recuperar a #southcom desde el feed nuevo (no es un ítem de la unidad).
- Feed correcto: **`https://www.dvidshub.net/rss/unit/327`** (título del canal: «DVIDS Unit RSS Feed: U.S. Southern Command», 38 ítems). Fuente `southcom-dvids` en `config/sources.json`: URL cambiada, filtro `none` (a #southcom va todo lo que publica la unidad, sin exigir mención de Cuba), `verified: true`.
- En la ventana 28–31 dic solo hay **1 ítem** de SOUTHCOM: «Supporting Daily Operations at Naval Station Guantanamo Bay» (2026-12-30 20:06 EST, foto de operaciones diarias en Guantánamo). Va a #southcom como ítem fresco (no es ataque real, no lleva copia a #ataques-militares). Riesgo conocido: el feed de unidad incluye imágenes y series de fotos; en el futuro podrían publicarse varias imágenes parecidas como ítems separados.
- southcom.mil directo sigue dando 403 desde esta red; DVIDS unidad 327 es la vía.

### Auditoría de feeds que fallaban (reintentado en vivo 2026-12-31 ~12:40 EST)

- **MINREX** (`https://cubaminrex.cu/feed/`): sigue fallando, `fetch failed` (conexión cortada).
- **Embajada de EEUU en La Habana** (`https://cu.usembassy.gov/feed/`): sigue fallando, `fetch failed`.
- **FAA** (`https://www.faa.gov/newsroom/rss`): HTTP 403, Akamai Access Denied.
- **Departamento de Estado** (`https://www.state.gov/feed/`): HTTP 200 pero feed vacío, 0 ítems.
- **DVIDS News** (`https://www.dvidshub.net/rss/news`): HTTP 200, 20 ítems, 0 menciones de Cuba y 0 de SOUTHCOM en los más recientes.
- Conclusión: mientras esos 4 feeds no respondan, sus canales no reciben nada por RSS. La republicación los incluye por si vuelven, pero publicará 0 de ellos hasta que el feed responda. No hay nada que el bot pueda hacer por su cuenta: es el feed de origen el que falla o está vacío.

### Republicación única (mecanismo nuevo)

- Entrada manual del workflow **`republish_sources`** (en `.github/workflows/poll.yml`, `workflow_dispatch`), variable de entorno `REPUBLISH_SOURCES`, argumento CLI `--republish a,b,c`. Valor a usar:
  ```
  presidencia-cuba,minrex,granma,cubadebate,casa-blanca-noticias,casa-blanca-acciones,departamento-de-estado,embajada-eeuu-habana,faa,dvids,southcom
  ```
  Dejar `backfill` en `0`; la rama de republicación ya pasa internamente `--backfill 150 --since 2026-12-28`. Comando equivalente en local:
  ```bash
  node src/index.js --once --republish presidencia-cuba,minrex,granma,cubadebate,casa-blanca-noticias,casa-blanca-acciones,departamento-de-estado,embajada-eeuu-habana,faa,dvids,southcom --backfill 150 --since 2026-12-28
  ```
- Qué hace: para las fuentes listadas, los ítems ya vistos **que en su día fueron SOLO a #ataques-militares** (regla ancha vieja, reproducida por `isBroadAttack` con la lista **congelada** `keywords.attackOld`) se vuelven a publicar en **su canal de origen**, sin copia a #ataques-militares ni a #alertas (esas copias ya existen). Lo ya visto que ya fue a su canal de origen se salta (log «Ya estaba en su canal de origen, no se republica»): así no se duplica. **Telemundo 51 no está en la lista**: sus 31 ítems ya están en su canal y no se republican.
- Sin esa entrada, lo visto se salta como siempre: no se puede republicar dos veces por accidente. La republicación es de una sola vez: después de ejecutarla, la entrada debe dejarse vacía en las siguientes ejecuciones manuales (los ciclos programados nunca la usan).
- Detalle que se corrigió durante la verificación: la primera versión de `isBroadAttack` usaba la lista `crisis` enriquecida (con `crisis`, `atacad`, etc.), y eso habría republicado la noticia de Greta Thunberg en #cubadebate aunque ya estaba allí (el bot en vivo la publicó en su canal con la regla vieja). Se separó la lista congelada `attackOld` y se añadió una prueba que lo bloquea. La simulación final confirma que Greta se salta.
- Cortafuegos de fecha: los ciclos normales ahora pasan siempre `--since 2026-12-28`, para que no vuelvan a publicar ítems viejos aún no vistos (como los 5 de Telemundo del 1–3 de diciembre).
- **No recuperables por RSS** (salieron del feed y no se pueden republicar; quedan solo en #ataques-militares): 4 de Casa Blanca Noticias, 1 de Casa Blanca Acciones, 1 de Cubadebate («Socialistas Democráticos de EE.UU condenan inequívocamente actos ilegales de guerra contra Cuba y genocida bloqueo», 2026-12-30) y el audio de Stars and Stripes (no era un ítem de SOUTHCOM). Total: 7 ítems.

### Verificación (2026-12-31 ~12:43 EST)

- Sintaxis OK: `node --check` en `src/index.js`, `src/filter.js`, `src/poller.js`, `src/poster.js`, `src/flights.js`, `src/store.js`; `config/sources.json` JSON válido; `poll.yml` YAML válido (entrada `republish_sources`, rama de republicación, `--since 2026-12-28` en la rama normal).
- **Pruebas unitarias nuevas `tests/test-filters.js`: 57 pruebas, todas en verde.** Cubren: historias de ICE y locales bloqueadas por `cuba-crisis`; historias de crisis que sí pasan (incluidas las 7 recuperadas con los términos añadidos); filtro `none` de SOUTHCOM; titulares que sí son ataque real; planes, declaraciones, reacciones, análisis, sanciones, predicciones, testimonios y la hoja informativa que no lo son; captura de Díaz-Canel como ataque real; detenido por ICE sin dirigente como no ataque; y la regla ancha congelada (`isBroadAttack`) con el caso Greta.
- **Bug anterior verificado:** `maxPerSource` está definido en `pollCycle()` y en `main()`; el `ReferenceError: maxPerSource is not defined` de la ejecución #4 no puede repetirse por esa vía.
- **Dry-run de la ventana completa con reglas nuevas** (`node src/index.js --dry-run --once --since 2026-12-28`, `seen.json` vacío, restaurado después): **111 ítems** (antes 131 con las reglas viejas). Por canal: #Presidencia de Cuba 7, #Granma 13, #Cubadebate 7, #Casa Blanca — Noticias 4, #Casa Blanca — Acciones 1, #SOUTHCOM 1, #Telemundo 51 78, #Ataques militares 3 (copias), #Alertas 87 (copias). Ataques reales: **3**; solo a su canal de origen: **108**. En revisión: 1 (el vídeo de Telemundo sin texto, sigue sin publicarse). MINREX, Embajada, FAA y Departamento de Estado: 0 por fallo de feed, no por filtro.
- **Simulación de republicación con el `seen.json` real del repo** (144 entradas, descargado de `raw.githubusercontent.com` a las ~12:41 EST; el bot en vivo seguía publicando mientras se preparaba esto: entre las 12:20 y las 12:41 añadió 9 ítems — 3 de Presidencia, 1 de Cubadebate (Greta) y 5 de Telemundo): **26 ítems** — #Presidencia de Cuba 7, #Granma 13, #Cubadebate 5, #SOUTHCOM 1. De ellos, **25 republicados** (solo a su canal de origen) y **1 fresco** (la foto de Guantánamo a #southcom). **0 copias nuevas a #ataques-militares y 0 a #alertas** (ningún ítem lleva esos destinos). Greta se salta correctamente («Ya estaba en su canal de origen»). En revisión: 1 (el vídeo de Telemundo, sigue en revisión).
- **Aviso — detección en dry-run (no publicado):** en los dry-runs de esta sesión el bot detectó un KC-135R, matrícula 63-8888, hex AE023C, a ~188–192 mn de la costa de Cuba. Fue solo dry-run; este trabajo no publicó nada. El bot real en GitHub Actions puede publicarlo en su próximo ciclo si sigue dentro del radio.
- **Aviso — clon del repo:** el intento de clonar el repo a `/tmp` falló por error TLS (`curl 56 GnuTLS recv error`) y una aprobación asociada quedó sin responder; no se reintentó. El `seen.json` real se obtuvo por otra vía pública (`raw.githubusercontent.com`, HTTP 200) y se usó solo para simulaciones locales; no se sube como parte del cambio.

### Limitaciones honestas (actualizadas)

- **La publicación es todo-o-nada por ítem** (comportamiento heredado): si un destino tiene éxito y otro falla, el ítem no se marca como visto y el próximo ciclo lo reintenta, con riesgo teórico de duplicar el destino que sí salió. No hubo fallos de publicación en las ejecuciones reales anteriores. El diseño reduce el riesgo: la republicación no reenvía copias a ataques/alertas y Telemundo no está en la lista.
- **Los feeds RSS son ventanas cortas**: Presidencia y Cubadebate muestran 10 ítems, Casa Blanca 30. Un ítem que sale del feed ya no se puede republicar (7 ítems en este caso). Un ítem puede también perderse si sale del feed antes de que un ciclo lo vea (le pasó a «Por un fin de año con los ojos, los corazones y los cuerpos en Cuba», publicado en vivo a tiempo por suerte).
- **El filtro de Telemundo trabaja sobre el slug**, no sobre el artículo: piezas de crisis sin término de crisis en el slug quedan fuera (ver lista arriba). Es el precio de bloquear las noticias locales ajenas.
- **SOUTHCOM por DVIDS incluye imágenes y series de fotos** como ítems separados; en el futuro podrían publicarse varias imágenes parecidas.
- **El vídeo de Telemundo sin texto** («en video asi se vio el ataque de estados unidos en cuba») sigue en revisión y no se publica vacío.

### Archivos cambiados (listos para re-subir al repo)

- `src/filter.js` (filtros `cuba-crisis` y `none`; `isRealAttack` estrecha; `isBroadAttack` con lista congelada `attackOld`)
- `src/index.js` (`resolveDestinations` con doble ruta; `--republish` / `REPUBLISH_SOURCES`; republicados solo a origen con salto de lo que ya estaba en origen; cortafuegos de fecha en los ciclos; desglose dry-run por canal con ataques reales y republicados)
- `config/sources.json` (versión 3: Telemundo `cuba-crisis`; SOUTHCOM URL unidad 327 y filtro `none`; `keywords.crisis` ampliada; `keywords.attackOld` congelada; `keywords.attackReal`, `keywords.attackExclude`, `keywords.attackCapture`, `keywords.attackLeaders`; `faa` en `cubaUs`; descripción de #ataques-militares actualizada)
- `.github/workflows/poll.yml` (entrada `republish_sources`; rama de republicación; `--since 2026-12-28` en la rama normal)
- `tests/test-filters.js` (nuevo: 57 pruebas)
- `.env.example` (`REPUBLISH_SOURCES` documentada)
- `README.md` y `REPORT.md` (este informe)
- Sin tocar: el token (no está en ningún archivo); `data/seen.json` local (copia para simulación, no se sube); `.env` (token placeholder, no se sube).
