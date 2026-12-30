# FinalRound

PWA para entrenar Ballroom (Latin y Standard): tu música ordenada por baile, en tu dispositivo y sin conexión. No usa cuentas ni sube archivos. Lo único que envía es un [conteo anónimo de uso](#métricas-de-uso), que se puede apagar.

Disponible en español, inglés y ruso. Incluye biblioteca, reproductor, simulador de finales y analizador de BPM. **Todavía no se probó en un iPhone ni en un Android reales.**

- [Arquitectura y decisiones técnicas](docs/arquitectura.md)
- [Limitaciones por plataforma](docs/limitaciones.md)
- [Lista de pruebas en teléfonos](docs/pruebas-dispositivos.md)
- [Reglamentos de tempo](docs/reglamentos.md)

## Biblioteca

Cada canción va a un baile, y además puede estar en tus playlists. Al importar podés elegir el baile o dejar que lo decida el título: «Samba do Brasil» va a Samba. Si no nombra ningún baile, o nombra más de uno, queda sin baile.

Las que ya tenías sin ordenar se agregan desde la pantalla de cada baile, o todas juntas con «Organizar por título», en Sin clasificar.

Para practicar otra cosa (Salsa, Bachata, una coreografía) creá una carpeta: queda en **Mi música** al mismo nivel que Latin y Standard. Adentro van todas las playlists que quieras, con tu portada o la gris que trae la app. Las carpetas y las playlists se renombran y se ordenan, y una playlist se puede pasar de una carpeta a otra. Eliminarlas no borra canciones.

Las canciones van por fecha de importación, las más nuevas primero. En una playlist también podés moverlas a mano: queda con tu orden, y desde sus opciones se vuelve a la fecha cuando quieras.

En **Inicio**, «Editar Inicio» deja elegir qué bailes y playlists se ven, y en qué orden. Ocultar algo no lo saca de Mi música.

## Simulador de finales

Elegí Latin o Standard, una canción por baile (a mano o al azar), la duración y el descanso. Podés cambiar el orden y guardar la configuración. En la app está en **Entrenar → Finales**.

En el descanso podés dejar silencio, aplausos o una canción tuya. Cada baile termina con un fade-out de 5 s.

El Paso Doble no usa duración: al tocarlo elegís si termina con el 1.º, 2.º o 3.º Highlight. Vale para todas las canciones de Paso Doble de esa final. La app los busca sola en cada canción, en tu dispositivo, y el fade empieza recién cuando el Highlight terminó. Si no los reconoce con certeza, lo avisa y el baile termina a los 1:30.

Al iniciar, la app prepara un único audio con toda la final. Por eso hay una espera breve y hace falta espacio libre temporal: unos 100 MB para cinco bailes de 1:30 con descansos de 10 s. Se borra al terminar.

## Rutinas de entrenamiento

En **Entrenar → Entrenamiento completo → Crear rutina** elegís cuánto tiempo tenés (desde 15 minutos, de a 15), los ritmos, tus playlists, hasta tres finales y un calentamiento opcional. La app descuenta las finales y el calentamiento, y reparte el resto por igual entre los ritmos. Si a uno le das más tiempo, los demás ceden: el total, las finales y el calentamiento no cambian. Antes de empezar también podés ordenar las actividades y guardar la rutina.

Una playlist propia ocupa tiempo igual que un ritmo: suena entera o solo con las canciones que elijas. También se puede armar una rutina sin ningún ritmo oficial.

La música pasa sola de una actividad a la otra. Las canciones de cada ritmo se eligen al azar de tu biblioteca y se repiten solo si no alcanzan. Las finales usan la configuración de **Finales**: la rutina guarda su propia copia.

Mientras suena un ritmo o el calentamiento, el tiempo va con el reloj:

- **Velocidad:** se cambia igual que en el reproductor. El ritmo dura lo mismo y las canciones se ajustan. Al cambiar de actividad vuelve a la normal.
- **Pausa:** para la música, no el tiempo. Si se cumple en pausa, lo que sigue empieza solo.
- **Saltar:** lo que faltaba se suma al próximo ritmo. Si no queda ninguno, el entrenamiento termina antes.
- **Cambiar de canción:** «Otra al azar» pone otra del mismo ritmo, y «Elegir canción» te deja elegirla. El tiempo del ritmo no cambia.

Las finales no cambian de canción ni de velocidad, y su pausa frena también el tiempo.

Al terminar, el entrenamiento queda en las estadísticas, aunque termines antes.

## Estadísticas

En **Entrenar → Estadísticas** hay un calendario con los días en que sonó música, desde Música, una final o un entrenamiento completo. Al elegir un día se ve el tiempo total, el de cada baile, las finales y los entrenamientos completos. Debajo, el total de siempre: canciones más reproducidas, bailes más practicados y cuánto fue de Latin, de Standard y de cada carpeta tuya, con el detalle de sus playlists. Lo que ponés desde una playlist tuya cuenta para su carpeta, aunque la canción sea de un baile oficial.

Se cuenta solo lo que sonó: ni las pausas, ni lo que se adelanta, ni los descansos de una final. Este detalle queda en el dispositivo; el [conteo anónimo](#métricas-de-uso) envía solo cuánta música sonó en total.

## Analizador de BPM

Medí el tempo de una canción, de lo que suena cerca del micrófono o marcándolo a mano. El baile define cómo se cuenta: la app lo toma de la canción o te lo pregunta.

El resultado es un solo número entero, el BPM de baile: compases por minuto. Se compara con WDSF 2026 y WDC. Es una estimación: si no coincide con lo que escuchás, corregilo a mano. El audio se analiza en el dispositivo y el micrófono no graba nada.

## Copia de seguridad

En **Ajustes → Copia de seguridad**, «Crear copia» guarda la música, playlists, carpetas, finales, rutinas, estadísticas, perfil y ajustes. Dejá el archivo fuera de la app (Archivos, Drive, una computadora) y, después de reinstalar, elegilo en «Restaurar una copia». Restaurar suma lo que falte: no borra ni pisa lo que ya haya.

Es un ZIP común: las canciones se pueden sacar de la carpeta `musica` en cualquier computadora. En iPhone, una biblioteca grande va en varias partes de unos 100 MB: guardalas todas y, al restaurar, elegilas juntas.

No lo descomprimas ni lo vuelvas a comprimir si lo querés restaurar.

## Requisitos

- Node 20.19 o superior.
- Google Chrome, solo para las pruebas e2e y para regenerar las imágenes.

## Desarrollo

```bash
git clone https://github.com/Hever2000/finalround.git
cd finalround
npm ci
npm run dev
```

El service worker no se registra en desarrollo. Para probar la instalación o el modo sin conexión:

```bash
npm run build
npm run preview
```

## Pruebas

| Comando | Qué hace |
|---|---|
| `npm run typecheck` | Tipos |
| `npm run lint` | oxlint |
| `npm test` | Pruebas unitarias y de integración |
| `npm run e2e` | Playwright con Chrome sobre `dist/`. Corré `npm run build` antes |

`npm run images -- <carpeta>` recorta las imágenes de los bailes a partir de los originales, que no están en el repo. `npm run icons` dibuja el icono de la app. `npm run logos` y `npm run fixtures` regeneran los dos logos dibujados y los audios de prueba, uno por formato. `npm run licenses` actualiza `public/third-party-licenses.txt`: corrélo al cambiar una dependencia.

## Despliegue en Cloudflare Pages

Publicada en https://finalround.pages.dev. Cada push a `main` corre lint, pruebas, build y e2e en GitHub Actions (`.github/workflows/ci.yml`). Si todo pasa, publica ese mismo build y comprueba que el sitio lo sirva. Los pull requests se verifican, pero no se publican.

Necesita dos secretos del repositorio, en Settings → Secrets and variables → Actions:

- `CLOUDFLARE_API_TOKEN`: un token con el permiso Account / Cloudflare Pages / Edit.
- `CLOUDFLARE_ACCOUNT_ID`: el identificador de la cuenta de Cloudflare.

Para publicar a mano, si Actions no está disponible (requiere Node 22.19 o superior y `npx wrangler@4 login`):

```sh
npm run build
npx wrangler@4 pages deploy dist --project-name finalround --branch main
```

**No actives nada en Cloudflare que modifique el HTML**, como la inyección automática de Web Analytics: el service worker verifica `index.html` byte a byte y las actualizaciones dejarían de instalarse.

El proyecto de Pages es de subida directa, y no se puede conectar después a un repositorio: habría que crear otro, con otra dirección, y la biblioteca de cada dispositivo no se muda. Por eso publica Actions y no Cloudflare.

Es un sitio estático con dos funciones, en `functions/`: una guarda el [conteo de uso](#métricas-de-uso) y la otra muestra el panel. Wrangler las sube si se ejecuta desde la raíz del repositorio. Pages devuelve `index.html` en las rutas que no son archivos, porque no hay un `404.html` en la raíz. No agregues uno: rompería las rutas de la app. Las cabeceras de caché y seguridad están en `public/_headers`.

### Métricas de uso

La app publicada envía un número al azar, si está instalada, `ios`, `android` u `other`, la versión y los totales del día: cuántas veces se entró, cuántos segundos de música sonaron y cuántas veces se usó cada función. Lo hace al abrirse, al volver y al ocultarse, solo si hay algo nuevo. No muestra un aviso: se explica y se apaga en **Ajustes → Uso anónimo**. No envía canciones, ni nombres de carpetas, playlists o rutinas, ni el perfil, y no guarda la IP.

Para prepararlo, una sola vez y **antes** de publicar la versión 0.8.0, en el panel de Cloudflare:

1. En D1, crear la base `finalround-uso`.
2. En la consola de esa base, ejecutar `metrics/schema.sql`.
3. En Workers & Pages → `finalround` → Settings → Bindings → Add → D1 database: nombre `DB`, base `finalround-uso`, en Production. Se aplica en la publicación siguiente.

**La versión 0.9.0 agrega la tabla `usage_totals`.** Antes de unirla a `main`, hay que ejecutar otra vez `metrics/schema.sql` en la consola de D1. No borra nada y la versión anterior sigue funcionando.

Si falta la conexión o alguna tabla, la app funciona igual, pero no cuenta, el panel no abre y Actions termina con un error.

Los números se ven en https://finalround.pages.dev/metricas. La app no la enlaza y pide a los buscadores que no la muestren, pero **no es privada**: la puede abrir quien conozca la dirección. Solo muestra totales, nunca el número de una instalación.

- **Entradas:** veces que se abrió la app o la web, con repetidos. Volver después de 30 minutos afuera también cuenta; entrenar con el teléfono bloqueado, no.
- **Usuarios únicos:** dispositivos o navegadores distintos, no personas. En iPhone, Safari y la app instalada son dos.
- **Música reproducida:** lo que de verdad sonó, sin pausas ni descansos. El promedio es entre quienes escucharon algo.
- **Funciones:** veces que se usó cada una y cuántos la usaron. Poner música, cambiar la velocidad y personalizar Inicio cuentan una vez por entrada.
- **Entrenamientos:** los completos que empezaron a sonar, y cuántos terminaron de punta a punta.
- **Instalaciones y activas:** las que se abrieron como app instalada. No cuentan a quien la usa solo desde el navegador.
- **Volvieron:** porcentaje que volvió a abrirla entre el día 7 y el 13. Vacío hasta que alguna cumpla 14 días.
- **Todo:** los totales desde el primer registro. Los gráficos van por día hasta los 90 días de datos y después por mes. **Siguen activas** es el porcentaje que se abrió en los últimos 30 días; vacío hasta que haya más de 30 días de datos.
- Lo de arriba, salvo las instalaciones, sigue el período elegido. Las entradas, la música y las funciones empiezan con la versión 0.9.0, y solo en quien ya actualizó.
- Los días van de medianoche a medianoche en Argentina. Los anteriores a la 0.9.0 quedaron en UTC, que cambia a las 21:00.

La app necesita HTTPS para instalarse y funcionar sin conexión.

## Instalación en el teléfono

- **iPhone y iPad:** abrí el sitio en Safari, tocá Compartir y elegí «Agregar a inicio». Hacelo **antes** de importar música: Safari y la app instalada pueden no compartir la biblioteca.
- **Android:** en Chrome, usá el botón de Ajustes (tocá tu perfil, a la izquierda del título) o «Instalar app» en el menú.

## Limitaciones

- La música existe solo en el dispositivo. Borrar los datos del navegador o desinstalar la app puede eliminarla. Hacé una [copia de seguridad](#copia-de-seguridad).
- La copia de seguridad es manual. No hay sincronización entre dispositivos.
- En iPhone el volumen se maneja solo con los botones del teléfono.
- La reproducción con la pantalla bloqueada depende del sistema. Todavía falta probarla en un iPhone y en un Android reales.
- En el simulador, el título en la pantalla bloqueada puede atrasarse si el sistema suspende la app. El audio sigue bien.
- Si se recarga la app, se pierde la simulación en curso. La configuración sin guardar se conserva.
- El tempo medido es aproximado.
- La velocidad se cambia sin cortes con la app a la vista. Falta probarlo en un iPhone real.
- Admite MP3, M4A, MP4 sin video, AAC, WAV, FLAC, OGG, Opus y WebM sin protección, si el navegador puede abrirlos. MP3 y M4A son los más seguros para pasar de un teléfono a otro.

El detalle por plataforma está en [docs/limitaciones.md](docs/limitaciones.md).
