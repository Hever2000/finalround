import { describe, expect, it } from 'vitest';
import {
  DURATION_LIMITS, applyDurationToAll, clampTo, createSetup, editSlot, isDefaultOrder, moveSlot, pickRandomTrack,
  isRestTrackMissing, randomizeSlots, resetOrder, resolveSlots, totalSeconds, upgradeSetup,
} from '@/domain/simulation';
import { parseTime } from '@/domain/format';
import { buildTimeline, positionAt, previousTarget, skipTarget } from '@/domain/timeline';
import { makeTrack } from '../helpers/tracks';

const order = (setup: ReturnType<typeof createSetup>) => setup.slots.map(({ danceId }) => danceId);

describe('configuración', () => {
  it('trae el orden y los tiempos por defecto', () => {
    expect(order(createSetup('latin'))).toEqual(['chaChaCha', 'samba', 'rumba', 'pasoDoble', 'jive']);
    expect(order(createSetup('standard'))).toEqual(['slowWaltz', 'tango', 'vienneseWaltz', 'slowFoxtrot', 'quickstep']);
    expect(createSetup('latin').slots.every(({ durationSec }) => durationSec === 90)).toBe(true);
    expect(createSetup('latin')).toMatchObject({ restSec: 10, restSound: { kind: 'silence' } });
  });

  it('al actualizar quita el fade, suma el silencio y conserva lo demás', () => {
    const { restSound, ...rest } = editSlot(createSetup('latin'), 'jive', { trackId: 'j', durationSec: 75 });
    expect(restSound).toEqual({ kind: 'silence' });
    const upgraded = upgradeSetup({ ...rest, fadeSec: 12, restSec: 30 });
    expect(upgraded).toEqual({ ...rest, restSec: 30, restSound: { kind: 'silence' } });
  });

  it('avisa si la canción del descanso se eliminó', () => {
    const setup = createSetup('latin');
    const tracks = [makeTrack({ id: 'a', danceId: null })];
    expect(isRestTrackMissing(setup, tracks)).toBe(false);
    expect(isRestTrackMissing({ ...setup, restSound: { kind: 'track', trackId: 'a' } }, tracks)).toBe(false);
    expect(isRestTrackMissing({ ...setup, restSound: { kind: 'track', trackId: 'x' } }, tracks)).toBe(true);
  });

  it('restablecer el orden conserva canciones y duraciones', () => {
    const edited = editSlot(createSetup('latin'), 'jive', { trackId: 'j', durationSec: 75 });
    const moved = moveSlot(edited, 4, 0);
    expect(order(moved)[0]).toBe('jive');
    expect(isDefaultOrder(moved)).toBe(false);
    expect(resetOrder(moved)).toEqual(edited);
  });

  it('aplica una duración a todos y respeta los límites', () => {
    expect(applyDurationToAll(createSetup('latin'), 60).slots.map(({ durationSec }) => durationSec)).toEqual([60, 60, 60, 60, 60]);
    expect(clampTo(DURATION_LIMITS, 0)).toBe(5);
    expect(clampTo(DURATION_LIMITS, 9999)).toBe(600);
  });

  it('interpreta tiempos escritos', () => {
    expect(['1:30', '90', ' 0:05 ', '', 'abc', '1:'].map((text) => parseTime(text))).toEqual([90, 90, 5, null, null, null]);
    // Desde una hora, y con un número solo que son minutos.
    expect(['1:05:00', '25', '25:30', '1:2:3:4'].map((text) => parseTime(text, 60))).toEqual([3900, 1500, 1530, null]);
  });

  it('avisa si la canción es corta, se eliminó o cambió de baile', () => {
    let setup = editSlot(createSetup('latin'), 'samba', { trackId: 'corta' });
    setup = editSlot(setup, 'rumba', { trackId: 'borrada' });
    setup = editSlot(setup, 'jive', { trackId: 'otra' });
    const tracks = [
      makeTrack({ id: 'corta', danceId: 'samba', durationSec: 40 }),
      makeTrack({ id: 'otra', danceId: 'tango', durationSec: 200 }),
    ];
    const slots = Object.fromEntries(resolveSlots(setup, tracks).map((slot) => [slot.danceId, slot]));
    expect(slots.samba).toMatchObject({ short: true, playsSec: 40, missing: false });
    expect(slots.rumba).toMatchObject({ track: null, missing: true, playsSec: 90 });
    expect(slots.jive).toMatchObject({ track: null, missing: true });
    expect(slots.chaChaCha).toMatchObject({ track: null, missing: false });
  });

  it('el total no suma un descanso final', () => {
    expect(totalSeconds([90, 90, 90, 90, 90], 30)).toBe(570);
    expect(totalSeconds([90, 90, 90, 90, 90], 0)).toBe(450);
    expect(totalSeconds([], 30)).toBe(0);
  });
});

