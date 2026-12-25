import { create } from 'zustand';
import { loadSettings, saveSettings } from '@/core/db';
import { changeLanguage } from '@/core/i18n';
import { DEFAULT_SETTINGS, resolveLanguage, type Settings, type Theme } from '@/domain/settings';

/** Copia para public/theme-init.js, que corre antes de abrir la base. */
const THEME_KEY = 'finalround.theme';
const THEME_COLORS: Record<Theme, string> = { dark: '#0e1633', light: '#edf0f8' };

export const useSettings = create<Settings>(() => DEFAULT_SETTINGS);

export const activeLanguage = () => resolveLanguage(useSettings.getState().language, navigator.languages);

function applyTheme(theme: Theme): void {
  document.documentElement.dataset.theme = theme;
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', THEME_COLORS[theme]);
  try {
    localStorage.setItem(THEME_KEY, theme);
  } catch {
    // Sin localStorage, solo se pierde el tema durante el arranque.
  }
}

export async function initSettings(): Promise<void> {
  const settings = await loadSettings();
  useSettings.setState(settings);
  applyTheme(settings.theme);
}

/** Cuando cambiaron en la base sin pasar por acá: al restaurar una copia. */
export async function reloadSettings(): Promise<void> {
  await initSettings();
  await changeLanguage(activeLanguage());
}

export async function updateSettings(change: Partial<Settings>): Promise<void> {
  useSettings.setState(change);
  const settings = useSettings.getState();
  if (change.theme) applyTheme(change.theme);
  if (change.language) await changeLanguage(activeLanguage());
  await saveSettings(settings);
}
