import { useLiveQuery } from 'dexie-react-hooks';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router';
import { deleteRoutine, listRoutines, renameRoutine } from '@/core/db';
import { countFinals, isTimed, withPlaylistSongs, type RoutinePlan, type SavedRoutine } from '@/domain/routine';
import { Button, IconButton } from '@/ui/Button';
import { EditIcon, MoreIcon, PlusIcon, TrashIcon } from '@/ui/icons';
import { NameSheet } from '@/ui/NameSheet';
import { PageHeader, SectionTitle } from '@/ui/Page';
import { ConfirmSheet, Sheet, SheetAction } from '@/ui/Sheet';
import { showToast } from '@/ui/toast';
import { BlockArt } from '../components/BlockArt';
import { CardLink } from '../components/CardLink';
import { linkRoutine, openRoutine, startNewRoutine, useRoutineDraft } from '../draftStore';
import { useBlockName } from '../useBlockName';
import { useEditedRoutine } from '../useEditedRoutine';

/** Armar un entrenamiento, seguir con el que quedó sin guardar o repetir uno guardado. */
export function FullTrainingPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const edited = useEditedRoutine();
  const routines = useLiveQuery(listRoutines, []);
  const [pending, setPending] = useState<{ open: () => void } | null>(null);
  if (!edited || !routines) return null;
  const { folders, collections } = edited.library;

  /** Abrir otra reemplaza la que se está armando: si hay algo sin guardar, primero se pregunta. */
  const replaceDraft = (prepare: () => void, path: string) => {
    const open = () => {
      prepare();
      void navigate(path, { viewTransition: true });
    };
    if (edited.unsaved) setPending({ open });
    else open();
  };
  return (
    <div className="max-w-2xl">
      <PageHeader title={t('routine.fullTitle')} backTo="/training" />
      <p className="mb-4 text-muted">{t('routine.intro')}</p>
      <Button className="w-full" icon={<PlusIcon />} onClick={() => replaceDraft(startNewRoutine, '/training/setup')}>
        {t('routine.create')}
      </Button>
      {edited.unsaved && (
        <CardLink
          className="mt-3"
          to="/training/routine"
          icon={<EditIcon className="size-7 shrink-0" />}
          title={t('routine.continue')}
          detail={edited.saved ? edited.saved.name : <PlanLine plan={edited.plan} />}
        />
      )}
      <section className="mt-8">
        <SectionTitle>{t('routine.saved')}</SectionTitle>
        {routines.length === 0 && <p className="text-sm text-muted">{t('routine.savedEmpty')}</p>}
        <ul className="-mx-2">
          {routines.map((saved) => (
            <SavedRow key={saved.id} saved={saved} plan={withPlaylistSongs(saved.plan, folders, collections)} onOpen={() => replaceDraft(() => openRoutine(saved), '/training/routine')} />
          ))}
        </ul>
      </section>
      {pending && (
        <ConfirmSheet
          title={t('routine.discardTitle')}
          body={t('routine.discardBody')}
          confirmLabel={t('routine.discardConfirm')}
          onConfirm={pending.open}
          onClose={() => setPending(null)}
        />
      )}
    </div>
  );
}

function PlanLine({ plan }: { plan: RoutinePlan }) {
  const { t } = useTranslation();
  const finals = countFinals(plan);
  const parts = [t('routine.minutes', { value: plan.totalSec / 60 })];
  if (finals > 0) parts.push(t('routine.finalsNumber', { count: finals }));
  return <>{parts.join(' · ')}</>;
}

/** `plan`: el guardado, con los nombres de ahora. */
function SavedRow({ saved, plan, onOpen }: { saved: SavedRoutine; plan: RoutinePlan; onOpen: () => void }) {
  const { t } = useTranslation();
  const [view, setView] = useState<'menu' | 'rename' | 'delete' | null>(null);
  const close = () => setView(null);
  const nameOf = useBlockName(plan.blocks);
  const timed = plan.blocks.filter(isTimed);

  const remove = () => {
    close();
    deleteRoutine(saved.id)
      .then(() => {
        if (useRoutineDraft.getState().savedId === saved.id) linkRoutine(null);
      })
      .catch(() => showToast(t('track.saveFailed')));
  };
  return (
    <li className="flex items-center rounded-md hover:bg-surface">
      <button type="button" onClick={onOpen} className="min-h-16 min-w-0 flex-1 px-2 py-2 text-left">
        <span className="block truncate font-display text-lg leading-tight font-bold">{saved.name}</span>
        <span className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-sm text-muted">
          <PlanLine plan={plan} />
          <span className="flex flex-wrap gap-1">
            {timed.map((block) => (
              <BlockArt key={block.id} block={block} className="size-6" />
            ))}
          </span>
          <span className="sr-only">{timed.map(nameOf).join(', ')}</span>
        </span>
      </button>
      <IconButton label={t('library.moreActions', { title: saved.name })} className="text-muted" onClick={() => setView('menu')}>
        <MoreIcon />
      </IconButton>
      {view === 'menu' && (
        <Sheet title={saved.name} onClose={close}>
          <SheetAction icon={<EditIcon />} onClick={() => setView('rename')}>
            {t('collection.rename')}
          </SheetAction>
          <SheetAction danger icon={<TrashIcon />} onClick={() => setView('delete')}>
            {t('routine.delete')}
          </SheetAction>
        </Sheet>
      )}
      {view === 'rename' && (
        <NameSheet
          title={t('collection.rename')}
          submitLabel={t('common.save')}
          initialName={saved.name}
          onSubmit={(name) => renameRoutine(saved.id, name)}
          onClose={close}
        />
      )}
      {view === 'delete' && (
        <ConfirmSheet
          title={t('collection.deleteTitle', { name: saved.name })}
          body={t('routine.deleteBody')}
          confirmLabel={t('common.delete')}
          onConfirm={remove}
          onClose={close}
        />
      )}
    </li>
  );
}
