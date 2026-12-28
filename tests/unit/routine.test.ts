import { describe, expect, it } from 'vitest';
import type { Collection } from '@/domain/collection';
import type { DanceId } from '@/domain/dances';
import type { Folder, PlaylistOrigin } from '@/domain/folder';
import {
  MAX_FINALS, MIN_DANCE_SEC, addFinal, blockSeconds, completeFinals, countFinals, createRoutine, danceLimits, finalPlaces, isSameFinal, isSamePlan, isUnconfigured, moveBlock, pickFinalSong, redistribute, refit, removeBlock, replaceFinal,
  routineBalance, routineProblems, setBlockDuration, setFinals, setTotal, setPlaylistSongs, setWarmup, toggleDance, planToSave, togglePlaylist, withPlaylistSongs, type DanceBlock, type RoutinePlan,
} from '@/domain/routine';
import { carryOver, firstItemOf, otherSong, songsFor, nextBlockItem, planRun, planUpcoming, replaceUpcoming, routinePosition, type RoutineRun } from '@/domain/routineRun';
import { applyDurationToAll, createSetup, setupSeconds, type SimulationSetup } from '@/domain/simulation';
import { planSongs } from '@/domain/songPlan';
import { buildTimeline } from '@/domain/timeline';
import { makeTrack, withMarks } from '../helpers/tracks';

const MIN = 60;
const song = (id: string, danceId: DanceId | null, durationSec = 200) => makeTrack({ id, title: id, danceId, durationSec });

/** Diez minutos justos: 5 × 112 + 4 × 10. El Paso Doble llega a 112 con su 2.º Highlight y el fade. */
const setup: SimulationSetup = applyDurationToAll(createSetup('latin'), 112);
const filled: SimulationSetup = { ...setup, slots: setup.slots.map((slot) => ({ ...slot, trackId: `f-${slot.danceId}` })) };
const finalTracks = setup.slots.map(({ danceId }) => (danceId === 'pasoDoble' ? withMarks(song(`f-${danceId}`, danceId), 107) : song(`f-${danceId}`, danceId)));
const final = { setup: filled, name: null };

const build = (...edits: ((plan: RoutinePlan) => RoutinePlan)[]) => edits.reduce((plan, edit) => edit(plan), createRoutine());
const dance = (id: DanceId) => (plan: RoutinePlan) => toggleDance(plan, id, finalTracks);
const withFinal = (plan: RoutinePlan) => addFinal(plan, final, finalTracks);
const order = (plan: RoutinePlan) => plan.blocks.map(({ id }) => id);
const places = (plan: RoutinePlan) => finalPlaces(plan, 'final-1').map(({ to, after }) => [to, after?.id ?? null]);
const minutes = (plan: RoutinePlan) => plan.blocks.map((block) => [block.id, blockSeconds(block, finalTracks) / MIN]);

const set = (id: DanceId, mins: number) => (plan: RoutinePlan) => setBlockDuration(plan, id, mins * MIN, finalTracks);
const danceSum = (plan: RoutinePlan) => plan.blocks.reduce((sum, block) => sum + (block.kind === 'dance' ? block.durationSec : 0), 0);
const warm = (mins: number) => (plan: RoutinePlan) => setWarmup(plan, { durationSec: mins * MIN, trackIds: ['x'] }, finalTracks);

