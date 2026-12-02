'use client';
import React, { useState, useEffect, useCallback, useRef } from 'react';
import Icon from '@/components/ui/AppIcon';
import Link from 'next/link';
import {
  fetchTickets, fetchUserProfiles, subscribeToTicketActivity, subscribeToUserPresence,
  normalizeTicketStatus, ticketResolutionMins, averageMins, formatHoursFromMinutes, TicketRow,
} from '@/lib/supabase/crmService';
import { crmStore } from '@/lib/crmStore';

interface AgentStat {
  id: string;
  name: string;
  role: string;
  resolved: number;
  avgTime: string;
  open: number;
  escalated: number;
}

export default function TopAgentsTable() {
  const [agents, setAgents] = useState<AgentStat[]>([]);
  const [loading, setLoading] = useState(true);
  const [brand, setBrand] = useState<string>(crmStore.dashboardBrand);
  const seqRef = useRef(0);

  const load = useCallback(async () => {
    const seq = ++seqRef.current;
    const brandFilter = brand === 'All Brands' ? undefined : brand;
    const [tickets, profiles] = await Promise.all([fetchTickets(brandFilter ? { brand: brandFilter } : {}), fetchUserProfiles('Customer Support')]);
    if (seq !== seqRef.current) return;
    const rows: AgentStat[] = (profiles as Array<{ id: string; full_name?: string; role?: string }>).map((p) => {
      const mine = (tickets as TicketRow[]).filter((t) => t.assigned_to === p.id);
      const closed = mine.filter((t) => normalizeTicketStatus(t.status) === 'Closed');
      return {
        id: p.id,
        name: p.full_name || 'Unnamed agent',
        role: p.role || 'Customer Support',
        resolved: closed.length,
        avgTime: formatHoursFromMinutes(averageMins(closed.map((t) => ticketResolutionMins(t)))),
        open: mine.filter((t) => normalizeTicketStatus(t.status) === 'Open' || normalizeTicketStatus(t.status) === 'In Progress').length,
        escalated: mine.filter((t) => normalizeTicketStatus(t.status) === 'Escalated').length,
      };
    });
    rows.sort((a, b) => b.resolved - a.resolved || a.open - b.open || a.escalated - b.escalated || a.name.localeCompare(b.name));
    setAgents(rows.slice(0, 5));
    setLoading(false);
  }, [brand]);

  useEffect(() => {
    load();
    const unsubT = subscribeToTicketActivity(() => { load(); });
    const unsubP = subscribeToUserPresence(() => { load(); });
    return () => { unsubT(); unsubP(); };
  }, [load]);

  useEffect(() => {
    const unsub = crmStore.subscribe(() => setBrand(crmStore.dashboardBrand));
    return unsub;
  }, []);

  return (
    <div className="card overflow-hidden">
      <div className="flex items-center justify-between px-5 py-4 border-b border-border">
        <div>
          <h2 className="text-base font-semibold text-foreground">Top 5 Agents</h2>
          <p className="text-xs text-muted-foreground">Live · ranked by tickets resolved · {brand}</p>
        </div>
        <Link href="/agent-performance" className="btn-ghost text-xs gap-1 flex items-center">
          <Icon name="ArrowTopRightOnSquareIcon" size={13} />
          View All
        </Link>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full">
          <thead>
            <tr className="border-b border-border bg-muted/40">
              <th className="table-th">Agent</th>
              <th className="table-th text-right">Resolved</th>
              <th className="table-th text-right">Avg Time</th>
              <th className="table-th text-right">Open</th>
              <th className="table-th text-right">Escalated</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {loading ? (
              <tr><td colSpan={5} className="table-td text-xs text-muted-foreground">Loading agents...</td></tr>
            ) : agents.length === 0 ? (
              <tr><td colSpan={5} className="table-td text-xs text-muted-foreground">No support agents found.</td></tr>
            ) : (
              agents.map((a) => (
                <tr key={a.id} className="hover:bg-muted/40 transition-colors group">
                  <td className="table-td">
                    <div className="flex items-center gap-2.5">
                      <div className="w-7 h-7 rounded-full bg-primary/10 flex items-center justify-center flex-shrink-0">
                        <span className="text-primary text-xs font-bold">
                          {a.name.split(' ').map((n) => n[0]).join('').slice(0, 2)}
                        </span>
                      </div>
                      <div>
                        <p className="text-sm font-medium text-foreground">{a.name}</p>
                        <p className="text-xs text-muted-foreground">{a.role}</p>
                      </div>
                    </div>
                  </td>
                  <td className="table-td text-right">
                    <span className="font-semibold tabular-nums text-foreground">{a.resolved}</span>
                  </td>
                  <td className="table-td text-right">
                    <span className="tabular-nums text-muted-foreground">{a.avgTime}</span>
                  </td>
                  <td className="table-td text-right">
                    <span className="tabular-nums text-foreground">{a.open}</span>
                  </td>
                  <td className="table-td text-right">
                    <span className={`tabular-nums ${a.escalated > 0 ? 'text-red-600 font-semibold' : 'text-muted-foreground'}`}>{a.escalated}</span>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}