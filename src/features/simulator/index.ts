import { restoreDrafts } from './setupStore';

export { SimulationBar } from './SimulationBar';
export { useSimulationActive } from './simulation';

/** La pantalla se descarga al entrar, con el borrador ya recuperado. */
export async function loadSimulatorPage() {
  const [{ SimulatorPage }] = await Promise.all([import('./SimulatorPage'), restoreDrafts()]);
  return { Component: SimulatorPage };
}
