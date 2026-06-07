---
name: stock-race-video
description: Generate Remotion stock-race or stock value comparison videos from local Excel (.xlsx) stock price data. Use when the user provides company stock prices in a spreadsheet and asks for a chart video, “折线奔跑” animation, investment value comparison, stock return video, Remotion preview, or MP4 render based on those prices.
---

# Stock Race Video

## Workflow

1. Confirm any missing user intent before generation:
   - video title
   - investment basis: each company gets the same initial cash, or total cash is split across companies
   - output: Remotion Studio web preview by default, MP4 only if requested
   - optional: portrait/landscape, duration, disclaimer, company code visibility
2. Read `references/input-schema.md` if the Excel shape is unclear or validation fails.
3. Run `scripts/extract_stock_excel.py` first to validate the workbook and inspect inferred company names.
4. Run `scripts/generate_stock_race_project.py` to create a Remotion project from `assets/remotion-stock-race-template`.
5. In the generated project, run `npm i` if dependencies are not installed, then `npm run lint`.
6. Render still frames before finalizing:
   - early frame: only starting dots before race animation begins
   - middle frame: local moving viewport with smooth line and scale movement
   - final frame: full-axis settlement view with final values and returns
7. Start Remotion Studio for preview with `npm run dev -- --port=<available-port>`. Render MP4 only when explicitly requested.

## Scripts

Validate/extract workbook data:

```powershell
python scripts/extract_stock_excel.py "path\to\data.xlsx" --initial-cash 100000 --cash-mode each --output extracted.json
```

Generate a project:

```powershell
python scripts/generate_stock_race_project.py --excel "path\to\data.xlsx" --output-dir "path\to\project" --title "五年前买入两支股票，现在还剩多少钱？" --initial-cash 100000 --cash-mode each
```

For total capital split across companies, use:

```powershell
python scripts/generate_stock_race_project.py --excel "path\to\data.xlsx" --output-dir "path\to\project" --title "..." --cash-mode split --total-cash 100000
```

## Design Defaults

- Use the template’s default portrait composition: `1080x1920`, `30fps`, `1800` frames.
- Show company names without stock codes.
- Use a local moving viewport during the main animation.
- Smooth y-axis scale transitions by interpolating monthly target ranges.
- Draw no line before animation starts; show only the starting dots.
- Keep the hero title lower and more centered: `.hero` uses `left/right: 112px`, `top: 158px`; `h1` uses `font-size: 64px`.
- Place live value labels in a compact two-column legend at the chart's top-left, not on the right edge of the chart. Use `188x54` tags, `16px` series names, and `22px` values.
- Switch to the full timeline and final settlement panel near the end.
- Fade out the month pill before the final settlement panel appears.
- Sort final settlement rows by final value descending.
- Keep source data truthful: do not fabricate daily prices; interpolate only for animation between supplied points.

## Validation Notes

- Require at least two company price columns.
- Limit the default layout to six companies; ask the user to reduce the set for larger workbooks unless they explicitly accept a denser layout.
- Treat empty or non-numeric prices as validation errors.
- If company names cannot be inferred from headers, ask the user for a mapping.
- If Remotion Studio cannot stay running in the current shell environment, provide the exact command and localhost URL for the user to run manually.
