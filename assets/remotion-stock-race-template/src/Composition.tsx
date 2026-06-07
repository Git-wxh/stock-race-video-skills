import {
  AbsoluteFill,
  interpolate,
  spring,
  useCurrentFrame,
  useVideoConfig,
} from "remotion";
import {appConfig} from "./data/appConfig";
import {chartMeta, stockSeries, type StockPoint} from "./data/stockData";

const chart = {
  left: 126,
  top: 320,
  width: 850,
  height: 1020,
};

const years = ["2021", "2022", "2023", "2024", "2025", "2026"];
const minChartValue = 0;
const raceStart = 120;
const raceEnd = 1560;
const resultStart = 1560;
const localWindowLength = 15;
const localWindowLag = 13;
const maxChartValue = Math.ceil((chartMeta.maxValue * 1.12) / 100000) * 100000;
const tickStep = Math.max(100000, Math.ceil(maxChartValue / 5 / 100000) * 100000);
const yTicks = Array.from({length: 6}, (_, index) => index * tickStep);

type Viewport = {
  minIndex: number;
  maxIndex: number;
  minValue: number;
  maxValue: number;
};

const formatWan = (value: number) => `${(value / 10000).toFixed(value >= 1000000 ? 0 : 1)}万`;
const formatMoney = (value: number) => `${(value / 10000).toFixed(1)}万元`;
const formatPct = (value: number) => `${value >= 0 ? "+" : ""}${(value * 100).toFixed(1)}%`;

const clamp = (value: number, min: number, max: number) =>
  Math.min(Math.max(value, min), max);

const lerp = (from: number, to: number, progress: number) =>
  from + (to - from) * progress;

const smooth = (value: number) => value * value * (3 - 2 * value);

const getLocalWindowMaxValue = (index: number) => {
  const localMinIndex = clamp(index - localWindowLag, 0, chartMeta.pointCount - localWindowLength - 1);
  const localMaxIndex = localMinIndex + localWindowLength;
  const sampleStart = Math.max(0, Math.floor(localMinIndex));
  const sampleEnd = Math.min(chartMeta.pointCount - 1, Math.ceil(localMaxIndex));
  const visibleValues = stockSeries.flatMap((series) =>
    series.points.slice(sampleStart, sampleEnd + 1).map((point) => point.value),
  );

  return Math.max(180000, Math.max(...visibleValues) * 1.32);
};

const getInterpolatedPoint = (points: StockPoint[], progress: number) => {
  const capped = clamp(progress, 0, 1);
  const scaled = capped * (points.length - 1);
  const index = Math.min(Math.floor(scaled), points.length - 2);
  const nextIndex = Math.min(index + 1, points.length - 1);
  const local = smooth(scaled - index);
  const current = points[index];
  const next = points[nextIndex];
  const value = lerp(current.value, next.value, local);
  return {
    date: next.label,
    value,
    index: scaled,
  };
};

const getViewport = (currentIndex: number, fullViewProgress: number): Viewport => {
  const localMinIndex = clamp(currentIndex - localWindowLag, 0, chartMeta.pointCount - localWindowLength - 1);
  const localMaxIndex = localMinIndex + localWindowLength;
  const floorIndex = Math.min(Math.floor(currentIndex), chartMeta.pointCount - 1);
  const nextIndex = Math.min(floorIndex + 1, chartMeta.pointCount - 1);
  const localProgress = smooth(currentIndex - floorIndex);
  const localMaxValue = lerp(
    getLocalWindowMaxValue(floorIndex),
    getLocalWindowMaxValue(nextIndex),
    localProgress,
  );

  return {
    minIndex: lerp(localMinIndex, 0, fullViewProgress),
    maxIndex: lerp(localMaxIndex, chartMeta.pointCount - 1, fullViewProgress),
    minValue: minChartValue,
    maxValue: lerp(localMaxValue, maxChartValue, fullViewProgress),
  };
};

const getX = (index: number, viewport: Viewport) =>
  chart.left + ((index - viewport.minIndex) / (viewport.maxIndex - viewport.minIndex)) * chart.width;

const getY = (value: number, viewport: Viewport) =>
  chart.top +
  chart.height -
  ((value - viewport.minValue) / (viewport.maxValue - viewport.minValue)) * chart.height;

