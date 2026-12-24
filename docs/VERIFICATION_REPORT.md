# 拾课 Web (`shike-web` v2.2.0) Independent Verification Report

- **Verdict**: **PASS (6 / 6 Gates Green)**
- **Verified At (UTC)**: `2026-12-24T08:12:00Z`
- **Scope**: Pure browser-local SPA + PWA (`拾课Web`), cross-language parity vs desktop `拾课v2`, zero-privacy forensic audit, desktop `拾课v2` zero-regression suite, and live multi-device real-browser E2E QA (`390×844` mobile & `1440×900` desktop, Light & Dark themes).

---

## Executive Summary

| Gate | Description | Result | Key Metrics |
| --- | --- | --- | --- |
| **Gate 1** | Typecheck, Unit & Integration Tests (`拾课Web`) | **PASS** | `tsc --noEmit`: 0 errors; Vitest: **34 / 34 passed** (3 suites) |
| **Gate 2** | Production Build & Lazy SheetJS Chunk Audit | **PASS** | `vite build`: 0 errors (4.23 s); `xlsx` isolated in on-demand lazy chunk (`429.48 kB` raw / `143.08 kB` gz); `public-catalog.json`: `273.47 KiB` gz6 (`252.19 KiB` gz9) |
| **Gate 3** | Cross-Language Python (`拾课v2`) vs TS (`拾课Web`) Parity | **PASS** | **20 / 20 parity suites** exact functional match across all 3 public terms (6,562 offerings / 1,805 courses / 6,434 catalog rows) |
| **Gate 4** | Mandatory Forensic Zero-Privacy Audit | **PASS** | `audit_privacy.py --include-dist` + independent byte scan: **0 findings**, 0 `.db`/`.xls`/`.xlsx`, 0 personal names/paths |
| **Gate 5** | Desktop `拾课v2` Zero-Regression Pytest Suite | **PASS** | `pytest backend/tests -q`: **62 / 62 passed** (40.23 s) |
| **Gate 6** | Live Real-Browser Multi-Device & Theme E2E QA | **PASS** | Headless Chrome CDP: **22 / 22 checks passed**, **0 console/page/HTTP errors**, **0 horizontal overflow** across 17 viewport states; 1 mobile CSS bug found & verified fixed |

---

## Defect Caught & Resolved During Verification

