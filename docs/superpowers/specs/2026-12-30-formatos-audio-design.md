# Más formatos de audio

Aprobado el 2026-12-30.

## Para qué

Que cada uno importe la música que ya tiene, sin convertirla antes. Hasta la 0.9.0 la app solo aceptaba MP3 y WAV.

## Objetivos

- Aceptar `.mp3`, `.m4a`, `.mp4` sin video, `.aac`, `.wav`, `.flac`, `.ogg`, `.oga`, `.opus` y `.webm`.
- No rechazar un archivo porque llegó sin tipo (`file.type` vacío) o con la extensión equivocada.
- Decir qué pasó cuando un archivo no entra, y que uno que no se puede abrir nunca trabe la cola.

## Fuera de alcance

- Arrastrar y soltar, y la File System Access API: la app no los tiene, y serían funciones nuevas.
- Convertir archivos, o extraer el sonido de un video.
- Matroska (`.mka`), AIFF, WMA y archivos con protección.

## Decidido por el dueño

1. **Un `.mp4` o `.webm` con video se rechaza, con un aviso propio.** Importarlo igual guardaría el video entero para oír solo el sonido.

## Enfoques

| Opción | Por qué no, o por qué sí |
|---|---|
| **Reconocer el formato por contenido (elegida)** | Es lo que ya se hacía. No depende del nombre ni del tipo, que en los teléfonos faltan o mienten |
| Extensión como respaldo del tipo | Más corto, pero deja pasar un texto llamado `.mp3` y rechaza un audio mal nombrado |
| Probar todo con `<audio>` | No distingue «formato desconocido» de «dañado» o «es un video» |

## Comportamiento

1. **Selector.** Una sola lista de extensiones y tipos (`AUDIO_ACCEPT`), para importar y para el analizador de tempo. Solo decide qué se ofrece. Incluye `video/mp4` y `video/webm`, porque muchos sistemas llaman así a un archivo que solo tiene sonido.
2. **Formato.** Por los primeros bytes. Un AAC suelto necesita varios bloques seguidos que coincidan: su marca es demasiado corta. FLAC y AAC se buscan también detrás de una etiqueta ID3, antes que MP3.
3. **Tipo guardado.** Siempre `audio/…`, que es lo que acepta la copia de seguridad. Opus se guarda como `audio/ogg`: Chrome no reconoce `audio/opus`.
4. **Video.** Se miran las pistas. Una tapa no cuenta, y tampoco las imágenes de capítulos de un M4A, que el archivo declara como video.
5. **Avisos.** Formato desconocido; es un video; este navegador no abre ese formato; está dañado o es una variante que no abre; está dañado; no dice cuánto dura. Se afirma que el navegador no admite el formato solo si él mismo lo dice (`canPlayType` vacío). MP3 y WAV los abren todos: si uno falla, está dañado.
6. **Sin duración.** Algunas grabaciones WebM no la llevan. Se rechazan: sin ese dato no andan la barra de avance ni el armado de finales y rutinas.
7. **Etiquetas.** Si no se pueden leer, el título es el nombre del archivo.
8. **Al reproducir.** Un archivo que no abre se saltea con aviso, como antes; el aviso ahora nombra el formato. El caso típico es una copia restaurada en un teléfono distinto: restaurar no prueba si el audio se puede abrir.
9. **Copia.** Cada canción sale con su extensión.

## Verificación

- Un archivo sintético real por formato en `tests/fixtures` (`npm run fixtures`), con pruebas unitarias.
- `e2e/formats.spec.ts`: en Chrome, cada uno se importa sin tipo, suena y se decodifica con Web Audio, que es lo que usan las finales y el tempo.
- **Falta** en un iPhone y un Android reales: `docs/pruebas-dispositivos.md`, sección 2.
