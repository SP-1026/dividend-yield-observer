from __future__ import annotations

import io
import json
import os
import subprocess
import sys
import time
import urllib.request
from datetime import datetime, timezone
from pathlib import Path

import pandas as pd

ROOT = Path(__file__).resolve().parents[1]
DATA_DIR = ROOT / "backtest" / "data"
DATA_DIR.mkdir(parents=True, exist_ok=True)
GILDATA_TOOL = os.environ.get("GILDATA_TOOL", "gildata_tool.py")
START = "2016-11-22"
END = "2026-11-22"
INDICES = [
    ("000015", "上证红利指数", "A股"),
    ("000151", "上证国有企业红利指数", "A股"),
    ("000821", "沪深300红利指数", "A股"),
    ("000825", "中证中央企业红利指数", "A股"),
    ("000922", "中证红利指数", "A股"),
    ("930740", "沪深300红利低波动指数", "A股"),
    ("930955", "中证红利低波动100指数", "A股"),
    ("H11140", "中证香港红利指数", "港股"),
    ("H30269", "中证红利低波动指数", "A股"),
    ("931132", "中证诚通央企红利指数", "A股"),
    ("931233", "中证港股通央企红利指数", "港股"),
    ("931722", "中证国新港股通央企红利指数", "港股"),
    ("932315", "中证全指红利质量指数", "A股"),
    ("932422", "中证A500红利低波动指数", "A股"),
    ("H30270", "中证红利价值指数", "A股"),
    ("H50040", "上证红利低波动指数", "A股"),
    ("930914", "中证港股通高股息投资指数", "港股"),
    ("932039", "中证国新央企股东回报指数", "A股"),
    ("930839", "中证港股通高股息精选指数", "港股"),
    ("932305", "中证智选高股息策略指数", "A股"),
    ("H30366", "中证高股息策略指数", "A股"),
]


def vendor_code(code: str) -> str:
    return f"{code}.SH" if code in {"000015", "000151"} else f"{code}.CSI"


def run_with_retry(description: str, action, attempts: int = 3):
    last_error = None
    for attempt in range(attempts):
        try:
            return action()
        except Exception as exc:
            last_error = exc
            if attempt + 1 < attempts:
                time.sleep(3 * (attempt + 1))
    raise RuntimeError(f"{description}: {last_error}")


def fetch_yield(code: str, name: str) -> dict:
    raw_path = DATA_DIR / f"{code}_gildata_raw.csv"
    raw_path.unlink(missing_ok=True)
    query = f"查询{name}{vendor_code(code)}在{START}至{END}每个交易日的股息率，返回交易日期和股息率"
    params = json.dumps({"query": query, "file_path": str(raw_path).replace("\\", "/")}, ensure_ascii=False)
    result = subprocess.run(
        [sys.executable, GILDATA_TOOL, "call", "--api-name", "gildata_fin_query", "--params-json", params],
        cwd=ROOT,
        capture_output=True,
        text=True,
        encoding="utf-8",
        errors="replace",
        timeout=180,
    )
    if result.returncode != 0 or not raw_path.exists():
        raise RuntimeError((result.stderr or result.stdout)[-1000:])
    raw = pd.read_csv(raw_path)
    if raw.empty or "table_markdown" not in raw.columns:
        raise RuntimeError("聚源返回缺少 table_markdown")
    markdown = str(raw.iloc[0]["table_markdown"])
    lines = [line for line in markdown.splitlines() if line.startswith("|")]
    if len(lines) < 3:
        raise RuntimeError("聚源返回没有有效股息率数据行")
    header = [item.strip() for item in lines[0].strip("|").split("|")]
    rows = []
    for line in lines[1:]:
        values = [item.strip() for item in line.strip("|").split("|")]
        if values and not set(values[0]) <= {"-"}:
            rows.append(values)
    table = pd.DataFrame(rows, columns=header)
    required = {"截止日期", "股息率(%)", "滚动股息率(%)"}
    if not required.issubset(table.columns):
        raise RuntimeError(f"聚源返回字段不完整: {list(table.columns)}")
    normalized = pd.DataFrame({
        "date": pd.to_datetime(table["截止日期"], errors="coerce"),
        "yield": pd.to_numeric(table["股息率(%)"], errors="coerce"),
        "rolling_yield": pd.to_numeric(table["滚动股息率(%)"], errors="coerce"),
    }).dropna(subset=["date"]).sort_values("date").drop_duplicates("date", keep="last")
    normalized = normalized[(normalized["date"] >= START) & (normalized["date"] <= END)]
    normalized.to_csv(DATA_DIR / f"{code}_yield.csv", index=False, encoding="utf-8-sig")
    return {
        "rows": len(normalized),
        "first": normalized["date"].min().strftime("%Y-%m-%d"),
        "last": normalized["date"].max().strftime("%Y-%m-%d"),
        "rollingMissing": int(normalized["rolling_yield"].isna().sum()),
        "query": query,
        "retrievedAt": str(raw.iloc[0].get("retrieved_at", "")),
        "sourceName": "恒生聚源 Gildata FinQuery（指数价值分析）",
    }


