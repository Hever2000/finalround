# Auditoría integral de FinalRound

- **Fecha:** 28/12/2026
- **Base auditada:** `main` en `ab3ea0e`, versión 0.8.1 (la publicada)
- **Correcciones:** rama `audit/estabilidad`, versión 0.8.2

> **Ninguna prueba se hizo en un iPhone ni en un Android real, ni en Safari/WebKit.** Todo lo que figura como probado se probó en Chrome de escritorio (con pantalla y toque de teléfono emulados) o en tests automáticos. La sección 5 separa lo que falta validar a mano.

## 1. Resumen ejecutivo

**Estado general: bueno.** La app ya partía de una base sólida: capas comprobadas por tests, 708 tests unitarios y 109 de navegador, y una documentación que admite sus límites. No encontré fallas críticas ni nada que obligue a cambiar la arquitectura.

Sí encontré **34 problemas, todos corregidos**. La mayoría aparecía en situaciones poco comunes: almacenamiento lleno, sin conexión, lecturas fallidas, toques muy seguidos o bibliotecas grandes. Los cinco más importantes:

1. **La cola guardada podía perderse** si la base de datos fallaba al abrir la app.
2. **Un emoji cortado en el título volvía irrecuperable esa canción** en la copia de seguridad. Ahora también se recupera de copias ya hechas.
3. **Con el teléfono lleno no se podía crear una copia**, justo cuando más falta hace.
4. **Al volver a una lista larga se perdía el lugar** y la pantalla empezaba desde arriba.
5. **Con miles de canciones, un toque congelaba la app** mientras se redibujaba la lista entera.

| Control | Antes | Después |
|---|---|---|
| Tests unitarios | 706 de 708 en esta PC (los 2 fallos eran del entorno) | **767 de 767** |
| Tests de navegador | 109 de 109 | **109 de 109** |
| Tipos, lint y build | Bien | Bien |
| Vulnerabilidades en producción | 0 | 0 |

**Lo que falta para darla por lista:** la prueba en teléfonos reales. El riesgo principal es conocido y no depende del código: que iOS corte la música al pasar de una canción a otra con la pantalla bloqueada.

## 2. Arquitectura y riesgos

React 19, TypeScript estricto, Vite, Tailwind, Dexie (IndexedDB) y Zustand. Todo vive en el dispositivo; lo único que sale es un conteo de uso anónimo.

- **`domain`:** reglas puras (tiempos, rutinas, estadísticas), sin navegador.
- **`core`:** base de datos, audio, preparación de finales, copias, BPM y PWA.
- **`features` y `ui`:** pantallas y componentes. **`app`:** conecta los módulos.

Un test impide que las capas se mezclen. **No propongo ninguna migración:** la estructura es adecuada para el tamaño del producto.

| Riesgo | Situación |
|---|---|
| iOS puede suspender la app con la pantalla bloqueada | Las finales son un solo audio y lo evitan. Las canciones sueltas y las rutinas siguen expuestas |
| La música existe solo en el teléfono | Copia manual, ahora más resistente a fallos |
| La base (versión 8) no tiene vuelta atrás | Una versión vieja de la app **igual la abre** y escribe con el formato anterior. La documentación decía que no podía; corregido. Ver pendiente M1 |
| Memoria al preparar finales largas | Se decodifica de a una canción. Sin cifras reales de iPhone |

## 3. Problemas encontrados y corregidos

La gravedad combina el daño con la probabilidad. **No hubo críticos.** Casi todos quedaron con un test que reproduce el problema; los que no, lo dicen.

### Gravedad media o mayor

| # | Problema | Ubicación | Solución |
|---|---|---|---|
| 1 | **Medio-alto.** Si fallaba la lectura inicial, al salir se guardaba una cola vacía encima de la buena | `src/app/bootstrap.ts` | Solo se guarda si la lectura inicial funcionó |
| 2 | Un emoji partido al cortar el nombre a 100 caracteres dejaba esa canción irrecuperable en la copia | `src/domain/backup.ts`, `src/core/backup/zip.ts` | Se corrige al crear y se recupera de copias viejas |
| 3 | Sin espacio, fallaba el guardado de la práctica y eso impedía crear la copia | `src/features/settings/backupStore.ts` | La copia sigue; la práctica queda para el próximo guardado |
| 4 | Una tapa no leída por falta de conexión quedaba marcada como revisada y no aparecía nunca | `src/core/covers/` | Primero se carga el lector y recién después se anota el intento |
| 5 | Arrastrar la barra mientras cambiaba la canción movía la canción nueva | `src/features/player/components/SeekBar.tsx` | El arrastre pertenece a la canción donde empezó |
| 6 | Cambiar la velocidad y preparar otra cosa podía dejar dos canciones enteras en memoria | `src/core/audio/live/` | Comparten la misma fila de decodificación |
| 7 | Al volver atrás se perdía el lugar en la lista | `src/features/library/remembered.ts` (nuevo) | La lista se dibuja completa de entrada. Cualquier cambio en la base descarta lo recordado |
| 8 | Cada toque redibujaba todas las filas | `TrackList.tsx`, `TrackRow.tsx`, `SelectableTrackList.tsx` | Solo se redibuja lo que cambió |

