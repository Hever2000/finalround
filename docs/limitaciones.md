# Limitaciones de FinalRound como PWA

Estado de cada afirmación:

- **Probado:** automatizado en Chrome de escritorio (Windows, 23/12/2026), con las cabeceras de producción.
- **Investigado:** surge de documentación o reportes públicos. Las fuentes están en [investigacion-audio.md](investigacion-audio.md).
- **Sin probar:** nadie lo comprobó todavía en un teléfono.

**Ninguna función se probó en un iPhone ni en un Android real.** Los pasos para hacerlo están en [pruebas-dispositivos.md](pruebas-dispositivos.md).

## Qué funciona, según las pruebas en Chrome de escritorio

- Importar audio (MP3, M4A, AAC, WAV, FLAC, OGG, Opus y WebM), organizar, buscar, editar y reproducir con cola.
- Preparar y reproducir una final completa de Latin y de Standard, con fades y descansos.
- Medir el tempo de un archivo, por micrófono (con audio simulado) y a mano.
- Todo lo anterior, salvo el micrófono, también se probó sin conexión después de la primera carga. El tempo a mano no se probó aparte.

## iPhone y iPad

| Límite | Estado | Mejor alternativa |
|---|---|---|
| Encadenar canciones con la pantalla bloqueada falló en varias versiones. Safari lo corrigió en iOS 17.5; para la app instalada no hay confirmación oficial | Investigado, sin probar | Usar iOS actualizado. Para una serie sin cortes, el simulador arma un solo audio y no depende de ese cambio |
| Una rutina encadena canciones, así que tiene el mismo riesgo: con la pantalla bloqueada, la música podría quedar detenida al terminar una canción. Cada final, por dentro, no lo tiene | Sin probar | Dejar la app a la vista: la pantalla queda encendida durante los ritmos, también en pausa |
| En una rutina, si el tiempo se cumple en pausa con la pantalla bloqueada, lo que sigue puede no empezar hasta volver a la app. Ese ritmo arranca entonces, con su tiempo completo | Sin probar | Dejar la app a la vista durante la pausa |
| Después de una pausa o de cambiar la velocidad en una rutina, puede notarse un corte mínimo unos segundos antes de que termine el ritmo: ahí se pasa al audio que tiene el fade | Sin probar en iPhone | Ninguna por ahora |
| El tiempo con la pantalla bloqueada se comprueba con los avisos del audio o al volver a la app. Si el sistema la cierra mientras está congelada, se pierde lo que sonó desde el último guardado: no se estima | Sin probar | Abrir la app al terminar de entrenar, antes de cerrarla |
| Safari y la app instalada no comparten la biblioteca | Investigado, sin probar | Instalar **antes** de importar |
| La velocidad se cambia sin cortes, pero solo con la app a la vista. En el primer segundo o dos de cada tema, y en temas de más de 12 minutos, puede oírse un corte breve por cambio | Probado en Chrome de escritorio, sin probar en iPhone | Esperar un momento antes de mover el control. Con temas largos, elegir la velocidad antes de empezar |
| Si otra app suena mientras se cambia la velocidad, la música podría quedar muda | Investigado, por un reporte de WebKit | Pausar y volver a reproducir |
| Con auriculares Bluetooth, al empezar a mover la velocidad o al bloquear la pantalla podría notarse un salto chico | Sin probar | Ninguna por ahora |
| La tapa o el logo podrían no verse en la pantalla bloqueada | Sin probar | Ninguna: el título y los botones no dependen de la imagen |
| Una app ya agregada al inicio puede conservar el icono viejo | Sin probar | Dejarlo así. **No borrar la app para renovarlo:** se puede perder la música guardada |
| La página no puede cambiar el volumen del iPhone | Investigado | Botones del teléfono. El fade-out queda grabado en el audio de la final |
| El permiso del micrófono puede pedirse otra vez en cada sesión de la app instalada | Investigado, por reportes de usuarios | Aceptarlo de nuevo, o marcar el tempo a mano |
| Abrir el micrófono puede bajar el volumen o mandar el sonido al auricular | Investigado, por reportes de usuarios | La app pausa la música antes de escuchar y cierra el micrófono al terminar. Medir música que suene en **otro** equipo |
| Si el sistema suspende la app, el título en la pantalla bloqueada puede atrasarse y los botones de baile pueden no responder | Sin probar | El audio de la final sigue. Se corrige al volver a la app |
| La pantalla encendida en la app instalada necesita iOS 18.4 o posterior | Investigado | Ajustar el bloqueo automático del teléfono |
| Una final larga podría agotar la memoria al prepararse. No hay una cifra oficial del límite | Sin probar | Bailes más cortos o menos descanso |
| Safari borra los datos de un sitio tras 7 días sin uso. La app instalada está exenta | Investigado | Instalar la app |

## Android con Chrome

| Límite | Estado | Mejor alternativa |
|---|---|---|
| El ahorro de batería del fabricante podría cortar el audio en segundo plano | Sin probar | Quitar a Chrome o a la app de la optimización de batería |
| Chrome puede negar el almacenamiento persistente | Sin probar en teléfono | Instalar la app y volver a pedirlo en Ajustes, desde el perfil |
| Los botones de la pantalla bloqueada cambian según la versión y la marca | Sin probar | Controlar desde la app |

## En todas las plataformas

