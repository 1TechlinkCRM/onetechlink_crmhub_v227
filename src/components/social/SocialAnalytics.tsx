'use client';
import React, { useEffect, useMemo, useState } from 'react';
import {
  LineChart, Line, BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Legend,
} from 'recharts';
import Icon from '@/components/ui/AppIcon';
import PostPerformanceReport from '@/components/social/PostPerformanceReport';
import { SOCIAL_PLATFORMS, PLATFORM_COLORS } from '@/lib/socialLimits';
import {
  fetchSocialPosts, fetchSocialPostMetrics, fetchFollowerSnapshots, exportToCSV,
  calcEngagementRate, latestMetricsByPostPlatform, ENGAGEMENT_RATE_FORMULA,
  SocialPostRow, SocialPostMetricRow, SocialFollowerSnapshotRow,
} from '@/lib/supabase/crmService';

const BRANDS = ['1Tech Academy', 'Qwikkie'] as const;
const CHART_COLORS: Record<string, string> = {
  Facebook: '#2563eb', Instagram: '#db2777', LinkedIn: '#0284c7', X: '#374151', TikTok: '#111827', YouTube: '#dc2626',
};

const fmt = (n: number | null | undefined) => (n === null || n === undefined ? 'n/a' : n.toLocaleString('en-US'));
const fmtPct = (n: number | null | undefined) => (n === null || n === undefined ? 'n/a' : `${n.toFixed(2)}%`);

function sumNullable(values: Array<number | null>): number | null {
  const present = values.filter((v): v is number => v !== null && v !== undefined);
  return present.length ? present.reduce((a, b) => a + b, 0) : null;
}

interface Props {
  brand: string;
  onToast?: (msg: string) => void;
}

