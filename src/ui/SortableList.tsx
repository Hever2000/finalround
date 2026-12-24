import {
  DndContext,
  KeyboardSensor,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
  type Announcements,
  type DragEndEvent,
  type UniqueIdentifier,
} from '@dnd-kit/core';
import { SortableContext, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { GripIcon } from './icons';
import { useEntrance } from './useEntrance';

export interface SortableEntry {
  id: string;
  title: string;
}

interface SortableListProps<T extends SortableEntry> {
  entries: readonly T[];
  onMove: (from: number, to: number) => void;
  /** Recibe el tirador para ubicarlo dentro de la fila. */
  children: (entry: T, handle: ReactNode, index: number) => ReactNode;
}

export function SortableList<T extends SortableEntry>({ entries, onMove, children }: SortableListProps<T>) {
  const { t } = useTranslation();
  const entrance = useEntrance();
  const sensors = useSensors(
    useSensor(PointerSensor),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );
  const indexOf = (id: UniqueIdentifier) => entries.findIndex((entry) => entry.id === id);
  const describe = (id: UniqueIdentifier, over: UniqueIdentifier = id) => ({
    title: entries[indexOf(id)]?.title ?? '',
    position: indexOf(over) + 1,
    total: entries.length,
  });

  const announcements: Announcements = {
    onDragStart: ({ active }) => t('sortable.picked', describe(active.id)),
    onDragOver: ({ active, over }) => t('sortable.moved', describe(active.id, over?.id)),
    onDragEnd: ({ active, over }) => t('sortable.dropped', describe(active.id, over?.id)),
    onDragCancel: () => t('sortable.cancelled'),
  };

  const handleDragEnd = ({ active, over }: DragEndEvent) => {
    if (over && over.id !== active.id) onMove(indexOf(active.id), indexOf(over.id));
  };

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={closestCenter}
      onDragEnd={handleDragEnd}
      accessibility={{ announcements, screenReaderInstructions: { draggable: t('sortable.instructions') } }}
    >
      <SortableContext items={entries.map((entry) => entry.id)} strategy={verticalListSortingStrategy}>
        <ul className={entrance}>
          {entries.map((entry, index) => (
            <SortableRow key={entry.id} entry={entry}>
              {(handle) => children(entry, handle, index)}
            </SortableRow>
          ))}
        </ul>
      </SortableContext>
    </DndContext>
  );
}

function SortableRow({ entry, children }: { entry: SortableEntry; children: (handle: ReactNode) => ReactNode }) {
  const { t } = useTranslation();
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({
    id: entry.id,
  });
  const handle = (
    <button
      type="button"
      ref={setActivatorNodeRef}
      {...attributes}
      {...listeners}
      aria-label={t('sortable.handle', { title: entry.title })}
      className="grid size-11 shrink-0 cursor-grab touch-none place-items-center rounded-full text-muted hover:text-text"
    >
      <GripIcon />
    </button>
  );
  return (
    <li
      ref={setNodeRef}
      style={{ transform: CSS.Translate.toString(transform), transition }}
      className={isDragging ? 'relative z-10 rounded-md bg-raised' : ''}
    >
      {children(handle)}
    </li>
  );
}
