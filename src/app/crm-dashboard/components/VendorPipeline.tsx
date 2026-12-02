'use client';
import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { crmStore, VendorStage } from '@/lib/crmStore';
import { fetchVendors } from '@/lib/supabase/crmService';

const STAGE_DEFS: Array<{ id: string; label: string; key: string; color: string }> = [
  { id: 'stage-prospect', label: 'Prospect', key: 'Prospect', color: 'bg-slate-400' },
  { id: 'stage-lead', label: 'Lead', key: 'Lead', color: 'bg-sky-500' },
  { id: 'stage-qualified', label: 'Qualified', key: 'Qualified', color: 'bg-blue-500' },
  { id: 'stage-onboarding', label: 'Onboarding', key: 'Onboarding', color: 'bg-amber-500' },
  { id: 'stage-active', label: 'Active Vendor', key: 'Active', color: 'bg-green-500' },
];

export default function VendorPipeline() {
  const [stages, setStages] = useState<VendorStage[]>(crmStore.vendorStages);
  const [total, setTotal] = useState(crmStore.metrics.vendorPipelineTotal);
  const [brand, setBrand] = useState<string>(crmStore.dashboardBrand);

  useEffect(() => {
    const unsub = crmStore.subscribe(() => {
      setBrand(crmStore.dashboardBrand);
      if (crmStore.dashboardBrand === 'All Brands') {
        setStages([...crmStore.vendorStages]);
        setTotal(crmStore.metrics.vendorPipelineTotal);
      }
    });
    return unsub;
  }, []);

  // When a single brand is selected, count that brand's vendors only
  useEffect(() => {
    if (brand === 'All Brands') {
      setStages([...crmStore.vendorStages]);
      setTotal(crmStore.metrics.vendorPipelineTotal);
      return;
    }
    let cancelled = false;
    fetchVendors().then((rows) => {
      if (cancelled) return;
      const mine = (rows as any[]).filter((v) => v.brand === brand);
      const counts: Record<string, number> = {};
      mine.forEach((v) => { counts[v.stage] = (counts[v.stage] || 0) + 1; });
      const sum = STAGE_DEFS.reduce((a, d) => a + (counts[d.key] || 0), 0) || 1;
      setStages(STAGE_DEFS.map((d) => ({ id: d.id, label: d.label, count: counts[d.key] || 0, color: d.color, pct: Math.round(((counts[d.key] || 0) / sum) * 100) })));
      setTotal(STAGE_DEFS.reduce((a, d) => a + (counts[d.key] || 0), 0));
    });
    return () => { cancelled = true; };
  }, [brand]);

  const activeCount = stages.find(s => s.id === 'stage-active')?.count ?? 0;
  const onboardingCount = stages.find(s => s.id === 'stage-onboarding')?.count ?? 0;

  return (
    <div className="card p-5">
      <div className="flex items-center justify-between mb-4">
        <h2 className="text-base font-semibold text-foreground">Vendor Pipeline</h2>
        <Link href="/vendor-management" className="badge bg-muted text-muted-foreground hover:bg-muted/80 transition-colors cursor-pointer">
          {total} total
        </Link>
      </div>
      <div className="space-y-3">
        {stages.map((s) => (
          <div key={s.id}>
            <div className="flex items-center justify-between mb-1">
              <span className="text-xs font-medium text-foreground">{s.label}</span>
              <span className="text-xs font-semibold tabular-nums text-foreground">{s.count}</span>
            </div>
            <div className="h-1.5 bg-muted rounded-full overflow-hidden">
              <div
                className={`h-full rounded-full ${s.color} transition-all duration-500`}
                style={{ width: `${Math.max(s.pct, s.count > 0 ? 8 : 0)}%` }}
              />
            </div>
          </div>
        ))}
      </div>
      <div className="mt-4 pt-3 border-t border-border">
        <p className="text-xs text-muted-foreground">
          {onboardingCount} vendors onboarding · {activeCount} active vendors
        </p>
      </div>
    </div>
  );
}