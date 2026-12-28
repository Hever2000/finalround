import { useLiveQuery } from 'dexie-react-hooks';
import { useTranslation } from 'react-i18next';
import { db, editHomeLayout, loadHomeLayout } from '@/core/db';
import { defaultLayout, type HomeLayout } from '@/domain/home';
import { showToast } from '@/ui/toast';
import { remember } from './remembered';

/** Desde acá Inicio muestra una disciplina después de la otra (`sm` de Tailwind). */
const WIDE = '(min-width: 40rem)';

const initialLayout = (): HomeLayout => defaultLayout(window.matchMedia(WIDE).matches);

export interface HomeChoice {
  /** Lo que se ve, en orden. */
  layout: HomeLayout;
  /** `false`: Inicio está como viene. */
  customized: boolean;
}

async function readHome(): Promise<HomeChoice> {
  const saved = await loadHomeLayout();
  return { layout: saved ?? initialLayout(), customized: saved !== null };
}

const recall = remember([db.settings, db.collections], readHome);

/** `undefined` mientras lee, para no mostrar los diez bailes a quien eligió otra cosa. */
export function useHomeLayout(): HomeChoice | undefined {
  return useLiveQuery(readHome, [], recall());
}

/** Guarda en el momento. Devuelve si se pudo. */
export function useEditHome(): (edit: (layout: HomeLayout) => HomeLayout) => Promise<boolean> {
  const { t } = useTranslation();
  return async (edit) => {
    try {
      await editHomeLayout(initialLayout(), edit);
      return true;
    } catch {
      showToast(t('track.saveFailed'));
      return false;
    }
  };
}
