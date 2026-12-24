// Registra el procesador `signalsmith-stretch` en el hilo de audio.
import 'signalsmith-stretch';

/**
 * El tema llega en 16 bits para ocupar la mitad, pero la biblioteca espera
 * muestras de ±1: con valores más grandes, el nivel tiembla al cambiar la
 * velocidad. Lee los tramos con `subarray` y los copia enseguida, así que
 * convertir ahí alcanza. Este hilo es solo suyo: nadie más ve el cambio.
 */
let scratch = new Float32Array(0);

// oxlint-disable-next-line no-extend-native -- es la única forma de convertir sin modificar la biblioteca.
Object.defineProperty(Int16Array.prototype, 'subarray', {
  value(this: Int16Array, start: number, end: number): Float32Array {
    const length = Math.max(0, Math.min(end, this.length) - start);
    if (scratch.length < length) scratch = new Float32Array(length);
    for (let i = 0; i < length; i += 1) scratch[i] = this[start + i]! / 32_768;
    return scratch.subarray(0, length);
  },
});
