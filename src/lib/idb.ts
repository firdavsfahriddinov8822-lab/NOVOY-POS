// Kichik IndexedDB kalit-qiymat ombori (telefondagi asosiy ma'lumotlar shu yerda)
let dbp: Promise<IDBDatabase> | null = null;
function open(): Promise<IDBDatabase> {
  return (dbp ??= new Promise((ok, bad) => {
    const r = indexedDB.open('novoy', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('kv');
    r.onsuccess = () => ok(r.result);
    r.onerror = () => bad(r.error);
  }));
}
function tx<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest): Promise<T> {
  return open().then(db => new Promise<T>((ok, bad) => {
    const t = db.transaction('kv', mode); const req = fn(t.objectStore('kv'));
    t.oncomplete = () => ok(req.result as T); t.onerror = () => bad(t.error); t.onabort = () => bad(t.error);
  }));
}
export const idbGet = <T>(k: string) => tx<T | undefined>('readonly', s => s.get(k));
export const idbSet = (k: string, v: unknown) => tx<void>('readwrite', s => s.put(v, k));
export const idbDel = (k: string) => tx<void>('readwrite', s => s.delete(k));
export const idbKeys = () => tx<IDBValidKey[]>('readonly', s => s.getAllKeys());