### Gravedad media-baja

| # | Problema | Ubicación | Solución |
|---|---|---|---|
| 9 | Una sola canción ilegible impedía hacer la copia | `src/core/backup/backup.ts` | La copia se hace y **avisa qué canciones quedaron afuera** |
| 10 | Una playlist sin carpeta válida volvía imposible restaurar toda la copia | `src/core/backup/backup.ts` | Va a la carpeta general dentro de la copia; tus datos no cambian |
| 11 | Con MP3 de bitrate variable, la rutina podía pasarse del tiempo | `src/features/routine/RoutineController.ts` | Usa la duración real cuando es mayor que la anotada |
| 12 | Las preparaciones canceladas seguían haciendo fila | `src/core/render/` | La cancelación llega hasta la decodificación |
| 13 | Buscar con apóstrofo tipográfico (`’`) no encontraba títulos con `'` | `src/domain/library.ts` | Se tratan como iguales |
| 14 | Lo practicado con la app congelada se podía anotar en el día equivocado | `src/domain/playbackMeter.ts` | Se acredita al momento en que sonó |
| 15 | En horizontal, el notch podía tapar el mini reproductor y los avisos | `MiniPlayer`, `SessionBar`, `PlayerNotice`, `UpdateBanner` | Márgenes seguros laterales. Sin test: **falta verlo en un iPhone** |

### Gravedad baja

| # | Problema | Ubicación |
|---|---|---|
| 16 | Avisos atrasados de la canción anterior podían afectar a la que se estaba cargando | `PlayerController.ts` |
| 17 | El mismo caso, con los errores de la canción anterior | `PlayerController.ts` |
| 18 | Al vaciar el reproductor quedaba retenida la canción precargada | `PlayerController.ts` |
| 19 | La velocidad elegida al terminar un tema podía no aplicarse al siguiente | `HtmlAudioEngine.ts` |
| 20 | Saltar o reiniciar un ritmo durante una carga podía perder la orden de reproducir | `RoutineController.ts` |
| 21 | Tocar reproducir mientras se preparaba la canción siguiente repetía la que terminó | `RoutineController.ts` |
| 22 | Terminar la rutina durante una carga producía un error sin manejar | `RoutineController.ts` |
| 23 | Al recalcular la rutina podía repetirse la canción que sonaba | `src/domain/routineRun.ts` |
| 24 | «Reintentar» se podía tocar con una rutina inválida | `RunPage.tsx` |
| 25 | No se reconocían MP3 con varias etiquetas seguidas al principio | `src/core/import/signature.ts` |
| 26 | «Hoy» y el calendario quedaban viejos si la app seguía abierta al otro día | `StatsPage.tsx` |
| 27 | Si fallaba agregar o editar canciones, el error quedaba tapado por el panel | `AddTracksSheet.tsx`, `EditTrackSheet.tsx` |
| 28 | Un doble toque al agregar canciones guardaba dos veces | `AddTracksSheet.tsx` |
| 29 | «Cambiar baile» venía con «Sin baile» elegido: Guardar borraba el baile de toda la selección | `SelectableTrackList.tsx`, `DanceSelect.tsx` |
| 30 | El micrófono podía anunciar que escuchaba con el audio suspendido (**plausible: el fallo original no se reprodujo**) | `src/core/bpm/microphone.ts` |
| 31 | El contador de uso leía cuerpos grandes antes de rechazarlos | `functions/api/usage.ts` |
| 32 | Tras restaurar una copia no se buscaban los Highlights de los Paso Dobles | `src/app/bootstrap.ts` |
| 33 | El build con otra carpeta de salida calculaba mal la integridad del HTML (sin test propio) | `vite.config.ts` |
| 34 | Un test de preparación de finales fallaba con Node 24: no soltaba los renders. La app sí lo hace | `tests/unit/render.test.ts` |

### Cambios de comportamiento

Son solo dos, y los dos protegen datos:

- **«Cambiar baile» masivo** exige elegir una opción antes de Guardar. «Sin baile» sigue disponible.
- **La copia** se completa aunque falte leer una canción, y muestra cuáles quedaron afuera.

