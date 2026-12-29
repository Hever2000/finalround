import { expect, test, type Page } from '@playwright/test';
import { audioPaused, audioTime, closeSummary, expectAdvancing, importFiles, newFolder, newPlaylist, wav } from './helpers';

type Skewed = typeof globalThis & { skewMs: number };

let problems: string[];

test.beforeEach(async ({ page }) => {
  problems = [];
  // Siempre empieza al mediodía: cerca de las 00:00, al adelantar el reloj la práctica quedaría repartida en dos días.
  const toNoon = new Date().setHours(12, 0, 0, 0) - Date.now();
  // Deja adelantar el reloj: los ritmos se miden con él, no con el audio.
  await page.addInitScript((offsetMs) => {
    const now = Date.now.bind(Date);
    (globalThis as Skewed).skewMs = 0;
    Date.now = () => now() + offsetMs + (globalThis as Skewed).skewMs;
    globalThis.Date = new Proxy(Date, {
      construct: (target, args) => Reflect.construct(target, args.length > 0 ? args : [now() + offsetMs]),
    });
  }, toNoon);
  page.on('pageerror', (error) => problems.push(error.message));
  page.on('console', (message) => {
    if (message.type() === 'error') problems.push(message.text());
  });
});

test.afterEach(() => {
  expect(problems).toEqual([]);
});

const button = (page: Page, name: string | RegExp) => page.getByRole('button', { name, exact: true });
const heading = (page: Page) => page.getByRole('heading', { level: 1 });
const dialog = (page: Page) => page.getByRole('dialog');
const dance = (page: Page, name: string) => page.getByRole('button', { name: new RegExp(`^${name}: `) });
const blocks = (page: Page) => page.getByRole('region', { name: 'Actividades' }).getByRole('listitem');
const row = (page: Page, id: string) => page.getByTestId(`block-${id}`);

const LATIN = ['Cha-Cha-Cha', 'Samba', 'Rumba', 'Paso Doble', 'Jive'];

async function addSongs(page: Page, danceName: string, files: ReturnType<typeof wav>[]) {
  await button(page, 'Importar').click();
  await importFiles(page, files, danceName);
  await closeSummary(page);
}

/**
 * Dos sambas y una canción de cada uno de los demás bailes de Latin, de dos minutos.
 * Un tono no tiene Highlights: en una final, el Paso Doble dura 1:30, o lo que dure si es más corto.
 */
async function seed(page: Page, pasoSec = 120) {
  await page.goto('/library');
  for (const [index, name] of LATIN.entries()) {
    const files = [wav(`Tema ${name}.wav`, name === 'Paso Doble' ? pasoSec : 120, 300 + index * 50)];
    if (name === 'Samba') files.push(wav('Otra samba.wav', 120, 700));
    await addSongs(page, name, files);
  }
}

async function setTime(page: Page, label: string, value: string) {
  const field = page.getByRole('textbox', { name: label, exact: true });
  await field.fill(value);
  await field.press('Enter');
}

async function configureFinal(page: Page, duration: string, rest: string) {
  await page.goto('/simulator');
  await setTime(page, 'Duración', duration);
  await button(page, 'Aplicar duración a todos').click();
  await setTime(page, 'Descanso entre bailes', rest);
  await button(page, 'Elegir todas al azar').click();
  await expect(button(page, 'Iniciar simulación')).toBeEnabled();
}

/** Las rutinas están en "Entrenamiento completo", dentro de Entrenar. */
async function openTraining(page: Page) {
  await page.getByRole('link', { name: 'Entrenar' }).click();
  await page.getByRole('link', { name: /^Entrenamiento completo/ }).click();
}

async function newRoutine(page: Page) {
  await openTraining(page);
  await button(page, 'Crear rutina').click();
  await expect(heading(page)).toHaveText('Armar rutina');
}

const setTotal = async (page: Page, minutes: number) => {
  const total = page.getByTestId('routine-total');
  for (let now = parseInt(await total.innerText(), 10); now !== minutes; now += now < minutes ? 15 : -15) {
    await button(page, now < minutes ? 'Duración total: más' : 'Duración total: menos').click();
  }
  await expect(total).toHaveText(`${minutes} min`);
};

async function startRoutine(page: Page) {
  await button(page, 'Comenzar').click();
  await expect(page.getByTestId('remaining')).toBeVisible({ timeout: 30_000 });
}

/** Como si hubiera sonado: avanzan el audio real y el reloj. */
const passTime = (page: Page, seconds: number) =>
  page.evaluate((amount) => {
    (globalThis as Skewed).skewMs += amount * 1000;
    document.querySelector('audio')!.currentTime += amount * document.querySelector('audio')!.playbackRate;
  }, seconds);

/** Lleva el audio real casi hasta el final: el paso siguiente lo da el navegador con su `ended`. */
const nearEnd = async (page: Page) =>
  passTime(page, await page.evaluate(() => {
    const audio = document.querySelector('audio')!;
    return (audio.duration - audio.currentTime) / audio.playbackRate - 0.6;
  }));
const source = (page: Page) => page.evaluate(() => document.querySelector('audio')!.src);

/** Deja terminar lo que suena y espera a que arranque solo lo siguiente. */
async function letItEnd(page: Page) {
  const before = await source(page);
  await nearEnd(page);
  await expect.poll(() => source(page), { timeout: 10_000 }).not.toBe(before);
}

const tempParts = (page: Page) =>
  page.evaluate(
    () =>
      new Promise<number>((resolve, reject) => {
        const open = indexedDB.open('finalround');
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
          const count = open.result.transaction('renderParts').objectStore('renderParts').count();
          count.onsuccess = () => {
            open.result.close();
            resolve(count.result);
          };
        };
      }),
  );

/** Cuánto se sale del ancho lo que más se sale. */
const overflow = (page: Page) =>
  page.evaluate(() => {
    const elements = [...document.querySelectorAll('main *, .mini-bar *, dialog[open] *')].filter((element) => !element.closest('.sr-only'));
    return Math.max(document.documentElement.scrollWidth, ...elements.map((element) => element.getBoundingClientRect().right)) - innerWidth;
  });

