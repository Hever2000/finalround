# Contador anónimo de uso

Aprobado el 2026-12-27.

> **Cambios en la 0.8.1, pedidos por el dueño:** se sacó el aviso (los envíos empiezan al abrir la app) y se agregó un panel en `/metricas`, sin enlaces y sin clave. Reemplazan lo que dicen abajo «Aviso», «Envío» y «Fuera de alcance».
>
> **Cambios en la 0.9.0, pedidos por el dueño el 2026-12-28:** se envían también entradas, tiempo de música y uso de funciones, siempre como totales, y el día pasa a ser el de Argentina. Reemplazan lo que dice abajo «Fuera de alcance» sobre eventos de uso y entrenamientos. Ver [Métricas de uso](2026-12-28-metricas-uso-design.md).

## Para qué

Saber cuántas instalaciones tiene FinalRound y cuántas se siguen usando. Hoy no se mide nada, y al ser una PWA no hay una tienda que cuente descargas.

## Objetivos

- Ver instalaciones totales, activas hoy / 7 / 30 días, cuántas vuelven a los 7 días, y iPhone / Android / otros.
- Avisar una vez a quien usa la app, y poder apagarlo en Ajustes.
- Que la app funcione igual sin internet o si el contador falla.

## Fuera de alcance

- Panel web propio, eventos de uso (qué pantallas se abren), cuentas.
- Enviar música, nombres, perfil o entrenamientos. Guardar la IP.

## Restricciones

- `index.html` no puede cambiar al servirse: el service worker lo verifica byte a byte.
- La política de seguridad (`connect-src 'self'`) no se abre: el contador vive en el mismo sitio.
- Plan gratis de Cloudflare: 100.000 llamadas a funciones y 100.000 filas escritas por día.

## Alternativas

| Opción | Por qué no, o por qué sí |
|---|---|
| **Función en el sitio + D1 (elegida)** | Una fila por instalación y día; todo se responde con SQL. Hay que mantenerla |
| Función + Analytics Engine | Borra los datos a los tres meses y puede guardar solo una muestra |
| Cloudflare Web Analytics | Cuenta visitas, no instalaciones ni regresos, y suma un script externo |

## Comportamiento

1. **Dónde cuenta:** solo en `finalround.pages.dev`. En otra dirección no hay aviso, interruptor ni envíos.
2. **Aviso:** se muestra una sola vez. No aparece durante un entrenamiento o una simulación. Recién cuando se mostró se puede enviar algo.
3. **Envío:** al mostrarse el aviso, al abrir la app y al volver a ella. Como mucho uno por día (UTC), más otro si ese día pasa del navegador a instalada.
4. **Datos:** número al azar (UUID), instalada sí/no, `ios` / `android` / `other`, versión de la app.
5. **Fallas:** no se avisa nada y se prueba de nuevo la próxima vez que se abra o se vuelva a la app.
6. **Interruptor en Ajustes:** al apagarlo se borra el número del dispositivo y no se envía más. Al encenderlo se crea otro número. Lo ya enviado queda en la base, sin nada que lo una al dispositivo.
7. **Copia de seguridad:** el número no se incluye. Si no, dos teléfonos contarían como uno.
8. **Servidor:** valida, comprueba que el pedido venga del mismo sitio, y guarda una fila por número y día. El día lo pone el servidor.

## Definiciones

- **Instalación:** un número que alguna vez se abrió como app instalada. En iPhone, Safari y la app instalada tienen números distintos: solo cuenta el segundo.
- **Volvió a los 7 días:** se usó entre el día 7 y el 13 después de su primer día como instalada. Se calcula solo con las que ya cumplieron 14 días.

## Límites conocidos

- Cuenta instalaciones, no personas. Borrar los datos del navegador crea un número nuevo.
- Los usuarios que ya existen aparecen como nuevos el día del lanzamiento.
- La dirección es pública: se pueden inflar los números a propósito.
- Está encendido por defecto. En Europa podría exigirse permiso previo.

## Queda a criterio de quien lo construya

Nombres internos y estilo visual, siguiendo lo que ya hay (`UpdateBanner`, `SettingsSection`).