describe('reparto del tiempo', () => {
  it('60 minutos, Samba, Cha-Cha-Cha y una final de 10: 25, 25 y 10', () => {
    expect(setupSeconds(filled, finalTracks)).toBe(10 * MIN);
    const plan = build(dance('samba'), dance('chaChaCha'), withFinal);
    expect(minutes(plan)).toEqual([['samba', 25], ['chaChaCha', 25], ['final-1', 10]]);
    expect(routineBalance(plan, finalTracks)).toEqual({ usedSec: 3600, spareSec: 0 });
  });

  it('descuenta también el calentamiento, que va primero', () => {
    const plan = build(dance('samba'), withFinal, dance('jive'), (p) => setWarmup(p, { durationSec: 300, trackIds: ['x'] }, finalTracks));
    expect(minutes(plan)).toEqual([['warmup', 5], ['samba', 22.5], ['jive', 22.5], ['final-1', 10]]);
    expect(minutes(setWarmup(plan, null, finalTracks))[0]).toEqual(['samba', 25]);
  });

  it('los segundos que sobran van a los primeros y no se pierde ninguno', () => {
    const plan = build((p) => setTotal(p, 15 * MIN, []), dance('samba'), dance('rumba'), dance('jive'), dance('tango'), dance('quickstep'), dance('slowWaltz'), dance('chaChaCha'));
    const seconds = plan.blocks.map((block) => blockSeconds(block, []));
    expect(seconds).toEqual([129, 129, 129, 129, 128, 128, 128]);
    expect(routineBalance(plan, []).spareSec).toBe(0);
  });

  it('una final con una canción corta dura menos, y ese tiempo pasa a los ritmos', () => {
    const tracks = finalTracks.map((track) => (track.danceId === 'jive' ? { ...track, durationSec: 52 } : track));
    const plan = addFinal(toggleDance(createRoutine(), 'samba', tracks), final, tracks);
    expect(plan.blocks.map((block) => blockSeconds(block, tracks))).toEqual([3060, 540]);
  });

  it('al reconocerse los Highlights cambia lo que dura la final, y los ritmos lo absorben', () => {
    const before = finalTracks.map((track) => (track.danceId === 'pasoDoble' ? { ...track, highlights: undefined } : track));
    const plan = addFinal(toggleDance(createRoutine(), 'samba', before), final, before);
    expect(routineBalance(plan, finalTracks).spareSec).not.toBe(0);
    const fitted = refit(plan, finalTracks);
    expect(fitted.blocks.map((block) => blockSeconds(block, finalTracks))).toEqual([3000, 600]);
    // Sin cambios, devuelve el mismo plan: no dispara otra edición.
    expect(refit(fitted, finalTracks)).toBe(fitted);
    const full = [withFinal, withFinal, withFinal, dance('samba')].reduce((p, edit) => edit(p), setTotal(createRoutine(), 15 * MIN, []));
    expect(refit(full, finalTracks)).toBe(full);
    const onlyFinal = addFinal(createRoutine(), final, before);
    expect(refit(onlyFinal, finalTracks)).toBe(onlyFinal);
  });

  it('el Highlight elegido viaja con la final', () => {
    const third = { ...final, setup: { ...filled, highlight: 3 as const } };
    const long = finalTracks.map((track) => ({ ...track, durationSec: 300 }));
    const plan = addFinal(createRoutine(), third, long);
    const [item] = planRun(plan, long).items;
    expect(item).toMatchObject({ kind: 'final', seconds: 600 + 107 / 2 });
    expect(item?.kind === 'final' && item.plan.songs.find(({ danceId }) => danceId === 'pasoDoble')).toMatchObject({ fadeFromSec: 160.5 });
    expect(isSameFinal(final, third)).toBe(false);
  });

  it('el total va de a 15 minutos, desde 15', () => {
    expect(setTotal(createRoutine(), 0, []).totalSec).toBe(15 * MIN);
    expect(setTotal(createRoutine(), 76 * MIN, []).totalSec).toBe(75 * MIN);
  });
});

