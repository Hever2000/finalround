import { create } from 'zustand';

const VISIBLE_MS = 3200;

const useToastStore = create<{ message: string | null }>(() => ({ message: null }));
let timer: ReturnType<typeof setTimeout> | undefined;

export function showToast(message: string): void {
  clearTimeout(timer);
  useToastStore.setState({ message });
  timer = setTimeout(() => useToastStore.setState({ message: null }), VISIBLE_MS);
}

/** Confirmaciones breves. La región existe siempre para que se anuncien. */
export function Toaster() {
  const message = useToastStore((state) => state.message);
  return (
    <div
      role="status"
      className="pointer-events-none fixed inset-x-4 bottom-[calc(var(--nav-height)+var(--mini-height)+env(safe-area-inset-bottom)+0.75rem)] z-40 flex justify-center lg:bottom-24"
    >
      {message && <p key={message} className="toast rounded-md bg-action px-4 py-2.5 text-sm font-medium text-on-action">{message}</p>}
    </div>
  );
}
