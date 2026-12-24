import type { es } from './locales/es';

type PluralCategory = 'one' | 'few' | 'many' | 'other';
type BaseKey<Key> = Key extends `${infer Base}_${PluralCategory}` ? Base : never;
type FixedKey<Key> = Key extends `${string}_${PluralCategory}` ? never : Key;

/**
 * Forma que debe cumplir cada idioma, derivada del español. Los plurales piden
 * `other` y admiten las demás categorías; tests/unit/i18n.test.ts comprueba que
 * estén todas las que el idioma necesita.
 */
type Shape<T> = T extends string
  ? string
  : T extends readonly string[]
    ? string[]
    : { [Key in keyof T as FixedKey<Key>]: Shape<T[Key]> } & {
        [Key in keyof T as `${BaseKey<Key>}_other`]: string;
      } & { [Key in keyof T as `${BaseKey<Key>}_${'one' | 'few' | 'many'}`]?: string };

export type Translation = Shape<typeof es>;
