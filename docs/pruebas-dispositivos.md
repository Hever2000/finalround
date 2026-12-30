# Pruebas en teléfonos reales

Lista para completar a mano. Las pruebas automáticas no cubren nada de esto en un teléfono.

**Antes de empezar:** la app publicada en HTTPS, tres MP3 y un WAV en el teléfono, un archivo de cada uno de los otros formatos (M4A, AAC, FLAC, OGG, Opus y WebM), un video MP4, al menos una canción para cada uno de los cinco bailes de Latin, y otro equipo que reproduzca música.

En **Resultado** anotá «bien» o qué pasó. Repetí la lista en cada entorno:

| Entorno | Modelo | Sistema y versión | Navegador y versión | Fecha |
|---|---|---|---|---|
| A. iPhone, Safari | | | | |
| B. iPhone, app instalada | | | | |
| C. Android, Chrome | | | | |
| D. Android, app instalada | | | | |

## 1. Instalación

| # | Pasos | Esperado | A | B | C | D |
|---|---|---|---|---|---|---|
| 1.1 | iPhone: en Safari, Compartir → «Agregar a inicio» | Icono y nombre correctos | — | | — | — |
| 1.2 | Android: perfil → Ajustes → «Instalar FinalRound», o el menú de Chrome | Icono y nombre correctos | — | — | — | |
| 1.3 | Abrir desde el icono | Pantalla completa, sin barra del navegador ni contenido bajo el notch | — | | — | |
| 1.4 | iPhone: importar en Safari y mirar la app instalada | Anotar si la biblioteca aparece. No se espera que aparezca | | | — | — |

## 2. Importación

| # | Pasos | Esperado | A | B | C | D |
|---|---|---|---|---|---|---|
| 2.1 | Importar tres MP3 juntos en Tango | Aparecen con título y duración | | | | |
| 2.2 | Importar un WAV | Aparece y suena | | | | |
| 2.3 | Importar un archivo guardado en la nube (iCloud Drive o Google Drive) | Se importa, o se explica el error | | | | |
| 2.4 | Importar otra vez el mismo archivo | Avisa que ya estaba | | | | |
| 2.5 | Abrir el selector y mirar los archivos M4A, AAC, FLAC, OGG, OGA, Opus y WebM | Todos se pueden elegir, ninguno en gris. Anotar si en iPhone el selector ofrece además la fototeca o la cámara | | | | |
| 2.6 | Importar uno de cada formato | Entra con título y duración, o avisa que este navegador no lo abre. Anotar cuáles entran | | | | |
| 2.7 | Reproducir los que entraron, hasta el final | Suenan, la barra avanza y sigue el próximo | | | | |
| 2.8 | Preparar una final con los que entraron, y medir el BPM de uno | Funciona. Anotar si alguno suena en la biblioteca pero falla acá | | | | |
| 2.9 | Importar un video MP4 y una nota de voz | El video se rechaza con su aviso. Anotar qué pasa con la nota | | | | |
| 2.10 | Restaurar en el iPhone una copia hecha en Android con canciones OGG, Opus y WebM, y reproducirlas seguidas con un MP3 al final | Las que no abre se saltean con un aviso que nombra el formato, y el MP3 suena | | | | |

## 3. Reproducción con la pantalla bloqueada

