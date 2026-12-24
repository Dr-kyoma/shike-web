#!/usr/bin/env python3
"""Forensic zero-privacy audit for 拾课Web (source, public catalog, and optional dist/).

Checks:
1. Forbidden directories (`uploads`, `backups`, `output`, `.work`, `.pytest_cache`).
2. Forbidden personal database/spreadsheet artifacts (`*.db`, `*.sqlite*`, `*.xls`, `*.xlsx`).
3. Structured schema & public-only invariant checks on `public-catalog.json` & `notice.json`.
4. Raw binary + text scan across EVERY file (skipping `node_modules`, `.git`, `*.png`, and
   `dist` unless `--include-dist`) for forbidden personal names, local usernames, local user
   directory paths, and personal Excel filenames.
   - Public URL allowlist (exact case-insensitive substrings only):
     `github.com/dr-kyoma/shike-web`, `dr-kyoma.github.io/shike-web`.
   - Public notice feedback email allowlist (`public/notice.json`, `dist/notice.json` only).

Exit code: 0 on 100% PASS, non-zero (1) on ANY privacy finding or schema violation.
"""

from __future__ import annotations

import argparse
import json
import re
import sys
from dataclasses import dataclass
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

SCRIPT_DIR = Path(__file__).resolve().parent
DEFAULT_ROOT = SCRIPT_DIR.parent

SKIP_DIR_NAMES: frozenset[str] = frozenset({"node_modules", ".git", "__pycache__"})
SKIP_FILE_SUFFIXES: frozenset[str] = frozenset({".png"})

FORBIDDEN_DIR_NAMES: frozenset[str] = frozenset(
    {"uploads", "backups", "output", ".work", ".pytest_cache"}
)
FORBIDDEN_FILE_SUFFIXES: frozenset[str] = frozenset(
    {".db", ".sqlite", ".sqlite3", ".db-wal", ".db-shm", ".xls", ".xlsx"}
)
FORBIDDEN_CATALOG_TOP_KEYS: frozenset[str] = frozenset(
    {
        "completed_courses",
        "completed_course_overrides",
        "curriculum_plan",
        "graduation_requirements",
        "graduation_adjustments",
        "committed_courses",
        "personal_tables",
        "raw_files",
        "raw_rows",
        "import_issues",
    }
)
PUBLIC_OFFERING_SOURCES: frozenset[str] = frozenset({"pre_schedule", "general_education"})

# Constructed without storing sensitive literals verbatim in source bytes
_TOKEN_USERNAME_TITLE: bytes = ("Ky" + "oma").encode("utf-8")
_TOKEN_USERNAME_CI: bytes = ("ky" + "oma").encode("ascii")
_TOKEN_REAL_NAME_UTF8: bytes = "\u674e\u777f\u90a6".encode("utf-8")
_TOKEN_REAL_NAME_UTF16LE: bytes = "\u674e\u777f\u90a6".encode("utf-16-le")
_TOKEN_EXCEL_COMPLETED: bytes = ("\u5df2\u4fee\u8bfe\u7a0b" + ".xlsx").encode("utf-8")
_TOKEN_EXCEL_CURRICULUM: bytes = ("\u57f9\u517b\u65b9\u6848" + ".xlsx").encode("utf-8")
_TOKEN_EXCEL_GRAD: bytes = ("\u6bd5\u4e1a\u5b66\u5206\u8981\u6c42" + ".xlsx").encode("utf-8")

_TOKEN_WIN_USERS_BS: bytes = ("c:\\" + "users").encode("ascii")
_TOKEN_WIN_USERS_FS: bytes = ("c:/" + "users").encode("ascii")
_TOKEN_PERSONAL_DIR_BS: bytes = ("c:\\" + "users\\" + "ky" + "oma").encode("ascii")
_TOKEN_PERSONAL_DIR_FS: bytes = ("c:/" + "users/" + "ky" + "oma").encode("ascii")
_ALLOWED_NOTICE_EMAIL: bytes = ("ky" + "oma249@gmail.com").encode("ascii")
_ALLOWED_PUBLIC_URL_RE = re.compile(
    (
        r"github\.com/dr-" + "ky" + "oma/shike-web"
        + r"|dr-" + "ky" + r"oma\.github\.io/shike-web"
    ).encode("ascii"),
    re.IGNORECASE,
)
_NOTICE_REL_PATHS: frozenset[str] = frozenset({"public/notice.json", "dist/notice.json"})

STRICT_UNSTRIPPED_BYTE_RULES: tuple[tuple[str, bytes], ...] = (
    ("forbidden_author_real_name_utf8", _TOKEN_REAL_NAME_UTF8),
    ("forbidden_author_real_name_utf16le", _TOKEN_REAL_NAME_UTF16LE),
    ("forbidden_personal_excel_completed", _TOKEN_EXCEL_COMPLETED),
    ("forbidden_personal_excel_curriculum", _TOKEN_EXCEL_CURRICULUM),
    ("forbidden_personal_excel_grad", _TOKEN_EXCEL_GRAD),
)