test('reparte 60 minutos en 25, 25 y 10, deja editar y ordenar, y la rutina guardada se vuelve a abrir igual', async ({ page }) => {
  await seed(page, 80);
  // 4 bailes de 2:00, el Paso Doble de 1:20 y 4 descansos de 10 s: diez minutos justos.
  await configureFinal(page, '2:00', '10');
  await expect(page.getByTestId('total-time')).toHaveText('10:00');
  await newRoutine(page);
  await expect(button(page, 'Generar rutina')).toBeDisabled();
  await setTotal(page, 60);
  await dance(page, 'Samba').click();
  await dance(page, 'Cha-Cha-Cha').click();
  await page.getByRole('group', { name: 'Cantidad de finales' }).getByRole('button', { name: '1' }).click();
  await expect(page.getByTestId('routine-balance')).toContainText('Finales10:00');
  await expect(page.getByTestId('routine-balance')).toContainText('Cada ritmo25:00');
  await button(page, 'Generar rutina').click();

  await expect(blocks(page)).toHaveCount(3);
  await expect(row(page, 'samba')).toContainText('25:00');
  await expect(row(page, 'chaChaCha')).toContainText('Empieza en 25:00');
  await expect(row(page, 'final-1')).toContainText('10:00');
  await expect(page.getByTestId('routine-used')).toHaveText('1:00:00');
  await expect(button(page, 'Comenzar')).toBeEnabled();

  // Lo que gana uno lo cede el otro; la final no cambia. Un número solo son minutos.
  await row(page, 'samba').getByRole('button', { name: /25:00/ }).click();
  await setTime(page, 'Samba', '30');
  await page.keyboard.press('Escape');
  await expect(row(page, 'chaChaCha')).toContainText('20:00');
  await row(page, 'chaChaCha').getByRole('button', { name: /20:00/ }).click();
  await setTime(page, 'Cha-Cha-Cha', '18:30');
  await page.keyboard.press('Escape');
  await expect(row(page, 'samba')).toContainText('31:30');
  await expect(row(page, 'final-1')).toContainText('10:00');
  await expect(page.getByTestId('routine-used')).toHaveText('1:00:00');
  await expect(button(page, 'Comenzar')).toBeEnabled();

  // La final, después de Samba.
  await row(page, 'final-1').getByRole('button', { name: /10:00/ }).click();
  await page.getByLabel('Ubicación').selectOption({ label: 'Después de Samba' });
  await page.keyboard.press('Escape');
  await expect(blocks(page)).toContainText(['Samba', 'Final', 'Cha-Cha-Cha']);

  // Con el teclado.
  await button(page, 'Mover Cha-Cha-Cha').focus();
  await page.keyboard.press('Space');
  await expect(page.getByText(/Cha-Cha-Cha: (tomada|posición)/)).toBeAttached();
  await page.waitForTimeout(150);
  await page.keyboard.press('ArrowUp');
  await expect(page.getByText('Cha-Cha-Cha: posición 2 de 3.')).toBeAttached();
  await page.keyboard.press('Space');
  await expect(blocks(page)).toContainText(['Samba', 'Cha-Cha-Cha', 'Final']);
  // Arrastrando.
  const from = (await button(page, 'Mover Cha-Cha-Cha').boundingBox())!;
  const to = (await button(page, 'Mover Samba').boundingBox())!;
  await page.mouse.move(from.x + 22, from.y + 22);
  await page.mouse.down();
  await page.mouse.move(from.x + 22, from.y, { steps: 4 });
  await page.mouse.move(to.x + 22, to.y + 10, { steps: 8 });
  await page.mouse.up();
  await expect(blocks(page)).toContainText(['Cha-Cha-Cha', 'Samba', 'Final']);
  // dnd-kit descarta los clics de los 50 ms que siguen a un arrastre.
  await page.waitForTimeout(100);
  // Ordenar no cambia los tiempos.
  await expect(row(page, 'chaChaCha')).toContainText('18:30');

  await button(page, 'Guardar rutina').click();
  await page.getByLabel('Nombre', { exact: true }).fill('Martes');
  await button(page, 'Guardar').click();
  await expect(heading(page)).toHaveText('Martes');
  await expect(page.getByText('60 min', { exact: true })).toBeVisible();

  // Lo que se cambia queda pendiente hasta guardarlo.
  await row(page, 'samba').getByRole('button', { name: /31:30/ }).click();
  await button(page, 'Quitar ritmo').click();
  await expect(page.getByText('Con cambios sin guardar')).toBeVisible();
  await page.reload();
  await expect(blocks(page)).toHaveCount(2);
  await expect(page.getByText('Con cambios sin guardar')).toBeVisible();
  await page.getByRole('link', { name: 'Volver' }).click();
  await expect(page.getByRole('link', { name: /Seguir con la rutina sin guardar/ })).toContainText('Martes');
  await button(page, /^Martes/).click();
  await expect(dialog(page)).toContainText('¿Descartar la rutina sin guardar?');
  await button(page, 'Descartar').click();
  await expect(blocks(page)).toContainText(['Cha-Cha-Cha', 'Samba', 'Final']);
  await expect(row(page, 'samba')).toContainText('31:30');
  await expect(row(page, 'chaChaCha')).toContainText('18:30');
  await button(page, 'Repartir por igual').click();
  await expect(row(page, 'samba')).toContainText('25:00');
  await button(page, 'Guardar cambios').click();
  await expect(page.getByText('Con cambios sin guardar')).toHaveCount(0);

  await page.getByRole('link', { name: 'Volver' }).click();
  await expect(page.getByRole('link', { name: /Seguir con la rutina/ })).toHaveCount(0);
  await button(page, 'Más acciones para Martes').click();
  await button(page, 'Cambiar nombre').click();
  await page.getByLabel('Nombre', { exact: true }).fill('Jueves');
  await button(page, 'Guardar').click();
  await button(page, 'Más acciones para Jueves').click();
  await button(page, 'Eliminar rutina').click();
  await button(page, 'Eliminar').click();
  await expect(page.getByText('Las que guardes quedan acá, listas para repetir.')).toBeVisible();
});

