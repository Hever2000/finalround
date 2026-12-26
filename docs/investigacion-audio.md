# Investigación: audio, iOS, BPM y stack

Fecha: 2026-12-23. Versión actual de Safari a esa fecha: 27.3 (14/12/2026).

Leyenda: **[V]** verificado en fuente primaria o ejecutado localmente. **[I]** inferencia nuestra. **[R]** reporte de usuarios en un bug, sin confirmación oficial.

Nada de esto se probó en un iPhone o Android real. Los puntos marcados "probar en dispositivo" son obligatorios antes de dar por buena la función.

## A. iOS: Safari y PWA instalada

### Reproducción en segundo plano y pantalla bloqueada

| Hecho | Estado | Fuente |
|---|---|---|
| El audio se cortaba al salir de una PWA standalone. Arreglado en iOS 15.4 | [V] | [198277](https://bugs.webkit.org/show_bug.cgi?id=198277), comentario del 13/05/2022 |
| `ended` se disparaba pero el `play()` siguiente no sonaba en segundo plano (visto en 17.2) | [V] | [173332](https://bugs.webkit.org/show_bug.cgi?id=173332), [261554](https://bugs.webkit.org/show_bug.cgi?id=261554) |
| Safari 17.5 (13/05/2024): "Fixed HTML5 `<audio>` playback to continue to the next media activity when in the background" | [V] | [Notas 17.5](https://developer.apple.com/documentation/safari-release-notes/safari-17_5-release-notes) |
| El bug equivalente específico de PWA standalone sigue en estado NEW, sin actividad desde 28/09/2023 | [V] | [261858](https://bugs.webkit.org/show_bug.cgi?id=261858) |
| iOS 26.0-26.1: al reabrir la PWA, `<audio>` resolvía `play()` sin sonar. Arreglado en 26.2 (12/12/2025) | [V] | [295518](https://bugs.webkit.org/show_bug.cgi?id=295518), [Notas 26.2](https://developer.apple.com/documentation/safari-release-notes/safari-26_2-release-notes) |
| Web Audio queda en silencio al volver del segundo plano en PWA. Sigue NEW; un usuario lo da por resuelto en 26.2 beta 3 | [V]/[R] | [291892](https://bugs.webkit.org/show_bug.cgi?id=291892) |

**Respuesta a `ended` -> `src` -> `play()` bloqueado:** debería funcionar desde iOS 17.5 [V en Safari, por notas de versión]. En standalone no hay confirmación oficial [I]. Ya hubo regresiones en iOS 15, 17.2 y 26.0. Por eso:

- Cola del reproductor: usar un único `<audio>` persistente y, en `ended`, cambiar `src` y llamar `play()` de forma síncrona, con la URL del tema siguiente ya creada. No hacer lecturas asíncronas de IndexedDB en ese momento [I].
- Simulador: un solo archivo ya renderizado. No depende de ninguno de estos arreglos [I].
- No enrutar el reproductor por `AudioContext` (`createMediaElementSource`). Un ingeniero de WebKit explicó en 198277 (2022) que iOS trataba Web Audio como audio "ambient" y lo bloqueaba en segundo plano.

### Blob URL e IndexedDB

- [V] Safari 15.4 rompía los blobs por rangos `bytes=0-`; corregido en marzo de 2022 ([238170](https://bugs.webkit.org/show_bug.cgi?id=238170)). Safari 17.0 trae "Fixed Blob range requests".
- [V] Safari 27.3 corrige el parseo de `Range` en URLs `blob:` y un `put()` de IndexedDB que podía borrar el registro previo al violar un índice único. Conviene no usar índices únicos salvo la clave primaria [I].
- [V] WebKit guarda los blobs de IndexedDB en archivos aparte (tabla `BlobFiles`, [SQLiteIDBBackingStore.cpp](https://github.com/WebKit/WebKit/blob/main/Source/WebCore/Modules/indexeddb/server/SQLiteIDBBackingStore.cpp)). Leer el blob no debería cargarlo entero en memoria [I].
- [V] Hubo reportes de blobs que no se podían guardar en navegación privada ([198278](https://bugs.webkit.org/show_bug.cgi?id=198278), 2019). No verificamos el estado actual: capturar el error y avisar.
- [V] Safari 26.5 corrige conexiones de IndexedDB que quedaban rotas hasta recargar. Manejar el cierre de la base y reabrirla [I].
- Regla: guardar `Blob` en Dexie, en una tabla separada de los metadatos. Revocar cada object URL al dejar de usarla, nunca mientras suena [I].

### Media Session

- [V] Safari 15+: `metadata`, `playbackState`, `setPositionState`, `play`, `pause`, `stop`, `previoustrack`, `nexttrack`, `seekbackward`, `seekforward`, `seekto` ([datos de MDN](https://github.com/mdn/browser-compat-data/blob/main/api/MediaSession.json)).
- [V] WebKit traduce cada acción a un comando remoto distinto de iOS y fija el salto en 15 s ([MediaSession.cpp](https://github.com/WebKit/WebKit/blob/main/Source/WebCore/Modules/mediasession/MediaSession.cpp), [RemoteCommandListenerCocoa.mm](https://github.com/WebKit/WebKit/blob/main/Source/WebCore/platform/cocoa/RemoteCommandListenerCocoa.mm)).
- [I] La pantalla bloqueada tiene un solo par de botones laterales. Si se registran saltos y pistas a la vez, los saltos pueden tapar anterior/siguiente. Registrar solo `previoustrack`/`nexttrack` + `seekto`, y dejar `seekforward`/`seekbackward` en `null`. Probar en dispositivo.
- En el simulador, `previoustrack`/`nexttrack` pueden saltar entre bailes cambiando `currentTime` del archivo único [I].

### Velocidad, volumen, sesión

- [V] `playbackRate` está soportado; `preservesPitch` sin prefijo desde Safari 17.2.
- [V] En iPhone `volume` siempre vale 1 y asignarlo no hace nada. Desde Safari 26 sí funciona en iPadOS. **El fade-out debe quedar grabado en el render.** Detectar con `:volume-locked` y ocultar el control de volumen.
- [V] `navigator.audioSession.type` existe desde Safari 16.4 y no existe en Chrome. Usar detección de función. Según el [borrador W3C (13/11/2024)](https://www.w3.org/TR/audio-session/), un micrófono activo se termina si el tipo no es `play-and-record` o `auto`.

### Almacenamiento

- [V] Desde Safari 17: hasta 60 % del disco por origen, y la PWA instalada tiene la misma cuota que el navegador ([WebKit, 10/08/2023](https://webkit.org/blog/14403/updates-to-storage-policy/)).
- [V] `persist()` se concede por heurística; una de ellas es estar abierta como app de pantalla de inicio. Los orígenes persistentes quedan normalmente fuera del desalojo automático.
- [V] El borrado a los 7 días sin uso aplica en Safari. El dominio propio de la PWA instalada está exento ([política ITP](https://webkit.org/tracking-prevention/)).
- [V] La misma página dice que los datos de la PWA están aislados de Safari. Consecuencia [I]: la biblioteca importada en Safari **no aparece** en la app instalada. Hay que invitar a instalar antes de importar.

### Micrófono

- [V] `getUserMedia` funciona en standalone desde iOS 13.4 aproximadamente ([185448](https://bugs.webkit.org/show_bug.cgi?id=185448)).
- [R] El permiso no se conserva entre sesiones en la PWA ([215884](https://bugs.webkit.org/show_bug.cgi?id=215884), comentarios hasta 10/2026).
- [V] Ese bug nació porque cambiar el hash de la URL revocaba el permiso. Usar rutas por History API, no hash router.
- [R] Abrir el micrófono baja el volumen o cambia la salida al auricular ([218012](https://bugs.webkit.org/show_bug.cgi?id=218012), aún reportado en 18.6). La calidad de salida también se degrada ([311451](https://bugs.webkit.org/show_bug.cgi?id=311451), NEW).
- [R] iOS 27.0 crepitaba con cancelación de eco activa; quien reportó lo ve resuelto en 27.2 ([326286](https://bugs.webkit.org/show_bug.cgi?id=326286)).
- [V] Safari 27.3 corrige que `getUserMedia()` con `echoCancellation: false` interrumpiera el micrófono en todo el sistema.
- Regla [I]: pausar el reproductor antes de medir BPM en vivo; pedir `echoCancellation`, `noiseSuppression` y `autoGainControl` en `false`; leer `getSettings()` para saber qué se aplicó; al terminar, detener las pistas y volver a `audioSession.type = 'playback'`.

### Wake Lock

- [V] Funciona en PWA instalada desde iOS 18.4 (31/03/2025, "Fixed Wake Lock API for Home Screen Web Apps"). Se pierde al ocultar la app: volver a pedirlo en `visibilitychange`.

## B. Render del simulador en un solo archivo

### Cuentas (cálculo propio)

Cinco bailes de 90 s, más cuatro descansos de 30 s = 570 s. Sin descansos = 450 s.

| Formato | Bytes/s | 450 s | 570 s |
|---|---|---|---|
| WAV 16 bits, estéreo, 44,1 kHz | 176.400 | 79 MB | 101 MB |
| WAV 16 bits, mono, 44,1 kHz | 88.200 | 40 MB | 50 MB |
| WAV 16 bits, mono, 32 kHz | 64.000 | 29 MB | 36 MB |
| MP3 160 kbps | 20.000 | 9 MB | 11 MB |

Un tema decodificado (float de 32 bits, estéreo, 44,1 kHz) ocupa 353 kB/s: 74 MB si dura 3:30, 106 MB si dura 5:00. Cinco temas juntos serían 370-530 MB.

- [V] Decodificar en paralelo mata la pestaña en iOS: un ingeniero de WebKit lo reprodujo con más de 1,5 GB ([227636](https://bugs.webkit.org/show_bug.cgi?id=227636), NEW). También hay un reporte de liberación tardía ([189337](https://bugs.webkit.org/show_bug.cgi?id=189337)).
- [V] `decodeAudioData` remuestrea a la frecuencia del contexto y deja inutilizable el `ArrayBuffer` de entrada ([Web Audio](https://www.w3.org/TR/webaudio/)). `new OfflineAudioContext(2, 1, 44100)` fija 44,1 kHz para todos los temas.
- [V] `OfflineAudioContext` solo existe en el hilo principal (`Exposed=Window`). La decodificación es asíncrona, pero debe lanzarse desde ahí.

### Opciones de codificación

| Opción | Estado | Licencia | Tamaño gzip | Veredicto |
|---|---|---|---|---|
| WAV propio | Sin dependencia | - | ~0 | **Elegida** |
| WebCodecs `AudioEncoder` | Safari 26+. En el código de WebKit: AAC, Opus y PCM sí; MP3, FLAC y Vorbis no. Disponible en Worker | - | 0 | Deja afuera iOS 17-18 y exige un muxer |
| mediabunny 1.66.8 (15/12/2026) | Muy activo | MPL-2.0 | 199 kB completo, admite tree-shaking | Bueno si se adopta AAC |
| @mediabunny/mp3-encoder 1.66.8 | Activo, LAME en WASM, ~55x tiempo real según su autor | MPL-2.0 | 118 kB | Alternativa |
| wasm-media-encoders 0.7.0 (24/05/2024) | Poco activo, estable | MIT (incluye LAME: revisar LGPL) | 66 kB | **Mejor opción si algún día hace falta MP3** |
| @breezystack/lamejs 1.2.7 (17/10/2023) | Sin versiones nuevas | LGPL-3.0 | 67 kB | No |
| lamejs 1.2.1 (02/12/2021) | Abandonado | LGPL-3.0 | - | No |

### Recomendación

**WAV PCM de 16 bits, estéreo, 44,1 kHz. Alternativa automática: el mismo WAV en mono** si `storage.estimate()` no alcanza o si falla la escritura.

Por qué: no agrega dependencias, los límites entre bailes son exactos a la muestra (incluido descanso 0 s), el salto por tiempo es exacto, no hay segunda compresión con pérdida y funciona en todas las versiones. El costo es disco temporal, que la cuota cubre de sobra.

Procedimiento, un tema por vez:

1. Hilo principal: leer el blob del tema y decodificarlo.
2. Copiar solo el tramo necesario y soltar la referencia al `AudioBuffer`.
3. Worker: recibir el tramo por transferencia, aplicar ganancia y fade-out, convertir a 16 bits.
4. Guardar ese tramo como `Blob` en IndexedDB antes de pasar al siguiente tema.
5. Al final: `new Blob([cabecera, tramo1, silencio, tramo2, ...], { type: 'audio/wav' })`, guardarlo y borrar los tramos.
6. Reproducir el blob releído desde IndexedDB. Conservar un solo render y borrar el anterior.

Guardar junto al archivo la tabla de segmentos (baile, inicio, fin, descanso). La interfaz deriva el baile actual de `audio.currentTime`, nunca de temporizadores. Si se quiere cambiar la velocidad, `playbackRate` sobre el archivo final también cambia la duración de bailes y descansos: aplicarla en el render o no ofrecerla.

## C. Detección de BPM

| Biblioteca | Versión y fecha | Licencia | Tamaño gzip | Observaciones |
|---|---|---|---|---|
| essentia.js | 0.1.3, 24/06/2021 | AGPL-3.0 | ~590 kB (WASM + núcleo) | Licencia y peso la descartan |
| web-audio-beat-detector | 8.2.39, 26/08/2026 | MIT | no medido | 90-180 por defecto, configurable. Basado en picos: débil sin percusión marcada [I] |
| **realtime-bpm-analyzer** | **6.3.1, 27/11/2026** | **Apache-2.0** | **12 kB sin conexión, 35 kB en navegador** | Tempograma multibanda, candidatos mitad/doble, rango configurable, AudioWorklet para micrófono |
| music-tempo | 1.0.3, 17/06/2017 | MIT | 4 kB | Abandonada. 60-200 por defecto |
| aubiojs | 0.2.1, 08/11/2022 | Envoltorio MIT, aubio es GPL-3.0 | 70 kB | Licencia la descarta |
| Propia | - | - | ~3-5 kB | Implica escribir y calibrar lo que la anterior ya hace |

**Recomendación: realtime-bpm-analyzer 6.x**, detrás de una interfaz propia para poder reemplazarla.

- [V] El punto de entrada `realtime-bpm-analyzer/node` exporta `analyzeChannelData(Float32Array, sampleRate, { tempoRange })`, sin Web Audio. No importa módulos de Node, así que debería servir dentro de un Web Worker [I, falta probarlo en navegador].
- [V] El rango debe abarcar al menos una octava (`max >= 2 * min`) o lanza error.
- [V] La confianza solo está calibrada en 90-180; con rango propio devuelve `null`.
- [V] El worklet se carga desde `blob:` por defecto. Con una CSP estricta, servir `realtime-bpm-analyzer/processor` y pasar `processorUrl`.

### Prueba local (percusión sintética limpia, 40 s, 22,05 kHz)

| Baile | BPM real | Rango por defecto | Rango 80-210 | Octava centrada en el baile |
|---|---|---|---|---|
| Vals inglés | 87 | **174** | 87 | 87 |
| Tango | 128 | 128 | 128 | 128 |
| Vals vienés | 177 | 177 | **88** | 177 |
| Slow foxtrot | 116 | 116 | 116 | 116 |
| Quickstep | 204 | **102** | **102** | 204 |
| Samba | 102 | 102 | 102 | 102 |
| Cha-cha-cha | 124 | 124 | 124 | 124 |
| Rumba | 104 | 104 | 104 | 104 |
| Paso doble | 122 | 122 | 122 | 122 |
| Jive | 172 | 172 | **86** | 172 |

Unos 150 ms por análisis en PC. Es audio ideal: no predice el acierto con orquestas, rubato o foxtrots sin batería. Hace falta validar con temas reales.

**Consecuencia de diseño:** ningún rango único sirve para los diez bailes. Si el baile se conoce, analizar con `min = centro / 1,42` y `max = centro * 1,42`. Si no se conoce, mostrar el valor con sus alternativas mitad/doble y dejar que la persona elija. Sumar corrección manual y "tap tempo".

Tempos en compases por minuto (reglamento WDSF PD histórico, estado 2010; confirmar con el vigente): vals 28-30, tango 31-33, vienés 58-60, foxtrot 28-30, quickstep 50-52, samba 50-52, cha-cha-cha 30-32, rumba 25-27, paso doble 60-62, jive 42-44. Fuente: [WDSF](https://cdnb.worlddancesport.org/legacy-docs/wdsf/PD/WDSF%20Professional%20Division%20Competition%20Rules%20%202012.pdf), leída a través de un buscador. Mostrar también compases por minuto: es la unidad que usan los bailarines.

## D. Versiones para Node 20.20.0

Consultado en npm el 23/12/2026. El conjunto resolvió completo con `npm install --package-lock-only --engine-strict` (580 paquetes, ninguno incompatible con Node 20.20.0). **No** se instaló ni se compiló.

| Paquete | Usar | Última | Motivo si difiere |
|---|---|---|---|
| vite | 8.4.5 | 8.4.5 | |
| @vitejs/plugin-react | 6.4.0 | 6.4.0 | requiere vite 8 |
| vite-plugin-pwa | 2.0.0 | 2.0.0 | acepta vite 3-8 |
| workbox-build / workbox-window | 7.4.1 | 7.4.1 | |
| react / react-dom | 19.3.1 | 19.3.1 | |
| react-router | **7.18.8** | 8.5.5 | v8 pide Node >=22.22 |
| dexie | 4.4.7 | 4.4.7 | |
| dexie-react-hooks | 4.4.0 | 4.4.0 | |
| zustand | 5.1.1 | 5.1.1 | |
| i18next | **26.7.2** | 27.2.16 | v27 pide Node >=22 |
| react-i18next | **17.1.13** | 18.0.4 | v18 pide Node >=22 |
| tailwindcss / @tailwindcss/vite | 4.3.5 | 4.3.5 | |
| typescript | 7.1.2 | 7.1.2 | ver nota |
| vitest | **4.1.12** | 5.1.2 | v5 pide Node >=22.12 |
| jsdom | **29.1.1** | 31.3.0 | v31 pide Node >=22.22 |
| @testing-library/jest-dom | **6.9.1** | 8.0.0 | última compatible con Node 20 |
| @testing-library/react / dom / user-event | 16.3.3 / 10.4.2 / 14.6.15 | iguales | |
| fake-indexeddb | 6.2.9 | 6.2.9 | |
| @playwright/test | 1.66.1 | 1.66.1 | |
| @dnd-kit/core / sortable | 6.3.1 / 10.0.0 | iguales | sin versiones desde 12/2024; `@dnd-kit/react` sigue en 0.5.4 |
| music-metadata | 13.6.5 | 13.6.5 | MIT, activo; cargar con `import()` |
| oxlint | 1.99.0 | 1.99.0 | |

```bash
npm i react@19.3.1 react-dom@19.3.1 react-router@7.18.8 dexie@4.4.7 dexie-react-hooks@4.4.0 zustand@5.1.1 i18next@26.7.2 react-i18next@17.1.13 @dnd-kit/core@6.3.1 @dnd-kit/sortable@10.0.0 @dnd-kit/utilities@3.2.2 music-metadata@13.6.5 realtime-bpm-analyzer@6.3.1
npm i -D vite@8.4.5 @vitejs/plugin-react@6.4.0 vite-plugin-pwa@2.0.0 workbox-build@7.4.1 workbox-window@7.4.1 tailwindcss@4.3.5 @tailwindcss/vite@4.3.5 typescript@7.1.2 vitest@4.1.12 jsdom@29.1.1 fake-indexeddb@6.2.9 @testing-library/react@16.3.3 @testing-library/dom@10.4.2 @testing-library/user-event@14.6.15 @testing-library/jest-dom@6.9.1 @playwright/test@1.66.1 oxlint@1.99.0 @types/node@20 @types/react@19.3.4 @types/react-dom@19.3.0
```

Notas:

- **Node 20 está fuera de soporte** ([nodejs.org](https://nodejs.org/en/about/previous-releases)). Pasar a Node 24 LTS elimina todas las versiones retenidas de la tabla.
- typescript-eslint 8.77.0 exige `typescript <6.1.0`. Con TypeScript 7 usar oxlint; si se quiere typescript-eslint, fijar TypeScript 6.0.3.
- `npm audit` informa 4 vulnerabilidades moderadas en `glob`/`minimatch`, vía workbox-build. Son de compilación, no llegan al navegador [I]. No aplicar `audit fix --force`: baja workbox a 7.3.0, fuera del rango de vite-plugin-pwa.

## E. Cambio de velocidad sin cortes

La referencia es Audipo: arrastrar la velocidad con la música sonando, sin cortes y con el mismo tono. No encontramos una fuente pública que explique cómo está hecha por dentro. Lo que sigue es la técnica habitual para ese resultado [I], no una descripción de esa aplicación: decodificar el tema y estirarlo en el hilo de audio, donde la velocidad es un parámetro.

### Algoritmos comparados

Medido en Node 20 en una PC con Windows, con audio sintético estéreo a 44,1 kHz [V]. Son rangos entre 0,7x y 1,2x.

- **CPU:** ms de proceso por segundo de audio.
- **Peor ciclo:** percentil 99,9 de un bloque de 128 muestras. El plazo es de 2,9 ms.
- **Pureza:** energía de un acorde sostenido respecto de lo que se agregó. Más es mejor.
- **Pulso:** desvío estándar del momento de cada golpe. Menos es mejor.

| Opción | Licencia | CPU | Peor ciclo | Pureza | Pulso |
|---|---|---|---|---|---|
| **signalsmith-stretch 1.3.2, bloque 120/30 ms, cálculo repartido** | MIT | 20-21 | 0,2 ms | 22-43 dB | **0,7-0,8 ms** |
| La misma, sin repartir | MIT | 19-20 | 0,7 ms | 22-39 dB | 0,7-0,8 ms |
| La misma, ajuste económico | MIT | 15-16 | 0,4 ms | 30-44 dB | 0,8-1,1 ms |
| WSOLA propio (70 ms) | - | 3-4 | 0,3 ms | 28-29 dB | 2,2-5,0 ms |
| @soundtouchjs/core 2.1.1 | MPL-2.0 | 14-21 | 2,3 ms | 13-24 dB | 4,5-10,8 ms |
| rubberband | GPL | no medida | | | Descartada por la licencia |

El rango de WSOLA y SoundTouch no incluye 1x, donde copian el audio sin tocarlo.

**Elegida: signalsmith-stretch con el cálculo repartido.** Para bailar importa que el pulso no se mueva, y es la más estable. Gasta unas cinco veces más que WSOLA, pero sigue siendo poco. No se hizo una prueba de escucha.

- [V] SoundTouch 2.x ya no ofrece cambiar el tempo en su interfaz, solo el tono. Se midió su módulo interno.
- [V] En `signalsmith-stretch` 1.3.2, los límites entre varios `addBuffers` se leen mal (`inputSamples` no avanza). La app manda un solo bloque por canal.
- [V] No es indiferente a la escala. Con muestras de 16 bits sin convertir, el nivel temblaba: bajaba hasta un tercio al barrer la velocidad. A ±1 no baja de 0,92. El worklet convierte al leer.
- [V] Con `numberOfInputs: 0` el procesador falla y queda mudo. Se crea con una entrada sin conectar.
- [V] El paquete no trae el texto de su licencia. Está copiado de su repositorio en `scripts/licenses`.

### Medido en Chrome de escritorio, sobre el build

| Qué | Resultado |
|---|---|
| Un MP3 de 3:30: decodificar | 0,67 s, sin trabar la pantalla |
| Pasarlo a 16 bits | 0,37 s, en partes |
| CPU del worklet | 25 ms por segundo de audio (2,5 % de un núcleo) |
| Desde el primer toque hasta sonar en vivo | Unos 0,45 s. Mientras tanto sigue el elemento, sin corte |
| Unos 430 cambios en 8 s, entre 0,5x y 1,5x | Ningún hueco: el nivel nunca bajó del 91 %. El tono no se movió de 440 Hz |
| Posición contra la integral de la velocidad | Hasta 20 ms de diferencia durante el arrastre y 10 al final |
| Salto al entrar | Hasta 20 ms |
| Salto al volver al elemento | Entre 3 y 23 ms |

`e2e/speed.spec.ts` repite las cuatro últimas, y graba lo que sale del worklet para medirlo.

### iOS

- [V] Web Audio en segundo plano no es confiable: [261554](https://bugs.webkit.org/show_bug.cgi?id=261554), [276016](https://bugs.webkit.org/show_bug.cgi?id=276016), [283419](https://bugs.webkit.org/show_bug.cgi?id=283419), [291892](https://bugs.webkit.org/show_bug.cgi?id=291892). Por eso el elemento sigue siendo la base.
- [R] Al volver del segundo plano, el contexto puede estar en `running` y no oírse, o no avanzar. Varios reportes lo resuelven creando otro. La app cierra el suyo al ocultarse.
- [V] 283419 (NEW): si otra app empieza a sonar, el contexto puede seguir en `running` sin oírse. Si además su reloj avanza, la app no puede notarlo: pausar y seguir lo resuelve, porque vuelve al elemento.
- [I] Una vez que un toque habilitó el contexto, se puede reanudar sin otro. Si no, la app vuelve al camino del elemento.
- [I] Quitar `muted` no debería exigir un toque, porque el elemento ya se habilitó con uno.
- Sin probar: si un elemento mudo pierde los controles de la pantalla bloqueada, si iOS lo pausa al bloquear, cuánto tarda una búsqueda y si arrancar Web Audio produce un chasquido.

## F. Highlights del Paso Doble

- [R] El fraseo de competencia es el de «España Cañí», con tres Highlights: [delta.dance](https://delta.dance), leído solo en el extracto del buscador. De ahí salen 87 pulsos hasta el primero y unos 70 y 86 entre los siguientes.
- [V] En la grabación real de prueba, a 120,3 pulsos por minuto, entre golpe y golpe hay 70,2 y 87,1 pulsos.
- La WDSF los llama «clash»: [The Third Clash](https://worlddancesport.org/News/The-Third-Clash-1737).
- El reglamento pide tocar el Paso Doble al menos hasta el segundo y como máximo hasta el tercero ([reglamentos](reglamentos.md)). Por eso el 2.º es el valor por defecto.

## Lo que no se pudo verificar

- El hilo de Apple sobre controles en pantalla bloqueada (762582) y el artículo de dbushell.com no se pudieron leer (errores 429 y 403).
- Comportamiento real en dispositivo: cola con pantalla bloqueada en standalone, botones visibles, volumen con micrófono, memoria al renderizar.
- Límite de memoria por pestaña en iOS: no hay cifra oficial.