def fetch_price(code: str) -> dict:
    url = (
        "https://www.csindex.com.cn/csindex-home/perf/index-perf?"
        f"indexCode={code}&startDate=20161122&endDate=20261122"
    )
    request = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"})
    with urllib.request.urlopen(request, timeout=40) as response:
        payload = json.load(response)
    rows = payload.get("data") or []
    if not rows:
        raise RuntimeError("中证行情没有数据")
    frame = pd.DataFrame(rows)
    normalized = pd.DataFrame({
        "date": pd.to_datetime(frame["tradeDate"], format="%Y%m%d", errors="coerce"),
        "open": pd.to_numeric(frame["open"], errors="coerce"),
        "high": pd.to_numeric(frame["high"], errors="coerce"),
        "low": pd.to_numeric(frame["low"], errors="coerce"),
        "close": pd.to_numeric(frame["close"], errors="coerce"),
    }).dropna(subset=["date"]).sort_values("date").drop_duplicates("date", keep="last")
    normalized = normalized[(normalized["date"] >= START) & (normalized["date"] <= END)]
    normalized.to_csv(DATA_DIR / f"{code}_price.csv", index=False, encoding="utf-8-sig")
    return {
        "rows": len(normalized),
        "first": normalized["date"].min().strftime("%Y-%m-%d"),
        "last": normalized["date"].max().strftime("%Y-%m-%d"),
        "sourceUrl": url,
    }


def main() -> None:
    metadata = []
    failures = []
    for number, (code, name, market) in enumerate(INDICES, start=1):
        print(f"[{number}/{len(INDICES)}] {code} {name}", flush=True)
        try:
            yield_meta = run_with_retry(f"{code} 股息率", lambda: fetch_yield(code, name))
            price_meta = run_with_retry(f"{code} 行情", lambda: fetch_price(code))
            metadata.append({
                "code": code,
                "name": name,
                "market": market,
                "vendorCode": vendor_code(code),
                "yield": yield_meta,
                "price": price_meta,
            })
            print(
                f"  股息率 {yield_meta['rows']} 行 {yield_meta['first']}~{yield_meta['last']}；"
                f"行情 {price_meta['rows']} 行 {price_meta['first']}~{price_meta['last']}",
                flush=True,
            )
        except Exception as exc:
            failures.append({"code": code, "name": name, "error": str(exc)})
            print(f"  ERROR {exc}", flush=True)
        time.sleep(0.4)
    output = {
        "generatedAt": datetime.now(timezone.utc).isoformat(),
        "requestedStart": START,
        "requestedEnd": END,
        "records": metadata,
        "failures": failures,
    }
    (DATA_DIR / "metadata.json").write_text(json.dumps(output, ensure_ascii=False, indent=2), encoding="utf-8")
    print(f"完成 {len(metadata)}/{len(INDICES)}，失败 {len(failures)}", flush=True)
    if failures:
        raise SystemExit(1)


if __name__ == "__main__":
    main()
