# Fotos de modelos de avión (vuelos militares)

Un PNG por tipo de avión, usado por el bot para adjuntar la foto del modelo
al embed del aviso (`AttachmentBuilder` + `attachment://`, no un enlace).
Si el tipo detectado no tiene PNG propio, se usa `generic.png`.

Origen: **Wikimedia Commons** (fotos oficiales del Departamento de Defensa
de EEUU, dominio público). Descargadas el 2026-12-31 y reducidas a un máximo
de 800 px de ancho para que el repositorio no pese demasiado.

| PNG | Tipo | Archivo original en Commons |
|---|---|---|
| `k35r.png` | KC-135R Stratotanker | United States Air Force - KC-135R Stratotanker 2.jpg |
| `c17.png` | C-17 Globemaster III | C-17 Globemaster III.jpg |
| `c130.png` | C-130 / C-130J Hercules | Lockheed C-130 Hercules.jpg |
| `p8.png` | P-8A Poseidon | P-8A Poseidon VX-20 Squadron.jpg |
| `rq4.png` | RQ-4 Global Hawk | RQ-4 Global Hawk 3.jpg |
| `rc135.png` | RC-135 Rivet Joint | Boeing - RC-135 - Rivet Joint.jpg |
| `u2.png` | U-2 Dragon Lady | U-2 Dragon Lady, Senior Airman Aaron Saenz (19921046974).jpg |
| `e3.png` | E-3 Sentry (AWACS) | E-3 Sentry exercise Green Flag 2012.jpg |
| `e6.png` | E-6B Mercury | E-6 Mercury Tinker AFB Oct 20 2014.jpg |
| `kc46.png` | KC-46 Pegasus | KC-46 Pegasus at Pease Air National Guard Base on 7 February 2020.jpg |
| `e4.png` | E-4B Nightwatch | E-4B Nightwatch.jpg |
| `tucr.png` | A-29 Super Tucano | A-29 Super Tucano - Esquadrilha da Fumaça.jpg |
| `generic.png` | Avión militar (genérico) | F-16 Fighting Falcon.jpg |

El mapeo tipo → PNG vive en `src/poster.js` (`FLIGHT_PHOTOS`). Para añadir
un modelo nuevo: descarga su foto de Commons, conviértela a PNG (máx. 800 px),
guárdala aquí y añade la entrada al mapeo.
