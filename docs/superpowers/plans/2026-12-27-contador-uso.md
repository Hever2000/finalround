# Contador anónimo de uso: plan de implementación

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** contar instalaciones y uso diario de FinalRound, de forma anónima y con opción de apagarlo.

**Architecture:** `src/core/usage` decide cuándo enviar y guarda su estado en `localStorage`, fuera de la base y de la copia de seguridad. Una Pages Function (`functions/api/usage.ts`) valida y guarda en D1 una fila por instalación y día. Las métricas son una consulta SQL que se pega en la consola de D1.

**Tech Stack:** TypeScript, Zustand, React 19, Cloudflare Pages Functions, D1 (SQLite), Vitest, Playwright, `sql.js` (solo pruebas).

**Spec:** [docs/superpowers/specs/2026-12-27-contador-uso-design.md](../specs/2026-12-27-contador-uso-design.md)

## Global Constraints

- Solo se cuenta si `location.hostname === 'finalround.pages.dev'`.
- Se envía solo `{ id, installed, platform, version }`. `platform`: `'ios' | 'android' | 'other'`. Nunca se guarda la IP.
- Días en UTC, `YYYY-MM-DD`.
- No modificar `index.html` ni `Content-Security-Policy`.
- `core` no importa `app`, `features`, `ui` ni React (`tests/unit/architecture.test.ts`).
- Identificadores en inglés; comentarios, pruebas y documentación en español. Textos en `es`, `en` y `ru`.
- Las pruebas corren con Node 20.20 (local) y 22 (CI): no usar `node:sqlite`.
- Commits convencionales, sin atribución de IA. **No hacer push a `main`: publica.**

## Review Focus

1. Apagar el contador con un envío en curso: al terminar, no reaparece el número borrado (Tarea 2).
2. La app instalada queda abierta de un día para el otro: al volver a ella se envía el día nuevo (Tarea 2).
3. `localStorage` bloqueado o con contenido dañado: la app arranca y no repite el aviso en cada apertura (Tarea 2).
4. La base sin conectar o con el límite diario agotado: responde 503 y la app sigue sin errores (Tareas 1 y 2).
5. Dos pestañas, o un reintento, envían lo mismo: queda una sola fila (Tarea 1).

---

### Task 1: Función, base y consultas

**Files:**
- Create: `functions/api/usage.ts`, `metrics/schema.sql`, `metrics/queries.sql`
- Modify: `tsconfig.json` (`include`: sumar `functions`), `package.json` (`lint`: sumar `functions`; dev: `sql.js`, `@types/sql.js`), `package-lock.json`
- Test: `tests/unit/usageApi.test.ts`

**Interfaces:**
- Produces: `POST /api/usage` con cuerpo JSON `{ id: string; installed: boolean; platform: 'ios' | 'android' | 'other'; version: string }`. Responde `204` guardado, `400` cuerpo inválido, `403` otro origen, `503` sin base o con la base fallando.
- Produces: `export async function onRequestPost(context: { request: Request; env: { DB?: Database } }): Promise<Response>`. `Database` es una interfaz mínima local: `prepare(sql).bind(...values).run(): Promise<unknown>`.

- [ ] **Step 1: Instalar `sql.js`**

Run: `npm install -D sql.js @types/sql.js`

- [ ] **Step 2: Crear `metrics/schema.sql`**

```sql
CREATE TABLE IF NOT EXISTS usage (
  id TEXT NOT NULL,
  day TEXT NOT NULL,
  installed INTEGER NOT NULL,
  platform TEXT NOT NULL,
  version TEXT NOT NULL,
  PRIMARY KEY (id, day)
) WITHOUT ROWID;
```

- [ ] **Step 3: Escribir las pruebas que fallan**

`tests/unit/usageApi.test.ts` crea una base `sql.js` con `schema.sql` y la adapta a `Database`. Ayudas: `send(body, { origin = 'https://finalround.pages.dev', env })` arma el `Request` a `https://finalround.pages.dev/api/usage`; `rows()` devuelve la tabla; `metrics(today)` corre `queries.sql` con `date('now')` reemplazado por la fecha dada. `valid` es un cuerpo con UUID v4, `installed: false`, `'ios'`, `'0.8.0'`.

