// Contenedores mínimos para los audios de prueba. Escribirlos a mano evita sumar ffmpeg
// o una dependencia: solo tienen que servir para los archivos que arma generate-fixtures.mjs.

const latin = (text) => Buffer.from(text, 'latin1');
const utf8 = (text) => Buffer.from(text, 'utf8');
const u8 = (...values) => Buffer.from(values);
const u16 = (value) => u8((value >> 8) & 0xff, value & 0xff);
const u24 = (value) => u8((value >> 16) & 0xff, (value >> 8) & 0xff, value & 0xff);
function u32(value) {
  const bytes = Buffer.alloc(4);
  bytes.writeUInt32BE(value);
  return bytes;
}
function u32le(value) {
  const bytes = Buffer.alloc(4);
  bytes.writeUInt32LE(value);
  return bytes;
}

// --- AAC suelto (ADTS) ---

/** `config`: AudioSpecificConfig, donde el codificador dice perfil, frecuencia y canales. */
export function adts(packets, config) {
  const profile = (config[0] >> 3) - 1;
  const rate = ((config[0] & 7) << 1) | (config[1] >> 7);
  const channels = (config[1] >> 3) & 0xf;
  return Buffer.concat(
    packets.flatMap((packet) => {
      const length = packet.length + 7;
      const header = u8(
        0xff, 0xf1, (profile << 6) | (rate << 2) | (channels >> 2), ((channels & 3) << 6) | (length >> 11),
        (length >> 3) & 0xff, ((length & 7) << 5) | 0x1f, 0xfc,
      );
      return [header, packet];
    }),
  );
}

// --- M4A ---

const box = (type, ...parts) => {
  const body = Buffer.concat(parts);
  return Buffer.concat([u32(body.length + 8), latin(type), body]);
};
const fullBox = (type, flags, ...parts) => box(type, u32(flags), ...parts);
const MATRIX = Buffer.concat([0x10000, 0, 0, 0, 0x10000, 0, 0, 0, 0x40000000].map(u32));

function esds(config) {
  const descriptor = (tag, body) => Buffer.concat([u8(tag, body.length), body]);
  const decoder = Buffer.concat([u8(0x40, 0x15), u24(0), u32(64_000), u32(64_000), descriptor(5, config)]);
  return fullBox('esds', 0, descriptor(3, Buffer.concat([u16(1), u8(0), descriptor(4, decoder), descriptor(6, u8(2))])));
}

function track({ id, flags, handler, mediaHeader, timescale, sampleTicks, entry, samples, offset, references = Buffer.alloc(0) }) {
  const ticks = samples.length * sampleTicks;
  const table = box(
    'stbl',
    fullBox('stsd', 0, u32(1), entry),
    fullBox('stts', 0, u32(1), u32(samples.length), u32(sampleTicks)),
    fullBox('stsc', 0, u32(1), u32(1), u32(samples.length), u32(1)),
    fullBox('stsz', 0, u32(0), u32(samples.length), ...samples.map((sample) => u32(sample.length))),
    fullBox('stco', 0, u32(1), u32(offset)),
  );
  return box(
    'trak',
    fullBox('tkhd', flags, u32(0), u32(0), u32(id), u32(0), u32(Math.round((ticks / timescale) * 1000)), Buffer.alloc(8), u16(0), u16(0), u16(handler === 'soun' ? 0x100 : 0), u16(0), MATRIX, u32(0), u32(0)),
    references,
    box(
      'mdia',
      fullBox('mdhd', 0, u32(0), u32(0), u32(timescale), u32(ticks), u16(0x55c4), u16(0)),
      fullBox('hdlr', 0, u32(0), latin(handler), Buffer.alloc(12), u8(0)),
      box('minf', mediaHeader, box('dinf', fullBox('dref', 0, u32(1), fullBox('url ', 1))), table),
    ),
  );
}

function mp4Tags({ title, artist, album }, cover) {
  const data = (type, body) => box('data', u32(type), u32(0), body);
  return box(
    'udta',
    fullBox(
      'meta', 0,
      fullBox('hdlr', 0, u32(0), latin('mdirappl'), Buffer.alloc(9)),
      box('ilst', box('\u00a9nam', data(1, utf8(title))), box('\u00a9ART', data(1, utf8(artist))), box('\u00a9alb', data(1, utf8(album))), box('covr', data(14, cover))),
    ),
  );
}

/**
 * `picture`: además de la tapa, agrega una pista con esa imagen como la que llevan los
 * audios con capítulos. El contenedor la declara como video.
 */
