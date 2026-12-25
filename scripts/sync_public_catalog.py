#!/usr/bin/env python3
"""Synchronize public-only course catalog from 拾课v2 SQLite DB + full-school 262 Excel files into 拾课Web/public/.

Privacy & Safety Invariants:
- NEVER opens 拾课v2/data/course_planner.db writable (strictly URI `?mode=ro` + `PRAGMA query_only=ON`).
- Verifies source DB SHA-256 is byte-for-byte identical before and after export.
- Reads ONLY public tables/rows (`source IN ('pre_schedule', 'general_education')` and `category_mapping`)
  from the DB (preserving 252 & 261 offerings + IDs), and replaces `2026-2027学年第二学期` with full-school
  262 pre-schedule & 2026-12-23 general education Excel files when present.
- Rebuilds `courses` strictly in memory from all public offerings (`import_repo.rebuild_courses_table` logic).
- Injects/preserves the Web local-storage & GitHub public-verifiability transparency section in `public/notice.json`.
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
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Iterable

SCRIPT_DIR = Path(__file__).resolve().parent
WEB_ROOT_DEFAULT = SCRIPT_DIR.parent
WORKSPACE_ROOT = WEB_ROOT_DEFAULT.parent
DEFAULT_SOURCE_DB = WORKSPACE_ROOT / "拾课v2" / "data" / "course_planner.db"
DEFAULT_NOTICE_SRC = WORKSPACE_ROOT / "拾课v2" / "static" / "notice.json"

TERM_262 = "2026-2027学年第二学期"
DEFAULT_262_DIR = WORKSPACE_ROOT / "262学期"
DEFAULT_262_PRE = (
    DEFAULT_262_DIR / "262学期课表v4 20261225.xls"
    if (DEFAULT_262_DIR / "262学期课表v4 20261225.xls").is_file()
    else DEFAULT_262_DIR / "262学期选课附件" / "附件4.262学期预排课表.xls"
)
DEFAULT_262_GE = DEFAULT_262_DIR / "2026年通识课程库（含外校网课）2026年12月23日修订.xlsx"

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

ONLINE_KEYWORDS: tuple[str, ...] = ("网课", "网络课程", "尔雅", "MOOC", "线上", "在线")

COARSE_CATEGORY_TOKENS: frozenset[str] = frozenset(
    {"选修课", "必修课", "任选课", "限选课", "选修", "必修", "任选", "限选"}
)
_CAT_COL_EXACT_PRIORITY: tuple[str, ...] = (
    "课程类别二",
    "课程类别2",
    "课程类别",
    "课程类别一",
    "课程类别1",
    "类别",
    "课程地位",
)

_HEADER_KEYWORDS: frozenset[str] = frozenset(
    {
        "课程",
        "课程/环节",
        "课程名称",
        "课程名",
        "课程代码",
        "课程编码",
        "学分",
        "获得学分",
        "新学分",
        "类别",
        "课程类别",
        "课程类别一",
        "课程类别二",
        "学年学期",
        "学期",
        "模块",
        "周次",
        "节次",
        "上课时间地点",
        "任课教师",
    }
)

DAY_MAP: dict[str, int] = {
    "一": 1,
    "二": 2,
    "三": 3,
    "四": 4,
    "五": 5,
    "六": 6,
    "日": 7,
    "天": 7,
    "1": 1,
    "2": 2,
    "3": 3,
    "4": 4,
    "5": 5,
    "6": 6,
    "7": 7,
}

_WS_RE = re.compile(r"\s+")
_FLOAT_RE = re.compile(r"-?\d+(?:\.\d+)?")
_DIGIT_CODE_RE = re.compile(r"\d{6,}")
_BRACKET_CODE_RE = re.compile(r"\[\s*(\d{6,})\s*\]\s*(.*)")
_LEADING_CODE_RE = re.compile(r"^\s*\[?\s*\d{6,}\s*\]?\s*")
_CAT_PUNCT_RE = re.compile(r"[\s,，、。；;:：!！?？《》<>“”\"'‘’·\-_/\\（）()]+")
_RANGE_RE = re.compile(r"(\d+)\s*-\s*(\d+)")
_DIGITS_RE = re.compile(r"\d+")
_TIME_ENTRY_RE = re.compile(r"([一二三四五六日天])\s*\[([^\]]+)\]")
_EMPTY_BRACKET_RE = re.compile(r"\[\s*\]")
_SEGMENT_START_HINT_RE = re.compile(r"\d+\s*(?:-\s*\d+)?\s*周|\[\s*\]")
_SEGMENT_SPLIT_RE = re.compile(r"[,，;；\n]+")
_CAPACITY_SUFFIX_RE = re.compile(r"\s*[（(]\s*\d+\s*[）)]\s*$")
_STRIP_BRACKETS_RE = re.compile(r"\[[^\]]*\]")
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
    ("author_real_name", "\u674e\u777f\u90a6".encode("utf-8")),
    ("personal_excel_completed", ("\u5df2\u4fee\u8bfe\u7a0b" + ".xlsx").encode("utf-8")),
    ("personal_excel_curriculum", ("\u57f9\u517b\u65b9\u6848" + ".xlsx").encode("utf-8")),
    ("personal_excel_grad", ("\u6bd5\u4e1a\u5b66\u5206\u8981\u6c42" + ".xlsx").encode("utf-8")),
)
_TOKEN_USERNAME_TITLE: bytes = ("Ky" + "oma").encode("utf-8")
_TOKEN_USERNAME_CI: bytes = ("ky" + "oma").encode("ascii")
_FORBIDDEN_PATH_CI: tuple[tuple[str, bytes], ...] = (
    ("windows_users_bs", ("c:\\" + "users").encode("ascii")),
    ("windows_users_fs", ("c:/" + "users").encode("ascii")),
)
_ALLOWED_NOTICE_EMAIL: bytes = ("ky" + "oma249@gmail.com").encode("ascii")
_PUBLIC_REPO_URL: str = "https://github.com/Dr-" + "ky" + "oma/shike-web"
_ALLOWED_PUBLIC_URL_RE = re.compile(
    (
        r"github\.com/dr-" + "ky" + "oma/shike-web"
        + r"|dr-" + "ky" + r"oma\.github\.io/shike-web"
    ).encode("ascii"),
    re.IGNORECASE,
)

_CN_SECTION_PREFIX_RE = re.compile(r"^[一二三四五六七八九十]+、")
_CN_NUMERALS: tuple[str, ...] = ("一", "二", "三", "四", "五", "六", "七", "八", "九", "十")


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


def _extract_course_code_name(
    course_text: Any = "",
    code_value: Any = "",
    name_value: Any = "",
) -> tuple[str, str]:
    text = _clean_text(course_text)
    code = _normalize_code(code_value)
    name = _clean_text(name_value)
    bracket = _BRACKET_CODE_RE.search(text)
    if bracket:
        code = code or bracket.group(1)
        name = name or _clean_text(bracket.group(2))
    elif text:
        code = code or _normalize_code(text)
        if not name:
            name = _LEADING_CODE_RE.sub("", text).strip()
    if name:
        name = _LEADING_CODE_RE.sub("", name).strip()
    return code, name


def _contains_online_keyword(*values: Any) -> int:
    text = " ".join(_clean_text(v) for v in values if _clean_text(v)).lower()
    return 1 if any(kw.lower() in text for kw in ONLINE_KEYWORDS) else 0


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


def _find_category_columns(columns: Iterable[str], *, include_status: bool = True) -> list[str]:
    col_list = list(columns)
    found: list[str] = []
    targets = (
        _CAT_COL_EXACT_PRIORITY
        if include_status
        else tuple(x for x in _CAT_COL_EXACT_PRIORITY if x != "课程地位")
    )
    for target in targets:
        for col in col_list:
            if _compact_text(col) == target and col not in found:
                found.append(col)
    for col in col_list:
        if col in found:
            continue
        cname = _compact_text(col)
        if "课程类别" in cname or cname.endswith("类别") or (include_status and "课程地位" in cname):
            found.append(col)
    return found


def _combine_category_parts(values: Iterable[str]) -> str:
    cleaned: list[str] = []
    for raw in values:
        val = _clean_text(raw)
        if val and val not in cleaned:
            cleaned.append(val)
    if not cleaned:
        return ""
    if len(cleaned) == 1:
        return cleaned[0]

    detailed: list[str] = []
    coarse: list[str] = []
    for val in cleaned:
        if "/" not in val and val in COARSE_CATEGORY_TOKENS:
            coarse.append(val)
        else:
            detailed.append(val)

    parts: list[str] = []
    for val in detailed:
        if any(val == existing or f"/{val}" in f"/{existing}/" for existing in parts):
            continue
        parts.append(val)

    base = "/".join(parts)
    existing_segs = {seg.strip() for seg in base.split("/") if seg.strip()} if base else set()
    for val in coarse:
        if val in existing_segs or (base and base.endswith(f"/{val}")):
            continue
        parts.append(val)
        existing_segs.add(val)
        base = "/".join(parts)
    return base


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


def _extract_alias_codes(text: str, course_code: str) -> list[str]:
    if not text:
        return []
    aliases: list[str] = []
    seen: set[str] = set()
    for token in _DIGIT_CODE_RE.findall(text):
        if token != course_code and token not in seen:
            seen.add(token)
            aliases.append(token)
    return aliases


def _numbers_outside_ranges(text: str) -> list[int]:
    without_ranges = _RANGE_RE.sub(" ", text)
    return [int(v) for v in _DIGITS_RE.findall(without_ranges)]


def _parse_weeks(weeks_text: Any) -> tuple[int | None, int | None, list[int], str, str]:
    raw = _clean_text(weeks_text)
    if not raw:
        return None, None, [], "unknown", "缺少周次"
    week_type = "odd" if "单" in raw else ("even" if "双" in raw else "all")

    weeks: set[int] = set()
    for start, end in _RANGE_RE.findall(raw):
        s_i, e_i = int(start), int(end)
        if s_i <= e_i:
            weeks.update(range(s_i, e_i + 1))
    for num in _numbers_outside_ranges(raw):
        weeks.add(num)

    if not weeks:
        return None, None, [], "unknown", "无法解析周次"
    if week_type == "odd":
        weeks = {w for w in weeks if w % 2 == 1}
    elif week_type == "even":
        weeks = {w for w in weeks if w % 2 == 0}

    week_list = sorted(weeks)
    if not week_list:
        return None, None, [], week_type, "无法解析周次"
    return week_list[0], week_list[-1], week_list, week_type, ""


def _parse_periods(period_text: Any) -> list[int]:
    raw = _clean_text(period_text)
    periods: set[int] = set()
    for start, end in _RANGE_RE.findall(raw):
        s_i, e_i = int(start), int(end)
        if s_i <= e_i:
            periods.update(range(s_i, e_i + 1))
    for num in _numbers_outside_ranges(raw):
        periods.add(num)
    return sorted(periods)


def _split_time_segments(raw: str) -> list[str]:
    parts = [p.strip() for p in _SEGMENT_SPLIT_RE.split(raw) if p.strip()]
    if len(parts) <= 1:
        return parts
    segments: list[str] = []
    buf = ""
    for part in parts:
        if not buf:
            buf = part
        elif _TIME_ENTRY_RE.search(buf) or _EMPTY_BRACKET_RE.search(buf):
            if _TIME_ENTRY_RE.search(part) or _SEGMENT_START_HINT_RE.search(part):
                segments.append(buf)
                buf = part
            else:
                buf = f"{buf},{part}"
        else:
            buf = f"{buf},{part}"
    if buf:
        segments.append(buf)
    return segments


def _parse_time_location_field(
    raw_value: str,
    *,
    campus_fallback: str,
    is_online: int,
) -> tuple[str, str, list[dict[str, Any]]]:
    """Parse multi-segment `上课时间地点` into clean `time_raw`, deduplicated `location`, and `times`."""
    cleaned = _clean_text(raw_value)
    if not cleaned:
        status = "empty_online" if is_online else "empty_missing"
        note = "网课无时间字段" if is_online else "非网课缺少时间字段"
        return (
            "",
            campus_fallback,
            [
                {
                    "weekday": None,
                    "start_period": None,
                    "end_period": None,
                    "periods": [],
                    "week_start": None,
                    "week_end": None,
                    "weeks": [],
                    "week_type": "unknown",
                    "time_raw": "",
                    "parse_status": status,
                    "note": note,
                }
            ],
        )

    segments = _split_time_segments(cleaned)
    locations: list[str] = []
    time_parts: list[str] = []
    parsed_entries: list[dict[str, Any]] = []
    last_week_parsed: tuple[int | None, int | None, list[int], str, str] | None = None

    for seg in segments:
        matches = list(_TIME_ENTRY_RE.finditer(seg))
        if matches:
            last_m = matches[-1]
            time_part = _clean_text(seg[: last_m.end()])
            if time_part and time_part not in time_parts:
                time_parts.append(time_part)
            tail = seg[last_m.end() :].strip()
            room = _clean_text(_CAPACITY_SUFFIX_RE.sub("", tail))
            if room and room not in locations:
                locations.append(room)

            prefix = seg[: matches[0].start()].strip()
            week_parsed = _parse_weeks(prefix) if prefix else None
            if week_parsed and week_parsed[2]:
                last_week_parsed = week_parsed
            elif last_week_parsed is not None:
                week_parsed = last_week_parsed
            else:
                week_parsed = _parse_weeks(prefix or _STRIP_BRACKETS_RE.sub(" ", seg))

            w_start, w_end, weeks, w_type, w_note = week_parsed
            for m in matches:
                weekday = DAY_MAP.get(m.group(1))
                periods = _parse_periods(m.group(2))
                if not weekday or not periods:
                    continue
                parsed_entries.append(
                    {
                        "weekday": weekday,
                        "start_period": periods[0],
                        "end_period": periods[-1],
                        "periods": periods,
                        "week_start": w_start,
                        "week_end": w_end,
                        "weeks": weeks,
                        "week_type": w_type,
                        "time_raw": time_part,
                        "parse_status": "parsed",
                        "note": w_note,
                    }
                )
        elif _EMPTY_BRACKET_RE.search(seg):
            close_idx = seg.find("]")
            time_part = _clean_text(seg[: close_idx + 1] if close_idx >= 0 else seg)
            if time_part and time_part not in time_parts:
                time_parts.append(time_part)
        else:
            time_part = _clean_text(seg)
            if time_part and time_part not in time_parts:
                time_parts.append(time_part)

    combined_time_raw = ", ".join(time_parts) if time_parts else cleaned
    location = " / ".join(locations) if locations else campus_fallback

    if parsed_entries:
        for entry in parsed_entries:
            entry["time_raw"] = combined_time_raw
        return combined_time_raw, location, parsed_entries

    if is_online:
        return (
            combined_time_raw,
            location,
            [
                {
                    "weekday": None,
                    "start_period": None,
                    "end_period": None,
                    "periods": [],
                    "week_start": None,
                    "week_end": None,
                    "weeks": [],
                    "week_type": "unknown",
                    "time_raw": combined_time_raw,
                    "parse_status": "empty_online",
                    "note": "网课无星期节次信息",
                }
            ],
        )

    return (
        combined_time_raw,
        location,
        [
            {
                "weekday": None,
                "start_period": None,
                "end_period": None,
                "periods": [],
                "week_start": None,
                "week_end": None,
                "weeks": [],
                "week_type": "unknown",
                "time_raw": combined_time_raw,
                "parse_status": "parse_failed",
                "note": "无法解析时间文本",
            }
        ],
    )


def _unique_columns(values: Iterable[Any]) -> list[str]:
    seen: dict[str, int] = {}
    cols: list[str] = []
    for idx, val in enumerate(values):
        name = _compact_text(val) or f"列{idx + 1}"
        cnt = seen.get(name, 0)
        seen[name] = cnt + 1
        cols.append(name if cnt == 0 else f"{name}_{cnt + 1}")
    return cols


def _find_header_row(rows: list[list[Any]]) -> int | None:
    best_idx: int | None = None
    best_score = 0
    for idx in range(min(len(rows), 12)):
        score = 0
        for v in rows[idx]:
            val = _compact_text(v)
            if not val:
                continue
            if val in _HEADER_KEYWORDS:
                score += 2
            elif any(kw and kw in val for kw in _HEADER_KEYWORDS):
                score += 1
        if score > best_score:
            best_score = score
            best_idx = idx
    return best_idx if best_score >= 2 else None


def _table_from_rows(rows: list[list[Any]]) -> tuple[list[str], list[dict[str, Any]], int | None]:
    if not rows:
        return [], [], None
    max_cols = max((len(r) for r in rows), default=0)
    if max_cols == 0:
        return [], [], None
    header_row = _find_header_row(rows)
    if header_row is None:
        return [], [], None
    header_vals = list(rows[header_row]) + [""] * max(0, max_cols - len(rows[header_row]))
    cols = _unique_columns(header_vals)
    records: list[dict[str, Any]] = []
    for idx in range(header_row + 1, len(rows)):
        raw_row = rows[idx]
        if not any(_clean_text(v) for v in raw_row):
            continue
        rec = {cols[c]: _clean_text(raw_row[c]) if c < len(raw_row) else "" for c in range(len(cols))}
        rec["_raw_cells"] = [_clean_text(v) for v in raw_row if _clean_text(v)]
        records.append(rec)
    return cols, records, header_row + 1


def _find_column(
    columns: Iterable[str],
    exact: Iterable[str] = (),
    contains: Iterable[str] = (),
) -> str | None:
    col_list = list(columns)
    exact_norm = [_compact_text(v) for v in exact]
    contains_norm = [_compact_text(v) for v in contains]
    for col in col_list:
        if _compact_text(col) in exact_norm:
            return col
    for col in col_list:
        name = _compact_text(col)
        if any(tok and tok in name for tok in contains_norm):
            return col
    return None


def _read_excel_sheets(path: Path) -> dict[str, list[list[Any]]]:
    suffix = path.suffix.lower()
    sheets: dict[str, list[list[Any]]] = {}
    if suffix == ".xls":
        import xlrd  # type: ignore[import-untyped]

        wb = xlrd.open_workbook(str(path))
        for name in wb.sheet_names():
            sh = wb.sheet_by_name(name)
            rows = [[sh.cell_value(r, c) for c in range(sh.ncols)] for r in range(sh.nrows)]
            sheets[name] = rows
        return sheets

    import openpyxl

    wb2 = openpyxl.load_workbook(str(path), data_only=True)
    try:
        for name in wb2.sheetnames:
            ws = wb2[name]
            rows = [list(r) for r in ws.iter_rows(values_only=True)]
            sheets[name] = rows
    finally:
        wb2.close()
    return sheets


def _parse_262_pre_schedule(
    pre_path: Path,
    *,
    term: str,
    start_id: int,
) -> tuple[list[dict[str, Any]], int, dict[str, int]]:
    sheets = _read_excel_sheets(pre_path)
    offerings: list[dict[str, Any]] = []
    next_id = start_id
    seen_keys: set[tuple[str, ...]] = set()
    parsed_count = 0
    empty_online_count = 0
    unparsed_count = 0
    skipped_sheets = 0

    for _sheet_name, rows in sheets.items():
        cols, records, _ = _table_from_rows(rows)
        if not records:
            skipped_sheets += 1
            continue

        course_col = _find_column(cols, exact=["课程", "课程/环节"], contains=["课程/环节"])
        code_col = _find_column(cols, exact=["课程代码", "课程编码"], contains=["课程代码", "课程编码"])
        name_col = _find_column(cols, exact=["课程名称", "课程名"], contains=["课程名称", "课程名"])
        credit_col = _find_column(cols, exact=["学分"], contains=["学分"])
        time_loc_col = _find_column(cols, exact=["上课时间地点"], contains=["时间地点"])
        time_col = _find_column(cols, exact=["上课时间", "时间", "周次节次", "星期节次"])
        weeks_col = _find_column(cols, exact=["周次"], contains=["周次"])
        sec_col = _find_column(cols, exact=["节次"], contains=["节次"])
        teacher_col = _find_column(
            [c for c in cols if "部门" not in c and "学院" not in c and "单位" not in c and "工号" not in c],
            exact=["任课教师", "主讲教师姓名", "教师"],
            contains=["任课教师", "教师姓名", "教师"],
        )

        # Skip scratch sheets (like Sheet2 / Sheet3) that lack schedule/time or credit/teacher columns
        has_course = bool(course_col or code_col or name_col)
        has_schedule = bool(time_loc_col or time_col or weeks_col or sec_col)
        has_meta = bool(credit_col and teacher_col)
        if not (has_course and has_schedule and has_meta):
            skipped_sheets += 1
            continue

        cat_cols = _find_category_columns(cols, include_status=True)
        class_col = _find_column(cols, exact=["上课班级名称", "班级名称"], contains=["上课班级"])
        merge_col = _find_column(cols, exact=["合班信息", "行政班级"], contains=["合班信息", "行政班级"])
        campus_col = _find_column(cols, exact=["校区"], contains=["校区"])
        loc_col = _find_column(
            [c for c in cols if "容量" not in c and "人数" not in c and "时间地点" not in c],
            exact=["上课地点", "地点"],
            contains=["上课地点"],
        )
        teach_col = _find_column(cols, exact=["授课方式", "教学方式"], contains=["授课方式", "教学方式"])
        ban_col = _find_column(cols, exact=["上课班号", "班号"], contains=["班号"])
        note_col = _find_column(cols, exact=["备注"], contains=["备注"])

        for rec in records:
            course_raw = rec.get(course_col, "") if course_col else ""
            code_raw = rec.get(code_col, "") if code_col else ""
            name_raw = rec.get(name_col, "") if name_col else ""
            code, name = _extract_course_code_name(course_raw or name_raw, code_raw, name_raw)
            if not code and not name:
                continue

            credits = _to_float(rec.get(credit_col, "") if credit_col else "", default=None)
            category_raw = _combine_category_parts(rec.get(c, "") for c in cat_cols)
            teacher = rec.get(teacher_col, "") if teacher_col else ""
            class_name = rec.get(class_col, "") if class_col else ""
            merge_info = rec.get(merge_col, "") if merge_col else ""
            admin_class = merge_info or class_name
            campus = rec.get(campus_col, "") if campus_col else ""
            teach_mode = rec.get(teach_col, "") if teach_col else ""
            note_text = rec.get(note_col, "") if note_col else ""
            ban_no = rec.get(ban_col, "") if ban_col else ""

            is_online = _contains_online_keyword(name, category_raw, note_text, teach_mode, "pre_schedule")

            if time_loc_col:
                raw_tl = rec.get(time_loc_col, "")
                time_raw, location, times = _parse_time_location_field(
                    raw_tl,
                    campus_fallback=campus,
                    is_online=is_online,
                )
            else:
                direct_t = rec.get(time_col, "") if time_col else ""
                if not direct_t:
                    w = rec.get(weeks_col, "") if weeks_col else ""
                    s = rec.get(sec_col, "") if sec_col else ""
                    direct_t = " ".join(p for p in (w, s) if p)
                explicit_loc = rec.get(loc_col, "") if loc_col else ""
                time_raw, location, times = _parse_time_location_field(
                    direct_t,
                    campus_fallback=explicit_loc or campus,
                    is_online=is_online,
                )

            dedup_key = (
                term,
                code,
                name,
                "" if credits is None else f"{credits:g}",
                category_raw,
                teacher,
                class_name,
                admin_class,
                ban_no,
                time_raw,
                location,
                "pre_schedule",
            )
            if dedup_key in seen_keys:
                continue
            seen_keys.add(dedup_key)

            statuses = {t["parse_status"] for t in times}
            if "parsed" in statuses:
                parsed_count += 1
            elif "empty_online" in statuses:
                empty_online_count += 1
            else:
                unparsed_count += 1

            raw_joined = " ".join(rec.get("_raw_cells", ()))
            alias_codes = _extract_alias_codes(raw_joined, code)

            offerings.append(
                {
                    "id": next_id,
                    "term": term,
                    "course_code": code,
                    "course_name": name,
                    "credits": credits,
                    "category_raw": category_raw,
                    "teacher": teacher,
                    "class_name": class_name,
                    "admin_class": admin_class,
                    "alias_codes": alias_codes,
                    "time_raw": time_raw,
                    "location": location,
                    "source": "pre_schedule",
                    "is_online": is_online,
                    "times": times,
                }
            )
            next_id += 1

    metrics = {
        "imported": len(offerings),
        "parsed": parsed_count,
        "empty_online": empty_online_count,
        "unparsed": unparsed_count,
        "skipped_sheets": skipped_sheets,
    }
    return offerings, next_id, metrics


def _parse_262_general_ed(
    ge_path: Path,
    *,
    term: str,
    start_id: int,
) -> tuple[list[dict[str, Any]], int, dict[str, int]]:
    sheets = _read_excel_sheets(ge_path)
    offerings: list[dict[str, Any]] = []
    by_dedup: dict[tuple[str, ...], dict[str, Any]] = {}
    next_id = start_id
    online_count = 0

    for sheet_name, rows in sheets.items():
        cols, records, _ = _table_from_rows(rows)
        if not records:
            continue

        code_col = _find_column(cols, exact=["课程代码", "课程编码"], contains=["课程代码", "课程编码"])
        name_col = _find_column(cols, exact=["课程名称", "课程名"], contains=["课程名称", "课程名"])
        credit_col = _find_column(cols, exact=["新学分", "学分"], contains=["学分"])
        cat_col = _find_column(cols, exact=["模块"], contains=["模块"])
        extra_cat_cols = [c for c in _find_category_columns(cols, include_status=False) if c != cat_col]
        if not cat_col and extra_cat_cols:
            cat_col = extra_cat_cols[0]
            extra_cat_cols = extra_cat_cols[1:]
        loc_col = _find_column(cols, exact=["课程归属", "外校慕课平台"], contains=["课程归属", "平台"])
        note_col = _find_column(cols, exact=["备注"], contains=["备注"])
        teach_col = _find_column(cols, exact=["授课方式", "教学方式"], contains=["授课方式", "教学方式"])

        if not code_col and not name_col:
            continue

        last_cat = ""
        for rec in records:
            if cat_col:
                if rec.get(cat_col, ""):
                    last_cat = rec[cat_col]
                else:
                    rec[cat_col] = last_cat

            code, name = _extract_course_code_name(
                rec.get(name_col, "") if name_col else "",
                rec.get(code_col, "") if code_col else "",
                rec.get(name_col, "") if name_col else "",
            )
            if not code and not name:
                continue

            credits = _to_float(rec.get(credit_col, "") if credit_col else "", default=None)
            cat_parts = [rec.get(cat_col, "")] if cat_col else []
            cat_parts.extend(rec.get(c, "") for c in extra_cat_cols)
            category_raw = _combine_category_parts(cat_parts)
            location = rec.get(loc_col, "") if loc_col else ""
            note_text = rec.get(note_col, "") if note_col else ""
            teach_mode = rec.get(teach_col, "") if teach_col else ""
            is_online = _contains_online_keyword(
                name, category_raw, note_text, teach_mode, "general_education", sheet_name, location
            )

            raw_joined = " ".join(rec.get("_raw_cells", ()))
            alias_codes = _extract_alias_codes(raw_joined, code)

            dedup_key = (
                term,
                code,
                name,
                "" if credits is None else f"{credits:g}",
                category_raw,
                location,
                "general_education",
            )
            existing = by_dedup.get(dedup_key)
            if existing is not None:
                for tok in alias_codes:
                    if tok not in existing["alias_codes"]:
                        existing["alias_codes"].append(tok)
                if is_online and not existing["is_online"]:
                    existing["is_online"] = 1
                continue

            if is_online:
                online_count += 1

            status = "empty_online" if is_online else "empty_missing"
            note = "网课无时间字段" if is_online else "非网课缺少时间字段"
            item = {
                "id": next_id,
                "term": term,
                "course_code": code,
                "course_name": name,
                "credits": credits,
                "category_raw": category_raw,
                "teacher": "",
                "class_name": "",
                "admin_class": "",
                "alias_codes": alias_codes,
                "time_raw": "",
                "location": location,
                "source": "general_education",
                "is_online": is_online,
                "times": [
                    {
                        "weekday": None,
                        "start_period": None,
                        "end_period": None,
                        "periods": [],
                        "week_start": None,
                        "week_end": None,
                        "weeks": [],
                        "week_type": "unknown",
                        "time_raw": "",
                        "parse_status": status,
                        "note": note,
                    }
                ],
            }
            by_dedup[dedup_key] = item
            offerings.append(item)
            next_id += 1

    return offerings, next_id, {"imported": len(offerings), "online": online_count}


def _choose_default_public_term(offerings: list[dict[str, Any]]) -> str:
    by_term: dict[str, dict[str, int]] = {}
    for o in offerings:
        t = o["term"]
        if not t:
            continue
        bucket = by_term.setdefault(t, {"pre": 0, "total": 0})
        bucket["total"] += 1
        if o["source"] == "pre_schedule":
            bucket["pre"] += 1
    if not by_term:
        raise RuntimeError("Public offerings list is empty; cannot determine default_term.")
    # Prefer the term with the largest full-school pre_schedule coverage, breaking ties by newest term
    best_term = max(
        by_term.keys(),
        key=lambda t: (by_term[t]["pre"], by_term[t]["total"], _term_sort_key(t)),
    )
    return best_term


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


def _assert_payload_clean(
    raw_bytes: bytes,
    label: str,
    *,
    allow_notice_email: bool = False,
    allow_public_urls: bool = False,
) -> None:
    for rule_name, token in _FORBIDDEN_STRICT_UTF8:
        if token in raw_bytes:
            raise RuntimeError(f"Privacy check FAILED ({rule_name}) while generating {label}!")

    url_stripped = _ALLOWED_PUBLIC_URL_RE.sub(b"", raw_bytes) if allow_public_urls else raw_bytes
    if _TOKEN_USERNAME_TITLE in url_stripped:
        raise RuntimeError(f"Privacy check FAILED (author_username_title) while generating {label}!")

    low = url_stripped.lower()
    if allow_notice_email:
        low = low.replace(_ALLOWED_NOTICE_EMAIL, b"")
    if _TOKEN_USERNAME_CI in low:
        raise RuntimeError(f"Privacy check FAILED (local_username_ci) while generating {label}!")

    raw_low = raw_bytes.lower()
    for rule_name, token in _FORBIDDEN_PATH_CI:
        if token in raw_low:
            raise RuntimeError(f"Privacy check FAILED ({rule_name}) while generating {label}!")


def _write_atomic(path: Path, data: bytes) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_name(path.name + ".tmp")
    tmp.write_bytes(data)
    tmp.replace(path)


def _build_web_notice(notice_src: Path) -> bytes:
    """Build 拾课Web/public/notice.json from desktop notice.json with local-storage & GitHub transparency section."""
    if not notice_src.is_file():
        raise FileNotFoundError(f"Notice source file not found: {notice_src}")
    data = json.loads(notice_src.read_text(encoding="utf-8"))
    if not isinstance(data, dict) or not isinstance(data.get("sections"), list):
        raise RuntimeError("Invalid notice.json structure")

    transparency_section: dict[str, Any] = {
        "title": "二、数据本地存储与公开透明说明",
        "class_name": "privacy-note",
        "paragraphs": [
            "本手机/网页版为 100% 纯静态前端应用（无后端服务器、无云端数据库）。您导入的个人成绩单、培养方案、毕业学分要求、正式选定课程与所有选课方案，全部在您自己的手机或电脑浏览器本地解析并保存（IndexedDB / localStorage），不会向任何外部服务器上传任何个人数据；不同设备与不同用户之间的数据完全隔离。",
            {
                "text": "源码与预置公共数据完全公开可查：本项目全部源代码、预置全校公共课表（含最新 262 学期全校预排课表与通识课程库）及零隐私自动审计脚本，均托管在 GitHub 公开仓库 ",
                "link": {
                    "label": _PUBLIC_REPO_URL,
                    "href": _PUBLIC_REPO_URL,
                },
                "suffix": "，欢迎随时公开核查。",
            },
            "数据备份提醒：清除浏览器站点数据、使用无痕模式或更换设备会清空本地保存的个人记录。建议随时在「数据管理」页面点击「导出全量个人快照 (.json)」留存备份，支持跨手机/电脑一键恢复。",
        ],
    }

    source_sections: list[dict[str, Any]] = [
        dict(sec)
        for sec in data["sections"]
        if isinstance(sec, dict)
        and sec.get("class_name") not in ("privacy-note", "transparency-note")
        and "数据本地存储与公开透明说明" not in str(sec.get("title") or "")
    ]

    merged_sections: list[dict[str, Any]] = []
    inserted = False
    for idx, sec in enumerate(source_sections):
        merged_sections.append(sec)
        if idx == 0:
            merged_sections.append(transparency_section)
            inserted = True
    if not inserted:
        merged_sections.insert(0, transparency_section)

    # Cleanly renumber Chinese numeral headings (一、二、三、...) while preserving unnumbered sections (作者的话)
    num_idx = 0
    for sec in merged_sections:
        title = str(sec.get("title") or "")
        if _CN_SECTION_PREFIX_RE.match(title) and num_idx < len(_CN_NUMERALS):
            sec["title"] = _CN_SECTION_PREFIX_RE.sub(f"{_CN_NUMERALS[num_idx]}、", title, count=1)
            num_idx += 1

    web_notice = {
        "title": data.get("title", "使用须知与免责声明"),
        "subtitle": "请在使用前仔细阅读。本工具为纯本地静态网页，所有个人数据仅保存在当前设备浏览器中。",
        "sections": merged_sections,
    }
    return (json.dumps(web_notice, ensure_ascii=False, indent=2) + "\n").encode("utf-8")


def _rebuild_courses_from_offerings(
    offerings: list[dict[str, Any]],
    category_mapping: list[dict[str, str]],
) -> list[dict[str, Any]]:
    courses: list[dict[str, Any]] = []
    courses_by_code: dict[str, dict[str, Any]] = {}
    courses_by_name: dict[str, dict[str, Any]] = {}

    for o in offerings:
        norm_code = _normalize_code(o["course_code"])
        name = _clean_text(o["course_name"])
        credits = _to_float(o["credits"], default=None)
        category_raw = _clean_text(o["category_raw"])
        category_norm = _map_category(category_raw, category_mapping)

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

    return courses


def build_public_catalog(
    source_db: Path,
    *,
    term_262_pre: Path | None = None,
    term_262_ge: Path | None = None,
) -> tuple[dict[str, Any], dict[str, Any], dict[str, Any]]:
    if not source_db.is_file():
        raise FileNotFoundError(f"Source database not found: {source_db}")

    replace_262 = bool(
        (term_262_pre is not None and term_262_pre.is_file())
        or (term_262_ge is not None and term_262_ge.is_file())
    )

    uri = f"file:{source_db.resolve().as_posix()}?mode=ro"
    conn = sqlite3.connect(uri, uri=True)
    conn.row_factory = sqlite3.Row
    try:
        conn.execute("PRAGMA query_only = ON;")

        ph = ",".join("?" for _ in PUBLIC_SOURCES)
        category_mapping = _load_category_mapping(conn)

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

        if replace_262:
            offering_rows = conn.execute(
                f"""
                SELECT id, term, course_code, course_name, credits, category_raw,
                       teacher, class_name, time_raw, location, source, is_online, source_row_id
                FROM offerings
                WHERE source IN ({ph}) AND term != ?
                ORDER BY id
                """,
                (*PUBLIC_SOURCES, TERM_262),
            ).fetchall()
        else:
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

    offerings: list[dict[str, Any]] = []
    max_id = 0

    for r in offering_rows:
        oid = int(r["id"])
        if oid > max_id:
            max_id = oid
        source = _clean_text(r["source"])
        if source not in PUBLIC_SOURCES:
            raise RuntimeError(f"Unexpected non-public offering source: {source!r}")

        raw_code = _clean_text(r["course_code"])
        norm_code = _normalize_code(raw_code)
        src_row_id = _int_or_none(r["source_row_id"])
        row_json_str = raw_row_map.get(src_row_id, "") if src_row_id is not None else ""
        class_name = _clean_text(r["class_name"])
        admin_class = _extract_admin_class(class_name, row_json_str)
        alias_codes = _extract_alias_codes(row_json_str, raw_code or norm_code)

        offerings.append(
            {
                "id": oid,
                "term": _clean_text(r["term"]),
                "course_code": raw_code,
                "course_name": _clean_text(r["course_name"]),
                "credits": _to_float(r["credits"], default=None),
                "category_raw": _clean_text(r["category_raw"]),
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

    import_262_info: dict[str, Any] = {"replaced": replace_262}
    next_id = max_id + 1
    if replace_262:
        if term_262_pre is not None and term_262_pre.is_file():
            pre_offs, next_id, pre_metrics = _parse_262_pre_schedule(
                term_262_pre, term=TERM_262, start_id=next_id
            )
            offerings.extend(pre_offs)
            import_262_info["pre_schedule"] = pre_metrics
        if term_262_ge is not None and term_262_ge.is_file():
            ge_offs, next_id, ge_metrics = _parse_262_general_ed(
                term_262_ge, term=TERM_262, start_id=next_id
            )
            offerings.extend(ge_offs)
            import_262_info["general_education"] = ge_metrics

    courses = _rebuild_courses_from_offerings(offerings, category_mapping)
    terms = sorted({o["term"] for o in offerings if o["term"]}, key=_term_sort_key)
    default_term = _choose_default_public_term(offerings)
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
    return catalog, meta, import_262_info


def _resolve_optional_path(explicit: Path | None, default_candidate: Path) -> Path | None:
    if explicit is not None:
        return explicit if explicit.is_file() else None
    return default_candidate if default_candidate.is_file() else None


def sync_all(
    source_db: Path,
    web_root: Path,
    notice_src: Path,
    *,
    term_262_pre: Path | None = None,
    term_262_ge: Path | None = None,
    max_gzip_kb: float = 900.0,
) -> dict[str, Any]:
    before_sha = _sha256_file(source_db)
    resolved_262_pre = _resolve_optional_path(term_262_pre, DEFAULT_262_PRE)
    resolved_262_ge = _resolve_optional_path(term_262_ge, DEFAULT_262_GE)

    catalog, meta, import_262_info = build_public_catalog(
        source_db,
        term_262_pre=resolved_262_pre,
        term_262_ge=resolved_262_ge,
    )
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

    notice_bytes = _build_web_notice(notice_src)
    json.loads(notice_bytes.decode("utf-8"))
    _assert_payload_clean(
        notice_bytes,
        "notice.json",
        allow_notice_email=True,
        allow_public_urls=True,
    )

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
        "term_262_import": import_262_info,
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
        description="Sync sanitized public course catalog from 拾课v2 DB + 262 full-school files into 拾课Web/public/"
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
    parser.add_argument(
        "--term-262-pre",
        type=Path,
        default=None,
        help="Optional override path to 262 full-school pre-schedule .xls/.xlsx",
    )
    parser.add_argument(
        "--term-262-ge",
        type=Path,
        default=None,
        help="Optional override path to 262 general education .xlsx",
    )
    return parser.parse_args()


def main() -> int:
    args = parse_args()
    summary = sync_all(
        args.source_db,
        args.web_root,
        args.notice_src,
        term_262_pre=args.term_262_pre,
        term_262_ge=args.term_262_ge,
    )
    print(json.dumps(summary, ensure_ascii=False, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