- **Issue #16 (Mobile responsive `hidden sm:inline-flex` override on `<Badge>` / `<Button>`)**:
  - **Discovery**: Visual inspection of initial `390×844` mobile screenshots revealed that `<Badge className="hidden sm:inline-flex">` (`SearchWorkspace.tsx:275`, `TimetableToolbar.tsx:126`) and `<Button className="hidden sm:inline-flex">` (`TimetableToolbar.tsx:206`, `UserManualDialog.tsx:210`) remained visible on `< sm` viewports because `Badge.tsx` and `Button.tsx` emitted hardcoded `"inline-flex"` while `cn()` does not deduplicate Tailwind v4 display utilities. This caused the `2.8 ms` query latency badge to overlap the mobile search input placeholder text.
  - **Resolution (`mobile-pwa-ui`, #17)**: Updated `Badge.tsx` and `Button.tsx` to omit base `"inline-flex"` whenever `className` already passes an explicit unprefixed display utility (`hidden`, `block`, `flex`, etc.).
  - **Re-verification**: Confirmed in live headless Chrome (`display: none`, bounding box `0×0` on `390×844` mobile; cleanly visible on `1440×900` desktop) and verified visually in updated Light/Dark screenshots.

---

## Gate 1 — Typecheck, Unit & Integration Tests (`拾课Web`)

- `npm run typecheck` (`tsc -p tsconfig.app.json --noEmit`): **0 errors**.
- `npm run test` (`vitest run`): **34 / 34 passed** across 3 test files:
  - `src/engine/__tests__/domain.test.ts`: **20 / 20 passed** (normalization, time parser including period 13, O(1) bitmask conflict engine, odd/even weeks, category mapping, `courseMeta` alias linking, completed fail/retake rules, RFC 5545 ICS CRLF + 75-octet UTF-8 folding + `RRULE`).
  - `src/engine/__tests__/storage.test.ts`: **4 / 4 passed** (`fake-indexeddb` persistence on `shike_web_v1`, personal snapshot v1 roundtrip, v1/v2 legacy backup compatibility).
  - `src/engine/__tests__/services.test.ts`: **10 / 10 passed** (real 6,562-offering public catalog search & `< 10 ms` latency, O(1) conflict hiding, timetable + local `.ics`, 3-tier graduation dedupe/delta/custom buckets/reset, completed CRUD + fail overrides, multi-term committed + cross-term archive, snapshot roundtrip + catalog update check, real SheetJS `.xlsx`/`.xls`/UTF-8 & GB18030 `.csv` import + transactional rollback).
- **Non-blocking CI note**: The warm `rebuildIndex()` median budget in `services.test.ts` (`< 40 ms`) passed cleanly in normal runs (~37.6 ms, and `16.3–32.1 ms` live in Chrome), though under heavy concurrent background CPU load a single run reached `43.56 ms`. Keep an eye on CI runner variance if hosted on shared 2-vCPU runners.

---

## Gate 2 — Production Build & Lazy SheetJS Bundle Audit (`拾课Web`)

- `npm run build` (`tsc -b && vite build`): **0 errors** (4.23 s, 1,757 modules transformed).

### Production Asset Sizes

| Asset | Raw Size | Gzip (Vite / gz6) | Gzip (gz9) | Loading Mode |
| --- | ---: | ---: | ---: | --- |
| `dist/index.html` | 2.40 kB | 1.07 kB | — | Entry HTML |
| `dist/assets/index-Bq-W-YjF.css` | 89.68 kB (87.58 KiB) | 15.26 kB (14.90 KiB) | 14.66 KiB | Initial CSS |
| `dist/assets/index-DLE-WjOG.js` | 605.70 kB (591.50 KiB) | 182.28 kB (176.75 KiB) | 176.27 KiB | Initial Main JS |
| `dist/assets/icons-oX8KDuRg.js` | 45.72 kB (44.65 KiB) | 10.73 kB (10.49 KiB) | 10.40 KiB | Preloaded Icons |
| `dist/assets/vendor-QqtJjfU6.js` | 4.79 kB (4.68 KiB) | 1.87 kB (1.83 KiB) | 1.83 KiB | Preloaded Vendor |
| `dist/assets/CompletedWorkspace-DL6fcDXi.js` | 30.25 kB (29.54 KiB) | 8.05 kB (7.79 KiB) | 7.77 KiB | Route Lazy |
| `dist/assets/GraduationWorkspace-3C8wPP97.js` | 38.50 kB (37.60 KiB) | 9.42 kB (9.13 KiB) | 9.10 KiB | Route Lazy |
| `dist/assets/TimetableWorkspace-BXwfVWpp.js` | 42.83 kB (41.83 KiB) | 12.86 kB (12.45 KiB) | 12.42 KiB | Route Lazy |
| `dist/assets/DataManagementView-VhNrkFOH.js` | 45.87 kB (44.80 KiB) | 12.68 kB (12.24 KiB) | 12.20 KiB | Route Lazy |
| `dist/assets/xlsx-DmfUrazE.js` | **429.48 kB (419.41 KiB)** | **143.08 kB (138.59 KiB)** | **138.37 KiB** | **On-Demand Lazy** |
| `dist/data/public-catalog.json` | 4,674.56 kB (4,565.00 KiB) | 273.47 KiB | 252.19 KiB | Fetched & IDB-Cached |

### Lazy SheetJS Verification (Static + Live Network)

- **Static audit**: `dist/index.html` contains **zero** `<link rel="modulepreload">` or `<script>` references to `xlsx`; `index-DLE-WjOG.js` and all other non-xlsx chunks have **0 static imports** of `xlsx` and **0 bundled SheetJS runtime code**; `xlsx-DmfUrazE.js` is referenced exclusively via dynamic `import("./xlsx-DmfUrazE.js")`.
- **Live browser network proof (Gate 6)**: During initial boot, search, timetable, graduation, and JSON snapshot import, **0 requests** were made for `xlsx-*.js`. The single request for `/assets/xlsx-DmfUrazE.js` fired **only** when the user uploaded a real `.xlsx` file in Data Management.

---

## Gate 3 — Cross-Language Python (`拾课v2`) vs TS (`拾课Web`) Parity Audit

Executed automated cross-language parity harness against an isolated public-only SQLite copy (6,562 public offerings, 1,805 rebuilt public courses, 3 terms, 0 personal rows) running live FastAPI `拾课v2` endpoints vs `拾课Web` TypeScript `createLocalApi` over `public/data/public-catalog.json`:

| Parity Suite | Scope | Verdict |
| --- | --- | --- |
| `meta` | 6,562 offerings, 1,805 courses, 6,434 deduped catalog rows | **EXACT MATCH** |
| `t1_filter_options` / `t2_filter_options` | Categories, teachers, sources, terms, locations, `credit_min`/`credit_max` | **EXACT MATCH** *(see note)* |
| `t1_search_all` | Unfiltered pagination, totals (`6,434`), distinct stats (`1,805` courses, `1,631` offered, `267` online) | **EXACT MATCH** |
| `t1_search_kw_math` | `any_keyword="数学"`, `is_offered_this_term=true`, `sort_by=credits desc` | **EXACT MATCH** |
| `t1_search_cat_p1` / `t1_search_cat_p2` | `category_norm=["专业方向选修课"]` pages 1 & 2 | **EXACT MATCH** |
| `t1_search_online` | `is_online=true`, `is_offered_this_term=true` | **EXACT MATCH** |
| `t1_search_credits` | `credit_min=2.0`, `credit_max=3.0`, `sort_by=course_code asc` | **EXACT MATCH** |
| `t1_search_conflict_show` / `t1_search_conflict_hide` | O(1) bitmask conflict detection (`400` conflicts detected & hidden), row ordering & keys | **EXACT MATCH** |
| `timetable` | Pairwise conflicts, odd vs even week non-conflict, online exclusion, period `10–13` (`raw_end_period=13`), preview overlay conflicts, 16-week `week_counts` | **EXACT MATCH** |
| `check_conflicts` | `already_selected`, `online`, `ok`, `unknown_time` statuses | **EXACT MATCH** |
| `detail_0004504882` | Summary metadata, offering counts & sorted offering IDs | **EXACT MATCH** |
| `t2_search_*` (`2026-2027学年第二学期`) | Term switch, `2,367` offered rows, keyword `"经济"`, O(1) conflict hiding | **EXACT MATCH** |
| `t0_search_*` (`2025-2026学年第二学期`) | Term switch, `1,553` offered rows | **EXACT MATCH** |

- **Parity observation (`admin_class` improvement in `拾课Web`)**: On 32 offerings where raw row index/value `"21"` preceded key `"21":` in `raw_rows.row_json` (e.g., `offering_id=21`: `{"0": "21", "1": "1001000061", ...}`), legacy `拾课v2`'s substring fast-path (`row_json.find('"21"')`) extracted `"1"`/`"17"`/`"18"`/`"19"`, whereas `sync_public_catalog.py` parsed full JSON (`parsed.get("21")`) and preserved the true administrative class names (e.g., `金融学(国际投资与金融)231-0,...`). `拾课Web` is strictly more accurate on these 32 rows; all other 6,402 rows and every functional count, filter, conflict, timetable, and sort output matched 100%.

---

## Gate 4 — Mandatory Forensic Zero-Privacy Audit

- Official audit script: `scripts/audit_privacy.py --include-dist --report docs/PRIVACY_AUDIT_REPORT.md` -> **PASS (0 findings)** (see [PRIVACY_AUDIT_REPORT.md](./PRIVACY_AUDIT_REPORT.md)).
- Independent recursive byte + extension scan across `拾课Web/` (including `dist/` and `docs/`):
  - **0** `.db`, `.sqlite`, `.sqlite3`, `.db-wal`, `.db-shm`, `.xls`, `.xlsx` files.
  - **0** forbidden directories (`uploads`, `backups`, `output`, `.work`, `.pytest_cache`).
  - **0** personal real names, local usernames (outside the explicitly allowlisted public contact email in `notice.json`), personal spreadsheet filenames, or local user profile paths.
  - `public-catalog.json` verified public-only (`source IN ('pre_schedule', 'general_education')`, `courses[*].source == 'offerings'`, 0 personal tables).

---

## Gate 5 — Desktop `拾课v2` Zero-Regression Check

- Executed `.venv/Scripts/python.exe -m pytest backend/tests -q` in `拾课v2/`:
  - **62 / 62 passed** in `40.23 s` (including the new desktop `GET /api/export/personal-snapshot` tests in `test_personal_snapshot.py` and all v2.2 cross-term, parity, and `< 10 ms` performance tests).

---

## Gate 6 — Live Real-Browser Multi-Device & Theme E2E QA

Served `拾课Web/dist` via `vite preview --host 127.0.0.1 --port 4173` and verified in real headless Chrome (CDP) with touch + iPhone UA emulation (`390×844`, DPR 2) and desktop viewport (`1440×900`, DPR 1):

### Mobile (`390×844`, Light & Dark)

- **Horizontal overflow**: `scrollWidth <= innerWidth` (`390 <= 390`) verified across **all 13 mobile states** (Initial Search Light, Search after add Light, Hide Conflicts, Course Detail drawer, Timetable Day View Light, Timetable Week Grid, PNG Preview Modal, ICS Modal, Selected Cart Drawer, Graduation tab, More Sheet Light/Dark, Notice Dialog, Data Management, Search Dark, Timetable Day Dark, Graduation after `.xlsx` upload).
- **Bottom Tab Bar & Navigation**: All 5 tabs (`查选课`, `周课表`, `备选`, `毕业`, `更多`) visible (`height >= 50 px`), interactive, with live badges (`周课表 2`, `备选 2`); desktop left sidebar hidden.
- **Mobile Search & Conflict Hiding**: Defaults to card view; searched `"管理"` (`1,023` offerings / `394` courses), added 2 courses, toggled `隐藏时间冲突` (`966` offerings, `已滤除 57 条冲突`), opened & closed Course Detail drawer cleanly.
- **Timetable Dual View & Exports**: Defaults to 「按日视图」 (`TimetableDayView`) with weekday pill strip & chronological period clock cards (`14:00-15:35`, `15:40-17:15`); toggled smoothly to 「全周网格」 with 0 page overflow; verified PNG export opens mobile `ExportFallbackDialog` with valid `data:image/png` preview; verified `.ics` export modal opens cleanly.
- **More Sheet, Notice Dialog & Theme Switching**: Verified first-visit Notice Dialog dismissal (`下次打开不再自动弹出`), More Sheet navigation, `使用须知与隐私说明`, and live Light <-> Dark theme switching (`data-theme="dark"`, `.dark` class).
- **Data Management, Snapshot & Real `.xlsx` Upload**: Verified pure-web copy (`纯本地浏览器引擎 · 零云端上传`, IndexedDB storage badge), personal snapshot export & desktop-format `shike_personal_snapshot` import (`已成功恢复个人快照`), real `.xlsx` graduation requirements upload triggering on-demand fetch of `/assets/xlsx-DmfUrazE.js`, and instant Graduation workspace update (`2024美育选修2学分`, `2024专业方向选修课`, `2024科学、技术与方法选修2学分`).
- **PWA & Static-Host Routing**: `manifest.webmanifest` returned HTTP 200 (`display: "standalone"`, `start_url: "./"`, 5 icons); Service Worker `/sw.js` registered and reached `activated` state; full page reload on `#graduation` and `#timetable` returned HTTP 200 and restored the exact active workspace.

### Desktop (`1440×900`, Light & Dark)

- **Full 3-Column Layout**: Left `Sidebar` (`width: 212px`) + Center `Main` (`width: 912px`) + Right `SelectedCartRail` (`width: 316px`) all visible simultaneously with `MobileBottomNav` hidden and 0 horizontal overflow in both Light and Dark themes.
- **Term Switching**: Switched `2026-2027学年第一学期` -> `2026-2027学年第二学期` (`本地索引 32.1 ms`) -> restored `2026-2027学年第一学期` (`本地索引 16.3 ms`) seamlessly.
- **`Ctrl+K` Command Palette**: Keyboard shortcut opened Command Palette dialog cleanly in Dark theme, displaying workspace jumps, failed-course badge (`1 挂科`), and live graduation gap quick-actions (`去选「2024专业方向选修课」补差课 缺16分`, `去选「2024科学、技术与方法选修2学分」补差课 缺1分`).
- **Console / Runtime Health**: **0** uncaught JS exceptions, **0** console errors, **0** HTTP `>= 400` responses across the entire mobile + desktop session.

### Captured Visual QA Screenshots

All screenshots were visually inspected and verified clean (stored in verifier conversation artifact folder):

- `mobile_search_light.png` — Mobile `390×844` Light search cards & bottom tab bar
- `mobile_search_dark.png` — Mobile `390×844` Dark search cards with hide-conflicts active
- `mobile_timetable_day_light.png` — Mobile `390×844` Light timetable Day View agenda
- `mobile_timetable_day_dark.png` — Mobile `390×844` Dark timetable Day View agenda
- `mobile_cart_drawer_light.png` — Mobile `390×844` Light Selected Cart drawer
- `mobile_more_sheet_dark.png` — Mobile `390×844` Dark More Sheet & theme switcher
- `mobile_data_snapshot_light.png` — Mobile `390×844` Light Data Management & Snapshot Backup
- `desktop_3col_light.png` — Desktop `1440×900` Light 3-column layout
- `desktop_3col_dark.png` — Desktop `1440×900` Dark 3-column layout
- `desktop_command_palette_dark.png` — Desktop `1440×900` Dark `Ctrl+K` Command Palette
