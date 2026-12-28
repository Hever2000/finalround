import { execFileSync } from 'node:child_process';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createBackup, onBackupRestored, partBytes, restoreBackup, saveBackup } from '@/core/backup';
import { createZip, readZip } from '@/core/backup/zip';
import {
  addTrack, createCollectionInNewFolder, createFolder, db, deleteFolder, editCollection, getAudioBlob, listFolders, listPlaylistCovers, loadProfile,
  loadSettings, moveCollection, saveProfile, saveSettings,
} from '@/core/db';
import { countUse } from '@/core/usage';
import { SCHEMA_VERSION } from '@/domain/backup';
import type { Collection } from '@/domain/collection';
import { createSetup } from '@/domain/simulation';
import type { Workout } from '@/domain/workout';
import { startBackup, useBackupStore } from '@/features/settings/backupStore';
import { makeTrack, withMarks } from '../helpers/tracks';

const savePractice = vi.hoisted(() => vi.fn(async () => undefined));
vi.mock('@/core/usage', () => ({ countUse: vi.fn() }));
vi.mock('@/core/practice', () => ({ practice: { save: savePractice } }));

const backupFiles = async (...args: Parameters<typeof createBackup>) => (await createBackup(...args)).files;
const clear = () => Promise.all(db.tables.map((table) => table.clear()));
const read = () => Promise.all([db.tracks, db.folders, db.collections, db.simulations, db.routines, db.workouts].map((table) => table.toArray()));
const lists = () => Promise.all([db.folders.toArray(), db.collections.toArray()]);
const bytes = async (blob: Blob | null) => new Uint8Array(await blob!.arrayBuffer());
const audio = (text: string) => new Blob([text], { type: 'audio/mpeg' });
/** Un `Blob` guardado cuyo contenido se perdió: la fila está, pero leerla falla. */
const unreadable = (type: string) =>
  Object.assign(new Blob(['x'], { type }), { slice: () => ({ arrayBuffer: () => Promise.reject(new DOMException('', 'NotReadableError')) }) });

const workout: Workout = {
  id: 'w', startedAt: 5, day: '2026-12-20', source: 'library', totalSec: 60, dances: { samba: 60 },
  folders: { f: { name: 'Shows', seconds: 60, playlists: { p: { name: 'Práctica', seconds: 60 } }, dances: { samba: 60 } } },
  songs: { a: { title: 'Samba', plays: 2 } }, finals: 0, routineName: null, completed: false,
};

