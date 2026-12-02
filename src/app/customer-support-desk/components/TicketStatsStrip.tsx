'use client';
import React, { useState, useEffect, useCallback, useRef } from 'react';
import Icon from '@/components/ui/AppIcon';
import { fetchTickets, subscribeToTicketActivity, computeTicketStats, formatHoursFromMinutes, isTicketSlaBreached, computeLast24hResponse } from '@/lib/supabase/crmService';
import { crmStore } from '@/lib/crmStore';

interface StatItem {
  id: string;
  label: string;
  value: string | number;
  icon: string;
  color: string;
  bg: string;
  sub?: string;
}

function buildStats(
  brandTickets: Awaited<ReturnType<typeof fetchTickets>>,
  allTickets: Awaited<ReturnType<typeof fetchTickets>>,
  brandView?: string,
  agentOnly = false,
): StatItem[] {
  const c = computeTicketStats(brandTickets);
  const all = computeTicketStats(allTickets);
  const avgFrt = computeLast24hResponse(brandTickets as any[]).avgResponseMins;
  const now = Date.now();
  const breachedCount = brandTickets.filter(t => isTicketSlaBreached(t as any, now)).length;
  const sla = brandTickets.length
    ? `${Math.round(((brandTickets.length - breachedCount) / brandTickets.length) * 100)}%`
    : '—';
  return [
    { id: 'stat-total', label: agentOnly ? 'My Assigned Tickets' : 'Total Tickets', value: c.total, sub: !agentOnly && brandView && all.total !== c.total ? `${all.total} all brands` : undefined, icon: 'TicketIcon', color: 'text-slate-700', bg: 'bg-slate-50 border-slate-200' },
    { id: 'stat-open', label: 'Open', value: c.open, icon: 'InboxIcon', color: 'text-blue-600', bg: 'bg-blue-50 border-blue-200' },
    { id: 'stat-inprogress', label: 'In Progress', value: c.inProgress, icon: 'ArrowPathIcon', color: 'text-amber-600', bg: 'bg-amber-50 border-amber-200' },
    { id: 'stat-escalated', label: 'Escalated', value: c.escalated, icon: 'ArrowUpCircleIcon', color: 'text-red-600', bg: 'bg-red-50 border-red-200' },
    { id: 'stat-resolved', label: 'Closed', value: c.closed, icon: 'CheckCircleIcon', color: 'text-green-600', bg: 'bg-green-50 border-green-200' },
    { id: 'stat-avg-response', label: 'Avg First Response (24h)', value: formatHoursFromMinutes(avgFrt), icon: 'ClockIcon', color: 'text-purple-600', bg: 'bg-purple-50 border-purple-200' },
    { id: 'stat-sla', label: 'SLA Compliance', value: sla, sub: breachedCount > 0 ? `${breachedCount} breached` : undefined, icon: 'ShieldCheckIcon', color: breachedCount > 0 ? 'text-red-600' : 'text-green-600', bg: breachedCount > 0 ? 'bg-red-50 border-red-200' : 'bg-green-50 border-green-200' },
  ];
}

export default function TicketStatsStrip({ brandView }: { brandView?: '1Tech Academy' | 'Qwikkie' }) {
  const [stats, setStats] = useState<StatItem[]>([
    { id: 'stat-total', label: 'Total Tickets', value: '…', icon: 'TicketIcon', color: 'text-slate-700', bg: 'bg-slate-50 border-slate-200' },
    { id: 'stat-open', label: 'Open', value: '…', icon: 'InboxIcon', color: 'text-blue-600', bg: 'bg-blue-50 border-blue-200' },
    { id: 'stat-inprogress', label: 'In Progress', value: '…', icon: 'ArrowPathIcon', color: 'text-amber-600', bg: 'bg-amber-50 border-amber-200' },
    { id: 'stat-escalated', label: 'Escalated', value: '…', icon: 'ArrowUpCircleIcon', color: 'text-red-600', bg: 'bg-red-50 border-red-200' },
    { id: 'stat-resolved', label: 'Closed', value: '…', icon: 'CheckCircleIcon', color: 'text-green-600', bg: 'bg-green-50 border-green-200' },
    { id: 'stat-avg-response', label: 'Avg First Response (24h)', value: '…', icon: 'ClockIcon', color: 'text-purple-600', bg: 'bg-purple-50 border-purple-200' },
    { id: 'stat-sla', label: 'SLA Compliance', value: '…', icon: 'ShieldCheckIcon', color: 'text-green-600', bg: 'bg-green-50 border-green-200' },
  ]);

  const fetchSeqRef = useRef(0);

  const loadStats = useCallback(async () => {
    const seq = ++fetchSeqRef.current;
    const isAgent = crmStore.currentUser.role === 'Customer Support';
    let myId: string | null = null;
    if (isAgent) {
      const { createClient } = await import('@/lib/supabase/client');
      const { data } = await createClient().auth.getUser();
      myId = data.user?.id || null;
    }
    const [brandTicketsRaw, allTicketsRaw] = await Promise.all([
      fetchTickets({ brand: brandView }),
      fetchTickets({}),
    ]);
    // Ignore stale responses so older data never overwrites newer data
    if (seq !== fetchSeqRef.current) return;
    const myName = (crmStore.currentUser.name || '').trim().toLowerCase();
    const mine = (t: any) =>
      !!t.assigned_to && ((myId && t.assigned_to === myId) ||
        (!!myName && (t.assigned_to_profile?.full_name || '').trim().toLowerCase() === myName));
    const brandTickets = isAgent ? brandTicketsRaw.filter(mine) : brandTicketsRaw;
    const allTickets = isAgent ? allTicketsRaw.filter(mine) : allTicketsRaw;
    setStats(buildStats(brandTickets, allTickets, brandView, isAgent));
  }, [brandView]);

  useEffect(() => {
    loadStats();
    const unsub = subscribeToTicketActivity(() => { loadStats(); });
    return unsub;
  }, [loadStats]);

  return (
    <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-7 gap-3">
      {stats.map((s) => (
        <div key={s.id} className={`card border ${s.bg} px-4 py-3 flex items-center gap-3`}>
          <div className="w-8 h-8 rounded-lg bg-white/70 flex items-center justify-center flex-shrink-0">
            <Icon name={s.icon as Parameters<typeof Icon>[0]['name']} size={16} className={s.color} />
          </div>
          <div>
            <p className="text-xs font-medium text-muted-foreground leading-none mb-1">{s.label}</p>
            <p className={`text-lg font-bold tabular-nums leading-none ${s.color}`}>{s.value}</p>
            {s.sub && <p className="text-[10px] text-muted-foreground mt-1">{s.sub}</p>}
          </div>
        </div>
      ))}
    </div>
  );
}