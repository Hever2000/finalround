import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useLocation } from 'react-router';
import { useProfile } from '../profileStore';
import { ProfileAvatar } from './ProfileAvatar';
import { ProfileDrawer } from './ProfileDrawer';

/** El icono junto al título: la única forma de abrir el perfil. */
export function ProfileButton() {
  const { t } = useTranslation();
  const { key } = useLocation();
  const photoUrl = useProfile((state) => state.photoUrl);
  const [openAt, setOpenAt] = useState<string | null>(null);
  // Cambiar de pantalla, también con Atrás, lo cierra.
  if (openAt !== null && openAt !== key) setOpenAt(null);
  return (
    <>
      <button
        type="button"
        aria-label={t('profile.open')}
        aria-haspopup="dialog"
        onClick={() => setOpenAt(key)}
        className="grid size-11 shrink-0 place-items-center rounded-full transition enabled:active:scale-90"
      >
        <ProfileAvatar url={photoUrl} className="size-10" />
      </button>
      {openAt === key && <ProfileDrawer onClose={() => setOpenAt(null)} />}
    </>
  );
}
