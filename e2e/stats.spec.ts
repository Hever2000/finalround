import { expect, test, type Page } from '@playwright/test';
import { audioTime, closeSummary, expectAdvancing, importFiles, newFolder, newPlaylist, wav } from './helpers';

let problems: string[];

test.beforeEach(({ page }) => {
  problems = [];
  page.on('pageerror', (error) => problems.push(error.message));
  page.on('console', (message) => {
    if (message.type() === 'error') problems.push(message.text());
  });
});

test.afterEach(() => {
  expect(problems).toEqual([]);
});

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const day = (page: Page) => page.getByTestId('day-detail');
const overall = (page: Page) => page.getByTestId('overall');
const slider = (page: Page, dance: string) => page.getByRole('slider', { name: `${dance}: ajustar tiempo` });
const time = (page: Page, dance: string) => page.getByTestId('dance-times').getByLabel(dance, { exact: true });

type Row = { id: string; day: string; source: string; totalSec: number; dances: Record<string, number>; folders: Record<string, { name: string; seconds: number }>; songs: Record<string, { plays: number }>; finals: number };

const readHistory = (page: Page) =>
  page.evaluate(
    () =>
      new Promise<Row[]>((resolve, reject) => {
        const open = indexedDB.open('finalround');
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
          const all = open.result.transaction('workouts').objectStore('workouts').getAll();
          all.onsuccess = () => {
            open.result.close();
            resolve(all.result as Row[]);
          };
        };
      }),
  );

/** Agrega práctica de otros días, como quedó guardada. */
const addHistory = (page: Page, rows: object[]) =>
  page.evaluate(
    (added) =>
      new Promise<void>((resolve, reject) => {
        const open = indexedDB.open('finalround');
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
          const transaction = open.result.transaction('workouts', 'readwrite');
          added.forEach((row) => transaction.objectStore('workouts').put(row));
          transaction.oncomplete = () => {
            open.result.close();
            resolve();
          };
        };
      }),
    rows,
  );

const pad = (value: number) => String(value).padStart(2, '0');
/** Un día del mes pasado: siempre existe y nunca es hoy. */
function lastMonth(date: number) {
  const now = new Date();
  const then = new Date(now.getFullYear(), now.getMonth() - 1, date, 18);
  return { startedAt: then.getTime(), day: `${then.getFullYear()}-${pad(then.getMonth() + 1)}-${pad(date)}` };
}

const pastRows = () => [
  {
    ...lastMonth(10), id: 'p1', source: 'routine', totalSec: 4500, dances: { samba: 2400, tango: 1500 }, finals: 2, routineName: 'Martes', completed: true,
    songs: { x: { title: 'Una canción con un nombre larguísimo que no entra en el renglón', plays: 7 }, y: { title: 'Otra', plays: 3 } },
  },
  { ...lastMonth(12), id: 'p2', source: 'library', totalSec: 600, dances: { slowFoxtrot: 600 }, finals: 0, routineName: null, completed: false, songs: { y: { title: 'Otra', plays: 1 } } },
];

