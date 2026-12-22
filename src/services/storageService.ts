import type { TaskItem, RealisationData, FrigoData, VisiteItem, VisiteData, InventaireData } from '../types/task';

// IndexedDB Helper for high-volume data (e.g. 7,122+ frigos, tens of thousands of rows)
const DB_NAME = 'EskimoPanameDB';
const DB_VERSION = 1;
const STORE_NAME = 'app_data';

let dbPromise: Promise<IDBDatabase> | null = null;

function openDB(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    if (typeof window === 'undefined' || !window.indexedDB) {
      dbPromise = null;
      reject(new Error('IndexedDB not supported'));
      return;
    }
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };
    request.onsuccess = () => {
      const db = request.result;
      db.onclose = () => {
        dbPromise = null;
      };
      resolve(db);
    };
    request.onerror = () => {
      dbPromise = null;
      reject(request.error || new Error('IndexedDB open error'));
    };
  });
  return dbPromise;
}

async function idbSet(key: string, value: any): Promise<void> {
  try {
    const db = await openDB();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error || new Error('IndexedDB write error'));
      tx.onabort = () => reject(tx.error || new Error('IndexedDB write aborted'));
      const store = tx.objectStore(STORE_NAME);
      store.put(value, key);
    });
  } catch (e) {
    console.warn(`IndexedDB idbSet(${key}) failed:`, e);
  }
}

async function idbGet<T>(key: string): Promise<T | null> {
  try {
    const db = await openDB();
    return await new Promise<T | null>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      tx.onerror = () => reject(tx.error || new Error('IndexedDB read error'));
      tx.onabort = () => reject(tx.error || new Error('IndexedDB read aborted'));
      const store = tx.objectStore(STORE_NAME);
      const req = store.get(key);
      req.onsuccess = () => resolve((req.result as T) ?? null);
      req.onerror = () => reject(req.error || new Error('IndexedDB get error'));
    });
  } catch (e) {
    console.warn(`IndexedDB idbGet(${key}) failed:`, e);
    return null;
  }
}

async function idbDelete(key: string): Promise<void> {
  try {
    const db = await openDB();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error || new Error('IndexedDB delete error'));
      tx.onabort = () => reject(tx.error || new Error('IndexedDB delete aborted'));
      const store = tx.objectStore(STORE_NAME);
      store.delete(key);
    });
  } catch (e) {
    console.warn(`IndexedDB idbDelete(${key}) failed:`, e);
  }
}

async function idbClear(): Promise<void> {
  try {
    const db = await openDB();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error || new Error('IndexedDB clear error'));
      tx.onabort = () => reject(tx.error || new Error('IndexedDB clear aborted'));
      const store = tx.objectStore(STORE_NAME);
      store.clear();
    });
  } catch (e) {
    console.warn('IndexedDB idbClear failed:', e);
  }
}

const TASKS_KEY = 'eskimo_paname_tasks';
const REAL_KEY = 'eskimo_paname_realisation';
const FRZ_KEY = 'eskimo_paname_frigos';
const VISITES_KEY = 'eskimo_paname_visites';
const VISITES_RECONCIL_KEY = 'eskimo_paname_visites_reconcil';
const INVENTAIRE_KEY = 'eskimo_paname_inventaire';
const MAJ_KEY = 'eskimo_paname_last_maj';
const ACCESS_MODE_KEY = 'eskimo_paname_access_mode';
const AUTH_USER_SCOPE_KEY = 'eskimo_paname_auth_user_scope';
const SYNC_ETAGS_KEY = 'eskimo_paname_sync_etags';
const CDZ_PERMISSIONS_KEY = 'eskimo_paname_cdz_permissions';
const MANAGERS_LIST_KEY = 'eskimo_paname_managers_list';
const TASKS_FILE_ID_KEY = 'eski_paname_tasks_file_id';
const LEGACY_PASSWORDS_KEY = 'eskiflow_user_passwords';

