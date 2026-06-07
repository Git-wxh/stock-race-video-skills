# Excel Input Schema

Use a wide table. The first column is the date/month. Each following column is one company’s stock price.

Example:

| 日期 | 300308 中际旭创 收盘价(元) | SH600519 贵州茅台 收盘价(元) |
| --- | ---: | ---: |
| 2021年1月 | 52.84 | 2116.18 |
| 2021年2月 | 47.81 | 2122.78 |

Supported date values:

- `2021年1月`
- `2021-01`
- `2021/01`
- Excel date cells

Company name inference:

- Prefer Chinese company names in headers.
- Remove ticker-like tokens and words such as `收盘价`, `close`, `price`, `元`.
- Display company names without ticker codes.
- If a header only contains a ticker, ask the user for a name mapping.

Validation:

- Dates must be ascending.
- Prices must be numeric.
- There must be at least two company columns.
- The default template supports up to six companies before label density becomes risky.
