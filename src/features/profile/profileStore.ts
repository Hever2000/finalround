import { create } from 'zustand';
import { loadProfile, saveProfile } from '@/core/db';
import { countUse } from '@/core/usage';
import { DEFAULT_PROFILE, type Profile } from '@/domain/profile';

interface ProfileState extends Profile {
  /** Dirección de la foto. `null`: se muestra el logo de la app. */
  photoUrl: string | null;
}

export const useProfile = create<ProfileState>(() => ({ ...DEFAULT_PROFILE, photoUrl: null }));

function show(profile: Profile): void {
  const { photo, photoUrl } = useProfile.getState();
  if (profile.photo === photo) {
    useProfile.setState(profile);
    return;
  }
  useProfile.setState({ ...profile, photoUrl: profile.photo && URL.createObjectURL(profile.photo) });
  if (photoUrl) URL.revokeObjectURL(photoUrl);
}

/** Sin perfil la app funciona igual: si no se puede leer, queda el de siempre y lo guardado no se toca. */
export async function initProfile(): Promise<void> {
  const profile = await loadProfile().catch(() => null);
  if (profile) show(profile);
}

/** Se muestra recién cuando quedó guardado. */
export async function updateProfile({ name, description, photo }: Profile): Promise<void> {
  const profile = { name: name.trim(), description: description.trim(), photo };
  await saveProfile(profile);
  countUse('profile');
  show(profile);
}
