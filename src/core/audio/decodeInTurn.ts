let last: Promise<unknown> = Promise.resolve();

/**
 * Decodificar no se puede interrumpir, y dos canciones enteras en memoria pueden
 * cerrar la app en un teléfono: cada una espera a la anterior, la haya pedido quien la haya pedido.
 */
export function decodeInTurn<Result>(decode: () => Promise<Result>): Promise<Result> {
  const run = last.then(decode);
  last = run.catch(() => undefined);
  return run;
}
