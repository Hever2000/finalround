# Arquitectura

FinalRound es una PWA estática y local-first. No hay cuentas ni servicios externos: la música y los datos viven en IndexedDB, en el dispositivo. Lo único que sale es un [conteo anónimo de uso](#conteo-de-uso-coreusage), y nada depende de él.

Antecedentes: [investigación de audio e iOS](investigacion-audio.md) y [reglamentos de tempo](reglamentos.md). Ver también las [limitaciones](limitaciones.md) y las [pruebas en teléfonos](pruebas-dispositivos.md).

## Decisiones

| Tema | Decisión | Motivo |
|---|---|---|
| Base | React 19, TypeScript estricto, Vite 8 | Versiones compatibles con Node 20 según la investigación |
| Rutas | react-router 7 con History API | En iOS, cambiar el hash revoca el permiso del micrófono |
| Datos | Dexie 4 y `useLiveQuery` | Las pantallas se actualizan solas al cambiar la base |
| Estado | Zustand, solo para lo que no vive en la base | Reproductor, importación en curso, preferencias, avisos |
| Estilos | Tailwind 4 con variables CSS por tema | Un único lugar para colores: `src/index.css` |
| Etiquetas del audio | `music-metadata`, con `import()` | Se descarga al importar, y queda en el precaché |
| Ordenar listas | `@dnd-kit` | Funciona con teclado y lector de pantalla |
| Service worker | `vite-plugin-pwa` + `workbox-window` | El registro es propio para no recargar mientras suena música |
| Fuentes | Golos Text y Sofia Sans Condensed (OFL), en `public/fonts` | Tienen cirílico y no dependen de una CDN |
| Lint | oxlint | typescript-eslint todavía no admite TypeScript 7 |

Solo de desarrollo: `wasm-media-encoders` crea el MP3 y el OGG Vorbis de prueba. Los demás audios de prueba y los iconos se generan con Playwright y el Chrome instalado.

## Capas

```
src/
  app/        arranque, rutas, navegación. Conecta los módulos entre sí.
  features/   home, library, player, simulator, routine, stats, bpm, settings, profile, artwork
  ui/         componentes compartidos, sin datos
  core/       db, audio, practice, bpm, covers, render, import, backup, storage, i18n, pwa, usage. Sin interfaz.
  domain/     tipos y lógica pura: bailes, cola, simulación, rutinas, práctica, tempo, reglamentos
```

Reglas, comprobadas en `tests/unit/architecture.test.ts`:

- `domain` no importa nada fuera de `domain`.
- `core` no importa interfaz ni funcionalidades.
- Una funcionalidad usa a otra solo por su `index.ts`.
- `player` y `bpm` no se importan entre sí.

Una sección nueva es una carpeta en `features/`, una ruta en `app/routes.tsx` y una entrada en `app/navigation.ts`. Las secciones son cuatro: Inicio, Música, Entrenar y BPM. Entrenar (`/training`) tiene tres entradas: Entrenamiento completo (`/training/full`), Finales (`/simulator`) y Estadísticas (`/training/stats`). La dirección vieja del historial lleva a Estadísticas.

El icono del perfil va a la izquierda del título en todo `PageHeader`. `ui` no conoce el perfil: `AppShell` se lo pasa por `ui/headerLeading.ts`. El panel lateral (`features/profile`) se abre solo desde ese icono, se cierra al cambiar de pantalla y lleva a Configuración, que no está en la barra. `ui/useModal.ts` es la base común de `Sheet` y `Drawer`.

## Datos

Base `finalround`, versión 8 (`src/core/db/database.ts`).

| Tabla | Contenido |
|---|---|
| `tracks` | Metadatos: título, artista, álbum, duración, MIME, tamaño, `danceId`, favorito, tempo en pulsos por minuto y su origen, huella, fechas y, en un Paso Doble, sus [Highlights](#highlights-del-paso-doble) |
| `audioFiles` | `trackId` y `Blob`. Aparte, para que una lista nunca cargue audio |
| `folders` | [Carpetas propias](#carpetas-y-playlists-propias): nombre y orden. Se agregó en la versión 8 |
| `collections` | Playlists: carpeta, nombre, orden, `trackIds` en el orden propio y `sort` si se ven así |
| `playlistCovers` | Imagen elegida para una playlist. Sin fila, se ve la portada gris. Se agregó en la versión 8 |
| `settings` | Idioma, tema, perfil (nombre, descripción y foto), lo elegido para Inicio y borradores del simulador y de la rutina |
| `playerState` | Cola, posición, velocidad y volumen |
| `simulations` | Configuraciones guardadas del simulador: nombre, bailes en orden, canciones y tiempos |
| `renderParts` | Temporal: tramos de audio de la simulación o la rutina en curso. Se agregó en la versión 2 |
| `covers` | Tapa del archivo, en 512 y 128 px. Una fila vacía significa "revisado, sin tapa". Se agregó en la versión 3 |
| `routines` | Rutinas guardadas. Se agregó en la versión 5 |
| `workouts` | Historial de [práctica](#registro-de-práctica): una fila por sección, por día y por vez que se abre la app; cada entrenamiento completo tiene la suya. Se agregó en la versión 5 |

- Las carpetas de baile no se guardan: se derivan de `danceId`.
- El simulador elige temas solo por `danceId`. Un tema que está únicamente en una carpeta propia tiene `danceId: null` y queda afuera sin reglas extra.
- Eliminar una colección no elimina sus temas. Eliminar un tema borra su audio, su tapa y sus referencias en la misma transacción.
- "Sin clasificar" muestra los temas sin baile que tampoco están en una colección.
- Al importar sin elegir baile, `domain/detectDance.ts` lo toma del título y, si no dice nada, del nombre del archivo. Si nombra dos o más, queda `null`. `organizeByTitle` hace lo mismo, solo por título, con lo que está sin clasificar.
- **El formato lo decide el contenido** (`core/import/signature.ts`), nunca la extensión ni `file.type`, que en los teléfonos puede venir vacío. Los formatos, sus tipos y la lista del selector están en `domain/audioFormat.ts`. Un video se reconoce por el códec de sus pistas: `hasVideo` de `music-metadata` también da positivo con las imágenes de capítulos de un M4A.
- No hay índices únicos, salvo las claves primarias, por un fallo de WebKit ya documentado. Los duplicados se detectan por huella (tamaño más tres muestras del archivo).
- Para cambiar el esquema se agrega otra versión; las anteriores no se modifican. La 2 y la 3 solo suman una tabla cada una. `tests/unit/covers.test.ts` y `e2e/artwork.spec.ts` abren una base de la versión 2 y comprueban que todo sigue ahí. La 6 agrega a cada entrenamiento su día y de dónde salió; los anteriores quedan sin canciones, porque ese dato no se guardaba (`tests/unit/routineStorage.test.ts`). La 7 pone el 2.º Highlight en las finales ya guardadas, sueltas o dentro de una rutina. La 8 pone cada lista suelta dentro de una carpeta (`e2e/upgrade.spec.ts` abre una base de la versión 7).
- **No hay vuelta atrás:** una versión anterior de la app no falla con una base más nueva, y ese es el riesgo. Dexie 4.4.7, ante el `VersionError`, la abre igual, le repone los índices que espera y escribe con el formato viejo: la 0.6.0 guardaría playlists sin carpeta. Pasa lo mismo con una pestaña que quedó sin actualizar. Un problema se corrige con otra versión, no publicando la anterior.

### Carpetas y playlists propias

- **Latin y Standard no son filas** de `folders`: ninguna función que renombra, ordena o elimina carpetas puede alcanzarlas.
- **Siempre por id, nunca por nombre.** Una carpeta puede llamarse «Tango», como el baile, o como otra que ya se borró.
- **No hay playlists sueltas.** Crear una, o moverla, a una carpeta que no existe falla sin cambiar nada. Eliminar una carpeta quita sus playlists, sus portadas y sus lugares en Inicio en una sola transacción; las canciones quedan.
- **Conversión** (`upgradeCollections` en `domain/folder.ts`, la misma para la base y para las copias de seguridad): cada «carpeta» de antes, que era una lista, pasa a ser una carpeta con una playlist adentro. Las playlists van a una carpeta sin nombre, que se muestra como «Mis playlists» en el idioma de la app. Las listas conservan su id, y los de las carpetas salen de ellos: repetir la conversión no duplica.
- **Las canciones van por fecha de importación**, las más nuevas primero, salvo que la playlist tenga `sort: 'manual'`. `useLibrary` ya entrega `trackIds` como se ve (`orderCollections`), y de ahí lo toman las pantallas, el reproductor y las rutinas. Lo guardado no se reordena: por eso las posiciones que llegan a `reorderCollection` se aplican sobre el orden que se ve. Los bailes y las listas generales también van por fecha; el buscador y los paneles para elegir, por título.

### Inicio (`domain/home.ts`)

`homeLayout` guarda solo lo que se muestra, en orden: `dance:samba` o `playlist:<id>`. Sin nada guardado se ven los diez bailes, como siempre. Ocultar es no estar en la lista, así que una playlist nueva no aparece sola. Cada cambio lee y escribe en una transacción, y se ignora lo que ya no existe o no se reconoce.

### Copia de seguridad (`core/backup`)

Un ZIP sin comprimir con `finalround.json` (los datos), `musica/` y la foto del perfil.

| Alternativa | Por qué no |
|---|---|
| Solo los datos, sin audio | Obliga a conservar los archivos originales |
| JSON con el audio en base64 | Pesa un tercio más y hay que tenerlo entero en memoria |
| Una biblioteca de ZIP | Sin compresión, el formato son unas 100 líneas (`zip.ts`) |
| Sincronizar con un servidor | Necesita cuentas y rompe la idea de que la música y los datos no salen del dispositivo |

- **Memoria.** El archivo es un `Blob` hecho de referencias a los audios de la base. Solo se lee de a 1 MB, para la suma de control (CRC-32), que al restaurar detecta canciones dañadas.
- **Partes en iPhone.** `navigator.share` no sigue esa regla: WebKit lee entero en memoria cada archivo, y lo copia (`ShareDataReader.cpp`). Con 600 MB el panel no se abría. Por eso `partBytes` divide la música en ZIP de unos 100 MB. Cada parte lleva todos los datos y sirve sola; las listas se arman al final, con las canciones de todas las partes elegidas. Descargar con un enlace evitaría la memoria, pero hay reportes de que falla en la app instalada ([167341](https://bugs.webkit.org/show_bug.cgi?id=167341)).
- **Restaurar es sumar.** Una canción que ya está se reconoce por su huella y las listas pasan a apuntar a ella. Solo se le completa lo vacío: baile, favorito y tempo. Las filas con el mismo id y los ajustes ya elegidos quedan como estaban.
- **Si se corta, se repite.** Cada canción se guarda en su propia transacción y el resto en una sola al final. Repetirla no duplica nada.
- **Primero se revisa.** `parseManifest` controla todos los datos antes de escribir: una fila mal formada rompería las pantallas en cada arranque.
- **Versiones.** La copia lleva la versión de la base (`SCHEMA_VERSION` en `domain/backup.ts`). Al cambiar la base, una prueba falla hasta que se decida cómo convertir las copias anteriores. Una copia de la versión 6 se acepta y queda con el 2.º Highlight. Las listas sueltas de una copia de la 6 o la 7 entran en carpetas, como en la base. Una app anterior no abre una copia más nueva: lo avisa.
- Quedan afuera las tapas y los Highlights de cada canción, que se vuelven a sacar de cada archivo, la cola y los borradores.
- Guardar pide un segundo toque: iOS solo abre el panel de compartir como respuesta directa a uno. En los demás se descarga.

## Audio

- Hay un solo `<audio>` para toda la vida de la app (`HtmlAudioEngine`). Nunca pasa por `AudioContext`, porque iOS lo silencia con la pantalla bloqueada. El [modo en vivo](#velocidad) suena en paralelo, no a través de él.
- El reproductor prepara la URL del tema siguiente por adelantado. Al llegar `ended` asigna `src` y llama a `play()` sin ninguna espera.
- El primer toque habilita el elemento con un WAV mudo mientras se lee la base. iOS puede rechazar un `play()` posterior a una espera.
- Una URL en uso no se revoca hasta que otra la reemplaza.
- Un tema roto, o de un formato que este navegador no abre, se saltea con aviso. Si fallan tantos temas seguidos como tiene la cola, la reproducción se detiene.

### Velocidad

En WebKit, cada escritura de `playbackRate` con el audio en marcha corta el sonido un instante, **aunque repita el valor** ([fallo 163433](https://bugs.webkit.org/show_bug.cgi?id=163433), abierto desde 2016). Un arrastre escribía entre 30 y 60 valores, y los cortes se encadenaban.

Por eso hay dos caminos: el **modo en vivo**, sin cortes, y el elemento solo, que es la base y el respaldo.

#### Modo en vivo (`core/audio/live`)

Al tocar la velocidad, el sonido pasa a un `AudioWorklet` que estira el tema ya decodificado. Ahí la velocidad es un parámetro: se puede mover sin parar.

| Pieza | Responsabilidad |
|---|---|
| `LivePlayback.ts` | Cuándo entrar, cuándo salir y cómo seguir de cerca con el elemento |
| `StretchOutput.ts` | El `AudioContext`, el worklet, los fundidos. **Único archivo que conoce `signalsmith-stretch`** |
| `RateClock.ts` | Posición que se oye: la integral de la velocidad |
| `decodePcm.ts` | Decodifica y guarda en 16 bits |
| `stretch.worklet.ts` | La biblioteca en el hilo de audio, que lee esos 16 bits como muestras de ±1 |

1. **Preparar.** Con el control de velocidad a la vista (`prepareLive`) y después de un toque, decodifica el tema. La reproducción no espera nada.
2. **Entrar.** En el primer paso del control reanuda el contexto y comprueba que su reloj avance. Arranca el worklet en la posición del elemento, con un fundido de 30 ms, y recién entonces pone el elemento en `muted`.
3. **Seguir.** Cada paso va al worklet. El elemento sigue corriendo mudo, como sombra. Cuando la persona termina de elegir (al soltar, o tras 300 ms de quietud), toma la velocidad y la posición: su corte ya no se oye. Después se corrige si se aleja más de 50 ms, como mucho una vez por segundo y cada vez con menos frecuencia.
4. **Salir.** Al ocultar la app, pausar (también si pausa el sistema), terminar o cambiar el tema, tomar el elemento otra sesión, o si el contexto se detiene, no avanza o el worklet falla. El elemento queda en el punto que se oía y vuelve a sonar; después calla el worklet y se suspende el contexto. Al ocultar, todo ocurre dentro del evento.

**Regla:** fuera del modo en vivo, el elemento nunca está mudo.

- Mientras tanto, la posición en pantalla, la guardada y la de los controles del sistema es la que se oye.
- Hay un solo contexto, que se crea y habilita en un toque con música sonando o con el reproductor abierto. iOS no lo permite al apoyar el dedo ni al arrastrar. Sin uso queda suspendido.
- Al ocultar la app, el contexto se cierra, y el próximo toque crea otro. En iOS, el viejo puede decir que corre y no oírse ([291892](https://bugs.webkit.org/show_bug.cgi?id=291892)). El costo: si al volver lo primero que se toca es el control de velocidad, ese cambio va por el elemento.
- Memoria: unos 10 MB por minuto a 44,1 kHz (16 bits, estéreo). Mientras decodifica hay unos 30, por la copia en `float` del navegador. Se decodifica un tema por vez y se libera al cambiarlo, al ocultar la app o al salir de la pantalla. Un tema de más de 12 minutos no se decodifica.
- La CSP lleva `'wasm-unsafe-eval'`, que solo permite compilar WebAssembly. El worklet es un archivo propio (`?worker&url`) y está en el precaché; `blob:` y `'unsafe-eval'` siguen prohibidos.
- También funciona en los ritmos y el calentamiento de una rutina. Las finales, sueltas o en una rutina, no usan nada de esto.

La elección del algoritmo y sus mediciones están en la [investigación](investigacion-audio.md#e-cambio-de-velocidad-sin-cortes).

#### Sin modo en vivo

Si el tema todavía se está decodificando, es demasiado largo o Web Audio no responde:

- El número en pantalla sigue al dedo, y el audio cambia **una vez** (`setRate` y `commitRate`). Varios toques seguidos en + o − cuentan como un cambio. En iPhone puede oírse como un corte breve.
- `HtmlAudioEngine` no escribe un valor que ya está puesto. Nunca pausa, salta ni recarga, y `preservesPitch` se fija una sola vez.

### Sesiones

`engine.acquire(owner, callbacks)` entrega el elemento y los controles del sistema en exclusiva. La sesión anterior recibe `onSuspend`, ya en pausa. Con `release()` recupera el elemento y recibe `onResume`. Mientras no es la activa, sus métodos no hacen nada.

La velocidad pertenece al elemento, no a la sesión: quien recupera el elemento debe volver a fijar la suya. El reproductor lo hace en `onResume`.

## Logos y tapas

- `scripts/crop-images.mjs` (`npm run images -- <carpeta>`) recorta las imágenes de nueve bailes. Los originales no están en el repo. Solo recorta y achica.
- `scripts/generate-icons.mjs` (`npm run icons`) dibuja el icono de la app: el dibujo y sus colores están ahí. Si cambia, cambiar los nombres de archivo: teléfonos y navegadores lo guardan por dirección.
- `scripts/generate-logos.mjs` (`npm run logos`) dibuja los dos que no son foto ni bandera: Cha-Cha-Cha y la canción sin baile. SVG para la app, PNG para los controles del sistema, que no aceptan SVG de forma confiable.
- `domain/logos` sabe qué archivo y qué tipo le toca a cada baile. Las esquinas las redondea `.artwork`.

| Imagen | Bailes |
|---|---|
| Foto (JPEG) | Rumba, Vals Inglés, Tango, Slow Foxtrot, Quickstep |
| Bandera (PNG) | Samba, Paso Doble, Jive, Vals Vienés |
| Dibujo (SVG y PNG) | Cha-Cha-Cha, sin baile |

- `ui/DanceLogo` muestra el logo de un baile. `features/artwork` muestra el de una canción: su tapa o, si no tiene, el logo de su baile actual.
- **Extracción.** Importar no espera a la tapa. `core/covers` recorre después, de a uno, los temas sin fila en `covers`: así entran también los que ya estaban en la biblioteca. Si la app se cierra, sigue al reabrir. Antes de abrir cada imagen anota el intento, y no hay un tercero.
- Una tapa dañada, enorme o ilegible cuenta como "sin tapa".
- `coverCache` lee la base una vez por lista, comparte la URL entre vistas y la revoca 10 segundos después de la última.
- En los controles del sistema van la tapa y, de respaldo, la imagen del baile. En una simulación, el logo del baile que suena; en el descanso, el del próximo.

## Animaciones

- **Pantallas:** View Transitions, con `viewTransition` de React Router. `app/useNavigationMotion.ts` marca en `<html data-nav>` si se abre o se cierra el reproductor o si es otro cambio, y `index.css` elige la animación. Un navegador sin soporte navega sin animar.
- La tapa (`.player-art`) existe una sola vez por pantalla: en la barra o en el reproductor. Por eso el navegador la lleva de una a la otra.
- **Arrastrar para cerrar:** `features/player/dragToClose.ts` decide y `useDragToClose.ts` mueve `main`. Solo desde el panel del reproductor, con la página arriba del todo, y nunca desde un control deslizante. Mientras se arrastra se ve el fondo: la pantalla de abajo recién existe al volver.
- **Paneles:** al cerrarse, `ui/sheetExit.ts` anima el panel ya quitado como una imagen inerte. El estado y el foco no esperan.
- **Listas:** `ui/useEntrance.ts`, solo al montarlas y solo las primeras 12 filas.
- Durante una transición (hasta 360 ms) el navegador no entrega los toques. Con «Reducir movimiento» no hay ninguna; las e2e corren así, salvo `player-motion.spec.ts`.

## Simulador

| Pieza | Responsabilidad |
|---|---|
| `domain/simulation.ts` | Configuración, orden de la final, sorteo (con azar inyectable), total |
| `domain/restSound.ts` | Qué suena en el descanso. `BUILTIN_SOUNDS` lista los sonidos incluidos que ya tienen archivo |
| `domain/timeline.ts` | Tabla de tramos en muestras; tramo en un instante, saltar y volver |
| `core/render` | Arma el WAV: decodifica, convierte en un worker, guarda tramos y los une |
| `features/simulator/SimulationController.ts` | Estados, sesión de audio, metadatos y limpieza |

### Render

La simulación completa es **un solo WAV** de 16 bits y 44,1 kHz, con fades y descansos grabados. Con la pantalla bloqueada sigue sonando sin que corra JavaScript.

1. Decodifica una canción por vez y se queda solo con el tramo que suena.
2. El tramo se transfiere a un worker, que aplica el fade (coseno, igual potencia, cero exacto al final) y convierte a PCM.
3. Cada tramo se guarda como `Blob` en `renderParts` y se vuelve a leer, para que el navegador pueda usar el archivo guardado en vez de una copia en memoria. Depende de cada navegador.
4. El WAV final une cabecera, tramos y silencio. No se guarda otra copia: usa los tramos, que por eso se borran recién al terminar.

- Los límites se calculan en muestras enteras, sin redondeo acumulado.
- Una canción más corta que el baile termina el baile. No se repite ni se rellena, y el fade cae sobre su final real.
- El fade es siempre de 5 s (`FADE_SEC`), también en las finales guardadas antes de la 0.2. En un Paso Doble no cae dentro del baile sino después: empieza en la muestra en que termina el Highlight.
- **Sonido del descanso.** Se decodifica una vez, después de las canciones, y el mismo tramo se repite en cada descanso. Si es más corto, sigue el silencio; si es más largo, baja en 3 s (o la mitad del descanso) y termina en cero con él. No cambia el largo del WAV ni el espacio que se calcula. Si falta o no se puede leer, el descanso queda mudo y se avisa: nunca frena la final.
- Los sonidos incluidos están en `public/sounds`, con su licencia en `LICENSE.txt`, y van al precaché.
- La versión 4 de la base pasó los borradores con 30 s de descanso, el valor anterior, a 10 s. Corre una sola vez y no toca los descansos de las finales guardadas con nombre.
- Si el estéreo no entra en el espacio libre (más 10 MB de margen), o si el disco se llena al escribir, se prepara en mono y se avisa. Si tampoco entra, no empieza.
- Los temporales se borran al terminar, cancelar o fallar, y al abrir la app si hubo un cierre inesperado. Un Web Lock evita que otra pestaña borre los de una simulación en curso.

### Reproducción

- El baile, el descanso y el tiempo restante salen de `currentTime` y la tabla de tramos. No hay temporizadores.
- `prime()` habilita el audio dentro del toque. Si igual se rechaza el inicio, aparece "La simulación está lista" con un botón para empezar.
- "Anterior" reinicia el baile pasados 3 segundos; antes, va al previo. En un descanso vuelve al baile que terminó. En el último baile no se puede saltar.
- La pantalla se mantiene encendida mientras prepara y suena, si el sistema lo permite. En pausa puede apagarse.
- **Límite de la pantalla bloqueada:** título y baile se actualizan desde JavaScript. Si el sistema suspende la app, pueden quedar atrasados y los botones de baile pueden no responder, aunque el audio siga bien. Se corrigen al volver.

### Medición

Cinco MP3 estéreo de 3 minutos, bailes de 90 s y descansos de 30 s, en Chrome de escritorio (Windows, 23/12/2026): entre 4,1 y 4,3 s de preparación y 100,5 MB de archivo. En dos corridas, el proceso de la página subió entre 122 y 146 MB y después bajó casi al valor inicial. El proceso principal de Chrome subió unos 113 MB y no los había devuelto al empezar a sonar: parte del audio parece seguir en memoria. **Falta medirlo en teléfonos.**

## Highlights del Paso Doble

Un Paso Doble no termina por duración: termina con el 1.º, 2.º o 3.º Highlight, el remate de cada sección. El elegido es de la final (`setup.highlight`, por defecto el 2.º) y vale para cualquier canción. Los demás bailes no cambian.

| Pieza | Responsabilidad |
|---|---|
| `domain/highlights.ts` | Tipos, cuándo hace falta analizar y última validación de las marcas |
| `domain/simulation.ts` | `endAfterHighlight`: hasta dónde suena y desde dónde baja |
| `core/highlights/detect.ts` | El detector. Función pura, corre en un worker |
| `core/highlights/HighlightFinder.ts` | Busca los de una canción o devuelve los guardados. Dos pedidos a la vez comparten el análisis |
| `core/PendingScanner.ts` | Recorre lo pendiente en segundo plano. Lo comparten Highlights y tapas |

### Cuándo se analiza

- **Al importar, al pasar una canción a Paso Doble y al abrir la app.** Lo pendiente se deduce de la base, así que las canciones que ya estaban entran solas y un cierre a mitad de camino no pierde nada.
- **De a una, y nunca durante una final o una rutina.** `decodeInTurn` pone en fila todas las decodificaciones: dos canciones enteras en memoria pueden cerrar la app en iOS.
- **Si falta al tocar "Iniciar",** se analiza mientras se prepara la final. Nadie tiene que esperar antes.
- **Recuperación.** El intento se anota antes de decodificar. Si la app se cierra ahí, reintenta una vez; con dos fallos se rinde, porque la causa puede ser el archivo. Subir `HIGHLIGHTS_VERSION` vuelve a analizar toda la biblioteca, sola.

### Cómo se detecta

1. **Pulso.** Autocorrelación de los ataques, entre 90 y 140 pulsos por minuto.
2. **Candidatos.** Un pasaje fuerte que termina en un golpe y frena el pulso. No alcanza con un silencio, ni hace falta: un acorde sostenido también cuenta.
3. **Estructura.** Entre todas las ternas, la que mejor respeta el fraseo de «España Cañí», el estándar de competencia: el primero cerca del pulso 87, y después 71 y 87 pulsos, con 3 de tolerancia. En pulsos sirve para cualquier tempo.
4. **Certeza.** Se descarta si una terna así de buena podría salir por azar, si otra explicación es casi igual de buena o si el pulso no es claro. Se escucha con dos sensibilidades: si se contradicen, no se cree en ninguna.
5. **Límites.** Empieza unos ocho pulsos antes del golpe. Termina cuando la resonancia cae 30 dB o vuelve la música.

Los tres cortes más marcados no son siempre los tres Highlights: en la grabación real de prueba hay un golpe más fuerte a 4 segundos del segundo.

| Alternativa | Por qué no |
|---|---|
| Buscar silencios | Hay cortes que no son un remate, y remates sin silencio |
| Tiempos fijos por canción | Cambian con el tempo y con el largo de la introducción |
| Un modelo entrenado | Pesa varios MB y no hay grabaciones etiquetadas para entrenarlo ni medirlo |
| Marcar a mano | El pedido es automático. Puede sumarse después: solo habría que guardar las marcas |

### Sin certeza

La canción queda como `unclear`, sin marcas, y la lista lo avisa. En la final suena 1:30 con el fade normal, como cualquier baile. Si dura menos, suena entera y sin fade, para no taparle el último Highlight. El sorteo la deja para el final.

### Precisión medida

| Prueba | Resultado |
|---|---|
| 240 canciones sintéticas con el fraseo estándar, al azar en tempo, pausas, ruido, castañuelas y calderones | 210 bien, 28 sin resultado, 0 equivocadas, 2 con un final hasta 0,51 s tarde |
| 232 con otro fraseo, que no deberían dar nada | 1 dio marcas falsas |
| Una grabación real (131,6 s), decodificada por Chrome | Los tres, revisados sobre la forma de onda |
| Esa grabación con 100 variaciones mínimas de volumen, ruido y comienzo | Los mismos tres. El final varía hasta 0,4 s en el 1.º, dentro de la pausa; en los otros, menos de 0,1 s |
| Esa grabación saturada, a 32 kbps, sin graves, 5 % más rápida o 7 % más lenta | Los mismos tres |
| Esa grabación con eco fuerte, muy comprimida o con el comienzo o el final cortados | Sin resultado |

Las canciones sintéticas (`tests/helpers/pasoDoble.ts`) sirven para comparar versiones del detector, no para saber cuánto acierta con música de verdad. **Una sola grabación real no alcanza: falta probar con más.**

## Rutinas

| Archivo | Qué hace |
|---|---|
| `domain/routine.ts` | Bloques (calentamiento, ritmo, playlist propia, final), reparto del tiempo y problemas que impiden empezar |
| `domain/songPlan.ts` | Canciones que llenan un bloque |
| `domain/routineRun.ts` | Lista de lo que suena y posición: actividad, restante, siguiente, progreso |
| `features/routine/RoutineController.ts` | Estados, sesión de audio, encadenado y limpieza |
| `features/routine/draftStore.ts` | La rutina que se está armando, con guardado automático |

- **Reparto:** lo que dejan las finales y el calentamiento se divide por igual, en segundos enteros. Los ritmos siempre ocupan todo ese tiempo: si uno cambia, los demás compensan en proporción a lo que tenían, con un mínimo de un minuto. Con tiempos puestos a mano (`customTimes`), al cambiar el total, una final o el calentamiento se conservan las proporciones. Un arrastre se calcula desde donde empezó, para que ir hasta el tope y volver no pierda el reparto anterior. Si no entra el mínimo de cada ritmo, se informa.
- **Playlists propias:** un bloque `playlist` se reparte el tiempo igual que un ritmo (`isTimed`), y todo lo que sigue sobre ritmos vale también para él. Puede sonar entera o solo con las canciones elegidas. `withPlaylistSongs` pone al día nombres, carpeta y canciones al mostrar la rutina y al empezarla, sin tocar lo guardado: cambiar una playlist en Música no deja la rutina «con cambios sin guardar». Si se borró, el bloque queda sin canciones, con el nombre que tenía al guardar la rutina, y no se puede empezar. Ya empezada, la rutina usa lo que había en ese momento.
- **Finales:** cada bloque guarda una copia de la configuración del simulador y usa sus mismas funciones (`setupSeconds`, `planSimulation`, `renderSimulation`). Una final agregada antes de elegir ninguna canción toma la configuración del simulador cuando ahí están todas. Las demás no cambian solas: si después falta una canción, se elige desde la rutina y el resto queda igual.
- **Qué se graba antes:** solo las finales y las canciones que terminan antes de tiempo, porque en iPhone no se puede bajar el volumen. Las enteras suenan desde su archivo. Una hora entera en un WAV serían unos 635 MB.
- **Encadenado:** todos los `Blob` se leen al preparar. En `ended`, la fuente siguiente ya está lista y no se consulta la base, salvo para un reajuste. También queda lista la primera del bloque próximo, para saltar sin espera.
- **Tiempos:** cada bloque tiene su presupuesto en tiempo real (`blockSec`). Un ritmo o el calentamiento avanzan con el reloj, desde el instante en que empezaron (`blockStart`): si el sistema suspende la app, al volver la cuenta es correcta. Una final sale de `currentTime`, porque sus descansos están grabados. El único temporizador mira el reloj en pausa, cuando el audio no avisa nada.
- **Reajuste:** `follow` compara la música que falta con el tiempo que queda. Una pausa, otra velocidad, un salto o una canción rota se resuelven igual: si la diferencia cambió más de 2 s, `adjust` completa con más canciones o graba un final con fade para la que suena. A ese archivo se pasa unos segundos antes del fade. Si no se pudo grabar, la canción se corta al cumplirse el tiempo.
- **Cambio de canción:** `changeSong` inserta la nueva después de la actual y pasa a ella; del tiempo se ocupa el reajuste. Al azar elige entre las que menos sonaron en la actividad. La actual suena hasta que el archivo nuevo está leído.
- **Tiempo salteado:** `carryOver` lo pasa al próximo ritmo, aunque haya una final en el medio. Las canciones que faltan se eligen cuando ese ritmo empieza. Lo mismo pasa si un ritmo se queda sin canciones que funcionen.
- **Una canción que falla** se saltea con un aviso, y al terminar se dice cuál fue. Si no sonó nada de una actividad, la rutina no cuenta como completa. Si falla la preparación, la rutina no empieza.
- **Sesión:** la rutina tiene la suya (`'routine'`). Con ella activa no empieza una simulación, y al revés. Al terminar, la cola de la biblioteca vuelve en pausa.
- **Historial:** `core/practice` mide lo que suena, igual que en el resto de la app. El controlador solo avisa cuándo empieza y si terminó completa.

La preparación de una rutina de 60 minutos (una final de 8:10, un calentamiento y dos ritmos con MP3 de 3:30) tardó 4 s en Chrome de escritorio. En un teléfono no se midió.

## Registro de práctica

| Archivo | Qué hace |
|---|---|
| `domain/soundContent.ts` | Qué canción y qué baile hay en cada tramo de un archivo de audio |
| `domain/playbackMeter.ts` | Cuánto sonó de verdad, qué se reprodujo y qué finales terminaron |
| `core/practice/PracticeRecorder.ts` | Arma las filas del historial y las guarda. Es el único que escribe `workouts` |
| `domain/stats.ts`, `domain/calendar.ts` | Totales por día y generales, y los días del mes |

- **Se mide en el motor de audio, no en cada pantalla.** Todo suena por el mismo `<audio>`, así que hay un solo lugar donde contar y nada puede sumarse dos veces. Cada fuente dice qué contiene (`AudioSource.content`); el motor no sabe de rutinas ni de finales.
- **Tiempo:** lo que avanzó la posición del audio, con lo que pasó en el reloj como tope. Un salto adelanta solo la posición; un corte, solo el reloj: ninguno suma. No hay temporizadores: si el sistema congela la página y la música sigue, al volver avanzaron los dos y se cuenta. Es tiempo real, también con la velocidad cambiada.
- **Qué suma a cada baile:** su canción, suelta, en una rutina o dentro de una final. El calentamiento suma solo al total. Los descansos, a nada.
- **Qué suma a cada carpeta propia:** lo que se puso desde una de sus playlists. La cola guarda `playlistId` en cada elemento, así que el origen sigue al mezclar, al reordenar y al volver a abrir la app; `getOrigin` lo convierte en carpeta al cargar la canción. En una rutina lo da el bloque. Sin playlist de origen (la búsqueda, favoritas), una canción con baile suma solo a su baile, y una sin baile, a su carpeta si está en una sola. Si no, solo al total.
- **Una Samba puesta desde una carpeta propia** suma a `dances` y a la carpeta. `FolderTime.dances` guarda esa parte: el tiempo por baile la incluye, y el reparto la cuenta solo en la carpeta. Cada segundo está en un solo grupo y los porcentajes suman 100.
- **El historial no se reescribe.** Mover o borrar una playlist no cambia lo ya practicado. Si la carpeta existe se muestra con su nombre actual; si no, con el que tenía. Lo anterior a la versión 8 no tiene carpetas, porque ese dato no se guardaba.
- **Una reproducción** son 10 segundos oídos, o la mitad en una canción más corta. Pausar y seguir no cuenta otra; repetirla, sí.
- **Una final** cuenta si llegó al final sin saltear ningún baile. **Un entrenamiento completo**, si terminó sin saltear actividades.
- **Guardado:** cada 15 s de música, al pausar, al cambiar de sección, al terminar y al ocultarse la app. Siempre se reescribe la misma fila, así que guardar de más no duplica. Si falla, se intenta en el próximo. A la medianoche empieza otra fila.
- **Las estadísticas se calculan al mostrarlas**, desde el historial. No se guardan totales, que podrían quedar distintos.

## Analizador de BPM

| Pieza | Responsabilidad |
|---|---|
| `domain/tempo.ts` | BPM que se muestra, rango de búsqueda por baile, octava |
| `domain/tempoEstimate.ts` | Une las lecturas de varios tramos, confianza y estabilización en vivo |
| `domain/regulations.ts` | WDSF 2026 y WDC como datos con fuente y estado; comparación |
| `domain/tap.ts` | Tempo a mano |
| `core/bpm/detect.ts` | **Único archivo que conoce `realtime-bpm-analyzer`** |
| `core/bpm/pulse.ts` | Mide qué tan regular es el pulso, sin la biblioteca |
| `core/bpm/analyzeFile.ts` | Decodifica un archivo por vez y lo pasa al worker. Se puede cancelar |
| `core/bpm/microphone.ts` | Permiso, captura, avisos y cierre |

### Un solo número

La interfaz muestra un único entero, "BPM": **compases por minuto**, o sea pulsos por minuto divididos por los pulsos del compás (3 en los valses, 2 en Samba y Paso Doble, 4 en el resto o sin baile). La mitad exacta redondea hacia arriba. `toDanceBpm` es el único lugar que convierte.

- La base guarda los pulsos sin redondear. No hizo falta migrar nada, y al cambiar el baile el BPM se recalcula.
- Medir un archivo o el micrófono exige elegir el baile: sin él no se sabe en qué octava contar. A mano es opcional, porque cada toque ya es un pulso.
- Lo analizado se lleva a la octava del baile también al mostrarlo (`savedDanceBpm`): pudo medirse antes de elegir el baile. Lo marcado o escrito a mano se respeta.
- Al guardar en una canción sin baile, la canción recibe el baile usado para medir. Si no, la biblioteca mostraría otro número.
- Cerca de una mitad exacta, dos mediciones del mismo tema pueden dar enteros vecinos.

`features/bpm` no conoce el reproductor. Se cruzan solo en `core/audio`: el micrófono pide `pauseActive()` al motor.

### Biblioteca

`realtime-bpm-analyzer` 6.3.1, Apache-2.0. Usamos la entrada `realtime-bpm-analyzer/node`, que son funciones puras sin dependencias, y funciona empaquetada en un worker con la CSP de producción. Su licencia y las de todo lo que se distribuye están en `public/third-party-licenses.txt` (`npm run licenses`).

Sola no alcanza: siempre devuelve un número, también con ruido. Por eso medimos el pulso aparte y exigimos que coincidan varios tramos.

### Cómo se estima un archivo

1. Se decodifica a 22.050 Hz y se mezcla a mono. Se rechaza si dura menos de 6 s o más de 15 min.
2. Se analizan hasta 12 tramos de 12 s, repartidos por toda la canción.
3. La búsqueda abarca una octava centrada en el tempo del baile.
4. Cada tramo da un tempo y una fuerza de pulso (autocorrelación de los ataques, entre 0 y 1).
5. Hace falta que coincida al menos el 60 % de los tramos. Si no, no hay resultado.

**Confianza.** Es una regla propia, no una probabilidad. Combina la proporción de tramos que coinciden y la fuerza del pulso. No detecta un error de octava: todos los tramos pueden coincidir en el doble. En vivo nunca pasa de media.

### Precisión medida

Audio **sintético**, un ritmo por baile con su compás, 40 s. `tests/unit/detector.test.ts` repite estas mediciones. No sabemos el acierto con grabaciones reales.

| Caso | Correctos | Error máximo |
|---|---|---|
| Con percusión, 10 bailes | 10 de 10 | 0,08 % |
| Sin percusión, 10 bailes | 10 de 10 | 0,08 % |
| Cuerdas lentas, sin percusión, 10 bailes | 9 de 10 | 0,09 % |
| Con ruido y pulso irregular, 10 bailes | 10 de 10 | 0,16 % |
| Fuera de reglamento, 10 bailes | 10 de 10 | 0,09 % |
| Ruido y acordes sin ritmo | 12 de 12 sin resultado | — |

Resultados incorrectos o que dependen del contexto:

- Samba con cuerdas lentas y sin percusión: sin resultado.
- Rumba a 70: 140, el doble.
- Tonos que vibran con regularidad, sin ritmo: **4 de 6 dieron un tempo falso**, uno con confianza alta.
- En vivo, música suave sin percusión: muchas veces dice que no distingue un pulso. En la calibración, algunos acordes sin ritmo parecieron estables por unos segundos.

Los umbrales se eligieron con otras semillas del mismo generador, así que las cifras son optimistas.

`DETECTOR_REPORT=ruta npm test` guarda la tabla completa.

### Micrófono

- `getUserMedia` se llama dentro del toque, después de la explicación, con la música ya en pausa.
- Se piden `echoCancellation`, `noiseSuppression` y `autoGainControl` en `false`: deforman los ataques.
- Un `AudioWorklet` junta muestras y las pasa a un worker. Su salida es muda: la entrada no llega a los parlantes.
- Usa los últimos 10 s y lee una vez por segundo. Se da por estable cuando coinciden varias lecturas.
- `audioSession.type` pasa a `play-and-record` y vuelve al valor anterior al terminar.
- Pistas, contexto y worker se cierran al detener, salir de la pantalla, cambiar de modo, ocultar la app, reproducir música, fallar o si el sistema corta la pista.

### Reglamentos

Los valores y las fuentes están en [reglamentos.md](reglamentos.md). Se muestran siempre los dos juntos: WDSF 2026 y WDC. No hay selector ni cambio por fecha, por decisión de la persona que usa la app.

Se compara el entero que se ve. WDSF informa si está dentro, por debajo o por encima, y la distancia al límite más cercano. WDC es un valor único: informa la diferencia con signo. No se aplica ninguna tolerancia.

## Carga diferida

Simulador, rutinas y BPM se descargan al entrar (`lazy` en `app/routes.tsx`) y quedan en el precaché. El código inicial baja de 691 a 656 KiB (215 a 207 comprimido). La mejora es chica: la mayor parte son React, el router, Dexie y los textos en tres idiomas.

## Actualizaciones

La versión nueva queda en espera. El aviso ofrece actualizar solo si no hay audio ni una importación en curso. Si otra pestaña acepta la actualización, esta solo avisa.

Justo después de un despliegue, Cloudflare puede servir el `sw.js` nuevo con el `index.html` viejo. Por eso la entrada de `index.html` en el precaché lleva `integrity` (`manifestTransforms` en `vite.config.ts`): si el HTML no coincide, la instalación falla entera, sigue la versión anterior y se reintenta al recargar o al volver a la app. `core/pwa/update.ts` escucha cada intento por su cuenta, porque Workbox solo sigue el primero. Lo prueba `e2e/update.spec.ts`.

## Conteo de uso (`core/usage`)

Una PWA no tiene una tienda que cuente descargas. La app envía un registro anónimo a `functions/api/usage.ts`, que guarda en D1 una fila por instalación y día (`usage`) y los totales de ese día: entradas, segundos de música y veces que se usó cada función (`usage_totals`). `functions/metricas.ts` los resume en `/metricas`, una página HTML hecha en el servidor, sin JavaScript. El service worker no la intercepta (`navigateFallbackDenylist`).

| Alternativa | Por qué no |
|---|---|
| Analytics Engine de Cloudflare | Borra los datos a los tres meses y puede guardar solo una muestra |
| Web Analytics de Cloudflare | Cuenta visitas, no instalaciones, y suma un script externo |

- **El número está en `localStorage`, no en la base.** La copia de seguridad lleva los datos de la base: restaurarla en otro teléfono haría que dos instalaciones cuenten como una.
- **Nada espera al conteo.** Si falla, no se avisa y se prueba al volver a la app.
- **Solo en la dirección publicada.** En desarrollo y en las pruebas no hay interruptor ni envíos.
- **Sin aviso al abrir.** La 0.8.0 mostraba uno; se sacó en la 0.8.1. La explicación y el interruptor están en Ajustes. Al apagarlo se borra el número, y un envío en curso no lo recupera.
- **Repetir no duplica.** Se envía cuánto va del día, no cuánto sumar, y la base se queda con el número más alto. Un envío que se cortó se puede repetir.
- **Los totales esperan en `localStorage`** hasta que el servidor los confirma, y como mucho 14 días. Por eso el día lo pone la app, y el servidor ignora los que quedan lejos del suyo. Es el de Argentina en los dos lados.
- **La música sale del mismo medidor que las estadísticas** (`PracticeRecorder`, `onHeard`), sin pasar por el historial: se puede borrar, y una copia restaurada lo suma en otro teléfono.
- **Volver con música no es otra entrada.** Con el teléfono bloqueado, iOS puede suspender la página y avisar lo que sonó recién al volver: por eso se espera dos segundos antes de contarla.
- **Una función nueva** se agrega en `USE_NAMES` (`core/usage`), en `functions/_metrics/names.ts` y en la lista del panel. Las pruebas avisan si falta en alguna, y la base no cambia.

## Riesgos

| Riesgo | Mitigación | Estado |
|---|---|---|
| iOS no encadena temas con la pantalla bloqueada | Cambio síncrono de fuente en `ended` | **Falta probar en un iPhone** |
| Lo mismo dentro de una rutina, unas 17 veces por hora | Todas las fuentes listas de antemano. Si falla, la alternativa es grabar la rutina entera en un archivo | **Falta probar en un iPhone** |
| Safari y la app instalada no comparten datos | Aviso en la importación y en Configuración | La separación surge de la documentación de WebKit |
| El sistema borra la biblioteca por falta de espacio | Pedido de almacenamiento persistente y advertencia | El navegador puede negarlo |
| La preparación agota la memoria en iOS | Una canción decodificada por vez y tramos en disco | **Falta probar en un iPhone** |
| iOS no lee bien un WAV unido desde varios `Blob` guardados | Ninguna todavía; la alternativa es guardar el WAV unido, al doble de espacio | **Falta probar en un iPhone** |
| El tempo medido puede estar mal | Baile obligatorio, confianza y corrección a mano | **Falta medir con grabaciones reales** |
| En iPhone, cambiar la velocidad corta el sonido un instante | Modo en vivo; si no se puede, un solo cambio por gesto | **Falta probar en un iPhone** |
| Al bloquear la pantalla en vivo, iOS podría frenar el elemento por estar mudo | Vuelve a ser audible dentro de `visibilitychange`, y si estaba en pausa se reanuda | **Falta probar en un iPhone** |
| Un Highlight mal ubicado corta el Paso Doble donde no va | Ante la duda no se guarda nada y termina por tiempo | **Falta medir con más grabaciones reales** |
| Sin espacio al importar | Control previo de cuota y manejo de `QuotaExceededError` | Con pruebas unitarias |
| Node 20 está fuera de soporte | Versiones fijadas | Conviene pasar a Node 24 |

## Plan por módulos

1. **Base, biblioteca, reproductor, configuración y PWA.** Hecho.
2. **Simulador de finales.** Hecho.
3. **Analizador de BPM.** Hecho.
4. **Rutinas, historial y perfil.** Hecho. Falta probar todo en teléfonos reales.
