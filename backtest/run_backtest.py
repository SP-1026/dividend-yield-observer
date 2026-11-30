from __future__ import annotations

import json
from pathlib import Path

import numpy as np
import pandas as pd

ROOT = Path(__file__).resolve().parents[1]
DATA_DIR = ROOT / "backtest" / "data"
OUTPUT_DIR = ROOT / "backtest" / "output"
OUTPUT_DIR.mkdir(parents=True, exist_ok=True)
COST_RATE = 0.0005
BUY_GRID = np.round(np.arange(2.0, 10.0001, 0.25), 2)
SELL_GRID = np.round(np.arange(1.5, 9.5001, 0.25), 2)


def metrics(returns: np.ndarray, equity: np.ndarray, position: np.ndarray, changes: np.ndarray, years: float) -> dict:
    core = returns[:-1] if len(returns) > 1 else returns
    total = float(equity[-1] - 1)
    annual = float(equity[-1] ** (1 / years) - 1) if years > 0 and equity[-1] > 0 else np.nan
    drawdown = 1 - equity / np.maximum.accumulate(equity)
    mdd = float(np.max(drawdown))
    volatility = float(np.std(core, ddof=1) * np.sqrt(252)) if len(core) > 1 and np.std(core, ddof=1) > 0 else 0.0
    sharpe = float(np.mean(core) / np.std(core, ddof=1) * np.sqrt(252)) if volatility > 0 else 0.0
    buys = int(np.sum(changes > 0))
    sells = int(np.sum(changes < 0))
    return {
        "totalReturn": total,
        "annualReturn": annual,
        "maxDrawdown": mdd,
        "volatility": volatility,
        "sharpe": sharpe,
        "calmar": annual / mdd if mdd > 0 else np.nan,
        "buys": buys,
        "sells": sells,
        "roundTrips": sells,
        "exposure": float(np.mean(position)),
    }


def run_pair(frame: pd.DataFrame, buy: float, sell: float, years: float) -> dict:
    yields = frame["rolling_yield"].to_numpy()
    target = np.where(yields > buy, 1, np.where(yields < sell, -1, 0))
    target = pd.Series(target).replace(0, np.nan).ffill().fillna(0).to_numpy(dtype=float)
    position = np.r_[0.0, target[:-1]]
    forward = frame["open"].shift(-1).div(frame["open"]).sub(1).fillna(0).to_numpy()
    changes = np.diff(np.r_[0.0, position])
    returns = position * forward - np.abs(changes) * COST_RATE
    equity = np.cumprod(1 + returns)
    result = metrics(returns, equity, position, changes, years)
    result.update({"buy": buy, "sell": sell})
    return result


def trade_log(frame: pd.DataFrame, buy: float, sell: float, code: str, name: str) -> tuple[pd.DataFrame, pd.DataFrame, float]:
    yields = frame["rolling_yield"].to_numpy()
    target = np.where(yields > buy, 1, np.where(yields < sell, -1, 0))
    target = pd.Series(target).replace(0, np.nan).ffill().fillna(0).to_numpy(dtype=float)
    position = np.r_[0.0, target[:-1]]
    forward = frame["open"].shift(-1).div(frame["open"]).sub(1).fillna(0).to_numpy()
    changes = np.diff(np.r_[0.0, position])
    returns = position * forward - np.abs(changes) * COST_RATE
    equity = np.cumprod(1 + returns)
    benchmark = frame["open"].div(frame["open"].iloc[0]).to_numpy()
    daily = pd.DataFrame({
        "date": frame["date"].to_numpy(),
        "code": code,
        "name": name,
        "open": frame["open"].to_numpy(),
        "close": frame["close"].to_numpy(),
        "rolling_yield": yields,
        "position": position,
        "strategy_daily_return": returns,
        "benchmark_daily_return": forward,
        "strategy_equity": equity,
        "benchmark_equity": benchmark,
        "strategy_drawdown": 1 - equity / np.maximum.accumulate(equity),
    })
    trades = []
    entry_price = None
    for index in np.flatnonzero(changes != 0):
        action = "B" if changes[index] > 0 else "S"
        signal_index = max(0, index - 1)
        execution_price = float(frame["open"].iloc[index])
        round_trip_return = None
        if action == "B":
            entry_price = execution_price
        elif entry_price is not None:
            round_trip_return = execution_price / entry_price - 1 - 2 * COST_RATE
            entry_price = None
        trades.append({
            "code": code,
            "name": name,
            "signalDate": frame["date"].iloc[signal_index].strftime("%Y-%m-%d"),
            "executionDate": frame["date"].iloc[index].strftime("%Y-%m-%d"),
            "action": action,
            "signalYield": float(yields[signal_index]),
            "executionOpen": execution_price,
            "buyThreshold": buy,
            "sellThreshold": sell,
            "roundTripReturn": round_trip_return,
        })
    return daily, pd.DataFrame(trades), float(position[-1])