test('avisa lo que falta: tiempo de más, ritmos y calentamiento sin canciones, y una final incompleta', async ({ page }) => {
  await page.goto('/library');
  await addSongs(page, 'Samba', [wav('Tema samba.wav', 30, 300)]);
  await newRoutine(page);
  await setTotal(page, 15);
  await expect(button(page, 'Duración total: menos')).toBeDisabled();
  await dance(page, 'Samba').click();
  await page.getByRole('group', { name: 'Cantidad de finales' }).getByRole('button', { name: '2' }).click();
  // Dos finales de 8:10 y el mínimo de un ritmo no entran en 15 minutos.
  await expect(page.getByRole('alert')).toContainText('Te pasaste por 2:20');
  await expect(button(page, 'Generar rutina')).toBeDisabled();
  await page.getByRole('group', { name: 'Cantidad de finales' }).getByRole('button', { name: '1' }).click();
  await expect(page.getByTestId('routine-balance')).toContainText('Cada ritmo6:50');
  await dance(page, 'Tango').click();
  await expect(page.getByText('Tango no tiene canciones. Importá alguna o quitá el ritmo.')).toBeVisible();
  await page.getByLabel('Calentamiento').check();
  await setTime(page, 'Duración', '2');
  await expect(page.getByText('Elegí al menos una canción para el calentamiento.')).toBeVisible();
  await button(page, 'Generar rutina').click();
  const alert = page.getByRole('alert');
  await expect(alert).toContainText('Tango no tiene canciones');
  await expect(alert).toContainText('Elegí al menos una canción para el calentamiento');
  await expect(alert).toContainText('Final: falta elegir 5 canciones.');
  await expect(button(page, 'Comenzar')).toBeDisabled();

  // Cada problema se resuelve desde su actividad.
  await row(page, 'warmup').getByRole('button', { name: /2:00/ }).click();
  await button(page, 'Agregar canciones').click();
  await dialog(page).last().getByLabel(/Tema samba/).check();
  await button(page, 'Agregar 1 canción').click();
  await expect(button(page, 'Quitar Tema samba')).toBeVisible();
  await page.keyboard.press('Escape');
  await row(page, 'tango').getByRole('button', { name: /Tango/ }).last().click();
  await button(page, 'Quitar ritmo').click();
  await expect(alert).toHaveText('Final: falta elegir 5 canciones.');

  // Al completarla en el simulador y volver, la rutina ya la toma.
  await row(page, 'final-1').getByRole('button', { name: /Final/ }).last().click();
  await button(page, 'Elegirlas todas en Finales').click();
  await expect(heading(page)).toHaveText('Finales');
  for (const [index, name] of LATIN.filter((other) => other !== 'Samba').entries()) {
    await button(page, `${name}: importar canciones`).click();
    await importFiles(page, [wav(`Tema ${name}.wav`, 12, 400 + index * 50)]);
    await closeSummary(page);
  }
  await button(page, 'Elegir todas al azar').click();
  await page.getByRole('link', { name: 'Volver' }).click();
  await expect(heading(page)).toHaveText('Rutina nueva');
  await expect(alert).toHaveCount(0);
  await expect(button(page, 'Comenzar')).toBeEnabled();
});

test('una rutina entera pasa sola de una actividad a la otra y queda en las estadísticas', async ({ page }) => {
  test.setTimeout(120_000);
  await seed(page);
  // La cola de la biblioteca tiene que sobrevivir.
  await page.getByRole('link', { name: /^Jive/ }).click();
  await button(page, 'Reproducir Tema Jive').click();
  await expectAdvancing(page);
  await configureFinal(page, '5', '2');
  await newRoutine(page);
  await setTotal(page, 15);
  await dance(page, 'Samba').click();
  await dance(page, 'Rumba').click();
  await page.getByRole('group', { name: 'Cantidad de finales' }).getByRole('button', { name: '1' }).click();
  await page.getByRole('button', { name: /^Final · Latin/ }).click();
  await page.getByLabel('Ubicación').selectOption({ label: 'Después de Samba' });
  await page.keyboard.press('Escape');
  await page.getByLabel('Calentamiento').check();
  await setTime(page, 'Duración', '1');
  await button(page, 'Agregar canciones').click();
  await dialog(page).getByLabel(/Tema Paso Doble/).check();
  await button(page, 'Agregar 1 canción').click();
  await button(page, 'Generar rutina').click();
  // 15:00 menos 1:00 y 1:58: 12:02 entre dos.
  await expect(blocks(page)).toContainText(['Calentamiento', 'Samba', 'Final', 'Rumba']);
  await expect(row(page, 'samba')).toContainText('6:01');
  await expect(row(page, 'rumba')).toContainText('6:01');
  await startRoutine(page);

  await expect(heading(page)).toHaveText('Calentamiento');
  await expect(page.getByText('Actividad 1 de 4')).toBeVisible();
  await expect(page.getByText('Tema Paso Doble')).toBeVisible();
  await expect(page.getByTestId('remaining')).toHaveText(/^(1:00|0:5\d)$/);
  // En pausa la música se detiene, pero el tiempo sigue.
  await expectAdvancing(page);
  await button(page, 'Pausar').click();
  // El texto se actualiza con el evento `pause`, que llega después del toque.
  await expect(button(page, 'Reanudar')).toBeVisible();
  expect(await audioPaused(page)).toBe(true);
  await expect(page.getByText('El tiempo sigue corriendo')).toBeVisible();
  const [frozen, left] = [await audioTime(page), await page.getByTestId('remaining').innerText()];
  await page.waitForTimeout(1200);
  expect(await audioTime(page)).toBe(frozen);
  await expect(page.getByTestId('remaining')).not.toHaveText(left);
  await button(page, 'Reanudar').click();
  await expectAdvancing(page);
  expect(await audioTime(page)).toBeGreaterThan(frozen);

  // Calentamiento → Samba, sin tocar nada.
  await letItEnd(page);
  await expect(heading(page)).toHaveText('Samba');
  await expectAdvancing(page);
  await expect(page.getByTestId('remaining')).toHaveText(/^(6:0[01]|5:5\d)$/);
  // Canción → canción: con dos sambas, no se repite la que acaba de sonar.
  const title = () => page.evaluate(() => navigator.mediaSession.metadata?.title);
  for (let song = 0; song < 3; song += 1) {
    const before = await title();
    await letItEnd(page);
    await expectAdvancing(page);
    expect(await title()).not.toBe(before);
    await expect(heading(page)).toHaveText('Samba');
  }
  // La cuarta es la cortada. Samba → final.
  await letItEnd(page);
  await expect(heading(page)).toHaveText('Cha-Cha-Cha');
  await expect(page.getByText(/Final · Baile 1 de 5/)).toBeVisible();
  await expect(page.getByTestId('remaining')).toHaveText(/^1:5[5-8]$/);
  await expect(heading(page)).toHaveText('Descanso', { timeout: 10_000 });
  await expect(page.getByText('Sigue: Samba')).toBeVisible();
  await expect(heading(page)).toHaveText('Samba', { timeout: 10_000 });

  // Final → Rumba, con la app en otra pantalla.
  await page.getByRole('link', { name: 'Mi música' }).click();
  const bar = page.getByRole('region', { name: 'Rutina en curso' });
  await expect(bar).toContainText('Final');
  await expect(page.getByRole('region', { name: 'Reproductor' })).toHaveCount(0);
  await letItEnd(page);
  await expect(bar).toContainText('Rumba');
  await expectAdvancing(page);
  await bar.getByRole('link').click();
  await expect(page.getByText('Es la última actividad')).toBeVisible();

  await passTime(page, 20);
  // Mientras tanto ya figura en las estadísticas, pero no se puede borrar: se sigue escribiendo.
  await page.getByRole('link', { name: 'Entrenar' }).click();
  await page.getByRole('link', { name: /^Estadísticas/ }).click();
  await expect(page.getByTestId('day-detail')).toContainText('Rumba', { timeout: 25_000 });
  await expect(button(page, 'Borrar este día')).toHaveCount(0);
  await bar.getByRole('link').click();
  for (let song = 0; song < 3; song += 1) await letItEnd(page);
  await nearEnd(page);
  await expect(heading(page)).toHaveText('Rutina completa', { timeout: 10_000 });
  await expect(page.getByText('Quedó guardado en Estadísticas.')).toBeVisible();
  await expect(page.getByText('1 final completa')).toBeVisible();
  await expect.poll(() => tempParts(page)).toBe(0);

  await button(page, 'Listo').click();
  await expect(page).toHaveURL('/training');
  const player = page.getByRole('region', { name: 'Reproductor' });
  await expect(player).toContainText('Tema Jive');
  expect(await audioPaused(page)).toBe(true);
  await player.getByRole('button', { name: 'Reproducir' }).click();
  await expectAdvancing(page);

  await page.goto('/training/stats');
  const day = page.getByTestId('day-detail');
  await expect(day).toContainText('Rumba');
  await expect(day).toContainText('Samba');
  await expect(day).toContainText(/Finales realizadas\s*1/);
  await expect(day).toContainText(/Entrenamientos completos\s*1/);
  // Sonó todo, menos los descansos y la pausa.
  const [, amount, unit] = /(\d+) (s|min)/.exec(await day.innerText())!;
  const heard = Number(amount) * (unit === 's' ? 1 : 60);
  expect(heard).toBeGreaterThanOrEqual(13 * 60);
  expect(heard).toBeLessThanOrEqual(15 * 60);
  await button(page, 'Borrar este día').click();
  await button(page, 'Eliminar').click();
  await expect(page.getByText('Todavía no hay práctica registrada')).toBeVisible();
});

