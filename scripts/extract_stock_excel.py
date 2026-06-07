#!/usr/bin/env python
"""Extract wide-format stock price Excel data for Remotion stock-race videos."""

from __future__ import annotations

import argparse
import datetime as dt
import json
import math
import re
from pathlib import Path
from typing import Any

import openpyxl


DATE_HEADER_RE = re.compile(r"^(日期|date|month|月份|时间)$", re.I)
CHINESE_NAME_RE = re.compile(r"[\u4e00-\u9fff]{2,}")
TICKER_RE = re.compile(r"\b(?:SH|SZ|HK|US)?\d{4,6}\b|^[A-Z]{1,6}(?:\.[A-Z]{1,3})?$", re.I)
NOISE_RE = re.compile(r"(收盘价|收盘|close|price|adj|复权|元|人民币|\(|\)|（|）|/|_)", re.I)


def parse_date(value: Any) -> tuple[str, str] | None:
    if value is None:
        return None
    if isinstance(value, dt.datetime | dt.date):
        return f"{value.year:04d}-{value.month:02d}", f"{value.year}年{value.month}月"

    text = str(value).strip()
    if not text:
        return None

    match = re.match(r"^(\d{4})\s*年\s*(\d{1,2})\s*月", text)
    if match:
        year, month = int(match.group(1)), int(match.group(2))
        return f"{year:04d}-{month:02d}", f"{year}年{month}月"

    match = re.match(r"^(\d{4})[-/.](\d{1,2})(?:[-/.]\d{1,2})?$", text)
    if match:
        year, month = int(match.group(1)), int(match.group(2))
        return f"{year:04d}-{month:02d}", f"{year}年{month}月"

    return None


def to_float(value: Any) -> float | None:
    if value is None:
        return None
    if isinstance(value, bool):
        return None
    if isinstance(value, int | float):
        if math.isnan(float(value)):
            return None
        return float(value)
    text = str(value).strip().replace(",", "")
    if not text:
        return None
    try:
        return float(text)
    except ValueError:
        return None


def infer_company_name(header: Any) -> str:
    text = str(header or "").strip()
    if not text:
        return ""

    chinese_parts = CHINESE_NAME_RE.findall(text)
    if chinese_parts:
        candidates = [part for part in chinese_parts if part not in {"收盘价", "人民币"}]
        if candidates:
            return max(candidates, key=len)

    cleaned = NOISE_RE.sub(" ", text)
    tokens = [token for token in re.split(r"\s+", cleaned.strip()) if token]
    tokens = [token for token in tokens if not TICKER_RE.match(token)]
    return tokens[0] if tokens else text


def load_rows(path: Path, sheet_name: str | None = None) -> list[list[Any]]:
    workbook = openpyxl.load_workbook(path, data_only=True, read_only=True)
    worksheet = workbook[sheet_name] if sheet_name else workbook.worksheets[0]
    # Some generated XLSX files incorrectly declare dimension ref="A1".
    worksheet.reset_dimensions()
    return [list(row) for row in worksheet.iter_rows(values_only=True)]


def find_header_row(rows: list[list[Any]]) -> int:
    for index, row in enumerate(rows[:30]):
        first = str(row[0] or "").strip()
        if DATE_HEADER_RE.match(first):
            return index

    for index, row in enumerate(rows[:-1]):
        if parse_date(row[0]) and sum(to_float(value) is not None for value in row[1:]) >= 2:
            return max(index - 1, 0)

    raise ValueError("Could not find a header row. Expected first column to be date/month.")


def extract_stock_data(
    excel_path: Path,
    initial_cash: float,
    cash_mode: str = "each",
    total_cash: float | None = None,
    sheet_name: str | None = None,
    max_series: int = 6,
) -> dict[str, Any]:
    rows = load_rows(excel_path, sheet_name)
    header_index = find_header_row(rows)
    headers = rows[header_index]
    company_headers = headers[1:]
    company_names = [infer_company_name(header) for header in company_headers]

    if not all(company_names):
        missing = [str(header) for header, name in zip(company_headers, company_names) if not name]
        raise ValueError(f"Could not infer company names from headers: {missing}")

    if len(company_names) < 2:
        raise ValueError("At least two company price columns are required.")

    if len(company_names) > max_series:
        raise ValueError(
            f"Found {len(company_names)} company columns, but this template supports up to {max_series}. "
            "Ask the user to choose fewer companies or increase --max-series after checking layout."
        )

    rows_out: list[dict[str, Any]] = []
    for row_number, row in enumerate(rows[header_index + 1 :], start=header_index + 2):
        parsed_date = parse_date(row[0] if row else None)
        if not parsed_date:
            continue
        date, label = parsed_date
        prices = [to_float(value) for value in row[1 : 1 + len(company_names)]]
        if any(price is None for price in prices):
            raise ValueError(f"Missing or non-numeric price at Excel row {row_number}.")
        rows_out.append({"date": date, "label": label, "prices": prices})

    if len(rows_out) < 2:
        raise ValueError("At least two dated price rows are required.")

    dates = [row["date"] for row in rows_out]
    if dates != sorted(dates):
        raise ValueError("Dates must be sorted ascending.")

    cash_per_series = (
        (total_cash if total_cash is not None else initial_cash) / len(company_names)
        if cash_mode == "split"
        else initial_cash
    )

    series = []
    for company_index, name in enumerate(company_names):
        first_close = rows_out[0]["prices"][company_index]
        if first_close <= 0:
            raise ValueError(f"First price for {name} must be greater than zero.")
        points = []
        for row in rows_out:
            close = row["prices"][company_index]
            value = round(cash_per_series * close / first_close, 2)
            points.append(
                {
                    "date": row["date"],
                    "label": row["label"],
                    "close": close,
                    "value": value,
                    "returnPct": round(value / cash_per_series - 1, 4),
                }
            )
        series.append(
            {
                "id": re.sub(r"[^a-z0-9]+", "-", name.lower()).strip("-") or f"series-{company_index + 1}",
                "name": name,
                "initialCash": round(cash_per_series, 2),
                "points": points,
            }
        )

    return {
        "source": str(excel_path),
        "cashMode": cash_mode,
        "series": series,
        "meta": {
            "startDate": rows_out[0]["date"],
            "endDate": rows_out[-1]["date"],
            "startLabel": rows_out[0]["label"],
            "endLabel": rows_out[-1]["label"],
            "pointCount": len(rows_out),
        },
    }


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("excel", type=Path)
    parser.add_argument("--output", type=Path)
    parser.add_argument("--sheet")
    parser.add_argument("--initial-cash", type=float, default=100000)
    parser.add_argument("--cash-mode", choices=["each", "split"], default="each")
    parser.add_argument("--total-cash", type=float)
    parser.add_argument("--max-series", type=int, default=6)
    args = parser.parse_args()

    data = extract_stock_data(
        args.excel,
        initial_cash=args.initial_cash,
        cash_mode=args.cash_mode,
        total_cash=args.total_cash,
        sheet_name=args.sheet,
        max_series=args.max_series,
    )
    payload = json.dumps(data, ensure_ascii=False, indent=2)
    if args.output:
        args.output.parent.mkdir(parents=True, exist_ok=True)
        args.output.write_text(payload, encoding="utf-8")
    else:
        print(payload)


if __name__ == "__main__":
    main()