async function seed() {
  await addTrack(
    makeTrack({ id: 'a', title: 'Samba', artist: 'Orquesta', mime: 'audio/mpeg', danceId: 'samba', favorite: true, bpm: 100, bpmSource: 'manual', fingerprint: 'fa' }),
    audio('audio de a'),
    null,
  );
  await addTrack(makeTrack({ id: 'b', title: 'Rumba', mime: 'audio/mpeg', fingerprint: 'fb' }), audio('audio de b'), null);
  const playlist = await createCollectionInNewFolder('Shows', 'Práctica', ['b', 'a']);
  await editCollection(playlist, { name: 'Práctica', image: new Blob(['portada'], { type: 'image/jpeg' }) });
  await db.settings.put({ key: 'homeLayout', value: [`playlist:${playlist}`, 'dance:samba'] });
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

const breakAudio = (ids: readonly string[]) => {
  const get = db.audioFiles.get.bind(db.audioFiles) as (id: string) => Promise<unknown>;
  vi.spyOn(db.audioFiles, 'get').mockImplementation(((id: string) =>
    ids.includes(id) ? Promise.resolve({ trackId: id, blob: unreadable('audio/mpeg') }) : get(id)) as never);
};

/** Lo que escribía la 0.6.0 y las anteriores: listas sueltas, sin carpetas ni portadas. */
function asLegacy(manifest: Editable, version: number) {
  manifest.schemaVersion = version;
  for (const key of ['folders', 'homeLayout', 'playlistCovers']) delete manifest[key];
  for (const row of manifest.workouts) delete row.folders;
  manifest.collections = [
    { id: 'p', kind: 'playlist', name: 'Ronda', trackIds: ['a'], createdAt: 2, updatedAt: 3 },
    { id: 'c', kind: 'folder', name: 'Coreo', trackIds: ['b', 'a'], createdAt: 1, updatedAt: 1 },
  ];
}

/** Con 12 bytes entra una canción por parte. */
const inParts = async () => {
  await seed();
  const before = await read();
  const parts = await backupFiles(12);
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
    const [file] = (await backupFiles()) as [File];
    await clear();
    await restoreBackup([file]);
    expect((await db.simulations.get('s'))?.setup.highlight).toBe(3);
    expect((await db.tracks.toArray())[0]).not.toHaveProperty('highlights');
  });

  it('una rutina con una playlist propia vuelve igual, y un bloque mal formado se rechaza', async () => {
    await seed();
    const [playlist] = await db.collections.toArray();
    const [folder] = await listFolders();
    const block = {
      id: `playlist-${playlist!.id}`, kind: 'playlist' as const, whole: false, trackIds: ['b'], durationSec: 600,
      origin: { folderId: folder!.id, folderName: 'Shows', playlist: { id: playlist!.id, name: 'Práctica' } },
    };
    await db.routines.update('r', { plan: { totalSec: 900, customTimes: true, blocks: [block] } });
    const before = await read();
    const [file] = (await backupFiles()) as [File];
    await clear();
    await restoreBackup([file]);
    expect(await read()).toEqual(before);
    for (const damage of [{ whole: 'sí' }, { origin: { ...block.origin, playlist: null } }, { trackIds: null }]) {
      const broken = await withManifest(file, (manifest) => Object.assign(manifest.routines[0].plan.blocks[0], damage));
      await expect(restoreBackup([broken])).rejects.toThrow();
    }
  });

  it('acepta una copia de la versión anterior, con el 2.º Highlight', async () => {
    await seed();
    const [file] = (await backupFiles()) as [File];
    const old = await withManifest(file, (manifest) => {
      asLegacy(manifest, 6);
      delete manifest.simulations[0].setup.highlight;
    });
    await clear();
    expect(await restoreBackup([old])).toMatchObject({ added: 2 });
    expect((await db.simulations.get('s'))?.setup).toMatchObject({ highlight: 2, restSound: { kind: 'track' } });
  });

  it.each([6, 7])('las listas sueltas de una copia de la versión %i entran en carpetas, y repetirla no las duplica', async (version) => {
    await seed();
    const old = await withManifest((await backupFiles())[0]!, (manifest) => asLegacy(manifest, version));
    await clear();
    await restoreBackup([old]);
    const expected = [
      [
        { id: 'folder:c', name: 'Coreo', order: 0, createdAt: 1, updatedAt: 1 },
        { id: 'folder:migrated', name: '', order: 1, createdAt: 2, updatedAt: 3 },
      ],
      [
        { id: 'c', folderId: 'folder:c', name: 'Coreo', trackIds: ['b', 'a'], order: 0, createdAt: 1, updatedAt: 1 },
        { id: 'p', folderId: 'folder:migrated', name: 'Ronda', trackIds: ['a'], order: 0, createdAt: 2, updatedAt: 3 },
      ],
    ];
    expect(await lists()).toEqual(expected);
    expect(await db.workouts.get('w')).toEqual({ ...workout, folders: {} });
    await restoreBackup([old]);
    expect(await lists()).toEqual(expected);
  });

  it('una playlist que se movió queda donde está, y no vuelve vacía la carpeta que se borró', async () => {
    await seed();
    const [file] = (await backupFiles()) as [File];
    const { id } = (await db.collections.toArray())[0]!;
    const folder = await createFolder('Otra');
    await moveCollection(id, folder);
    await deleteFolder((await listFolders())[0]!.id);
    await restoreBackup([file]);
    expect(await listFolders()).toMatchObject([{ name: 'Otra' }]);
    expect(await db.collections.get(id)).toMatchObject({ folderId: folder });
  });

  it('lo que se suma va después de las carpetas que ya hay', async () => {
    await seed();
    const [file] = (await backupFiles()) as [File];
    await clear();
    await createFolder('Tango');
    await restoreBackup([file]);
    expect((await listFolders()).map(({ name }) => name)).toEqual(['Tango', 'Shows']);
  });

  it('devuelve las portadas elegidas y el orden de Inicio, sin pisar los de ahora', async () => {
    await seed();
    const [file] = (await backupFiles()) as [File];
    const { id } = (await db.collections.toArray())[0]!;
    await clear();
    await restoreBackup([file]);
    const [cover] = await listPlaylistCovers();
    expect(cover).toMatchObject({ playlistId: id });
    expect([await cover!.image.text(), cover!.image.type]).toEqual(['portada', 'image/jpeg']);
    expect((await db.settings.get('homeLayout'))?.value).toEqual([`playlist:${id}`, 'dance:samba']);

    await editCollection(id, { name: 'Práctica', image: new Blob(['otra'], { type: 'image/jpeg' }) });
    await db.settings.put({ key: 'homeLayout', value: ['dance:jive'] });
    await restoreBackup([file]);
    expect(await (await listPlaylistCovers())[0]!.image.text()).toBe('otra');
    expect((await db.settings.get('homeLayout'))?.value).toEqual(['dance:jive']);
  });

  it('después de perder todo, devuelve la música y la configuración', async () => {
    await seed();
    const before = await read();
    const progress = vi.fn();
    const [file] = (await backupFiles(undefined, progress)) as [File];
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
    const names = [...(await readZip((await backupFiles())[0]!))!.keys()];
    expect(names.toSorted()).toEqual(['finalround.json', 'musica/TEMA (2).wav', 'musica/Tema.wav', 'musica/X - A_B_ ¿sí_.mp3']);
  });

  it('un tema sin audio no impide hacer la copia', async () => {
    await seed();
    await db.audioFiles.delete('b');
    const [file] = (await backupFiles()) as [File];
    await clear();
    expect(await restoreBackup([file])).toMatchObject({ added: 1 });
    expect((await db.collections.toArray())[0]!.trackIds).toEqual(['a']);
  });

  describe('lo que no se puede leer', () => {
    beforeEach(() => () => vi.restoreAllMocks());

    it('una canción queda afuera, se dice cuál, y el resto se copia', async () => {
      await seed();
      breakAudio(['a']);
      const progress = vi.fn();
      const { files, skipped } = await createBackup(undefined, progress);
      expect(skipped).toEqual(['Samba']);
      expect(progress).toHaveBeenLastCalledWith(2, 2);
      expect([...(await readZip(files[0]!))!.keys()].filter((name) => name.startsWith('musica/'))).toEqual(['musica/Rumba.mp3']);
      vi.restoreAllMocks();
      await clear();
      expect(await restoreBackup(files)).toEqual({ added: 1, existing: 0, damaged: 0, missing: 0 });
    });

    it('si no se pudo leer ninguna canción, no ofrece una copia vacía', async () => {
      await seed();
      breakAudio(['a', 'b']);
      await expect(createBackup()).rejects.toThrow();
    });

    it('ni la foto ni una portada impiden la copia', async () => {
      await seed();
      const [cover] = await listPlaylistCovers();
      vi.spyOn(db.playlistCovers, 'toArray').mockResolvedValue([{ ...cover!, image: unreadable('image/jpeg') }]);
      const get = db.settings.get.bind(db.settings) as (key: string) => Promise<unknown>;
      vi.spyOn(db.settings, 'get').mockImplementation(((key: string) =>
        key === 'profile' ? Promise.resolve({ key, value: { name: 'Ana', description: '', photo: unreadable('image/jpeg') } }) : get(key)) as never);
      const { files, skipped } = await createBackup();
      expect(skipped).toEqual([]);
      vi.restoreAllMocks();
      await clear();
      expect(await restoreBackup(files)).toMatchObject({ added: 2 });
      expect(await loadProfile()).toMatchObject({ name: 'Ana', photo: null });
      expect(await listPlaylistCovers()).toEqual([]);
    });
  });

  it('sin espacio para guardar lo practicado, igual se puede hacer la copia', async () => {
    await seed();
    vi.stubGlobal('navigator', { userAgent: 'Android', maxTouchPoints: 5 });
    savePractice.mockRejectedValueOnce(new DOMException('', 'QuotaExceededError'));
    await startBackup();
    vi.unstubAllGlobals();
    expect(useBackupStore.getState().state).toMatchObject({ step: 'ready', skipped: [] });
  });

  describe('un emoji justo en el corte del nombre', () => {
    const title = `${'x'.repeat(99)}😀 fin`;
    beforeEach(() => addTrack(makeTrack({ id: 'a', title, mime: 'audio/mpeg', fingerprint: 'fa' }), audio('a'), null));

    it('no deja la canción sin restaurar', async () => {
      const files = await backupFiles();
      await clear();
      expect(await restoreBackup(files)).toEqual({ added: 1, existing: 0, damaged: 0, missing: 0 });
      expect((await db.tracks.get('a'))?.title).toBe(title);
    });

    it('tampoco en una copia de la 0.8.1 o anterior', async () => {
      const entries = (await readZip((await backupFiles())[0]!))!;
      const manifest = JSON.parse(await entries.get('finalround.json')!.blob.text());
      // Lo que quedaba en los datos; en el ZIP, `TextEncoder` lo escribe como U+FFFD.
      manifest.tracks[0].file = `musica/${title.slice(0, 100)}.mp3`;
      const old = await createZip([
        { name: manifest.tracks[0].file, blob: audio('a') },
        { name: 'finalround.json', blob: new Blob([JSON.stringify(manifest)]) },
      ]);
      expect((await readZip(old))!.has(manifest.tracks[0].file)).toBe(false);
      await clear();
      expect(await restoreBackup([old])).toEqual({ added: 1, existing: 0, damaged: 0, missing: 0 });
    });
  });

  it('una playlist que quedó sin carpeta entra en la copia, y la base no se toca', async () => {
    await seed();
    const loose = { id: 'vieja', kind: 'playlist', name: 'Ronda', trackIds: ['a'], createdAt: 1, updatedAt: 1 };
    await db.collections.bulkAdd([loose as unknown as Collection, { ...loose, id: 'otra', name: 'Vals', folderId: 'borrada', order: 0 } as Collection]);
    const before = await lists();
    const files = await backupFiles();
    expect(await lists()).toEqual(before);
    await clear();
    await restoreBackup(files);
    expect(await listFolders()).toMatchObject([{ name: 'Shows', order: 0 }, { id: 'folder:migrated', name: '', order: 1 }]);
    expect(await db.collections.where('folderId').equals('folder:migrated').toArray()).toEqual([
      { id: 'otra', folderId: 'folder:migrated', name: 'Vals', trackIds: ['a'], order: 1, createdAt: 1, updatedAt: 1 },
      { id: 'vieja', folderId: 'folder:migrated', name: 'Ronda', trackIds: ['a'], order: 0, createdAt: 1, updatedAt: 1 },
    ]);
  });

  it('para el conteo de uso, restaurar no suma las carpetas ni las playlists de la copia', async () => {
    const { parts } = await inParts();
    vi.mocked(countUse).mockClear();
    await restoreBackup(parts);
    expect(await db.collections.count()).toBe(1);
    expect(countUse).not.toHaveBeenCalled();
  });

  it('restaurar dos veces no duplica nada', async () => {
    await seed();
    const [file] = (await backupFiles()) as [File];
    expect(await restoreBackup([file])).toEqual({ added: 0, existing: 2, damaged: 0, missing: 0 });
    for (const [table, count] of [[db.tracks, 2], [db.folders, 1], [db.collections, 1], [db.playlistCovers, 1], [db.simulations, 1], [db.routines, 1], [db.workouts, 1]] as const) {
      expect(await table.count(), table.name).toBe(count);
    }
  });

  it('si la canción ya se volvió a importar, completa lo que falta y las listas apuntan a ella', async () => {
    await seed();
    const [file] = (await backupFiles()) as [File];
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
    const [file] = (await backupFiles()) as [File];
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
    const data = await bytes((await backupFiles())[0]!);
    const at = Buffer.from(data).indexOf('audio de a');
    data[at] = 0;
    await clear();
    expect(await restoreBackup([new Blob([data])])).toEqual({ added: 1, existing: 0, damaged: 1, missing: 0 });
    expect((await db.tracks.toArray()).map(({ id }) => id)).toEqual(['b']);
  });

  it('rechaza lo que no es una copia sin tocar la biblioteca', async () => {
    await seed();
    const [file] = (await backupFiles()) as [File];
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
      await withManifest(file, (manifest) => delete manifest.collections[0].folderId),
      await withManifest(file, (manifest) => (manifest.folders = [])),
      await withManifest(file, (manifest) => (manifest.folders[0].order = 'primera')),
      await withManifest(file, (manifest) => (manifest.homeLayout = ['dance:tarantela'])),
      await withManifest(file, (manifest) => delete manifest.workouts[0].folders),
      await withManifest(file, (manifest) => (manifest.workouts[0].folders.f.dances = { tarantela: 1 })),
      await withManifest(file, (manifest) => (manifest.playlistCovers[0].mime = 'text/html')),
    ];
    for (const [index, blob] of bad.entries()) {
      await expect(restoreBackup([blob]), String(index)).rejects.toMatchObject({ reason: 'invalid' });
    }
    for (const table of db.tables) expect(await table.count(), table.name).toBe(0);
  });

  it('una copia de una versión más nueva pide actualizar', async () => {
    await seed();
    const file = await withManifest((await backupFiles())[0]!, (manifest) => (manifest.schemaVersion += 1));
    await expect(restoreBackup([file])).rejects.toMatchObject({ reason: 'newer' });
  });

  it('sin lugar para la música que falta, avisa antes de empezar', async () => {
    await seed();
    const [file] = (await backupFiles()) as [File];
    await clear();
    await expect(restoreBackup([file], undefined, async () => 5)).rejects.toMatchObject({ reason: 'quota' });
    expect(await db.tracks.count()).toBe(0);
  });

  it('avisa que cambiaron las preferencias', async () => {
    await seed();
    const [file] = (await backupFiles()) as [File];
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
