'use client';
import React, { useMemo, useState, useEffect } from 'react';
import Icon from '@/components/ui/AppIcon';
import { SocialPostRow } from '@/lib/supabase/crmService';
import { PLATFORM_COLORS, STATUS_COLORS } from '@/lib/socialLimits';

interface ContentCalendarProps {
  posts: SocialPostRow[];
  onOpen: (post: SocialPostRow) => void;
}

function pad(n: number) { return n < 10 ? `0${n}` : `${n}`; }
function dayKey(d: Date) { return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; }

export function postDate(p: SocialPostRow): Date | null {
  const raw = p.scheduled_date || p.published_at || p.deadline || null;
  return raw ? new Date(raw) : null;
}

export default function ContentCalendar({ posts, onOpen }: ContentCalendarProps) {
  const [cursor, setCursor] = useState<Date>(() => new Date(2026, 9, 1));
  const [ready, setReady] = useState(false);

  React.useEffect(() => {
    const now = new Date();
    setCursor(new Date(now.getFullYear(), now.getMonth(), 1));
    setReady(true);
  }, []);

  const { cells, byDay, todayKey } = useMemo(() => {
    const first = new Date(cursor.getFullYear(), cursor.getMonth(), 1);
    const start = new Date(first);
    start.setDate(1 - first.getDay());
    const list: Date[] = [];
    for (let i = 0; i < 42; i++) {
      const d = new Date(start);
      d.setDate(start.getDate() + i);
      list.push(d);
    }
    const map: Record<string, SocialPostRow[]> = {};
    posts.forEach(p => {
      const d = postDate(p);
      if (!d) return;
      const k = dayKey(d);
      (map[k] = map[k] || []).push(p);
    });
    return { cells: list, byDay: map, todayKey: dayKey(new Date()) };
  }, [cursor, posts]);

  const unscheduled = posts.filter(p => !postDate(p));
  const monthLabel = cursor.toLocaleString('en-US', { month: 'long', year: 'numeric' });

  return (
    <div className="p-3">
      <div className="flex items-center justify-between mb-3">
        <div className="flex items-center gap-1">
          <button onClick={() => setCursor(new Date(cursor.getFullYear(), cursor.getMonth() - 1, 1))} className="p-1.5 rounded hover:bg-muted" aria-label="Previous month"><Icon name="ChevronLeftIcon" size={16} /></button>
          <button onClick={() => setCursor(new Date(cursor.getFullYear(), cursor.getMonth() + 1, 1))} className="p-1.5 rounded hover:bg-muted" aria-label="Next month"><Icon name="ChevronRightIcon" size={16} /></button>
          <button onClick={() => { const n = new Date(); setCursor(new Date(n.getFullYear(), n.getMonth(), 1)); }} className="ml-1 px-2 py-1 text-xs rounded border border-border hover:bg-muted">Today</button>
        </div>
        <h3 className="text-sm font-semibold text-foreground">{ready ? monthLabel : ''}</h3>
      </div>

      <div className="overflow-x-auto">
        <div className="min-w-[720px]">
          <div className="grid grid-cols-7 text-xs font-semibold text-muted-foreground border-b border-border">
            {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map(d => <div key={d} className="p-2 text-center">{d}</div>)}
          </div>
          <div className="grid grid-cols-7">
            {cells.map(d => {
              const k = dayKey(d);
              const inMonth = d.getMonth() === cursor.getMonth();
              const items = byDay[k] || [];
              return (
                <div key={k} className={`min-h-[104px] border-b border-r border-border p-1 ${inMonth ? '' : 'bg-muted/30'}`}>
                  <div className={`text-xs mb-1 w-6 h-6 flex items-center justify-center rounded-full ${ready && k === todayKey ? 'bg-primary text-white font-bold' : inMonth ? 'text-foreground' : 'text-muted-foreground'}`}>{d.getDate()}</div>
                  <div className="space-y-1">
                    {items.slice(0, 3).map(p => (
                      <button key={p.id} onClick={() => onOpen(p)} className={`w-full text-left px-1.5 py-1 rounded text-[11px] leading-tight truncate ${STATUS_COLORS[p.status] || 'bg-gray-100 text-gray-700'}`} title={`${p.title || p.content} · ${p.status}`}>
                        <span className="font-semibold">{(p.platforms && p.platforms.length ? p.platforms : [p.platform]).map(x => x.slice(0, 2)).join('/')}</span>{' '}
                        {p.title || p.content.slice(0, 24)}
                      </button>
                    ))}
                    {items.length > 3 && <p className="text-[11px] text-muted-foreground px-1">+{items.length - 3} more</p>}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      <div className="flex flex-wrap gap-2 mt-3">
        {Object.keys(STATUS_COLORS).map(s => <span key={s} className={`badge ${STATUS_COLORS[s]}`}>{s}</span>)}
      </div>

      {unscheduled.length > 0 && (
        <div className="mt-4">
          <p className="text-xs font-semibold text-muted-foreground mb-2">No date set ({unscheduled.length})</p>
          <div className="flex flex-wrap gap-2">
            {unscheduled.slice(0, 12).map(p => (
              <button key={p.id} onClick={() => onOpen(p)} className="flex items-center gap-1.5 px-2 py-1 rounded border border-border text-xs hover:bg-muted">
                <span className={`badge ${PLATFORM_COLORS[(p.platforms && p.platforms[0]) || p.platform] || 'bg-gray-100 text-gray-700'}`}>{(p.platforms && p.platforms[0]) || p.platform}</span>
                <span className="truncate max-w-[160px]">{p.title || p.content.slice(0, 30)}</span>
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