test('saltar, volver al comienzo, terminar antes y no mezclarse con una final suelta', async ({ page }) => {
  await seed(page);
  await configureFinal(page, '5', '2');
  await newRoutine(page);
  await setTotal(page, 15);
  await dance(page, 'Samba').click();
  await dance(page, 'Rumba').click();
  await button(page, 'Generar rutina').click();
  await startRoutine(page);
  await expect(heading(page)).toHaveText('Samba');
  await expectAdvancing(page);
  await letItEnd(page);
  await button(page, 'Pausar').click();
  await button(page, 'Volver al comienzo de la actividad').click();
  await expect(page.getByTestId('remaining')).toHaveText(/^7:(30|2\d)$/);
  expect(await audioPaused(page)).toBe(true);

  // Durante una rutina no se puede empezar una final ni usar el reproductor.
  await page.getByRole('link', { name: 'Entrenar' }).click();
  await page.getByRole('link', { name: /^Finales/ }).click();
  await expect(button(page, 'Iniciar simulación')).toBeDisabled();
  await expect(page.getByText('Hay una rutina en curso. Terminala para empezar una final.')).toBeVisible();
  await page.getByRole('link', { name: 'Mi música' }).click();
  await page.getByRole('link', { name: /^Jive/ }).click();
  await button(page, 'Reproducir Tema Jive').click();
  await expect(page.getByRole('alert')).toContainText('Hay una rutina en curso');
  await page.getByRole('region', { name: 'Rutina en curso' }).getByRole('link').click();

  await button(page, 'Saltar a la próxima actividad').click();
  await expect(heading(page)).toHaveText('Rumba');
  expect(await audioPaused(page)).toBe(true);
  await button(page, 'Reanudar').click();
  await expectAdvancing(page);
  await button(page, 'Terminar entrenamiento').click();
  await button(page, 'Seguir bailando').click();
  await expect(heading(page)).toHaveText('Rumba');
  await button(page, 'Terminar entrenamiento').click();
  await dialog(page).getByRole('button', { name: 'Terminar entrenamiento' }).click();
  await expect(heading(page)).toHaveText('Entrenamiento terminado');
  await expect(page.getByText('Quedó guardado en Estadísticas.')).toBeVisible();
  await button(page, 'Listo').click();
  await expect.poll(() => tempParts(page)).toBe(0);

  // Al revés: con una final en curso, la rutina espera.
  await page.getByRole('link', { name: 'Entrenar' }).click();
  await page.getByRole('link', { name: /^Finales/ }).click();
  await button(page, 'Iniciar simulación').click();
  await expect(page.getByTestId('remaining')).toBeVisible({ timeout: 20_000 });
  await openTraining(page);
  await page.getByRole('link', { name: /Seguir con la rutina/ }).click();
  await expect(button(page, 'Comenzar')).toBeDisabled();
  await expect(page.getByText('Hay una final en curso. Terminala para empezar la rutina.')).toBeVisible();

  // Sin rutina en curso, su pantalla no existe.
  await page.goto('/training/run');
  await expect(page).toHaveURL('/training');
});

