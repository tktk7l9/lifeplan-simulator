"use client";

import { useState } from "react";
import {
  ResponsiveContainer,
  ComposedChart,
  Area,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ReferenceLine,
} from "recharts";
import type { YearlyData } from "@/lib/simulation/types";
import { formatAxis, niceTicks } from "./axis";
import { EVENT_LABEL_FONT_SIZE, placeEventLabels, type PlacedEvent } from "./eventLabels";

export interface ChartAnnotation {
  age: number;
  label: string;
  color?: string;
}

interface Props {
  data: YearlyData[];
  retirementAge: number;
  annotations?: ChartAnnotation[];
  spouseAgeDiff?: number; // spouseAge - mainAge
  currentAge?: number;
}

function formatManYen(value: number): string {
  if (Math.abs(value) >= 10000) {
    return `${(value / 10000).toFixed(1)}億円`;
  }
  return `${Math.round(value).toLocaleString("ja-JP")}万円`;
}

const MARGIN = { right: 40, left: 10, bottom: 4 };
const Y_AXIS_WIDTH = 52;
const LABEL_ROW_HEIGHT = 14;
/** Used until the chart has been measured: the width on a phone */
const NARROW_WIDTH = 300;

/** The name of an event above the plot, with a thin line down to the event's own line */
function EventLabel({ event, viewBox }: { event: PlacedEvent; viewBox?: { x?: number; y?: number } }) {
  const x = viewBox?.x ?? 0;
  const plotTop = viewBox?.y ?? 0;
  const y = plotTop - 4 - event.row * LABEL_ROW_HEIGHT;
  return (
    <g>
      <line x1={x} x2={x} y1={y + 2} y2={plotTop} stroke={event.color} strokeWidth={0.75} opacity={0.6} />
      <text
        x={x} y={y} textAnchor="middle" fill={event.color} fontSize={EVENT_LABEL_FONT_SIZE} fontWeight={600}
        stroke="#fff" strokeWidth={3} paintOrder="stroke"
      >
        {event.label}
      </text>
    </g>
  );
}

interface CustomTooltipProps {
  active?: boolean;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  payload?: readonly any[];
  label?: string | number;
  spouseAgeDiff?: number;
}

