import type { PublicCatalogBundle, WebStorageSummary } from "@/api/types";
import { DEFAULT_TERM } from "@/engine/domain/constants";
import {
  type PersonalStoreState,
  type PublicOverlayState,
  type WebDbState,
  createEmptyPersonalState,
  createEmptyPublicOverlay,
  ensurePersonalStateShape,
  ensurePublicOverlayShape,
} from "./types";

export const IDB_NAME = "shike_web_v1";
const IDB_VERSION = 1;
const STORE_NAME = "kv";

const KEY_PERSONAL = "personal_state";
const KEY_OVERLAY = "public_overlay";
const KEY_CATALOG = "cached_catalog";

const LS_PREFIX = "shike_web_v1:";

export type StorageBackendKind = "indexeddb" | "localstorage" | "memory";

export interface WebStorageAdapterOptions {
  dbName?: string;
  indexedDB?: IDBFactory | null;
  localStorage?: Storage | null;
  defaultTerm?: string;
}

function estimateJsonBytes(value: unknown): number {
  if (value === null || value === undefined) return 0;
  try {
    return new TextEncoder().encode(JSON.stringify(value)).length;
  } catch {
    return 0;
  }
}

function resolveDefaultIndexedDB(): IDBFactory | null {
  try {
    return typeof globalThis.indexedDB !== "undefined" ? globalThis.indexedDB : null;
  } catch {
    return null;
  }
}

function resolveDefaultLocalStorage(): Storage | null {
  try {
    if (typeof globalThis.localStorage === "undefined") return null;
    const probeKey = `${LS_PREFIX}__probe__`;
    globalThis.localStorage.setItem(probeKey, "1");
    globalThis.localStorage.removeItem(probeKey);
    return globalThis.localStorage;
  } catch {
    return null;
  }
}

export class WebStorageAdapter {
  private readonly dbName: string;
  private readonly idbFactory: IDBFactory | null;
  private readonly ls: Storage | null;
  private readonly defaultTerm: string;
  private readonly memoryStore = new Map<string, unknown>();

  private dbPromise: Promise<IDBDatabase | null> | null = null;
  private dbInstance: IDBDatabase | null = null;
  private backendKind: StorageBackendKind = "memory";

  constructor(options: WebStorageAdapterOptions = {}) {
    this.dbName = options.dbName ?? IDB_NAME;
    this.idbFactory =
      options.indexedDB !== undefined ? options.indexedDB : resolveDefaultIndexedDB();
    this.ls =
      options.localStorage !== undefined
        ? options.localStorage
        : resolveDefaultLocalStorage();
    this.defaultTerm = options.defaultTerm ?? DEFAULT_TERM;

    if (this.idbFactory) {
      this.backendKind = "indexeddb";
    } else if (this.ls) {
      this.backendKind = "localstorage";
    } else {
      this.backendKind = "memory";
    }
  }

  getBackendKind(): StorageBackendKind {
    return this.backendKind;
  }

  private openDb(): Promise<IDBDatabase | null> {
    if (!this.idbFactory) {
      this.backendKind = this.ls ? "localstorage" : "memory";
      return Promise.resolve(null);
    }
    if (this.dbPromise) {
      return this.dbPromise;
    }

    const factory = this.idbFactory;
    this.dbPromise = new Promise<IDBDatabase | null>((resolve) => {
      try {
        const request = factory.open(this.dbName, IDB_VERSION);
        request.onupgradeneeded = () => {
          const db = request.result;
          if (!db.objectStoreNames.contains(STORE_NAME)) {
            db.createObjectStore(STORE_NAME);
          }
        };
        request.onsuccess = () => {
          const db = request.result;
          this.dbInstance = db;
          this.backendKind = "indexeddb";
          db.onversionchange = () => {
            db.close();
            this.dbInstance = null;
            this.dbPromise = null;
          };
          resolve(db);
        };
        request.onerror = () => {
          this.dbPromise = null;
          this.backendKind = this.ls ? "localstorage" : "memory";
          resolve(null);
        };
        request.onblocked = () => {
          this.dbPromise = null;
          this.backendKind = this.ls ? "localstorage" : "memory";
          resolve(null);
        };
      } catch {
        this.dbPromise = null;
        this.backendKind = this.ls ? "localstorage" : "memory";
        resolve(null);
      }
    });
    return this.dbPromise;
  }