export function m4a(packets, { config, sampleRate, channels, tags, cover, picture }) {
  const type = box('ftyp', latin('M4A '), u32(0), latin('M4A mp42isom'));
  const samples = Buffer.concat(packets);
  const movie = (start) => {
    const milliseconds = Math.round(((packets.length * 1024) / sampleRate) * 1000);
    const mp4a = box('mp4a', Buffer.alloc(6), u16(1), Buffer.alloc(8), u16(channels), u16(16), u32(0), u16(sampleRate), u16(0), esds(config));
    const audio = track({
      id: 1, flags: 7, handler: 'soun', mediaHeader: fullBox('smhd', 0, u32(0)), timescale: sampleRate, sampleTicks: 1024,
      entry: mp4a, samples: packets, offset: start, references: picture ? box('tref', box('chap', u32(2))) : undefined,
    });
    const jpeg = () => box('jpeg', Buffer.alloc(6), u16(1), Buffer.alloc(16), u16(1), u16(1), u32(0x480000), u32(0x480000), u32(0), u16(1), Buffer.alloc(32), u16(24), u16(0xffff));
    const pictures = picture && track({
      id: 2, flags: 0, handler: 'vide', mediaHeader: fullBox('vmhd', 1, Buffer.alloc(8)), timescale: 1000, sampleTicks: milliseconds,
      entry: jpeg(), samples: [picture], offset: start + samples.length,
    });
    return box(
      'moov',
      fullBox('mvhd', 0, u32(0), u32(0), u32(1000), u32(milliseconds), u32(0x10000), u16(0x100), Buffer.alloc(10), MATRIX, Buffer.alloc(24), u32(3)),
      audio, ...(pictures ? [pictures] : []), mp4Tags(tags, cover),
    );
  };
  // El largo no depende de las posiciones: se arma dos veces para conocerlas.
  const start = type.length + movie(0).length + 8;
  return Buffer.concat([type, movie(start), box('mdat', samples, ...(picture ? [picture] : []))]);
}

// --- Etiquetas de FLAC, Vorbis y Opus ---

export function vorbisComment({ title, artist, album }) {
  const text = (value) => Buffer.concat([u32le(utf8(value).length), utf8(value)]);
  return Buffer.concat([text('FinalRound'), u32le(3), text(`TITLE=${title}`), text(`ARTIST=${artist}`), text(`ALBUM=${album}`)]);
}

// --- FLAC sin comprimir ---

function crc(bytes, width, polynomial) {
  const top = 1 << (width - 1);
  const mask = 2 ** width - 1;
  let value = 0;
  for (const byte of bytes) {
    value ^= byte << (width - 8);
    for (let bit = 0; bit < 8; bit += 1) value = (value & top ? (value << 1) ^ polynomial : value << 1) & mask;
  }
  return value;
}

/** Mono de 16 bits. Cada bloque va "verbatim": las muestras tal cual, que es FLAC válido. */
export function flac(samples, sampleRate, tags) {
  const BLOCK = 4096;
  const metadata = (type, last, body) => Buffer.concat([u8((last ? 0x80 : 0) | type), u24(body.length), body]);
  const info = Buffer.concat([
    u16(BLOCK), u16(BLOCK), u24(0), u24(0),
    // 20 bits de frecuencia, 3 de canales, 5 de profundidad y 36 de cantidad de muestras.
    u24((sampleRate << 4) | (15 >> 4)), u8((15 & 0xf) << 4), u32(samples.length), Buffer.alloc(16),
  ]);
  const frames = [];
  for (let start = 0; start < samples.length; start += BLOCK) {
    const block = samples.subarray(start, start + BLOCK);
    // Tamaño de bloque en 16 bits al final; frecuencia, la de la cabecera; mono; 16 bits.
    // Se numera por muestra (0xf9) y no por bloque: así Chrome llega hasta el final de un archivo tan corto.
    const header = Buffer.concat([u8(0xff, 0xf9, 0x70, 0x08), utf8(String.fromCodePoint(start)), u16(block.length - 1)]);
    const body = Buffer.concat([header, u8(crc(header, 8, 0x07)), u8(0x02), ...Array.from(block, (sample) => u16(sample & 0xffff))]);
    frames.push(body, u16(crc(body, 16, 0x8005)));
  }
  return Buffer.concat([latin('fLaC'), metadata(0, false, info), metadata(4, true, vorbisComment(tags)), ...frames]);
}

// --- OGG ---

function oggCrc(bytes) {
  let value = 0;
  for (const byte of bytes) {
    value ^= byte << 24;
    for (let bit = 0; bit < 8; bit += 1) value = value & 0x80000000 ? (value << 1) ^ 0x04c11db7 : value << 1;
  }
  return value >>> 0;
}

