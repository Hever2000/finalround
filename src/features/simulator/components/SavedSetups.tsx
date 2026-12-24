import { useLiveQuery } from 'dexie-react-hooks';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { createSimulation, deleteSimulation, listSimulations, overwriteSimulation, renameSimulation } from '@/core/db';
import type { SavedSimulation, SimulationSetup } from '@/domain/simulation';
import { Button, IconButton } from '@/ui/Button';
import { EditIcon, MoreIcon, RepeatIcon, TrashIcon } from '@/ui/icons';
import { NameSheet } from '@/ui/NameSheet';
import { SectionTitle } from '@/ui/Page';
import { ConfirmSheet, Sheet, SheetAction } from '@/ui/Sheet';
import { showToast } from '@/ui/toast';
import { loadSaved } from '../setupStore';

export function SavedSetups({ setup }: { setup: SimulationSetup }) {
  const { t } = useTranslation();
  const [creating, setCreating] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const saved = useLiveQuery(listSimulations, []) ?? [];
  const selected = saved.find(({ id }) => id === selectedId);

  return (
    <section>
      <SectionTitle>{t('simulator.saved')}</SectionTitle>
      {saved.length === 0 && <p className="mb-3 text-sm text-muted">{t('simulator.savedEmpty')}</p>}
      <ul className="-mx-2">
        {saved.map((entry) => (
          <li key={entry.id} className="flex items-center rounded-md hover:bg-surface">
            <button
              type="button"
              aria-label={t('simulator.load', { name: entry.name })}
              onClick={() => {
                loadSaved(entry);
                showToast(t('simulator.loaded', { name: entry.name }));
              }}
              className="min-h-14 min-w-0 flex-1 px-2 text-left"
            >
              <span className="block truncate font-medium">{entry.name}</span>
              <span className="block text-sm text-muted">{t(`disciplines.${entry.setup.discipline}`)}</span>
            </button>
            <IconButton label={t('library.moreActions', { title: entry.name })} className="text-muted" onClick={() => setSelectedId(entry.id)}>
              <MoreIcon />
            </IconButton>
          </li>
        ))}
      </ul>
      <Button variant="secondary" className="mt-2 w-full" onClick={() => setCreating(true)}>
        {t('simulator.saveCurrent')}
      </Button>
      {creating && (
        <NameSheet
          title={t('simulator.saveCurrent')}
          submitLabel={t('common.save')}
          onSubmit={(name) => createSimulation(name, setup)}
          onClose={() => setCreating(false)}
        />
      )}
      {selected && <SavedOptions saved={selected} setup={setup} onClose={() => setSelectedId(null)} />}
    </section>
  );
}

interface SavedOptionsProps {
  saved: SavedSimulation;
  setup: SimulationSetup;
  onClose: () => void;
}

function SavedOptions({ saved, setup, onClose }: SavedOptionsProps) {
  const { t } = useTranslation();
  const [view, setView] = useState<'menu' | 'rename' | 'overwrite' | 'delete'>('menu');
  const run = (action: Promise<void>) => {
    action.catch(() => showToast(t('track.saveFailed')));
    onClose();
  };

  if (view === 'rename') {
    return (
      <NameSheet
        title={t('collection.rename')}
        submitLabel={t('common.save')}
        initialName={saved.name}
        onSubmit={(name) => renameSimulation(saved.id, name)}
        onClose={onClose}
      />
    );
  }
  if (view === 'overwrite') {
    return (
      <ConfirmSheet
        title={t('simulator.overwriteTitle', { name: saved.name })}
        body={t('simulator.overwriteBody')}
        confirmLabel={t('simulator.overwriteConfirm')}
        onConfirm={() => run(overwriteSimulation(saved.id, setup))}
        onClose={onClose}
      />
    );
  }
  if (view === 'delete') {
    return (
      <ConfirmSheet
        title={t('collection.deleteTitle', { name: saved.name })}
        body={t('collection.deleteBody')}
        confirmLabel={t('common.delete')}
        onConfirm={() => run(deleteSimulation(saved.id))}
        onClose={onClose}
      />
    );
  }
  return (
    <Sheet title={saved.name} onClose={onClose}>
      <SheetAction icon={<EditIcon />} onClick={() => setView('rename')}>
        {t('collection.rename')}
      </SheetAction>
      <SheetAction icon={<RepeatIcon />} onClick={() => setView('overwrite')}>
        {t('simulator.overwrite')}
      </SheetAction>
      <SheetAction danger icon={<TrashIcon />} onClick={() => setView('delete')}>
        {t('simulator.deleteSaved')}
      </SheetAction>
    </Sheet>
  );
}
