#!/usr/bin/env python3
"""Fetch and validate the latest CSI index valuation workbooks."""
from __future__ import annotations

import io
import json
import time
import urllib.request
from datetime import datetime, timezone
from pathlib import Path

import pandas as pd

ROOT = Path(__file__).resolve().parents[1]
OUTPUT = ROOT / "src" / "data" / "seed-data.json"
BASE_URL = (
    "https://oss-ch.csindex.com.cn/static/html/csindex/public/"
    "uploads/file/autofile/indicator/{code}indicator.xls"
)
INDICES = [
    ("000015", "上证红利指数"),
    ("000151", "上证国有企业红利指数"),
    ("000821", "沪深300红利指数"),
    ("000825", "中证中央企业红利指数"),
    ("000922", "中证红利指数"),
    ("930740", "沪深300红利低波动指数"),
    ("930955", "中证红利低波动100指数"),
    ("H11140", "中证香港红利指数"),
    ("H30269", "中证红利低波动指数"),
    ("931132", "中证诚通央企红利指数"),
    ("931233", "中证港股通央企红利指数"),
    ("931722", "中证国新港股通央企红利指数"),
    ("932315", "中证全指红利质量指数"),
    ("932422", "中证A500红利低波动指数"),
    ("H30270", "中证红利价值指数"),
    ("H50040", "上证红利低波动指数"),
    ("930914", "中证港股通高股息投资指数"),
    ("932039", "中证国新央企股东回报指数"),
    ("930839", "中证港股通高股息精选指数"),
    ("932305", "中证智选高股息策略指数"),
    ("H30366", "中证高股息策略指数"),
]


def fetch_one(code: str, expected_name: str) -> dict:
    url = BASE_URL.format(code=code)
    request = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"})
    with urllib.request.urlopen(request, timeout=30) as response:
        payload = response.read()
        last_modified = response.headers.get("Last-Modified")
    frame = pd.read_excel(io.BytesIO(payload))
    frame.columns = [
        "date", "code", "name_full", "name", "name_en_full", "name_en",
        "pe1", "pe2", "dividend_yield1", "dividend_yield2",
    ]
    frame["date"] = pd.to_datetime(frame["date"], format="%Y%m%d", errors="coerce")
    frame = frame.dropna(subset=["date"]).sort_values("date")
    if frame.empty:
        raise ValueError("估值文件没有有效日期行")
    history = []
    for row in frame.itertuples(index=False):
        history.append({
            "date": row.date.strftime("%Y-%m-%d"),
            "dividendYield1": float(row.dividend_yield1) if pd.notna(row.dividend_yield1) else None,
            "dividendYield2": float(row.dividend_yield2) if pd.notna(row.dividend_yield2) else None,
        })
    latest = history[-1]
    return {
        "code": code,
        "name": expected_name,
        "officialName": str(frame.iloc[-1]["name"]),
        "latestDate": latest["date"],
        "dividendYield1": latest["dividendYield1"],
        "dividendYield2": latest["dividendYield2"],
        "history": history,
        "sourceUrl": url,
        "sourceLastModified": last_modified,
    }


def main() -> None:
    records = []
    errors = []
    for code, name in INDICES:
        try:
            record = fetch_one(code, name)
            records.append(record)
            print(
                f"OK {code} {record['officialName']} {record['latestDate']} "
                f"DP1={record['dividendYield1']} DP2={record['dividendYield2']} "
                f"rows={len(record['history'])}"
            )
        except Exception as exc:  # Keep validating the rest of the list.
            errors.append({"code": code, "name": name, "error": str(exc)})
            print(f"ERROR {code} {name}: {exc}")
        time.sleep(0.08)
    result = {
        "generatedAt": datetime.now(timezone.utc).isoformat(),
        "source": "中证指数有限公司官方指数估值文件",
        "records": records,
        "errors": errors,
    }
    if errors:
        print(f"Snapshot preserved: {len(records)} records succeeded, {len(errors)} failed -> {OUTPUT}")
        raise SystemExit(1)
    OUTPUT.write_text(json.dumps(result, ensure_ascii=False, indent=2), encoding="utf-8")
    print(f"Saved {len(records)} records, 0 errors -> {OUTPUT}")


if __name__ == "__main__":
    main()