export function oggPage({ packets, granule, sequence, flags = 0 }) {
  const lacing = packets.flatMap((packet) => [...Array(Math.floor(packet.length / 255)).fill(255), packet.length % 255]);
  const position = Buffer.alloc(8);
  position.writeBigInt64LE(BigInt(granule));
  const page = Buffer.concat([latin('OggS'), u8(0, flags), position, u32le(1), u32le(sequence), u32le(0), u8(lacing.length, ...lacing), ...packets]);
  page.writeUInt32LE(oggCrc(page), 22);
  return page;
}

/** `packets` de 20 ms a 48 kHz, lo que entrega el codificador del navegador. */
export function oggOpus(packets, head, tags) {
  const SAMPLES = 960;
  const PER_PAGE = 25;
  const pages = [
    oggPage({ packets: [head], granule: 0, sequence: 0, flags: 2 }),
    oggPage({ packets: [Buffer.concat([latin('OpusTags'), vorbisComment(tags)])], granule: 0, sequence: 1 }),
  ];
  for (let start = 0; start < packets.length; start += PER_PAGE) {
    const end = Math.min(packets.length, start + PER_PAGE);
    pages.push(oggPage({ packets: packets.slice(start, end), granule: end * SAMPLES, sequence: pages.length, flags: end === packets.length ? 4 : 0 }));
  }
  return Buffer.concat(pages);
}

/** Cambia las etiquetas de un OGG Vorbis: solo se reescribe la página de cabeceras, la segunda. */
export function retagVorbis(ogg, tags) {
  const pages = [];
  for (let at = 0; at < ogg.length; ) {
    const count = ogg[at + 26];
    const lacing = ogg.subarray(at + 27, at + 27 + count);
    const bodyStart = at + 27 + count;
    const bodyEnd = bodyStart + lacing.reduce((sum, size) => sum + size, 0);
    pages.push({ bytes: ogg.subarray(at, bodyEnd), lacing, body: ogg.subarray(bodyStart, bodyEnd) });
    at = bodyEnd;
  }
  const { lacing, body, bytes } = pages[1];
  const oldLength = lacing.subarray(0, lacing.findIndex((size) => size < 255) + 1).reduce((sum, size) => sum + size, 0);
  const comment = Buffer.concat([u8(3), latin('vorbis'), vorbisComment(tags), u8(1)]);
  const headers = oggPage({ packets: [comment, body.subarray(oldLength)], granule: 0, sequence: 1 });
  bytes.copy(headers, 14, 14, 18);
  headers.writeUInt32LE(0, 22);
  headers.writeUInt32LE(oggCrc(headers), 22);
  return Buffer.concat([pages[0].bytes, headers, ...pages.slice(2).map((page) => page.bytes)]);
}

// --- WebM ---

const element = (id, ...parts) => {
  const body = Buffer.concat(parts);
  // Tamaño en 4 bytes: alcanza y es siempre igual.
  return Buffer.concat([Buffer.from(id, 'hex'), u32((0x10000000 | body.length) >>> 0), body]);
};
const float = (value) => {
  const bytes = Buffer.alloc(8);
  bytes.writeDoubleBE(value);
  return bytes;
};

/** `timed: false` deja afuera la duración, como algunos programas que graban en vivo. */
export function webmOpus(packets, head, { title, artist, album }, { timed = true } = {}) {
  const MILLISECONDS = 20;
  const PER_CLUSTER = 50;
  const tag = (name, value) => element('67c8', element('45a3', latin(name)), element('4487', utf8(value)));
  // 50 es el disco y 30 la canción.
  const target = (level, ...tags) => element('7373', element('63c0', element('68ca', u8(level))), ...tags);
  const clusters = [];
  for (let start = 0; start < packets.length; start += PER_CLUSTER) {
    const blocks = packets
      .slice(start, start + PER_CLUSTER)
      .map((packet, index) => element('a3', u8(0x81), u16(index * MILLISECONDS), u8(0x80), packet));
    clusters.push(element('1f43b675', element('e7', u32(start * MILLISECONDS)), ...blocks));
  }
  return Buffer.concat([
    element('1a45dfa3', element('4286', u8(1)), element('42f7', u8(1)), element('42f2', u8(4)), element('42f3', u8(8)), element('4282', latin('webm')), element('4287', u8(4)), element('4285', u8(2))),
    element(
      '18538067',
      element('1549a966', element('2ad7b1', u32(1_000_000)), ...(timed ? [element('4489', float(packets.length * MILLISECONDS))] : []), element('4d80', latin('FinalRound')), element('5741', latin('FinalRound'))),
      element('1654ae6b', element('ae', element('d7', u8(1)), element('73c5', u8(1)), element('83', u8(2)), element('86', latin('A_OPUS')), element('63a2', head), element('e1', element('b5', float(48_000)), element('9f', u8(1))))),
      element('1254c367', target(50, tag('TITLE', album)), target(30, tag('TITLE', title), tag('ARTIST', artist))),
      ...clusters,
    ),
  ]);
}
