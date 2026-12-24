import { useEffect, useState } from 'react';

/** Cubre la última fila escalonada de `.entrance` (index.css). */
const ENTRANCE_MS = 600;

/**
 * Clase para que las filas de una lista entren escalonadas al montarla. Después
 * se quita: sumar, quitar u ordenar filas no debe repetir la entrada.
 */
export function useEntrance(): string {
  const [entering, setEntering] = useState(true);
  useEffect(() => {
    const timer = setTimeout(() => setEntering(false), ENTRANCE_MS);
    return () => clearTimeout(timer);
  }, []);
  return entering ? 'entrance' : '';
}
