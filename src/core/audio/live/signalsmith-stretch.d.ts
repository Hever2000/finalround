declare module 'signalsmith-stretch' {
  export interface StretchSchedule {
    /** Instante del contexto en que rige el tramo. */
    outputTime: number;
    output: number;
    /** Posición en el tema, en segundos. */
    input: number;
    rate: number;
    active: boolean;
  }
  export interface StretchNode extends AudioWorkletNode {
    configure(options: { blockMs: number; intervalMs: number; splitComputation: boolean }): Promise<void>;
    schedule(change: StretchSchedule): Promise<unknown>;
    /** El segundo argumento es la lista de transferencia. */
    addBuffers(channels: ArrayBufferView[], transfer: Transferable[]): Promise<number>;
    dropBuffers(): Promise<unknown>;
  }
  interface CreateStretch {
    (context: AudioContext, options?: AudioWorkletNodeOptions): Promise<StretchNode>;
    /** Dirección del worklet. Sin ella usa `blob:`, que la CSP no permite. */
    moduleUrl?: string;
  }
  const createStretch: CreateStretch;
  export default createStretch;
}