```ts
test('guarda una fila con el día del servidor', async () => {
  vi.useFakeTimers({ now: new Date('2027-01-10T23:59:00Z') });
  expect((await send(valid)).status).toBe(204);
  expect(rows()).toEqual([{ id: valid.id, day: '2027-01-10', installed: 0, platform: 'ios', version: '0.8.0' }]);
});

test('repetir el envío no duplica, y pasar a instalada no se deshace', async () => {
  await send(valid);
  await send({ ...valid, installed: true });
  await send(valid);
  expect(rows()).toHaveLength(1);
  expect(rows()[0]!.installed).toBe(1);
});

test.each([
  ['sin cuerpo', undefined],
  ['no es JSON', 'hola'],
  ['null', 'null'],
  ['id que no es UUID', { ...valid, id: 'yo' }],
  ['installed que no es booleano', { ...valid, installed: 1 }],
  ['plataforma desconocida', { ...valid, platform: 'windows' }],
  ['versión inválida', { ...valid, version: '1' }],
  ['más de 512 caracteres', { ...valid, extra: 'x'.repeat(600) }],
])('rechaza: %s', async (_, body) => {
  expect((await send(body)).status).toBe(400);
  expect(rows()).toEqual([]);
});

test('rechaza otro origen, o ninguno', async () => {
  expect((await send(valid, { origin: 'https://otro.example' })).status).toBe(403);
  expect((await send(valid, { origin: null })).status).toBe(403);
});

test('sin base, o si la base falla, responde 503', async () => {
  expect((await send(valid, { env: {} })).status).toBe(503);
  expect((await send(valid, { env: { DB: failing } })).status).toBe(503);
});

test('las métricas siguen las definiciones', () => {
  // Hoy = 2027-02-01. Instaladas: A ios (01-01, 01-08), B android (01-01, 01-14: día 13),
  // C ios (01-01, 01-15: día 14, no cuenta), D other (02-01, todavía sin 14 días).
  // E ios solo navegador (02-01). F ios navegador 01-20 e instalada 01-30.
  expect(metrics('2027-02-01')).toEqual({
    installs: 5, active_today: 1, active_7: 2, active_30: 5,
    returned_pct: 67, ios: 3, android: 1, other: 1, browser_only: 1,
  });
});

test('sin datos, las métricas dan cero y el regreso queda vacío', () => {
  expect(metrics('2027-02-01')).toMatchObject({ installs: 0, active_today: 0, returned_pct: null });
});
```

Ventanas: `active_7` es hoy y los 6 días anteriores; `active_30`, hoy y los 29 anteriores (desde 2027-01-03). Las activas cuentan solo días con `installed = 1`.

- [ ] **Step 4: Comprobar que fallan**

Run: `npx vitest run tests/unit/usageApi.test.ts`
Expected: FAIL, no existe `functions/api/usage`.

- [ ] **Step 5: Implementar `onRequestPost`**

Orden de controles: base presente (503), `Origin` igual al origen de `request.url` (403), cuerpo (400), guardar (503 si lanza). El orden importa: la Tarea 4 usa un `400` como prueba de que la base está conectada. UUID: `/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/`. Versión: `/^\d{1,4}\.\d{1,4}\.\d{1,4}$/`.

```sql
INSERT INTO usage (id, day, installed, platform, version) VALUES (?, ?, ?, ?, ?)
ON CONFLICT (id, day) DO UPDATE SET installed = max(installed, excluded.installed), version = excluded.version
```

- [ ] **Step 6: Escribir `metrics/queries.sql`**

Una sola consulta que devuelve una fila con las columnas de la prueba, en ese orden. El primer día de cada instalación es `min(day)` con `installed = 1`. `returned_pct` se redondea a entero y es `NULL` si ninguna cumplió 14 días.

- [ ] **Step 7: Verificar y confirmar**

Run: `npx vitest run tests/unit/usageApi.test.ts && npm run typecheck && npm run lint`
Expected: PASS, sin errores.

```bash
git add functions metrics tests/unit/usageApi.test.ts tsconfig.json package.json package-lock.json
git commit -m "feat: agregar la función que cuenta el uso diario"
```

---

### Task 2: Lógica del contador en la app

**Files:**
- Create: `src/core/usage/usage.ts`, `src/core/usage/index.ts`
- Modify: `src/app/bootstrap.ts`
- Test: `tests/unit/usage.test.ts` (entorno jsdom)

**Interfaces:**
- Consumes: `POST /api/usage` (Tarea 1); `createId()` de `@/core/id`; `isIos()`, `isStandalone()` de `@/core/pwa/platform`.
- Produces, desde `@/core/usage`:
  - `usageStore: StoreApi<{ available: boolean; enabled: boolean; noticePending: boolean }>`; inicial `{ available: false, enabled: true, noticePending: false }`
  - `startUsage(): void`: lee el estado, escucha `visibilitychange` y envía si el aviso ya se mostró
  - `usageNoticeShown(): void`: recuerda que se mostró y envía. No cambia `noticePending`, para que el aviso siga visible hasta cerrarlo
  - `closeUsageNotice(): void`: `noticePending: false`
  - `setUsageEnabled(enabled: boolean): void`

