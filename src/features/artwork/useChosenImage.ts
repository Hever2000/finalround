import { useCallback, useEffect, useRef, useState, type ChangeEvent } from 'react';
import { squareImage } from '@/core/covers';

interface Picture {
  image: Blob | null;
  url: string | null;
}

/** Una imagen que se elige en un panel y se guarda aparte. La vista previa es del panel, y se libera con él. */
export function useChosenImage(initial: Picture) {
  const [picture, setPicture] = useState(initial);
  const [opening, setOpening] = useState(false);
  const preview = useRef<string | null>(null);
  const replacePreview = useCallback((url: string | null) => {
    if (preview.current) URL.revokeObjectURL(preview.current);
    preview.current = url;
  }, []);
  const mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      replacePreview(null);
    };
  }, [replacePreview]);

  /** Para el `onChange` del campo. `false`: el archivo no es una imagen. */
  const choose = async (event: ChangeEvent<HTMLInputElement>): Promise<boolean> => {
    const file = event.target.files?.[0];
    // Para que volver a elegir la misma también avise.
    event.target.value = '';
    if (!file) return true;
    setOpening(true);
    try {
      const image = await squareImage(file);
      // Se cerró mientras se leía: ya no habría quién libere la vista previa.
      if (!mounted.current) return true;
      const url = URL.createObjectURL(image);
      replacePreview(url);
      setPicture({ image, url });
      return true;
    } catch {
      return false;
    } finally {
      setOpening(false);
    }
  };

  const remove = () => {
    replacePreview(null);
    setPicture({ image: null, url: null });
  };

  return { ...picture, opening, choose, remove };
}