function CustomTooltip({ active, payload, label, spouseAgeDiff }: CustomTooltipProps) {
  if (!active || !payload || payload.length === 0 || label == null) return null;
  const numLabel = typeof label === "number" ? label : Number(label);
  const spouseAge = spouseAgeDiff != null ? numLabel + spouseAgeDiff : null;

  const items = payload.filter((p) => p.value != null);

  return (
    <div className="bg-white border border-border rounded-xl shadow-lg p-3 text-sm min-w-[190px]">
      <div className="font-bold text-foreground mb-0.5">{numLabel}歳</div>
      {spouseAge != null && (
        <div className="text-xs text-muted-foreground mb-2">配偶者: {spouseAge}歳</div>
      )}
      <div className="space-y-1">
        {items.map((item) => (
          <div key={item.dataKey} className="flex justify-between gap-3">
            <span style={{ color: item.color }} className="font-medium text-xs">
              {item.name}
            </span>
            <span className={`font-semibold text-xs ${item.value < 0 ? "text-red-700" : ""}`}>
              {formatManYen(item.value)}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

export function AssetChart({ data, retirementAge, annotations = [], spouseAgeDiff }: Props) {
  const chartData = data.map((d) => ({
    age: d.age,
    貯蓄資産: Math.max(0, Math.round(d.savingsAssets)),
    投資資産: Math.max(0, Math.round(d.investmentAssets)),
    総資産: Math.round(d.cumulativeAssets),
  }));

  const totals = chartData.map((d) => d.総資産);
  const ticks = niceTicks(Math.min(0, ...totals), Math.max(...totals));
  const hasNegative = ticks[0] < 0;

  // Labels go above the plot, in as many rows as this width needs to keep them apart
  const [width, setWidth] = useState(NARROW_WIDTH);
  const years = chartData[chartData.length - 1].age - chartData[0].age;
  const plotWidth = width - Y_AXIS_WIDTH - MARGIN.left - MARGIN.right;
  const events = placeEventLabels(
    [
      { age: retirementAge, label: "退職", color: "#b45309" },
      ...annotations.map((a) => ({ ...a, color: a.color ?? "#64748b" })),
    ],
    plotWidth / years,
  );
  const rows = Math.max(...events.map((e) => e.row)) + 1;
  // Upper rows are drawn first: their thin lines then pass behind the labels below
  events.sort((a, b) => b.row - a.row);

  return (
    <div className="w-full h-96">
      <ResponsiveContainer width="100%" height="100%" onResize={setWidth}>
        <ComposedChart
          data={chartData}
          margin={{ ...MARGIN, top: 6 + rows * LABEL_ROW_HEIGHT }}
        >
          <defs>
            <linearGradient id="colorSavings" x1="0" y1="0" x2="0" y2="1">
              <stop offset="5%" stopColor="#f59e0b" stopOpacity={0.30} />
              <stop offset="95%" stopColor="#f59e0b" stopOpacity={0.03} />
            </linearGradient>
            <linearGradient id="colorInvestment" x1="0" y1="0" x2="0" y2="1">
              <stop offset="5%" stopColor="#0d9488" stopOpacity={0.28} />
              <stop offset="95%" stopColor="#0d9488" stopOpacity={0.03} />
            </linearGradient>
          </defs>

          <CartesianGrid strokeDasharray="3 3" stroke="#fde68a" vertical={false} />

          <XAxis
            dataKey="age"
            tickFormatter={(v) => `${v}歳`}
            tick={{ fontSize: 11 }}
            tickLine={false}
            axisLine={{ stroke: "#fde68a" }}
          />
          <YAxis
            domain={[ticks[0], ticks[ticks.length - 1]]}
            ticks={ticks}
            tickFormatter={formatAxis}
            tick={{ fontSize: 11 }}
            tickLine={false}
            axisLine={false}
            width={Y_AXIS_WIDTH}
          />
          <Tooltip
            content={(props) => (
              <CustomTooltip
                {...props}
                spouseAgeDiff={spouseAgeDiff}
              />
            )}
          />
          <Legend
            formatter={(value) => (
              <span className="text-xs font-medium">{value}</span>
            )}
            iconType="circle"
            iconSize={8}
          />

          {/* Zero line when chart goes negative */}
          {hasNegative && (
            <ReferenceLine
              y={0}
              stroke="#94a3b8"
              strokeWidth={1.5}
              strokeDasharray="4 2"
              label={{
                value: "0",
                position: "right",
                fontSize: 10,
                fill: "#94a3b8",
              }}
            />
          )}

          {/* Retirement, family and life events */}
          {events.map((event) => (
            <ReferenceLine
              key={`${event.age}-${event.label}`}
              x={event.age}
              stroke={event.color}
              strokeDasharray="4 3"
              strokeWidth={1.5}
              label={<EventLabel event={event} />}
            />
          ))}

          {/* Stacked areas: positive breakdown */}
          <Area
            type="monotone"
            dataKey="貯蓄資産"
            stackId="1"
            stroke="#d97706"
            strokeWidth={1.5}
            fill="url(#colorSavings)"
            dot={false}
            activeDot={{ r: 4 }}
          />
          <Area
            type="monotone"
            dataKey="投資資産"
            stackId="1"
            stroke="#0d9488"
            strokeWidth={1.5}
            fill="url(#colorInvestment)"
            dot={false}
            activeDot={{ r: 4 }}
          />

          {/* Total asset line — shows true trajectory including negatives */}
          <Line
            type="monotone"
            dataKey="総資産"
            stroke="#1e40af"
            strokeWidth={2.5}
            dot={false}
            activeDot={{ r: 5, fill: "#1e40af" }}
            strokeDasharray={hasNegative ? "none" : "none"}
          />
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  );
}
