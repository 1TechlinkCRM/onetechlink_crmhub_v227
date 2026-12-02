'use client';
import React, { useEffect, useMemo, useState } from 'react';
import AppLayout from '@/components/AppLayout';
import Icon from '@/components/ui/AppIcon';
import { crmStore } from '@/lib/crmStore';
import { SOCIAL_PLATFORMS, PLATFORM_COLORS } from '@/lib/socialLimits';
import {
  fetchEngagementItems, updateEngagementItemStatus, SocialEngagementItemRow,
} from '@/lib/supabase/crmService';

const BRANDS = ['1Tech Academy', 'Qwikkie'] as const;
const STATUSES = ['New', 'In Progress', 'Resolved'] as const;

// What each platform's API allows. Anything not supported in-system links out to the platform.
const PLATFORM_CAPABILITIES: Record<string, { read: string; reply: boolean; moderate: boolean; inboxUrl: string; note: string }> = {
  Facebook: { read: 'Comments and Page messages', reply: false, moderate: false, inboxUrl: 'https://business.facebook.com/latest/inbox', note: 'Reply and moderate in Meta Business Suite.' },
  Instagram: { read: 'Comments and direct messages', reply: false, moderate: false, inboxUrl: 'https://www.instagram.com/direct/inbox/', note: 'Reply and moderate in Instagram or Meta Business Suite.' },
  LinkedIn: { read: 'Comments (limited API access)', reply: false, moderate: false, inboxUrl: 'https://www.linkedin.com/notifications/', note: 'Messages are not available through the API. Reply on LinkedIn.' },
  X: { read: 'Replies (limited API access)', reply: false, moderate: false, inboxUrl: 'https://x.com/notifications', note: 'Direct messages are not available. Reply and moderate on X.' },
  TikTok: { read: 'Comments (limited API access)', reply: false, moderate: false, inboxUrl: 'https://www.tiktok.com/messages', note: 'Messages are not available. Reply and moderate in TikTok.' },
  YouTube: { read: 'Comments', reply: false, moderate: false, inboxUrl: 'https://studio.youtube.com/', note: 'Reply and moderate in YouTube Studio.' },
};