  private async readKey<T>(key: string): Promise<T | null> {
    const db = await this.openDb();
    if (db) {
      try {
        return await new Promise<T | null>((resolve, reject) => {
          const tx = db.transaction(STORE_NAME, "readonly");
          const store = tx.objectStore(STORE_NAME);
          const req = store.get(key);
          req.onsuccess = () => resolve((req.result as T | undefined) ?? null);
          req.onerror = () => reject(req.error);
        });
      } catch {
        this.backendKind = this.ls ? "localstorage" : "memory";
      }
    }

    if (this.memoryStore.has(key)) {
      return (this.memoryStore.get(key) as T) ?? null;
    }

    if (this.ls) {
      try {
        const raw = this.ls.getItem(`${LS_PREFIX}${key}`);
        if (raw !== null) {
          const parsed = JSON.parse(raw) as T;
          this.memoryStore.set(key, parsed);
          return parsed;
        }
      } catch {
        // ignore storage read errors
      }
    }
    return null;
  }

  private async writeKey(key: string, value: unknown, allowLocalStorage = true): Promise<void> {
    const db = await this.openDb();
    if (db) {
      try {
        await new Promise<void>((resolve, reject) => {
          const tx = db.transaction(STORE_NAME, "readwrite");
          const store = tx.objectStore(STORE_NAME);
          const req = store.put(value, key);
          req.onerror = () => reject(req.error);
          tx.oncomplete = () => resolve();
          tx.onerror = () => reject(tx.error);
          tx.onabort = () => reject(tx.error ?? new Error("IDB transaction aborted"));
        });
        this.memoryStore.set(key, value);
        return;
      } catch {
        this.backendKind = this.ls ? "localstorage" : "memory";
      }
    }

    this.memoryStore.set(key, value);
    if (allowLocalStorage && this.ls) {
      try {
        this.ls.setItem(`${LS_PREFIX}${key}`, JSON.stringify(value));
      } catch {
        // QuotaExceededError in private browsing: memoryStore still retains state for session
      }
    }
  }

  private async deleteKey(key: string): Promise<void> {
    const db = await this.openDb();
    if (db) {
      try {
        await new Promise<void>((resolve, reject) => {
          const tx = db.transaction(STORE_NAME, "readwrite");
          const store = tx.objectStore(STORE_NAME);
          const req = store.delete(key);
          req.onerror = () => reject(req.error);
          tx.oncomplete = () => resolve();
          tx.onerror = () => reject(tx.error);
        });
      } catch {
        // continue fallback deletion
      }
    }

    this.memoryStore.delete(key);
    if (this.ls) {
      try {
        this.ls.removeItem(`${LS_PREFIX}${key}`);
      } catch {
        // ignore
      }
    }
  }

  async loadState(): Promise<WebDbState> {
    const [rawPersonal, rawOverlay, cachedCatalog] = await Promise.all([
      this.readKey<PersonalStoreState>(KEY_PERSONAL),
      this.readKey<PublicOverlayState>(KEY_OVERLAY),
      this.readKey<PublicCatalogBundle>(KEY_CATALOG),
    ]);
    const fallbackTerm = cachedCatalog?.default_term || this.defaultTerm;
    const personal = ensurePersonalStateShape(rawPersonal, fallbackTerm);
    const publicOverlay = ensurePublicOverlayShape(rawOverlay);
    return {
      personal,
      publicOverlay,
      cachedCatalog,
      updated_at: personal.updated_at || publicOverlay.updated_at,
    };
  }