Estado en `localStorage`, clave `finalround.usage`: `{ noticed: boolean; enabled: boolean; id?: string; sent?: { day: string; installed: boolean } }`. Se lee de nuevo en cada operación, porque puede haber otra pestaña.

- [ ] **Step 1: Escribir las pruebas que fallan**

Cada prueba importa el módulo de cero (`vi.resetModules()`), limpia `localStorage` y simula `fetch` (204), la dirección, la fecha y `isStandalone`. `sent()` devuelve los cuerpos enviados; `saved()`, el JSON guardado; `reopen()` vuelve a importar y llama a `startUsage()`; `comeBack()` dispara `visibilitychange` con la página visible.

```ts
test('en otra dirección no hace nada', () => {
  at('localhost'); start();
  expect(usageStore.getState().available).toBe(false);
  usageNoticeShown();
  expect(sent()).toEqual([]);
});

test('no envía nada hasta mostrar el aviso', async () => {
  start();
  expect(usageStore.getState()).toEqual({ available: true, enabled: true, noticePending: true });
  expect(sent()).toEqual([]);
  usageNoticeShown();
  await flush();
  expect(sent()).toEqual([{ id: expect.stringMatching(/^[0-9a-f-]{36}$/), installed: false, platform: 'ios', version: __APP_VERSION__ }]);
});

test('el aviso no vuelve a aparecer', async () => {
  start(); usageNoticeShown(); await flush();
  await reopen();
  expect(usageStore.getState().noticePending).toBe(false);
});

test('envía una vez por día, también si queda abierta', async () => {
  start(); usageNoticeShown(); await flush();
  comeBack(); await flush();
  expect(sent()).toHaveLength(1);
  vi.setSystemTime('2027-01-11T00:01:00Z');
  comeBack(); await flush();
  expect(sent()).toHaveLength(2);
  expect(sent()[1]!.id).toBe(sent()[0]!.id);
});

test('envía otra vez si ese día pasa a instalada, y no al revés', async () => {
  start(); usageNoticeShown(); await flush();
  standalone(true); comeBack(); await flush();
  standalone(false); comeBack(); await flush();
  expect(sent().map(({ installed }) => installed)).toEqual([false, true]);
});

test.each([['sin conexión', () => Promise.reject(new TypeError())], ['503', () => Promise.resolve(new Response(null, { status: 503 }))], ['200 inesperado', () => Promise.resolve(new Response('<html>'))]])(
  'si falla (%s), prueba al volver', async (_, failure) => {
    fetchMock.mockImplementationOnce(failure);
    start(); usageNoticeShown(); await flush();
    comeBack(); await flush();
    expect(sent()).toHaveLength(2);
  });

test('apagarlo borra el número y encenderlo crea otro', async () => {
  start(); usageNoticeShown(); await flush();
  setUsageEnabled(false);
  expect(saved()).toEqual({ noticed: true, enabled: false });
  comeBack(); await flush();
  expect(sent()).toHaveLength(1);
  setUsageEnabled(true); await flush();
  expect(sent()[1]!.id).not.toBe(sent()[0]!.id);
});

test('apagarlo con un envío en curso no recupera el número', async () => {
  const pending = holdFetch();
  start(); usageNoticeShown();
  setUsageEnabled(false);
  pending.resolve(new Response(null, { status: 204 })); await flush();
  expect(saved()).toEqual({ noticed: true, enabled: false });
});

test('sin localStorage no cuenta ni avisa', () => {
  blockStorage(); start();
  expect(usageStore.getState().available).toBe(false);
});

test('un estado dañado se trata como nuevo', () => {
  localStorage.setItem('finalround.usage', '{'); start();
  expect(usageStore.getState().noticePending).toBe(true);
});
```

- [ ] **Step 2: Comprobar que fallan**

Run: `npx vitest run tests/unit/usage.test.ts`
Expected: FAIL, no existe `@/core/usage`.

- [ ] **Step 3: Implementar `src/core/usage`**

