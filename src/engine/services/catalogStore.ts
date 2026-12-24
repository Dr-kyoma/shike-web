import type {
  CatalogUpdateCheckResult,
  CommittedCourseItem,
  CommittedTermSummary,
  PublicCatalogBundle,
  PublicCatalogMeta,
  WebStorageSummary,
} from "@/api/types";
import { DEFAULT_TERM } from "../domain";
import {
  type PersonalStoreState,
  type PublicOverlayState,
  WebStorageAdapter,
  createEmptyPersonalState,
  createEmptyPublicOverlay,
  webStorage,
} from "../storage";
import { buildCatalogSnapshot } from "./catalogBuilder";
import { type CatalogSnapshot, emptySnapshot } from "./catalogModels";
import { buildCommittedIndexes } from "./committedCache";

export interface CatalogStoreEvent {
  type: "snapshot_rebuilt" | "catalog_update_available" | "catalog_updated";
  snapshot?: CatalogSnapshot;
  update?: CatalogUpdateCheckResult;
}

export type CatalogStoreListener = (event: CatalogStoreEvent) => void;

export interface CatalogStoreOptions {
  storage?: WebStorageAdapter;
  catalogUrl?: string;
  metaUrl?: string;
  fetchImpl?: typeof fetch;
  initialCatalog?: PublicCatalogBundle | null;
  autoFetch?: boolean;
}

export interface RebuildResultSummary {
  rows_indexed: number;
  distinct_courses: number;
  offerings_indexed: number;
  rebuild_ms: number;
  built_at: string;
  current_term: string;
}

export class CatalogStore {
  private readonly storage: WebStorageAdapter;
  private readonly catalogUrl: string;
  private readonly metaUrl: string;
  private readonly fetchImpl: typeof fetch | null;
  private readonly autoFetch: boolean;
  private readonly listeners = new Set<CatalogStoreListener>();

  private baseCatalog: PublicCatalogBundle | null = null;
  private publicOverlay: PublicOverlayState = createEmptyPublicOverlay();
  private personal: PersonalStoreState = createEmptyPersonalState(DEFAULT_TERM);
  private snapshot: CatalogSnapshot = emptySnapshot("indexeddb://shike_web_v1", DEFAULT_TERM);
  private initialized = false;
  private initPromise: Promise<void> | null = null;
  private updateInfo: CatalogUpdateCheckResult | null = null;

  constructor(options: CatalogStoreOptions = {}) {
    this.storage = options.storage ?? webStorage;
    this.catalogUrl = options.catalogUrl ?? "./data/public-catalog.json";
    this.metaUrl = options.metaUrl ?? "./data/catalog-meta.json";
    this.fetchImpl =
      options.fetchImpl ??
      (typeof globalThis.fetch === "function" ? globalThis.fetch.bind(globalThis) : null);
    this.autoFetch = options.autoFetch ?? true;
    if (options.initialCatalog) {
      this.baseCatalog = options.initialCatalog;
    }
  }

