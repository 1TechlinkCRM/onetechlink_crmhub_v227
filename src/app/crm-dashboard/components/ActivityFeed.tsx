'use client';
import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import Icon from '@/components/ui/AppIcon';
import { crmStore, CRMActivity } from '@/lib/crmStore';
import { fetchAgentActivity, fetchTickets, subscribeToAgentActivity } from '@/lib/supabase/crmService';

function relTime(iso: string): string {
  const diff = Date.now() - new Date(iso).getTime();
  if (!isFinite(diff) || diff < 60000) return 'Just now';
  const mins = Math.floor(diff / 60000);
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  return `${Math.floor(hrs / 24)}d ago`;
}

export default function ActivityFeed() {
  const [activities, setActivities] = useState<CRMActivity[]>([]);
  const [mounted, setMounted] = useState(false);
  const [isAdmin, setIsAdmin] = useState(false);
  const [brand, setBrand] = useState<string>(crmStore.dashboardBrand);

  useEffect(() => {
    setMounted(true);
    setIsAdmin(crmStore.currentUser.role === 'CRM Admin');
    setActivities([...crmStore.activities]);
    const unsub = crmStore.subscribe(() => {
      setActivities([...crmStore.activities]);
      setIsAdmin(crmStore.currentUser.role === 'CRM Admin');
      setBrand(crmStore.dashboardBrand);
    });

    // Live DB activity (ticket/agent actions) merged in as it happens
    let cancelled = false;
    let seq = 0;
    const loadLive = async () => {
      const mine = ++seq;
      const [rows, tickets] = await Promise.all([
        fetchAgentActivity(20, { excludeSessionEvents: true }),
        fetchTickets({}),
      ]);
      if (cancelled || mine !== seq) return;
      // Resolve each activity's brand through its ticket
      const brandByTicketId = new Map<string, string>();
      const brandByTicketNumber = new Map<string, string>();
      (tickets as any[]).forEach((t) => {
        if (t.brand) {
          brandByTicketId.set(t.id, t.brand);
          if (t.ticket_number) brandByTicketNumber.set(t.ticket_number, t.brand);
        }
      });
      const live: CRMActivity[] = rows.map((r) => ({
        id: `db-${r.id}`,
        type: 'ticket' as const,
        message: r.description || `${r.activity_type}${r.ticket_number ? ` · ${r.ticket_number}` : ''}`,
        actor: r.actor_name || 'System',
        time: relTime(r.created_at),
        timestamp: new Date(r.created_at).getTime(),
        icon: 'TicketIcon',
        color: 'text-blue-600',
        bg: 'bg-blue-50',
        brand: ((r.ticket_id && brandByTicketId.get(r.ticket_id)) || (r.ticket_number && brandByTicketNumber.get(r.ticket_number)) || undefined) as CRMActivity['brand'],
      }));
      setActivities(live.length ? live : [...crmStore.activities]);
    };
    loadLive();
    const unsubLive = subscribeToAgentActivity(() => { loadLive(); });
    const tick = setInterval(loadLive, 60000);

    return () => {
      cancelled = true;
      unsub();
      unsubLive();
      clearInterval(tick);
    };
  }, []);

  // Only items that carry a brand can be matched to the selected brand
  const visible = brand === 'All Brands' ? activities : activities.filter((a) => a.brand === brand);
  const displayed = [...visible].sort((a, b) => (b.timestamp || 0) - (a.timestamp || 0)).slice(0, 5);

  return (
    <div className="card p-5">
      <div className="flex items-center justify-between mb-4">
        <h2 className="text-base font-semibold text-foreground">Recent Activity</h2>
        {!isAdmin && (
          <Link href="/activity-log" className="text-xs text-primary font-medium hover:underline">View all</Link>
        )}
      </div>
      <div className="space-y-3">
        {!mounted ? (
          <div className="text-xs text-muted-foreground py-2">Loading activities...</div>
        ) : displayed.length === 0 ? (
          <div className="text-xs text-muted-foreground py-2">No recent activity.</div>
        ) : (
          displayed.map((a) => (
            <div key={a.id} className="flex gap-3 group">
              <div className={`w-7 h-7 rounded-full flex items-center justify-center flex-shrink-0 ${a.bg}`}>
                <Icon name={a.icon as Parameters<typeof Icon>[0]['name']} size={14} className={a.color} />
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-xs text-foreground leading-snug">{a.message}</p>
                <div className="flex items-center gap-2 mt-0.5">
                  <span className="text-xs text-muted-foreground">{a.actor}</span>
                  <span className="w-1 h-1 rounded-full bg-border inline-block" />
                  <span className="text-xs text-muted-foreground">{a.time}</span>
                </div>
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}