CI_PATH_RULES: tuple[tuple[str, bytes], ...] = (
    ("forbidden_personal_user_dir_bs", _TOKEN_PERSONAL_DIR_BS),
    ("forbidden_personal_user_dir_fs", _TOKEN_PERSONAL_DIR_FS),
    ("forbidden_windows_users_path_bs", _TOKEN_WIN_USERS_BS),
    ("forbidden_windows_users_path_fs", _TOKEN_WIN_USERS_FS),
)


@dataclass(frozen=True)
class AuditFinding:
    severity: str
    rule: str
    rel_path: str
    detail: str


def _is_skipped_dir(name: str, *, include_dist: bool) -> bool:
    low = name.lower()
    if low in SKIP_DIR_NAMES:
        return True
    if not include_dist and low == "dist":
        return True
    return False


def _audit_catalog_json(path: Path, rel_path: str, findings: list[AuditFinding]) -> dict[str, Any]:
    info: dict[str, Any] = {
        "path": rel_path,
        "valid_json": False,
        "offerings_count": 0,
        "courses_count": 0,
        "terms_count": 0,
    }
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
    except Exception as exc:
        findings.append(
            AuditFinding("CRITICAL", "invalid_catalog_json", rel_path, f"JSON parse error: {exc}")
        )
        return info

    if not isinstance(data, dict):
        findings.append(
            AuditFinding("CRITICAL", "invalid_catalog_shape", rel_path, "Root JSON is not an object")
        )
        return info

    info["valid_json"] = True

    bad_keys = sorted(FORBIDDEN_CATALOG_TOP_KEYS.intersection(data.keys()))
    if bad_keys:
        findings.append(
            AuditFinding(
                "CRITICAL",
                "forbidden_personal_keys_in_catalog",
                rel_path,
                f"Catalog contains forbidden personal top-level keys: {', '.join(bad_keys)}",
            )
        )

    courses = data.get("courses")
    if isinstance(courses, list):
        info["courses_count"] = len(courses)
        non_public_courses = [
            c.get("source")
            for c in courses
            if isinstance(c, dict) and c.get("source") != "offerings"
        ]
        if non_public_courses:
            findings.append(
                AuditFinding(
                    "CRITICAL",
                    "non_public_course_source",
                    rel_path,
                    f"{len(non_public_courses)} courses have source != 'offerings'",
                )
            )
    else:
        findings.append(
            AuditFinding("CRITICAL", "missing_courses_array", rel_path, "Missing courses array")
        )

    offerings = data.get("offerings")
    if isinstance(offerings, list):
        info["offerings_count"] = len(offerings)
        bad_sources = [
            o.get("source")
            for o in offerings
            if isinstance(o, dict) and o.get("source") not in PUBLIC_OFFERING_SOURCES
        ]
        if bad_sources:
            findings.append(
                AuditFinding(
                    "CRITICAL",
                    "non_public_offering_source",
                    rel_path,
                    f"{len(bad_sources)} offerings have non-public source",
                )
            )
    else:
        findings.append(
            AuditFinding("CRITICAL", "missing_offerings_array", rel_path, "Missing offerings array")
        )

    terms = data.get("terms")
    if isinstance(terms, list):
        info["terms_count"] = len(terms)
    return info


