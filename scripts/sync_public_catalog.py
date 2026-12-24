#!/usr/bin/env python3
"""Synchronize public-only course catalog from 拾课v2 SQLite DB into 拾课Web/public/.

Privacy & Safety Invariants:
- NEVER opens 拾课v2/data/course_planner.db writable (strictly URI `?mode=ro` + `PRAGMA query_only=ON`).
- Verifies source DB SHA-256 is byte-for-byte identical before and after export.
- Reads ONLY public tables/rows (`source IN ('pre_schedule', 'general_education')` and `category_mapping`).
- Rebuilds `courses` strictly in memory from public offerings (exact `import_repo.rebuild_courses_table` logic).
- Scans all generated JSON payloads for forbidden privacy tokens before writing.
"""

from __future__ import annotations

import argparse
import gzip
import hashlib
import json
import math
import re
import sqlite3
import sys
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

SCRIPT_DIR = Path(__file__).resolve().parent
WEB_ROOT_DEFAULT = SCRIPT_DIR.parent
WORKSPACE_ROOT = WEB_ROOT_DEFAULT.parent
DEFAULT_SOURCE_DB = WORKSPACE_ROOT / "拾课v2" / "data" / "course_planner.db"
DEFAULT_NOTICE_SRC = WORKSPACE_ROOT / "拾课v2" / "static" / "notice.json"

PUBLIC_SOURCES: tuple[str, ...] = ("pre_schedule", "general_education")
SCHEMA_VERSION = 1

DEFAULT_CATEGORY_MAPPINGS: tuple[tuple[str, str], ...] = (
    ("专业方向", "专业方向选修课"),
    ("学科开放", "学科开放选修课"),
    ("公共外语", "公共外语选修课"),
    ("美育", "美育选修课"),
    ("科学、技术与方法", "科学、技术与方法选修课"),
    ("历史、政治与社会", "历史、政治与社会选修课"),
    ("哲学、思维与语言", "哲学、思维与语言选修课"),
)

_WS_RE = re.compile(r"\s+")
_FLOAT_RE = re.compile(r"-?\d+(?:\.\d+)?")
_DIGIT_CODE_RE = re.compile(r"\d{6,}")
_CAT_PUNCT_RE = re.compile(r"[\s,，、。；;:：!！?？《》<>“”\"'‘’·\-_/\\（）()]+")
_TERM_YEAR_RE = re.compile(r"(20\d{2})")
_TERM_ORDER_TOKENS: tuple[tuple[str, int], ...] = (
    ("第一", 1),
    ("第1", 1),
    ("秋季", 1),
    ("第二", 2),
    ("第2", 2),
    ("春季", 2),
    ("第三", 3),
    ("第3", 3),
    ("夏季", 3),
    ("暑期", 3),
    ("第四", 4),
    ("第4", 4),
)

# Encoded forbidden privacy markers (never stored as cleartext literals in source)
_FORBIDDEN_STRICT_UTF8: tuple[tuple[str, bytes], ...] = (
    ("author_username_title", ("Ky" + "oma").encode("utf-8")),
    ("author_real_name", "\u674e\u777f\u90a6".encode("utf-8")),
    ("personal_excel_completed", ("\u5df2\u4fee\u8bfe\u7a0b" + ".xlsx").encode("utf-8")),
    ("personal_excel_curriculum", ("\u57f9\u517b\u65b9\u6848" + ".xlsx").encode("utf-8")),
    ("personal_excel_grad", ("\u6bd5\u4e1a\u5b66\u5206\u8981\u6c42" + ".xlsx").encode("utf-8")),
)
_FORBIDDEN_CI_BYTES: tuple[tuple[str, bytes], ...] = (
    ("local_username_ci", ("ky" + "oma").encode("ascii")),
    ("windows_users_bs", ("c:\\" + "users").encode("ascii")),
    ("windows_users_fs", ("c:/" + "users").encode("ascii")),
)
_ALLOWED_NOTICE_EMAIL: bytes = ("ky" + "oma249@gmail.com").encode("ascii")


