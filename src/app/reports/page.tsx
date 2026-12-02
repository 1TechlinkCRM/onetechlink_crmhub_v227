'use client';
import React, { useEffect, useMemo, useState } from 'react';
import AppLayout from '@/components/AppLayout';
import Icon from '@/components/ui/AppIcon';
import { SOCIAL_PLATFORMS, PLATFORM_COLORS } from '@/lib/socialLimits';
import {
  fetchSocialPosts, fetchSocialPostMetrics, fetchFollowerSnapshots, exportToCSV,
  calcEngagementRate, latestMetricsByPostPlatform, ENGAGEMENT_RATE_FORMULA,
  SocialPostRow, SocialPostMetricRow, SocialFollowerSnapshotRow,
} from '@/lib/supabase/crmService';

const BRANDS = ['1Tech Academy', 'Qwikkie'] as const;
type Period = 'weekly' | 'monthly';

const fmt = (n: number | null | undefined) => (n === null || n === undefined ? 'n/a' : n.toLocaleString('en-US'));

function sumNullable(values: Array<number | null>): number | null {
  const present = values.filter((v): v is number => v !== null && v !== undefined);
  return present.length ? present.reduce((a, b) => a + b, 0) : null;
}

function toISODate(d: Date): string {
  return d.toISOString().slice(0, 10);
}

// Monday-start week containing `d`
function weekRange(d: Date): { start: Date; end: Date } {
  const start = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
  const day = (start.getUTCDay() + 6) % 7;
  start.setUTCDate(start.getUTCDate() - day);
  const end = new Date(start);
  end.setUTCDate(end.getUTCDate() + 6);
  return { start, end };
}

function monthRange(d: Date): { start: Date; end: Date } {
  const start = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1));
  const end = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0));
  return { start, end };
}

interface ReportRow {
  brand: string;
  platform: string;
  posts: number;
  reach: number | null;
  impressions: number | null;
  likes: number | null;
  comments: number | null;
  shares: number | null;
  linkClicks: number | null;
  videoViews: number | null;
  engagementRate: number | null;
  followersStart: number | null;
  followersEnd: number | null;
  followerGrowth: number | null;
}