## 4. Rendimiento

### En Chrome, con pantalla de teléfono y procesador 6 veces más lento

| Medición | Antes | Después |
|---|---|---|
| Lugar en la lista al volver atrás | Se pierde (3 de 3) | **Se recupera (3 de 3)** |
| Bloqueo más largo al abrir 1.000 canciones | 1.190–1.670 ms | **130–260 ms** |
| Bloqueo más largo al abrir 3.000 canciones | 3.810–4.140 ms | **390–650 ms** |
| Marcar una canción entre 3.000 | 399 ms | **105 ms** |
| Abrir el menú de una canción entre 3.000 | 1.690 ms | 1.341 ms |
| Tiempo total para abrir 1.000 canciones | 1,7–2,3 s | 1,5–2,1 s: **sin mejora concluyente** |

«Bloqueo» es el tiempo en que la app no responde a ningún toque. Abrir una lista enorme tarda lo mismo, pero ya no congela la app de una sola vez. Los rangos salen de 4 u 8 aperturas; marcar y abrir el menú son la mediana de 3.

### En aislamiento (3.000 filas, jsdom, mediana de 5)

| Operación | Antes | Después |
|---|---|---|
| Ordenar por título | 193 ms | 7,5 ms |
| Redibujar al abrir el menú | 305 ms | 37 ms |
| Actualizar tras un cambio en la base | 300 ms | 18,5 ms |
| Marcar una casilla | 109 ms | 4,9 ms |

Estos números sirven para comparar, no para predecir los de un teléfono.

### Tamaño de descarga

**No bajó.** El precaché pasó de 2.895 a 2.902 KiB (+6 KiB, por las correcciones). La oportunidad real está en el sonido de aplausos (pendiente B6).

## 5. Móvil y PWA

### Comprobado en Chrome de escritorio

- Uso sin conexión, actualización de versión, manifest, instalación y rutas directas.
- Media Session: título, posición y botones, con valores siempre válidos.
- Pantallas de 320 px, en los tres idiomas y los dos temas, sin desbordes.
- Una cola con todas las canciones rotas se detiene; no queda en un bucle.
- Las listas no cargan audio. No hay animaciones que gasten batería en segundo plano.

### Requiere un teléfono real

Los pasos detallados están en [docs/pruebas-dispositivos.md](docs/pruebas-dispositivos.md).

| Prioridad | Qué probar | iPhone | Android |
|---|---|---|---|
| **1** | Tres canciones seguidas y una rutina entera con la pantalla bloqueada, app instalada | Sí | Sí |
| **1** | Llamada y desconexión de auriculares, también después de mover la velocidad | Sí | Sí |
| **1** | Crear, guardar y restaurar una copia de varias partes | Sí | Sí |
| **2** | Una final larga y canciones de 10–12 minutos (memoria) | Sí | Sí |
| **2** | Importar cientos de archivos, y bloquear la pantalla a la mitad | Sí | Sí |
| **2** | Volver tras un rato largo en segundo plano (conexión con la base) | Sí | — |
| **2** | Ahorro de batería del fabricante | — | Sí |
| **3** | Horizontal con notch, teclado sobre los paneles y barra de estado en tema claro | Sí | — |
| **3** | Permiso de micrófono y BPM con música real | Sí | Sí |
| **3** | Tiempos con más de 1.000 canciones y almacenamiento lleno | Sí | Sí |

## 6. Estado por funcionalidad

«Bien» significa correcto en las pruebas automáticas.

| Funcionalidad | Estado | Falta |
|---|---|---|
| Biblioteca, carpetas y playlists | Bien, con correcciones | Medir en un teléfono con muchas canciones |
| Reproductor y velocidad | Bien, con correcciones | Pantalla bloqueada, llamadas y Bluetooth |
| Finales | Bien; un solo audio de principio a fin | Memoria en iPhone |
| Rutinas | Bien, con correcciones de tiempos y casos límite | Pantalla bloqueada: es el mayor riesgo |
| BPM | Bien | Acierto con más grabaciones reales y micrófono |
| Estadísticas | Bien; no se cuenta doble entre módulos | — |
| Perfil y ajustes | Bien | — |
| Copia de seguridad | Bien, mucho más resistente | Partes de 100 MB en iPhone |
| Contador de uso y métricas | Bien; no envía datos personales | — |

La coherencia entre módulos se verificó con miles de casos generados (reparto de tiempos y armado de listas) y con cambios de horario en 12 zonas, de 2015 a 2027.

## 7. Seguridad y persistencia

**Sin vulnerabilidades explotables encontradas.**