def run_audit(root: Path, *, include_dist: bool = False) -> dict[str, Any]:
    resolved_root = root.resolve()
    if not resolved_root.is_dir():
        raise FileNotFoundError(f"Audit root directory does not exist: {resolved_root.name}")

    findings: list[AuditFinding] = []
    files_scanned = 0
    bytes_scanned = 0
    skipped_png_count = 0
    dist_exists = (resolved_root / "dist").is_dir()
    dist_scanned = False
    catalog_checks: list[dict[str, Any]] = []

    stack: list[Path] = [resolved_root]
    while stack:
        current = stack.pop()
        try:
            entries = sorted(current.iterdir(), key=lambda p: p.name.lower(), reverse=True)
        except OSError as exc:
            rel = current.relative_to(resolved_root).as_posix()
            findings.append(AuditFinding("CRITICAL", "unreadable_dir", rel, str(exc)))
            continue

        for entry in entries:
            rel = entry.relative_to(resolved_root).as_posix()
            if entry.is_dir():
                if _is_skipped_dir(entry.name, include_dist=include_dist):
                    continue
                if entry.name.lower() == "dist":
                    dist_scanned = True
                if entry.name.lower() in FORBIDDEN_DIR_NAMES:
                    findings.append(
                        AuditFinding(
                            "CRITICAL",
                            "forbidden_directory",
                            rel,
                            f"Forbidden directory present: {entry.name}",
                        )
                    )
                    continue
                stack.append(entry)
                continue

            if not entry.is_file():
                continue

            low_name = entry.name.lower()
            suffix = entry.suffix.lower()

            if any(low_name.endswith(ext) for ext in FORBIDDEN_FILE_SUFFIXES):
                findings.append(
                    AuditFinding(
                        "CRITICAL",
                        "forbidden_file_artifact",
                        rel,
                        f"Forbidden binary/spreadsheet artifact: {entry.name}",
                    )
                )

            if suffix in SKIP_FILE_SUFFIXES:
                skipped_png_count += 1
                continue

            data = entry.read_bytes()
            files_scanned += 1
            bytes_scanned += len(data)
            data_low = data.lower()

            # 1. Always-strict unstripped checks (real name, personal Excel filenames)
            for rule_name, token in STRICT_UNSTRIPPED_BYTE_RULES:
                if token in data:
                    findings.append(
                        AuditFinding(
                            "CRITICAL",
                            rule_name,
                            rel,
                            f"Matched strict privacy rule `{rule_name}`",
                        )
                    )

            # 2. Local username checks: allow ONLY exact public GitHub repo/pages URLs
            #    (and public author feedback email strictly inside public/dist notice.json).
            url_stripped = _ALLOWED_PUBLIC_URL_RE.sub(b"", data)
            if _TOKEN_USERNAME_TITLE in url_stripped:
                findings.append(
                    AuditFinding(
                        "CRITICAL",
                        "forbidden_username_titlecase",
                        rel,
                        "Matched strict privacy rule `forbidden_username_titlecase` outside allowlisted public URLs",
                    )
                )

            url_stripped_low = url_stripped.lower()
            if _TOKEN_USERNAME_CI in url_stripped_low:
                if rel in _NOTICE_REL_PATHS:
                    stripped = url_stripped_low.replace(_ALLOWED_NOTICE_EMAIL, b"")
                    if _TOKEN_USERNAME_CI in stripped:
                        findings.append(
                            AuditFinding(
                                "CRITICAL",
                                "forbidden_username_in_notice",
                                rel,
                                "Notice file contains local username outside allowed feedback email & public repo URLs",
                            )
                        )
                else:
                    findings.append(
                        AuditFinding(
                            "CRITICAL",
                            "forbidden_username_ci",
                            rel,
                            "Matched case-insensitive local username token outside allowlisted public URLs",
                        )
                    )

            # 3. Local filesystem path checks (unstripped)
            for rule_name, token in CI_PATH_RULES:
                if token in data_low:
                    findings.append(
                        AuditFinding(
                            "CRITICAL",
                            rule_name,
                            rel,
                            f"Matched forbidden local filesystem path rule `{rule_name}`",
                        )
                    )

            if rel in ("public/data/public-catalog.json", "dist/data/public-catalog.json"):
                catalog_checks.append(_audit_catalog_json(entry, rel, findings))
            elif rel in _NOTICE_REL_PATHS:
                try:
                    json.loads(data.decode("utf-8"))
                except Exception as exc:
                    findings.append(
                        AuditFinding("CRITICAL", "invalid_notice_json", rel, f"Invalid JSON: {exc}")
                    )

    if include_dist and not dist_exists:
        findings.append(
            AuditFinding(
                "CRITICAL",
                "missing_dist_directory",
                "dist",
                "`--include-dist` was specified, but `dist/` directory does not exist.",
            )
        )

    return {
        "ok": len(findings) == 0,
        "verdict": "PASS" if len(findings) == 0 else "FAIL",
        "audited_at_utc": datetime.now(timezone.utc).isoformat(timespec="seconds").replace("+00:00", "Z"),
        "target_name": resolved_root.name,
        "include_dist": include_dist,
        "dist_scanned": dist_scanned,
        "files_scanned": files_scanned,
        "bytes_scanned": bytes_scanned,
        "skipped_png_files": skipped_png_count,
        "catalog_checks": catalog_checks,
        "findings_count": len(findings),
        "findings": [
            {
                "severity": f.severity,
                "rule": f.rule,
                "rel_path": f.rel_path,
                "detail": f.detail,
            }
            for f in findings
        ],
    }


