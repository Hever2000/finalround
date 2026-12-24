export type Discipline = 'latin' | 'standard';

export type DanceId =
  | 'samba'
  | 'chaChaCha'
  | 'rumba'
  | 'pasoDoble'
  | 'jive'
  | 'slowWaltz'
  | 'tango'
  | 'vienneseWaltz'
  | 'slowFoxtrot'
  | 'quickstep';

export interface Dance {
  id: DanceId;
  discipline: Discipline;
  /** Pulsos por compás (ver docs/reglamentos.md). */
  beatsPerBar: number;
}

/** En orden de competencia dentro de cada disciplina. */
export const DANCES: readonly Dance[] = [
  { id: 'samba', discipline: 'latin', beatsPerBar: 2 },
  { id: 'chaChaCha', discipline: 'latin', beatsPerBar: 4 },
  { id: 'rumba', discipline: 'latin', beatsPerBar: 4 },
  { id: 'pasoDoble', discipline: 'latin', beatsPerBar: 2 },
  { id: 'jive', discipline: 'latin', beatsPerBar: 4 },
  { id: 'slowWaltz', discipline: 'standard', beatsPerBar: 3 },
  { id: 'tango', discipline: 'standard', beatsPerBar: 4 },
  { id: 'vienneseWaltz', discipline: 'standard', beatsPerBar: 3 },
  { id: 'slowFoxtrot', discipline: 'standard', beatsPerBar: 4 },
  { id: 'quickstep', discipline: 'standard', beatsPerBar: 4 },
];

export const DISCIPLINES: readonly Discipline[] = ['latin', 'standard'];

const byId = new Map<string, Dance>(DANCES.map((dance) => [dance.id, dance]));

export function getDance(id: DanceId): Dance {
  return byId.get(id)!;
}

export function isDanceId(value: string | undefined): value is DanceId {
  return value !== undefined && byId.has(value);
}

export function dancesOf(discipline: Discipline): readonly Dance[] {
  return DANCES.filter((dance) => dance.discipline === discipline);
}
