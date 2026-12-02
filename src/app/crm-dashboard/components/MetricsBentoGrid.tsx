'use client';
import React, { useState, useEffect, useCallback, useRef } from 'react';
import Link from 'next/link';
import Icon from '@/components/ui/AppIcon';
import { crmStore } from '@/lib/crmStore';
import { createClient } from '@/lib/supabase/client';
import {
  fetchTickets, subscribeToTickets, computeTicketStats, formatHoursFromMinutes,
  computeTicketTimeMetrics, normalizeTicketStatus, fetchCampaigns, fetchVendors, fetchContacts,
  countSystemActivities,
} from '@/lib/supabase/crmService';

interface MetricCard {
  id: string;
  label: string;
  value: string;
  subValue?: string;
  trend?: string;
  icon: string;
  variant: 'default' | 'alert' | 'warning' | 'positive' | 'info';
  href?: string;
}

interface LiveData {
  totalTickets: number;
  openTickets: number;
  slaBreach: number;
  avgResolution: string;
  csat: number | null;
  csatResponses: number;
  totalActions: number;
}

const EMPTY_LIVE: LiveData = {
  totalTickets: 0, openTickets: 0, slaBreach: 0, avgResolution: '—',
  csat: null, csatResponses: 0, totalActions: 0,
};

function csatValue(live: LiveData): { value: string; sub: string } {
  return live.csat === null
    ? { value: '—', sub: 'no survey responses yet' }
    : { value: live.csat.toFixed(1), sub: `out of 5.0 · ${live.csatResponses} responses` };
}

function buildCards(brand: string, live: LiveData): MetricCard[] {
  const csat = csatValue(live);
  const csatCard: MetricCard = { id: 'metric-csat', label: 'CSAT Score', value: csat.value, subValue: csat.sub, trend: brand, icon: 'StarIcon', variant: 'positive' };
  const resolutionCard: MetricCard = { id: 'metric-resolution', label: 'Avg Resolution Time', value: live.avgResolution, subValue: 'hours (24h)', trend: brand, icon: 'ClockIcon', variant: 'positive' };

  if (brand === 'All Brands') {
    return [
      csatCard,
      resolutionCard,
      { id: 'metric-actions', label: 'Total Actions Carried Out', value: String(live.totalActions), subValue: 'across all brands', trend: 'All Brands', icon: 'BoltIcon', variant: 'info' },
    ];
  }

  if (brand === '1Tech Academy') {
    return [
      { id: 'metric-all-tickets', label: 'All Tickets', value: String(live.totalTickets), subValue: `${live.openTickets} active`, trend: brand, icon: 'TicketIcon', variant: 'alert', href: '/customer-support-desk' },
      csatCard,
      { id: 'metric-sla-breach', label: 'SLA Breach', value: String(live.slaBreach), subValue: 'tickets past SLA', trend: brand, icon: 'ExclamationTriangleIcon', variant: 'warning' },
      resolutionCard,
    ];
  }

  if (brand === 'Qwikkie') {
    return [
      { id: 'metric-opened-tickets', label: 'Tickets Opened', value: String(live.totalTickets), subValue: `${live.openTickets} active`, trend: brand, icon: 'TicketIcon', variant: 'alert', href: '/customer-support-desk' },
      csatCard,
      { id: 'metric-sla-breach', label: 'SLA Breach', value: String(live.slaBreach), subValue: 'tickets past SLA', trend: brand, icon: 'ExclamationTriangleIcon', variant: 'warning' },
      resolutionCard,
    ];
  }

  // Any other brand added by the admin
  return [
    { id: 'metric-all-tickets', label: 'All Tickets', value: String(live.totalTickets), subValue: `${live.openTickets} active`, trend: brand, icon: 'TicketIcon', variant: 'alert', href: '/customer-support-desk' },
    csatCard,
    resolutionCard,
  ];
}

const variantStyles: Record<string, string> = {
  default: 'bg-card border-border',
  alert: 'bg-red-50 border-red-200',
  warning: 'bg-amber-50 border-amber-200',
  positive: 'bg-green-50 border-green-200',
  info: 'bg-blue-50 border-blue-200',
};

const iconBg: Record<string, string> = {
  default: 'bg-muted text-muted-foreground',
  alert: 'bg-red-100 text-red-600',
  warning: 'bg-amber-100 text-amber-700',
  positive: 'bg-green-100 text-green-700',
  info: 'bg-blue-100 text-blue-700',
};

const valueColor: Record<string, string> = {
  default: 'text-foreground',
  alert: 'text-red-700',
  warning: 'text-amber-700',
  positive: 'text-green-700',
  info: 'text-blue-700',
};

