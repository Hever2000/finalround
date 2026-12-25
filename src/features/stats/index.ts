/** La pantalla se descarga al entrar. */
export async function loadStatsPage() {
  const { StatsPage } = await import('./StatsPage');
  return { Component: StatsPage };
}