function timeAgo(iso: string): string {
  const diff = Date.now() - new Date(iso).getTime();
  const m = Math.floor(diff / 60000);
  if (m < 60) return `${Math.max(m, 1)}m ago`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h ago`;
  return `${Math.floor(h / 24)}d ago`;
}

export default function EngagementMonitoringPage() {
  const currentUser = crmStore.currentUser;
  const [items, setItems] = useState<SocialEngagementItemRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [brand, setBrand] = useState<string>('All');
  const [platform, setPlatform] = useState<string>('All');
  const [type, setType] = useState<string>('All');
  const [status, setStatus] = useState<string>('All');
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [showCapabilities, setShowCapabilities] = useState(false);

  async function load() {
    setLoading(true);
    const data = await fetchEngagementItems();
    setItems(data);
    setLoading(false);
  }

  useEffect(() => {
    load();
  }, []);

  function showToast(msg: string) {
    setToast(msg);
    setTimeout(() => setToast(null), 3000);
  }

  const filtered = useMemo(
    () =>
      items.filter(
        i =>
          (brand === 'All' || i.brand === brand) &&
          (platform === 'All' || i.platform === platform) &&
          (type === 'All' || i.item_type === type) &&
          (status === 'All' || i.status === status)
      ),
    [items, brand, platform, type, status]
  );

  const counts = useMemo(
    () => ({
      total: items.length,
      newCount: items.filter(i => i.status === 'New').length,
      inProgress: items.filter(i => i.status === 'In Progress').length,
      resolved: items.filter(i => i.status === 'Resolved').length,
    }),
    [items]
  );

  async function handleStatus(item: SocialEngagementItemRow, next: SocialEngagementItemRow['status']) {
    setError(null);
    const ok = await updateEngagementItemStatus(item.id, next, currentUser.name);
    if (!ok) {
      setError('Could not update the status. Please try again.');
      return;
    }
    setItems(prev => prev.map(i => (i.id === item.id ? { ...i, status: next, handled_by_name: currentUser.name, handled_at: new Date().toISOString() } : i)));
    showToast(`Marked as ${next}`);
  }

  return (
    <AppLayout currentPath="/engagement-monitoring">
      {toast && (
        <div className="fixed top-4 right-4 z-50 px-4 py-2.5 rounded-lg shadow-lg text-sm font-medium text-white bg-green-600">{toast}</div>
      )}
      <div className="space-y-6 fade-in">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold text-foreground tracking-tight">Engagement Monitoring</h1>
            <p className="text-sm text-muted-foreground mt-0.5">Comments and messages from all connected platforms in one view</p>
          </div>
          <button onClick={() => setShowCapabilities(s => !s)} className="btn-secondary text-xs gap-1.5 w-fit">
            <Icon name="InformationCircleIcon" size={14} />
            What each platform supports
          </button>
        </div>

        {showCapabilities && (
          <div className="card border border-border overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-muted/50 text-xs text-muted-foreground">
                <tr>
                  <th className="text-left font-semibold px-3 py-2">Platform</th>
                  <th className="text-left font-semibold px-3 py-2">Shown here</th>
                  <th className="text-left font-semibold px-3 py-2">Reply / moderate</th>
                </tr>
              </thead>
              <tbody>
                {SOCIAL_PLATFORMS.map(p => (
                  <tr key={p} className="border-t border-border">
                    <td className="px-3 py-2"><span className={`px-2 py-0.5 rounded-full text-xs font-medium ${PLATFORM_COLORS[p]}`}>{p}</span></td>
                    <td className="px-3 py-2">{PLATFORM_CAPABILITIES[p].read}</td>
                    <td className="px-3 py-2">
                      <span className="text-muted-foreground">{PLATFORM_CAPABILITIES[p].note}</span>{' '}
                      <a href={PLATFORM_CAPABILITIES[p].inboxUrl} target="_blank" rel="noopener noreferrer" className="text-primary font-semibold hover:underline">Open {p}</a>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {[
            { label: 'Total items', value: counts.total },
            { label: 'New', value: counts.newCount },
            { label: 'In progress', value: counts.inProgress },
            { label: 'Resolved', value: counts.resolved },
          ].map(c => (
            <div key={c.label} className="card border border-border p-4">
              <p className="text-xs text-muted-foreground font-medium">{c.label}</p>
              <p className="text-2xl font-bold text-foreground mt-0.5">{c.value}</p>
            </div>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {[
            { label: 'Brand', value: brand, set: setBrand, options: [...BRANDS] as string[] },
            { label: 'Platform', value: platform, set: setPlatform, options: [...SOCIAL_PLATFORMS] as string[] },
            { label: 'Type', value: type, set: setType, options: ['comment', 'message'] },
            { label: 'Status', value: status, set: setStatus, options: [...STATUSES] as string[] },
          ].map(f => (
            <select
              key={f.label}
              value={f.value}
              onChange={e => f.set(e.target.value)}
              aria-label={`Filter by ${f.label}`}
              className="text-sm border border-border rounded-lg px-3 py-1.5 bg-background focus:outline-none focus:ring-1 focus:ring-primary capitalize"
            >
              <option value="All">All {f.label.toLowerCase()}s</option>
              {f.options.map(o => <option key={o} value={o}>{o}</option>)}
            </select>
          ))}
        </div>

        {error && <div className="rounded-lg border border-red-200 bg-red-50 text-red-700 text-sm px-3 py-2">{error}</div>}

        <div className="card border border-border divide-y divide-border">
          {loading ? (
            <p className="p-8 text-center text-sm text-muted-foreground">Loading comments and messages…</p>
          ) : filtered.length === 0 ? (
            <p className="p-8 text-center text-sm text-muted-foreground">No comments or messages match these filters.</p>
          ) : (
            filtered.map(item => {
              const cap = PLATFORM_CAPABILITIES[item.platform];
              const link = item.platform_url || cap?.inboxUrl;
              return (
                <div key={item.id} className="p-4 flex flex-col gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${PLATFORM_COLORS[item.platform] || 'bg-gray-100 text-gray-700'}`}>{item.platform}</span>
                    <span className="px-2 py-0.5 rounded-full text-xs font-medium bg-muted text-foreground capitalize">{item.item_type}</span>
                    <span className="text-xs text-muted-foreground">{item.brand}</span>
                    <span className="text-xs text-muted-foreground ml-auto">{timeAgo(item.received_at)}</span>
                  </div>
                  <p className="text-sm font-semibold text-foreground">
                    {item.author_name}
                    {item.author_handle && <span className="font-normal text-muted-foreground"> · {item.author_handle}</span>}
                  </p>
                  <p className="text-sm text-foreground">{item.body}</p>
                  <div className="flex flex-wrap items-center gap-2">
                    <select
                      value={item.status}
                      onChange={e => handleStatus(item, e.target.value as SocialEngagementItemRow['status'])}
                      aria-label="Update status"
                      className="text-xs border border-border rounded-lg px-2 py-1 bg-background focus:outline-none focus:ring-1 focus:ring-primary"
                    >
                      {STATUSES.map(s => <option key={s} value={s}>{s}</option>)}
                    </select>
                    {link && (
                      <a href={link} target="_blank" rel="noopener noreferrer" className="btn-secondary text-xs gap-1.5">
                        <Icon name="ArrowTopRightOnSquareIcon" size={14} />
                        Reply or moderate on {item.platform}
                      </a>
                    )}
                    {item.handled_by_name && (
                      <span className="text-xs text-muted-foreground">Last updated by {item.handled_by_name}</span>
                    )}
                  </div>
                  {cap && <p className="text-xs text-muted-foreground">{cap.note}</p>}
                </div>
              );
            })
          )}
        </div>
      </div>
    </AppLayout>
  );
}