- **Contenido:** los títulos, nombres e imágenes no pueden ejecutar código. La política de seguridad y las cabeceras son estrictas.
- **Servidor:** consultas parametrizadas, y ahora un límite de tamaño antes de leer el pedido.
- **Dependencias:** 0 vulnerabilidades en producción. Hay 4 moderadas, solo en herramientas de desarrollo. El arreglo automático baja de versión una de ellas con cambios incompatibles, así que no lo apliqué.
- **Datos existentes:** no cambié la versión de la base ni el formato de la copia. **Las copias viejas siguen sirviendo.**
- **Restaurar nunca borra:** solo suma lo que falta. Las migraciones 1 a 8 no destruyen datos.

## 8. Tests

| Control | Resultado |
|---|---|
| Tipos (`npm run typecheck`) | Bien |
| Lint (`npm run lint`) | Bien |
| Unitarios, Node 24 y Python 3 | **767 de 767**, 45 archivos |
| Navegador (Playwright, Chrome) | **109 de 109**, 3,2 min |
| Build de producción | Bien |
| `npm audit --omit=dev` | 0 vulnerabilidades |

- **59 tests nuevos**, en 9 archivos nuevos y 11 ampliados.
- **Con el Node 20 de esta PC fallan 2 tests, igual que antes.** Uno necesita `Promise.withResolvers` y el otro, un `python3` real; en Windows ese nombre es un acceso directo a la tienda. La integración continua usa Node 22 en Linux, donde los dos se cumplen.
- **Después de la prueba en navegador solo cambié tests**, no código de la app.

## 9. Pendientes

### Crítico

Ninguno conocido.

### Alto

- **A1. Probar en un iPhone y un Android reales**, empezando por la prioridad 1 de la sección 5. **Solo se puede hacer a mano.**

### Medio

- **M1. Pestañas viejas y una base nueva.** Una pestaña con la versión anterior puede escribir datos con formato viejo. *Propuesta:* que se cierre o pida recargar al detectar el cambio. Hay que hacerlo **antes** de una versión 9 de la base. No lo apliqué porque afecta los datos y cómo se actualiza la app.

### Bajo: requieren tu decisión

- **B1.** El historial guarda reproducciones desde 1 segundo. ¿Conviene un mínimo mayor?
- **B2.** Los tiempos puestos a mano se pierden si la rutina deja de entrar por un momento. *Propuesta:* recordar las últimas proporciones.
- **B3.** Al insertar una canción en una rutina pueden quedar dos iguales seguidas.

### Bajo: técnicos

- **B4.** Con un panel abierto, la página de atrás se puede desplazar (plausible). El arreglo obvio puede chocar con otro que ya existe para iOS 26: conviene probarlo en un iPhone.
- **B5.** Una actualización trabada por otra pestaña congelada deja la pantalla inicial sin mensaje.
- **B6.** Comprimir mejor los aplausos (649 KB) ahorraría entre 215 y 325 KB. Las banderas suman 263 KB.
- **B7.** Si se pierde la conexión justo al cargar una parte del lector de etiquetas, una tapa todavía puede quedar sin leer y un título tomar el nombre del archivo.
- **B8.** Volver a una lista menos de 0,3 s después de un cambio todavía pierde el lugar.
- **B9.** Las playlists que se pueden reordenar siguen redibujándose enteras.
- **B10.** El enlace a la carpeta dentro de una playlist mide unos 28 px de alto: es chico para el dedo.
- **B11.** Un texto en ruso queda incompleto con 21, 31 o 41 canciones.
- **B12.** Las 4 vulnerabilidades moderadas de desarrollo.
- **B13.** La PC de desarrollo usa Node 20, que ya no recibe soporte.
- **B14.** `docs/arquitectura.md` informa una carga inicial de 656 KiB; hoy es de unos 807 KiB (254 KiB comprimida).

## 10. Recomendaciones

1. **Probar en teléfonos antes de sumar funciones.** Es lo que más riesgo despeja.
2. **Repasar la 0.8.2 en un iPhone apenas esté publicada.** Unir a `main` publica automáticamente. Ante un problema, sacar una versión nueva en vez de volver atrás.
3. **Resolver M1 antes de cambiar la base otra vez.**
4. **Sumar WebKit a Playwright.** No reemplaza al iPhone, pero detecta diferencias de Safari en cada cambio. Requiere descargar el navegador.
5. **Pasar la PC a Node 22 o 24.** La suite completa ya pasa en Node 24.
6. **Dibujar solo las filas visibles** únicamente si aparecen usuarios con miles de canciones. Hoy no justifica la complejidad.