export default function ReportsPage() {
  const [loading, setLoading] = useState(true);
  const [posts, setPosts] = useState<SocialPostRow[]>([]);
  const [metrics, setMetrics] = useState<SocialPostMetricRow[]>([]);
  const [followers, setFollowers] = useState<SocialFollowerSnapshotRow[]>([]);
  const [period, setPeriod] = useState<Period>('weekly');
  const [anchor, setAnchor] = useState<string>(() => toISODate(new Date()));
  const [brand, setBrand] = useState<string>('All');
  const [platform, setPlatform] = useState<string>('All');
  const [toast, setToast] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    (async () => {
      const [p, m, f] = await Promise.all([fetchSocialPosts(), fetchSocialPostMetrics(), fetchFollowerSnapshots()]);
      if (!active) return;
      setPosts(p);
      setMetrics(m);
      setFollowers(f);
      setLoading(false);
    })();
    return () => { active = false; };
  }, []);

  function showToast(msg: string) {
    setToast(msg);
    setTimeout(() => setToast(null), 3000);
  }

  const range = useMemo(() => {
    const d = new Date(`${anchor}T00:00:00Z`);
    return period === 'weekly' ? weekRange(d) : monthRange(d);
  }, [anchor, period]);

  const startStr = toISODate(range.start);
  const endStr = toISODate(range.end);

  const postMap = useMemo(() => new Map(posts.map(p => [p.id, p])), [posts]);

  const rows: ReportRow[] = useMemo(() => {
    const brands = brand === 'All' ? [...BRANDS] : [brand];
    const platforms = platform === 'All' ? [...SOCIAL_PLATFORMS] : [platform];
    // Posts counted by their published date; metrics use the latest snapshot per post/platform.
    const latest = latestMetricsByPostPlatform(metrics);
    const out: ReportRow[] = [];
    for (const b of brands) {
      for (const p of platforms) {
        const inRange = latest.filter(m => {
          if (m.brand !== b || m.platform !== p) return false;
          const post = postMap.get(m.post_id);
          const published = (post?.published_at || post?.created_at || m.snapshot_date).slice(0, 10);
          return published >= startStr && published <= endStr;
        });
        const snaps = followers
          .filter(f => f.brand === b && f.platform === p && f.snapshot_date >= startStr && f.snapshot_date <= endStr)
          .sort((x, y) => x.snapshot_date.localeCompare(y.snapshot_date));
        const reach = sumNullable(inRange.map(m => m.reach));
        const impressions = sumNullable(inRange.map(m => m.impressions));
        const likes = sumNullable(inRange.map(m => m.likes));
        const comments = sumNullable(inRange.map(m => m.comments));
        const shares = sumNullable(inRange.map(m => m.shares));
        const saves = sumNullable(inRange.map(m => m.saves));
        const linkClicks = sumNullable(inRange.map(m => m.link_clicks));
        const videoViews = sumNullable(inRange.map(m => m.video_views));
        const first = snaps[0]?.followers ?? null;
        const last = snaps[snaps.length - 1]?.followers ?? null;
        out.push({
          brand: b,
          platform: p,
          posts: inRange.length,
          reach,
          impressions,
          likes,
          comments,
          shares,
          linkClicks,
          videoViews,
          engagementRate: calcEngagementRate({ reach, impressions, likes, comments, shares, saves, link_clicks: linkClicks }),
          followersStart: first,
          followersEnd: last,
          followerGrowth: first !== null && last !== null ? last - first : null,
        });
      }
    }
    return out;
  }, [metrics, followers, postMap, brand, platform, startStr, endStr]);

  const totalPosts = rows.reduce((a, r) => a + r.posts, 0);

  function handleExportSummary() {
    const data = rows.map(r => ({
      'Report Type': period === 'weekly' ? 'Weekly' : 'Monthly',
      'Period Start': startStr,
      'Period End': endStr,
      Brand: r.brand,
      Platform: r.platform,
      Posts: r.posts,
      Reach: r.reach ?? 'n/a',
      Impressions: r.impressions ?? 'n/a',
      Likes: r.likes ?? 'n/a',
      Comments: r.comments ?? 'n/a',
      Shares: r.shares ?? 'n/a',
      'Link Clicks': r.linkClicks ?? 'n/a',
      'Video Views': r.videoViews ?? 'n/a',
      'Engagement Rate (%)': r.engagementRate === null ? 'n/a' : r.engagementRate.toFixed(2),
      'Followers at Start': r.followersStart ?? 'n/a',
      'Followers at End': r.followersEnd ?? 'n/a',
      'Follower Growth': r.followerGrowth ?? 'n/a',
    }));
    exportToCSV(data, `${period}_social_report_${startStr}_to_${endStr}`);
    showToast('Summary report exported');
  }

  function handleExportPosts() {
    const latest = latestMetricsByPostPlatform(metrics).filter(m => {
      if (brand !== 'All' && m.brand !== brand) return false;
      if (platform !== 'All' && m.platform !== platform) return false;
      const post = postMap.get(m.post_id);
      const published = (post?.published_at || post?.created_at || m.snapshot_date).slice(0, 10);
      return published >= startStr && published <= endStr;
    });
    if (!latest.length) { showToast('No posts in this period to export'); return; }
    const data = latest.map(m => {
      const post = postMap.get(m.post_id);
      const rate = calcEngagementRate(m);
      return {
        'Period Start': startStr,
        'Period End': endStr,
        Brand: m.brand,
        Platform: m.platform,
        Post: post?.title || post?.content?.slice(0, 80) || 'Untitled post',
        Published: (post?.published_at || post?.created_at || m.snapshot_date).slice(0, 10),
        Reach: m.reach ?? 'n/a',
        Impressions: m.impressions ?? 'n/a',
        Likes: m.likes ?? 'n/a',
        Comments: m.comments ?? 'n/a',
        Shares: m.shares ?? 'n/a',
        'Link Clicks': m.link_clicks ?? 'n/a',
        'Video Views': m.video_views ?? 'n/a',
        'Engagement Rate (%)': rate === null ? 'n/a' : rate.toFixed(2),
        'Post URL': post?.platform_results?.[m.platform]?.postUrl || post?.post_url || '',
      };
    });
    exportToCSV(data, `${period}_post_report_${startStr}_to_${endStr}`);
    showToast('Post-level report exported');
  }

  return (
    <AppLayout currentPath="/reports">
      {toast && (
        <div className="fixed top-4 right-4 z-50 px-4 py-2.5 rounded-lg shadow-lg text-sm font-medium text-white bg-green-600">{toast}</div>
      )}
      <div className="space-y-6 fade-in">
        <div>
          <h1 className="text-2xl font-bold text-foreground tracking-tight">Reports</h1>
          <p className="text-sm text-muted-foreground mt-0.5">Generate weekly or monthly social media reports by brand and platform</p>
        </div>

        <div className="card border border-border p-4 space-y-4">
          <div className="flex flex-wrap items-end gap-3">
            <div>
              <label className="block text-xs font-semibold text-muted-foreground mb-1">Report type</label>
              <div className="flex items-center gap-1 bg-muted rounded-lg p-1">
                {(['weekly', 'monthly'] as const).map(p => (
                  <button
                    key={p}
                    onClick={() => setPeriod(p)}
                    className={`px-3 py-1.5 rounded-md text-xs font-semibold capitalize transition-colors ${period === p ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:text-foreground'}`}
                  >
                    {p}
                  </button>
                ))}
              </div>
            </div>
            <div>
              <label htmlFor="report-date" className="block text-xs font-semibold text-muted-foreground mb-1">
                {period === 'weekly' ? 'Any date in the week' : 'Any date in the month'}
              </label>
              <input
                id="report-date"
                type="date"
                value={anchor}
                onChange={e => e.target.value && setAnchor(e.target.value)}
                className="text-sm border border-border rounded-lg px-3 py-1.5 bg-background focus:outline-none focus:ring-1 focus:ring-primary"
              />
            </div>
            <div>
              <label htmlFor="report-brand" className="block text-xs font-semibold text-muted-foreground mb-1">Brand</label>
              <select id="report-brand" value={brand} onChange={e => setBrand(e.target.value)} className="text-sm border border-border rounded-lg px-3 py-1.5 bg-background focus:outline-none focus:ring-1 focus:ring-primary">
                <option value="All">All brands</option>
                {BRANDS.map(b => <option key={b} value={b}>{b}</option>)}
              </select>
            </div>
            <div>
              <label htmlFor="report-platform" className="block text-xs font-semibold text-muted-foreground mb-1">Platform</label>
              <select id="report-platform" value={platform} onChange={e => setPlatform(e.target.value)} className="text-sm border border-border rounded-lg px-3 py-1.5 bg-background focus:outline-none focus:ring-1 focus:ring-primary">
                <option value="All">All platforms</option>
                {SOCIAL_PLATFORMS.map(p => <option key={p} value={p}>{p}</option>)}
              </select>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-foreground">
              <span className="font-semibold">{period === 'weekly' ? 'Weekly' : 'Monthly'} report:</span> {startStr} to {endStr} · {totalPosts} post{totalPosts === 1 ? '' : 's'}
            </p>
            <div className="flex items-center gap-2">
              <button onClick={handleExportSummary} disabled={loading || rows.length === 0} className="btn-primary text-xs gap-1.5 disabled:opacity-50">
                <Icon name="ArrowDownTrayIcon" size={14} />
                Export summary CSV
              </button>
              <button onClick={handleExportPosts} disabled={loading} className="btn-secondary text-xs gap-1.5 disabled:opacity-50">
                <Icon name="ArrowDownTrayIcon" size={14} />
                Export posts CSV
              </button>
            </div>
          </div>
        </div>

        <div className="card border border-border overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-muted/50 text-xs text-muted-foreground">
                <tr>
                  {['Brand', 'Platform', 'Posts', 'Reach', 'Impressions', 'Likes', 'Comments', 'Shares', 'Link Clicks', 'Video Views', 'Eng. Rate', 'Followers', 'Growth'].map(h => (
                    <th key={h} className="text-left font-semibold px-3 py-2 whitespace-nowrap">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {loading ? (
                  <tr><td colSpan={13} className="px-3 py-8 text-center text-muted-foreground">Loading report…</td></tr>
                ) : rows.length === 0 ? (
                  <tr><td colSpan={13} className="px-3 py-8 text-center text-muted-foreground">No data for this selection.</td></tr>
                ) : rows.map(r => (
                  <tr key={`${r.brand}-${r.platform}`} className="border-t border-border">
                    <td className="px-3 py-2 whitespace-nowrap">{r.brand}</td>
                    <td className="px-3 py-2"><span className={`px-2 py-0.5 rounded-full text-xs font-medium ${PLATFORM_COLORS[r.platform] || 'bg-gray-100 text-gray-700'}`}>{r.platform}</span></td>
                    <td className="px-3 py-2">{r.posts}</td>
                    <td className="px-3 py-2">{fmt(r.reach)}</td>
                    <td className="px-3 py-2">{fmt(r.impressions)}</td>
                    <td className="px-3 py-2">{fmt(r.likes)}</td>
                    <td className="px-3 py-2">{fmt(r.comments)}</td>
                    <td className="px-3 py-2">{fmt(r.shares)}</td>
                    <td className="px-3 py-2">{fmt(r.linkClicks)}</td>
                    <td className="px-3 py-2">{fmt(r.videoViews)}</td>
                    <td className="px-3 py-2 font-semibold">{r.engagementRate === null ? 'n/a' : `${r.engagementRate.toFixed(2)}%`}</td>
                    <td className="px-3 py-2">{fmt(r.followersEnd)}</td>
                    <td className="px-3 py-2">
                      {r.followerGrowth === null ? 'n/a' : <span className={r.followerGrowth >= 0 ? 'text-green-600' : 'text-red-500'}>{r.followerGrowth >= 0 ? '+' : ''}{r.followerGrowth.toLocaleString('en-US')}</span>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="rounded-lg border border-blue-200 bg-blue-50 p-3 text-xs text-blue-900 space-y-1">
          <p className="font-semibold">Notes</p>
          <p>{ENGAGEMENT_RATE_FORMULA}</p>
          <p>Posts are counted by their published date. Weeks run Monday to Sunday.</p>
        </div>
      </div>
    </AppLayout>
  );
}
