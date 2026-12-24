import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { id3Tag, retag } from '../tests/helpers/id3';
import { closeSummary, expectAdvancing, importFiles, mp3, wav } from './helpers';

test.use({ hasTouch: true, contextOptions: { reducedMotion: 'no-preference' } });

async function openPlayer(page: Page) {
  await page.goto('/library/dance/samba');
  await page.getByRole('button', { name: 'Importar canciones' }).click();
  await importFiles(page, [wav('Samba uno.wav', 30, 300)]);
  await closeSummary(page);
  await page.getByRole('button', { name: 'Reproducir Samba uno' }).click();
  await reopen(page);
}

async function reopen(page: Page) {
  await page.getByRole('region', { name: 'Reproductor' }).getByRole('link').click();
  await expect(page.getByRole('slider', { name: 'Velocidad' })).toBeVisible();
  // Mientras sube no recibe toques, y el comienzo de la transición no se puede esperar.
  await page.waitForTimeout(600);
}

async function drag(page: Page, x: number, from: number, to: number, stepMs: number) {
  const client = await page.context().newCDPSession(page);
  const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', y?: number) =>
    client.send('Input.dispatchTouchEvent', { type, touchPoints: y === undefined ? [] : [{ x, y }] });
  await touch('touchStart', from);
  for (let step = 1; step <= 8; step += 1) {
    await touch('touchMove', from + ((to - from) * step) / 8);
    await page.waitForTimeout(stepMs);
  }
  await touch('touchEnd');
}

test('el reproductor se cierra arrastrándolo hacia abajo, sin cortar la música', async ({ page }) => {
  await openPlayer(page);
  await drag(page, 195, 150, 400, 20);
  await expect(page).toHaveURL('/library/dance/samba');
  // La dirección cambia antes que la pantalla: hasta que se monta la siguiente, el reproductor sigue donde se soltó.
  await expect(page.getByRole('slider', { name: 'Velocidad' })).toHaveCount(0);
  expect(await page.evaluate(() => document.querySelector('main')!.style.transform)).toBe('');
  await expectAdvancing(page);

  await reopen(page);
  await page.getByRole('button', { name: 'Cerrar' }).click();
  await expect(page).toHaveURL('/library/dance/samba');
});

test('un arrastre corto vuelve a su lugar, y la velocidad conserva su gesto', async ({ page }) => {
  await openPlayer(page);
  await drag(page, 195, 150, 210, 60);
  await expect.poll(() => page.evaluate(() => document.querySelector('main')!.getBoundingClientRect().top + window.scrollY)).toBe(0);
  const speed = (await page.getByRole('slider', { name: 'Velocidad' }).boundingBox())!;
  await drag(page, speed.x + 60, speed.y + 20, speed.y - 200, 20);
  await drag(page, speed.x + 60, speed.y + 20, speed.y + 90, 20);
  await expect(page).toHaveURL('/player');
});

const picture = readFileSync(new URL('../public/logos/jive.png', import.meta.url));

/** Cómo terminó cada transición: el navegador la corta si desaparece un elemento que está animando. */
async function recordTransitions(page: Page) {
  await page.addInitScript(() => {
    const outcomes: string[] = [];
    Object.assign(window, { outcomes });
    const start = document.startViewTransition.bind(document);
    document.startViewTransition = (update) => {
      const transition = start(update);
      const index = outcomes.push('en curso') - 1;
      let began = 0;
      transition.ready.then(
        () => (began = performance.now()),
        (error: Error) => (outcomes[index] = `no empezó: ${error.message}`),
      );
      void transition.finished.then(() => {
        if (began) outcomes[index] = performance.now() - began > 200 ? 'completa' : 'cortada';
      });
      return transition;
    };
  });
}

test('con tapa propia, el reproductor también se anima al abrir y al cerrar', async ({ page }) => {
  await recordTransitions(page);
  await page.goto('/library/dance/samba');
  await page.getByRole('button', { name: 'Importar canciones' }).click();
  await importFiles(page, [{ ...mp3('Con tapa.mp3'), buffer: Buffer.from(retag(mp3().buffer, id3Tag('Con tapa', { data: picture }))) }]);
  await closeSummary(page);
  await page.getByRole('button', { name: 'Reproducir Con tapa' }).click();
  const outcomes = () => page.evaluate(() => (window as unknown as { outcomes: string[] }).outcomes.splice(0));
  const art = page.locator('.player-art');
  await expect(art).toHaveAttribute('src', /^blob:/);
  await outcomes();

  await reopen(page);
  expect(await outcomes()).toEqual(['completa']);
  // La definitiva, no la miniatura con la que empieza.
  await expect.poll(() => art.evaluate((image: HTMLImageElement) => image.naturalWidth)).toBe(512);

  // Pasado un rato, la miniatura de la barra ya no está en memoria.
  await page.waitForTimeout(11_000);
  await page.getByRole('button', { name: 'Cerrar' }).click();
  await expect(page).toHaveURL('/library/dance/samba');
  await page.waitForTimeout(600);
  expect(await outcomes()).toEqual(['completa']);
});
