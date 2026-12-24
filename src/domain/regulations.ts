import type { DanceId } from './dances';

/**
 * Los dos únicos reglamentos de la app, por decisión de quien la usa (ver
 * docs/reglamentos.md). `indirect`: leído solo en extractos, no en el documento.
 */
export type Verification = 'verified' | 'indirect';

/** Valores originales, en compases por minuto: la misma unidad que muestra la app. */
export type TempoLimit = { kind: 'range'; min: number; max: number } | { kind: 'reference'; value: number };

export interface RuleSet<Limit extends TempoLimit = TempoLimit> {
  /** Nombre que se muestra. */
  name: string;
  title: string;
  /** Tal como identifica la edición el propio documento. */
  edition: string;
  ruleNumber: string | null;
  verification: Verification;
  sourceUrl: string;
  tempos: Record<DanceId, Limit>;
}

type Range = Extract<TempoLimit, { kind: 'range' }>;
type Reference = Extract<TempoLimit, { kind: 'reference' }>;

const range = (min: number, max: number): Range => ({ kind: 'range', min, max });
const reference = (value: number): Reference => ({ kind: 'reference', value });

export const WDSF: RuleSet<Range> = {
  name: 'WDSF 2026',
  title: 'WDSF Competition Rules',
  edition: '1 January 2026',
  ruleNumber: 'E.3.2',
  verification: 'verified',
  sourceUrl: 'https://dancesport.box.com/s/qy5nek5sckojhlauf21e5gj23cmnxdzq',
  tempos: {
    slowWaltz: range(28, 30),
    tango: range(31, 33),
    vienneseWaltz: range(58, 60),
    slowFoxtrot: range(28, 30),
    quickstep: range(50, 52),
    samba: range(50, 52),
    chaChaCha: range(30, 32),
    rumba: range(25, 27),
    pasoDoble: range(60, 62),
    jive: range(42, 44),
  },
};

export const WDC: RuleSet<Reference> = {
  name: 'WDC',
  title: 'WDC Competition Rules',
  edition: 'June 2025',
  ruleNumber: null,
  verification: 'indirect',
  sourceUrl: 'https://www.wdcdance.com/wp-content/uploads/2025/05/WDC-Competition-Rules-June-2025docx.pdf',
  tempos: {
    slowWaltz: reference(28),
    tango: reference(32),
    vienneseWaltz: reference(60),
    slowFoxtrot: reference(28),
    quickstep: reference(50),
    samba: reference(48),
    chaChaCha: reference(30),
    rumba: reference(24),
    pasoDoble: reference(56),
    jive: reference(42),
  },
};

export interface RangeComparison {
  position: 'below' | 'inside' | 'above';
  /** `both`: a la misma distancia de los dos límites. */
  nearest: 'min' | 'max' | 'both';
  /** Distancia al límite más cercano. Siempre positiva o cero. */
  difference: number;
}

/** `bpm` es el entero que se muestra, así la comparación siempre coincide con lo que se ve. Sin tolerancias. */
export function compareWithRange(bpm: number, { min, max }: Range): RangeComparison {
  const toMin = Math.abs(bpm - min);
  const toMax = Math.abs(bpm - max);
  return {
    position: bpm < min ? 'below' : bpm > max ? 'above' : 'inside',
    nearest: toMin === toMax ? 'both' : toMin < toMax ? 'min' : 'max',
    difference: Math.min(toMin, toMax),
  };
}

/** Un valor único no alcanza para aprobar ni desaprobar: solo se informa la diferencia, con signo. */
export const compareWithReference = (bpm: number, { value }: Reference): number => bpm - value;
