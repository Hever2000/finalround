import { expect, it } from 'vitest';
import { dragIntent, shouldClose } from '@/features/player/dragToClose';

const at = (y: number, time: number, x = 0) => ({ x, y, time });

it('solo arrastra hacia abajo; un toque, un gesto horizontal o hacia arriba no', () => {
  expect(dragIntent(at(0, 0), at(5, 10))).toBe('pending');
  expect(dragIntent(at(0, 0), at(20, 10, 4))).toBe('drag');
  expect(dragIntent(at(0, 0), at(10, 10, 30))).toBe('ignore');
  expect(dragIntent(at(100, 0), at(80, 10))).toBe('ignore');
});

it('cierra por distancia o por velocidad, y si no vuelve', () => {
  // Lento y largo.
  expect(shouldClose([at(0, 0), at(80, 400), at(140, 800), at(140, 900)])).toBe(true);
  // Corto y rápido.
  expect(shouldClose([at(0, 0), at(30, 30), at(60, 60)])).toBe(true);
  // Corto y lento, o rápido pero frenado antes de soltar.
  expect(shouldClose([at(0, 0), at(60, 600)])).toBe(false);
  expect(shouldClose([at(0, 0), at(60, 60), at(60, 400)])).toBe(false);
  // Bajó mucho y se arrepintió.
  expect(shouldClose([at(0, 0), at(300, 300), at(200, 360)])).toBe(false);
  expect(shouldClose([])).toBe(false);
});
