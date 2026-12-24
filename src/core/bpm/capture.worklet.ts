/** Entrega el audio del micrófono en bloques, con menos muestras, y mide su nivel. No analiza ni guarda nada. */

export interface CaptureLevel {
  /** Valor eficaz, de 0 a 1. */
  level: number;
  /** Segundos capturados. */
  elapsed: number;
}

declare const sampleRate: number;
declare class AudioWorkletProcessor {
  readonly port: MessagePort;
}
declare function registerProcessor(name: string, processor: new (options: { processorOptions: CaptureOptions }) => AudioWorkletProcessor): void;

interface CaptureOptions {
  decimation: number;
}

const CHUNK = 2048;

class CaptureProcessor extends AudioWorkletProcessor {
  private readonly decimation: number;
  private audioPort: MessagePort | null = null;
  private chunk = new Float32Array(CHUNK);
  private written = 0;
  private sum = 0;
  private pending = 0;
  private energy = 0;
  private captured = 0;

  constructor({ processorOptions }: { processorOptions: CaptureOptions }) {
    super();
    this.decimation = processorOptions.decimation;
    this.port.onmessage = ({ data }: MessageEvent<MessagePort>) => {
      this.audioPort = data;
    };
  }

  /** La salida nunca se escribe: queda en silencio. */
  process(inputs: Float32Array[][]): boolean {
    const channel = inputs[0]?.[0];
    if (!channel || !this.audioPort) return true;
    for (const sample of channel) {
      this.sum += sample;
      this.energy += sample * sample;
      this.pending += 1;
      if (this.pending < this.decimation) continue;
      this.chunk[this.written] = this.sum / this.decimation;
      this.written += 1;
      this.sum = 0;
      this.pending = 0;
      if (this.written === CHUNK) this.flush();
    }
    this.captured += channel.length;
    return true;
  }

  private flush(): void {
    const level: CaptureLevel = {
      level: Math.sqrt(this.energy / (CHUNK * this.decimation)),
      elapsed: this.captured / sampleRate,
    };
    this.audioPort!.postMessage(this.chunk, { transfer: [this.chunk.buffer] });
    // oxlint-disable-next-line unicorn/require-post-message-target-origin -- es un puerto, no una ventana
    this.port.postMessage(level);
    this.chunk = new Float32Array(CHUNK);
    this.written = 0;
    this.energy = 0;
  }
}

registerProcessor('finalround-capture', CaptureProcessor);