export const storageService = {
  async saveTasks(tasks: TaskItem[]) {
    await idbSet(TASKS_KEY, tasks);
  },

  async loadTasks(): Promise<TaskItem[] | null> {
    return await idbGet<TaskItem[]>(TASKS_KEY);
  },

  async saveRealisation(real: RealisationData) {
    await idbSet(REAL_KEY, real);
  },

  async loadRealisation(): Promise<RealisationData | null> {
    return await idbGet<RealisationData>(REAL_KEY);
  },

  async saveFrigos(frz: FrigoData) {
    await idbSet(FRZ_KEY, frz);
  },

  async loadFrigos(): Promise<FrigoData | null> {
    return await idbGet<FrigoData>(FRZ_KEY);
  },

  async saveVisites(visites: VisiteItem[]) {
    await idbSet(VISITES_KEY, visites);
  },

  async loadVisites(): Promise<VisiteItem[] | null> {
    return await idbGet<VisiteItem[]>(VISITES_KEY);
  },

  async saveVisitesData(data: VisiteData) {
    await idbSet(VISITES_RECONCIL_KEY, data);
  },

  async loadVisitesData(): Promise<VisiteData | null> {
    return await idbGet<VisiteData>(VISITES_RECONCIL_KEY);
  },

  async clearVisitesData() {
    try {
      await idbDelete(VISITES_RECONCIL_KEY);
      await idbDelete(VISITES_KEY);
    } catch {}
  },

  async saveInventaireData(data: InventaireData) {
    await idbSet(INVENTAIRE_KEY, data);
  },

  async loadInventaireData(): Promise<InventaireData | null> {
    return await idbGet<InventaireData>(INVENTAIRE_KEY);
  },

  async clearInventaireData() {
    try {
      await idbDelete(INVENTAIRE_KEY);
    } catch {}
  },

  saveAccessMode(mode: string) {
    try {
      if (!mode) {
        localStorage.removeItem(ACCESS_MODE_KEY);
      } else {
        localStorage.setItem(ACCESS_MODE_KEY, mode);
      }
    } catch {}
  },

  loadAccessMode(): string {
    try {
      const stored = localStorage.getItem(ACCESS_MODE_KEY);
      if (!stored || stored === 'MANAGER') return '';
      return stored;
    } catch {
      return '';
    }
  },

  async saveCdzPermissions(perms: Record<string, any>): Promise<boolean> {
    try {
      localStorage.setItem(CDZ_PERMISSIONS_KEY, JSON.stringify(perms));
    } catch {}
    try {
      const res = await fetch('/api/auth/cdz-permissions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ permissions: perms })
      });
      return res.ok;
    } catch {
      return false;
    }
  },

  async fetchCdzPermissions(): Promise<Record<string, any> | null> {
    try {
      const res = await fetch('/api/auth/cdz-permissions', {
        cache: 'no-store',
        credentials: 'include'
      });
      if (res.ok) {
        const data = await res.json();
        if (data && data.permissions && typeof data.permissions === 'object' && Object.keys(data.permissions).length > 0) {
          try {
            localStorage.setItem(CDZ_PERMISSIONS_KEY, JSON.stringify(data.permissions));
          } catch {}
          return data.permissions;
        }
      }
    } catch {}
    return storageService.loadCdzPermissions();
  },

  loadCdzPermissions(): Record<string, any> | null {
    try {
      const data = localStorage.getItem(CDZ_PERMISSIONS_KEY);
      return data ? JSON.parse(data) : null;
    } catch {
      return null;
    }
  },

  async saveManagersList(managers: any[]): Promise<boolean> {
    try {
      localStorage.setItem(MANAGERS_LIST_KEY, JSON.stringify(managers));
    } catch {}
    try {
      const res = await fetch('/api/auth/managers', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ managers })
      });
      return res.ok;
    } catch {
      return false;
    }
  },

  async fetchManagersList(): Promise<any[] | null> {
    try {
      const res = await fetch('/api/auth/managers', {
        cache: 'no-store',
        credentials: 'include'
      });
      if (res.ok) {
        const data = await res.json();
        if (data && Array.isArray(data.managers) && data.managers.length > 0) {
          try {
            localStorage.setItem(MANAGERS_LIST_KEY, JSON.stringify(data.managers));
          } catch {}
          return data.managers;
        }
      }
    } catch {}
    return storageService.loadManagersList();
  },

  loadManagersList(): any[] | null {
    try {
      const data = localStorage.getItem(MANAGERS_LIST_KEY);
      return data ? JSON.parse(data) : null;
    } catch {
      return null;
    }
  },

  saveLastMaj(maj: string) {
    try {
      localStorage.setItem(MAJ_KEY, maj);
    } catch {}
  },

  loadLastMaj(): string | null {
    try {
      return localStorage.getItem(MAJ_KEY);
    } catch {
      return null;
    }
  },

  loadTasksFileId(): string {
    try {
      return localStorage.getItem(TASKS_FILE_ID_KEY) || '';
    } catch {
      return '';
    }
  },

  saveTasksFileId(id: string) {
    try {
      localStorage.setItem(TASKS_FILE_ID_KEY, id);
    } catch {}
    try {
      fetch('/api/config/tasks-file-id', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ tasksFileId: id })
      }).catch(() => {});
    } catch {}
  },

  clearPermissionsCache() {
    try {
      localStorage.removeItem(MANAGERS_LIST_KEY);
      localStorage.removeItem(CDZ_PERMISSIONS_KEY);
    } catch {}
  },

  async clearAll() {
    await idbClear();
    try {
      const keysToRemove = [
        TASKS_KEY,
        REAL_KEY,
        FRZ_KEY,
        VISITES_KEY,
        VISITES_RECONCIL_KEY,
        INVENTAIRE_KEY,
        MAJ_KEY,
        ACCESS_MODE_KEY,
        AUTH_USER_SCOPE_KEY,
        SYNC_ETAGS_KEY,
        CDZ_PERMISSIONS_KEY,
        MANAGERS_LIST_KEY,
        TASKS_FILE_ID_KEY,
        LEGACY_PASSWORDS_KEY
      ];
      for (const k of keysToRemove) {
        localStorage.removeItem(k);
      }
    } catch {}
  },

  async ensureUserScope(email: string): Promise<boolean> {
    const cleanEmail = (email || '').trim().toLowerCase();
    if (!cleanEmail) return false;
    try {
      const prev = (localStorage.getItem(AUTH_USER_SCOPE_KEY) || '').trim().toLowerCase();
      if (prev && prev !== cleanEmail) {
        await idbClear();
        localStorage.removeItem(SYNC_ETAGS_KEY);
        localStorage.removeItem(MAJ_KEY);
        localStorage.setItem(AUTH_USER_SCOPE_KEY, cleanEmail);
        return true;
      }
      if (!prev) {
        localStorage.setItem(AUTH_USER_SCOPE_KEY, cleanEmail);
      }
    } catch {}
    return false;
  },

  loadSyncEtag(dataset: string): string {
    try {
      const raw = localStorage.getItem(SYNC_ETAGS_KEY);
      if (!raw) return '';
      const map = JSON.parse(raw) as Record<string, string>;
      return typeof map?.[dataset] === 'string' ? map[dataset] : '';
    } catch {
      return '';
    }
  },

  saveSyncEtag(dataset: string, etag: string | null) {
    try {
      const raw = localStorage.getItem(SYNC_ETAGS_KEY);
      const map: Record<string, string> = raw ? (JSON.parse(raw) || {}) : {};
      if (!etag) {
        delete map[dataset];
      } else {
        map[dataset] = etag;
      }
      localStorage.setItem(SYNC_ETAGS_KEY, JSON.stringify(map));
    } catch {}
  }
};

export const clearAll = () => storageService.clearAll();
