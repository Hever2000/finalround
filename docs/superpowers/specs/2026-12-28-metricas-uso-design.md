# Métricas de uso: entradas, música y funciones

Aprobado el 2026-12-28. Amplía el [contador del 2026-12-27](2026-12-27-contador-uso-design.md).

## Para qué

El panel dice cuántas instalaciones hay y cuántas siguen activas, pero no cuánto se usa la app ni qué partes. El dueño quiere saber cuántas veces se entra, cuántos usuarios distintos hay, cuánta música suena y qué funciones se usan más y menos.

## Objetivos

- Sacar «Activas en 7 días».
- Mostrar entradas (con repetidos), usuarios únicos, tiempo de música, funciones de la más a la menos usada, y entrenamientos empezados y terminados. Todo según el período elegido.
- Que nada de esto frene ni corte la música.

## Fuera de alcance

- Enviar títulos, nombres de carpetas, playlists o rutinas, el perfil o la IP. Solo salen totales.
- Qué pantallas se abren, a qué hora, o el recorrido de una persona.

## Decidido por el dueño

1. **Entrada:** abrir la app, o volver después de 30 minutos afuera.
2. **Se envían tiempo de música y uso de funciones.** Reemplaza lo que el diseño anterior dejaba fuera de alcance.
3. **El día es el de Argentina.** Antes era UTC y cambiaba a las 21:00.

## Enfoques

| Opción | Por qué no, o por qué sí |
|---|---|
| **Totales del día por instalación, en una tabla aparte (elegida)** | Se envía cuánto va del día y la base se queda con el número más alto: repetir un envío no suma dos veces. Una función nueva no cambia la tabla |
| Un registro por cada evento | Responde más preguntas, pero guarda el recorrido de cada uno, escribe mucho más y un reintento duplica |
| Columnas nuevas en `usage` | Una consulta menos, pero cada función nueva obliga a cambiar la tabla a mano |

## Comportamiento

1. **Entradas.** Cada carga suma una, salvo una recarga a menos de 30 minutos de la última actividad (así entra la actualización). Volver suma si pasaron 30 minutos o más desde que se ocultó. Mientras suena música no se está afuera: entrenar con el teléfono bloqueado no es otra entrada.
2. **Música.** Los segundos que de verdad sonaron, los mismos que miden las estadísticas de la app, separados en música suelta, finales y entrenamiento completo.
3. **Funciones.** Se cuentan cuando salieron bien: una final o un entrenamiento, cuando empieza a sonar; una importación, si entró al menos una canción. Poner música, cambiar la velocidad y personalizar Inicio cuentan una vez por entrada: si no, cada paso del control sumaría.
4. **En el dispositivo.** Los totales sin confirmar quedan en `localStorage`, hasta 14 días. La música se guarda cada 15 segundos y al ocultarse. No entran en la copia de seguridad.
5. **Envío.** Al abrir, al volver y al ocultarse, solo si hay algo nuevo. Un día sin conexión se envía después, con su fecha.
6. **Servidor.** Acepta días desde 14 atrás hasta mañana y una lista cerrada de nombres. Lo que no reconoce lo ignora, para que una app con el reloj mal no quede trabada. Los envíos de versiones anteriores siguen valiendo.
7. **Apagarlo** borra el número y todos los totales pendientes, y no se cuenta nada más.
8. **Panel.** Lo nuevo sigue el período (7, 30, 90 días o todo). «En 30 días» pasa a la nota de «Activas hoy».

## Definiciones

- **Usuario:** un número. Es un dispositivo o navegador, no una persona. En iPhone, Safari y la app instalada son dos.
- **Usuario en la app o en la web:** en la app si en ese período se abrió instalada al menos una vez.
- **Promedio de música:** total dividido por los usuarios que escucharon algo.

## Límites conocidos

- Las entradas, la música y las funciones empiezan en la 0.9.0, y solo para quien ya actualizó. Los usuarios únicos salen de lo guardado desde la 0.8.0.
- Si iOS cierra la app en segundo plano, volver a abrirla cuenta como otra entrada: no se distingue de abrirla a propósito.
- Lo último que sonó puede llegar recién la próxima vez que se abra la app.
- Los días guardados antes de la 0.9.0 siguen cortados a las 21:00.
- Un día sin conexión se guarda con la instalación tal como está al enviarlo.
- El panel y la dirección de envío son públicos: se pueden inflar los números a propósito.

## Antes de publicar

Ejecutar `metrics/schema.sql` en la consola de D1. Sin la tabla nueva la app funciona igual, pero no cuenta, el panel no abre y Actions termina con un error.
