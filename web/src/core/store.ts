import { useLayoutEffect, useReducer, useRef } from "preact/hooks";

export interface Store<T> { get(): T; set(patch: Partial<T> | ((s: T) => Partial<T>)): void; subscribe(cb: () => void): () => void }

export function createStore<T extends object>(initial: T): Store<T> {
  let state = initial;
  const subs = new Set<() => void>();
  return {
    get: () => state,
    set(p) { state = { ...state, ...(typeof p === "function" ? p(state) : p) }; for (const s of [...subs]) s(); },
    subscribe(cb) { subs.add(cb); return () => void subs.delete(cb); },
  };
}

/** Redraws a component only when the part it reads changes. */
export function useStore<T, R>(store: Store<T>, pick: (s: T) => R): R {
  const [, again] = useReducer((n: number) => n + 1, 0);
  const now = pick(store.get()), last = useRef(now), fn = useRef(pick);
  last.current = now; fn.current = pick;
  useLayoutEffect(() => {
    const check = () => { if (!Object.is(fn.current(store.get()), last.current)) again(0 as never); };
    check();
    return store.subscribe(check);
  }, [store]);
  return now;
}