`available` exige la dirección correcta y poder **escribir** en `localStorage`. Solo `204` cuenta como enviado. Al terminar un envío se guarda `sent` únicamente si el `id` guardado sigue siendo el enviado. Mientras hay un envío en curso no empieza otro con el mismo `id`. Si `setUsageEnabled(true)` se llama con uno en curso del número viejo, el nuevo se envía igual. `setUsageEnabled` también marca `noticed: true` y cierra el aviso. `fetch('/api/usage', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body })`. Android: `/Android/.test(navigator.userAgent)`.

- [ ] **Step 4: Conectar en `bootstrap`**

En `bootstrap.ts`, junto a `scanCovers()`, dentro de `if (storageReady)`: `startUsage()`. Sin `await`: el arranque no espera a la red.

- [ ] **Step 5: Verificar y confirmar**

Run: `npx vitest run tests/unit/usage.test.ts tests/unit/architecture.test.ts && npm run typecheck && npm run lint`
Expected: PASS, sin errores.

```bash
git add src/core/usage src/app/bootstrap.ts tests/unit/usage.test.ts
git commit -m "feat: enviar un registro anónimo por día"
```

---

### Task 3: Aviso e interruptor

**Files:**
- Create: `src/app/UsageNotice.tsx`, `src/features/settings/components/UsageSection.tsx`, `e2e/usage.spec.ts`
- Modify: `src/app/AppShell.tsx` (antes de `<UpdateBanner />`), `src/features/settings/SettingsPage.tsx` (después de `<InstallSection />`), `src/core/i18n/locales/{es,en,ru}.ts`

**Interfaces:**
- Consumes: `usageStore`, `usageNoticeShown()`, `closeUsageNotice()`, `setUsageEnabled()` (Tarea 2).
- Produces: `UsageNotice()` y `UsageSection()`, sin props.

- [ ] **Step 1: Agregar los textos**, grupo `usage`

| Clave | es | en | ru |
|---|---|---|---|
| `notice` | FinalRound cuenta cuántas instalaciones se usan, con un número al azar. Nunca envía tu música, tu nombre ni tus entrenamientos. Podés apagarlo en Ajustes. | FinalRound counts how many installs are in use, with a random number. It never sends your music, your name or your workouts. You can turn it off in Settings. | FinalRound считает, сколько установок используется, по случайному номеру. Музыка, имя и тренировки никогда не отправляются. Это можно отключить в настройках. |
| `close` | Entendido | Got it | Понятно |
| `title` | Uso anónimo | Anonymous usage | Анонимная статистика |
| `toggle` | Contar esta instalación | Count this install | Учитывать эту установку |
| `body` | Una vez por día envía un número al azar, el tipo de dispositivo, la versión y si está instalada. Si lo apagás, se borra el número de este dispositivo. | Once a day it sends a random number, the device type, the version and whether the app is installed. Turning it off deletes the number from this device. | Раз в день отправляются случайный номер, тип устройства, версия и сведения о том, установлено ли приложение. При отключении номер удаляется с этого устройства. |

- [ ] **Step 2: Escribir `e2e/usage.spec.ts`, que falla**

`test.use({ serviceWorkers: 'block' })`. Con `context.route('**/*')` se sirve `dist/` en `https://finalround.pages.dev` (rutas sin archivo: `index.html`), se responde `204` a `/api/usage` guardando el cuerpo en `sent`, y se aborta todo lo demás: **la prueba nunca llega al sitio real**.

```ts
test('avisa una vez, cuenta, y se apaga en Ajustes', async ({ page }) => {
  await page.goto('https://finalround.pages.dev/');
  await expect(page.getByText('con un número al azar')).toBeVisible();
  await expect.poll(() => sent.length).toBe(1);
  await page.getByRole('button', { name: 'Entendido' }).click();
  await expect(page.getByText('con un número al azar')).toBeHidden();
  await page.reload();
  await expect(page.getByRole('main')).toBeVisible();
  await expect(page.getByText('con un número al azar')).toBeHidden();
  expect(sent).toHaveLength(1);

  await page.goto('https://finalround.pages.dev/settings');
  const toggle = page.getByRole('checkbox', { name: 'Contar esta instalación' });
  await expect(toggle).toBeChecked();
  await toggle.uncheck();
  await page.reload();
  await expect(toggle).not.toBeChecked();
  expect(sent).toHaveLength(1);
});

test('en otra dirección no hay aviso ni interruptor', async ({ page }) => {
  await page.goto('/settings');
  await expect(page.getByRole('heading', { name: 'Acerca de FinalRound' })).toBeVisible();
  await expect(page.getByText('Uso anónimo')).toHaveCount(0);
  await expect(page.getByText('con un número al azar')).toHaveCount(0);
});
```

