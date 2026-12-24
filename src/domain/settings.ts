export const LANGUAGES = ['es', 'en', 'ru'] as const;
export type Language = (typeof LANGUAGES)[number];
export type Theme = 'dark' | 'light';

export interface Settings {
  /** `auto`: el idioma del dispositivo. */
  language: Language | 'auto';
  theme: Theme;
}

export const DEFAULT_SETTINGS: Settings = { language: 'auto', theme: 'dark' };

export function resolveLanguage(preference: Settings['language'], deviceLanguages: readonly string[]): Language {
  if (preference !== 'auto') return preference;
  for (const tag of deviceLanguages) {
    const base = tag.toLowerCase().split('-')[0];
    const match = LANGUAGES.find((language) => language === base);
    if (match) return match;
  }
  return 'en';
}
