import { execFileSync } from 'node:child_process';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createBackup, onBackupRestored, partBytes, restoreBackup, saveBackup } from '@/core/backup';
import { createZip, readZip } from '@/core/backup/zip';
import { addTrack, createCollection, db, getAudioBlob, loadProfile, loadSettings, saveProfile, saveSettings } from '@/core/db';
import { SCHEMA_VERSION } from '@/domain/backup';
import { createSetup } from '@/domain/simulation';
import type { Workout } from '@/domain/workout';
import { makeTrack, withMarks } from '../helpers/tracks';

const clear = () => Promise.all(db.tables.map((table) => table.clear()));
const read = () => Promise.all([db.tracks, db.collections, db.simulations, db.routines, db.workouts].map((table) => table.toArray()));
const bytes = async (blob: Blob | null) => new Uint8Array(await blob!.arrayBuffer());
const audio = (text: string) => new Blob([text], { type: 'audio/mpeg' });

const workout: Workout = {
  id: 'w', startedAt: 5, day: '2026-12-20', source: 'library', totalSec: 60, dances: { samba: 60 },
  songs: { a: { title: 'Samba', plays: 2 } }, finals: 0, routineName: null, completed: false,
};

async function seed() {
  await addTrack(
    makeTrack({ id: 'a', title: 'Samba', artist: 'Orquesta', mime: 'audio/mpeg', danceId: 'samba', favorite: true, bpm: 100, bpmSource: 'manual', fingerprint: 'fa' }),
    audio('audio de a'),
    null,
  );
  await addTrack(makeTrack({ id: 'b', title: 'Rumba', mime: 'audio/mpeg', fingerprint: 'fb' }), audio('audio de b'), null);
  await createCollection('playlist', 'Práctica', ['b', 'a']);
  const setup = createSetup('latin');
  setup.slots[1]!.trackId = 'a';
  setup.restSound = { kind: 'track', trackId: 'b' };
  await db.simulations.add({ id: 's', name: 'Final', setup, createdAt: 1, updatedAt: 1 });
  await db.routines.add({
    id: 'r', name: 'Rutina', createdAt: 1, updatedAt: 1,
    plan: { totalSec: 900, customTimes: false, blocks: [{ id: 'x', kind: 'warmup', durationSec: 300, trackIds: ['a', 'b'] }] },
  });
  await db.workouts.add(workout);
  await saveSettings({ language: 'ru', theme: 'light' });
  await saveProfile({ name: 'Ana', description: 'Latin', photo: new Blob(['foto'], { type: 'image/jpeg' }) });
}

// oxlint-disable-next-line typescript/no-explicit-any -- se rompe a propósito
type Editable = any;

/** Rehace la copia cambiando su manifiesto, como lo haría un archivo tocado o de otra versión. */
async function withManifest(file: Blob, edit: (manifest: Editable) => void): Promise<Blob> {
  const entries = (await readZip(file))!;
  const manifest = JSON.parse(await entries.get('finalround.json')!.blob.text());
  edit(manifest);
  return createZip([...entries].map(([name, { blob }]) => ({ name, blob: name === 'finalround.json' ? new Blob([JSON.stringify(manifest)]) : blob })));
}

/** Con 12 bytes entra una canción por parte. */
const inParts = async () => {
  await seed();
  const before = await read();
  const parts = await createBackup(12);
  await clear();
  return { before, parts };
};

beforeEach(clear);

describe('zip', () => {
  it('lo abre un descompresor común, con nombres en otros alfabetos', async () => {
    const folder = await mkdtemp(join(tmpdir(), 'finalround-zip-'));
    try {
      const path = join(folder, 'copia.zip');
      const zip = await createZip([{ name: 'musica/Самба ñ.mp3', blob: new Blob(['hola']) }, { name: 'vacio.txt', blob: new Blob([]) }]);
      await writeFile(path, await bytes(zip));
      const script = 'import json,sys,zipfile\nz=zipfile.ZipFile(sys.argv[1])\nassert z.testzip() is None\nprint(json.dumps({n:z.read(n).decode() for n in z.namelist()}))';
      const contents = execFileSync('python3', ['-I', '-c', script, path], { encoding: 'utf8' });
      expect(JSON.parse(contents)).toEqual({ 'musica/Самба ñ.mp3': 'hola', 'vacio.txt': '' });
    } finally {
      await rm(folder, { recursive: true });
    }
  });
  it('no acepta un archivo cortado ni uno que no es ZIP', async () => {
    const zip = await createZip([{ name: 'a', blob: new Blob(['hola']) }]);
    expect(await readZip(zip.slice(0, zip.size - 5))).toBeNull();
    expect(await readZip(zip.slice(10))).toBeNull();
    expect(await readZip(new Blob(['no soy un zip, pero soy bastante largo']))).toBeNull();
    expect(await readZip(new Blob([]))).toBeNull();
  });
});