test('la música cuenta sola: sin la pausa, con la app en otra pantalla, y sigue ahí al recargar', async ({ page }) => {
  await page.goto('/library');
  await button(page, 'Importar').click();
  await importFiles(page, [wav('Tema samba.wav', 90, 300)], 'Samba');
  await closeSummary(page);
  await page.goto('/training/stats');
  await expect(page.getByText('Todavía no hay práctica registrada')).toBeVisible();

  await page.getByRole('link', { name: 'Mi música' }).click();
  await page.getByRole('link', { name: /^Samba/ }).click();
  await button(page, 'Reproducir Tema samba').click();
  await expectAdvancing(page);
  // Con otra pantalla abierta sigue contando.
  await page.getByRole('link', { name: 'BPM' }).click();
  await expect.poll(() => audioTime(page), { timeout: 20_000 }).toBeGreaterThan(11);
  const player = page.getByRole('region', { name: 'Reproductor' });
  await player.getByRole('button', { name: 'Pausar' }).click();
  await expect(player.getByRole('button', { name: 'Reproducir' })).toBeVisible();
  const heard = await audioTime(page);
  await expect.poll(async () => (await readHistory(page)).length).toBe(1);
  await page.waitForTimeout(2500);
  const [row] = await readHistory(page);
  expect(row).toMatchObject({ source: 'library', dances: { samba: row!.totalSec }, finals: 0 });
  expect(Math.abs(row!.totalSec - heard)).toBeLessThanOrEqual(1);
  expect(Object.values(row!.songs).map(({ plays }) => plays)).toEqual([1]);

  // Al pasar a otra app, el sistema puede cerrar esta: se guarda en ese momento, sin esperar los 15 segundos.
  await player.getByRole('button', { name: 'Reproducir' }).click();
  await expect.poll(() => audioTime(page)).toBeGreaterThan(heard + 3);
  await page.evaluate(() => {
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await expect.poll(async () => (await readHistory(page))[0]!.totalSec).toBeGreaterThanOrEqual(Math.floor(heard + 2));
  await page.reload();
  const saved = await readHistory(page);
  expect(saved).toHaveLength(1);

  await page.goto('/training');
  await page.getByRole('link', { name: /^Estadísticas/ }).click();
  await expect(day(page)).toContainText('Samba');
  await expect(day(page)).toContainText(`${saved[0]!.totalSec} s`);
  // Las canciones van en las generales, no en el día.
  await expect(day(page)).not.toContainText('Tema samba');
  await expect(overall(page).getByRole('list', { name: 'Canciones más reproducidas' })).toContainText('Tema samba');
  await expect(page.locator('[data-trained]')).toHaveCount(1);
});

test('una final suma sus bailes sin los descansos, y se cuenta una vez', async ({ page }) => {
  await page.goto('/library');
  for (const [index, name] of ['Cha-Cha-Cha', 'Samba', 'Rumba', 'Paso Doble', 'Jive'].entries()) {
    await button(page, 'Importar').click();
    await importFiles(page, [wav(`Tema ${name}.wav`, name === 'Paso Doble' ? 5 : 12, 300 + index * 60)], name);
    await closeSummary(page);
  }
  await page.goto('/simulator');
  for (const [label, value] of [['Duración', '5'], ['Descanso entre bailes', '2']] as const) {
    await page.getByLabel(label, { exact: true }).fill(value);
    await page.getByLabel(label, { exact: true }).press('Enter');
    if (label === 'Duración') await button(page, 'Aplicar duración a todos').click();
  }
  await button(page, 'Elegir todas al azar').click();
  await button(page, 'Iniciar simulación').click();
  await expect(page.getByTestId('remaining')).toBeVisible({ timeout: 20_000 });
  // 25 segundos de música y 8 de descanso.
  await expect.poll(async () => (await readHistory(page))[0]?.finals, { timeout: 45_000 }).toBe(1);
  const rows = await readHistory(page);
  expect(rows).toHaveLength(1);
  expect(rows[0]).toMatchObject({ source: 'simulation' });
  expect(rows[0]!.totalSec).toBeGreaterThanOrEqual(24);
  expect(rows[0]!.totalSec).toBeLessThanOrEqual(26);
  expect(Object.keys(rows[0]!.dances)).toHaveLength(5);
});

test('el calendario muestra cada día, y las estadísticas todo junto, también sin conexión', async ({ page, context }) => {
  await page.goto('/training');
  await addHistory(page, pastRows());
  await page.goto('/training/stats');
  await expect(day(page)).toContainText('Ese día no hubo práctica.');
  await expect(button(page, 'Mes siguiente')).toBeDisabled();
  await button(page, 'Mes anterior').click();
  await expect(button(page, 'Mes anterior')).toBeDisabled();
  await expect(page.locator('[data-trained]')).toHaveText(['10', '12']);
  await page.locator('[data-trained]').first().click();
  await expect(day(page)).toContainText('1 h 15 min');
  await expect(day(page)).toContainText('40 min');
  await expect(day(page)).toContainText(/Finales realizadas\s*2/);
  await expect(day(page)).toContainText(/Entrenamientos completos\s*1/);
  await expect(day(page)).not.toContainText('Otra');

  await expect(overall(page)).toContainText('1 h 25 min');
  await expect(overall(page)).toContainText(/Días con práctica\s*2/);
  await expect(overall(page).getByRole('list', { name: 'Bailes más practicados' }).getByRole('listitem')).toContainText(['Samba', 'Tango', 'Slow Foxtrot']);
  await expect(overall(page).getByRole('list', { name: 'Canciones más reproducidas' }).getByRole('listitem')).toContainText([/larguísimo.*7 veces/, /Otra.*4 veces/]);
  // 2400 de 4500 segundos.
  await expect(overall(page)).toContainText(/53\s%/);

  await button(page, 'Borrar este día').click();
  await button(page, 'Eliminar').click();
  await expect(page.locator('[data-trained]')).toHaveText(['12']);
  await expect(overall(page)).toContainText('10 min');

  await page.evaluate(async () => void (await navigator.serviceWorker.ready));
  await context.setOffline(true);
  await page.goto('/training/history');
  await expect(page).toHaveURL('/training/stats');
  await expect(overall(page)).toContainText('10 min');
});

test('mover el tiempo de un baile se lo saca a los otros, sin tocar calentamiento ni finales', async ({ page }) => {
  await page.goto('/training');
  await expect(page.getByRole('main').getByRole('listitem')).toHaveText([/^Entrenamiento completo/, /^Finales/, /^Estadísticas/]);
  const heights = await page.getByRole('main').getByRole('listitem').evaluateAll((cards) => cards.map((card) => Math.round(card.getBoundingClientRect().height)));
  expect(new Set(heights).size).toBe(1);
  await page.getByRole('link', { name: /^Entrenamiento completo/ }).click();
  await button(page, 'Crear rutina').click();
  for (let step = 0; step < 2; step += 1) await button(page, 'Duración total: menos').click();
  await page.getByRole('button', { name: /^Samba: / }).click();
  await page.getByRole('button', { name: /^Cha-Cha-Cha: / }).click();
  // 30 minutos: 15 y 15. Samba a 20 deja Cha-Cha-Cha en 10.
  await expect(time(page, 'Samba')).toHaveValue('15:00');
  await expect(time(page, 'Cha-Cha-Cha')).toHaveValue('15:00');
  await slider(page, 'Samba').fill('1200');
  await expect(time(page, 'Samba')).toHaveValue('20:00');
  await expect(time(page, 'Cha-Cha-Cha')).toHaveValue('10:00');
  // De a un minuto, con el botón.
  await button(page, 'Cha-Cha-Cha: más').click();
  await expect(time(page, 'Samba')).toHaveValue('19:00');

  // Con el dedo hasta el tope: el otro queda en el mínimo, nunca en cero.
  const box = (await slider(page, 'Samba').boundingBox())!;
  expect(box.height).toBeGreaterThanOrEqual(40);
  await page.mouse.move(box.x + box.width * 0.64, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width + 40, box.y + box.height / 2, { steps: 10 });
  await page.mouse.up();
  await expect(time(page, 'Samba')).toHaveValue('29:00');
  await expect(time(page, 'Cha-Cha-Cha')).toHaveValue('1:00');

  // El calentamiento sale del tiempo de baile, y mover un baile no lo cambia.
  await page.getByLabel('Calentamiento').check();
  await expect(page.getByLabel('Duración', { exact: true })).toHaveValue('5:00');
  await page.getByRole('group', { name: 'Cantidad de finales' }).getByRole('button', { name: '1' }).click();
  const balance = page.getByTestId('routine-balance');
  const finals = /Finales(\d+:\d\d)/.exec(await balance.innerText().then((text) => text.replaceAll(/\s/g, '')))![1]!;
  await slider(page, 'Cha-Cha-Cha').fill('300');
  await expect(time(page, 'Cha-Cha-Cha')).toHaveValue('5:00');
  await expect(page.getByLabel('Duración', { exact: true })).toHaveValue('5:00');
  await expect(balance).toContainText(finals);
  await button(page, 'Repartir por igual').click();
  const equal = await time(page, 'Samba').inputValue();
  await expect(time(page, 'Cha-Cha-Cha')).toHaveValue(equal);
});

const split = (scope: ReturnType<typeof overall>) => scope.getByRole('list', { name: 'Reparto del tiempo' });
const groupRow = (scope: ReturnType<typeof overall>, name: string) => split(scope).locator(':scope > li').filter({ hasText: name });
/** Suena hasta sumar `seconds` más, y pausa. */
async function listenFor(page: Page, seconds: number) {
  const player = page.getByRole('region', { name: 'Reproductor' });
  const start = await audioTime(page);
  await expect.poll(() => audioTime(page), { timeout: 20_000 }).toBeGreaterThan(start + seconds);
  await player.getByRole('button', { name: 'Pausar' }).click();
  await expect(player.getByRole('button', { name: 'Reproducir' })).toBeVisible();
}

test('cada reproducción suma a la carpeta de donde salió, también desde la búsqueda y al recargar', async ({ page }) => {
  await page.goto('/library');
  await newFolder(page, 'Tango');
  await newPlaylist(page, 'Tango', 'Milongas');
  await newFolder(page, 'Shows');
  await newPlaylist(page, 'Shows', 'Gala');
  await button(page, 'Importar').click();
  await page.getByLabel('Playlist', { exact: true }).selectOption({ label: 'Milongas' });
  await importFiles(page, [wav('Poema.wav', 90, 300)]);
  await closeSummary(page);
  await button(page, 'Importar').click();
  await page.getByLabel('Playlist', { exact: true }).selectOption({ label: 'Gala' });
  await importFiles(page, [wav('Tema samba.wav', 90, 400)], 'Samba');
  await closeSummary(page);

  // Desde la playlist, y siguiendo después de recargar.
  await page.getByRole('link', { name: 'Milongas 1' }).click();
  await button(page, 'Reproducir').click();
  await listenFor(page, 3);
  await page.reload();
  await page.getByRole('region', { name: 'Reproductor' }).getByRole('button', { name: 'Reproducir' }).click();
  await listenFor(page, 3);
  // Desde la búsqueda: está en una sola carpeta.
  await page.goto('/library');
  await page.getByLabel('Buscar por título, artista o álbum').fill('Poema');
  await button(page, 'Reproducir Poema').click();
  await listenFor(page, 3);
  // Una Samba desde una carpeta propia, y otra vez desde su baile.
  await page.goto('/library');
  await page.getByRole('link', { name: 'Gala 1' }).click();
  await button(page, 'Reproducir Tema samba').click();
  await listenFor(page, 4);
  await page.goto('/library/dance/samba');
  await button(page, 'Reproducir Tema samba').click();
  await listenFor(page, 2);

  await expect.poll(async () => (await readHistory(page)).reduce((sum, row) => sum + row.totalSec, 0)).toBeGreaterThan(13);
  const rows = await readHistory(page);
  const seconds = (name: string) => rows.flatMap(({ folders }) => Object.values(folders)).reduce((sum, folder) => sum + (folder.name === name ? folder.seconds : 0), 0);
  expect(seconds('Tango')).toBeGreaterThanOrEqual(9);
  expect(seconds('Shows')).toBeGreaterThanOrEqual(4);
  expect(rows.reduce((sum, { dances }) => sum + (dances.samba ?? 0), 0)).toBeGreaterThanOrEqual(6);
  expect(rows.some(({ dances }) => dances.tango)).toBe(false);

  await page.goto('/training/stats');
  for (const scope of [day(page), overall(page)]) {
    await expect(split(scope).locator(':scope > li')).toHaveText([/^Latin/, /^Tango/, /^Shows/]);
    const percents = (await split(scope).innerText()).match(/\d+(?=\s%)/g)!.map(Number);
    expect(percents).toHaveLength(3);
    expect(percents.reduce((sum, value) => sum + value, 0)).toBe(100);
    await expect(groupRow(scope, 'Tango')).toContainText(`${seconds('Tango')} s`);
    await expect(groupRow(scope, 'Tango').getByText('Milongas')).toBeHidden();
    await groupRow(scope, 'Tango').locator('summary').click();
    await expect(groupRow(scope, 'Tango').getByRole('list', { name: 'Tango' }).getByRole('listitem')).toHaveText([`Milongas${seconds('Tango')} s`]);
  }

  // Renombrar cambia el nombre en lo ya practicado; eliminar no borra nada.
  await page.goto('/library');
  await page.getByRole('region', { name: 'Shows' }).getByRole('link', { name: 'Shows' }).click();
  await button(page, 'Opciones de la carpeta').click();
  await button(page, 'Cambiar nombre').click();
  await page.getByLabel('Nombre', { exact: true }).fill('Coreografías');
  await button(page, 'Guardar').click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Coreografías');
  await page.goto('/library');
  await page.getByRole('region', { name: 'Tango' }).getByRole('link', { name: 'Tango' }).click();
  await button(page, 'Opciones de la carpeta').click();
  await button(page, 'Eliminar carpeta').click();
  await button(page, 'Eliminar').click();
  await expect(page).toHaveURL('/library');
  await page.goto('/training/stats');
  await expect(split(overall(page)).locator(':scope > li')).toHaveText([/^Latin/, /^Tango/, /^Coreografías/]);
});

const folderTime = (name: string, seconds: number, playlists: Record<string, number>) => ({
  name, seconds, dances: {}, playlists: Object.fromEntries(Object.entries(playlists).map(([list, value]) => [list, { name: list, seconds: value }])),
});

test('el reparto con muchas carpetas se lee en el teléfono, en los dos temas', async ({ page }) => {
  await page.goto('/training');
  await addHistory(page, [
    ...pastRows(),
    {
      ...lastMonth(10), id: 'p3', source: 'library', totalSec: 6000, dances: {}, finals: 0, routineName: null, completed: false, songs: {},
      folders: {
        f1: folderTime('Tango salón y milonga traspié para el metropolitano', 3300, { 'Clásicos de la guardia vieja y algo más': 2100, Milongas: 900 }),
        f2: folderTime('Bachata', 1500, { Básicos: 1500 }),
        f3: folderTime('Hip-Hop', 400, { Batallas: 400 }),
      },
    },
  ]);
  for (const [language, theme] of [['es', 'dark'], ['en', 'light'], ['ru', 'light']] as const) {
    await page.goto('/settings');
    await page.locator('select').filter({ has: page.locator('option[value="ru"]') }).selectOption(language);
    await expect(page.locator('html')).toHaveAttribute('lang', language);
    await page.locator('select').filter({ has: page.locator('option[value="light"]') }).selectOption(theme);
    await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
    await page.goto('/training/stats');
    await page.locator('section').first().getByRole('button').first().click();
    await page.locator('[data-trained]').first().click();
    for (const scope of [day(page), overall(page)]) {
      await expect(scope.locator('details')).toHaveCount(3);
      await scope.locator('summary').first().click();
      await expect(scope.locator('details').first().getByRole('listitem')).toHaveCount(3);
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), language).toBeLessThanOrEqual(0);
    if (process.env.STATS_SHOTS) await page.screenshot({ path: `${process.env.STATS_SHOTS}/stats-${language}-${theme}.png`, animations: 'disabled', fullPage: true });
  }
});

test('las estadísticas y el reparto entran en 320 px, en los tres idiomas', async ({ page }) => {
  await page.goto('/training/full');
  await addHistory(page, pastRows());
  await button(page, 'Crear rutina').click();
  for (const name of ['Samba', 'Paso Doble', 'Slow Foxtrot']) await page.getByRole('button', { name: new RegExp(`^${name}: `) }).click();
  await page.setViewportSize({ width: 320, height: 568 });
  for (const language of ['es', 'en', 'ru'] as const) {
    await page.goto('/settings');
    await page.locator('select').filter({ has: page.locator('option[value="ru"]') }).selectOption(language);
    await expect(page.locator('html')).toHaveAttribute('lang', language);
    for (const path of ['/training/setup', '/training/stats']) {
      await page.goto(path);
      await expect(page.getByTestId(path === '/training/stats' ? 'overall' : 'dance-times')).toBeVisible();
      if (path === '/training/stats') {
        await page.locator('section').first().getByRole('button').first().click();
        await page.locator('[data-trained]').first().click();
      }
      const over = await page.evaluate(() => {
        const elements = [...document.querySelectorAll('main *')].filter((element) => !element.closest('.sr-only'));
        return Math.max(document.documentElement.scrollWidth, ...elements.map((element) => element.getBoundingClientRect().right)) - innerWidth;
      });
      expect.soft(over, `${language} ${path}`).toBeLessThanOrEqual(0);
    }
  }
});
