# 拾课 Web (`shike-web` v2.3) Independent Verification Report

- **Verdict**: **PASS (All v2.2 & v2.3 Verification Gates Green)**
- **Verified At (UTC)**: `2026-12-24T10:04:00Z`
- **Scope**: Pure browser-local SPA + PWA (`拾课Web` v2.3 sync), cross-language parity vs desktop `拾课v2` v2.3, zero-privacy forensic audit, lazy SheetJS bundle audit, and live multi-device real-browser E2E QA (`390×844` mobile & `1440×900` desktop, Light & Dark themes).

---

## Executive Summary

| Gate | Description | Result | Key Metrics |
| --- | --- | --- | --- |
| **Gate 1** | Typecheck, Unit & Integration Tests (`拾课Web`) | **PASS** | `tsc --noEmit`: 0 errors; Vitest: **40 / 40 passed** (`domain`: 22, `storage`: 4, `services`: 14) |
| **Gate 2** | Production Build & Lazy SheetJS Chunk Audit | **PASS** | `vite build`: 0 errors (4.50 s); `xlsx-DmfUrazE.js` isolated (`429.48 kB` raw / `143.08 kB` gz, NOT in `index.html`); `public-catalog.json`: **6,563** offerings / `273.90 KiB` gz6 (`252.69 KiB` gz9) |
| **Gate 3** | Cross-Language Python (`拾课v2` v2.3) vs TS (`拾课Web` v2.3) Parity | **PASS** | **15 / 15 v2.3 parity suites** exact functional match across all 3 public terms + dual-affiliation `curriculum_plan` + graduation allocation |
| **Gate 4** | Mandatory Forensic Zero-Privacy Audit | **PASS** | `audit_privacy.py --include-dist` + independent byte scan: **0 findings**, 0 `.db`/`.xls`/`.xlsx`, 0 personal names/paths |
| **Gate 5** | Live Real-Browser Multi-Device & Theme E2E QA (`v2.3`) | **PASS** | Headless Chrome CDP: **100% checks passed**, **0 console/page/HTTP errors**, **0 horizontal overflow**, SW `shike-web-v2.3.0` active; 2 real CSS bugs caught visually & verified fixed (#16/#17 & #33/#34) |

---

## Visual QA Defects Caught & Resolved

1. **Issue #16 / #17 (`<Badge>` / `<Button>` responsive `hidden sm:inline-flex` override on mobile)**:
   - Hardcoded `"inline-flex"` in `Badge.tsx` and `Button.tsx` overrode `hidden` on `< sm` mobile (causing query latency badge overlap inside the mobile search input). Fixed by omitting base `"inline-flex"` when an explicit display utility is provided; verified `display: none` on `390×844` mobile and visible on `1440×900` desktop.
2. **Issue #33 / #34 (Tailwind v4 unlayered `.chip-scroller` blocking desktop chip wrapping)**:
   - Unlayered `.chip-scroller` (`flex-wrap: nowrap; overflow-x: auto;`) in `src/styles/globals.css` had higher cascade priority than Tailwind v4 `@layer utilities` (`sm:flex-wrap sm:overflow-visible`), clipping the new v2.3 `培养方案内` / `方案外` chips on `1440×900` desktop.
   - Fixed by wrapping `.chip-scroller` inside `@layer components { ... }` in `globals.css` + `sm:items-start` alignment in `SearchFilterBar.tsx`. Verified `flexWrap: "wrap"` and `scrollWidth <= clientWidth` on `1440×900` desktop while keeping single-row snap-scrolling on `390×844` mobile.

---

## Gate 1 — Typecheck, Unit & Integration Tests (`拾课Web`)

- `npm run typecheck` (`tsc -p tsconfig.app.json --noEmit`): **0 errors**.
- `npm run test` (`vitest run`): **40 / 40 passed** across 3 files:
  - `src/engine/__tests__/domain.test.ts`: **22 / 22 passed** (including v2.3 `findCategoryColumns`, `combineCategoryParts`, `extractCombinedCategory`, `resolveGraduationCategory`, `gen_ed_norm`/`gen_ed_raw` precedence, O(1) bitmask engine, period 13, RFC 5545 ICS folding/RRULE).
  - `src/engine/__tests__/storage.test.ts`: **4 / 4 passed** (`fake-indexeddb` `shike_web_v1`, personal snapshot v1 roundtrip, v1/v2 backup compat).
  - `src/engine/__tests__/services.test.ts`: **14 / 14 passed** (including v2.3 262 `学科开放选修课` 35 direct classes incl. `E3. Strategic Management`, 261 `1004004283 财务报表分析` mixed per-offering categories, 261 dual-affiliation `1004004022` & `1004004082`, strict `is_in_curriculum` partition, clean `filter_options`, graduation allocation for selected & committed courses, multi-column `课程类别一` + `课程类别二` `.xlsx` import, O(1) conflict hiding, timetable + `.ics`, snapshot roundtrip, and transactional rollback).

---

## Gate 2 — Production Build & Lazy SheetJS Chunk Audit (`拾课Web` v2.3)

- `npm run build` (`tsc -b && vite build`): **0 errors** (4.50 s, 1,758 modules transformed).

| Asset | Raw Size | Gzip (Vite / gz6) | Gzip (gz9) | Loading Mode |
| --- | ---: | ---: | ---: | --- |
| `dist/index.html` | 2.40 kB | 1.07 kB | — | Entry HTML |
| `dist/assets/index-yGUakrRA.css` | 90.57 kB (88.45 KiB) | 15.40 kB (15.04 KiB) | 14.80 KiB | Initial CSS |
| `dist/assets/index-BnI2CY6j.js` | 618.29 kB (603.80 KiB) | 185.98 kB (180.45 KiB) | 179.96 KiB | Initial Main JS |
| `dist/assets/icons-BzYR57ei.js` | 45.72 kB (44.65 KiB) | 10.73 kB (10.49 KiB) | 10.40 KiB | Preloaded Icons |
| `dist/assets/vendor-Dvk7jCCb.js` | 4.79 kB (4.68 KiB) | 1.87 kB (1.83 KiB) | 1.83 KiB | Preloaded Vendor |
| `dist/assets/CompletedWorkspace-CM3WQBn3.js` | 30.25 kB (29.54 KiB) | 8.05 kB (7.79 KiB) | 7.77 KiB | Route Lazy |
| `dist/assets/GraduationWorkspace-CA4Hr3J4.js` | 38.50 kB (37.60 KiB) | 9.42 kB (9.13 KiB) | 9.09 KiB | Route Lazy |
| `dist/assets/TimetableWorkspace-DZVxpYZ_.js` | 42.83 kB (41.83 KiB) | 12.86 kB (12.45 KiB) | 12.42 KiB | Route Lazy |
| `dist/assets/DataManagementView-Gnth06se.js` | 45.87 kB (44.79 KiB) | 12.68 kB (12.24 KiB) | 12.19 KiB | Route Lazy |
| `dist/assets/xlsx-DmfUrazE.js` | **429.48 kB (419.41 KiB)** | **143.08 kB (138.59 KiB)** | **138.37 KiB** | **On-Demand Lazy** |
| `dist/data/public-catalog.json` | 4,692.70 kB (4,582.72 KiB) | 273.90 KiB | 252.69 KiB | Fetched & IDB-Cached |

- **Lazy SheetJS proof**: `dist/index.html` has **zero** `xlsx` references; `index-BnI2CY6j.js` has **0 static imports** and **0 bundled SheetJS code**, referencing `./xlsx-DmfUrazE.js` strictly via dynamic `import()`. Live browser network capture confirmed **0** `xlsx` requests across boot, search, timetable, graduation, and snapshot import, and **1** on-demand fetch strictly upon `.xlsx` file upload.

---

## Gate 3 — Cross-Language Python (`拾课v2` v2.3) vs TS (`拾课Web` v2.3) Parity Audit

Automated side-by-side parity suite comparing live FastAPI `拾课v2` v2.3 endpoints on a sanitized public-only SQLite copy (`6,563` public offerings, `1,805` public courses, `6,435` catalog rows, `content_hash="1d76793424e224ed"`) against `拾课Web` v2.3 TypeScript `createLocalApi`:

| Parity Suite | Verified v2.3 Behavior | Result |
| --- | --- | --- |
| `meta` & `t1_filter_options` | 6,563 offerings, 1,805 courses, 6,435 catalog rows; clean `filter_options` (zero `|` pipe leakage) | **EXACT MATCH** |
| `t2_262_subject_open` (`2026-2027学年第二学期`) | **35** direct `学科开放选修课` classes including `1004000093 E3. Strategic Management` | **EXACT MATCH** |
| `t2_262_pro_electives` (`2026-2027学年第二学期`) | **125** `专业方向选修课` classes | **EXACT MATCH** *(see note)* |
| `t1_261_fsa_*` (`1004004283 财务报表分析`) | Mixed per-offering categories preserved (`2238/2241/2242` = `专业方向选修课`, `2239/2240` = `学科开放选修课`; zero cross-contamination) | **EXACT MATCH** |
| `v23_dual_affiliation` (with identical synthetic `curriculum_plan` + `graduation_requirements`) | `1004004022` (5 `学科开放选修课` / 3 `专业方向选修课`) & `1004004082` (7 `专业方向选修课` / 2 `学科开放选修课`) dual-affiliation search, `curriculum_category_norm` & `all_categories`, strict `is_in_curriculum` partition (`17 + 6,418 = 6,435`), graduation allocation (`selected_courses` & `committed_courses`), and `GET /api/course/1004004022` detail | **EXACT MATCH** |
| `t1_search_conflict_*` & `timetable` | O(1) conflict detection & `hide_conflicts=true`, pairwise timetable conflicts, odd/even weeks, period `10–13` (`raw_end_period=13`), 16-week `week_counts` | **EXACT MATCH** |
| `t2_offered_*` & `t0_offered_all` | Term switching across all 3 public terms | **EXACT MATCH** |

- **Note on legacy `拾课v2` `admin_class` fast-path**: On rows whose Excel row index is `"21"` (e.g. `offering_id=21` and `offering_id=6583` where `"0": "21"` precedes key `"21":`), `拾课v2`'s substring shortcut `row_json.find('"21"')` misreads `"1"`, while `拾课Web`'s `sync_public_catalog.py` parses JSON properly (`parsed.get("21")`). All functional search, category, conflict, timetable, detail, and graduation outputs match 100%.

---

## Gate 4 — Mandatory Forensic Zero-Privacy Audit

- `scripts/audit_privacy.py --include-dist --report docs/PRIVACY_AUDIT_REPORT.md`: **PASS (0 findings)** (see [PRIVACY_AUDIT_REPORT.md](./PRIVACY_AUDIT_REPORT.md)).
- Independent byte + extension scan across `拾课Web/` (including `dist/` and `docs/`): **0** `.db`/`.sqlite*`/`.xls`/`.xlsx`, **0** forbidden directories, **0** personal names/usernames/local profile paths, public-only `public-catalog.json` verified.

---

## Gate 5 — Live Real-Browser Multi-Device & Theme E2E QA (`v2.3`)

Executed in real headless Chrome (CDP) against `vite preview --host 127.0.0.1 --port 4173` on mobile (`390×844`, DPR 2, iPhone UA) and desktop (`1440×900`, DPR 1), both Light & Dark themes:

- **10-Second Mandatory Disclaimer Gate (Fresh Visit)**:
  - Opens on first visit with `closedby="none"`, hidden close `×`, countdown banner (`10 秒`), and disabled primary button (`请先仔细阅读（10 秒后可同意）`).
  - Verified bypass resistance: `Escape`, backdrop click, and `Ctrl+K` all remain blocked while gate is active.
  - Verified live unlock after full 10 seconds to `我已阅读并同意，进入使用`; consent persists cleanly across page reloads (`localStorage`).
  - Verified reopening from BOTH `MobileMoreSheet` (`390×844`) and `Sidebar` (`1440×900`) opens non-blocking review mode (`closedby="any"`, `×` visible, `我已阅读并知晓` immediately enabled, `Esc` closes cleanly).
- **v2.3 Curriculum Filters & Advanced Panel**:
  - `培养方案内` & `方案外` quick chips strictly partition catalog (`17 + 6,100 = 6,117` offered rows) and wrap cleanly on desktop with zero clipping while remaining horizontally snap-scrollable on mobile.
  - `AdvancedFilterPanel` verified: 3-state `培养方案 (全部 / 是 · 方案内 / 否 · 方案外)` segmented control present, redundant `培养方案学期` removed, `学分范围` dual slider renders on a single line at `1440×900`.
- **v2.3 262 `学科开放选修课` & 261 Dual-Affiliation Display**:
  - Verified `2026-2027学年第二学期` `学科开放选修课` returns **37** offerings (`35` direct incl. `1004000093 E3. Strategic Management` + `2` dual-affiliated) in both mobile cards and desktop table.
  - Verified `1004004283 财务报表分析` shows mixed `专业方向选修课` & `学科开放选修课` offerings cleanly.
  - Verified `1004004022 财经法规与商业伦理` displays `专业方向选修课` + `方案: 学科开放选修课` badge across Desktop Table (`毕业板块` `144 px`, `学分` `64 px`, untruncated), Mobile Cards, and Course Detail `OfferingCard`.
- **PWA, Routing & Runtime Health**:
  - Service Worker `/sw.js` reached `activated` state with v2.3 caches (`shike-web-v2.3.0-shell`, `shike-web-v2.3.0-assets`, `shike-web-v2.3.0-catalog-default`, `shike-web-v2.3.0-meta`).
  - **0** uncaught JS exceptions, **0** console errors, **0** HTTP `>= 400` responses, **0** horizontal overflow across every tested mobile and desktop viewport state.
  - Prior full v2.2 E2E flows (Bottom Tab Bar, Timetable Day/Week toggle, PNG Preview & ICS modals, Cart drawer, snapshot import/export, real `.xlsx` lazy upload, `#hash` reload, `Ctrl+K` Command Palette) also verified green.

### Verified v2.3 Screenshots (Stored in Verifier Artifact Directory)

- `v23_mobile_notice_gate_light.png` — Mobile `390×844` Light 10-second mandatory disclaimer gate
- `v23_mobile_262_open_light.png` — Mobile `390×844` Light `262` `学科开放选修课` (`E3. Strategic Management`)
- `v23_mobile_dual_dark.png` — Mobile `390×844` Dark dual-affiliation cards (`方案: 学科开放选修课`)
- `v23_desktop_dual_table_light.png` — Desktop `1440×900` Light v2.3 wrapped chips, 3-state filter panel & dual-affiliation table
- `v23_desktop_262_open_dark.png` — Desktop `1440×900` Dark `262` `学科开放选修课` table (`v2.3`)
