# 拾课 Web (`shike-web` v2.3.1) Independent Verification Report

- **Verdict**: **PASS (All v2.2 / v2.3 / v2.3.1 Verification Gates Green)**
- **Verified At (UTC)**: `2026-12-24T11:41:00Z`
- **Scope**: Full-school `2026-2027学年第二学期` public catalog (`11,887` offerings across 3 terms), multi-segment `上课时间地点` parsing, local-only data storage transparency notices & GitHub verifiability links (`https://github.com/Dr-kyoma/shike-web`), zero-privacy forensic audit, lazy SheetJS bundle audit, Service Worker `shike-web-v2.3.1`, and live headless Chrome multi-device E2E QA (`390×844` mobile & `1440×900` desktop).

---

## Executive Summary

| Gate | Description | Result | Key Metrics |
| --- | --- | --- | --- |
| **Gate 1** | Typecheck, Unit & Integration Tests (`拾课Web`) | **PASS** | `tsc --noEmit`: 0 errors; Vitest: **42 / 42 passed** (`domain`: 23, `storage`: 4, `services`: 15) |
| **Gate 2** | Production Build & Lazy SheetJS Chunk Audit | **PASS** | `vite build`: 0 errors (4.18 s); `xlsx-DmfUrazE.js` strictly lazy (`429.48 kB` raw / `143.08 kB` gz, NOT in `dist/index.html`); `public-catalog.json`: **11,887** offerings / **2,718** courses / `default_term="2026-2027学年第二学期"` / `494.94 KiB` gz6 (`457.18 KiB` gz9) |
| **Gate 3** | Mandatory Forensic Zero-Privacy Audit | **PASS** | `audit_privacy.py --include-dist` + independent byte scan: **180 files / 0 findings** (only exact allowlisted `github.com/dr-kyoma/shike-web`, `dr-kyoma.github.io/shike-web`, and notice feedback email pass; 0 `.db`/`.xls`/`.xlsx`/real names/local paths) |
| **Gate 4** | Live Real-Browser Multi-Device E2E QA (`v2.3.1`) | **PASS** | Headless Chrome CDP (`390×844` & `1440×900`): **100% checks passed**, **0 console/page/HTTP errors**, **0 horizontal overflow**, SW `shike-web-v2.3.1` active; caught & verified fix for first-visit SW `controllerchange` mid-notice reload bug (#48/#49) |

---

## Production Bugs Caught & Resolved Across Verification Waves

1. **Issue #16 / #17 (`<Badge>` / `<Button>` responsive `hidden sm:inline-flex` override on mobile)**:
   - Hardcoded `"inline-flex"` overrode `hidden` on `< sm` mobile; fixed by omitting base display class when an explicit display utility is provided.
2. **Issue #33 / #34 (Tailwind v4 unlayered `.chip-scroller` blocking desktop chip wrapping)**:
   - Unlayered `.chip-scroller` outranked `@layer utilities` (`sm:flex-wrap sm:overflow-visible`); fixed by wrapping `.chip-scroller` inside `@layer components`.
3. **Issue #48 / #49 (First-visit Service Worker `clients.claim()` triggering surprise mid-notice reload)**:
   - On a brand-new user's first visit (`navigator.serviceWorker.controller === null`), `sw.js` `self.clients.claim()` fired `controllerchange`, and `src/utils/pwa.ts` unconditionally executed `window.location.reload()`, interrupting the 10-second Notice Dialog countdown.
   - Fixed in `src/utils/pwa.ts` by tracking `let hadController = Boolean(navigator.serviceWorker.controller);` so initial claim sets `hadController = true` without reloading, while subsequent SW upgrades still reload cleanly. Verified in fresh-profile Chrome E2E.

---

## Gate 1 — Typecheck, Unit & Integration Tests (`拾课Web`)

- `npm run typecheck` (`tsc -p tsconfig.app.json --noEmit`): **0 errors**.
- `npm run test` (`vitest run`): **42 / 42 passed** across 3 suites:
  - `src/engine/__tests__/domain.test.ts`: **23 / 23 passed** (including multi-segment `上课时间地点` independent per-segment `(单)`/`(双)` week parsing, `extractLocationsFromTimeLocation`, `extractTimeOnlyFromTimeLocation`, `2-9周 []`, v2.3 category column combining & graduation resolution, O(1) bitmask engine, period 13, RFC 5545 ICS folding/RRULE).
  - `src/engine/__tests__/storage.test.ts`: **4 / 4 passed** (`fake-indexeddb` `shike_web_v1`, personal snapshot roundtrip, legacy v1/v2 backup compat).
  - `src/engine/__tests__/services.test.ts`: **15 / 15 passed** (full-school `11,887`-offering catalog boot & search, `default_term="2026-2027学年第二学期"`, `262` `学科开放选修课` = `327` classes incl. `E3. Strategic Management`, `261` `1004004283` mixed offerings, `1004004022`/`1004004082` dual-affiliation & graduation allocation, `附件4`-style multi-sheet `.xlsx` import with mixed `(单)`/`(双)` weeks & scratch-sheet skipping, O(1) conflict hiding, timetable + `.ics`, snapshot roundtrip, transactional rollback).

---

## Gate 2 — Production Build & Lazy SheetJS Chunk Audit (`v2.3.1`)

- `npm run build` (`tsc -b && vite build`): **0 errors** (4.18 s, 1,758 modules transformed).

| Asset | Raw Size | Gzip (Vite / gz6) | Gzip (gz9) | Loading Mode |
| --- | ---: | ---: | ---: | --- |
| `dist/index.html` | 2.40 kB | 1.07 kB | — | Entry HTML |
| `dist/assets/index-DaPm_Rq8.css` | 90.62 kB (88.50 KiB) | 15.43 kB (15.06 KiB) | 14.82 KiB | Initial CSS |
| `dist/assets/index-BLEw-Iv6.js` | 623.55 kB (608.94 KiB) | 187.68 kB (182.04 KiB) | 181.55 KiB | Initial Main JS |
| `dist/assets/icons-BXR7Q5jF.js` | 45.72 kB (44.65 KiB) | 10.73 kB (10.49 KiB) | 10.40 KiB | Preloaded Icons |
| `dist/assets/vendor-CrGZ2OBr.js` | 4.79 kB (4.68 KiB) | 1.87 kB (1.83 KiB) | 1.83 KiB | Preloaded Vendor |
| `dist/assets/CompletedWorkspace-CA0uZjS7.js` | 30.25 kB (29.54 KiB) | 8.05 kB (7.79 KiB) | 7.78 KiB | Route Lazy |
| `dist/assets/GraduationWorkspace-C_Jmo9T6.js` | 38.50 kB (37.60 KiB) | 9.42 kB (9.13 KiB) | 9.10 KiB | Route Lazy |
| `dist/assets/TimetableWorkspace-99QnH6xx.js` | 42.83 kB (41.83 KiB) | 12.86 kB (12.45 KiB) | 12.43 KiB | Route Lazy |
| `dist/assets/DataManagementView-B1MmKAaa.js` | 47.40 kB (46.29 KiB) | 12.92 kB (12.48 KiB) | 12.42 KiB | Route Lazy |
| `dist/assets/xlsx-DmfUrazE.js` | **429.48 kB (419.41 KiB)** | **143.08 kB (138.59 KiB)** | **138.37 KiB** | **On-Demand Lazy** |
| `dist/data/public-catalog.json` | 8,904.88 kB (8,696.17 KiB) | 494.94 KiB | 457.18 KiB | Fetched & IDB-Cached |

- **Lazy SheetJS proof**: `dist/index.html` contains **0** `xlsx` references; `index-BLEw-Iv6.js` contains **0** static `xlsx` imports and **0** bundled SheetJS runtime code (exclusively dynamic `import("./xlsx-DmfUrazE.js")`). Live browser network inspection confirmed **0** `xlsx` requests during boot, notice, data view, search, and timetable navigation.
- **Full-school catalog stats (`content_hash="972fc2fb35968316"`)**: **11,887** public offerings, **2,718** public courses across 3 terms (`2025-2026学年第二学期`: 471, `2026-2027学年第一学期`: 5,202, `2026-2027学年第二学期`: 5,728 `pre_schedule` + 486 `general_education`), `default_term="2026-2027学年第二学期"`.

---

## Gate 3 — Mandatory Forensic Zero-Privacy Audit

- Official audit script: `scripts/audit_privacy.py --include-dist --report docs/PRIVACY_AUDIT_REPORT.md` -> **PASS (0 findings)** (see [PRIVACY_AUDIT_REPORT.md](./PRIVACY_AUDIT_REPORT.md)).
- Independent recursive byte + extension scan across `拾课Web/` (including `dist/` and `docs/`):
  - **0** `.db`, `.sqlite*`, `.xls`, `.xlsx` artifacts; **0** forbidden directories.
  - **0** personal real names, local user paths, personal spreadsheet filenames, or non-allowlisted username occurrences (only exact allowlisted public URLs `github.com/dr-kyoma/shike-web`, `dr-kyoma.github.io/shike-web`, and the public notice feedback email exist).

---

## Gate 4 — Live Real-Browser Multi-Device E2E QA (`v2.3.1`)

Executed in fresh-profile headless Chrome (CDP) against `vite preview --host 127.0.0.1 --port 4173` on mobile (`390×844`, DPR 2, iPhone UA) and desktop (`1440×900`, DPR 1):

- **Fresh-Visit Notice Dialog & 10-Second Mandatory Gate**:
  - Highlighted emerald section `二、数据本地存储与公开透明说明` renders immediately on first visit with clickable `<a href="https://github.com/Dr-kyoma/shike-web" target="_blank" rel="noopener noreferrer">`.
  - Mandatory gate (`closedby="none"`, no `×` button) counts down smoothly for 10 seconds with ZERO Service Worker reload interruption (#48/#49 verified fixed) and unlocks cleanly to `我已阅读并同意，进入使用`.
- **Full-School `262` Default Term & Multi-Segment Timetable**:
  - Default active term on fresh visit is `2026-2027学年第二学期`.
  - Filtering `262` `学科开放选修课` returns **327** classes (`148` distinct courses, `1.8 ms` query time) including `1004000093 E3. Strategic Management`, with live O(1) conflict badges updating against selected courses.
  - Multi-segment course `1004000774 财务管理` (`1-16周 二[1-2], 1-16周 四[3-4] · 蛟一教1304`) renders **2 distinct weekly slots** (Tuesday periods 1–2 and Thursday periods 3–4) cleanly on the timetable grid.
- **Transparency Notices & GitHub Links Across All Entry Points**:
  - Verified clickable `https://github.com/Dr-kyoma/shike-web` (`target="_blank"`) + local-only notices render cleanly with **0 horizontal overflow** in:
    - `NoticeDialog` (mobile & desktop)
    - `DataManagementView` (`个人成绩单、培养方案与选课方案 100% 留存当前设备浏览器本地，零云端上传；全部源码与预置公共课表公开可查` + `核查公开源码仓库 (GitHub)`, showing `11,887 条` preloaded public offerings)
    - `MobileMoreSheet` (`开源可查 · GitHub`)
    - Desktop `Sidebar` (`开源可查 · GitHub`)
- **Service Worker & Runtime Health**:
  - Service Worker `/sw.js` reached `activated` state with `shike-web-v2.3.1-*` caches (`shike-web-v2.3.1-shell`, `shike-web-v2.3.1-catalog-default`, `shike-web-v2.3.1-meta`).
  - **0** uncaught JS exceptions, **0** console errors, **0** HTTP `>= 400` errors, **0** horizontal overflow across every tested mobile and desktop state.

### Verified v2.3.1 Screenshots (Stored in Verifier Artifact Directory)

- `v231_mobile_notice_transparency.png` — Mobile `390×844` NoticeDialog highlighted local-storage transparency & 10s gate
- `v231_mobile_data_transparency.png` — Mobile `390×844` Data Management local-only guarantee, GitHub link & `11,887` public offerings
- `v231_desktop_multisegment_timetable.png` — Desktop `1440×900` multi-segment `1004000774` weekly slots & Sidebar GitHub link
- `v231_desktop_262_full_catalog.png` — Desktop `1440×900` full-school `262` catalog (`327` `学科开放选修课` incl. `E3. Strategic Management` & live conflict badges)