test('velocidad, pausa con el reloj en marcha y traspaso del tiempo salteado, con audio real', async ({ page }) => {
  await seed(page);
  await newRoutine(page);
  await setTotal(page, 15);
  await dance(page, 'Samba').click();
  await dance(page, 'Rumba').click();
  await button(page, 'Generar rutina').click();
  await startRoutine(page);
  await expectAdvancing(page);

  const rate = () => page.evaluate(() => document.querySelector('audio')!.playbackRate);
  const slower = button(page, 'Más lento');
  for (let step = 0; step < 5; step += 1) await slower.click();
  await expect(button(page, /^0,95×/)).toBeVisible();
  await expect.poll(rate).toBe(0.95);
  await expect(page.getByTestId('remaining')).toHaveText(/^7:2\d$/);
  await expectAdvancing(page);

  // Cuatro minutos después, en pausa: a Samba le quedan poco más de tres.
  await button(page, 'Pausar').click();
  await expect(button(page, 'Reanudar')).toBeVisible();
  await page.evaluate(() => ((globalThis as Skewed).skewMs += 240_000));
  await expect(page.getByTestId('remaining')).toHaveText(/^3:[12]\d$/);
  await button(page, 'Reanudar').click();
  await expectAdvancing(page);

  // Cambiar de canción no toca el tiempo: ni al azar ni a mano.
  const title = () => page.evaluate(() => navigator.mediaSession.metadata?.title);
  const first = await title();
  await button(page, 'Otra al azar').click();
  await expect.poll(title).not.toBe(first);
  await expectAdvancing(page);
  await button(page, 'Elegir canción').click();
  await expect(dialog(page).getByRole('button', { pressed: true })).toContainText((await title())!);
  // Solo las de Samba.
  await expect(dialog(page).getByRole('listitem')).toHaveCount(2);
  await dialog(page).getByRole('button', { name: new RegExp(first!) }).click();
  await expect(dialog(page)).toHaveCount(0);
  await expect.poll(title).toBe(first);
  await expectAdvancing(page);
  await expect(page.getByTestId('remaining')).toHaveText(/^3:[012]\d$/);
  expect(await rate()).toBe(0.95);

  await button(page, 'Saltar a la próxima actividad').click();
  await expect(heading(page)).toHaveText('Rumba');
  await expect(button(page, 'Otra al azar')).toBeDisabled();
  await expect(page.getByTestId('remaining')).toHaveText(/^10:[345]\d$/);
  await expectAdvancing(page);
  expect(await rate()).toBe(1);
  await expect(page.getByRole('progressbar', { name: /./ }).first()).toHaveAttribute('aria-valuemax', '900');

  // Se cumple el tiempo en pausa: era la última, así que termina.
  await button(page, 'Pausar').click();
  await page.evaluate(() => ((globalThis as Skewed).skewMs += 660_000));
  await expect(heading(page)).toHaveText(/^(Rutina completa|Entrenamiento terminado)$/);
  await expect.poll(() => tempParts(page)).toBe(0);
});

test('las pantallas de rutina entran en 320 px, en los tres idiomas', async ({ page }) => {
  await seed(page);
  await configureFinal(page, '5', '2');
  await newRoutine(page);
  for (const name of ['Samba', 'Paso Doble']) await dance(page, name).click();
  await page.getByRole('group', { name: 'Cantidad de finales' }).getByRole('button', { name: '3' }).click();
  await page.getByLabel('Calentamiento').check();
  await page.setViewportSize({ width: 320, height: 568 });
  for (const language of ['es', 'en', 'ru'] as const) {
    await page.goto('/settings');
    await page.locator('select').filter({ has: page.locator('option[value="ru"]') }).selectOption(language);
    await expect(page.locator('html')).toHaveAttribute('lang', language);
    for (const path of ['/training', '/training/full', '/training/setup', '/training/routine', '/training/stats']) {
      await page.goto(path);
      await expect(heading(page)).toBeVisible();
      expect.soft(await overflow(page), `${language} ${path}`).toBeLessThanOrEqual(0);
    }
    await page.goto('/training/routine');
    await page.getByTestId('block-final-1').getByRole('button').last().click();
    await expect(dialog(page)).toBeVisible();
    expect.soft(await overflow(page), `${language} final`).toBeLessThanOrEqual(0);
  }
});

test('la preparación y la ejecución entran en 320 px, en los tres idiomas', async ({ page }) => {
  test.setTimeout(120_000);
  // Detiene la preparación para poder mirarla.
  await page.addInitScript(() => {
    const decode = OfflineAudioContext.prototype.decodeAudioData;
    OfflineAudioContext.prototype.decodeAudioData = async function (data) {
      if (location.pathname === '/training/run') await new Promise((resolve) => addEventListener('seguir', resolve, { once: true }));
      return decode.call(this, data);
    };
  });
  await seed(page);
  await configureFinal(page, '5', '2');
  await newRoutine(page);
  await setTotal(page, 15);
  await dance(page, 'Paso Doble').click();
  await page.getByRole('group', { name: 'Cantidad de finales' }).getByRole('button', { name: '1' }).click();
  await page.getByLabel('Calentamiento').check();
  await button(page, 'Agregar canciones').click();
  await dialog(page).getByLabel(/Tema Paso Doble/).check();
  await button(page, 'Agregar 1 canción').click();
  await page.setViewportSize({ width: 320, height: 568 });
  const words = {
    es: ['Comenzar', 'Saltar a la próxima actividad'],
    en: ['Start', 'Skip to the next activity'],
    ru: ['Начать', 'Перейти к следующему занятию'],
  } as const;
  for (const language of ['es', 'en', 'ru'] as const) {
    const [start, skip] = words[language];
    await page.goto('/settings');
    await page.locator('select').filter({ has: page.locator('option[value="ru"]') }).selectOption(language);
    await expect(page.locator('html')).toHaveAttribute('lang', language);
    // Al abrir se borra la final que quedó a medias; irse antes cancela también el cambio de idioma.
    await expect.poll(() => tempParts(page)).toBe(0);
    await page.goto('/training/routine');
    await button(page, start).click();
    await expect(page.getByRole('main').getByRole('progressbar')).toBeVisible();
    expect.soft(await overflow(page), `${language} preparación`).toBeLessThanOrEqual(0);
    const release = setInterval(() => void page.evaluate(() => dispatchEvent(new Event('seguir'))).catch(() => undefined), 50);
    await expect(page.getByTestId('remaining')).toBeVisible({ timeout: 30_000 });
    clearInterval(release);
    expect.soft(await overflow(page), `${language} calentamiento`).toBeLessThanOrEqual(0);
    await button(page, skip).click();
    await button(page, skip).click();
    await expect(page.getByTestId('remaining')).toHaveText(/^1:5\d$/);
    expect.soft(await overflow(page), `${language} final`).toBeLessThanOrEqual(0);
    await page.getByRole('navigation').getByRole('link').nth(2).click();
    await expect(page.locator('.mini-bar')).toBeVisible();
    expect.soft(await overflow(page), `${language} barra`).toBeLessThanOrEqual(0);
  }
});