describe('tiempos a mano', () => {
  it('30 minutos para dos: subir Samba a 20 deja Cha-Cha-Cha en 10, y al revés', () => {
    const plan = build((p) => setTotal(p, 30 * MIN, []), dance('samba'), dance('chaChaCha'));
    expect(minutes(plan)).toEqual([['samba', 15], ['chaChaCha', 15]]);
    expect(minutes(set('samba', 20)(plan))).toEqual([['samba', 20], ['chaChaCha', 10]]);
    expect(minutes(set('samba', 5)(plan))).toEqual([['samba', 5], ['chaChaCha', 25]]);
  });

  it('los demás ceden en proporción a lo que tenían', () => {
    const plan = build(dance('samba'), dance('rumba'), dance('jive'), set('samba', 30));
    expect(minutes(plan)).toEqual([['samba', 30], ['rumba', 15], ['jive', 15]]);
    expect(minutes(set('rumba', 30)(plan))).toEqual([['samba', 20], ['rumba', 30], ['jive', 10]]);
  });

  it('el calentamiento y las finales no cambian nunca', () => {
    const plan = build(dance('samba'), dance('rumba'), withFinal, warm(5));
    for (const mins of [0, 1, 12.5, 40, 999]) {
      const next = set('samba', mins)(plan);
      expect([next.blocks[0], next.blocks.at(-1)]).toEqual([plan.blocks[0], plan.blocks.at(-1)]);
      expect(danceSum(next)).toBe(45 * MIN);
    }
  });

  it('nadie baja del minuto, y el tope deja ese minuto a los demás', () => {
    const plan = build((p) => setTotal(p, 15 * MIN, []), dance('samba'), dance('rumba'), dance('jive'));
    expect(danceLimits(plan, [])).toEqual({ min: MIN, max: 13 * MIN });
    expect(minutes(set('jive', 500)(plan))).toEqual([['samba', 1], ['rumba', 1], ['jive', 13]]);
    expect(minutes(set('jive', -5)(plan))).toEqual([['samba', 7], ['rumba', 7], ['jive', 1]]);
    expect(setBlockDuration(plan, 'jive', Number.NaN, [])).toBe(plan);
    expect(setBlockDuration(plan, 'tango', 600, [])).toBe(plan);
  });

  it('un ritmo solo ocupa todo: no hay con quién compensar', () => {
    const plan = build(dance('samba'));
    expect(set('samba', 10)(plan)).toBe(plan);
  });

  it('miles de cambios al azar: siempre segundos enteros, sin bajar del mínimo y con la misma suma', () => {
    let value = 7;
    const random = () => ((value = (value * 9301 + 49297) % 233280) / 233280);
    const ids: DanceId[] = ['samba', 'chaChaCha', 'rumba', 'pasoDoble', 'jive', 'slowWaltz', 'tango', 'vienneseWaltz', 'slowFoxtrot', 'quickstep'];
    let plan = build((p) => setTotal(p, 45 * MIN, []), ...ids.map(dance), withFinal, warm(7));
    for (let step = 0; step < 3000; step += 1) {
      plan = setBlockDuration(plan, ids[Math.floor(random() * 10)]!, random() * 3000 - 200, finalTracks);
      const seconds = plan.blocks.flatMap((block) => (block.kind === 'dance' ? [block.durationSec] : []));
      expect(seconds.every((each) => Number.isInteger(each) && each >= MIN_DANCE_SEC)).toBe(true);
      expect(danceSum(plan)).toBe(28 * MIN);
    }
  });

  it('si cambia lo disponible, se conservan las proporciones', () => {
    const edited = build(dance('samba'), dance('chaChaCha'), set('samba', 40));
    expect(minutes(setTotal(edited, 90 * MIN, []))).toEqual([['samba', 60], ['chaChaCha', 30]]);
    expect(minutes(withFinal(edited)).map(([, mins]) => Math.round(Number(mins)))).toEqual([33, 17, 10]);
    expect(routineBalance(withFinal(edited), finalTracks).spareSec).toBe(0);
    // Un ritmo nuevo entra con una parte igual.
    expect(minutes(dance('rumba')(edited)).map(([, mins]) => Math.round(Number(mins)))).toEqual([27, 13, 20]);
    expect(minutes(removeBlock(edited, 'chaChaCha', []))).toEqual([['samba', 60]]);
  });

  it('una rutina guardada con tiempos sueltos se abre igual, y al ajustarla vuelve a sumar justo', () => {
    // Así las dejaba la versión 0.3.0: sin compensar.
    const base = build(dance('samba'), dance('chaChaCha'));
    const old: RoutinePlan = {
      ...base,
      customTimes: true,
      blocks: base.blocks.map((block) => (block.id === 'samba' ? { ...block, durationSec: 10 * MIN } : block) as typeof block),
    };
    expect(routineBalance(old, []).spareSec).toBe(20 * MIN);
    expect(routineProblems(old, finalTracks)).toEqual([]);
    expect(minutes(set('samba', 11)(old))).toEqual([['samba', 11], ['chaChaCha', 49]]);
  });

  it('volver a repartir, o quitar todos los ritmos, recupera el cálculo', () => {
    const edited = build(dance('samba'), dance('chaChaCha'), set('samba', 10));
    expect(minutes(redistribute(edited, []))).toEqual([['samba', 30], ['chaChaCha', 30]]);
    const empty = removeBlock(removeBlock(edited, 'samba', []), 'chaChaCha', []);
    expect(empty.customTimes).toBe(false);
  });
});

describe('finales y orden', () => {
  it('hasta tres, cada una con su lugar, y mover no cambia los tiempos', () => {
    const plan = build(dance('samba'), withFinal, withFinal, withFinal, withFinal);
    expect(countFinals(plan)).toBe(MAX_FINALS);
    const moved = moveBlock(plan, 3, 0);
    expect(minutes(moved)).toEqual([['final-3', 10], ['samba', 30], ['final-1', 10], ['final-2', 10]]);
    // El número liberado se vuelve a usar, sin repetir ids.
    const again = withFinal(removeBlock(moved, 'final-1', finalTracks));
    expect(again.blocks.map(({ id }) => id)).toEqual(['final-3', 'samba', 'final-2', 'final-1']);
  });

  it('cambiar la configuración de una final la deja en su lugar y reparte de nuevo', () => {
    const plan = moveBlock(build(dance('samba'), withFinal), 1, 0);
    const longer = { setup: { ...filled, restSec: 40 }, name: 'Semifinal' };
    const replaced = replaceFinal(plan, 'final-1', longer, finalTracks);
    expect(minutes(replaced)).toEqual([['final-1', 12], ['samba', 48]]);
    expect(replaced.blocks[0]).toMatchObject({ name: 'Semifinal' });
  });
});

