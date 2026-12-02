'use client';
import React, { useEffect, useState } from 'react';
import Icon from '@/components/ui/AppIcon';
import { SocialPostRow, SocialApprovalRow, fetchPostApprovals } from '@/lib/supabase/crmService';
import { PLATFORM_COLORS, STATUS_COLORS } from '@/lib/socialLimits';

interface PostDetailPanelProps {
  post: SocialPostRow;
  canReview: boolean;
  canPublish: boolean;
  canEdit: boolean;
  busy: boolean;
  onClose: () => void;
  onEdit: () => void;
  onDuplicate: () => void;
  onDelete: () => void;
  onSubmitForReview: () => void;
  onDecision: (decision: 'Approved' | 'Changes Requested', comment: string) => void;
  onSchedule: (when: string) => void;
  onPublishNow: () => void;
  onRetry: () => void;
}

function fmt(iso?: string | null): string {
  if (!iso) return '—';
  return new Date(iso).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'UTC' }) + ' UTC';
}

export default function PostDetailPanel(props: PostDetailPanelProps) {
  const { post, canReview, canPublish, canEdit, busy } = props;
  const [approvals, setApprovals] = useState<SocialApprovalRow[]>([]);
  const [comment, setComment] = useState('');
  const [when, setWhen] = useState(post.scheduled_date ? post.scheduled_date.slice(0, 16) : '');

  useEffect(() => {
    let alive = true;
    fetchPostApprovals(post.id).then(a => { if (alive) setApprovals(a); });
    return () => { alive = false; };
  }, [post.id, post.status]);

  useEffect(() => { setWhen(post.scheduled_date ? post.scheduled_date.slice(0, 16) : ''); setComment(''); }, [post.id, post.scheduled_date]);

  const platforms = post.platforms && post.platforms.length ? post.platforms : [post.platform];
  const results = post.platform_results || {};
  const failedPlatforms = platforms.filter(p => results[p]?.status === 'failed');

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-foreground/30">
      <div className="bg-card border-l border-border w-full max-w-lg h-full overflow-y-auto p-5 shadow-xl">
        <div className="flex items-start justify-between gap-3 mb-4">
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap mb-1">
              <span className={`badge ${STATUS_COLORS[post.status] || 'bg-gray-100 text-gray-700'}`}>{post.status}</span>
              {post.brand && <span className="badge bg-yellow-100 text-yellow-700">{post.brand}</span>}
              <span className="text-xs text-muted-foreground">{post.post_number}</span>
            </div>
            <h3 className="text-base font-bold text-foreground break-words">{post.title || 'Untitled post'}</h3>
          </div>
          <button onClick={props.onClose} className="p-1.5 rounded hover:bg-muted" aria-label="Close"><Icon name="XMarkIcon" size={18} /></button>
        </div>

        <div className="flex flex-wrap gap-1.5 mb-3">
          {platforms.map(p => <span key={p} className={`badge ${PLATFORM_COLORS[p] || 'bg-gray-100 text-gray-700'}`}>{p}</span>)}
        </div>

        <p className="text-sm text-foreground whitespace-pre-wrap mb-3">{post.content}</p>
        {(post.hashtags?.length || 0) > 0 && <p className="text-xs text-primary mb-2">{post.hashtags!.join(' ')}</p>}
        {post.link_url && <p className="text-xs mb-2 break-all"><span className="text-muted-foreground">Link: </span>{post.link_url}</p>}
        {(post.image_urls?.length || 0) > 0 && (
          <div className="flex flex-wrap gap-2 mb-2">
            {post.image_urls!.map(u => (
              // eslint-disable-next-line @next/next/no-img-element
              <img key={u} src={u} alt="Attached post media" className="w-20 h-20 object-cover rounded border border-border" />
            ))}
          </div>
        )}
        {post.video_url && <p className="text-xs mb-2 break-all"><span className="text-muted-foreground">Video: </span>{post.video_url}</p>}

        <dl className="grid grid-cols-2 gap-3 text-xs my-4 p-3 rounded-lg bg-muted/40">
          <div><dt className="text-muted-foreground">Owner</dt><dd className="font-medium text-foreground">{post.owner_name || 'Unassigned'}</dd></div>
          <div><dt className="text-muted-foreground">Campaign</dt><dd className="font-medium text-foreground">{post.campaign || '—'}</dd></div>
          <div><dt className="text-muted-foreground">Deadline</dt><dd className="font-medium text-foreground">{fmt(post.deadline)}</dd></div>
          <div><dt className="text-muted-foreground">Scheduled for</dt><dd className="font-medium text-foreground">{fmt(post.scheduled_date)}</dd></div>
          <div><dt className="text-muted-foreground">Published at</dt><dd className="font-medium text-foreground">{fmt(post.published_at)}</dd></div>
          <div><dt className="text-muted-foreground">Retries</dt><dd className="font-medium text-foreground">{post.retry_count || 0}</dd></div>
        </dl>

        {(post.status === 'Failed' || Object.keys(results).length > 0) && (
          <div className="mb-4">
            <h4 className="text-xs font-semibold text-muted-foreground mb-2">Publishing status</h4>
            <div className="space-y-2">
              {platforms.map(p => {
                const r = results[p];
                return (
                  <div key={p} className={`p-2.5 rounded-lg border text-xs ${r?.status === 'published' ? 'bg-green-50 border-green-200' : r?.status === 'failed' ? 'bg-red-50 border-red-200' : 'bg-muted/30 border-border'}`}>
                    <div className="flex items-center justify-between gap-2">
                      <span className={`badge ${PLATFORM_COLORS[p] || ''}`}>{p}</span>
                      <span className="font-semibold">{r?.status === 'published' ? 'Published' : r?.status === 'failed' ? 'Failed' : 'Pending'}</span>
                    </div>
                    {r?.status === 'failed' && (
                      <p className="mt-1 text-red-700 break-words">{r.error}{r.retryable === false ? ' (edit the post to fix this before retrying)' : ''}</p>
                    )}
                    {r?.status === 'published' && r.postUrl && (
                      <a href={r.postUrl} target="_blank" rel="noopener noreferrer" className="mt-1 inline-block text-primary underline break-all">View post</a>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}

        <div className="mb-4">
          <h4 className="text-xs font-semibold text-muted-foreground mb-2">Approval history</h4>
          {approvals.length === 0 ? (
            <p className="text-xs text-muted-foreground">No decisions recorded yet.</p>
          ) : (
            <ul className="space-y-2">
              {approvals.map(a => (
                <li key={a.id} className="p-2.5 rounded-lg border border-border text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-foreground">{a.decision}</span>
                    <span className="text-muted-foreground">{fmt(a.created_at)}</span>
                  </div>
                  <p className="text-muted-foreground">{a.reviewer_name} · {a.reviewer_role}</p>
                  {a.comment && <p className="mt-1 text-foreground">{a.comment}</p>}
                </li>
              ))}
            </ul>
          )}
        </div>

        {post.status === 'Changes Requested' && approvals[0]?.comment && (
          <div className="mb-4 p-2.5 rounded-lg bg-orange-50 border border-orange-200 text-xs text-orange-800">
            <span className="font-semibold">Requested changes: </span>{approvals[0].comment}
          </div>
        )}

        {canReview && post.status === 'In Review' && (
          <div className="mb-4 p-3 rounded-lg border border-border">
            <label className="block text-xs font-semibold text-muted-foreground mb-1.5">Review comment</label>
            <textarea rows={3} value={comment} onChange={e => setComment(e.target.value)} placeholder="Required when requesting changes"
              className="w-full px-3 py-2 text-sm border border-border rounded-lg bg-background focus:outline-none focus:ring-2 focus:ring-primary resize-none" />
            <div className="flex gap-2 mt-2">
              <button disabled={busy} onClick={() => props.onDecision('Approved', comment)} className="flex-1 px-3 py-2 rounded-lg bg-emerald-600 text-white text-xs font-medium hover:bg-emerald-700 disabled:opacity-50">Approve</button>
              <button disabled={busy || !comment.trim()} onClick={() => props.onDecision('Changes Requested', comment)} className="flex-1 px-3 py-2 rounded-lg bg-orange-500 text-white text-xs font-medium hover:bg-orange-600 disabled:opacity-50">Request changes</button>
            </div>
          </div>
        )}

        {canPublish && (post.status === 'Approved' || post.status === 'Scheduled') && (
          <div className="mb-4 p-3 rounded-lg border border-border">
            <label className="block text-xs font-semibold text-muted-foreground mb-1.5">Schedule</label>
            <input type="datetime-local" value={when} onChange={e => setWhen(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-border rounded-lg bg-background focus:outline-none focus:ring-2 focus:ring-primary" />
            <div className="flex gap-2 mt-2">
              <button disabled={busy || !when} onClick={() => props.onSchedule(when)} className="flex-1 px-3 py-2 rounded-lg bg-blue-600 text-white text-xs font-medium hover:bg-blue-700 disabled:opacity-50">{post.status === 'Scheduled' ? 'Reschedule' : 'Schedule'}</button>
              <button disabled={busy} onClick={props.onPublishNow} className="flex-1 px-3 py-2 rounded-lg bg-primary text-white text-xs font-medium hover:bg-primary/90 disabled:opacity-50">{busy ? 'Publishing…' : 'Publish now'}</button>
            </div>
          </div>
        )}

        {canPublish && post.status === 'Failed' && (
          <div className="mb-4">
            <button disabled={busy} onClick={props.onRetry} className="w-full px-3 py-2 rounded-lg bg-red-600 text-white text-xs font-medium hover:bg-red-700 disabled:opacity-50">
              {busy ? 'Retrying…' : `Retry failed ${failedPlatforms.length === 1 ? 'platform' : 'platforms'}${failedPlatforms.length ? ` (${failedPlatforms.join(', ')})` : ''}`}
            </button>
          </div>
        )}

        {canEdit && (
          <div className="flex flex-wrap gap-2 pt-3 border-t border-border">
            {(post.status === 'Draft' || post.status === 'Changes Requested') && (
              <button disabled={busy} onClick={props.onSubmitForReview} className="btn-primary text-xs">Submit for review</button>
            )}
            {post.status !== 'Published' && <button disabled={busy} onClick={props.onEdit} className="btn-secondary text-xs">Edit</button>}
            <button disabled={busy} onClick={props.onDuplicate} className="btn-secondary text-xs">Duplicate</button>
            <button disabled={busy} onClick={props.onDelete} className="px-3 py-2 rounded-lg text-xs font-medium text-red-600 border border-red-200 hover:bg-red-50">Delete</button>
          </div>
        )}
      </div>
    </div>
  );
}
