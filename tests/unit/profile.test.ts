import { expect, it, vi } from 'vitest';
import { db, saveProfile } from '@/core/db';
import { DEFAULT_PROFILE } from '@/domain/profile';
import { initProfile, useProfile } from '@/features/profile/profileStore';

it('si el perfil no se puede leer, la app sigue con el de siempre y no pisa lo guardado', async () => {
  const profile = { name: 'Ana', description: '', photo: null };
  await saveProfile(profile);
  const put = vi.spyOn(db.settings, 'put');
  vi.spyOn(db.settings, 'get').mockRejectedValueOnce(new Error('foto ilegible'));
  await expect(initProfile()).resolves.toBeUndefined();
  expect(useProfile.getState()).toMatchObject(DEFAULT_PROFILE);
  expect(put).not.toHaveBeenCalled();
  await initProfile();
  expect(useProfile.getState()).toMatchObject(profile);
});
