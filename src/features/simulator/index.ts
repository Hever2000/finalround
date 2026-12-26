import { restoreDrafts } from './setupStore';

export { SongPicker } from './components/SongPicker';
export { TrackChoices } from './components/TrackChoices';
export { SimulationBar } from './SimulationBar';
export { describeFinal, useSimulationActive } from './simulation';
export { restoreDrafts, selectDiscipline, useSetupStore } from './setupStore';

/** La pantalla se descarga al entrar, con el borrador ya recuperado. */
export async function loadSimulatorPage() {
  const [{ SimulatorPage }] = await Promise.all([import('./SimulatorPage'), restoreDrafts()]);
  return { Component: SimulatorPage };
}
