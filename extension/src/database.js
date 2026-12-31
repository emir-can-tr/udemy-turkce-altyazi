// Yalnızca eklentinin kendi sayfalarının ve arka planının açabildiği depo (IndexedDB).
// chrome.storage.local'i ders sayfasındaki betik de okuyabilir; API anahtarları bu yüzden burada durur.
(() => {
  const UTA = (globalThis.UTA ??= {});

  UTA.database = (name, table) => {
    const run = (mode, use) =>
      new Promise((resolve, reject) => {
        const open = indexedDB.open(name, 1);
        open.onupgradeneeded = () => open.result.createObjectStore(table);
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
          const transaction = open.result.transaction(table, mode);
          const request = use(transaction.objectStore(table));
          transaction.oncomplete = () => resolve(request.result);
          transaction.onabort = () => reject(transaction.error);
          open.result.close();
        };
      });
    return {
      get: (key) => run('readonly', (store) => store.get(key)),
      put: (key, value) => run('readwrite', (store) => store.put(value, key)),
      delete: (key) => run('readwrite', (store) => store.delete(key)),
    };
  };
})();