| # | Pasos | Esperado | A | B | C | D |
|---|---|---|---|---|---|---|
| 3.1 | Reproducir y bloquear la pantalla 1 minuto | Sigue sonando | | | | |
| 3.2 | Adelantar casi hasta el final y bloquear | Empieza la siguiente sola | | | | |
| 3.3 | Dejar sonar tres canciones seguidas, bloqueado | No se corta la cola | | | | |
| 3.4 | Pausar y reproducir desde la pantalla bloqueada | Responde | | | | |
| 3.5 | Siguiente y anterior desde la pantalla bloqueada | Cambia la canción y el título | | | | |
| 3.6 | Mover la barra de progreso en la pantalla bloqueada | El audio salta a ese punto | | | | |
| 3.7 | Velocidad al 90 % | Más lento, sin cambiar el tono | | | | |
| 3.7b | Abrir el reproductor con música sonando, esperar 5 segundos y arrastrar la velocidad de un lado a otro durante 30 segundos, sin soltar | La música no se corta nunca y el tono no cambia. Anotar si hay un salto o un chasquido al empezar | | | | |
| 3.7c | Tocar «Más lento» cinco veces seguidas | Sin cortes | | | | |
| 3.7e | Después de mover la velocidad, bloquear la pantalla 1 minuto | Sigue sonando a la velocidad elegida. Anotar si hay un silencio o un salto al bloquear | | | | |
| 3.7f | Bloquear la pantalla **mientras** se arrastra la velocidad | Igual que 3.7e | | | | |
| 3.7g | Después de mover la velocidad, mirar los controles de la pantalla bloqueada y del Centro de control | Siguen el título, la posición y los botones | | | | |
| 3.7h | Mover la velocidad y desconectar los auriculares | Se pausa. No sigue sonando por el parlante | | | | |
| 3.7i | Mover la velocidad y recibir una llamada. Cortar y tocar reproducir | Se pausa, y después sigue en el mismo punto. La velocidad se puede volver a mover | | | | |
| 3.7j | Repetir 3.7b y 3.7e con auriculares o parlante Bluetooth | Sin cortes. Anotar si el salto es más grande | | | | |
| 3.7k | Mover la velocidad cerca del final y dejar que pase al tema siguiente | El siguiente suena, a la misma velocidad | | | | |
| 3.7l | Mover la velocidad en diez temas seguidos | La app no se cierra ni se recarga | | | | |
| 3.7m | Dejar un tema a 90 % por 5 minutos con la pantalla encendida | Sin chasquidos. Anotar si el teléfono se calienta | | | | |
| 3.7n | Mover la velocidad, ir a otra app 1 minuto, volver, tocar la pantalla y mover la velocidad otra vez | Se oye siempre, sin cortes. Anotar si queda muda | | | | |
| 3.7o | Mover la velocidad y dejar que suene un temporizador del reloj | Anotar si la música sigue, se pausa o queda muda | | | | |
| 3.7d | Mirar la pantalla bloqueada con un tema con tapa y otro sin tapa | La tapa, o el logo del baile | | | | |
| 3.8 | Recibir una llamada, cortar y volver | Se pausa y se puede seguir | | | | |
| 3.9 | Desconectar los auriculares | Se pausa | | | | |
| 3.10 | Pausar, cerrar la app, esperar 10 minutos, abrirla y reproducir | Conserva la canción y la posición, y suena | | | | |

## 4. Final con la pantalla bloqueada

Latin, bailes de 1:30, descanso de 0:30 y sonido del descanso en Silencio.

| # | Pasos | Esperado | A | B | C | D |
|---|---|---|---|---|---|---|
| 4.1 | Iniciar. Anotar cuánto tarda | Empieza sola, o muestra un botón para empezar | | | | |
| 4.2 | Bloquear durante el primer baile y no tocar nada hasta el final | Suenan los cinco bailes completos | | | | |
| 4.3 | Escuchar los finales de cada baile | Baja de a poco hasta el silencio, sin clic | | | | |
| 4.4 | Cronometrar un descanso | 30 segundos de silencio, y sigue solo | | | | |
| 4.5 | Mirar la pantalla bloqueada en cada baile | Anotar si el título se actualiza o queda atrasado | | | | |
| 4.6 | Siguiente y anterior desde la pantalla bloqueada | Cambia de baile. Anotar si no responde | | | | |
| 4.7 | Pausar 2 minutos durante un descanso y seguir | Retoma en el mismo punto | | | | |
| 4.8 | Desbloquear a mitad de la final | Baile y tiempo correctos | | | | |
| 4.9 | Repetir con bailes de 2:00 y descansos de 1:00 | No se cierra ni se recarga | | | | |
| 4.10 | Repetir con descanso de 0:10 y Aplausos, bloqueado | Se oyen en cada descanso, bajan y terminan justo antes del baile. Anotar si suenan más fuerte que la música | | | | |
| 4.11 | Igual, con una canción tuya de espera | Suena desde el principio en cada descanso | | | | |

## 4 bis. Highlights del Paso Doble

Con dos o tres versiones distintas de «España Cañí» y un Paso Doble que no lo sea.

| # | Pasos | Esperado | A | B | C | D |
|---|---|---|---|---|---|---|
| 4 bis.1 | Importar las canciones y abrir Finales. Anotar cuánto tarda en dejar de decir «Buscando» | La app no se traba ni se cierra | | | | |
| 4 bis.2 | Hacer una final con cada Highlight (1.º, 2.º y 3.º) | Suena entero y recién después baja. Anotar canción y Highlight si no coincide | | | | |
| 4 bis.3 | Repetir con la pantalla bloqueada desde el comienzo | Igual, y sigue solo con el próximo baile | | | | |
| 4 bis.4 | Elegir el que no es «España Cañí» | Avisa que no se reconocen y termina a los 1:30 | | | | |
| 4 bis.5 | Actualizar la app con Paso Dobles ya importados | Se analizan solos al abrir | | | | |
| 4 bis.6 | Importar un Paso Doble e iniciar una final enseguida | Prepara la final y termina con el Highlight elegido | | | | |

## 4a. Rutina con la pantalla bloqueada

App instalada. Rutina de 30 minutos: calentamiento de 5, dos ritmos con varias canciones cada uno y una final en el medio.