export default function MetricsBentoGrid() {
  const [brand, setBrand] = useState<string>(crmStore.dashboardBrand);
  const [live, setLive] = useState<LiveData>(EMPTY_LIVE);
  const [loading, setLoading] = useState(true);
  const fetchSeqRef = useRef(0);
  const refetchTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const load = useCallback(async () => {
    const seq = ++fetchSeqRef.current;
    try {
      const brandFilter = brand === 'All Brands' ? undefined : brand;
      const supabase = createClient();
      const [tickets, campaigns, vendors, contacts, surveysRes] = await Promise.all([
        fetchTickets(brandFilter ? { brand: brandFilter } : {}),
        fetchCampaigns(),
        fetchVendors(),
        fetchContacts(brandFilter ? { brand: brandFilter } : undefined),
        supabase.from('surveys').select('*'),
      ]);
      if (seq !== fetchSeqRef.current) return;

      const inBrand = (r: any) => !brandFilter || r?.brand === brandFilter;
      const stats = computeTicketStats(tickets);
      const nowMs = Date.now();
      const slaBreach = tickets.filter(t => normalizeTicketStatus(t.status) !== 'Closed' && !!t.sla_deadline && new Date(t.sla_deadline).getTime() < nowMs).length;

      const surveyRows = ((surveysRes.data || []) as any[]).filter(inBrand).filter(s => Number(s.responses) > 0 && Number(s.avg_score) > 0);
      const responses = surveyRows.reduce((s, r) => s + Number(r.responses || 0), 0);
      const csat = responses > 0 ? surveyRows.reduce((s, r) => s + Number(r.avg_score) * Number(r.responses), 0) / responses : null;

      const { total: totalActions } = countSystemActivities({
        tickets,
        campaigns: (campaigns as any[]).filter(inBrand),
        vendors: (vendors as any[]).filter(inBrand),
        contacts: contacts as any[],
        surveys: (surveysRes.data || []).filter(inBrand),
      });

      setLive({
        totalTickets: stats.total,
        openTickets: stats.active,
        slaBreach,
        avgResolution: formatHoursFromMinutes(computeTicketTimeMetrics(tickets as any[], '30d').avgResolutionMins),
        csat,
        csatResponses: responses,
        totalActions,
      });
    } catch (err) {
      console.error('MetricsBentoGrid: failed to load metrics', err);
    } finally {
      if (seq === fetchSeqRef.current) setLoading(false);
    }
  }, [brand]);

  useEffect(() => {
    setLoading(true);
    load();
    const unsub = subscribeToTickets(() => {
      if (refetchTimerRef.current) clearTimeout(refetchTimerRef.current);
      refetchTimerRef.current = setTimeout(() => { load(); }, 1500);
    });
    const interval = setInterval(load, 60000);
    return () => {
      clearInterval(interval);
      if (refetchTimerRef.current) clearTimeout(refetchTimerRef.current);
      unsub();
    };
  }, [load]);

  useEffect(() => {
    const unsub = crmStore.subscribe(() => setBrand(crmStore.dashboardBrand));
    return unsub;
  }, []);

  const cards = buildCards(brand, live);
  const gridCols = cards.length >= 4 ? 'lg:grid-cols-4' : cards.length === 3 ? 'lg:grid-cols-3' : 'lg:grid-cols-2';

  return (
    <div className={`grid grid-cols-1 sm:grid-cols-2 ${gridCols} gap-4`}>
      {cards.map((m) => {
        const cardContent = (
          <>
            <div className="flex items-start justify-between mb-3">
              <div className={`w-9 h-9 rounded-lg flex items-center justify-center flex-shrink-0 ${iconBg[m.variant]}`}>
                <Icon name={m.icon as Parameters<typeof Icon>[0]['name']} size={18} />
              </div>
              {m.id === 'metric-sla-breach' && (
                <span className="badge bg-amber-100 text-amber-700">⚠ RISK</span>
              )}
            </div>
            <div>
              <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-1">{m.label}</p>
              <div className="flex items-baseline gap-2">
                <span className={`text-2xl font-bold tabular-nums ${valueColor[m.variant]}`}>
                  {loading ? '…' : m.value}
                </span>
                {m.subValue && <span className="text-xs text-muted-foreground">{m.subValue}</span>}
              </div>
            </div>
            {m.trend && (
              <div className="mt-2 flex items-center gap-1">
                <span className="text-xs font-medium text-muted-foreground">{m.trend}</span>
              </div>
            )}
          </>
        );

        const cls = `card border ${variantStyles[m.variant]} p-4 hover:shadow-card-hover transition-shadow duration-200 group block`;
        return m.href ? (
          <Link key={m.id} href={m.href} className={`${cls} cursor-pointer`}>{cardContent}</Link>
        ) : (
          <div key={m.id} className={cls}>{cardContent}</div>
        );
      })}
    </div>
  );
}