describe('selección al azar', () => {
  const tracks = [
    makeTrack({ id: 's1', danceId: 'samba' }),
    makeTrack({ id: 'solo-en-carpeta', danceId: null }),
    makeTrack({ id: 's2', danceId: 'samba' }),
    makeTrack({ id: 'r1', danceId: 'rumba' }),
  ];

  it('elige solo entre los temas del baile, según el azar inyectado', () => {
    expect(pickRandomTrack(tracks, 'samba', () => 0)?.id).toBe('s1');
    expect(pickRandomTrack(tracks, 'samba', () => 0.999)?.id).toBe('s2');
    expect(pickRandomTrack(tracks, 'samba', () => 1)?.id).toBe('s2');
    expect(pickRandomTrack(tracks, 'jive', () => 0)).toBeNull();
  });

  it('nunca toma un tema que está únicamente en una carpeta propia', () => {
    for (let i = 0; i < 100; i += 1) {
      const chosen = randomizeSlots(createSetup('latin'), tracks, () => i / 100).slots.map(({ trackId }) => trackId);
      expect(chosen).not.toContain('solo-en-carpeta');
      expect(chosen[2]).toBe('r1');
      expect(chosen[4]).toBeNull();
    }
  });

  it('volver a sortear cambia la canción si hay otra', () => {
    expect(pickRandomTrack(tracks, 'samba', () => 0, 's1')?.id).toBe('s2');
    expect(pickRandomTrack(tracks, 'rumba', () => 0, 'r1')?.id).toBe('r1');
  });
});

describe('línea de tiempo', () => {
  const RATE = 44_100;
  const second = (value: number) => value * RATE;
  const timeline = buildTimeline([second(10), second(4), second(10)], second(5), RATE);

  it('encadena bailes y descansos exactos, sin descanso al final', () => {
    expect(timeline.segments.map(({ kind, dance }) => `${kind}${dance}`)).toEqual(['dance0', 'rest0', 'dance1', 'rest1', 'dance2']);
    for (const [index, segment] of timeline.segments.entries()) {
      expect(segment.startFrame).toBe(timeline.segments[index - 1]?.endFrame ?? 0);
    }
    expect(timeline.totalFrames).toBe(second(34));
  });

  it('con descanso 0 los bailes quedan pegados', () => {
    const tight = buildTimeline([second(10), second(10)], 0, RATE);
    expect(tight.segments).toHaveLength(2);
    expect(tight.segments[1]!.startFrame).toBe(second(10));
  });

  it('ubica cada instante, incluidos los límites', () => {
    expect(positionAt(timeline, 0)).toMatchObject({ index: 0, remainingSec: 10 });
    expect(positionAt(timeline, 9.999)).toMatchObject({ index: 0 });
    expect(positionAt(timeline, 10)).toMatchObject({ index: 1, remainingSec: 5 });
    // El navegador puede truncar `currentTime` a microsegundos.
    expect(positionAt(timeline, 14.999999)).toMatchObject({ index: 2, elapsedSec: 0 });
    expect(positionAt(timeline, 34)).toMatchObject({ index: 4, remainingSec: 0 });
    expect(positionAt(timeline, 99)).toMatchObject({ index: 4, remainingSec: 0 });
  });

  it('saltar va al comienzo del baile siguiente, también desde un descanso', () => {
    expect(skipTarget(timeline, 2)).toBe(15);
    expect(skipTarget(timeline, 12)).toBe(15);
    expect(skipTarget(timeline, 15)).toBe(24);
    expect(skipTarget(timeline, 30)).toBeNull();
  });

  it('anterior reinicia pasados 3 segundos y, si no, va al baile previo', () => {
    expect(previousTarget(timeline, 19)).toBe(15);
    expect(previousTarget(timeline, 18)).toBe(0);
    expect(previousTarget(timeline, 2)).toBe(0);
    // En un descanso vuelve al baile que acaba de terminar.
    expect(previousTarget(timeline, 20)).toBe(15);
  });
});
