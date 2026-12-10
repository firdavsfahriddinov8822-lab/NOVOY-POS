import { useSyncExternalStore } from 'react';

/** Juda kichik global holat */
export function create<T extends object>(init: T) {
  let s = init; const ls = new Set<() => void>();
  const sub = (l: () => void) => { ls.add(l); return () => ls.delete(l); };
  return {
    get: () => s,
    set: (p: Partial<T>) => { s = { ...s, ...p }; ls.forEach(l => l()); },
    use: () => useSyncExternalStore(sub, () => s),
  };
}

/** Hash router: #/sahifa/param */
const routeStore = create({ hash: location.hash });
window.addEventListener('hashchange', () => routeStore.set({ hash: location.hash }));
export function useRoute(): [string, string | undefined, string | undefined] {
  const { hash } = routeStore.use();
  const [, a, b, c] = hash.replace(/^#/, '').split('/');
  return [a ?? '', b ? decodeURIComponent(b) : undefined, c ? decodeURIComponent(c) : undefined];
}
export const go = (path: string) => { location.hash = '#/' + path; };
