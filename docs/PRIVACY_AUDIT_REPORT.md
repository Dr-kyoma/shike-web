# 拾课Web Zero-Privacy Forensic Audit Report

- **Verdict**: **PASS**
- **Audited At (UTC)**: `2026-12-24T10:04:53Z`
- **Target Workspace**: `拾课Web`
- **Include `dist/`**: `True` (scanned: `True`)
- **Files Scanned (text + binary)**: `180` (`11947.51 KB`)
- **Skipped `*.png` Icons**: `6`
- **Privacy Findings**: `0`

## Rules Enforced

| Check | Scope | Status |
| --- | --- | --- |
| Forbidden directories (`uploads`, `backups`, `output`, `.work`, `.pytest_cache`) | Full tree | PASS |
| Forbidden DB & Excel artifacts (`*.db`, `*.sqlite*`, `*.xls`, `*.xlsx`) | Full tree | PASS |
| Author real name & local username tokens (UTF-8 / UTF-16LE / CI) | All scanned files (email allowlist in `notice.json` only) | PASS |
| Local user directory paths (Windows user profile prefixes) | All scanned files | PASS |
| Personal spreadsheet filenames (completed/curriculum/graduation) | All scanned files | PASS |
| Public catalog schema & zero personal tables invariant | `public-catalog.json` | PASS |

## Public Catalog Checks

| File | Valid JSON | Courses | Offerings | Terms |
| --- | --- | ---: | ---: | ---: |
| `dist/data/public-catalog.json` | `True` | `1805` | `6563` | `3` |
| `public/data/public-catalog.json` | `True` | `1805` | `6563` | `3` |

## Findings

0 privacy leaks, 0 forbidden files, 0 schema violations detected.
