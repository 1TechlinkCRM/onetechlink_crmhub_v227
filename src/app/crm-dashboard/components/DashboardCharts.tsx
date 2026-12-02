'use client';
import React, { useState, useEffect, useCallback, useRef } from 'react';
import dynamic from 'next/dynamic';
import Icon from '@/components/ui/AppIcon';
import Link from 'next/link';
import { fetchTickets, fetchCampaigns, subscribeToTicketActivity, normalizeTicketStatus, TicketRow } from '@/lib/supabase/crmService';
import { crmStore } from '@/lib/crmStore';

interface VolumePoint { date: string; open: number; resolved: number; escalated: number }
interface CampaignPoint { name: string; openRate: number; clickRate: number; sent: number }

const DAYS = 14;
const MAX_CAMPAIGNS = 5;
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function dayKey(d: Date) {
  return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
}

// Daily buckets (one point per calendar day)
function buildVolume(tickets: TicketRow[]): VolumePoint[] {
  const today = new Date();
  const days: Date[] = [];
  for (let i = DAYS - 1; i >= 0; i--) {
    days.push(new Date(today.getFullYear(), today.getMonth(), today.getDate() - i));
  }
  const map = new Map<string, VolumePoint>();
  days.forEach((d) => {
    map.set(dayKey(d), { date: `${String(d.getDate()).padStart(2, '0')} ${MONTHS[d.getMonth()]}`, open: 0, resolved: 0, escalated: 0 });
  });
  tickets.forEach((t) => {
    const status = normalizeTicketStatus(t.status);
    const created = map.get(dayKey(new Date(t.created_at)));
    if (created) {
      if (status === 'Escalated') created.escalated += 1;
      else created.open += 1;
    }
    if (status === 'Closed') {
      const when = t.resolved_at || t.updated_at;
      if (when) {
        const resolved = map.get(dayKey(new Date(when)));
        if (resolved) resolved.resolved += 1;
      }
    }
  });
  return days.map((d) => map.get(dayKey(d)) as VolumePoint);
}

const TicketVolumeChart = dynamic(() => import('./TicketVolumeChartClient'), { ssr: false });
const CampaignChart = dynamic(() => import('./CampaignChartClient'), { ssr: false });

export default function DashboardCharts() {
  const [volume, setVolume] = useState<VolumePoint[]>([]);
  const [campaigns, setCampaigns] = useState<CampaignPoint[]>([]);
  const [brand, setBrand] = useState<string>(crmStore.dashboardBrand);
  const seqRef = useRef(0);

  const isAll = brand === 'All Brands';

  const load = useCallback(async () => {
    const seq = ++seqRef.current;
    const brandFilter = brand === 'All Brands' ? undefined : brand;
    const [tickets, camps] = await Promise.all([
      fetchTickets(brandFilter ? { brand: brandFilter } : {}),
      fetchCampaigns(),
    ]);
    if (seq !== seqRef.current) return;
    setVolume(buildVolume(tickets as TicketRow[]));
    // Latest 5 campaigns only (newest first)
    const rows = (camps as any[])
      .filter(c => !brandFilter || c.brand === brandFilter)
      .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())
      .slice(0, MAX_CAMPAIGNS)
      .map(c => ({ name: c.name as string, openRate: Number(c.open_rate) || 0, clickRate: Number(c.click_rate) || 0, sent: Number(c.recipients) || 0 }));
    setCampaigns(rows);
  }, [brand]);

  useEffect(() => {
    load();
    const unsub = subscribeToTicketActivity(() => { load(); });
    return unsub;
  }, [load]);

  useEffect(() => {
    const unsub = crmStore.subscribe(() => setBrand(crmStore.dashboardBrand));
    return unsub;
  }, []);

  // All Brands only shows the common cards, so no charts there.
  if (isAll) return null;

  // Campaign Performance only appears when campaigns directly belong to the selected brand.
  const showCampaigns = campaigns.length > 0;

  return (
    <div className={`grid grid-cols-1 gap-6 ${showCampaigns ? 'xl:grid-cols-5' : ''}`}>
      <div className={`${showCampaigns ? 'xl:col-span-3' : ''} card p-5`}>
        <div className="flex items-center justify-between mb-4">
          <div>
            <h2 className="text-base font-semibold text-foreground">Ticket Volume Trend</h2>
            <p className="text-xs text-muted-foreground mt-0.5">Daily — last {DAYS} days · open vs resolved vs escalated · {brand}</p>
          </div>
          <div className="flex items-center gap-4 text-xs text-muted-foreground">
            <span className="flex items-center gap-1.5"><span className="w-3 h-0.5 rounded bg-blue-500 inline-block" />Open</span>
            <span className="flex items-center gap-1.5"><span className="w-3 h-0.5 rounded bg-green-500 inline-block" />Resolved</span>
            <span className="flex items-center gap-1.5"><span className="w-3 h-0.5 rounded bg-red-400 inline-block" />Escalated</span>
          </div>
        </div>
        <TicketVolumeChart data={volume} />
      </div>

      {showCampaigns && (
        <div className="xl:col-span-2 card p-5">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="text-base font-semibold text-foreground">Campaign Performance</h2>
              <p className="text-xs text-muted-foreground mt-0.5">Latest {MAX_CAMPAIGNS} campaigns · {brand}</p>
            </div>
            <Link href="/campaign-performance" className="btn-ghost text-xs gap-1">
              <Icon name="ArrowTopRightOnSquareIcon" size={13} />
              View all
            </Link>
          </div>
          <CampaignChart data={campaigns} />
        </div>
      )}
    </div>
  );
}