const buildPath = (points: StockPoint[], progress: number, viewport: Viewport) => {
  const visible = clamp(progress * (points.length - 1), 0, points.length - 1);
  const path: string[] = [];
  const floor = Math.floor(visible);
  const startIndex = Math.max(0, Math.min(Math.floor(viewport.minIndex) - 1, floor));

  path.push(
    `M ${getX(startIndex, viewport).toFixed(2)} ${getY(points[startIndex].value, viewport).toFixed(2)}`,
  );

  for (let index = startIndex + 1; index <= floor; index++) {
    path.push(`L ${getX(index, viewport).toFixed(2)} ${getY(points[index].value, viewport).toFixed(2)}`);
  }

  if (visible > floor && floor < points.length - 1) {
    const local = smooth(visible - floor);
    const value = lerp(points[floor].value, points[floor + 1].value, local);
    path.push(`L ${getX(visible, viewport).toFixed(2)} ${getY(value, viewport).toFixed(2)}`);
  }

  return path.join(" ");
};

const isFlatAtCurrentPoint = (points: StockPoint[], currentIndex: number, currentValue: number) => {
  const firstValue = points[0].value;
  const lastWholeIndex = Math.min(Math.floor(currentIndex), points.length - 1);

  return (
    Math.abs(currentValue - firstValue) < 0.01 &&
    points.slice(0, lastWholeIndex + 1).every((point) => Math.abs(point.value - firstValue) < 0.01)
  );
};

