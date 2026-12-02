'use client';
import React from 'react';
import Icon from '@/components/ui/AppIcon';
import { PLATFORM_COLORS, STATUS_COLORS } from '@/lib/socialLimits';
import {
  SocialPostRow, SocialPostMetricRow, calcEngagementRate, sumInteractions, exportToCSV, ENGAGEMENT_RATE_FORMULA,
} from '@/lib/supabase/crmService';

interface Props {
  post: SocialPostRow | null;
  platform: string;
  history: SocialPostMetricRow[];
  onClose: () => void;
}

const fmt = (n: number | null | undefined) => (n === null || n === undefined ? 'n/a' : n.toLocaleString('en-US'));

export default function PostPerformanceReport({ post, platform, history, onClose }: Props) {
  const sorted = [...history].sort((a, b) => b.snapshot_date.localeCompare(a.snapshot_date));
  const latest = sorted[0];
  const rate = latest ? calcEngagementRate(latest) : null;
  const platformResult = post?.platform_results?.[platform];
  const postUrl = platformResult?.postUrl || post?.post_url || null;
  const title = post?.title || post?.content?.slice(0, 80) || 'Untitled post';

  const rows: Array<{ label: string; value: string }> = latest
    ? [
        { label: 'Reach', value: fmt(latest.reach) },
        { label: 'Impressions', value: fmt(latest.impressions) },
        { label: 'Likes', value: fmt(latest.likes) },
        { label: 'Comments', value: fmt(latest.comments) },
        { label: 'Shares', value: fmt(latest.shares) },
        { label: 'Saves', value: fmt(latest.saves) },
        { label: 'Link clicks', value: fmt(latest.link_clicks) },
        { label: 'Video views', value: fmt(latest.video_views) },
        { label: 'Total interactions', value: fmt(sumInteractions(latest)) },
        { label: 'Engagement rate', value: rate === null ? 'n/a' : `${rate.toFixed(2)}%` },
      ]
    : [];

  function handleExport() {
    if (!latest) return;
    exportToCSV(
      sorted.map(m => ({
        Post: title,
        Platform: platform,
        'Snapshot Date': m.snapshot_date,
        Reach: m.reach ?? 'n/a',
        Impressions: m.impressions ?? 'n/a',
        Likes: m.likes ?? 'n/a',
        Comments: m.comments ?? 'n/a',
        Shares: m.shares ?? 'n/a',
        Saves: m.saves ?? 'n/a',
        'Link Clicks': m.link_clicks ?? 'n/a',
        'Video Views': m.video_views ?? 'n/a',
        'Engagement Rate (%)': calcEngagementRate(m)?.toFixed(2) ?? 'n/a',
      })),
      `post_report_${platform}`
    );
  }

  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      <div className="absolute inset-0 bg-foreground/30" onClick={onClose} aria-hidden="true" />
      <aside className="relative w-full max-w-xl bg-card border-l border-border h-full overflow-y-auto shadow-xl" role="dialog" aria-label="Post performance report">
        <div className="sticky top-0 bg-card border-b border-border p-4 flex items-start justify-between gap-3 z-10">
          <div className="min-w-0">
            <p className="text-xs text-muted-foreground font-medium">Post performance report</p>
            <h3 className="text-base font-bold text-foreground truncate" title={title}>{title}</h3>
            <div className="flex items-center gap-2 mt-1 flex-wrap">
              <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${PLATFORM_COLORS[platform] || 'bg-gray-100 text-gray-700'}`}>{platform}</span>
              {post?.status && <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${STATUS_COLORS[post.status] || 'bg-gray-100 text-gray-600'}`}>{post.status}</span>}
              {post?.brand && <span className="text-xs text-muted-foreground">{post.brand}</span>}
            </div>
          </div>
          <button onClick={onClose} className="p-1.5 rounded-lg hover:bg-muted" aria-label="Close report">
            <Icon name="XMarkIcon" size={18} />
          </button>
        </div>

        <div className="p-4 space-y-5">
          {post?.content && (
            <div className="rounded-lg bg-muted/40 p-3 text-sm text-foreground whitespace-pre-wrap">{post.content}</div>
          )}

          <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-sm">
            <div><dt className="text-xs text-muted-foreground">Published</dt><dd className="font-medium">{post?.published_at ? post.published_at.slice(0, 16).replace('T', ' ') : 'n/a'}</dd></div>
            <div><dt className="text-xs text-muted-foreground">Campaign</dt><dd className="font-medium">{post?.campaign || 'n/a'}</dd></div>
            <div><dt className="text-xs text-muted-foreground">Owner</dt><dd className="font-medium">{post?.owner_name || 'n/a'}</dd></div>
            <div><dt className="text-xs text-muted-foreground">Latest snapshot</dt><dd className="font-medium">{latest?.snapshot_date || 'n/a'}</dd></div>
          </dl>

          {latest ? (
            <>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                {rows.map(r => (
                  <div key={r.label} className="rounded-lg border border-border p-3">
                    <p className="text-xs text-muted-foreground">{r.label}</p>
                    <p className="text-base font-bold text-foreground">{r.value}</p>
                  </div>
                ))}
              </div>

              <div className="rounded-lg border border-blue-200 bg-blue-50 p-3 text-xs text-blue-900">
                <p className="font-semibold mb-1">Engagement rate calculation</p>
                <p>{ENGAGEMENT_RATE_FORMULA}</p>
                {rate !== null && (
                  <p className="mt-1 font-mono">
                    ({fmt(sumInteractions(latest))}) ÷ {fmt(latest.reach && latest.reach > 0 ? latest.reach : latest.impressions)} × 100 = {rate.toFixed(2)}%
                  </p>
                )}
              </div>

              {sorted.length > 1 && (
                <div>
                  <h4 className="text-sm font-semibold text-foreground mb-2">Snapshot history</h4>
                  <table className="w-full text-xs">
                    <thead className="text-muted-foreground">
                      <tr><th className="text-left py-1">Date</th><th className="text-left py-1">Reach</th><th className="text-left py-1">Interactions</th><th className="text-left py-1">Rate</th></tr>
                    </thead>
                    <tbody>
                      {sorted.map(m => (
                        <tr key={m.id} className="border-t border-border">
                          <td className="py-1">{m.snapshot_date}</td>
                          <td className="py-1">{fmt(m.reach)}</td>
                          <td className="py-1">{fmt(sumInteractions(m))}</td>
                          <td className="py-1">{calcEngagementRate(m) === null ? 'n/a' : `${calcEngagementRate(m)!.toFixed(2)}%`}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </>
          ) : (
            <p className="text-sm text-muted-foreground">No metrics have been recorded for this post on {platform} yet.</p>
          )}

          <div className="flex items-center gap-2 pt-2">
            <button onClick={handleExport} disabled={!latest} className="btn-secondary text-xs gap-1.5 disabled:opacity-50">
              <Icon name="ArrowDownTrayIcon" size={14} />
              Export report (CSV)
            </button>
            {postUrl && (
              <a href={postUrl} target="_blank" rel="noopener noreferrer" className="btn-secondary text-xs gap-1.5">
                <Icon name="ArrowTopRightOnSquareIcon" size={14} />
                Open on {platform}
              </a>
            )}
          </div>
        </div>
      </aside>
    </div>
  );
}
