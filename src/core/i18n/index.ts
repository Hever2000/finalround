import i18next from 'i18next';
import { initReactI18next } from 'react-i18next';
import type { Language } from '@/domain/settings';
import { en } from './locales/en';
import { es } from './locales/es';
import { ru } from './locales/ru';

declare module 'i18next' {
  interface CustomTypeOptions {
    defaultNS: 'translation';
    resources: { translation: typeof es };
  }
}

export const resources = { es: { translation: es }, en: { translation: en }, ru: { translation: ru } };

export async function initI18n(language: Language): Promise<void> {
  await i18next.use(initReactI18next).init({
    resources,
    lng: language,
    fallbackLng: 'en',
    interpolation: { escapeValue: false },
  });
  document.documentElement.lang = language;
}

export async function changeLanguage(language: Language): Promise<void> {
  await i18next.changeLanguage(language);
  document.documentElement.lang = language;
}
