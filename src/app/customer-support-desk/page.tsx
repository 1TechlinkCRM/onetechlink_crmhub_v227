'use client';
import React, { useState, useEffect, useCallback } from 'react';
import AppLayout from '@/components/AppLayout';
import SupportDeskHeader from './components/SupportDeskHeader';
import TicketStatsStrip from './components/TicketStatsStrip';
import TicketTableSection from './components/TicketTableSection';
import AgentWorkloadPanel from './components/AgentWorkloadPanel';
import Icon from '@/components/ui/AppIcon';
import { crmStore } from '@/lib/crmStore';

export type BrandView = '1Tech Academy' | 'Qwikkie';

export default function CustomerSupportDesk() {
  const [refreshKey, setRefreshKey] = useState(0);
  const [brandView, setBrandView] = useState<BrandView>('1Tech Academy');
  const [activeView, setActiveView] = useState<'tickets' | 'workload'>('tickets');
  const currentUser = crmStore.currentUser;

  const isHeadCS = currentUser.role === 'Head of Customer Support';

  const handleTicketCreated = useCallback(() => {
    // The ticket table and stats strip refresh themselves via realtime subscriptions,
    // so we no longer remount them (which refetched everything with a full loading state).
    setRefreshKey(k => k + 1);
  }, []);

  // Determine if user can create tickets
  const isQwikkieSupport = currentUser.role === 'Customer Support' && brandView === 'Qwikkie';
  const canCreateTicket =
    currentUser.role === 'CRM Admin' ||
    isHeadCS ||
    (currentUser.role === 'Customer Support' && brandView === '1Tech Academy');

  return (
    <AppLayout currentPath="/customer-support-desk">
      <div className="space-y-5 fade-in">
        {/* Brand Toggle + View Switcher */}
        <div className="flex items-center justify-between flex-wrap gap-3">
          <div className="flex items-center gap-2">
            <span className="text-sm font-semibold text-muted-foreground">Brand View:</span>
            <div className="flex items-center gap-1 bg-muted rounded-lg p-1">
              {(['1Tech Academy', 'Qwikkie'] as BrandView[]).map(brand => (
                <button
                  key={brand}
                  onClick={() => setBrandView(brand)}
                  className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors ${
                    brandView === brand
                      ? brand === '1Tech Academy' ? 'bg-purple-600 text-white' : 'bg-orange-500 text-white' :'text-muted-foreground hover:text-foreground'
                  }`}
                >
                  {brand}
                </button>
              ))}
            </div>
            {isQwikkieSupport && (
              <span className="flex items-center gap-1 px-2 py-1 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-700 font-medium">
                <Icon name="EyeIcon" size={12} />
                View only — work on Admin-assigned tickets
              </span>
            )}
          </div>

          {/* Head of CS: View switcher */}
          {isHeadCS && (
            <div className="flex items-center gap-1 bg-muted rounded-lg p-1">
              <button
                onClick={() => setActiveView('tickets')}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold transition-colors ${
                  activeView === 'tickets' ? 'bg-card shadow-sm text-foreground' : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                <Icon name="TicketIcon" size={13} />
                All Tickets
              </button>
              <button
                onClick={() => setActiveView('workload')}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold transition-colors ${
                  activeView === 'workload' ? 'bg-card shadow-sm text-foreground' : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                <Icon name="UserGroupIcon" size={13} />
                Agent Workload & SLA
              </button>
            </div>
          )}
        </div>

        {/* Tickets View */}
        {activeView === 'tickets' && (
          <>
            <SupportDeskHeader
              onTicketCreated={handleTicketCreated}
              brandView={brandView}
              canCreateTicket={canCreateTicket}
            />
            <TicketStatsStrip key={`stats-${brandView}`} brandView={brandView} />
            <TicketTableSection key={`table-${brandView}`} brandView={brandView} />
          </>
        )}

        {/* Agent Workload & SLA View — Head of CS only */}
        {activeView === 'workload' && isHeadCS && (
          <AgentWorkloadPanel key={`workload-${refreshKey}-${brandView}`} brandView={brandView} />
        )}
      </div>
    </AppLayout>
  );
}