describe('guardar el archivo en iPhone', () => {
  const file = new File(['x'], 'copia.zip');
  const share = vi.fn<(data: { files: File[] }) => Promise<void>>();
  beforeEach(() => {
    share.mockReset();
    vi.stubGlobal('navigator', { userAgent: 'iPhone', maxTouchPoints: 5, canShare: () => true, share });
    return () => vi.unstubAllGlobals();
  });
  it('abre el panel de compartir', async () => {
    share.mockResolvedValue();
    expect(await saveBackup(file)).toBe(true);
    expect(share).toHaveBeenCalledWith({ files: [file] });
  });
  it('la copia va en partes, porque WebKit lee entero en memoria lo que comparte', () => {
    expect(partBytes()).toBeLessThanOrEqual(100_000_000);
    vi.stubGlobal('navigator', { userAgent: 'Android', maxTouchPoints: 5 });
    expect(partBytes()).toBeUndefined();
  });
  it('un segundo toque mientras el panel se abre no es un error', async () => {
    share.mockRejectedValueOnce(new DOMException('', 'InvalidStateError'));
    expect(await saveBackup(file)).toBe(false);
  });
  it('cerrar el panel no es un error, pero otro fallo sí', async () => {
    share.mockRejectedValueOnce(new DOMException('', 'AbortError')).mockRejectedValueOnce(new DOMException('', 'NotAllowedError'));
    expect(await saveBackup(file)).toBe(false);
    await expect(saveBackup(file)).rejects.toThrow();
  });
});