Run: `npm run build && npx playwright test e2e/usage.spec.ts`
Expected: FAIL la primera, no aparece el aviso.

- [ ] **Step 3: Implementar los componentes**

`UsageNotice`: mismo formato que `UpdateBanner` (`role="status"`, botón `usage.close`). Devuelve `null` si `!noticePending`, `useSimulationActive()` o `useRoutineActive()`. El `useEffect` que llama a `usageNoticeShown()` va en un componente interno que solo se monta cuando el aviso se ve.
`UsageSection`: `SettingsSection` con un `<input type="checkbox">` nativo y `body` debajo. Devuelve `null` si `!available`.

- [ ] **Step 4: Verificar y confirmar**

Run: `npm run lint && npm test && npm run build && npm run e2e`
Expected: PASS todo. Mirar además el aviso a 390×844 en claro, oscuro y ruso: no tapa la navegación ni desborda.

```bash
git add src e2e/usage.spec.ts
git commit -m "feat: avisar del contador anónimo y permitir apagarlo"
```

---

### Task 4: Publicación y documentación

**Files:**
- Modify: `.github/workflows/ci.yml` (trabajo `publicar`), `README.md`, `docs/arquitectura.md`, `docs/limitaciones.md`, `docs/pruebas-dispositivos.md`, `package.json` y `package-lock.json` (versión `0.8.0`)

**Interfaces:**
- Consumes: `functions/` y las respuestas de la Tarea 1. La base se conecta con el nombre `DB`.

- [ ] **Step 1: Subir la función**

En `publicar`, antes de `download-artifact`: `actions/checkout@v7` con `persist-credentials: false` y `sparse-checkout: functions`. Wrangler sube la carpeta `functions` que está donde se ejecuta; el comando no cambia.

- [ ] **Step 2: Comprobar el contador después de publicar**

Paso final nuevo, después del que compara `index.html`. Envía `{}` y espera `400`: prueba que la función responde y que la base está conectada, sin guardar nada.

```yaml
      - name: Comprobar el contador de uso
        run: |
          for intento in {1..6}; do
            estado=$(curl -sS -o /dev/null -w '%{http_code}' --max-time 10 -X POST -H 'Origin: https://finalround.pages.dev' -H 'Content-Type: application/json' -d '{}' https://finalround.pages.dev/api/usage) || estado='sin respuesta'
            if [ "$estado" = 400 ]; then echo "El contador responde."; exit 0; fi
            sleep 10
          done
          echo "::error::La app se publicó, pero el contador respondió $estado. Con 503, falta conectar la base D1 con el nombre DB."
          exit 1
```

- [ ] **Step 3: Corregir la documentación**

- `README.md`: la línea 3 pasa a decir que no usa cuentas ni sube archivos, y que lo único que envía es el conteo anónimo. «Es un sitio estático, sin Functions» pasa a nombrar la única función. Sección nueva «Métricas de uso»: preparar la base (los pasos de abajo) y ver los números pegando `metrics/queries.sql` en la consola de D1. Publicar a mano se hace desde la raíz, para que suba `functions`.
- `docs/arquitectura.md`: corregir «No hay backend…» y agregar `core/usage`, con las alternativas y la razón de guardar el número fuera de la base.
- `docs/limitaciones.md`: los límites conocidos del diseño.
- `docs/pruebas-dispositivos.md`, sección 7: el aviso aparece una vez en la app instalada, y el interruptor se conserva al reabrir.

- [ ] **Step 4: Subir la versión**

Run: `npm version 0.8.0 --no-git-tag-version`

- [ ] **Step 5: Verificar y confirmar**

Run: `npm run lint && npm test && npm run build && npm run e2e`
Expected: PASS todo.

```bash
git add .github README.md docs package.json package-lock.json
git commit -m "docs: publicar y documentar el contador de uso (0.8.0)"
```

---

## Antes de unir a `main` (lo hace el dueño de la cuenta)

1. Cloudflare → D1 → crear la base `finalround-uso`.
2. En su consola, pegar y ejecutar `metrics/schema.sql`.
3. Workers & Pages → `finalround` → Settings → Bindings → Add → D1: nombre `DB`, base `finalround-uso`, en Production.

La conexión se aplica con la publicación siguiente, es decir, al unir la rama. Si falta, la app se publica y funciona igual, pero no cuenta y el último paso de Actions falla.

Después de publicar: abrir la app en el teléfono, cerrar el aviso y comprobar en D1 que apareció una fila.