test('una final guardada a la que se le borró una canción se completa desde la rutina, sin perder el resto', async ({ page }) => {
  await seed(page);
  await configureFinal(page, '6', '3');
  await button(page, 'Guardar configuración').click();
  await page.getByLabel('Nombre', { exact: true }).fill('Copa');
  await button(page, 'Guardar').click();
  await expect(dialog(page)).toHaveCount(0);
  await setTime(page, 'Descanso entre bailes', '30');
  await newRoutine(page);
  await dance(page, 'Samba').click();
  await page.getByRole('group', { name: 'Cantidad de finales' }).getByRole('button', { name: '1' }).click();
  await page.getByRole('button', { name: /^Final · Latin/ }).click();
  await dialog(page).getByRole('button', { name: /^Copa/ }).click();
  await page.keyboard.press('Escape');
  await button(page, 'Generar rutina').click();
  await expect(row(page, 'final-1')).toContainText('2:06');

  await page.getByRole('link', { name: 'Mi música' }).click();
  await page.getByRole('link', { name: /^Jive/ }).click();
  await button(page, 'Más acciones para Tema Jive').click();
  await button(page, 'Eliminar canción').click();
  await button(page, 'Eliminar').click();
  // Recargar antes de que termine el borrado lo cancela.
  await expect(page.getByText('Canción eliminada')).toBeVisible();
  await page.goto('/training/routine');
  await expect(page.getByRole('alert')).toContainText('Final: falta elegir 1 canción.');
  await row(page, 'final-1').getByRole('button', { name: /Final/ }).last().click();
  const missing = page.getByRole('list', { name: 'Canciones que faltan' });
  await expect(missing.getByRole('listitem')).toHaveCount(1);
  // El simulador no cambia esta copia: no se ofrece como salida.
  await expect(button(page, 'Elegirlas todas en Finales')).toHaveCount(0);
  await missing.getByRole('button', { name: /Jive/ }).click();
  await button(page, 'Importar canciones').click();
  await importFiles(page, [wav('Otro jive.wav', 12, 900)]);
  await closeSummary(page);
  // El panel de la final sigue abierto donde estaba.
  await missing.getByRole('button', { name: /Jive/ }).click();
  await dialog(page).last().getByRole('button', { name: /Otro jive/ }).click();
  await expect(missing).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(row(page, 'final-1')).toContainText('2:06');
  await expect(row(page, 'final-1')).toContainText('Copa');
  await expect(button(page, 'Comenzar')).toBeEnabled();

  // Si algo no se puede reproducir, sigue con lo próximo y al terminar dice qué fue.
  await page.evaluate(() => {
    const create = URL.createObjectURL.bind(URL);
    let songs = 0;
    // El archivo de la segunda canción llega dañado.
    URL.createObjectURL = (blob: Blob) => {
      if (blob.size > 1_000_000) songs += 1;
      return create(blob.size > 1_000_000 && songs === 2 ? new Blob(['roto']) : blob);
    };
  });
  await startRoutine(page);
  await expectAdvancing(page);
  await letItEnd(page);
  await expect(page.getByRole('alert')).toContainText('No se pudo reproducir «');
  await expectAdvancing(page);
  await button(page, 'Terminar entrenamiento').click();
  await dialog(page).getByRole('button', { name: 'Terminar entrenamiento' }).click();
  await expect(heading(page)).toHaveText('Entrenamiento terminado');
  await expect(page.getByRole('alert')).toContainText('No se pudo reproducir: ');
});

test('si una canción no se puede leer, lo dice por su nombre y se puede volver a la rutina', async ({ page }) => {
  await page.goto('/library');
  await addSongs(page, 'Samba', [wav('Tema roto.wav', 70, 300)]);
  await page.evaluate(
    () =>
      new Promise<void>((resolve) => {
        const open = indexedDB.open('finalround');
        open.onsuccess = () => {
          const transaction = open.result.transaction('audioFiles', 'readwrite');
          const files = transaction.objectStore('audioFiles');
          files.getAllKeys().onsuccess = (event) => {
            const [trackId] = (event.target as IDBRequest<IDBValidKey[]>).result;
            files.put({ trackId, blob: new Blob(['roto']) });
          };
          transaction.oncomplete = () => {
            open.result.close();
            resolve();
          };
        };
      }),
  );
  await newRoutine(page);
  await setTotal(page, 15);
  await dance(page, 'Samba').click();
  await button(page, 'Generar rutina').click();
  await button(page, 'Comenzar').click();
  await expect(page.getByRole('alert')).toContainText('No se puede leer «Tema roto»');
  await button(page, 'Intentar de nuevo').click();
  await expect(page.getByRole('alert')).toContainText('No se puede leer «Tema roto»');
  await button(page, 'Volver a la rutina').click();
  await expect(page).toHaveURL('/training/routine');
  await expect(button(page, 'Comenzar')).toBeEnabled();
  expect(await tempParts(page)).toBe(0);
});