def main() -> None:
    metadata = json.loads((DATA_DIR / "metadata.json").read_text(encoding="utf-8"))
    if metadata.get("failures"):
        raise RuntimeError(f"数据下载存在失败: {metadata['failures']}")
    summaries = []
    top_rows = []
    yearly_frames = []
    daily_frames = []
    trade_frames = []
    coverage = []
    launch_path = DATA_DIR / "launch_dates.json"
    launch_records = json.loads(launch_path.read_text(encoding="utf-8"))["records"] if launch_path.exists() else []
    launch_map = {item["code"]: pd.Timestamp(item["launchDate"]) for item in launch_records}

    for record in metadata["records"]:
        code = record["code"]
        name = record["name"]
        market = record["market"]
        yields = pd.read_csv(DATA_DIR / f"{code}_yield.csv", parse_dates=["date"])
        prices = pd.read_csv(DATA_DIR / f"{code}_price.csv", parse_dates=["date"])
        frame = prices.merge(yields[["date", "rolling_yield"]], on="date", how="inner")
        frame = frame.dropna(subset=["open", "close", "rolling_yield"]).sort_values("date").reset_index(drop=True)
        frame = frame[(frame["open"] > 0) & (frame["close"] > 0) & (frame["rolling_yield"] > 0)].reset_index(drop=True)
        if len(frame) < 30:
            raise RuntimeError(f"{code} 有效历史数据不足 30 行")
        start = frame["date"].iloc[0]
        end = frame["date"].iloc[-1]
        years = max((end - start).days / 365.25, 1 / 365.25)
        coverage.append({
            "code": code,
            "name": name,
            "market": market,
            "start": start.strftime("%Y-%m-%d"),
            "end": end.strftime("%Y-%m-%d"),
            "years": years,
            "validDays": len(frame),
            "priceDays": record["price"]["rows"],
            "yieldDays": record["yield"]["rows"],
            "yieldMissing": record["yield"]["rollingMissing"],
            "startBasis": "十年窗口起点" if start <= pd.Timestamp("2016-11-23") else "指数可得历史起点",
            "yieldSource": record["yield"]["sourceName"],
            "priceSourceUrl": record["price"]["sourceUrl"],
            "query": record["yield"]["query"],
        })

        results = []
        for buy in BUY_GRID:
            for sell in SELL_GRID:
                if buy - sell < 0.5:
                    continue
                result = run_pair(frame, float(buy), float(sell), years)
                if result["roundTrips"] >= 2 and result["exposure"] >= 0.05:
                    results.append(result)
        relaxed = False
        if not results:
            relaxed = True
            for buy in BUY_GRID:
                for sell in SELL_GRID:
                    if buy - sell < 0.5:
                        continue
                    result = run_pair(frame, float(buy), float(sell), years)
                    if result["roundTrips"] >= 1 and result["exposure"] >= 0.02:
                        results.append(result)
        if not results:
            raise RuntimeError(f"{code} 没有满足最低交易次数的参数组合")
        results.sort(key=lambda item: (
            item["sharpe"],
            item["annualReturn"] if np.isfinite(item["annualReturn"]) else -np.inf,
            -item["maxDrawdown"],
            -item["roundTrips"],
        ), reverse=True)
        best = results[0]
        for rank, item in enumerate(results[:5], start=1):
            top_rows.append({"code": code, "name": name, "rank": rank, **item})

        daily, trades, final_position = trade_log(frame, best["buy"], best["sell"], code, name)
        daily_frames.append(daily)
        trade_frames.append(trades)
        benchmark_equity = daily["benchmark_equity"].to_numpy()
        benchmark_returns = daily["benchmark_daily_return"].to_numpy()
        benchmark = metrics(
            benchmark_returns,
            benchmark_equity,
            np.ones(len(frame)),
            np.zeros(len(frame)),
            years,
        )
        yearly = daily.assign(year=daily["date"].dt.year).groupby("year").agg(
            strategyReturn=("strategy_daily_return", lambda values: float(np.prod(1 + values) - 1)),
            benchmarkReturn=("benchmark_daily_return", lambda values: float(np.prod(1 + values) - 1)),
            tradingDays=("date", "size"),
        ).reset_index()
        yearly.insert(0, "name", name)
        yearly.insert(0, "code", code)
        yearly_frames.append(yearly)
        completed = trades["roundTripReturn"].dropna()
        summaries.append({
            "code": code,
            "name": name,
            "market": market,
            "start": start.strftime("%Y-%m-%d"),
            "end": end.strftime("%Y-%m-%d"),
            "years": years,
            "validDays": len(frame),
            "buy": best["buy"],
            "sell": best["sell"],
            "annualReturn": best["annualReturn"],
            "totalReturn": best["totalReturn"],
            "maxDrawdown": best["maxDrawdown"],
            "volatility": best["volatility"],
            "sharpe": best["sharpe"],
            "calmar": best["calmar"],
            "roundTrips": best["roundTrips"],
            "buys": best["buys"],
            "sells": best["sells"],
            "exposure": best["exposure"],
            "benchmarkAnnualReturn": benchmark["annualReturn"],
            "benchmarkTotalReturn": benchmark["totalReturn"],
            "benchmarkMaxDrawdown": benchmark["maxDrawdown"],
            "benchmarkSharpe": benchmark["sharpe"],
            "excessAnnualReturn": best["annualReturn"] - benchmark["annualReturn"],
            "roundTripWinRate": float((completed > 0).mean()) if len(completed) else np.nan,
            "latestYield": float(frame["rolling_yield"].iloc[-1]),
            "latestPosition": "持有指数" if final_position > 0 else "空仓",
            "latestYieldDate": end.strftime("%Y-%m-%d"),
            "relaxedTradeRule": relaxed,
            "gridBoundary": best["buy"] in {BUY_GRID[0], BUY_GRID[-1]} or best["sell"] in {SELL_GRID[0], SELL_GRID[-1]},
        })
        print(
            f"{code} {name}: {start.date()}~{end.date()}，B>{best['buy']:.2f}% / S<{best['sell']:.2f}%，"
            f"年化 {best['annualReturn']:.2%}，回撤 {best['maxDrawdown']:.2%}，夏普 {best['sharpe']:.2f}",
            flush=True,
        )

    summary = pd.DataFrame(summaries)
    summary.to_csv(OUTPUT_DIR / "summary.csv", index=False, encoding="utf-8-sig")
    pd.DataFrame(top_rows).to_csv(OUTPUT_DIR / "top_parameters.csv", index=False, encoding="utf-8-sig")
    pd.concat(yearly_frames, ignore_index=True).to_csv(OUTPUT_DIR / "yearly_returns.csv", index=False, encoding="utf-8-sig")
    pd.concat(trade_frames, ignore_index=True).to_csv(OUTPUT_DIR / "trades.csv", index=False, encoding="utf-8-sig")
    pd.DataFrame(coverage).to_csv(OUTPUT_DIR / "coverage.csv", index=False, encoding="utf-8-sig")
    pd.concat(daily_frames, ignore_index=True).to_csv(OUTPUT_DIR / "daily_curves.csv", index=False, encoding="utf-8-sig")
    (OUTPUT_DIR / "assumptions.json").write_text(json.dumps({
        "yieldMetric": "恒生聚源滚动股息率（TTM，%）",
        "priceMetric": "中证指数官方价格指数（开盘、收盘点位）",
        "execution": "收盘后生成信号，下一交易日开盘执行",
        "costRateOneWay": COST_RATE,
        "buyGrid": [float(BUY_GRID[0]), float(BUY_GRID[-1]), 0.25],
        "sellGrid": [float(SELL_GRID[0]), float(SELL_GRID[-1]), 0.25],
        "minimumGap": 0.5,
        "minimumRoundTrips": 2,
        "minimumExposure": 0.05,
        "objective": "全样本夏普比率最大；依次比较年化收益、最大回撤、交易次数",
    }, ensure_ascii=False, indent=2), encoding="utf-8")
    print(f"Saved {len(summary)} optimized strategies -> {OUTPUT_DIR}", flush=True)


if __name__ == "__main__":
    main()