describe('lo que impide empezar', () => {
  it('nada elegido, o solo calentamiento', () => {
    expect(routineProblems(createRoutine(), [])).toEqual([{ kind: 'empty' }]);
    const warmup = setWarmup(createRoutine(), { durationSec: 300, trackIds: ['borrada'] }, []);
    expect(routineProblems(warmup, [])).toEqual([{ kind: 'empty' }, { kind: 'warmupNoSongs', blockId: 'warmup' }]);
  });

  it('las finales no dejan lugar: informa cuánto sobra y no achica nada', () => {
    const plan = build((p) => setTotal(p, 15 * MIN, []), dance('samba'), withFinal, withFinal);
    expect(minutes(plan)).toEqual([['samba', 1], ['final-1', 10], ['final-2', 10]]);
    expect(routineProblems(plan, finalTracks)).toEqual([{ kind: 'overTime', seconds: 6 * MIN }]);
  });

  it('ritmos sin canciones y finales incompletas; que sobre tiempo no impide', () => {
    const plan = build(dance('samba'), dance('tango'), (p) => addFinal(p, { setup, name: null }, finalTracks));
    expect(routineProblems(plan, finalTracks)).toEqual([
      { kind: 'noSongs', blockId: 'tango', danceId: 'tango' },
      { kind: 'finalIncomplete', blockId: 'final-1', missing: 5 },
    ]);
    const one = build(dance('samba'));
    const spare: RoutinePlan = { ...one, blocks: [{ ...one.blocks[0]!, durationSec: 600 } as DanceBlock] };
    expect(routineProblems(spare, finalTracks)).toEqual([]);
    expect(routineProblems(spare, [song('rota', 'samba', Number.NaN), song('nada', 'samba', 0)])).toMatchObject([{ kind: 'noSongs' }]);
  });
});

const total = (songs: { playsSec: number }[]) => songs.reduce((sum, { playsSec }) => sum + playsSec, 0);

describe('canciones de un bloque', () => {
  const abc = [song('a', 'samba'), song('b', 'samba', 170), song('c', 'samba', 230)];

  it('llena justo el tiempo, sin repetir hasta agotar y nunca dos veces seguidas', () => {
    for (let seed = 0; seed < 50; seed += 1) {
      let value = seed;
      const random = () => ((value = (value * 9301 + 49297) % 233280) / 233280);
      const songs = planSongs(abc, 1500, random);
      expect(total(songs)).toBeCloseTo(1500, 6);
      const ids = songs.map(({ track }) => track.id);
      expect(new Set(ids.slice(0, 3)).size).toBe(3);
      expect(ids.some((id, index) => id === ids[index + 1])).toBe(false);
      expect(songs.every(({ playsSec }) => playsSec >= 30 - 1e-6)).toBe(true);
    }
  });

  it('solo se corta la última', () => {
    const songs = planSongs(abc, 480, null);
    expect(songs.map(({ track, playsSec, cut }) => [track.id, playsSec, cut])).toEqual([['a', 200, false], ['b', 170, false], ['c', 110, true]]);
  });

  it('un resto muy corto se alarga con tiempo de la anterior', () => {
    const songs = planSongs(abc, 375, null);
    expect(songs.map(({ playsSec, cut }) => [playsSec, cut])).toEqual([[200, false], [145, true], [30, true]]);
  });

  it('con canciones apenas más largas que el mínimo, ceden varias', () => {
    const songs = planSongs([song('a', null, 40), song('b', null, 40), song('c', null, 40)], 125, null);
    expect(songs.map(({ playsSec }) => playsSec)).toEqual([35, 30, 30, 30]);
  });

  it('tolera una sola canción, muy cortas y ninguna', () => {
    expect(planSongs([song('a', 'samba', 100)], 300, () => 0.9)).toHaveLength(3);
    const short = planSongs([song('a', 'samba', 1)], 3600, () => 0.9);
    expect(total(short)).toBeCloseTo(3600, 6);
    expect(planSongs([], 300, () => 0)).toEqual([]);
    // Un resto de menos de un segundo no se oye como canción.
    expect(planSongs([song('a', 'samba', 299.6)], 300, null)).toHaveLength(1);
    expect(planSongs([song('a', 'samba', 500)], 20, null)).toMatchObject([{ playsSec: 20, cut: true }]);
  });
});