test('una playlist propia se entrena junto a un baile, y el tiempo queda en su carpeta', async ({ page }) => {
  test.setTimeout(150_000);
  const shot = async (name: string) => {
    if (!process.env.ROUTINE_SHOTS) return;
    const root = page.locator('html');
    const original = (await root.getAttribute('data-theme'))!;
    for (const theme of ['light', 'dark', original]) {
      await root.evaluate((html, value) => html.setAttribute('data-theme', value), theme);
      await page.screenshot({ path: `${process.env.ROUTINE_SHOTS}/${name}-${theme}.png`, animations: 'disabled', fullPage: true });
    }
  };
  await page.goto('/library');
  await newFolder(page, 'Bachata');
  await newPlaylist(page, 'Bachata', 'Básicos');
  await button(page, 'Importar').click();
  await page.getByLabel('Playlist', { exact: true }).selectOption({ label: 'Básicos' });
  await importFiles(page, [wav('Obsesión.wav', 120, 300), wav('Propuesta.wav', 120, 400), wav('Eres mía.wav', 120, 500)]);
  await closeSummary(page);
  await addSongs(page, 'Samba', [wav('Tema samba.wav', 120, 600)]);

  await newRoutine(page);
  await setTotal(page, 15);
  const playlist = page.getByRole('group', { name: 'Bachata' }).getByRole('button', { name: /^Básicos: / });
  await playlist.click();
  await expect(playlist).toHaveAttribute('aria-pressed', 'true');
  // Sola alcanza para empezar.
  await expect(button(page, 'Generar rutina')).toBeEnabled();
  await dance(page, 'Samba').click();
  await expect(page.getByTestId('dance-times').getByLabel('Básicos', { exact: true })).toHaveValue('7:30');
  await button(page, 'Elegir canciones de Básicos').click();
  await dialog(page).getByRole('button', { name: 'Elegir canciones' }).click();
  await dialog(page).getByLabel(/Eres mía/).uncheck();
  await shot('canciones');
  await page.keyboard.press('Escape');
  await expect(playlist).toHaveAccessibleName('Básicos: 2 de 3 canciones');
  await shot('armar');
  await button(page, 'Generar rutina').click();
  await expect(row(page, 'samba')).toContainText('7:30');
  await expect(blocks(page).first()).toContainText('Bachata · 2 canciones');
  await shot('rutina');
  await button(page, 'Guardar rutina').click();
  await page.getByLabel('Nombre', { exact: true }).fill('Mezcla');
  await button(page, 'Guardar').click();
  await expect(heading(page)).toHaveText('Mezcla');

  // Renombrarla en Música no deja la rutina con cambios, y se ve el nombre nuevo.
  await page.getByRole('link', { name: 'Mi música' }).click();
  await page.getByRole('link', { name: /^Básicos/ }).click();
  await button(page, 'Opciones de la lista').click();
  await button(page, 'Editar nombre y portada').click();
  await page.getByLabel('Nombre', { exact: true }).fill('Nivel 1');
  await button(page, 'Guardar').click();
  await expect(heading(page)).toHaveText('Nivel 1');
  await page.goto('/training/routine');
  await expect(blocks(page)).toContainText(['Nivel 1', 'Samba']);
  await expect(page.getByText('Con cambios sin guardar')).toHaveCount(0);

  await startRoutine(page);
  await expect(heading(page)).toHaveText('Nivel 1');
  await expect(page.getByText('Actividad 1 de 2 · Bachata')).toBeVisible();
  const title = () => page.evaluate(() => navigator.mediaSession.metadata?.title);
  expect(['Obsesión', 'Propuesta']).toContain(await title());
  await expectAdvancing(page);
  await shot('corriendo');
  // Otra canción, sin salir de la playlist ni tocar el tiempo; y a otra velocidad.
  const before = await title();
  await button(page, 'Otra al azar').click();
  await expect.poll(title).not.toBe(before);
  expect(['Obsesión', 'Propuesta']).toContain(await title());
  await expect(page.getByTestId('remaining')).toHaveText(/^7:[12]\d$|^7:30$/);
  await page.getByRole('slider', { name: 'Velocidad' }).fill('1.2');
  await expect.poll(() => page.evaluate(() => document.querySelector('audio')!.playbackRate)).toBeCloseTo(1.2);
  await expectAdvancing(page);
  await passTime(page, 30);
  await expectAdvancing(page);

  // Lo que faltaba pasa a Samba.
  await button(page, 'Saltar a la próxima actividad').click();
  await expect(heading(page)).toHaveText('Samba');
  await expect(page.getByTestId('remaining')).toHaveText(/^1[34]:\d\d$/);
  await expectAdvancing(page);
  await passTime(page, 20);
  await expectAdvancing(page);
  await button(page, 'Terminar entrenamiento').click();
  await dialog(page).getByRole('button', { name: 'Terminar entrenamiento' }).click();
  await expect(heading(page)).toHaveText('Entrenamiento terminado');
  await expect(page.getByRole('main').getByRole('listitem')).toContainText(['Samba', /Bachata.*Nivel 1/]);
  await shot('resumen');
  await button(page, 'Listo').click();

  await page.goto('/training/stats');
  for (const id of ['day-detail', 'overall']) {
    const split = page.getByTestId(id).getByRole('list', { name: 'Reparto del tiempo' });
    await expect(split.locator(':scope > li')).toHaveText([/^Latin/, /^Bachata/]);
    await split.locator('summary').click();
    await expect(split.getByRole('list', { name: 'Bachata' }).getByRole('listitem')).toHaveText([/^Nivel 1/]);
  }

  // Borrada, la rutina guardada lo dice, con el nombre que tenía al guardarla, y no empieza hasta quitarla.
  await page.goto('/library');
  await page.getByRole('link', { name: /^Nivel 1/ }).click();
  await button(page, 'Opciones de la lista').click();
  await button(page, 'Eliminar playlist').click();
  await dialog(page).getByRole('button', { name: 'Eliminar' }).click();
  await expect(page).not.toHaveURL(/collection/);
  await page.goto('/training/full');
  await button(page, /^Mezcla/).click();
  await expect(page.getByRole('alert')).toHaveText('La playlist «Básicos» ya no existe. Quitala de la rutina.');
  await expect(button(page, 'Comenzar')).toBeDisabled();
  await blocks(page).first().getByRole('button', { name: /Básicos/ }).last().click();
  await button(page, 'Quitar playlist').click();
  await expect(page.getByRole('alert')).toHaveCount(0);
  await expect(button(page, 'Comenzar')).toBeEnabled();

  // En Finales siguen siendo solo las canciones de cada baile.
  await page.goto('/simulator');
  await button(page, 'Elegir todas al azar').click();
  await expect(page.getByRole('main')).toContainText('Tema samba');
  await expect(page.getByRole('main')).not.toContainText(/Obsesión|Propuesta|Eres mía/);
});