export default function SocialAnalytics({ brand, onToast }: Props) {
  const [loading, setLoading] = useState(true);
  const [posts, setPosts] = useState<SocialPostRow[]>([]);
  const [metrics, setMetrics] = useState<SocialPostMetricRow[]>([]);
  const [followers, setFollowers] = useState<SocialFollowerSnapshotRow[]>([]);
  const [platformFilter, setPlatformFilter] = useState<string>('All');
  const [openPost, setOpenPost] = useState<{ postId: string; platform: string } | null>(null);
  const [showFormula, setShowFormula] = useState(false);

  useEffect(() => {
    let active = true;
    (async () => {
      setLoading(true);
      const [p, m, f] = await Promise.all([fetchSocialPosts(), fetchSocialPostMetrics(), fetchFollowerSnapshots()]);
      if (!active) return;
      setPosts(p);
      setMetrics(m);
      setFollowers(f);
      setLoading(false);
    })();
    return () => { active = false; };
  }, []);

  const postMap = useMemo(() => new Map(posts.map(p => [p.id, p])), [posts]);

  const latest = useMemo(
    () => latestMetricsByPostPlatform(metrics).filter(m => m.brand === brand && (platformFilter === 'All' || m.platform === platformFilter)),
    [metrics, brand, platformFilter]
  );

  const totals = useMemo(() => {
    const t = {
      reach: sumNullable(latest.map(m => m.reach)),
      impressions: sumNullable(latest.map(m => m.impressions)),
      likes: sumNullable(latest.map(m => m.likes)),
      comments: sumNullable(latest.map(m => m.comments)),
      shares: sumNullable(latest.map(m => m.shares)),
      saves: sumNullable(latest.map(m => m.saves)),
      linkClicks: sumNullable(latest.map(m => m.link_clicks)),
      videoViews: sumNullable(latest.map(m => m.video_views)),
    };
    const interactions = (t.likes ?? 0) + (t.comments ?? 0) + (t.shares ?? 0) + (t.saves ?? 0) + (t.linkClicks ?? 0);
    const denom = t.reach && t.reach > 0 ? t.reach : t.impressions && t.impressions > 0 ? t.impressions : 0;
    return { ...t, interactions, rate: denom ? (interactions / denom) * 100 : null };
  }, [latest]);

  const brandFollowers = useMemo(
    () => followers.filter(f => f.brand === brand && (platformFilter === 'All' || f.platform === platformFilter)),
    [followers, brand, platformFilter]
  );

  const followerSeries = useMemo(() => {
    const byDate = new Map<string, Record<string, number>>();
    for (const f of brandFollowers) {
      const row = byDate.get(f.snapshot_date) || {};
      row[f.platform] = f.followers;
      byDate.set(f.snapshot_date, row);
    }
    return Array.from(byDate.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([date, vals]) => ({ date: date.slice(5), ...vals }));
  }, [brandFollowers]);

  const followerGrowth = useMemo(() => {
    const platforms = Array.from(new Set(brandFollowers.map(f => f.platform)));
    return platforms.map(pl => {
      const rows = brandFollowers.filter(f => f.platform === pl).sort((a, b) => a.snapshot_date.localeCompare(b.snapshot_date));
      const first = rows[0]?.followers ?? 0;
      const last = rows[rows.length - 1]?.followers ?? 0;
      return { platform: pl, first, last, change: last - first, pct: first ? ((last - first) / first) * 100 : null };
    });
  }, [brandFollowers]);

  const totalFollowerGrowth = followerGrowth.reduce((a, g) => a + g.change, 0);
  const totalFollowers = followerGrowth.reduce((a, g) => a + g.last, 0);

  const platformRows = useMemo(() => {
    const platforms = SOCIAL_PLATFORMS.filter(p => platformFilter === 'All' || p === platformFilter);
    return platforms.map(pl => {
      const rows = latest.filter(m => m.platform === pl);
      const reach = sumNullable(rows.map(r => r.reach));
      const impressions = sumNullable(rows.map(r => r.impressions));
      const likes = sumNullable(rows.map(r => r.likes));
      const comments = sumNullable(rows.map(r => r.comments));
      const shares = sumNullable(rows.map(r => r.shares));
      const saves = sumNullable(rows.map(r => r.saves));
      const linkClicks = sumNullable(rows.map(r => r.link_clicks));
      const videoViews = sumNullable(rows.map(r => r.video_views));
      const rate = calcEngagementRate({ reach, impressions, likes, comments, shares, saves, link_clicks: linkClicks });
      return { platform: pl, posts: rows.length, reach, impressions, likes, comments, shares, linkClicks, videoViews, rate };
    });
  }, [latest, platformFilter]);

  const postRows = useMemo(() => {
    return latest
      .map(m => {
        const post = postMap.get(m.post_id);
        return {
          metric: m,
          title: post?.title || post?.content?.slice(0, 60) || 'Untitled post',
          publishedAt: post?.published_at || post?.created_at || m.snapshot_date,
          rate: calcEngagementRate(m),
        };
      })
      .sort((a, b) => (b.rate ?? -1) - (a.rate ?? -1));
  }, [latest, postMap]);

  function handleExport() {
    const rows = postRows.map(r => ({
      Brand: brand,
      Platform: r.metric.platform,
      Post: r.title,
      Published: r.publishedAt?.slice(0, 10),
      Reach: r.metric.reach ?? 'n/a',
      Impressions: r.metric.impressions ?? 'n/a',
      Likes: r.metric.likes ?? 'n/a',
      Comments: r.metric.comments ?? 'n/a',
      Shares: r.metric.shares ?? 'n/a',
      'Link Clicks': r.metric.link_clicks ?? 'n/a',
      'Video Views': r.metric.video_views ?? 'n/a',
      'Engagement Rate (%)': r.rate === null ? 'n/a' : r.rate.toFixed(2),
    }));
    if (!rows.length) { onToast?.('No post performance data to export'); return; }
    exportToCSV(rows, `social_post_performance_${brand.replace(/\s+/g, '_')}`);
    onToast?.('Post performance exported');
  }

  if (loading) {
    return (
      <div className="card border border-border p-8 text-center text-sm text-muted-foreground">Loading social analytics…</div>
    );
  }

  const kpis: Array<{ label: string; value: string; icon: string; note?: string }> = [
    { label: 'Reach', value: fmt(totals.reach), icon: 'EyeIcon' },
    { label: 'Impressions', value: fmt(totals.impressions), icon: 'SignalIcon' },
    { label: 'Engagement Rate', value: fmtPct(totals.rate), icon: 'BoltIcon', note: 'See calculation' },
    { label: 'Likes', value: fmt(totals.likes), icon: 'HeartIcon' },
    { label: 'Comments', value: fmt(totals.comments), icon: 'ChatBubbleLeftIcon' },
    { label: 'Shares', value: fmt(totals.shares), icon: 'ArrowPathRoundedSquareIcon' },
    { label: 'Saves', value: fmt(totals.saves), icon: 'BookmarkIcon' },
    { label: 'Link Clicks', value: fmt(totals.linkClicks), icon: 'CursorArrowRaysIcon' },
    { label: 'Video Views', value: fmt(totals.videoViews), icon: 'PlayIcon' },
    { label: 'Follower Growth', value: `${totalFollowerGrowth >= 0 ? '+' : ''}${totalFollowerGrowth.toLocaleString('en-US')}`, icon: 'UserPlusIcon', note: `${totalFollowers.toLocaleString('en-US')} total` },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-foreground">Social Media Performance — {brand}</h2>
          <p className="text-xs text-muted-foreground">Latest metrics per published post. &quot;n/a&quot; means the platform does not provide that metric.</p>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <select
            value={platformFilter}
            onChange={e => setPlatformFilter(e.target.value)}
            className="text-sm border border-border rounded-lg px-3 py-1.5 bg-background focus:outline-none focus:ring-1 focus:ring-primary"
            aria-label="Filter by platform"
          >
            <option value="All">All platforms</option>
            {SOCIAL_PLATFORMS.map(p => <option key={p} value={p}>{p}</option>)}
          </select>
          <button onClick={() => setShowFormula(s => !s)} className="btn-secondary text-xs gap-1.5">
            <Icon name="InformationCircleIcon" size={14} />
            How engagement rate is calculated
          </button>
          <button onClick={handleExport} className="btn-secondary text-xs gap-1.5">
            <Icon name="ArrowDownTrayIcon" size={14} />
            Export posts
          </button>
        </div>
      </div>

      {showFormula && (
        <div className="rounded-lg border border-blue-200 bg-blue-50 p-3 text-xs text-blue-900">
          {ENGAGEMENT_RATE_FORMULA}
        </div>
      )}

      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-4">
        {kpis.map(k => (
          <div key={k.label} className="card border border-border p-4">
            <div className="w-8 h-8 rounded-lg bg-primary/10 flex items-center justify-center mb-2">
              <Icon name={k.icon as Parameters<typeof Icon>[0]['name']} size={16} className="text-primary" />
            </div>
            <p className="text-xs text-muted-foreground font-medium">{k.label}</p>
            <p className="text-lg font-bold text-foreground mt-0.5">{k.value}</p>
            {k.note && <p className="text-xs text-muted-foreground mt-0.5">{k.note}</p>}
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="card border border-border p-4">
          <h3 className="font-semibold text-foreground mb-4">Follower Growth Over Time</h3>
          {followerSeries.length === 0 ? (
            <p className="text-sm text-muted-foreground py-10 text-center">No follower data yet.</p>
          ) : (
            <ResponsiveContainer width="100%" height={240}>
              <LineChart data={followerSeries}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                <XAxis dataKey="date" tick={{ fontSize: 11 }} interval={6} />
                <YAxis tick={{ fontSize: 11 }} />
                <Tooltip />
                <Legend wrapperStyle={{ fontSize: '11px' }} />
                {SOCIAL_PLATFORMS.filter(p => platformFilter === 'All' || p === platformFilter).map(p => (
                  <Line key={p} type="monotone" dataKey={p} stroke={CHART_COLORS[p]} dot={false} strokeWidth={2} />
                ))}
              </LineChart>
            </ResponsiveContainer>
          )}
        </div>

        <div className="card border border-border p-4">
          <h3 className="font-semibold text-foreground mb-4">Reach vs Impressions by Platform</h3>
          <ResponsiveContainer width="100%" height={240}>
            <BarChart data={platformRows.map(r => ({ platform: r.platform, Reach: r.reach ?? 0, Impressions: r.impressions ?? 0 }))}>
              <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
              <XAxis dataKey="platform" tick={{ fontSize: 11 }} />
              <YAxis tick={{ fontSize: 11 }} />
              <Tooltip />
              <Legend wrapperStyle={{ fontSize: '11px' }} />
              <Bar dataKey="Reach" fill="#6366f1" radius={[3, 3, 0, 0]} />
              <Bar dataKey="Impressions" fill="#3b82f6" radius={[3, 3, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>

      <div className="card border border-border overflow-hidden">
        <div className="p-4 border-b border-border">
          <h3 className="font-semibold text-foreground">Performance by Platform</h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-muted/50 text-xs text-muted-foreground">
              <tr>
                {['Platform', 'Posts', 'Reach', 'Impressions', 'Likes', 'Comments', 'Shares', 'Link Clicks', 'Video Views', 'Eng. Rate', 'Follower Growth'].map(h => (
                  <th key={h} className="text-left font-semibold px-3 py-2 whitespace-nowrap">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {platformRows.map(r => {
                const g = followerGrowth.find(x => x.platform === r.platform);
                return (
                  <tr key={r.platform} className="border-t border-border">
                    <td className="px-3 py-2">
                      <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${PLATFORM_COLORS[r.platform] || 'bg-gray-100 text-gray-700'}`}>{r.platform}</span>
                    </td>
                    <td className="px-3 py-2">{r.posts}</td>
                    <td className="px-3 py-2">{fmt(r.reach)}</td>
                    <td className="px-3 py-2">{fmt(r.impressions)}</td>
                    <td className="px-3 py-2">{fmt(r.likes)}</td>
                    <td className="px-3 py-2">{fmt(r.comments)}</td>
                    <td className="px-3 py-2">{fmt(r.shares)}</td>
                    <td className="px-3 py-2">{fmt(r.linkClicks)}</td>
                    <td className="px-3 py-2">{fmt(r.videoViews)}</td>
                    <td className="px-3 py-2 font-semibold">{fmtPct(r.rate)}</td>
                    <td className="px-3 py-2">
                      {g ? <span className={g.change >= 0 ? 'text-green-600' : 'text-red-500'}>{g.change >= 0 ? '+' : ''}{g.change.toLocaleString('en-US')} ({fmtPct(g.pct)})</span> : 'n/a'}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      <div className="card border border-border overflow-hidden">
        <div className="p-4 border-b border-border flex items-center justify-between">
          <h3 className="font-semibold text-foreground">Performance by Post</h3>
          <span className="text-xs text-muted-foreground">Select a post to open its detailed report</span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-muted/50 text-xs text-muted-foreground">
              <tr>
                {['Post', 'Platform', 'Published', 'Reach', 'Impressions', 'Interactions', 'Link Clicks', 'Video Views', 'Eng. Rate', ''].map(h => (
                  <th key={h} className="text-left font-semibold px-3 py-2 whitespace-nowrap">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {postRows.length === 0 ? (
                <tr><td colSpan={10} className="px-3 py-8 text-center text-muted-foreground">No published posts with metrics for this selection.</td></tr>
              ) : postRows.map(r => (
                <tr key={`${r.metric.post_id}-${r.metric.platform}`} className="border-t border-border hover:bg-muted/30">
                  <td className="px-3 py-2 max-w-[260px] truncate" title={r.title}>{r.title}</td>
                  <td className="px-3 py-2">
                    <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${PLATFORM_COLORS[r.metric.platform] || 'bg-gray-100 text-gray-700'}`}>{r.metric.platform}</span>
                  </td>
                  <td className="px-3 py-2 whitespace-nowrap">{r.publishedAt?.slice(0, 10)}</td>
                  <td className="px-3 py-2">{fmt(r.metric.reach)}</td>
                  <td className="px-3 py-2">{fmt(r.metric.impressions)}</td>
                  <td className="px-3 py-2">{fmt((r.metric.likes ?? 0) + (r.metric.comments ?? 0) + (r.metric.shares ?? 0) + (r.metric.saves ?? 0))}</td>
                  <td className="px-3 py-2">{fmt(r.metric.link_clicks)}</td>
                  <td className="px-3 py-2">{fmt(r.metric.video_views)}</td>
                  <td className="px-3 py-2 font-semibold">{fmtPct(r.rate)}</td>
                  <td className="px-3 py-2">
                    <button
                      onClick={() => setOpenPost({ postId: r.metric.post_id, platform: r.metric.platform })}
                      className="text-xs font-semibold text-primary hover:underline whitespace-nowrap"
                    >
                      View report
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {openPost && (
        <PostPerformanceReport
          post={postMap.get(openPost.postId) || null}
          platform={openPost.platform}
          history={metrics.filter(m => m.post_id === openPost.postId && m.platform === openPost.platform)}
          onClose={() => setOpenPost(null)}
        />
      )}
    </div>
  );
}
