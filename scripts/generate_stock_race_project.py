#!/usr/bin/env python
"""Generate a Remotion stock-race project from wide-format Excel price data."""

from __future__ import annotations

import argparse
import json
import shutil
from pathlib import Path

from extract_stock_excel import extract_stock_data

COLORS = ["#22C55E", "#F97316", "#38BDF8", "#E879F9", "#FACC15", "#A78BFA"]


def ts_string(value: str) -> str:
    return json.dumps(value, ensure_ascii=False)


def write_stock_data(project_dir: Path, data: dict, title: str) -> None:
    src_data = project_dir / "src" / "data"
    src_data.mkdir(parents=True, exist_ok=True)
    all_values = [point["value"] for series in data["series"] for point in series["points"]]
    final_values = [
        {
            "id": series["id"],
            "name": series["name"],
            "value": series["points"][-1]["value"],
            "returnPct": series["points"][-1]["returnPct"],
        }
        for series in data["series"]
    ]

    series_payload = []
    for index, series in enumerate(data["series"]):
        series_payload.append(
            {
                **series,
                "color": COLORS[index % len(COLORS)],
            }
        )

    stock_ts = f"""export type StockPoint = {{
  date: string;
  label: string;
  close: number;
  value: number;
  returnPct: number;
}};

export type StockSeries = {{
  id: string;
  name: string;
  color: string;
  initialCash: number;
  points: StockPoint[];
}};

export const stockSeries = {json.dumps(series_payload, ensure_ascii=False, indent=2)} satisfies StockSeries[];

export const chartMeta = {{
  startDate: {ts_string(data["meta"]["startDate"])},
  endDate: {ts_string(data["meta"]["endDate"])},
  startLabel: {ts_string(data["meta"]["startLabel"])},
  endLabel: {ts_string(data["meta"]["endLabel"])},
  pointCount: {data["meta"]["pointCount"]},
  minValue: {min(all_values)},
  maxValue: {max(all_values)},
  finalValues: {json.dumps(final_values, ensure_ascii=False, indent=2)},
}};
"""
    config_ts = f"""import {{chartMeta}} from "./stockData";

export const appConfig = {{
  title: {ts_string(title)},
  dateRangeLabel: `${{chartMeta.startLabel}} - ${{chartMeta.endLabel}}`,
}};
"""
    (src_data / "stockData.ts").write_text(stock_ts, encoding="utf-8")
    (src_data / "appConfig.ts").write_text(config_ts, encoding="utf-8")


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--excel", required=True, type=Path)
    parser.add_argument("--output-dir", required=True, type=Path)
    parser.add_argument("--title", required=True)
    parser.add_argument("--template-dir", type=Path)
    parser.add_argument("--initial-cash", type=float, default=100000)
    parser.add_argument("--cash-mode", choices=["each", "split"], default="each")
    parser.add_argument("--total-cash", type=float)
    parser.add_argument("--sheet")
    parser.add_argument("--max-series", type=int, default=6)
    args = parser.parse_args()

    script_dir = Path(__file__).resolve().parent
    skill_dir = script_dir.parent
    template_dir = args.template_dir or skill_dir / "assets" / "remotion-stock-race-template"
    if not template_dir.exists():
        raise FileNotFoundError(f"Template directory not found: {template_dir}")

    if args.output_dir.exists() and any(args.output_dir.iterdir()):
        raise FileExistsError(f"Output directory already exists and is not empty: {args.output_dir}")

    shutil.copytree(template_dir, args.output_dir, dirs_exist_ok=True)
    data = extract_stock_data(
        args.excel,
        initial_cash=args.initial_cash,
        cash_mode=args.cash_mode,
        total_cash=args.total_cash,
        sheet_name=args.sheet,
        max_series=args.max_series,
    )
    write_stock_data(args.output_dir, data, args.title)
    summary = {
        "projectDir": str(args.output_dir),
        "series": [series["name"] for series in data["series"]],
        "pointCount": data["meta"]["pointCount"],
        "start": data["meta"]["startLabel"],
        "end": data["meta"]["endLabel"],
        "next": [
            "npm i",
            "npm run lint",
            "npm run dev -- --port=3000",
        ],
    }
    print(json.dumps(summary, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
