'use client';
import React from 'react';
import Icon from '@/components/ui/AppIcon';
import { PieChart, Pie, Cell, Tooltip, Legend, ResponsiveContainer } from 'recharts';

export interface DeptStats {
  name: string;
  key: string;
  color: string;
  bgColor: string;
  totalActivities: number;
  completed: number;
  pending: number;
  overdue: number;
  kpiScore: number;
  kpiTarget: number;
  trend: 'up' | 'down' | 'stable';
}

export const KPI_STATUS = (pct: number) => {
  if (pct >= 110) return { label: 'Exceeding Target', color: 'text-emerald-700', bg: 'bg-emerald-100', dot: 'bg-emerald-500' };
  if (pct >= 90) return { label: 'On Target', color: 'text-blue-700', bg: 'bg-blue-100', dot: 'bg-blue-500' };
  if (pct >= 70) return { label: 'At Risk', color: 'text-amber-700', bg: 'bg-amber-100', dot: 'bg-amber-500' };
  return { label: 'Below Target', color: 'text-red-700', bg: 'bg-red-100', dot: 'bg-red-500' };
};

interface DepartmentTabProps {
  deptStats: DeptStats[];
  selectedDept: string | null;
  setSelectedDept: (key: string | null) => void;
  teamSizes: Record<string, number>;
  brand: string;
}

// Merged "Department" section (Head of Department + Department). Shows departmental
// information, performance and activity only — individual Head of Department names are not shown.
export default function DepartmentTab({ deptStats, selectedDept, setSelectedDept, teamSizes, brand }: DepartmentTabProps) {
  const dept = selectedDept ? deptStats.find(d => d.key === selectedDept) : null;

  if (dept) {
    const kpiStatus = KPI_STATUS(dept.kpiScore);
    return (
      <div className="space-y-5">
        <button onClick={() => setSelectedDept(null)} className="flex items-center gap-2 text-sm text-primary hover:underline">
          <Icon name="ArrowLeftIcon" size={14} /> Back to all departments
        </button>
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl flex items-center justify-center" style={{ backgroundColor: dept.color + '20' }}>
            <Icon name="BuildingOfficeIcon" size={20} style={{ color: dept.color }} />
          </div>
          <div>
            <h2 className="text-xl font-bold text-foreground">{dept.name}</h2>
            <p className="text-sm text-muted-foreground">{brand} · {teamSizes[dept.key] ?? 0} team members</p>
          </div>
          <span className={`ml-auto px-3 py-1 rounded-full text-xs font-medium ${kpiStatus.bg} ${kpiStatus.color}`}>
            <span className={`inline-block w-1.5 h-1.5 rounded-full ${kpiStatus.dot} mr-1.5`} />
            {kpiStatus.label}
          </span>
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {[
            { label: 'Total Activities', value: dept.totalActivities, color: 'text-foreground' },
            { label: 'Completed', value: dept.completed, color: 'text-emerald-600' },
            { label: 'Pending', value: dept.pending, color: 'text-amber-600' },
            { label: 'Overdue', value: dept.overdue, color: 'text-red-600' },
          ].map(m => (
            <div key={m.label} className="bg-card border border-border rounded-xl p-4">
              <p className="text-xs text-muted-foreground mb-1">{m.label}</p>
              <p className={`text-2xl font-bold ${m.color}`}>{m.value}</p>
            </div>
          ))}
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <div className="bg-card border border-border rounded-xl p-5">
            <h3 className="text-sm font-semibold text-foreground mb-3">KPI Performance</h3>
            <div className="flex items-end gap-3 mb-3">
              <span className="text-4xl font-bold" style={{ color: dept.color }}>{dept.kpiScore}%</span>
              <span className="text-sm text-muted-foreground mb-1">of {dept.kpiTarget}% target</span>
            </div>
            <div className="h-3 bg-muted rounded-full overflow-hidden">
              <div className="h-full rounded-full transition-all duration-700" style={{ width: `${Math.min(100, dept.kpiScore)}%`, backgroundColor: dept.color }} />
            </div>
          </div>

          <div className="bg-card border border-border rounded-xl p-5">
            <h3 className="text-sm font-semibold text-foreground mb-3">Activity Completion</h3>
            {dept.totalActivities === 0 ? (
              <div className="h-[140px] flex items-center justify-center text-sm text-muted-foreground">No activity recorded yet.</div>
            ) : (
              <ResponsiveContainer width="100%" height={140}>
                <PieChart>
                  <Pie
                    data={[
                      { name: 'Completed', value: dept.completed },
                      { name: 'Pending', value: dept.pending },
                      { name: 'Overdue', value: dept.overdue },
                    ]}
                    cx="50%" cy="50%" innerRadius={40} outerRadius={60} paddingAngle={3} dataKey="value"
                  >
                    <Cell fill="#10b981" />
                    <Cell fill="#f59e0b" />
                    <Cell fill="#ef4444" />
                  </Pie>
                  <Tooltip />
                  <Legend iconSize={10} />
                </PieChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <p className="text-sm text-muted-foreground">Click a department to view its performance and activity · {brand}</p>
      <div className="grid grid-cols-1 lg:grid-cols-2 xl:grid-cols-3 gap-5">
        {deptStats.map(d => {
          const kpiStatus = KPI_STATUS(d.kpiScore);
          return (
            <button
              key={d.key}
              onClick={() => setSelectedDept(d.key)}
              className="text-left bg-card border border-border rounded-xl p-5 hover:shadow-md hover:border-primary/30 transition-all group"
            >
              <div className="flex items-start justify-between mb-4">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl flex items-center justify-center" style={{ backgroundColor: d.color + '20' }}>
                    <Icon name="BuildingOfficeIcon" size={18} style={{ color: d.color }} />
                  </div>
                  <div>
                    <h3 className="text-sm font-semibold text-foreground">{d.name}</h3>
                    <p className="text-xs text-muted-foreground">{teamSizes[d.key] ?? 0} team members</p>
                  </div>
                </div>
                <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${kpiStatus.bg} ${kpiStatus.color}`}>{kpiStatus.label}</span>
              </div>

              <div className="grid grid-cols-3 gap-2 mb-4">
                <div className="text-center">
                  <p className="text-lg font-bold text-emerald-600">{d.completed}</p>
                  <p className="text-xs text-muted-foreground">Done</p>
                </div>
                <div className="text-center">
                  <p className="text-lg font-bold text-amber-600">{d.pending}</p>
                  <p className="text-xs text-muted-foreground">Pending</p>
                </div>
                <div className="text-center">
                  <p className="text-lg font-bold text-red-600">{d.overdue}</p>
                  <p className="text-xs text-muted-foreground">Overdue</p>
                </div>
              </div>

              <div>
                <div className="flex justify-between text-xs mb-1">
                  <span className="text-muted-foreground">KPI Achievement</span>
                  <span className="font-semibold" style={{ color: d.color }}>{d.kpiScore}%</span>
                </div>
                <div className="h-2 bg-muted rounded-full overflow-hidden">
                  <div className="h-full rounded-full transition-all duration-500" style={{ width: `${Math.min(100, d.kpiScore)}%`, backgroundColor: d.color }} />
                </div>
              </div>

              <div className="mt-3 flex items-center justify-between">
                <span className="text-xs text-muted-foreground">{d.totalActivities} total activities</span>
                <Icon name="ChevronRightIcon" size={14} className="text-muted-foreground group-hover:text-primary transition-colors" />
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
}
