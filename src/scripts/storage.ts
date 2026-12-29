// Local persistence for the buyer's nights and rendered video. Nothing here leaves the browser.
import { type DraftState, parseDraft, type WhoId } from "../lib/video";

export const STORAGE_KEY = "sky-rewind:nights:v1";
const DB_NAME = "sky-rewind";
const STORE_NAME = "video";

export function loadDraft(fallbackWho: WhoId = "aku"): DraftState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return parseDraft(null, fallbackWho);
    return parseDraft(JSON.parse(raw), fallbackWho);
  } catch {
    return parseDraft(null, fallbackWho);
  }
}

export function saveDraft(draft: DraftState): boolean {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(draft));
    return true;
  } catch {
    return false;
  }
}

export function clearDraft(): void {
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch {
    // Private windows can refuse storage.
  }
}

function withStore<T>(mode: IDBTransactionMode, act: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined") {
      reject(new Error("IndexedDB unavailable"));
      return;
    }
    const open = indexedDB.open(DB_NAME, 1);
    open.onupgradeneeded = () => {
      if (!open.result.objectStoreNames.contains(STORE_NAME)) {
        open.result.createObjectStore(STORE_NAME);
      }
    };
    open.onerror = () => reject(open.error ?? new Error("IndexedDB open failed"));
    open.onsuccess = () => {
      const db = open.result;
      const tx = db.transaction(STORE_NAME, mode);
      const req = act(tx.objectStore(STORE_NAME));
      tx.oncomplete = () => {
        db.close();
        resolve(req.result);
      };
      tx.onerror = tx.onabort = () => {
        db.close();
        reject(tx.error ?? new Error("IndexedDB transaction failed"));
      };
    };
  });
}

export async function loadSavedVideo(key = "last"): Promise<Blob | null> {
  try {
    const result = await withStore<unknown>("readonly", (store) => store.get(key));
    return result instanceof Blob ? result : null;
  } catch {
    return null;
  }
}

export async function saveVideoBlob(blob: Blob, key = "last"): Promise<boolean> {
  try {
    await withStore("readwrite", (store) => store.put(blob, key));
    return true;
  } catch {
    return false;
  }
}

export async function clearSavedVideos(): Promise<void> {
  try {
    await withStore("readwrite", (store) => store.clear());
  } catch {
    // Ignore storage errors on clear.
  }
}