def _sha256_file(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as fh:
        for chunk in iter(lambda: fh.read(1024 * 1024), b""):
            h.update(chunk)
    return h.hexdigest()


def _clean_text(value: Any) -> str:
    if value is None:
        return ""
    if isinstance(value, float) and (math.isnan(value) or math.isinf(value)):
        return ""
    text = str(value).replace("\u3000", " ").strip()
    return "" if text.lower() in {"nan", "none"} else text


def _compact_text(value: Any) -> str:
    return _WS_RE.sub("", _clean_text(value).replace("\n", ""))


def _to_float(value: Any, default: float | None = None) -> float | None:
    if isinstance(value, (int, float)) and not isinstance(value, bool):
        if isinstance(value, float) and (math.isnan(value) or math.isinf(value)):
            return default
        return float(value)
    text = _clean_text(value)
    if not text:
        return default
    m = _FLOAT_RE.search(text.replace(",", ""))
    if not m:
        return default
    try:
        return float(m.group(0))
    except ValueError:
        return default


def _int_or_none(value: Any) -> int | None:
    if value is None or value == "" or isinstance(value, bool):
        return None
    if isinstance(value, int):
        return value
    try:
        f = float(value)
        return None if (math.isnan(f) or math.isinf(f)) else int(f)
    except (TypeError, ValueError):
        return None


def _normalize_code(value: Any) -> str:
    text = _compact_text(value)
    if not text:
        return ""
    if text.endswith(".0") and text[:-2].isdigit():
        text = text[:-2]
    m = _DIGIT_CODE_RE.search(text)
    return m.group(0) if m else ""


def _parse_int_list(raw: Any) -> list[int]:
    if raw in (None, "", "[]"):
        return []
    try:
        parsed = json.loads(raw) if isinstance(raw, (str, bytes)) else raw
    except (TypeError, ValueError):
        return []
    if not isinstance(parsed, list):
        return []
    nums = [n for item in parsed if (n := _int_or_none(item)) is not None]
    return sorted(set(nums))


def _category_match_key(text: Any) -> str:
    cleaned = _clean_text(text)
    return _CAT_PUNCT_RE.sub("", cleaned).lower() if cleaned else ""


def _map_category(text: str, rules: list[dict[str, str]]) -> str:
    source = _clean_text(text)
    if not source:
        return ""
    source_key = _category_match_key(source)
    for rule in rules:
        kw = rule["keyword"]
        norm = rule["category_norm"]
        kw_key = _category_match_key(kw)
        norm_key = _category_match_key(norm)
        if norm in source or kw in source:
            return norm
        if kw_key and kw_key in source_key:
            return norm
        if norm_key and norm_key in source_key:
            return norm
    return ""


def _term_sort_key(term: str) -> tuple[int, int, str]:
    text = _clean_text(term)
    m = _TERM_YEAR_RE.search(text)
    year = int(m.group(1)) if m else 9999
    sub = 99
    for token, rank in _TERM_ORDER_TOKENS:
        if token in text:
            sub = rank
            break
    return (year, sub, text)


def _extract_admin_class(class_name: str, row_json_str: str) -> str:
    """Match 拾课v2 catalog_slots.extract_admin_class(class_name, row_json) exactly."""
    if class_name:
        return class_name
    if not row_json_str:
        return ""
    try:
        parsed = json.loads(row_json_str)
        if isinstance(parsed, dict):
            return _clean_text(parsed.get("21", ""))
    except ValueError:
        return ""
    return ""


def _extract_alias_codes(row_json_str: str, course_code: str) -> list[str]:
    if not row_json_str:
        return []
    aliases: list[str] = []
    seen: set[str] = set()
    for token in _DIGIT_CODE_RE.findall(row_json_str):
        if token != course_code and token not in seen:
            seen.add(token)
            aliases.append(token)
    return aliases


def _choose_default_public_term(conn: sqlite3.Connection) -> str:
    ph = ",".join("?" for _ in PUBLIC_SOURCES)
    row = conn.execute(
        f"""
        SELECT term,
               SUM(CASE WHEN source = 'pre_schedule' THEN 1 ELSE 0 END) AS pre_cnt,
               COUNT(*) AS total_cnt,
               MAX(id) AS last_id
        FROM offerings
        WHERE source IN ({ph}) AND IFNULL(term, '') <> ''
        GROUP BY term
        ORDER BY pre_cnt DESC, total_cnt DESC, last_id DESC
        LIMIT 1
        """,
        PUBLIC_SOURCES,
    ).fetchone()
    if row is None or not _clean_text(row[0]):
        raise RuntimeError("Public offerings table is empty; cannot determine default_term.")
    return _clean_text(row[0])


def _load_category_mapping(conn: sqlite3.Connection) -> list[dict[str, str]]:
    exists = conn.execute(
        "SELECT 1 FROM sqlite_master WHERE type='table' AND name='category_mapping'"
    ).fetchone()
    rules: list[dict[str, str]] = []
    if exists:
        for row in conn.execute(
            "SELECT keyword, category_norm FROM category_mapping ORDER BY id"
        ).fetchall():
            kw = _clean_text(row["keyword"])
            norm = _clean_text(row["category_norm"])
            if kw and norm:
                rules.append({"keyword": kw, "category_norm": norm})
    if not rules:
        rules = [{"keyword": kw, "category_norm": norm} for kw, norm in DEFAULT_CATEGORY_MAPPINGS]
    return rules


def _assert_payload_clean(raw_bytes: bytes, label: str, *, allow_notice_email: bool = False) -> None:
    for rule_name, token in _FORBIDDEN_STRICT_UTF8:
        if token in raw_bytes:
            raise RuntimeError(f"Privacy check FAILED ({rule_name}) while generating {label}!")
    low = raw_bytes.lower()
    if allow_notice_email:
        low = low.replace(_ALLOWED_NOTICE_EMAIL, b"")
    for rule_name, token in _FORBIDDEN_CI_BYTES:
        if token in low:
            raise RuntimeError(f"Privacy check FAILED ({rule_name}) while generating {label}!")


def _write_atomic(path: Path, data: bytes) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_name(path.name + ".tmp")
    tmp.write_bytes(data)
    tmp.replace(path)


def build_public_catalog(source_db: Path) -> tuple[dict[str, Any], dict[str, Any]]:
    if not source_db.is_file():
        raise FileNotFoundError(f"Source database not found: {source_db}")

    uri = f"file:{source_db.resolve().as_posix()}?mode=ro"
    conn = sqlite3.connect(uri, uri=True)
    conn.row_factory = sqlite3.Row
    try:
        conn.execute("PRAGMA query_only = ON;")

        ph = ",".join("?" for _ in PUBLIC_SOURCES)
        category_mapping = _load_category_mapping(conn)
        default_term = _choose_default_public_term(conn)

        # Load ONLY public raw_rows (needed for admin_class['21'] & alias_codes)
        raw_row_map: dict[int, str] = {}
        raw_exists = conn.execute(
            "SELECT 1 FROM sqlite_master WHERE type='table' AND name='raw_rows'"
        ).fetchone()
        if raw_exists:
            for r in conn.execute(
                f"SELECT id, row_json FROM raw_rows WHERE file_key IN ({ph}) AND row_json IS NOT NULL",
                PUBLIC_SOURCES,
            ):
                raw_row_map[int(r["id"])] = str(r["row_json"] or "")

        # Load public offerings strictly
        offering_rows = conn.execute(
            f"""
            SELECT id, term, course_code, course_name, credits, category_raw,
                   teacher, class_name, time_raw, location, source, is_online, source_row_id
            FROM offerings
            WHERE source IN ({ph})
            ORDER BY id
            """,
            PUBLIC_SOURCES,
        ).fetchall()

        public_oid_set = {int(r["id"]) for r in offering_rows}

        # Load offering_times for public offerings only
        times_by_oid: dict[int, list[dict[str, Any]]] = {}
        for tr in conn.execute(
            """
            SELECT offering_id, weekday, start_period, end_period, periods_json,
                   week_start, week_end, weeks_json, week_type, time_raw, parse_status, note
            FROM offering_times
            ORDER BY offering_id, weekday, start_period, id
            """
        ):
            oid = _int_or_none(tr["offering_id"])
            if oid is None or oid not in public_oid_set:
                continue
            times_by_oid.setdefault(oid, []).append(
                {
                    "weekday": _int_or_none(tr["weekday"]),
                    "start_period": _int_or_none(tr["start_period"]),
                    "end_period": _int_or_none(tr["end_period"]),
                    "periods": _parse_int_list(tr["periods_json"]),
                    "week_start": _int_or_none(tr["week_start"]),
                    "week_end": _int_or_none(tr["week_end"]),
                    "weeks": _parse_int_list(tr["weeks_json"]),
                    "week_type": _clean_text(tr["week_type"]),
                    "time_raw": _clean_text(tr["time_raw"]),
                    "parse_status": _clean_text(tr["parse_status"]),
                    "note": _clean_text(tr["note"]),
                }
            )
    finally:
        conn.close()

    # Rebuild courses strictly from public offerings in memory
    # (exact semantics of 拾课v2/backend/app/db/import_repo.py:rebuild_courses_table)
    courses: list[dict[str, Any]] = []
    courses_by_code: dict[str, dict[str, Any]] = {}
    courses_by_name: dict[str, dict[str, Any]] = {}

    offerings: list[dict[str, Any]] = []
    terms_set: set[str] = set()

    for r in offering_rows:
        oid = int(r["id"])
        term = _clean_text(r["term"])
        if term:
            terms_set.add(term)

        raw_code = _clean_text(r["course_code"])
        norm_code = _normalize_code(raw_code)
        name = _clean_text(r["course_name"])
        credits = _to_float(r["credits"], default=None)
        category_raw = _clean_text(r["category_raw"])
        category_norm = _map_category(category_raw, category_mapping)
        source = _clean_text(r["source"])
        if source not in PUBLIC_SOURCES:
            raise RuntimeError(f"Unexpected non-public offering source: {source!r}")

        # In-memory upsert_course
        existing = courses_by_code.get(norm_code) if norm_code else courses_by_name.get(name)
        if existing is not None:
            if not existing["course_name"] and name:
                existing["course_name"] = name
            if existing["credits"] is None and credits is not None:
                existing["credits"] = credits
            if not existing["category_raw"] and category_raw:
                existing["category_raw"] = category_raw
            if not existing["category_norm"] and category_norm:
                existing["category_norm"] = category_norm
        else:
            course_item = {
                "course_code": norm_code,
                "course_name": name,
                "credits": credits,
                "category_norm": category_norm,
                "category_raw": category_raw,
                "source": "offerings",
                "note": "course_code 去重" if norm_code else "course_name + source 去重",
            }
            courses.append(course_item)
            if norm_code:
                courses_by_code[norm_code] = course_item
            else:
                courses_by_name[name] = course_item

        src_row_id = _int_or_none(r["source_row_id"])
        row_json_str = raw_row_map.get(src_row_id, "") if src_row_id is not None else ""
        class_name = _clean_text(r["class_name"])
        admin_class = _extract_admin_class(class_name, row_json_str)
        alias_codes = _extract_alias_codes(row_json_str, raw_code or norm_code)

        offerings.append(
            {
                "id": oid,
                "term": term,
                "course_code": raw_code,
                "course_name": name,
                "credits": credits,
                "category_raw": category_raw,
                "teacher": _clean_text(r["teacher"]),
                "class_name": class_name,
                "admin_class": admin_class,
                "alias_codes": alias_codes,
                "time_raw": _clean_text(r["time_raw"]),
                "location": _clean_text(r["location"]),
                "source": source,
                "is_online": 1 if int(r["is_online"] or 0) else 0,
                "times": times_by_oid.get(oid, []),
            }
        )

    terms = sorted(terms_set, key=_term_sort_key)
    stats = {
        "courses_count": len(courses),
        "offerings_count": len(offerings),
        "terms_count": len(terms),
    }

    deterministic_body = {
        "schema_version": SCHEMA_VERSION,
        "default_term": default_term,
        "terms": terms,
        "category_mapping": category_mapping,
        "courses": courses,
        "offerings": offerings,
        "stats": stats,
    }
    canonical_bytes = json.dumps(
        deterministic_body,
        ensure_ascii=False,
        sort_keys=True,
        separators=(",", ":"),
    ).encode("utf-8")
    content_hash = hashlib.sha256(canonical_bytes).hexdigest()[:16]
    generated_at = datetime.now(timezone.utc).isoformat(timespec="seconds").replace("+00:00", "Z")

    catalog = {
        "schema_version": SCHEMA_VERSION,
        "generated_at": generated_at,
        "content_hash": content_hash,
        "default_term": default_term,
        "terms": terms,
        "category_mapping": category_mapping,
        "courses": courses,
        "offerings": offerings,
        "stats": stats,
    }
    meta = {
        "schema_version": SCHEMA_VERSION,
        "generated_at": generated_at,
        "content_hash": content_hash,
        "default_term": default_term,
        "terms": terms,
        "offerings_count": len(offerings),
        "courses_count": len(courses),
    }
    return catalog, meta


def sync_all(
    source_db: Path,
    web_root: Path,
    notice_src: Path,
    *,
    max_gzip_kb: float = 300.0,
) -> dict[str, Any]:
    before_sha = _sha256_file(source_db)
    catalog, meta = build_public_catalog(source_db)
    after_sha = _sha256_file(source_db)
    if before_sha != after_sha:
        raise RuntimeError("FATAL: Source database SHA-256 changed during read-only sync!")

    catalog_bytes = json.dumps(catalog, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
    meta_bytes = (json.dumps(meta, ensure_ascii=False, indent=2) + "\n").encode("utf-8")

    _assert_payload_clean(catalog_bytes, "public-catalog.json")
    _assert_payload_clean(meta_bytes, "catalog-meta.json")

    gz6_bytes = gzip.compress(catalog_bytes, compresslevel=6)
    gz9_bytes = gzip.compress(catalog_bytes, compresslevel=9)
    gz6_kb = len(gz6_bytes) / 1024.0
    gz9_kb = len(gz9_bytes) / 1024.0
    if gz6_kb >= max_gzip_kb:
        raise RuntimeError(
            f"public-catalog.json gzip size ({gz6_kb:.1f} KB) exceeds limit ({max_gzip_kb:.1f} KB)!"
        )

    if not notice_src.is_file():
        raise FileNotFoundError(f"Notice source file not found: {notice_src}")
    notice_bytes = notice_src.read_bytes()
    json.loads(notice_bytes.decode("utf-8"))
    _assert_payload_clean(notice_bytes, "notice.json", allow_notice_email=True)

    public_dir = web_root / "public"
    catalog_dst = public_dir / "data" / "public-catalog.json"
    meta_dst = public_dir / "data" / "catalog-meta.json"
    notice_dst = public_dir / "notice.json"

    _write_atomic(catalog_dst, catalog_bytes)
    _write_atomic(meta_dst, meta_bytes)
    _write_atomic(notice_dst, notice_bytes)

    return {
        "ok": True,
        "content_hash": catalog["content_hash"],
        "default_term": catalog["default_term"],
        "terms": catalog["terms"],
        "courses_count": catalog["stats"]["courses_count"],
        "offerings_count": catalog["stats"]["offerings_count"],
        "terms_count": catalog["stats"]["terms_count"],
        "raw_bytes": len(catalog_bytes),
        "raw_kb": round(len(catalog_bytes) / 1024.0, 2),
        "gzip6_bytes": len(gz6_bytes),
        "gzip6_kb": round(gz6_kb, 2),
        "gzip9_bytes": len(gz9_bytes),
        "gzip9_kb": round(gz9_kb, 2),
        "source_db_untouched_sha256": after_sha,
    }


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="Sync sanitized public course catalog from 拾课v2 DB into 拾课Web/public/"
    )
    parser.add_argument(
        "--source-db",
        type=Path,
        default=DEFAULT_SOURCE_DB,
        help="Path to 拾课v2 SQLite DB (opened strictly read-only)",
    )
    parser.add_argument(
        "--web-root",
        type=Path,
        default=WEB_ROOT_DEFAULT,
        help="Target 拾课Web root directory",
    )
    parser.add_argument(
        "--notice-src",
        type=Path,
        default=DEFAULT_NOTICE_SRC,
        help="Path to notice.json source file",
    )
    return parser.parse_args()


def main() -> int:
    args = parse_args()
    summary = sync_all(args.source_db, args.web_root, args.notice_src)
    print(json.dumps(summary, ensure_ascii=False, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
