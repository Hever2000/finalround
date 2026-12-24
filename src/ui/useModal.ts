import { useLayoutEffect, useRef, type ComponentProps, type RefObject } from 'react';
import { playSheetExit } from './sheetExit';

interface Modal {
  /** Para el `<dialog>`. El clic en el fondo es un atajo del puntero; con teclado se cierra con Escape. */
  dialog: Pick<ComponentProps<'dialog'>, 'ref' | 'onCancel' | 'onClick'>;
  /** Para la parte que se desplaza. */
  scroller: RefObject<HTMLDivElement | null>;
}

/** Montar el panel lo abre y quitarlo lo cierra, con su animación de salida. */
export function useModal(onClose: () => void): Modal {
  const ref = useRef<HTMLDialogElement>(null);
  const scroller = useRef<HTMLDivElement>(null);

  // Antes de que React quite el panel: así `close()` puede devolver el foco.
  useLayoutEffect(() => {
    const dialog = ref.current;
    const content = scroller.current;
    if (!dialog || !content) return;
    // `<dialog>` nativo: atrapa el foco y lo devuelve al cerrar.
    if (!dialog.open) dialog.showModal();
    return () => {
      const { scrollTop } = content;
      dialog.close();
      playSheetExit(dialog, content, scrollTop);
    };
  }, []);

  return {
    scroller,
    dialog: {
      ref,
      onCancel: (event) => {
        // El selector de archivos también avisa con `cancel` si se cierra sin elegir.
        if (event.target !== event.currentTarget) return;
        event.preventDefault();
        onClose();
      },
      onClick: (event) => {
        if (event.target === event.currentTarget) onClose();
      },
    },
  };
}