describe('copia de seguridad', () => {
  it('conserva el Highlight elegido, pero vuelve a buscar los de cada canción', async () => {
    await addTrack(withMarks(makeTrack({ id: 'p', danceId: 'pasoDoble', fingerprint: 'fp' }), 80), audio('paso'), null);
    await db.simulations.add({ id: 's', name: 'Final', setup: { ...createSetup('latin'), highlight: 3 }, createdAt: 1, updatedAt: 1 });
    const [file] = (await createBackup()) as [File];
    await clear();
    await restoreBackup([file]);
    expect((await db.simulations.get('s'))?.setup.highlight).toBe(3);
    expect((await db.tracks.toArray())[0]).not.toHaveProperty('highlights');
  });

  it('acepta una copia de la versión anterior, con el 2.º Highlight', async () => {
    await seed();
    const [file] = (await createBackup()) as [File];
    const old = await withManifest(file, (manifest) => {
      manifest.schemaVersion = 6;
      delete manifest.simulations[0].setup.highlight;
    });
    await clear();
    expect(await restoreBackup([old])).toMatchObject({ added: 2 });
    expect((await db.simulations.get('s'))?.setup).toMatchObject({ highlight: 2, restSound: { kind: 'track' } });
  });

  it('después de perder todo, devuelve la música y la configuración', async () => {
    await seed();
    const before = await read();
    const progress = vi.fn();
    const [file] = (await createBackup(undefined, progress)) as [File];
    expect(progress).toHaveBeenLastCalledWith(2, 2);
    expect(file.name).toMatch(/^FinalRound-\d{4}-\d\d-\d\d\.zip$/);

    await clear();
    expect(await restoreBackup([file])).toEqual({ added: 2, existing: 0, damaged: 0, missing: 0 });
    expect(await read()).toEqual(before);
    expect(await (await getAudioBlob('a'))!.text()).toBe('audio de a');
    expect((await getAudioBlob('a'))!.type).toBe('audio/mpeg');
    expect(await loadSettings()).toEqual({ language: 'ru', theme: 'light' });
    const profile = await loadProfile();
    expect(profile).toMatchObject({ name: 'Ana', description: 'Latin' });
    expect(await profile.photo!.text()).toBe('foto');
    expect(profile.photo!.type).toBe('image/jpeg');
  });

  describe('en partes', () => {
    it('cada una es un ZIP chico, y juntas devuelven todo en cualquier orden', async () => {
      const { before, parts } = await inParts();
      expect(parts.map(({ name }) => name.replace(/\d{4}-\d\d-\d\d/, 'día'))).toEqual(['FinalRound-día-1de2.zip', 'FinalRound-día-2de2.zip']);
      for (const part of parts) expect([...(await readZip(part))!.keys()].filter((name) => name.startsWith('musica/'))).toHaveLength(1);
      expect(await restoreBackup(parts.toReversed())).toEqual({ added: 2, existing: 0, damaged: 0, missing: 0 });
      expect(await read()).toEqual(before);
      expect(await (await loadProfile()).photo!.text()).toBe('foto');
    });

    it('si falta una, restaura el resto y avisa; después se completa', async () => {
      const { parts } = await inParts();
      expect(await restoreBackup([parts[1]!])).toEqual({ added: 1, existing: 0, damaged: 0, missing: 1 });
      expect(await restoreBackup(parts)).toEqual({ added: 1, existing: 1, damaged: 0, missing: 0 });
      expect((await db.collections.toArray())[0]!.trackIds.toSorted()).toEqual(['a', 'b']);
      expect((await loadProfile()).name).toBe('Ana');
    });

    it('sirven partes de dos copias distintas, por si hubo que rehacerla a la mitad', async () => {
      const { before, parts } = await inParts();
      const other = await withManifest(parts[1]!, (manifest) => (manifest.createdAt += 1000));
      expect(await restoreBackup([parts[0]!, other])).toEqual({ added: 2, existing: 0, damaged: 0, missing: 0 });
      expect(await read()).toEqual(before);
    });

    it('un archivo ajeno entre las partes no cambia nada', async () => {
      const { parts } = await inParts();
      await expect(restoreBackup([...parts, new Blob(['otra cosa'])])).rejects.toMatchObject({ reason: 'invalid' });
      expect(await db.tracks.count()).toBe(0);
    });
  });

  it('las canciones se pueden sacar del archivo, sin nombres repetidos ni prohibidos', async () => {
    await addTrack(makeTrack({ id: 'a', title: 'A/B: ¿sí?', artist: 'X', mime: 'audio/mpeg', fingerprint: '1' }), audio('1'), null);
    await addTrack(makeTrack({ id: 'b', title: 'Tema', fingerprint: '2' }), audio('2'), null);
    await addTrack(makeTrack({ id: 'c', title: 'TEMA', fingerprint: '3' }), audio('3'), null);
    const names = [...(await readZip((await createBackup())[0]!))!.keys()];
    expect(names.toSorted()).toEqual(['finalround.json', 'musica/TEMA (2).wav', 'musica/Tema.wav', 'musica/X - A_B_ ¿sí_.mp3']);
  });

  it('un tema sin audio no impide hacer la copia', async () => {
    await seed();
    await db.audioFiles.delete('b');
    const [file] = (await createBackup()) as [File];
    await clear();
    expect(await restoreBackup([file])).toMatchObject({ added: 1 });
    expect((await db.collections.toArray())[0]!.trackIds).toEqual(['a']);
  });

  it('restaurar dos veces no duplica nada', async () => {
    await seed();
    const [file] = (await createBackup()) as [File];
    expect(await restoreBackup([file])).toEqual({ added: 0, existing: 2, damaged: 0, missing: 0 });
    for (const [table, count] of [[db.tracks, 2], [db.collections, 1], [db.simulations, 1], [db.routines, 1], [db.workouts, 1]] as const) {
      expect(await table.count(), table.name).toBe(count);
    }
  });

  it('si la canción ya se volvió a importar, completa lo que falta y las listas apuntan a ella', async () => {
    await seed();
    const [file] = (await createBackup()) as [File];
    await clear();
    await addTrack(makeTrack({ id: 'nueva', title: 'Mi título', danceId: null, fingerprint: 'fa' }), audio('audio de a'), null);
    expect(await restoreBackup([file])).toEqual({ added: 1, existing: 1, damaged: 0, missing: 0 });
    expect(await db.tracks.get('nueva')).toMatchObject({ title: 'Mi título', danceId: 'samba', favorite: true, bpm: 100, bpmSource: 'manual' });
    expect((await db.collections.toArray())[0]!.trackIds).toEqual(['b', 'nueva']);
    expect((await db.simulations.get('s'))!.setup.slots[1]!.trackId).toBe('nueva');
    expect((await db.routines.get('r'))!.plan.blocks[0]).toMatchObject({ trackIds: ['nueva', 'b'] });
    expect((await db.workouts.get('w'))!.songs).toEqual({ nueva: { title: 'Samba', plays: 2 } });
  });

  it('no pisa lo que ya se eligió en este dispositivo', async () => {
    await seed();
    const [file] = (await createBackup()) as [File];
    await saveSettings({ language: 'en', theme: 'dark' });
    await saveProfile({ name: 'Otra', description: '', photo: null });
    await db.tracks.update('a', { danceId: 'jive', bpm: 40 });
    await db.simulations.update('s', { name: 'Cambiada' });
    await db.collections.toCollection().modify({ name: 'Renombrada', trackIds: ['a'] });
    await restoreBackup([file]);
    expect(await loadSettings()).toEqual({ language: 'en', theme: 'dark' });
    expect((await loadProfile()).name).toBe('Otra');
    expect(await db.tracks.get('a')).toMatchObject({ danceId: 'jive', bpm: 40 });
    expect((await db.simulations.get('s'))!.name).toBe('Cambiada');
    expect((await db.collections.toArray())[0]).toMatchObject({ name: 'Renombrada', trackIds: ['a', 'b'] });
  });

  it('una canción dañada se saltea y el resto se restaura', async () => {
    await seed();
    const data = await bytes((await createBackup())[0]!);
    const at = Buffer.from(data).indexOf('audio de a');
    data[at] = 0;
    await clear();
    expect(await restoreBackup([new Blob([data])])).toEqual({ added: 1, existing: 0, damaged: 1, missing: 0 });
    expect((await db.tracks.toArray()).map(({ id }) => id)).toEqual(['b']);
  });

  it('rechaza lo que no es una copia sin tocar la biblioteca', async () => {
    await seed();
    const [file] = (await createBackup()) as [File];
    await clear();
    const bad = [
      new Blob(['cualquier cosa']),
      await createZip([{ name: 'foto.jpg', blob: new Blob(['x']) }]),
      await createZip([{ name: 'finalround.json', blob: new Blob(['{']) }]),
      await withManifest(file, (manifest) => (manifest.format = 'otra')),
      await withManifest(file, (manifest) => (manifest.tracks[0].title = 7)),
      await withManifest(file, (manifest) => (manifest.tracks[0].danceId = 'tarantela')),
      await withManifest(file, (manifest) => (manifest.collections[0].trackIds = null)),
      await withManifest(file, (manifest) => (manifest.simulations[0].setup = {})),
      await withManifest(file, (manifest) => (manifest.routines[0].plan.blocks = 1)),
      await withManifest(file, (manifest) => delete manifest.workouts[0].songs),
      await withManifest(file, (manifest) => (manifest.settings.theme = 'rosa')),
    ];
    for (const [index, blob] of bad.entries()) {
      await expect(restoreBackup([blob]), String(index)).rejects.toMatchObject({ reason: 'invalid' });
    }
    for (const table of db.tables) expect(await table.count(), table.name).toBe(0);
  });

  it('una copia de una versión más nueva pide actualizar', async () => {
    await seed();
    const file = await withManifest((await createBackup())[0]!, (manifest) => (manifest.schemaVersion += 1));
    await expect(restoreBackup([file])).rejects.toMatchObject({ reason: 'newer' });
  });

  it('sin lugar para la música que falta, avisa antes de empezar', async () => {
    await seed();
    const [file] = (await createBackup()) as [File];
    await clear();
    await expect(restoreBackup([file], undefined, async () => 5)).rejects.toMatchObject({ reason: 'quota' });
    expect(await db.tracks.count()).toBe(0);
  });

  it('avisa que cambiaron las preferencias', async () => {
    await seed();
    const [file] = (await createBackup()) as [File];
    const listener = vi.fn();
    const stop = onBackupRestored(listener);
    await restoreBackup([file]);
    stop();
    expect(listener).toHaveBeenCalledOnce();
  });

  it('si la base cambia de versión, hay que decidir cómo convertir las copias viejas', async () => {
    await db.open();
    expect(db.verno).toBe(SCHEMA_VERSION);
  });
});
