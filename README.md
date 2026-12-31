# Base Informativa — bot de Discord

Bot que publica en el servidor de Discord «Base Informativa» **solo comunicados oficiales sobre Cuba**, desde una **lista cerrada (allowlist)** de fuentes oficiales de Cuba y de Estados Unidos. Nada de cuentas no oficiales, nada de reenvíos de terceros: cada publicación lleva **el texto completo de la noticia escrito en el canal** y, debajo, un botón **«Verificar»** que abre la fuente original (sin enlaces visibles en el mensaje).

## Cómo funciona

1. Cada `POLL_INTERVAL_MINUTES` (5 por defecto) el bot revisa los feeds de `config/sources.json`.
2. De cada fuente solo pasan los ítems que mencionan Cuba. Para Granma y Cubadebate se exige además el tema Cuba-EEUU (para no inundar el canal con deporte o cultura). **Telemundo 51** usa el filtro `cuba-crisis`: menciona Cuba **y** además un término de EEUU, de crisis o de urgencia (`keywords.cubaUs`, `keywords.crisis`, `keywords.urgent`). Su sitemap no trae título ni descripción, solo el slug: con el filtro antiguo (`cuba`) pasaba cualquier cosa con «cubano» en el slug, incluidas noticias locales sin relación (detenciones por ICE, cultura de Miami). Con `cuba-crisis` esas quedan fuera; 27 ítems de la ventana 28–31 dic quedaron fuera del canal, 7 de ellos recuperados al añadir términos de crisis (`faa`, `crisis`, `atacad`, `detonacion`, `explosion`, `amenaza de drones`, `intervencion militar`). Quedan fuera, como limitación aceptada, piezas de crisis cuyo slug no trae término de crisis (viajes Miami–Cuba cancelados, celebraciones en el Versailles, protestas del exilio).
3. Cada fuente publica en **su propio canal** (por ejemplo, Granma en #granma, Telemundo 51 en #telemundo-51). **Doble ruta:** si el ítem es una **agresión militar física real** contra Cuba (definición estrecha: ataque aéreo, bombardeo, lanzamiento de misiles sobre Cuba, invasión del espacio aéreo, invasión o desembarco, captura o detención de dirigentes — ver `keywords.attackReal` y `keywords.attackExclude`), se publica **además una copia en #ataques-militares**. Planes, declaraciones, opiniones, análisis, sanciones, reacciones diplomáticas y movimientos generales **no** van a #ataques-militares: solo a su canal de origen. Los ítems urgentes (ataque, sanciones, bloqueo, evacuación, cierre del espacio aéreo, etc.) se publican también en **#alertas**.
4. No hay duplicados: lo publicado queda en `data/seen.json`. En la **primera ejecución** el bot marca lo actual como visto **sin publicar** (para no inundar los canales); con `--backfill N` publica hasta N recientes por fuente si se quiere estrenar con contenido. Con `--backfill N --since 2026-12-28` publica solo lo de esa fecha en adelante (backfill del 28 al 31 de diciembre de 2026: 131 ítems, 100 a #ataques-militares, 93 copias a #alertas; ver `BACKFILL-2026-12-31.md` y el informe).
5. Si una fuente falla en un ciclo, queda registrado en el log y se reintenta en el siguiente; el resto sigue funcionando.
6. **Vuelos militares:** en cada ciclo consulta adsb.lol (`/v2/mil`, lista mundial de militares) y, si hay un avión militar a 200 millas náuticas o menos de la costa de Cuba, lo publica **una sola vez** en **#vuelos-militares** como **embed con todos los datos y la foto del modelo** (PNG adjunto, `assets/flights/`). Si apaga el transpondedor se avisa tras 2 revisiones seguidas (~10 min); si lo vuelve a encender, también. El estado queda en `data/seen-flights.json`. Avistamientos manuales (solo visibles en FR24): entrada `manual_flights` del workflow.

Canales (uno por fuente; los canales agrupados antiguos #comunicados-cuba, #eeuu-cuba y #prensa-verificada se borraron):

| Canal | Contenido |
|---|---|
| `#presidencia-cuba` | Presidencia de Cuba |
| `#minrex` | Cancillería de Cuba (MINREX) |
| `#granma` | Granma (periódico oficial) |
| `#cubadebate` | Cubadebate |
| `#casa-blanca-noticias` | Casa Blanca — Noticias |
| `#casa-blanca-acciones` | Casa Blanca — Acciones presidenciales |
| `#departamento-de-estado` | Departamento de Estado de EEUU |
| `#embajada-eeuu-habana` | Embajada de EEUU en La Habana |
| `#faa` | FAA (Administración Federal de Aviación) |
| `#dvids` | DVIDS — Noticias del Departamento de Defensa |
| `#southcom` | Comando Sur de EEUU (SOUTHCOM) vía DVIDS |
| `#telemundo-51` | Telemundo 51 |
| `#ataques-militares` | **Copia** solo de agresión militar física real contra Cuba (definición estrecha, `isRealAttack`): ataque aéreo, bombardeo, misiles, invasión, desembarco o captura de dirigentes. Nada de planes, declaraciones, opiniones, análisis ni sanciones |
| `#alertas` | Copia de los comunicados urgentes |
| `#vuelos-militares` | Aviones militares cerca de Cuba (adsb.lol) — **canal por crear**; sin su ID en `CHANNEL_VUELOS_MILITARES` el bot salta los avisos sin fallar |

## Formato de publicación

Cada noticia se publica como un **embed de solo texto** (título, con 🚨 si es urgente; el cuerpo completo de la noticia escrito; al pie solo «Fuente: X · Publicado: fecha (ET)») y, debajo, un **botón «Verificar»** que abre la fuente original. **Ningún enlace visible** en el mensaje: ni la URL ni un «leer más» con enlace. Si el texto supera ~3.800 caracteres se divide en varios mensajes seguidos (hasta 5 partes, ~19.000 caracteres); si aún sobra, el último trozo se corta con « …» y el pie añade «texto completo en la fuente». Nada se inventa: todo el texto sale de la fuente.

El cuerpo sale del RSS cuando trae contenido suficiente; si es corto (<800 caracteres) o vacío, el bot descarga la página del artículo y extrae el texto principal (JSON-LD → párrafos de `<article>` → `og:description`). Los vídeos de Telemundo 51 no tienen artículo de texto: se publica su `og:description`. Si tras RSS + página no hay texto legible, el ítem queda **en revisión** (no se publica vacío y no se marca como visto; se reintenta en el próximo ciclo).

## Requisitos

- Node.js 18 o superior.
- El token del bot «Base Informativa» (se copia de la página del Bot en el Portal de Desarrolladores de Discord; **nunca** se sube a git ni se comparte por chat).
- El bot invitado al servidor «Base Informativa» con permisos: Ver canales, Enviar mensajes, Insertar enlaces y Gestionar canales (para la limpieza única de los canales, ver abajo, hace falta además **Gestionar mensajes**).
- Los IDs del servidor y de los canales (en Discord: Ajustes → Avanzado → activar Modo desarrollador; clic derecho en el servidor/canal → Copiar ID).

## Hosting gratis con GitHub Actions (recomendado, 0 USD)

El bot corre solo, cada 5 minutos, en GitHub Actions. Sin VPS, sin pagar nada. El código ya trae el workflow en `.github/workflows/poll.yml`.

**Por qué esta opción:** es la única gratis que reutiliza el código tal cual (Node + discord.js) y guarda lo ya publicado haciendo commit de `data/seen.json` al repo. Cloudflare Workers habría exigido reescribir el bot (no corre discord.js) y Netlify Scheduled Functions habría exigido otro almacén para lo visto; ambas son viables, pero con más fricción. Repositorio **público** recomendado: en repos públicos las Actions son gratis e ilimitadas. En repo privado el plan gratis da 2.000 minutos/mes y 96 ejecuciones/día lo superan: si el repo es privado, cambia el cron a `0 * * * *` (cada hora).

### Pasos

1. **Cuenta gratuita de GitHub** (si no tiene una): crearla en https://github.com/signup (gratis; pide correo y contraseña). Si ya tiene sesión iniciada, se usa esa cuenta.
2. **Crear el repositorio** `base-informativa-bot` (público, recomendado) y subir esta carpeta (con `git push` o desde la web de GitHub con «upload files»). No subas el `.env` (está en `.gitignore`).
3. **Poner el token como secreto** (el agente principal lo hace por navegador, nunca por chat): en el repo, **Settings → Secrets and variables → Actions → New repository secret**, nombre exacto: `DISCORD_TOKEN`, valor: el token del bot copiado de la página del Bot del Portal de Desarrolladores. Los IDs del servidor y de #alertas ya vienen como valores por defecto en el workflow; los IDs de los canales por fuente y de #ataques-militares y #vuelos-militares se ponen como **Variables** del repo (`GUILD_ID`, `CHANNEL_PRESIDENCIA_CUBA`, `CHANNEL_MINREX`, `CHANNEL_GRANMA`, `CHANNEL_CUBADEBATE`, `CHANNEL_CASA_BLANCA_NOTICIAS`, `CHANNEL_CASA_BLANCA_ACCIONES`, `CHANNEL_DEPARTAMENTO_ESTADO`, `CHANNEL_EMBAJADA_HABANA`, `CHANNEL_FAA`, `CHANNEL_DVIDS`, `CHANNEL_SOUTHCOM`, `CHANNEL_TELEMUNDO51`, `CHANNEL_ATAQUES`, `CHANNEL_ALERTAS`, `CHANNEL_VUELOS_MILITARES`) en el mismo apartado. Si el canal de una fuente no está configurado, sus ítems fallan al publicar y se reintentan en el próximo ciclo; el resto sigue funcionando.
4. **(No hace falta cuenta de nada para los vuelos):** la fuente de vuelos es adsb.lol, gratis y sin clave. OpenSky se eliminó el 2026-12-31 (no veía los KC-135R que FR24 sí mostraba cerca de Moa). Si en algún despliegue antiguo quedan secretos `OPENSKY_CLIENT_ID` / `OPENSKY_CLIENT_SECRET`, ya no se usan y se pueden borrar.
5. **Primera ejecución:** pestaña **Actions** del repo → workflow «Base Informativa — revisión cada 5 minutos» → **Run workflow**. La primera ejecución publica el backfill del 28 al 31 de diciembre (131 ítems con el formato nuevo + 93 copias a #alertas, 308 mensajes en total; ver `BACKFILL-2026-12-31.md`) y a partir de ahí cada 5 minutos solo lo nuevo. Si no se ejecuta a mano, la primera ejecución programada hace lo mismo sola.
6. **Verificar:** en Discord deben aparecer los mensajes en los canales; en GitHub, el log de la ejecución en Actions y un commit «Bot: actualizar vistos…».

**Notas:** el cron solo corre en la rama por defecto (`main`) y puede retrasarse unos minutos cuando GitHub tiene carga. GitHub desactiva los workflows programados en repos sin actividad 60 días; el workflow escribe `data/last-run.json` una vez al día (heartbeat) para evitarlo. Si una ejecución falla, el siguiente ciclo lo reintenta (lo publicado queda guardado; lo que falló al publicar no se marca como visto).

## Limpieza única y republicación del backfill (solo una vez)

La primera ejecución publicó el backfill en el formato antiguo (solo título + enlace) en los canales agrupados. Para dejarlo con el formato nuevo (texto completo + botón Verificar) y los canales por fuente, **una sola vez**:

1. Crear los 13 canales nuevos en Discord y poner sus IDs como variables del repo (ver paso 3).
2. Re-invitar al bot añadiendo «Gestionar mensajes»: `https://discord.com/oauth2/authorize?client_id=1588128320007184407&permissions=27664&scope=bot` (27664 = 19472 actuales + 8192). Sin ese permiso el bot no puede borrar mensajes.
3. Borrar los 3 canales agrupados antiguos en Discord (#comunicados-cuba, #eeuu-cuba, #prensa-verificada): al borrar un canal se borran todos sus mensajes a la vez.
4. Subir el código nuevo al repo (incluidos `scripts/purge-channels.js` y `.github/workflows/purge.yml`).
5. Correr la limpieza: Actions → «Limpiar canales (una sola vez)» → Run workflow. Borra todos los mensajes de #alertas y de #vuelos-militares si tuviera algo. Es manual y sin cron: **no se vuelve a limpiar**; las publicaciones nuevas simplemente se añaden. Después de usarlo se pueden borrar `purge.yml` y `scripts/purge-channels.js`.
6. Resetear `data/seen.json` en el repo (vaciarlo o borrarlo desde la web de GitHub). Es imprescindible: sin esto el bot salta los ítems ya vistos y no republica nada.
7. Republicar: Actions → «Publicar noticias (Base Informativa)» → Run workflow → `backfill` = 150 (y `since` = 2026-12-28).

**Orden:** purgar y borrar los canales viejos PRIMERO, y resetear `seen.json` DESPUÉS (si se resetea antes, la siguiente ejecución programada republicaría en canales aún sucios).

## Instalación en el VPS (alternativa, si ya tienes uno)

```bash
# 1. Node.js 20 LTS
curl -fsSL https://deb.nodesource.com/setup_20.x | sudo -E bash -
sudo apt-get install -y nodejs
node --version   # debe decir v20.x

# 2. Copiar el código (esta carpeta) a /opt/base-informativa-bot
sudo mkdir -p /opt/base-informativa-bot
sudo cp -r . /opt/base-informativa-bot/
cd /opt/base-informativa-bot

# 3. Usuario propio y dependencias
sudo useradd -r -m -d /opt/base-informativa-bot baseinformativa 2>/dev/null || true
sudo chown -R baseinformativa:baseinformativa /opt/base-informativa-bot
sudo -u baseinformativa npm install --omit=dev

# 4. Configuración
sudo -u baseinformativa cp .env.example .env
sudo nano .env   # rellenar DISCORD_TOKEN, GUILD_ID y los CHANNEL_* (uno por fuente)
sudo chmod 600 .env

# 5. Prueba en seco (no publica nada, solo muestra lo que publicaría)
sudo -u baseinformativa node src/index.js --dry-run --once --limit 3

# 6. Servicio permanente (arranca solo y se reinicia si cae)
sudo cp base-informativa.service /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable --now base-informativa
sudo systemctl status base-informativa
sudo journalctl -u base-informativa -f   # ver los registros en vivo
```

Actualizar el código después:

```bash
cd /opt/base-informativa-bot
sudo -u baseinformativa git pull   # o copiar los archivos nuevos
sudo -u baseinformativa npm install --omit=dev
sudo systemctl restart base-informativa
```

## Instalación en Windows (PC propio, solo si no hay VPS)

```powershell
# Instalar Node.js 20 LTS desde https://nodejs.org (opción LTS)
cd C:\ruta\a\base-informativa-bot
npm install
copy .env.example .env
notepad .env
node src\index.js --dry-run --once --limit 3
node src\index.js
```

Para que corra siempre en Windows hace falta además NSSM o una tarea programada; el VPS con systemd es la vía recomendada.

## Añadir o quitar fuentes

Edita `config/sources.json` (con el bot parado, luego `sudo systemctl restart base-informativa`):

```json
{
  "id": "nombre-corto-unico",
  "name": "Nombre que se verá como fuente",
  "side": "cuba | eeuu | prensa | militar",
  "type": "rss | sitemap | rsshub",
  "url": "https://.../feed/",
  "site": "https://.../",
  "channel": "presidencia-cuba | minrex | granma | cubadebate | casa-blanca-noticias | casa-blanca-acciones | departamento-de-estado | embajada-eeuu-habana | faa | dvids | southcom | telemundo-51",
  "filter": "cuba | cuba-us",
  "enabled": true,
  "verified": false,
  "notes": "por qué se añadió y qué se comprobó"
}
```

- `channel` es el canal propio de la fuente (uno por fuente; los canales agrupados antiguos ya no existen). Si el canal no está configurado, los ítems de esa fuente fallan al publicar y se reintentan en el próximo ciclo.

- `type: "rss"` — RSS directo del sitio oficial (lo preferido).
- `type: "sitemap"` — sitemap del sitio, cuando su RSS está vacío (así está Telemundo 51).
- `type: "rsshub"` — puente RSSHub; **desactivado por defecto**: la instancia pública no es fiable para X/Instagram/Facebook.
- `filter: "cuba"` — basta con mencionar Cuba. `filter: "cuba-us"` — además debe mencionar EEUU o política exterior.
- Para **quitar** una fuente: pon `"enabled": false` (no la borres: queda documentada).
- Para **cambiar los filtros**: edita `keywords` en el mismo archivo (`cuba`, `cubaUs`, `urgent`, `attack`). La comparación ignora mayúsculas, acentos, espacios y puntuación («EE. UU.» = «EEUU»). Los ítems que coinciden con `attack` van a #ataques-militares como canal principal; los que coinciden con `urgent` se copian además a #alertas.
- Para **cambiar el intervalo**: `POLL_INTERVAL_MINUTES` en `.env`.

## Comandos útiles

```bash
node src/index.js --dry-run --once --limit 3   # prueba: qué publicaría, sin tocar Discord
node src/index.js --once                       # un ciclo real y sale
node src/index.js --backfill 3                 # primera ejecución publicando 3 recientes por fuente
node src/index.js --once --backfill 150 --since 2026-12-28  # backfill 28-31 dic 2026 (primera ejecución real)
node src/index.js --dry-run --once --since 2026-12-28       # ver en seco qué publicaría ese backfill
node src/index.js --help                       # ayuda
```

## Vuelos militares cerca de Cuba

Fuente: **adsb.lol** (`https://api.adsb.lol/v2/mil`, API gratuita, sin clave, `src/flights.js`). OpenSky se eliminó el 2026-12-31: no veía los KC-135R que FlightRadar24 sí mostraba cerca de Moa (0 militares en la zona mientras FR24 veía 2), no da el tipo de aeronave y su cuota anónima fallaba desde GitHub Actions (429).

- **Zona:** 200 millas náuticas (~370 km) desde la **costa** de Cuba, no desde un rectángulo: se calcula la distancia al punto más cercano de una lista de puntos de la costa (`CUBA_COAST_POINTS` en `src/flights.js`; cambiar el radio en `config/sources.json`, campo `flights.radiusNm`).
- **Detección:** adsb.lol `/v2/mil` ya solo devuelve aviones militares que transmiten ADS-B, con tipo (`t`, p. ej. K35R, C17), indicativo (`flight`), matrícula (`r`), hex ICAO24, posición, altitud, velocidad y rumbo. **No hace falta el indicativo para detectar**: un militar sin indicativo también se avisa. La lista de prefijos de indicativo (`flights.callsignPrefixes` en `config/sources.json`) queda como referencia secundaria, no como filtro.
- **Aviso (embed, un solo mensaje por avión, sin seguimiento en vivo):** modelo (p. ej. KC-135R Stratotanker), indicativo, matrícula/hex, altitud (pies), velocidad (nudos), rumbo, posición (lat/lon), distancia a la costa (mn), tiempo estimado hasta la costa a la velocidad actual y tiempo detectado en la zona, con la **foto del modelo subida como PNG adjunto** (`assets/flights/`, un PNG por tipo: K35R, C17, C130, P8, RQ4, RC135, U2, E3, E6, KC46, E4 y genérico; si el tipo no tiene PNG propio, se usa el genérico). Sin enlace ni campo de seguimiento en vivo: no es rastreo 24/7.
- **Transpondedor apagado/encendido:** si un avión desaparece, no se avisa de inmediato: se confirma en **2 revisiones seguidas** (~10 min con el ciclo de 5 min) y entonces se publica «apagó el transpondedor», con el modelo, la matrícula y la **última ubicación conocida** (posición, altitud, velocidad, rumbo y hora de la última vista). Si vuelve a transmitir, se publica «encendió el transpondedor», con la ubicación donde reapareció. Esto sustituye la regla anterior de reavisar solo si desaparecía más de 24 h. El estado (última vista por avión) vive en `data/seen-flights.json` y se guarda 7 días (`flights.stateRetentionHours`).
- **Avistamientos manuales (solo visibles en FR24):** entrada `manual_flights` del workflow (Actions → «Publicar noticias (Base Informativa)» → Run workflow): un JSON con una lista de avistamientos (`type`, `callsign`, `registration`, `hex`, `altFt`, `speedKt`, `track`, `lat`, `lon`, `distNm`, `source`). Cada uno se publica con el **mismo embed (con su PNG)** en #vuelos-militares, sin tocar el anti-duplicados de los automáticos. Ejemplo para los 2 KC-135R de Moa del 2026-12-31: `[{"type":"K35R","callsign":"MCF","registration":"63-8888","hex":"","altFt":28000,"speedKt":280,"track":287,"lat":21.36,"lon":-74.63,"distNm":46,"source":"FlightRadar24"},{"type":"K35R","callsign":"","registration":"64-14840","hex":"ae0272","altFt":23975,"speedKt":230,"track":122,"lat":21.16,"lon":-74.78,"distNm":32,"source":"FlightRadar24"}]`.
- **Intervalo:** el bot revisa cada **5 minutos** (cron `*/5 * * * *` en `.github/workflows/poll.yml`). 5 minutos es lo más rápido que permite GitHub Actions; para revisar cada 1 minuto haría falta correr el bot en un VPS.
- **Límites (honestos):** adsb.lol es ADS-B crowdsourcing, no un radar, y tampoco lo ve todo: los 2 KC-135R de Moa del 2026-12-31 no aparecían en adsb.lol ni en OpenSky (solo FR24 los veía), porque cada red depende de sus propios receptores en la zona. Con el transpondedor apagado no se ve en ninguna fuente gratuita (el bot lo registra al desaparecer y al volver). FlightRadar24 no tiene API gratuita; ADS-B Exchange no tiene plan gratuito (Community 10 USD/mes).

## Estado de las fuentes (comprobado el 2026-12-31)

Ver el detalle en `REPORT.md`. Resumen:

**Funcionando:** Presidencia de Cuba, Granma, Cubadebate, Casa Blanca (noticias y acciones presidenciales), DVIDS (noticias del Departamento de Defensa, que incluyen SOUTHCOM y las ramas), Telemundo 51 (por sitemap, su RSS está vacío). Corregido el 2026-12-31: los artículos de Telemundo que son vídeos no traen `<lastmod>` pero sí `<video:publication_date>`; el lector ya usa esa fecha (antes 138 ítems quedaban sin fecha). **SOUTHCOM** ahora se lee por su propio feed de unidad en DVIDS, `https://www.dvidshub.net/rss/unit/327` (el anterior `/rss/unit/SOUTHCOM` no filtraba por unidad: devolvía 422 ítems generales de DVIDS; el único «ítem SOUTHCOM» del backfill era un audio genérico de Stars and Stripes). En la ventana 28–31 dic solo hay 1 ítem de SOUTHCOM: «Supporting Daily Operations at Naval Station Guantanamo Bay» (2026-12-30).

**Siguen fallando (reintentado en vivo el 2026-12-31 ~12:40 EST):** MINREX (`fetch failed`, conexión cortada), Embajada de EEUU en La Habana (`fetch failed`), FAA (HTTP 403, Akamai), Departamento de Estado (HTTP 200 pero feed vacío, 0 ítems). Mientras sus feeds no respondan, sus canales no reciben nada por RSS; la republicación los incluye por si vuelven, pero publicará 0 de ellos hasta que el feed responda. SOUTHCOM directo en southcom.mil sigue dando 403; lo cubre DVIDS unidad 327.

**Sin cobertura fiable sin pagar:** las cuentas de X/Twitter (Trump, Rubio, SOUTHCOM, Departamento de Defensa, Estado Mayor Conjunto) y las de Instagram/Facebook. La instancia pública de RSSHub devuelve 404/403. Opciones: API de pago de X (plan Basic, ~100 USD/mes) o RSSHub propio (fiabilidad baja). Mientras tanto, los comunicados de esas cuentas llegan por sus vías oficiales con RSS (Casa Blanca, Departamento de Estado, DVIDS, Presidencia).

## Seguridad

- El `.env` con el token tiene permiso 600 y está en `.gitignore`. No se sube a ningún repositorio ni se comparte por chat.
- El bot solo necesita el intent `Guilds`. No lee mensajes de nadie ni responde a comandos: solo publica.
- El bot publica **solo** lo que viene de la allowlist. Nadie puede hacer que publique otra cosa sin editar `config/sources.json` en el servidor.
