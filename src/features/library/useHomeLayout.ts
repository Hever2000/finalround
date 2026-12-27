import { useLiveQuery } from 'dexie-react-hooks';
import { useTranslation } from 'react-i18next';
import { editHomeLayout, loadHomeLayout } from '@/core/db';
import { defaultLayout, type HomeLayout } from '@/domain/home';
import { showToast } from '@/ui/toast';

/** Desde acá Inicio muestra una disciplina después de la otra (`sm` de Tailwind). */
const WIDE = '(min-width: 40rem)';

const initialLayout = (): HomeLayout => defaultLayout(window.matchMedia(WIDE).matches);

export interface HomeChoice {
  /** Lo que se ve, en orden. */
  layout: HomeLayout;
  /** `false`: Inicio está como viene. */
  customized: boolean;
}

/** `undefined` mientras lee, para no mostrar los diez bailes a quien eligió otra cosa. */
export function useHomeLayout(): HomeChoice | undefined {
  return useLiveQuery(async () => {
    const saved = await loadHomeLayout();
    return { layout: saved ?? initialLayout(), customized: saved !== null };
  }, []);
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
