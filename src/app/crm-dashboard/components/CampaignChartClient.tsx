'use client';
import React from 'react';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  TooltipProps,
} from 'recharts';

interface CampaignDataPoint {
  name: string;
  openRate: number;
  clickRate: number;
  sent: number;
}

function CustomTooltip({ active, payload, label }: TooltipProps<number, string>) {
  if (!active || !payload || !payload.length) return null;
  return (
    <div className="bg-card border border-border rounded-lg shadow-modal p-3 text-xs">
      <p className="font-semibold text-foreground mb-2 max-w-[140px] truncate">{label}</p>
      {payload.map((entry) => (
        <div key={`ctt-${entry.name}`} className="flex items-center justify-between gap-4 mb-1">
          <span className="flex items-center gap-1.5 text-muted-foreground capitalize">
            <span className="w-2 h-2 rounded-full inline-block" style={{ backgroundColor: entry.color }} />
            {entry.name === 'openRate' ? 'Open Rate' : 'Click Rate'}
          </span>
          <span className="font-semibold text-foreground tabular-nums">{entry.value}%</span>
        </div>
      ))}
    </div>
  );
}

export default function CampaignChartClient({ data }: { data: CampaignDataPoint[] }) {
  const shortened = (data ?? []).map((d) => ({ ...d, shortName: (d.name ?? '').split(' ')[0] }));
  return (
    <ResponsiveContainer width="100%" height={220}>
      <BarChart data={shortened} margin={{ top: 4, right: 4, bottom: 0, left: -16 }} barGap={2}>
        <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" vertical={false} />
        <XAxis
          dataKey="shortName"
          tick={{ fontSize: 10, fill: 'var(--muted-foreground)' }}
          axisLine={false}
          tickLine={false}
        />
        <YAxis
          tick={{ fontSize: 10, fill: 'var(--muted-foreground)' }}
          axisLine={false}
          tickLine={false}
          unit="%"
        />
        <Tooltip content={<CustomTooltip />} />
        <Bar dataKey="openRate" fill="var(--primary)" radius={[3, 3, 0, 0]} maxBarSize={18} />
        <Bar dataKey="clickRate" fill="var(--accent)" radius={[3, 3, 0, 0]} maxBarSize={18} />
      </BarChart>
    </ResponsiveContainer>
  );
}