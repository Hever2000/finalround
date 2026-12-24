/** La pantalla y el analizador se descargan recién al entrar. */
export async function loadBpmPage() {
  const { BpmPage } = await import('./BpmPage');
  return { Component: BpmPage };
}