- **La música existe solo en el dispositivo.** Borrar los datos del navegador o desinstalar la app puede eliminarla. La copia de seguridad se hace a mano, desde Ajustes, y no hay sincronización.
- **En iPhone la copia va en partes de unos 100 MB**, y hay que guardarlas de a una: WebKit carga entero en memoria lo que se comparte. En los demás, solo se divide al pasar los 4 GB de un ZIP. No incluye la cola ni los borradores sin guardar.
- **Las partes todavía no se probaron en un iPhone real.** Una sola copia de 600 MB (versión 0.5.0) no llegaba a abrir el panel de compartir.
- **Safari en Mac puede descomprimir el ZIP al descargarlo.** Hay que desactivar «Abrir archivos seguros al descargarlos»: solo se restaura el ZIP original.
- **Sin conexión:** hace falta abrir la app una vez con Internet y esperar a que termine de guardarse.
- **Formatos:** MP3, M4A, MP4 sin video, AAC, WAV, FLAC, OGG, Opus y WebM, sin protección. MP3 y WAV andan en todos lados; el resto depende de cada navegador, y la app avisa al importar si no puede abrir uno. En un M4A también depende de lo que lleve adentro: Chrome no abre los que usan ALAC.
- **Una copia restaurada en otro teléfono** puede traer canciones que ese navegador no abre. Entran igual, y al reproducirlas se saltean con un aviso.
- **Un video se rechaza,** aunque solo interese el sonido. También una grabación WebM que no dice cuánto dura.
- **Un AAC suelto (`.aac`) no lleva título ni duración exacta:** el título es el nombre del archivo, y el navegador calcula la duración. En una prueba de 3 minutos en Chrome le faltaban 0,7 s.
- **Otras fuentes:** no se puede usar música de Spotify, Apple Music ni otros servicios.
- **Recargar durante una final la cancela.** La configuración sin guardar sí se conserva.
- **Recargar o cerrar la app durante una rutina la corta** y no se puede retomar. Lo entrenado hasta ese momento queda en las estadísticas; si el cierre fue forzado, se pueden perder los últimos 15 segundos.
- **Las estadísticas empiezan con la versión 0.4.0.** De antes solo están los entrenamientos completos, sin canciones, y su tiempo incluye los descansos de las finales.
- **El tiempo por carpeta empieza con la versión 0.7.0.** Lo practicado antes sigue en el total y en cada baile, pero no se puede asignar a una carpeta: ese dato no se guardaba.
- **El conteo de uso cuenta dispositivos, no personas.** Borrar los datos del navegador crea un número nuevo, y quien use la app siempre sin conexión no aparece. Las entradas, la música y las funciones se cuentan desde la versión 0.9.0. Si iOS cierra la app en segundo plano, volver a abrirla cuenta como otra entrada, y lo último que sonó puede llegar recién la próxima vez que se abra. Las que ya existían figuran como nuevas desde la versión 0.8.0. La dirección es pública: alguien podría inflar los números.
- **El micrófono se detiene al salir de la app o apagar la pantalla.** Es una decisión: nunca escucha en segundo plano.
- **El micrófono necesita HTTPS** y un permiso del navegador. Si se bloqueó, la app no puede volver a pedirlo: hay que cambiarlo en los ajustes del sitio.

## Highlights del Paso Doble

- **Solo reconoce la estructura de «España Cañí»,** con sus tres Highlights. Otro Paso Doble, o una versión recortada a dos, queda sin reconocer: la app lo avisa y termina a los 1:30.
- **Se probó con una sola grabación real,** además de canciones sintéticas. No sabemos el acierto con otras orquestas.
- **Muy comprimida o con mucho eco,** puede quedar sin reconocer.
- **Todavía no se pueden corregir a mano.**
- **El fade suena sobre lo que sigue al Highlight:** son 5 s, y ahí la música suele volver.
- **Sin probar en teléfonos:** cuánto tarda el análisis y cuánta memoria usa.

## Analizador de tempo

El resultado es una **estimación**. No reconoce el baile ni reemplaza a un cronometrador.

- **El baile decide cómo se cuenta.** Si se elige otro, el BPM sale mal. Por eso la app lo pide antes de medir.
- **Lejos del tempo del baile:** una rumba a 18 BPM se lee como 35, el doble, porque está más cerca de lo habitual.
- **Redondeo:** el BPM es siempre entero. Cerca de una mitad exacta, dos mediciones pueden dar números vecinos.
- **Cuerdas lentas sin percusión:** puede no dar resultado. En las pruebas falló la samba.
- **Sonidos que vibran con regularidad, sin ritmo:** pueden dar un tempo falso, incluso con confianza alta.
- **Solo se midió con audio sintético.** No sabemos el acierto con grabaciones reales ni con el micrófono de un teléfono en un salón con eco.
- **Cerca de un límite del reglamento,** el resultado compara el número redondeado. La medición es aproximada: no alcanza para certificar una pista.
- **WDSF:** se compara con la edición 2026, aunque desde el 1 de enero de 2027 rija otra. Difieren en Rumba y Paso Doble.
- **WDC:** los valores salen de extractos de la edición de junio de 2025, no del documento.
- **Largo del archivo:** entre 6 segundos y 15 minutos.

La mejor alternativa en todos esos casos es marcar el tempo a mano o corregir el valor.
