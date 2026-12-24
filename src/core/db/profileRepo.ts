import { DEFAULT_PROFILE, type Profile } from '@/domain/profile';
import { db } from './database';

export async function loadProfile(): Promise<Profile> {
  const row = await db.settings.get('profile');
  return { ...DEFAULT_PROFILE, ...(row?.key === 'profile' ? row.value : null) };
}

export async function saveProfile(value: Profile): Promise<void> {
  await db.settings.put({ key: 'profile', value });
}