describe('finales de la rutina', () => {
  it('se ofrecen todos los lugares, menos antes del calentamiento, y moverla la deja ahí', () => {
    const plan = build(dance('samba'), dance('rumba'), withFinal);
    expect(places(plan)).toEqual([[0, null], [1, 'samba'], [2, 'rumba']]);
    expect(order(moveBlock(plan, 2, 1))).toEqual(['samba', 'final-1', 'rumba']);
    const heated = setWarmup(plan, { durationSec: 300, trackIds: [] }, finalTracks);
    expect(places(heated)).toEqual([[1, 'warmup'], [2, 'samba'], [3, 'rumba']]);
    // Si ya la arrastraron ahí, su lugar tiene que figurar.
    expect(places(moveBlock(heated, 3, 0))[0]).toEqual([0, null]);
  });

  it('cambiar la cantidad agrega al final y quita la última, sin tocar las demás', () => {
    const one = moveBlock(build(dance('samba'), withFinal), 1, 0);
    const three = setFinals(one, 3, final, finalTracks);
    expect(order(three)).toEqual(['final-1', 'samba', 'final-2', 'final-3']);
    expect(order(setFinals(three, 1, final, finalTracks))).toEqual(['final-1', 'samba']);
    expect(countFinals(setFinals(three, 9, final, finalTracks))).toBe(MAX_FINALS);
    expect(blockSeconds(setFinals(three, 0, final, finalTracks).blocks[0]!, finalTracks)).toBe(60 * MIN);
  });

  it('la incompleta toma la configuración del simulador cuando se completa; las completas y las guardadas no', () => {
    const standard = createSetup('standard');
    const partial = build(dance('samba'), (p) => addFinal(p, { setup, name: null }, finalTracks), (p) => addFinal(p, { setup, name: 'Copa' }, finalTracks));
    expect(completeFinals(partial, { latin: setup, standard }, finalTracks)).toBe(partial);
    const done = completeFinals(partial, { latin: filled, standard }, finalTracks);
    expect(done.blocks[1]).toMatchObject({ setup: filled, name: null });
    expect(done.blocks[2]).toBe(partial.blocks[2]);
    const longer = applyDurationToAll(filled, 120);
    expect(completeFinals(done, { latin: longer, standard }, finalTracks)).toBe(done);
  });

  it('una final ya configurada nunca se reemplaza, aunque le falte una canción', () => {
    const standard = createSetup('standard');
    const longer = { ...applyDurationToAll(filled, 90), restSec: 60 };
    const left = finalTracks.filter(({ danceId }) => danceId !== 'jive');
    const plan = build(dance('samba'), withFinal);
    expect(isUnconfigured({ setup, name: null })).toBe(true);
    expect(isUnconfigured(final)).toBe(false);
    // Eliminada, o cambiada de baile.
    expect(completeFinals(plan, { latin: longer, standard }, [...left, song('nueva', 'jive')])).toBe(plan);
    expect(completeFinals(plan, { latin: longer, standard }, [...left, song('f-jive', 'samba'), song('nueva', 'jive')])).toBe(plan);
  });

  it('elegir la canción que falta cambia solo ese baile, también en una final guardada', () => {
    const tracks = [...finalTracks.filter(({ danceId }) => danceId !== 'jive'), song('nueva', 'jive', 52)];
    const saved = { setup: { ...filled, restSec: 20 }, name: 'Copa' };
    const plan = [(p: RoutinePlan) => toggleDance(p, 'samba', tracks), (p: RoutinePlan) => addFinal(p, saved, tracks)].reduce((p, edit) => edit(p), createRoutine());
    const picked = pickFinalSong(plan, 'final-1', 'jive', 'nueva', tracks);
    expect(picked.blocks[1]).toEqual({
      ...plan.blocks[1],
      setup: { ...saved.setup, slots: saved.setup.slots.map((slot) => (slot.danceId === 'jive' ? { ...slot, trackId: 'nueva' } : slot)) },
    });
    expect(routineProblems(picked, tracks)).toEqual([]);
    // La canción nueva es más corta: ese minuto pasa al ritmo.
    expect(blockSeconds(picked.blocks[0]!, tracks) - blockSeconds(plan.blocks[0]!, tracks)).toBe(60);
  });

  it('reconoce cambios sin guardar y copias distintas de la configuración actual', () => {
    const plan = build(dance('samba'), withFinal);
    expect(isSamePlan(plan, structuredClone(plan))).toBe(true);
    expect(isSamePlan(plan, moveBlock(plan, 0, 1))).toBe(false);
    expect(isSamePlan({ ...plan, customTimes: true }, plan)).toBe(true);
    expect(isSameFinal(final, { setup: structuredClone(filled), name: null })).toBe(true);
    expect(isSameFinal(final, { setup: filled, name: 'Copa' })).toBe(false);
    expect(isSameFinal(final, { setup, name: null })).toBe(false);
  });
});

