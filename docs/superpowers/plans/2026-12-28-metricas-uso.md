# Métricas de uso: plan de implementación

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** contar entradas, música y funciones por instalación y día, y mostrarlas en `/metricas`.

**Architecture:** `src/core/usage` acumula totales del día en `localStorage` y los envía con el registro que ya existe. La función los guarda en `usage_totals` con el valor más alto. El panel suma esa tabla según el período.

**Tech Stack:** TypeScript, Zustand, Cloudflare Pages Functions, D1 (SQLite), Vitest, `sql.js`.

**Spec:** [docs/superpowers/specs/2026-12-28-metricas-uso-design.md](../specs/2026-12-28-metricas-uso-design.md)

## Global Constraints

- Solo se cuenta en `finalround.pages.dev`, y solo si está encendido.
- Nunca se envían títulos ni nombres. El conteo nunca lanza un error hacia quien lo llama.
- Días `YYYY-MM-DD` de Argentina (UTC-3, sin horario de verano).
- La tabla `usage` no cambia. El panel no usa JavaScript.
- `functions/` no importa de `src/`: al publicar solo se baja esa carpeta.
- Comentarios y documentación en español; textos en `es`, `en` y `ru`. **No hacer push a `main`: publica.**

## Review Focus

1. La respuesta se pierde y el envío se repite: los totales no se duplican (Tareas 1 y 2).
2. Algo pasa mientras un envío está en curso: se envía después (Tarea 2).
3. iOS suspende la página con música y avisa tarde cuánto sonó: volver no es otra entrada (Tarea 2).
4. Dos pestañas suman a la vez: ninguna pisa a la otra (Tarea 2).
5. El reloj del dispositivo está mal: el registro del día se guarda igual y lo demás no traba los envíos (Tarea 1).

### Task 1: Servidor

**Files:** Modify `metrics/schema.sql`, `functions/api/usage.ts`. Create `functions/_metrics/names.ts`. Test `tests/unit/usageApi.test.ts`.

**Interfaces:**
- Produces: `POST /api/usage` acepta `days?: Record<string, Record<string, number>>`. Tabla `usage_totals(id, day, name, value)`.
- Produces: `COUNTS`, `SECONDS` (listas de nombres) en `names.ts`.

- [x] Pruebas: día de Argentina, máximo y no suma, envío viejo, nombre y día ignorados, valores topeados, forma inválida → 400, día sin conexión, tabla faltante → 503.
- [x] Implementar con una sola sentencia por tabla (`json_each`): el plan gratis limita las consultas por llamada.

### Task 2: Contar y enviar desde la app

**Files:** Modify `src/core/usage/usage.ts`, `src/core/usage/index.ts`. Test `tests/unit/usage.test.ts`.

**Interfaces:**
- Produces: `countUse(name: UseName, options?: { oncePerOpen?: boolean }): void` y `countListening(source: 'library' | 'simulation' | 'routine', seconds: number, from: number, to: number): void`.

- [x] Pruebas: 29 y 30 minutos, recarga, música con el teléfono bloqueado, medianoche, envío en curso, dos pestañas, apagado, almacenamiento que falla, días viejos.
- [x] Implementar.

### Task 3: Conectar las funciones

**Files:** Modify `PracticeRecorder.ts`, `practice/index.ts`, repositorios de `core/db`, controladores de final y rutina, BPM, importación, copia y perfil. Test `tests/unit/usageHooks.test.ts`, `practice.test.ts`.

- [x] Pruebas: cada función suma con su nombre y solo si salió bien; restaurar una copia no suma carpetas ni playlists.
- [x] Implementar.

### Task 4: Panel

**Files:** Modify `functions/_metrics/queries.ts`, `functions/_metrics/page.ts`, `functions/metricas.ts`. Test `tests/unit/metricsPage.test.ts`.

- [x] Pruebas: período, usuarios en la app y en la web, promedio, orden de funciones con las que están en cero, sin datos, entradas por día y mes.
- [x] Implementar.

### Task 5: Textos y versión

- [x] `usage.body` en los tres idiomas, README, `docs/arquitectura.md`, `docs/limitaciones.md`, versión 0.9.0, `e2e/usage.spec.ts`.
- [x] `npm run typecheck`, `npm run lint`, `npm test`.
