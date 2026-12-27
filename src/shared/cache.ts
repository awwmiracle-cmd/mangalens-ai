import type { VisionTranslationResult } from './types';

const DB_NAME = 'mangalens_cache_v1';
const STORE_NAME = 'image_translations';
const MAX_ENTRIES = 240;

interface CacheRecord {
  key: string;
  value: VisionTranslationResult;
  updatedAt: number;
}

export class TranslationCache {
  private mem = new Map<string, VisionTranslationResult>();
  private dbPromise: Promise<IDBDatabase | null> | null = null;
  private incognito = true;

  setIncognito(enabled: boolean): void {
    this.incognito = enabled;
    if (enabled) {
      void this.purgeDiskCache();
    }
  }

  isIncognito(): boolean {
    return this.incognito;
  }

  private openDb(): Promise<IDBDatabase | null> {
    if (this.dbPromise) return this.dbPromise;
    if (typeof indexedDB === 'undefined') {
      this.dbPromise = Promise.resolve(null);
      return this.dbPromise;
    }
    this.dbPromise = new Promise((resolve) => {
      try {
        const req = indexedDB.open(DB_NAME, 1);
        req.onupgradeneeded = () => {
          const db = req.result;
          if (!db.objectStoreNames.contains(STORE_NAME)) {
            const store = db.createObjectStore(STORE_NAME, { keyPath: 'key' });
            store.createIndex('updatedAt', 'updatedAt', { unique: false });
          }
        };
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => resolve(null);
      } catch {
        resolve(null);
      }
    });
    return this.dbPromise;
  }

  async get(key: string): Promise<VisionTranslationResult | null> {
    const hit = this.mem.get(key);
    if (hit) return { ...hit, fromCache: true };

    if (this.incognito) return null;

    const db = await this.openDb();
    if (!db) return null;

    return new Promise((resolve) => {
      try {
        const tx = db.transaction(STORE_NAME, 'readonly');
        const store = tx.objectStore(STORE_NAME);
        const req = store.get(key);
        req.onsuccess = () => {
          const rec = req.result as CacheRecord | undefined;
          if (rec?.value) {
            this.mem.set(key, rec.value);
            resolve({ ...rec.value, fromCache: true });
          } else {
            resolve(null);
          }
        };
        req.onerror = () => resolve(null);
      } catch {
        resolve(null);
      }
    });
  }

  async set(key: string, value: VisionTranslationResult): Promise<void> {
    this.mem.set(key, value);
    if (this.mem.size > (this.incognito ? 40 : MAX_ENTRIES)) {
      const oldestKey = this.mem.keys().next().value;
      if (oldestKey) this.mem.delete(oldestKey);
    }

    // In incognito mode, NEVER persist anything to disk (IndexedDB)
    if (this.incognito) return;

    const db = await this.openDb();
    if (!db) return;

    await new Promise<void>((resolve) => {
      try {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        const store = tx.objectStore(STORE_NAME);
        store.put({ key, value, updatedAt: Date.now() } satisfies CacheRecord);
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      } catch {
        resolve();
      }
    });
  }

  async purgeDiskCache(): Promise<void> {
    if (typeof indexedDB === 'undefined') return;
    try {
      const db = await this.openDb();
      if (db) {
        await new Promise<void>((resolve) => {
          try {
            const tx = db.transaction(STORE_NAME, 'readwrite');
            tx.objectStore(STORE_NAME).clear();
            tx.oncomplete = () => resolve();
            tx.onerror = () => resolve();
          } catch {
            resolve();
          }
        });
      }
    } catch {
      // ignore
    }
  }

  async clear(): Promise<void> {
    this.mem.clear();
    await this.purgeDiskCache();
  }
}

/** Fast deterministic FNV-1a hash for generating stable cache keys */
export function hashString(input: string): string {
  let hash = 2166136261;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(36);
}
