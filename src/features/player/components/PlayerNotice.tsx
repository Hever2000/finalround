import { useTranslation } from 'react-i18next';
import { IconButton } from '@/ui/Button';
import { AlertIcon, CloseIcon } from '@/ui/icons';
import { player, usePlayer } from '../player';

export function PlayerNotice() {
  const { t } = useTranslation();
  const notice = usePlayer((state) => state.notice);
  if (!notice) return null;
  const title = 'title' in notice ? notice.title || t('player.deletedTrack') : '';
  const format = 'format' in notice ? notice.format : '';
  return (
    <div role="alert" className="flex items-center gap-3 bg-raised py-1 pr-[calc(env(safe-area-inset-right)+0.25rem)] pl-[calc(env(safe-area-inset-left)+1rem)] text-sm">
      <AlertIcon className="size-5 shrink-0 text-danger" />
      <p className="flex-1 py-2">{t(`player.notices.${notice.kind}`, { title, format })}</p>
      <IconButton label={t('common.close')} onClick={() => player.dismissNotice()}>
        <CloseIcon className="size-5" />
      </IconButton>
    </div>
  );
}
