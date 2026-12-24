/** Recorrido a partir del cual es un arrastre y no un toque. */
const SLOP_PX = 8;
const CLOSE_DISTANCE_PX = 120;
/** Un tirón corto y rápido también cierra. */
const FLICK_DISTANCE_PX = 32;
const FLICK_SPEED = 0.5;
/** La velocidad es la del final del gesto, no la del promedio. */
const SPEED_WINDOW_MS = 100;

export interface DragPoint {
  x: number;
  y: number;
  time: number;
}

/** `pending`: todavía no se sabe. Solo hacia abajo y más vertical que horizontal. */
export function dragIntent(start: DragPoint, point: DragPoint): 'pending' | 'drag' | 'ignore' {
  const x = Math.abs(point.x - start.x);
  const y = point.y - start.y;
  if (Math.max(x, Math.abs(y)) < SLOP_PX) return 'pending';
  return y > x ? 'drag' : 'ignore';
}

export function shouldClose(points: readonly DragPoint[]): boolean {
  const [first, last] = [points[0], points.at(-1)];
  if (!first || !last) return false;
  const distance = last.y - first.y;
  const recent = points.find(({ time }) => last.time - time <= SPEED_WINDOW_MS)!;
  const speed = last.time > recent.time ? (last.y - recent.y) / (last.time - recent.time) : 0;
  // Volver hacia arriba al final es arrepentirse, aunque se haya bajado mucho.
  if (speed < -FLICK_SPEED) return false;
  return distance > CLOSE_DISTANCE_PX || (distance > FLICK_DISTANCE_PX && speed > FLICK_SPEED);
}