describe('posición durante la rutina', () => {
  const tracks = [...finalTracks, song('w1', null, 100), song('w2', 'tango', 100)];
  const plan = build(
    dance('samba'),
    withFinal,
    (p) => setWarmup(p, { durationSec: 150, trackIds: ['w2', 'borrada', 'w1'] }, tracks),
    (p) => ({ ...p, blocks: p.blocks.map((block) => (block.kind === 'dance' ? { ...block, durationSec: 300 } : block)) }),
  );
  const planned = planRun(plan, tracks, () => 0);
  const timeline = buildTimeline(Array.from({ length: 5 }, () => 112), 10, 1);
  const run: RoutineRun = {
    ...planned,
    items: planned.items.map((item) => (item.kind === 'final' ? { ...item, timeline } : item)),
  };

  it('arma los elementos de cada bloque; el calentamiento respeta el orden elegido', () => {
    expect(run.items.map((item) => [item.block, item.kind === 'song' ? item.song.trackId : 'final', item.seconds])).toEqual([
      [0, 'w2', 100], [0, 'w1', 50], [1, 'f-samba', 200], [1, 'f-samba', 100], [2, 'final', 600],
    ]);
    expect([firstItemOf(run, 1), nextBlockItem(run, 0), nextBlockItem(run, 3), nextBlockItem(run, 4)]).toEqual([2, 2, 4, -1]);
  });

  it('informa actividad, canción, restante, siguiente y progreso', () => {
    expect(routinePosition(run, 0, 30, 30)).toMatchObject({
      blockIndex: 0, block: { kind: 'warmup' }, nextBlock: { id: 'samba' }, song: { trackId: 'w2' }, nextSong: { trackId: 'w1' },
      blockRemainingSec: 120, blockSec: 150, elapsedSec: 30, totalSec: 1050,
    });
    expect(routinePosition(run, 3, 50, 250)).toMatchObject({ blockRemainingSec: 50, nextSong: null, nextBlock: { kind: 'final' }, elapsedSec: 400 });
    expect(routinePosition(run, 4, 115, 0)).toMatchObject({
      resting: true, song: { danceId: 'chaChaCha' }, nextSong: { danceId: 'samba' }, songRemainingSec: 7, blockRemainingSec: 485, nextBlock: null,
    });
    expect(routinePosition(run, 4, 9999, 0)?.progress).toBe(1);
    expect(routinePosition({ blocks: [], items: [], blockSec: [] }, 0, 0, 0)).toBeNull();
  });

  it('el tiempo del ritmo va con el reloj, no con la canción', () => {
    expect(routinePosition(run, 2, 20, 120)).toMatchObject({ blockRemainingSec: 180, songRemainingSec: 180, elapsedSec: 270 });
    expect(routinePosition(run, 2, 20, 999)).toMatchObject({ blockRemainingSec: 0, elapsedSec: 450 });
  });

  it('lo que le queda a una actividad pasa al próximo ritmo; sin ninguno, el total se acorta', () => {
    // El calentamiento dejó 40 s: van a Samba.
    expect(carryOver(run, 0, 40)).toMatchObject({ to: 1, run: { blockSec: [110, 340, 600] } });
    // Después de Samba solo queda la final, que no se estira.
    expect(carryOver(run, 1, 40)).toMatchObject({ to: -1, run: { blockSec: [150, 260, 600] } });
    // Una final en el medio no frena el traspaso.
    const moved = { ...run, blocks: [run.blocks[1]!, run.blocks[2]!, { ...run.blocks[1]!, id: 'rumba' }], blockSec: [300, 600, 300] };
    expect(carryOver(moved, 0, 240).run.blockSec).toEqual([60, 600, 540]);
  });

  it('completa con las que menos sonaron y conserva lo que no cambió', () => {
    const three = [song('a', 'samba'), song('b', 'samba'), song('c', 'samba')];
    const samba = planRun({ totalSec: 500, blocks: [{ id: 'samba', kind: 'dance', danceId: 'samba', durationSec: 400 }], customTimes: false }, three, () => 0);
    const [first, second] = samba.items;
    const longer = planUpcoming(samba, 0, 500, three, () => 0);
    expect(longer[0]).toBe(second);
    expect(new Set([first, ...longer.slice(0, 2)].map((item) => item?.kind === 'song' && item.song.trackId)).size).toBe(3);
    expect(longer.reduce((sum, { seconds }) => sum + seconds, 0)).toBe(500);
    expect(planUpcoming(samba, 0, 10, three, () => 0)).toEqual([]);
    expect(replaceUpcoming(samba, 0, longer).items).toEqual([first, ...longer]);
  });

  it('después de repetir una a mano, lo que completa no repite enseguida la que suena ni la última elegida', () => {
    const three = [song('a', 'samba', 100), song('b', 'samba', 100), song('c', 'samba', 100)];
    const samba = planRun({ totalSec: 900, blocks: [{ id: 'samba', kind: 'dance', danceId: 'samba', durationSec: 300 }], customTimes: false }, three, () => 0);
    const item = (id: string) => ({ ...samba.items.find((other) => other.kind === 'song' && other.song.trackId === id)! });
    for (const ids of [['a', 'a', 'b'], ['a', 'a', 'b', 'c']]) {
      const repeated = { ...samba, items: ids.map(item) };
      for (let step = 0; step < 20; step += 1) {
        const next = planUpcoming(repeated, 2, 400, three, () => step / 20);
        const heard = ['b', ...next.map((other) => other.song.trackId)];
        expect(heard.some((id, index) => id === heard[index + 1])).toBe(false);
        expect(heard[1]).toBe('c');
      }
    }
  });
});