| # | Pasos | Esperado | A | B | C | D |
|---|---|---|---|---|---|---|
| 4a.1 | Tocar Comenzar. Anotar cuánto tarda | Empieza sola, o muestra un botón para empezar | | | | |
| 4a.2 | Bloquear en el calentamiento y no tocar nada durante cinco canciones | La música pasa sola de una a otra. **Es la prueba más importante** | | | | |
| 4a.3 | Seguir bloqueado hasta que empiece y termine la final | Suenan los cinco bailes, y sigue sola con el ritmo siguiente | | | | |
| 4a.4 | Escuchar el final de cada actividad | La última canción baja de a poco, sin corte seco | | | | |
| 4a.5 | Pausar 2 minutos bloqueado y seguir | Retoma en el mismo punto | | | | |
| 4a.6 | Siguiente desde la pantalla bloqueada | Pasa a la próxima actividad. Anotar si no responde | | | | |
| 4a.7 | Desbloquear a mitad de un ritmo | Actividad, canción y tiempo restante correctos | | | | |
| 4a.8 | Dejarla terminar bloqueada | Al abrir: Rutina completa. Las estadísticas tienen los tiempos reales | | | | |
| 4a.9 | Cerrar la app a los 5 minutos de una rutina y abrirla | No retoma, pero las estadísticas tienen lo entrenado | | | | |
| 4a.10 | Rutina de 60 minutos con tres finales | No se cierra ni se recarga al preparar. Anotar cuánto tarda | | | | |
| 4a.11 | Con la app a la vista, pausar un ritmo hasta que se cumpla su tiempo | El próximo empieza solo, con música | | | | |
| 4a.12 | Igual que 4a.11, con la pantalla bloqueada | Anotar si empieza solo o recién al volver a la app | | | | |
| 4a.13 | Pausar un minuto, reanudar y escuchar el final del ritmo | Termina con fade, a tiempo. Anotar si se nota un corte unos segundos antes | | | | |
| 4a.14 | Cambiar la velocidad de un ritmo y dejarlo terminar | Dura lo mismo que antes. El siguiente va a velocidad normal | | | | |
| 4a.15 | Saltar un ritmo desde la pantalla bloqueada | El próximo suena en el acto y recibe el tiempo que faltaba | | | | |
| 4a.16 | Rutina con un ritmo y una playlist propia, bloqueada de punta a punta | La música pasa sola de uno a la otra. En las estadísticas, cada uno tiene su tiempo | | | | |

## 4a bis. Tiempo de práctica

App instalada. Anotar el tiempo de **Estadísticas** antes y después, y comparar con un cronómetro.

| # | Pasos | Esperado | A | B | C | D |
|---|---|---|---|---|---|---|
| 4a.11 | En Música, reproducir 10 minutos bloqueado, sin tocar nada, y abrir la app | Suma 10 minutos, con un minuto de margen como mucho. **Es la prueba más importante** | | | | |
| 4a.12 | Igual, pero pausar desde la pantalla bloqueada a los 5 minutos y esperar otros 5 | Suma 5 minutos | | | | |
| 4a.13 | Recibir una llamada en medio de una canción y retomar | La llamada no suma | | | | |
| 4a.14 | Reproducir 5 minutos bloqueado y cerrar la app sin mirarla | Anotar cuánto falta | | | | |
| 4a.15 | Mover con el dedo el tiempo de un ritmo hasta el tope y volver | Los demás ceden y vuelven a quedar como estaban. La página no se mueve | | | | |
| 4a.16b | Reproducir desde una playlist propia 5 minutos bloqueado, y abrir Estadísticas | Los 5 minutos están en su carpeta | | | | |

## 4a ter. Carpetas e Inicio

App instalada.

| # | Pasos | Esperado | A | B | C | D |
|---|---|---|---|---|---|---|
| 4a ter.1 | Actualizar la app con carpetas y playlists ya creadas | Están todas, con sus canciones, dentro de carpetas | | | | |
| 4a ter.2 | En Editar Inicio, arrastrar con el dedo una playlist hasta el primer lugar | Se mueve sin desplazar la página, y sigue ahí al reabrir | | | | |
| 4a ter.3 | Ordenar carpetas y playlists con el dedo | Igual que en Inicio | | | | |
| 4a ter.4 | Elegir una portada desde Fotos, y otra desde la cámara | Queda derecha y centrada, y sigue al reabrir sin conexión | | | | |
| 4a ter.5 | Actualizar la app con playlists ya creadas y abrir una | Va por fecha de importación. En sus opciones, «Mi orden» muestra el que tenía antes | | | | |
| 4a ter.6 | Con la playlist por fecha, mover una canción con el dedo | Queda donde se soltó, las demás no se mueven de lugar, y sigue así al reabrir | | | | |

## 4b. Animaciones