test('las playlists entran en 320 px, en los tres idiomas y los dos temas', async ({ page }) => {
  await page.goto('/library');
  const long = 'Clásicos de la guardia vieja y algo más';
  await newFolder(page, 'Tango salón y milonga traspié para el metropolitano');
  await newPlaylist(page, 'Tango salón y milonga traspié para el metropolitano', long);
  await button(page, 'Importar').click();
  await page.getByLabel('Playlist', { exact: true }).selectOption({ label: long });
  await importFiles(page, [wav('Una canción con un nombre larguísimo que no entra en el renglón.wav', 30, 300)]);
  await closeSummary(page);
  await newRoutine(page);
  await page.getByRole('button', { name: `${long}: 1 canción` }).click();
  await dance(page, 'Paso Doble').click();
  await page.setViewportSize({ width: 320, height: 568 });
  for (const [language, theme] of [['es', 'dark'], ['en', 'light'], ['ru', 'light']] as const) {
    await page.goto('/settings');
    await page.locator('select').filter({ has: page.locator('option[value="ru"]') }).selectOption(language);
    await expect(page.locator('html')).toHaveAttribute('lang', language);
    await page.locator('select').filter({ has: page.locator('option[value="light"]') }).selectOption(theme);
    await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
    await page.goto('/training/setup');
    const picked = page.getByTestId('routine-playlists').getByRole('button', { pressed: true });
    await expect(picked).toBeVisible();
    expect.soft(await overflow(page), `${language} armar`).toBeLessThanOrEqual(0);
    if (process.env.ROUTINE_SHOTS) await page.screenshot({ path: `${process.env.ROUTINE_SHOTS}/armar-${language}-${theme}.png`, animations: 'disabled', fullPage: true });
    await page.getByTestId('routine-playlists').getByRole('button').last().click();
    await expect(dialog(page)).toBeVisible();
    expect.soft(await overflow(page), `${language} canciones`).toBeLessThanOrEqual(0);
    await page.goto('/training/routine');
    await expect(page.getByTestId('routine-used')).toBeVisible();
    expect.soft(await overflow(page), `${language} rutina`).toBeLessThanOrEqual(0);
    if (process.env.ROUTINE_SHOTS) await page.screenshot({ path: `${process.env.ROUTINE_SHOTS}/rutina-${language}-${theme}.png`, animations: 'disabled', fullPage: true });
  }
});

/** Una carpeta «Bachata» con la playlist «Básicos», y una rutina de 15 minutos solo con ella, ya sonando. */
async function runPlaylist(page: Page, seconds: number) {
  await page.goto('/library');
  await newFolder(page, 'Bachata');
  await newPlaylist(page, 'Bachata', 'Básicos');
  await button(page, 'Importar').click();
  await page.getByLabel('Playlist', { exact: true }).selectOption({ label: 'Básicos' });
  await importFiles(page, [wav('Obsesión.wav', seconds, 300), wav('Propuesta.wav', seconds, 400)]);
  await closeSummary(page);
  await newRoutine(page);
  await setTotal(page, 15);
  await page.getByRole('button', { name: 'Básicos: 2 canciones' }).click();
  await button(page, 'Generar rutina').click();
  await startRoutine(page);
  await expect(heading(page)).toHaveText('Básicos');
  await expectAdvancing(page);
}

/** El único grupo del día es la carpeta, con todo el tiempo en la playlist. */
async function expectOnlyFolder(page: Page, time: RegExp) {
  await page.goto('/training/stats');
  const split = page.getByTestId('day-detail').getByRole('list', { name: 'Reparto del tiempo' });
  await expect(split.locator(':scope > li')).toHaveText([/^Bachata/]);
  await expect(split).toContainText('100');
  await split.locator('summary').click();
  const playlists = split.getByRole('list', { name: 'Bachata' }).getByRole('listitem');
  await expect(playlists).toHaveText([/^Básicos/]);
  await expect(playlists).toContainText(time);
}

test('una rutina solo con una playlist suena de principio a fin, y todo el tiempo es de su carpeta', async ({ page }) => {
  await runPlaylist(page, 300);
  await expect(page.getByText('Es la última actividad')).toBeVisible();
  for (let song = 0; song < 2; song += 1) {
    await letItEnd(page);
    await expect(heading(page)).toHaveText('Básicos');
    await expectAdvancing(page);
  }
  await nearEnd(page);
  await expect(heading(page)).toHaveText('Rutina completa', { timeout: 10_000 });
  await expect(page.getByRole('main').getByRole('listitem')).toHaveText([/Bachata.*Básicos.*1[45]:\d\d/]);
  await expectOnlyFolder(page, /1[45] min/);
});

test('borrar la playlist mientras suena no corta la rutina ni pierde el tiempo', async ({ page }) => {
  await runPlaylist(page, 120);
  await passTime(page, 30);
  await page.getByRole('link', { name: 'Mi música' }).click();
  await page.getByRole('link', { name: /^Básicos/ }).click();
  await button(page, 'Opciones de la lista').click();
  await button(page, 'Eliminar playlist').click();
  await dialog(page).getByRole('button', { name: 'Eliminar' }).click();
  await expect(page).not.toHaveURL(/collection/);

  const bar = page.getByRole('region', { name: 'Rutina en curso' });
  await expect(bar).toContainText('Básicos');
  // Sigue con lo que tenía al empezar, también al pasar de canción y al pedir otra.
  await letItEnd(page);
  await expectAdvancing(page);
  await bar.getByRole('link').click();
  const before = await source(page);
  await button(page, 'Otra al azar').click();
  await expect.poll(() => source(page)).not.toBe(before);
  await expectAdvancing(page);
  await passTime(page, 20);
  await expectAdvancing(page);
  await button(page, 'Terminar entrenamiento').click();
  await dialog(page).getByRole('button', { name: 'Terminar entrenamiento' }).click();
  await expect(heading(page)).toHaveText('Entrenamiento terminado');
  await expect(page.getByRole('main').getByRole('listitem')).toHaveText([/Bachata.*Básicos.*2:[2-4]\d/]);
  await expectOnlyFolder(page, /2 min/);
});