  subscribe(listener: CatalogStoreListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private emit(event: CatalogStoreEvent): void {
    for (const listener of this.listeners) {
      try {
        listener(event);
      } catch {
        // Isolate subscriber exceptions
      }
    }
  }

  getStorage(): WebStorageAdapter {
    return this.storage;
  }

  getBaseCatalog(): PublicCatalogBundle | null {
    return this.baseCatalog;
  }

  getPersonalState(): PersonalStoreState {
    return this.personal;
  }

  getPublicOverlay(): PublicOverlayState {
    return this.publicOverlay;
  }

  getUpdateInfo(): CatalogUpdateCheckResult | null {
    return this.updateInfo;
  }

  getSnapshot(): CatalogSnapshot {
    return this.snapshot;
  }

  private dbLabel(): string {
    const kind = this.storage.getBackendKind();
    return `${kind}://shike_web_v1`;
  }

  private async fetchRemoteCatalog(noStore = false): Promise<PublicCatalogBundle | null> {
    if (!this.fetchImpl) return null;
    try {
      const res = await this.fetchImpl(this.catalogUrl, {
        cache: noStore ? "no-store" : "default",
      });
      if (!res.ok) return null;
      const parsed = (await res.json()) as PublicCatalogBundle;
      if (!parsed || typeof parsed !== "object" || !Array.isArray(parsed.offerings)) {
        return null;
      }
      return parsed;
    } catch {
      return null;
    }
  }

  private resolveEffectiveTerm(): string {
    const chosen = this.personal.current_term.trim();
    if (chosen) return chosen;
    if (this.baseCatalog?.default_term) return this.baseCatalog.default_term;
    return DEFAULT_TERM;
  }

  private rebuildInMemory(termOverride?: string): RebuildResultSummary {
    const effectiveTerm = termOverride?.trim() || this.resolveEffectiveTerm();
    this.snapshot = buildCatalogSnapshot({
      publicCatalog: this.baseCatalog,
      publicOverlay: this.publicOverlay,
      personal: this.personal,
      currentTerm: effectiveTerm,
      dbPath: this.dbLabel(),
    });
    this.emit({ type: "snapshot_rebuilt", snapshot: this.snapshot });
    return {
      rows_indexed: this.snapshot.rows.length,
      distinct_courses: this.snapshot.distinct_courses,
      offerings_indexed: this.snapshot.offerings_indexed,
      rebuild_ms: this.snapshot.rebuild_ms,
      built_at: this.snapshot.built_at,
      current_term: this.snapshot.current_term,
    };
  }

  async ensureInitialized(): Promise<CatalogSnapshot> {
    if (this.initialized) {
      return this.snapshot;
    }
    if (!this.initPromise) {
      this.initPromise = this.performBoot();
    }
    await this.initPromise;
    return this.snapshot;
  }

  private async performBoot(): Promise<void> {
    try {
      const persisted = await this.storage.loadState();
      this.personal = persisted.personal;
      this.publicOverlay = persisted.publicOverlay;

      const hadCachedCatalog = persisted.cachedCatalog !== null;
      const isFreshPersonal =
        this.personal.completed_courses.length === 0 &&
        this.personal.completed_course_overrides.length === 0 &&
        this.personal.curriculum_plan.length === 0 &&
        this.personal.graduation_requirements.length === 0 &&
        this.personal.graduation_adjustments.length === 0 &&
        this.personal.committed_courses.length === 0 &&
        this.personal.import_status === null;

      if (this.baseCatalog === null) {
        if (persisted.cachedCatalog) {
          this.baseCatalog = persisted.cachedCatalog;
        } else if (this.autoFetch) {
          const fetched = await this.fetchRemoteCatalog(false);
          if (fetched) {
            this.baseCatalog = fetched;
            await this.storage.saveCachedCatalog(fetched);
          }
        }
      } else if (!persisted.cachedCatalog) {
        await this.storage.saveCachedCatalog(this.baseCatalog);
      }

      if (
        this.baseCatalog?.default_term &&
        (!this.personal.current_term || (!hadCachedCatalog && isFreshPersonal))
      ) {
        this.personal = {
          ...this.personal,
          current_term: this.baseCatalog.default_term,
        };
      }

      this.rebuildInMemory();
      this.initialized = true;
    } finally {
      this.initPromise = null;
    }
  }

  async setBaseCatalog(bundle: PublicCatalogBundle): Promise<RebuildResultSummary> {
    this.baseCatalog = bundle;
    await this.storage.saveCachedCatalog(bundle);
    if (!this.personal.current_term && bundle.default_term) {
      this.personal = { ...this.personal, current_term: bundle.default_term };
    }
    this.initialized = true;
    return this.rebuildInMemory();
  }

  async forceRebuild(currentTerm?: string): Promise<RebuildResultSummary> {
    await this.ensureInitialized();
    return this.rebuildInMemory(currentTerm);
  }

  async setCurrentTerm(term: string): Promise<{ current_term: string; rebuild_ms?: number }> {
    await this.ensureInitialized();
    const clean = term.trim();
    const oldTerm = this.personal.current_term;
    if (clean === oldTerm) {
      return { current_term: clean };
    }
    this.personal = {
      ...this.personal,
      current_term: clean,
      updated_at: new Date().toISOString(),
    };
    await this.storage.savePersonalState(this.personal);
    const res = this.rebuildInMemory(clean);
    return { current_term: clean, rebuild_ms: res.rebuild_ms };
  }

  /** Fast <1ms in-place swap of graduation_adjustments + IDB save. */
  async saveGraduationAdjustmentsFast(
    nextPersonal: PersonalStoreState,
  ): Promise<void> {
    this.personal = { ...nextPersonal, updated_at: new Date().toISOString() };
    await this.storage.savePersonalState(this.personal);
    this.snapshot = {
      ...this.snapshot,
      graduation_adjustments: this.personal.graduation_adjustments,
    };
    this.emit({ type: "snapshot_rebuilt", snapshot: this.snapshot });
  }

  /** Fast <1ms in-place reload of committed_courses + indexes + IDB save. */
  async saveCommittedFast(
    nextPersonal: PersonalStoreState,
  ): Promise<CommittedTermSummary[]> {
    this.personal = { ...nextPersonal, updated_at: new Date().toISOString() };
    await this.storage.savePersonalState(this.personal);
    const committedRows: CommittedCourseItem[] = [...this.personal.committed_courses].sort(
      (a, b) => {
        if (a.created_at < b.created_at) return -1;
        if (a.created_at > b.created_at) return 1;
        return a.id - b.id;
      },
    );
    const indexes = buildCommittedIndexes(committedRows);
    this.snapshot = {
      ...this.snapshot,
      committed_courses: committedRows,
      committed_terms_by_code: indexes.byCode,
      committed_terms_by_name: indexes.byName,
      committed_terms_summary: indexes.summary,
    };
    this.emit({ type: "snapshot_rebuilt", snapshot: this.snapshot });
    return indexes.summary;
  }

  /** Persist updated personal state and rebuild full catalog snapshot. */
  async savePersonalAndRebuild(
    nextPersonal: PersonalStoreState,
  ): Promise<RebuildResultSummary> {
    this.personal = { ...nextPersonal, updated_at: new Date().toISOString() };
    await this.storage.savePersonalState(this.personal);
    return this.rebuildInMemory(this.personal.current_term);
  }

  /** Persist updated overlay (and optionally personal state) and rebuild full snapshot. */
  async saveOverlayAndRebuild(
    nextOverlay: PublicOverlayState,
    nextPersonal?: PersonalStoreState,
  ): Promise<RebuildResultSummary> {
    const now = new Date().toISOString();
    this.publicOverlay = { ...nextOverlay, updated_at: now };
    if (nextPersonal) {
      this.personal = { ...nextPersonal, updated_at: now };
      await Promise.all([
        this.storage.savePublicOverlay(this.publicOverlay),
        this.storage.savePersonalState(this.personal),
      ]);
    } else {
      await this.storage.savePublicOverlay(this.publicOverlay);
    }
    return this.rebuildInMemory(this.personal.current_term);
  }

  /** Background version check against ./data/catalog-meta.json. */
  async checkCatalogUpdate(): Promise<CatalogUpdateCheckResult> {
    await this.ensureInitialized();
    const currentHash = this.baseCatalog?.content_hash ?? "";
    const fallback: CatalogUpdateCheckResult = {
      update_available: false,
      current_hash: currentHash,
      remote_hash: currentHash,
      remote_generated_at: this.baseCatalog?.generated_at ?? "",
      remote_terms: this.baseCatalog?.terms ?? [],
    };
    if (!this.fetchImpl) {
      return fallback;
    }
    try {
      const res = await this.fetchImpl(this.metaUrl, { cache: "no-store" });
      if (!res.ok) return fallback;
      const meta = (await res.json()) as Partial<PublicCatalogMeta>;
      const remoteHash = typeof meta.content_hash === "string" ? meta.content_hash.trim() : "";
      if (!remoteHash) return fallback;

      const result: CatalogUpdateCheckResult = {
        update_available: Boolean(remoteHash && remoteHash !== currentHash),
        current_hash: currentHash,
        remote_hash: remoteHash,
        remote_generated_at: typeof meta.generated_at === "string" ? meta.generated_at : "",
        remote_terms: Array.isArray(meta.terms) ? meta.terms : [],
      };
      this.updateInfo = result;
      if (result.update_available) {
        this.emit({ type: "catalog_update_available", update: result });
      }
      return result;
    } catch {
      return fallback;
    }
  }

  /** Fetch the latest public-catalog.json and swap it into IDB + memory. */
  async applyCatalogUpdate(): Promise<{
    updated: boolean;
    catalog_hash: string;
    rebuild_ms: number;
  }> {
    await this.ensureInitialized();
    const fetched = await this.fetchRemoteCatalog(true);
    if (!fetched) {
      return {
        updated: false,
        catalog_hash: this.baseCatalog?.content_hash ?? "",
        rebuild_ms: 0,
      };
    }
    const prevDefaultTerm = this.baseCatalog?.default_term ?? "";
    this.baseCatalog = fetched;
    await this.storage.saveCachedCatalog(fetched);
    if (
      fetched.default_term &&
      (!this.personal.current_term || this.personal.current_term === prevDefaultTerm) &&
      this.personal.current_term !== fetched.default_term
    ) {
      this.personal = {
        ...this.personal,
        current_term: fetched.default_term,
        updated_at: new Date().toISOString(),
      };
      await this.storage.savePersonalState(this.personal);
    }
    this.updateInfo = null;
    const res = this.rebuildInMemory();
    this.emit({ type: "catalog_updated", snapshot: this.snapshot });
    return {
      updated: true,
      catalog_hash: fetched.content_hash,
      rebuild_ms: res.rebuild_ms,
    };
  }

  async resetPublicOverlay(): Promise<RebuildResultSummary> {
    await this.ensureInitialized();
    this.publicOverlay = await this.storage.clearPublicOverlay();
    // Ensure current term is valid if the user was on a custom overlay term
    const availableTerms = new Set(this.baseCatalog?.terms ?? []);
    if (
      availableTerms.size > 0 &&
      !availableTerms.has(this.personal.current_term) &&
      this.baseCatalog?.default_term
    ) {
      this.personal = {
        ...this.personal,
        current_term: this.baseCatalog.default_term,
        updated_at: new Date().toISOString(),
      };
      await this.storage.savePersonalState(this.personal);
    }
    return this.rebuildInMemory();
  }

  async clearPersonalDatabase(): Promise<RebuildResultSummary> {
    await this.ensureInitialized();
    const defaultTerm = this.baseCatalog?.default_term || DEFAULT_TERM;
    const empty = createEmptyPersonalState(defaultTerm);
    this.personal = empty;
    await this.storage.savePersonalState(empty);
    return this.rebuildInMemory(defaultTerm);
  }

  async getStorageSummary(): Promise<WebStorageSummary> {
    await this.ensureInitialized();
    return this.storage.getStorageStats();
  }

  /** Reset in-memory state (for tests). */
  resetMemoryOnly(): void {
    this.initialized = false;
    this.initPromise = null;
    this.updateInfo = null;
    this.baseCatalog = null;
    this.publicOverlay = createEmptyPublicOverlay();
    this.personal = createEmptyPersonalState(DEFAULT_TERM);
    this.snapshot = emptySnapshot(this.dbLabel(), DEFAULT_TERM);
  }
}

export const catalogStore = new CatalogStore();
