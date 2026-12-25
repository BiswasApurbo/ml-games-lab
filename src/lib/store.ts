/**
 * Bridge between a mutable game engine and React. The engine mutates its own
 * state freely at frame rate and calls `publish` when the UI should re-render;
 * components read the immutable snapshot with useSyncExternalStore.
 */
export abstract class Store<Snapshot> {
  private listeners = new Set<() => void>();
  private current: Snapshot | null = null;

  protected abstract snapshot(): Snapshot;

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  getSnapshot = (): Snapshot => (this.current ??= this.snapshot());

  protected publish() {
    this.current = this.snapshot();
    this.listeners.forEach((listener) => listener());
  }
}
