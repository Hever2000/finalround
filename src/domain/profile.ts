export interface Profile {
  name: string;
  description: string;
  /** `null`: el logo de la app. */
  photo: Blob | null;
}

export const DEFAULT_PROFILE: Profile = { name: '', description: '', photo: null };
