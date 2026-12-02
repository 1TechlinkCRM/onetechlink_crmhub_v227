'use client';
import React, { useEffect, useMemo, useState } from 'react';
import Icon from '@/components/ui/AppIcon';
import { createClient } from '@/lib/supabase/client';
import {
  SOCIAL_PLATFORMS,
  PLATFORM_LIMITS,
  PLATFORM_COLORS,
  buildFullCaption,
  normalizeHashtags,
  validateForPlatforms,
  hasBlockingProblems,
  SocialPlatform,
} from '@/lib/socialLimits';

export interface PostEditorValue {
  title: string;
  content: string;
  brand: string;
  platforms: string[];
  hashtags: string[];
  link_url: string;
  image_urls: string[];
  video_url: string;
  campaign: string;
  owner_id: string;
  owner_name: string;
  deadline: string;
  scheduled_date: string;
}

interface Member { id: string; full_name: string; role: string }

interface PostEditorProps {
  initial: PostEditorValue;
  isEdit: boolean;
  saving: boolean;
  members: Member[];
  brands: readonly string[];
  campaigns: string[];
  onCancel: () => void;
  onSave: (value: PostEditorValue, action: 'draft' | 'review' | 'schedule') => void;
  canSchedule: boolean;
}

export default function PostEditor({ initial, isEdit, saving, members, brands, campaigns, onCancel, onSave, canSchedule }: PostEditorProps) {
  const [v, setV] = useState<PostEditorValue>(initial);
  const [hashtagText, setHashtagText] = useState((initial.hashtags || []).join(' '));
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState('');

  useEffect(() => { setV(initial); setHashtagText((initial.hashtags || []).join(' ')); }, [initial]);

  const hashtags = useMemo(() => normalizeHashtags(hashtagText), [hashtagText]);
  const problems = useMemo(
    () => validateForPlatforms({ caption: v.content, title: v.title, hashtags, linkUrl: v.link_url, imageUrls: v.image_urls, videoUrl: v.video_url, platforms: v.platforms }),
    [v.content, v.title, hashtags, v.link_url, v.image_urls, v.video_url, v.platforms]
  );
  const blocked = hasBlockingProblems(problems);

  function togglePlatform(p: string) {
    setV(s => ({ ...s, platforms: s.platforms.includes(p) ? s.platforms.filter(x => x !== p) : [...s.platforms, p] }));
  }

  async function handleUpload(files: FileList | null) {
    if (!files || files.length === 0) return;
    setUploading(true);
    setUploadError('');
    try {
      const supabase = createClient();
      const urls: string[] = [];
      let videoUrl = '';
      for (const file of Array.from(files)) {
        const path = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}-${file.name.replace(/[^a-zA-Z0-9._-]/g, '_')}`;
        const { error } = await supabase.storage.from('social-media-assets').upload(path, file, { cacheControl: '3600', upsert: false });
        if (error) throw new Error(error.message);
        const { data } = supabase.storage.from('social-media-assets').getPublicUrl(path);
        if (file.type.startsWith('video/')) videoUrl = data.publicUrl;
        else urls.push(data.publicUrl);
      }
      setV(s => ({ ...s, image_urls: [...s.image_urls, ...urls], video_url: videoUrl || s.video_url }));
    } catch (e: any) {
      setUploadError(e?.message || 'Upload failed');
    } finally {
      setUploading(false);
    }
  }

  function submit(action: 'draft' | 'review' | 'schedule') {
    if (!v.content.trim() && !v.video_url) return;
    if (action !== 'draft' && v.platforms.length === 0) return;
    onSave({ ...v, hashtags }, action);
  }

  const inputCls = 'w-full px-3 py-2 text-sm border border-border rounded-lg bg-background focus:outline-none focus:ring-2 focus:ring-primary';
  const labelCls = 'block text-xs font-semibold text-muted-foreground mb-1.5';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-foreground/30 p-2">
      <div className="bg-card border border-border rounded-xl shadow-xl w-full max-w-3xl max-h-[92vh] overflow-y-auto p-5">
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-lg font-bold text-foreground">{isEdit ? 'Edit Post' : 'New Post'}</h2>
          <button onClick={onCancel} className="p-1.5 rounded hover:bg-muted transition-colors" aria-label="Close">
            <Icon name="XMarkIcon" size={18} />
          </button>
        </div>

        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className={labelCls}>Brand *</label>
              <select className={inputCls} value={v.brand} onChange={e => setV(s => ({ ...s, brand: e.target.value }))}>
                {brands.map(b => <option key={b}>{b}</option>)}
              </select>
            </div>
            <div>
              <label className={labelCls}>Campaign</label>
              <input className={inputCls} list="campaign-options" value={v.campaign} onChange={e => setV(s => ({ ...s, campaign: e.target.value }))} placeholder="e.g. Q4 Enrolment" />
              <datalist id="campaign-options">{campaigns.map(c => <option key={c} value={c} />)}</datalist>
            </div>
            <div>
              <label className={labelCls}>Content owner</label>
              <select className={inputCls} value={v.owner_id} onChange={e => { const m = members.find(x => x.id === e.target.value); setV(s => ({ ...s, owner_id: e.target.value, owner_name: m?.full_name || '' })); }}>
                <option value="">Unassigned</option>
                {members.map(m => <option key={m.id} value={m.id}>{m.full_name} ({m.role})</option>)}
              </select>
            </div>
          </div>

          <div>
            <label className={labelCls}>Platforms *</label>
            <div className="flex flex-wrap gap-2">
              {SOCIAL_PLATFORMS.map(p => {
                const on = v.platforms.includes(p);
                return (
                  <button type="button" key={p} onClick={() => togglePlatform(p)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${on ? `${PLATFORM_COLORS[p]} border-transparent ring-2 ring-primary` : 'bg-background border-border text-muted-foreground hover:text-foreground'}`}>
                    {p}
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <label className={labelCls}>Title {v.platforms.includes('YouTube') ? '(required for YouTube, max 100)' : '(optional)'}</label>
            <input className={inputCls} value={v.title} onChange={e => setV(s => ({ ...s, title: e.target.value }))} placeholder="Internal title / YouTube video title" />
          </div>

          <div>
            <label className={labelCls}>Caption *</label>
            <textarea className={`${inputCls} resize-y`} rows={5} value={v.content} onChange={e => setV(s => ({ ...s, content: e.target.value }))} placeholder="Write the post caption..." />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className={labelCls}>Hashtags</label>
              <input className={inputCls} value={hashtagText} onChange={e => setHashtagText(e.target.value)} placeholder="#techskills #learning" />
              <p className="text-xs text-muted-foreground mt-1">{hashtags.length} hashtag{hashtags.length === 1 ? '' : 's'}</p>
            </div>
            <div>
              <label className={labelCls}>Link</label>
              <input type="url" className={inputCls} value={v.link_url} onChange={e => setV(s => ({ ...s, link_url: e.target.value }))} placeholder="https://..." />
            </div>
          </div>

          <div>
            <label className={labelCls}>Images and video</label>
            <label className="flex flex-col items-center justify-center gap-1 border-2 border-dashed border-border rounded-lg p-4 cursor-pointer hover:bg-muted/30 transition-colors">
              <Icon name="PhotoIcon" size={22} className="text-muted-foreground" />
              <span className="text-xs text-muted-foreground">{uploading ? 'Uploading…' : 'Click to upload images or one video'}</span>
              <input type="file" multiple accept="image/*,video/*" className="hidden" onChange={e => handleUpload(e.target.files)} disabled={uploading} />
            </label>
            {uploadError && <p className="text-xs text-red-600 mt-1">{uploadError}</p>}
            <div className="mt-2">
              <label className={labelCls}>Or paste public media URLs</label>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <input className={inputCls} placeholder="Video URL (public)" value={v.video_url} onChange={e => setV(s => ({ ...s, video_url: e.target.value }))} />
                <input className={inputCls} placeholder="Add image URL and press Enter"
                  onKeyDown={e => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      const val = (e.target as HTMLInputElement).value.trim();
                      if (val) { setV(s => ({ ...s, image_urls: [...s.image_urls, val] })); (e.target as HTMLInputElement).value = ''; }
                    }
                  }} />
              </div>
            </div>
            {(v.image_urls.length > 0 || v.video_url) && (
              <div className="flex flex-wrap gap-2 mt-2">
                {v.image_urls.map((u, i) => (
                  <div key={u + i} className="flex items-center gap-1 px-2 py-1 rounded bg-muted text-xs max-w-[220px]">
                    <Icon name="PhotoIcon" size={12} />
                    <span className="truncate">{u.split('/').pop()}</span>
                    <button type="button" onClick={() => setV(s => ({ ...s, image_urls: s.image_urls.filter((_, j) => j !== i) }))} aria-label="Remove image"><Icon name="XMarkIcon" size={12} /></button>
                  </div>
                ))}
                {v.video_url && (
                  <div className="flex items-center gap-1 px-2 py-1 rounded bg-muted text-xs max-w-[220px]">
                    <Icon name="VideoCameraIcon" size={12} />
                    <span className="truncate">{v.video_url.split('/').pop()}</span>
                    <button type="button" onClick={() => setV(s => ({ ...s, video_url: '' }))} aria-label="Remove video"><Icon name="XMarkIcon" size={12} /></button>
                  </div>
                )}
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className={labelCls}>Content deadline</label>
              <input type="datetime-local" className={inputCls} value={v.deadline} onChange={e => setV(s => ({ ...s, deadline: e.target.value }))} />
            </div>
            <div>
              <label className={labelCls}>Publish date and time</label>
              <input type="datetime-local" className={inputCls} value={v.scheduled_date} onChange={e => setV(s => ({ ...s, scheduled_date: e.target.value }))} />
            </div>
          </div>

          {v.platforms.length > 0 && (
            <div className="rounded-lg border border-border divide-y divide-border">
              {v.platforms.map(p => {
                const list = problems[p] || [];
                const limit = PLATFORM_LIMITS[p as SocialPlatform];
                const len = buildFullCaption(v.content, hashtags, limit?.allowsLink ? v.link_url : undefined).length;
                return (
                  <div key={p} className="p-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className={`badge ${PLATFORM_COLORS[p]}`}>{p}</span>
                      <span className={`text-xs ${limit && len > limit.maxCaption ? 'text-red-600 font-semibold' : 'text-muted-foreground'}`}>{len} / {limit?.maxCaption}</span>
                    </div>
                    <p className="text-xs text-muted-foreground mt-1">{limit?.note}</p>
                    {list.length > 0 && (
                      <ul className="mt-1 space-y-0.5">
                        {list.map(m => <li key={m} className="text-xs text-red-600 flex gap-1"><Icon name="ExclamationTriangleIcon" size={12} className="mt-0.5 flex-shrink-0" />{m}</li>)}
                      </ul>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div className="flex flex-wrap justify-end gap-2 pt-5">
          <button type="button" onClick={onCancel} className="btn-secondary text-xs">Cancel</button>
          <button type="button" disabled={saving || !v.content.trim() && !v.video_url} onClick={() => submit('draft')} className="btn-secondary text-xs disabled:opacity-50">Save draft</button>
          <button type="button" disabled={saving || blocked || v.platforms.length === 0 || !v.content.trim() && !v.video_url} onClick={() => submit('review')} className="btn-primary text-xs disabled:opacity-50">
            {saving ? 'Saving…' : 'Submit for review'}
          </button>
          {canSchedule && (
            <button type="button" disabled={saving || blocked || v.platforms.length === 0 || !v.scheduled_date} onClick={() => submit('schedule')}
              className="px-3 py-2 rounded-lg bg-blue-600 text-white text-xs font-medium hover:bg-blue-700 transition-colors disabled:opacity-50"
              title={!v.scheduled_date ? 'Set a publish date and time first' : 'Approve and schedule'}>
              Approve and schedule
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