  async savePersonalState(state: PersonalStoreState): Promise<void> {
    const stamped: PersonalStoreState = {
      ...state,
      updated_at: new Date().toISOString(),
    };
    await this.writeKey(KEY_PERSONAL, stamped, true);
  }

  async savePublicOverlay(overlay: PublicOverlayState): Promise<void> {
    const stamped: PublicOverlayState = {
      ...overlay,
      updated_at: new Date().toISOString(),
    };
    await this.writeKey(KEY_OVERLAY, stamped, true);
  }

  async loadCachedCatalog(): Promise<PublicCatalogBundle | null> {
    return this.readKey<PublicCatalogBundle>(KEY_CATALOG);
  }

  async saveCachedCatalog(bundle: PublicCatalogBundle): Promise<void> {
    // Avoid stuffing multi-MB catalog into 5 MB localStorage when IDB is unavailable
    await this.writeKey(KEY_CATALOG, bundle, false);
  }

  async clearPersonalData(): Promise<PersonalStoreState> {
    const empty = createEmptyPersonalState(this.defaultTerm);
    await this.savePersonalState(empty);
    return empty;
  }

  async clearPublicOverlay(): Promise<PublicOverlayState> {
    const empty = createEmptyPublicOverlay();
    await this.savePublicOverlay(empty);
    return empty;
  }

  async clearAllData(): Promise<void> {
    await Promise.all([
      this.deleteKey(KEY_PERSONAL),
      this.deleteKey(KEY_OVERLAY),
      this.deleteKey(KEY_CATALOG),
    ]);
  }

  async getStorageStats(): Promise<WebStorageSummary> {
    const state = await this.loadState();
    let quotaBytes: number | null = null;
    let usageBytes: number | null = null;
    try {
      const nav = globalThis.navigator as
        | { storage?: { estimate?: () => Promise<{ quota?: number; usage?: number }> } }
        | undefined;
      if (nav?.storage?.estimate) {
        const est = await nav.storage.estimate();
        quotaBytes = typeof est.quota === "number" ? est.quota : null;
        usageBytes = typeof est.usage === "number" ? est.usage : null;
      }
    } catch {
      // ignore unsupported storage estimate API
    }

    const estimatedBytes =
      estimateJsonBytes(state.personal) +
      estimateJsonBytes(state.publicOverlay) +
      estimateJsonBytes(state.cachedCatalog);

    const hasOverlay =
      state.publicOverlay.user_offerings.length > 0 ||
      state.publicOverlay.deleted_term_sources.length > 0 ||
      state.publicOverlay.replace_base_catalog;

    return {
      backend: this.backendKind,
      db_name: this.dbName,
      catalog_hash: state.cachedCatalog?.content_hash ?? "",
      catalog_generated_at: state.cachedCatalog?.generated_at ?? "",
      catalog_cached: state.cachedCatalog !== null,
      has_public_overlay: hasOverlay,
      estimated_bytes: estimatedBytes,
      quota_bytes: quotaBytes,
      usage_bytes: usageBytes,
      counts: {
        public_offerings: state.cachedCatalog?.offerings.length ?? 0,
        overlay_offerings: state.publicOverlay.user_offerings.length,
        completed_courses: state.personal.completed_courses.length,
        completed_overrides: state.personal.completed_course_overrides.length,
        curriculum_plan: state.personal.curriculum_plan.length,
        graduation_requirements: state.personal.graduation_requirements.length,
        graduation_adjustments: state.personal.graduation_adjustments.length,
        committed_courses: state.personal.committed_courses.length,
        import_issues: state.personal.import_issues.length,
      },
      updated_at: state.updated_at,
    };
  }

  close(): void {
    if (this.dbInstance) {
      this.dbInstance.close();
      this.dbInstance = null;
    }
    this.dbPromise = null;
  }
}

export const webStorage = new WebStorageAdapter();
