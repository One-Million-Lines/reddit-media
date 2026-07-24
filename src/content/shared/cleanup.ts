/**
 * Central cleanup registry. Every observer, listener, timer, animation frame,
 * and disposable created by the running instance registers here so that closing
 * the overlay performs a single, complete teardown with no leaks.
 */
export class CleanupRegistry {
  private disposers: Array<() => void> = [];
  private disposed = false;

  /** Register an arbitrary teardown function. */
  add(dispose: () => void): void {
    if (this.disposed) {
      // Late registration after teardown — dispose immediately to be safe.
      try {
        dispose();
      } catch {
        /* ignore */
      }
      return;
    }
    this.disposers.push(dispose);
  }

  /** Register a DOM event listener and return an unregister function. */
  addEventListener<T extends EventTarget>(
    target: T,
    type: string,
    handler: EventListenerOrEventListenerObject,
    options?: boolean | AddEventListenerOptions,
  ): () => void {
    target.addEventListener(type, handler, options);
    const off = () => target.removeEventListener(type, handler, options);
    this.add(off);
    return off;
  }

  /** Register an observer with a disconnect() method. */
  addObserver(observer: { disconnect(): void }): void {
    this.add(() => observer.disconnect());
  }

  /** setTimeout that is automatically cleared on teardown. */
  setTimeout(handler: () => void, ms: number): ReturnType<typeof setTimeout> {
    const id = setTimeout(() => {
      handler();
    }, ms);
    this.add(() => clearTimeout(id));
    return id;
  }

  /** setInterval that is automatically cleared on teardown. */
  setInterval(handler: () => void, ms: number): ReturnType<typeof setInterval> {
    const id = setInterval(handler, ms);
    this.add(() => clearInterval(id));
    return id;
  }

  /** Run all disposers in reverse registration order exactly once. */
  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    while (this.disposers.length) {
      const fn = this.disposers.pop();
      try {
        fn?.();
      } catch {
        /* ignore individual disposer failures */
      }
    }
  }

  get isDisposed(): boolean {
    return this.disposed;
  }
}