| # | Pasos | Esperado | A | B | C | D |
|---|---|---|---|---|---|---|
| 4b.1 | Tocar la barra del reproductor | Sube desde abajo y la tapa crece hasta su lugar. La música no se corta | | | | |
| 4b.2 | Arrastrarlo hacia abajo y soltar. Repetir con un tirón corto y rápido, y con uno corto y lento | Los dos primeros lo cierran; el último vuelve a su lugar | | | | |
| 4b.3 | Mover la posición y la velocidad, y ordenar la cola | No arrastran el reproductor | | | | |
| 4b.4 | Volver deslizando desde el borde | Una sola animación, la del sistema | | | | |
| 4b.5 | Cambiar de pestaña varias veces, rápido | El indicador se desliza y nada se traba | | | | |
| 4b.6 | Activar «Reducir movimiento» en el sistema y repetir | Todo funciona, sin animaciones | | | | |
| 4b.7 | Tocar el icono del perfil, elegir una foto de la cámara o de la galería y guardar. Cerrar y volver a abrir la app | El panel entra desde la izquierda. La foto queda derecha y sigue al reabrir | | | | |

## 5. Sin conexión

| # | Pasos | Esperado | A | B | C | D |
|---|---|---|---|---|---|---|
| 5.1 | Abrir una vez con Internet, activar modo avión, cerrar y abrir | La app abre | | | | |
| 5.2 | Reproducir y preparar una final corta | Funciona | | | | |
| 5.3 | Analizar el BPM de una canción | Da un resultado | | | | |
| 5.4 | Importar un MP3 del teléfono | Se importa | | | | |

## 6. Micrófono y tempo

| # | Pasos | Esperado | A | B | C | D |
|---|---|---|---|---|---|---|
| 6.1 | Analizador BPM → Micrófono → Empezar a escuchar | Primero la explicación, después el permiso del sistema | | | | |
| 6.2 | Elegir el baile y acercarlo a música con percusión | Se estabiliza en unos 10 a 20 s. Anotar el valor | | | | |
| 6.3 | Comparar con el mismo tema en Archivo y con A mano | Anotar los tres valores | | | | |
| 6.4 | Tocar Detener | Se apaga el indicador de micrófono del sistema | | | | |
| 6.5 | Escuchar, y cambiar de pantalla dentro de la app | Se apaga el indicador | | | | |
| 6.6 | Escuchar, bloquear la pantalla y volver | Se detuvo y lo explica | | | | |
| 6.7 | Con música sonando en la app, empezar a escuchar | La música se pausa primero | | | | |
| 6.8 | Detener y volver a reproducir música | Mismo volumen y misma salida que antes | | | | |
| 6.9 | Negar el permiso | Explica cómo habilitarlo | | | | |
| 6.10 | Cerrar la app, abrirla y escuchar otra vez | Anotar si vuelve a pedir permiso | | | | |
| 6.11 | Quedarse en silencio, o hablar cerca | No muestra un tempo. Anotar si inventa uno | | | | |
| 6.12 | Marcar el tempo a mano con el dedo, rápido | Cada toque cuenta una vez y la pantalla no hace zoom | | | | |

## 7. Almacenamiento

| # | Pasos | Esperado | A | B | C | D |
|---|---|---|---|---|---|---|
| 7.1 | Perfil → Ajustes → almacenamiento | Muestra el espacio usado | | | | |
| 7.2 | Pedir protección del almacenamiento | Se concede, o explica que no | | | | |
| 7.3 | Importar unos 50 temas | No falla. Anotar el tamaño total | | | | |
| 7.4 | Reiniciar el teléfono y abrir | La biblioteca sigue | | | | |
| 7.5 | Abrir después de más de 7 días sin uso | La biblioteca sigue. En Safari sin instalar puede faltar | | | | |
| 7.5b | Actualizar la app con una biblioteca ya cargada | Siguen todas las canciones, y las tapas aparecen de a poco | | | | |
| 7.6 | Desinstalar y volver a instalar | Anotar si la biblioteca desapareció | — | | — | |
| 7.7 | Ajustes → Crear copia → Guardar archivo, con unos 50 temas. En iPhone, guardar cada parte con «Guardar en Archivos» | El panel se abre en cada parte. Juntas pesan como la música. Anotar cuánto tarda | | | | |
| 7.8 | Con el archivo ya guardado fuera del teléfono, desinstalar, volver a instalar y restaurar la copia, eligiendo todas las partes juntas | Vuelven canciones, playlists, rutinas, estadísticas, perfil y ajustes. Las canciones suenan | | | | |
| 7.9 | Repetir 7.7 con la biblioteca más grande que haya | No se cierra la app. Anotar el tamaño | | | | |
| 7.10 | Ajustes → Uso anónimo → apagarlo, cerrar la app y volver a abrirla | Sigue apagado | | | | |
