import { useLiveQuery } from 'dexie-react-hooks';
import { useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useNavigate } from 'react-router';
import { deleteRoutine, listRoutines, renameRoutine } from '@/core/db';
import { countFinals, type RoutinePlan, type SavedRoutine } from '@/domain/routine';
import { Button, IconButton } from '@/ui/Button';
import { DanceLogo } from '@/ui/DanceLogo';
import { EditIcon, ForwardIcon, HistoryIcon, MoreIcon, NumberIcon, PlusIcon, TrashIcon } from '@/ui/icons';
import { NameSheet } from '@/ui/NameSheet';
import { PageHeader, SectionTitle } from '@/ui/Page';
import { ConfirmSheet, Sheet, SheetAction } from '@/ui/Sheet';
import { showToast } from '@/ui/toast';
import { linkRoutine, openRoutine, startNewRoutine, useRoutineDraft } from '../draftStore';
import { useEditedRoutine } from '../useEditedRoutine';

export function TrainingPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const edited = useEditedRoutine();
  const routines = useLiveQuery(listRoutines, []);
  const [pending, setPending] = useState<{ open: () => void } | null>(null);
  if (!edited || !routines) return null;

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
      <PageHeader title={t('nav.training')} />
      <p className="mb-4 text-muted">{t('routine.intro')}</p>
      <Button className="w-full" icon={<PlusIcon />} onClick={() => replaceDraft(startNewRoutine, '/training/setup')}>
        {t('routine.create')}
      </Button>
      {edited.unsaved && (
        <Card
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
            <SavedRow key={saved.id} saved={saved} onOpen={() => replaceDraft(() => openRoutine(saved), '/training/routine')} />
          ))}
        </ul>
      </section>
      <div className="mt-6">
        <Card to="/simulator" icon={<NumberIcon className="size-7 shrink-0" />} title={t('routine.finals')} detail={t('routine.finalsHint')} />
        <Card
          to="/training/history"
          icon={<HistoryIcon className="size-7 shrink-0" />}
          title={t('routine.history')}
          detail={t('routine.historyHint')}
        />
      </div>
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

function Card({ to, icon, title, detail }: { to: string; icon: ReactNode; title: string; detail: ReactNode }) {
  return (
    <Link to={to} viewTransition className="mt-3 flex min-h-18 items-center gap-4 rounded-xl bg-surface p-4 hover:bg-raised">
      {icon}
      <span className="min-w-0 flex-1">
        <span className="block font-display text-xl leading-tight font-bold">{title}</span>
        <span className="block text-sm text-muted">{detail}</span>
      </span>
      <ForwardIcon className="size-5 shrink-0 text-muted" />
    </Link>
  );
}

function PlanLine({ plan }: { plan: RoutinePlan }) {
  const { t } = useTranslation();
  const finals = countFinals(plan);
  const parts = [t('routine.minutes', { value: plan.totalSec / 60 })];
  if (finals > 0) parts.push(t('routine.finalsNumber', { count: finals }));
  return <>{parts.join(' · ')}</>;
}

function SavedRow({ saved, onOpen }: { saved: SavedRoutine; onOpen: () => void }) {
  const { t } = useTranslation();
  const [view, setView] = useState<'menu' | 'rename' | 'delete' | null>(null);
  const close = () => setView(null);
  const dances = saved.plan.blocks.filter((block) => block.kind === 'dance');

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
          <PlanLine plan={saved.plan} />
          <span className="flex flex-wrap gap-1">
            {dances.map(({ danceId }) => (
              <DanceLogo key={danceId} danceId={danceId} className="size-6" />
            ))}
          </span>
          <span className="sr-only">{dances.map(({ danceId }) => t(`dances.${danceId}`)).join(', ')}</span>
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
