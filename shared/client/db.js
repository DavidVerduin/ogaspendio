/** Lo mínimo para usar IndexedDB con promesas. Dentro de `tx` solo se puede esperar a peticiones de la propia base. */

/** @template T @param {IDBRequest<T>} r @returns {Promise<T>} */
export const req = (r) => new Promise((ok, ko) => { r.onsuccess = () => ok(r.result); r.onerror = () => ko(r.error); });

/** @typedef {Record<string, IDBObjectStore>} Stores */

/**
 * @param {IDBFactory} idb @param {string} name @param {number} version
 * @param {(db: IDBDatabase, from: number, tx: IDBTransaction) => void} upgrade
 */
export async function openDb(idb, name, version, upgrade) {
  const r = idb.open(name, version);
  r.onupgradeneeded = (e) => upgrade(r.result, e.oldVersion, /** @type {IDBTransaction} */ (r.transaction));
  const db = await req(r);
  // Otra pestaña con una versión más nueva de la aplicación necesita que esta suelte la base.
  db.onversionchange = () => db.close();
  return {
    /**
     * Ejecuta `fn` en una sola transacción: o se guarda todo, o nada. La promesa se cumple cuando está escrito de verdad.
     * @template T @param {string[]} names @param {IDBTransactionMode} mode @param {(s: Stores) => Promise<T>} fn @returns {Promise<T>}
     */
    async tx(names, mode, fn) {
      const t = db.transaction(names, mode, { durability: 'strict' });
      const done = new Promise((ok, ko) => { t.oncomplete = () => ok(undefined); t.onabort = () => ko(t.error ?? new Error('Guardado cancelado')); });
      done.catch(() => {});
      let out;
      try { out = await fn(Object.fromEntries(names.map((n) => [n, t.objectStore(n)]))); }
      catch (e) { try { t.abort(); } catch { /* ya estaba cancelada */ } throw e; }
      await done;
      return out;
    },
    close: () => db.close(),
  };
}