const block = (plan: RoutinePlan) => plan.blocks.find(({ id }) => id === 'playlist-m')!;

describe('playlists propias', () => {
  const stamp = { order: 0, createdAt: 1, updatedAt: 1 };
  const folders: Folder[] = [{ id: 'f', name: 'Tango', ...stamp }, { id: 'g', name: 'Shows', ...stamp, order: 1 }];
  const list = (id: string, folderId: string, name: string, trackIds: string[]): Collection => ({ id, folderId, name, trackIds, ...stamp });
  const tracks = [song('m1', null), song('m2', null), song('m3', null), song('samba1', 'samba'), song('t', 'tango'), ...finalTracks];
  const origin: PlaylistOrigin = { folderId: 'f', folderName: 'Tango', playlist: { id: 'm', name: 'Milongas' } };
  const gala: PlaylistOrigin = { folderId: 'g', folderName: 'Shows', playlist: { id: 's', name: 'Gala' } };
  const milongas = (plan: RoutinePlan) => togglePlaylist(plan, origin, ['m1', 'm2', 'm3'], tracks);

  it('se reparte el tiempo con los ritmos y las finales, y los cambios a mano compensan entre todos', () => {
    const plan = build(dance('samba'), withFinal, milongas);
    expect(minutes(plan)).toEqual([['samba', 25], ['playlist-m', 25], ['final-1', 10]]);
    const edited = setBlockDuration(plan, 'playlist-m', 40 * MIN, finalTracks);
    expect(minutes(edited)).toEqual([['samba', 10], ['playlist-m', 40], ['final-1', 10]]);
    expect(danceLimits(plan, finalTracks)).toEqual({ min: MIN, max: 49 * MIN });
    expect(minutes(redistribute(edited, finalTracks))).toEqual(minutes(plan));
    expect(minutes(milongas(plan))).toEqual([['samba', 50], ['final-1', 10]]);
  });

  it('alcanza con una playlist: sin ritmos ni finales también se puede empezar', () => {
    const plan = build(milongas);
    expect(minutes(plan)).toEqual([['playlist-m', 60]]);
    expect(routineProblems(plan, tracks)).toEqual([]);
    const run = planRun(plan, tracks, () => 0);
    expect(run.blockSec).toEqual([3600]);
    expect(new Set(run.items.map((item) => item.kind === 'song' && item.song.trackId))).toEqual(new Set(['m1', 'm2', 'm3']));
  });

  it('una carpeta que se llama Tango no trae las canciones del baile Tango', () => {
    const plan = build(milongas, dance('tango'));
    expect(songsFor(plan.blocks[0], tracks).map(({ id }) => id)).toEqual(['m1', 'm2', 'm3']);
    expect(songsFor(plan.blocks[1], tracks).map(({ id }) => id)).toEqual(['t']);
  });

  it('entera sigue a la playlist; con canciones elegidas, no se suman las nuevas', () => {
    const longer = [list('m', 'f', 'Milongas', ['m3', 'm1', 'samba1', 'm2'])];
    const whole = build(milongas);
    expect(block(withPlaylistSongs(whole, folders, longer))).toMatchObject({ whole: true, trackIds: ['m3', 'm1', 'samba1', 'm2'] });
    const chosen = setPlaylistSongs(whole, 'playlist-m', { whole: false, trackIds: ['m1', 'm3'] });
    expect(minutes(chosen)).toEqual(minutes(whole));
    expect(block(withPlaylistSongs(chosen, folders, longer))).toMatchObject({ whole: false, trackIds: ['m3', 'm1'] });
    // La que se quitó de la playlist deja de sonar.
    expect(block(withPlaylistSongs(chosen, folders, [list('m', 'f', 'Milongas', ['m2', 'm3'])]))).toMatchObject({ trackIds: ['m3'] });
  });

  it('renombrada o movida, toma los datos de ahora', () => {
    const moved = withPlaylistSongs(build(milongas), folders, [list('m', 'g', 'Salón', ['m1'])]);
    expect(block(moved)).toMatchObject({ origin: { folderId: 'g', folderName: 'Shows', playlist: { id: 'm', name: 'Salón' } } });
  });

  it('borrada, vacía o sin ninguna elegida: no se puede empezar, y conserva el nombre para avisarlo', () => {
    const problem = [{ kind: 'playlistNoSongs', blockId: 'playlist-m' }];
    const gone = withPlaylistSongs(build(milongas), folders, []);
    expect(block(gone)).toMatchObject({ trackIds: [], origin });
    expect(routineProblems(gone, tracks)).toEqual(problem);
    expect(routineProblems(withPlaylistSongs(build(milongas), folders, [list('m', 'f', 'Milongas', [])]), tracks)).toEqual(problem);
    expect(routineProblems(setPlaylistSongs(build(milongas), 'playlist-m', { whole: false, trackIds: [] }), tracks)).toEqual(problem);
  });

  it('al guardar, una playlist que se borró conserva las canciones elegidas; las demás se ponen al día', () => {
    const chosen = setPlaylistSongs(build(milongas), 'playlist-m', { whole: false, trackIds: ['m1', 'm3'] });
    const saved = planToSave(chosen, folders, []);
    expect(block(saved)).toMatchObject({ origin, trackIds: ['m1', 'm3'] });
    // Vuelve con una copia de seguridad: suenan las mismas.
    expect(block(withPlaylistSongs(saved, folders, [list('m', 'f', 'Milongas', ['m1', 'm2', 'm3'])]))).toMatchObject({ trackIds: ['m1', 'm3'] });
    expect(block(planToSave(chosen, folders, [list('m', 'g', 'Salón', ['m3'])]))).toMatchObject({ origin: { playlist: { name: 'Salón' } }, trackIds: ['m3'] });
  });

  it('cambiar una playlist no es editar la rutina guardada', () => {
    const plan = build(milongas);
    const later = [list('m', 'g', 'Salón', ['m1', 'samba1'])];
    const now = (some: RoutinePlan) => withPlaylistSongs(some, folders, later);
    expect(isSamePlan(now(plan), now(structuredClone(plan)))).toBe(true);
    expect(isSamePlan(now(setPlaylistSongs(plan, 'playlist-m', { whole: false, trackIds: ['m1'] })), now(plan))).toBe(false);
    const dances = build(dance('samba'));
    expect(withPlaylistSongs(dances, folders, later)).toBe(dances);
  });

  it('recibe el tiempo que deja otro, y lo pasa: también entre playlists', () => {
    const plan = build(milongas, (p) => togglePlaylist(p, gala, ['samba1'], tracks), withFinal);
    const run = planRun(plan, tracks, () => 0);
    const { run: next, to } = carryOver(run, 0, 600);
    expect(to).toBe(1);
    expect(next.blockSec).toEqual([run.blockSec[0]! - 600, run.blockSec[1]! + 600, run.blockSec[2]]);
    expect(carryOver(run, 1, 600).to).toBe(-1);
  });

  it('otra canción y lo que completa el tiempo salen de la misma playlist', () => {
    const run = planRun(build(milongas, dance('samba')), tracks, () => 0);
    expect(['m1', 'm2', 'm3']).toContain(otherSong(run, 0, tracks, () => 0)?.id);
    const more = planUpcoming(run, 0, 1000, tracks, () => 0);
    expect(more.every(({ song: { trackId } }) => trackId.startsWith('m'))).toBe(true);
    const onlySamba = planRun(build((p) => togglePlaylist(p, gala, ['samba1'], tracks)), tracks, () => 0);
    expect(otherSong(onlySamba, 0, tracks, () => 0)).toBeNull();
  });

  it('una final dentro de la rutina sigue siendo de los cinco bailes', () => {
    const run = planRun(build(milongas, withFinal), tracks, () => 0);
    const last = run.items.at(-1)!;
    expect(last.kind === 'final' && last.plan.songs.map(({ danceId }) => danceId)).toEqual(['chaChaCha', 'samba', 'rumba', 'pasoDoble', 'jive']);
  });
});