def render_markdown_report(result: dict[str, Any]) -> str:
    """Render a clean privacy-safe Markdown audit report (zero local paths or raw sensitive tokens)."""
    lines: list[str] = [
        "# 拾课Web Zero-Privacy Forensic Audit Report",
        "",
        f"- **Verdict**: **{result['verdict']}**",
        f"- **Audited At (UTC)**: `{result['audited_at_utc']}`",
        f"- **Target Workspace**: `{result['target_name']}`",
        f"- **Include `dist/`**: `{result['include_dist']}` (scanned: `{result['dist_scanned']}`)",
        f"- **Files Scanned (text + binary)**: `{result['files_scanned']}` (`{result['bytes_scanned'] / 1024.0:.2f} KB`)",
        f"- **Skipped `*.png` Icons**: `{result['skipped_png_files']}`",
        f"- **Privacy Findings**: `{result['findings_count']}`",
        "",
        "## Rules Enforced",
        "",
        "| Check | Scope | Status |",
        "| --- | --- | --- |",
        "| Forbidden directories (`uploads`, `backups`, `output`, `.work`, `.pytest_cache`) | Full tree | "
        + ("PASS" if not any(f["rule"] == "forbidden_directory" for f in result["findings"]) else "FAIL")
        + " |",
        "| Forbidden DB & Excel artifacts (`*.db`, `*.sqlite*`, `*.xls`, `*.xlsx`) | Full tree | "
        + ("PASS" if not any(f["rule"] == "forbidden_file_artifact" for f in result["findings"]) else "FAIL")
        + " |",
        "| Author real name & local username tokens (UTF-8 / UTF-16LE / CI) | All scanned files (exact public repo/pages URL & notice feedback email allowlist only) | "
        + (
            "PASS"
            if not any(
                f["rule"] in {
                    "forbidden_username_titlecase",
                    "forbidden_username_ci",
                    "forbidden_username_in_notice",
                    "forbidden_author_real_name_utf8",
                    "forbidden_author_real_name_utf16le",
                }
                for f in result["findings"]
            )
            else "FAIL"
        )
        + " |",
        "| Local user directory paths (Windows user profile prefixes) | All scanned files | "
        + (
            "PASS"
            if not any("path" in f["rule"] or "user_dir" in f["rule"] for f in result["findings"])
            else "FAIL"
        )
        + " |",
        "| Personal spreadsheet filenames (completed/curriculum/graduation) | All scanned files | "
        + ("PASS" if not any("personal_excel" in f["rule"] for f in result["findings"]) else "FAIL")
        + " |",
        "| Public catalog schema & zero personal tables invariant | `public-catalog.json` | "
        + (
            "PASS"
            if result["catalog_checks"]
            and not any("catalog" in f["rule"] or "non_public" in f["rule"] for f in result["findings"])
            else ("FAIL" if result["findings"] else "N/A")
        )
        + " |",
        "",
    ]

    if result["catalog_checks"]:
        lines.extend(
            [
                "## Public Catalog Checks",
                "",
                "| File | Valid JSON | Courses | Offerings | Terms |",
                "| --- | --- | ---: | ---: | ---: |",
            ]
        )
        for cc in result["catalog_checks"]:
            lines.append(
                f"| `{cc['path']}` | `{cc['valid_json']}` | `{cc['courses_count']}` | "
                f"`{cc['offerings_count']}` | `{cc['terms_count']}` |"
            )
        lines.append("")

    lines.append("## Findings")
    lines.append("")
    if not result["findings"]:
        lines.append("0 privacy leaks, 0 forbidden files, 0 schema violations detected.")
    else:
        lines.append("| Severity | Rule | Relative Path | Detail |")
        lines.append("| --- | --- | --- | --- |")
        for f in result["findings"]:
            lines.append(f"| `{f['severity']}` | `{f['rule']}` | `{f['rel_path']}` | {f['detail']} |")
    lines.append("")
    return "\n".join(lines)


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="Forensic zero-privacy audit for 拾课Web (exits non-zero on ANY hit)."
    )
    parser.add_argument(
        "--root",
        type=Path,
        default=DEFAULT_ROOT,
        help="Root directory to audit (default: 拾课Web)",
    )
    parser.add_argument(
        "--include-dist",
        action="store_true",
        help="Also scan built dist/ artifacts (required before publishing)",
    )
    parser.add_argument(
        "--report",
        type=Path,
        default=None,
        help="Optional Markdown report output path",
    )
    return parser.parse_args()


def main() -> int:
    args = parse_args()
    result = run_audit(args.root, include_dist=args.include_dist)

    if args.report is not None:
        report_md = render_markdown_report(result)
        args.report.parent.mkdir(parents=True, exist_ok=True)
        args.report.write_text(report_md, encoding="utf-8")

    print(
        f"[privacy-audit] {result['verdict']} | scanned {result['files_scanned']} files "
        f"({result['bytes_scanned'] / 1024.0:.1f} KB) | include_dist={result['include_dist']} | "
        f"findings={result['findings_count']}"
    )
    if result["findings"]:
        for f in result["findings"]:
            print(f"  - [{f['severity']}] {f['rule']} @ {f['rel_path']}: {f['detail']}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
