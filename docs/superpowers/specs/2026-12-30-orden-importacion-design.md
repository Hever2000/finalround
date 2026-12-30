# Canciones por fecha de importación

Aprobado el 2026-12-30.

## Para qué

Encontrar enseguida lo último que se importó. Hasta la 0.10.0 los bailes y las listas generales iban por título, y las playlists, en el orden en que se agregaron las canciones.

## Comportamiento

1. **Bailes, Todas, Favoritas, Sin clasificar y las favoritas de Inicio:** por fecha de importación, las más nuevas primero.
2. **Playlists, también las que ya existían:** igual, salvo que se elija «Mi orden». Mover una canción a mano lo elige solo.
3. **Opciones de la playlist:** «Fecha de importación» o «Mi orden». Pasar a fecha no borra el orden propio. Mover una canción estando por fecha sí lo reemplaza: se guarda lo que se veía.
4. **Reproducción y rutinas:** el mismo orden que se ve en la playlist.
5. **Buscador y paneles para elegir canciones:** siguen por título.

La fecha es la de entrada a la app (`createdAt`), no la de cuándo se sumó a la playlist.

## Fuera de alcance

- Otros criterios (artista, duración, tempo) y elegir el orden en los bailes.

## Enfoques

| Opción | Por qué no, o por qué sí |
|---|---|
| **Ordenar al leer la biblioteca (elegida)** | Un solo lugar para pantallas, reproductor y rutinas. No toca lo guardado |
| Reescribir `trackIds` por fecha | Borra el orden propio y necesita otra versión de la base, que no tiene vuelta atrás |
| Ordenar en cada pantalla | Las rutinas leen `trackIds` por su cuenta y sonarían en otro orden |

## Cómo

- `Collection.sort?: 'manual'`. Sin ese campo, por fecha. No tiene índice: la base sigue en la versión 8.
- `sortByImport` y `orderCollections` en `domain/library.ts`; `useLibrary` entrega las playlists ya ordenadas.
- `reorderCollection` parte del orden que se ve, no del guardado, y marca `manual`.