export const StockRaceVideo = () => {
  const frame = useCurrentFrame();
  const {fps} = useVideoConfig();
  const intro = spring({frame, fps, config: {damping: 22, stiffness: 85}});
  const raceProgress = interpolate(frame, [raceStart, raceEnd], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  const resultProgress = spring({
    frame: frame - resultStart,
    fps,
    config: {damping: 24, stiffness: 95},
  });
  const fullViewProgress = interpolate(frame, [resultStart - 90, resultStart + 45], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  const fullAxisOpacity = interpolate(fullViewProgress, [0.15, 1], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  const currentIndex = raceProgress * (chartMeta.pointCount - 1);
  const viewport = getViewport(currentIndex, fullViewProgress);
  const currentMonth =
    stockSeries[0].points[Math.min(Math.round(raceProgress * (chartMeta.pointCount - 1)), chartMeta.pointCount - 1)]
      .label;
  const sortedFinalValues = [...chartMeta.finalValues].sort((a, b) => b.value - a.value);

  return (
    <AbsoluteFill className="video">
      <div className="backgroundGrid" />
      <header className="hero" style={{opacity: intro}}>
        <h1>{appConfig.title}</h1>
        <div className="dateRange">
          {appConfig.dateRangeLabel}
        </div>
      </header>

      <section className="chartShell">
        <svg className="chartSvg" viewBox="0 0 1080 1480">
          <defs>
            <filter id="lineGlow" x="-30%" y="-30%" width="160%" height="160%">
              <feGaussianBlur stdDeviation="7" result="blur" />
              <feMerge>
                <feMergeNode in="blur" />
                <feMergeNode in="SourceGraphic" />
              </feMerge>
            </filter>
            <clipPath id="chartClip">
              <rect x={chart.left} y={chart.top} width={chart.width} height={chart.height} rx="20" />
            </clipPath>
          </defs>

          <rect
            className="focusPanel"
            x={chart.left}
            y={chart.top}
            width={chart.width}
            height={chart.height}
            rx="20"
          />

          {[0.25, 0.5, 0.75].map((ratio) => {
            const y = chart.top + chart.height * ratio;
            return (
              <line
                key={ratio}
                className="gridLine"
                x1={chart.left}
                x2={chart.left + chart.width}
                y1={y}
                y2={y}
              />
            );
          })}

          {yTicks.map((tick) => {
            const y = getY(tick, viewport);
            return (
              <g key={tick} opacity={fullAxisOpacity}>
                <line className="gridLine" x1={chart.left} x2={chart.left + chart.width} y1={y} y2={y} />
                <text className="axisText" x={chart.left - 28} y={y + 9} textAnchor="end">
                  {formatWan(tick)}
                </text>
              </g>
            );
          })}

          {years.map((year) => {
            const index = stockSeries[0].points.findIndex((point) => point.date.startsWith(year));
            const x = getX(index < 0 ? chartMeta.pointCount - 1 : index, viewport);
            return (
              <g key={year} opacity={fullAxisOpacity}>
                <line className="yearLine" x1={x} x2={x} y1={chart.top} y2={chart.top + chart.height} />
                <text className="axisText" x={x} y={chart.top + chart.height + 54} textAnchor="middle">
                  {year}
                </text>
              </g>
            );
          })}

          <line
            className="axisLine"
            x1={chart.left}
            x2={chart.left}
            y1={chart.top}
            y2={chart.top + chart.height}
            opacity={fullAxisOpacity}
          />
          <line
            className="axisLine"
            x1={chart.left}
            x2={chart.left + chart.width}
            y1={chart.top + chart.height}
            y2={chart.top + chart.height}
            opacity={fullAxisOpacity}
          />

          <g clipPath="url(#chartClip)">
            {stockSeries.map((series) => (
              <path
                key={series.id}
                d={buildPath(series.points, raceProgress, viewport)}
                fill="none"
                stroke={series.color}
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={9}
                filter="url(#lineGlow)"
              />
            ))}
            {stockSeries.map((series) => {
              const current = getInterpolatedPoint(series.points, raceProgress);
              if (!isFlatAtCurrentPoint(series.points, current.index, current.value)) {
                return null;
              }

              const y = getY(current.value, viewport);
              return (
                <line
                  key={`${series.id}-flat`}
                  x1={chart.left}
                  x2={getX(current.index, viewport)}
                  y1={y}
                  y2={y}
                  stroke={series.color}
                  strokeLinecap="round"
                  strokeWidth={9}
                />
              );
            })}
          </g>

          {stockSeries.map((series, seriesIndex) => {
            const current = getInterpolatedPoint(series.points, raceProgress);
            const x = getX(current.index, viewport);
            const y = getY(current.value, viewport);
            const tagX = chart.left + 26 + (seriesIndex % 2) * 210;
            const tagY = chart.top + 26 + Math.floor(seriesIndex / 2) * 62;
            return (
              <g key={series.id}>
                <circle cx={x} cy={y} r={15} fill={series.color} />
                <circle cx={x} cy={y} r={28} fill={series.color} opacity={0.14} />
                <g transform={`translate(${tagX} ${tagY})`} opacity={1 - fullAxisOpacity}>
                  <rect className="tagBg" width="188" height="54" rx="9" />
                  <text className="tagName" x="12" y="21" fill={series.color}>
                    {series.name}
                  </text>
                  <text className="tagValue" x="12" y="44">
                    {formatMoney(current.value)}
                  </text>
                </g>
              </g>
            );
          })}
        </svg>

        <div
          className="monthPill"
          style={{
            opacity: interpolate(frame, [resultStart - 80, resultStart - 20], [1, 0], {
              extrapolateLeft: "clamp",
              extrapolateRight: "clamp",
            }),
          }}
        >
          {currentMonth}
        </div>
      </section>

      <section
        className="resultPanel"
        style={{
          opacity: interpolate(frame, [resultStart - 30, resultStart + 35], [0, 1], {
            extrapolateLeft: "clamp",
            extrapolateRight: "clamp",
          }),
          transform: `translateY(${interpolate(resultProgress, [0, 1], [64, 0])}px)`,
        }}
      >
        <div className="resultTitle">最终结果</div>
        <div className="resultRows">
          {sortedFinalValues.map((result) => (
            <div className="resultRow" key={result.id}>
              <div>
                <div className="resultCode">{result.name}</div>
              </div>
              <div className="resultNumbers">
                <div>{formatMoney(result.value)}</div>
                <span className={result.returnPct >= 0 ? "positive" : "negative"}>
                  {formatPct(result.returnPct)}
                </span>
              </div>
            </div>
          ))}
        </div>
        <div className="disclaimer">仅按月末收盘价测算，不含分红、复权、手续费和税费。</div>
      </section>
    </AbsoluteFill>
  );
};
