import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useLocation } from 'react-router';
import { AboutApp } from '@/features/settings';
import { Drawer } from '@/ui/Drawer';
import { EditIcon, InfoIcon, SettingsIcon } from '@/ui/icons';
import { Sheet, SheetAction, SheetLink } from '@/ui/Sheet';
import { useProfile } from '../profileStore';
import { EditProfileSheet } from './EditProfileSheet';
import { ProfileAvatar } from './ProfileAvatar';

const SETTINGS = '/settings';

export function ProfileDrawer({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation();
  const { pathname, state } = useLocation();
  const { name, description, photoUrl } = useProfile();
  const [open, setOpen] = useState<'edit' | 'about' | null>(null);
  const closeSheet = () => setOpen(null);
  const inSettings = pathname === SETTINGS;
  return (
    <>
      <Drawer label={t('profile.title')} onClose={onClose}>
        <ProfileAvatar url={photoUrl} className="size-24" />
        <p className="mt-4 font-display text-3xl leading-tight font-extrabold break-words">{name || t('profile.defaultName')}</p>
        {description && <p className="mt-1 break-words whitespace-pre-line text-muted">{description}</p>}
        <div className="mt-6 border-t border-line pt-3">
          <SheetAction icon={<EditIcon />} onClick={() => setOpen('edit')}>
            {t('profile.edit')}
          </SheetAction>
          {/* Sin transición de pantalla: el panel ya se va deslizando. */}
          <SheetLink icon={<SettingsIcon />} to={SETTINGS} replace={inSettings} state={inSettings ? state : { backTo: pathname }}>
            {t('profile.settings')}
          </SheetLink>
          <SheetAction icon={<InfoIcon />} onClick={() => setOpen('about')}>
            {t('profile.about')}
          </SheetAction>
        </div>
      </Drawer>
      {open === 'edit' && <EditProfileSheet onClose={closeSheet} />}
      {open === 'about' && (
        <Sheet title={t('settings.about')} onClose={closeSheet}>
          <AboutApp />
        </Sheet>
      )}
    </>
  );
}
