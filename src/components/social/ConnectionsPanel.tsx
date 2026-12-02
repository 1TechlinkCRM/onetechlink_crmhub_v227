'use client';
import React, { useCallback, useEffect, useState } from 'react';
import Icon from '@/components/ui/AppIcon';
import {
  SocialConnectionInfo,
  fetchSocialConnections,
  saveSocialConnection,
  removeSocialConnection,
} from '@/lib/supabase/crmService';
import { SOCIAL_PLATFORMS, PLATFORM_COLORS, PLATFORM_LIMITS } from '@/lib/socialLimits';

interface ConnectionsPanelProps {
  brands: readonly string[];
  canManage: boolean;
}

const FIELD_HELP: Record<string, { id: string; token: string; extra?: string }> = {
  Facebook: { id: 'Facebook Page ID', token: 'Page access token (pages_manage_posts)' },
  Instagram: { id: 'Instagram Business account ID', token: 'Access token (instagram_content_publish)' },
  LinkedIn: { id: 'Author URN, e.g. urn:li:organization:123456', token: 'Access token (w_organization_social)' },
  X: { id: 'Account handle (label only)', token: 'OAuth 2.0 user token (tweet.write, media.write)' },
  TikTok: { id: 'Open ID (optional)', token: 'User access token (video.publish)' },
  YouTube: { id: 'Channel ID (optional)', token: 'OAuth access token (youtube.upload)' },
};

export default function ConnectionsPanel({ brands, canManage }: ConnectionsPanelProps) {
  const [connections, setConnections] = useState<SocialConnectionInfo[]>([]);
  const [brand, setBrand] = useState<string>(brands[0]);
  const [editing, setEditing] = useState<string | null>(null);
  const [accountId, setAccountId] = useState('');
  const [label, setLabel] = useState('');
  const [token, setToken] = useState('');
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => setConnections(await fetchSocialConnections()), []);
  useEffect(() => { load(); }, [load]);

  const find = (p: string) => connections.find(c => c.platform === p && c.brand === brand);

  async function save(platform: string) {
    setBusy(true);
    setMsg('');
    const res = await saveSocialConnection({ platform, brand, accountLabel: label, accountId, accessToken: token || undefined });
    setBusy(false);
    if (!res.ok) { setMsg(res.error || 'Failed to save'); return; }
    setEditing(null); setToken(''); setAccountId(''); setLabel('');
    load();
  }

  return (
    <div className="p-4 space-y-4">
      <div className="p-3 rounded-lg bg-blue-50 border border-blue-200 text-xs text-blue-800">
        Each network is posted to directly through its own API. Tokens are stored server-side and are never shown again after saving.
      </div>
      <div className="flex items-center gap-1 bg-muted rounded-lg p-1 w-fit">
        {brands.map(b => (
          <button key={b} onClick={() => setBrand(b)} className={`px-2.5 py-1 rounded-md text-xs font-medium ${brand === b ? 'bg-primary text-white' : 'text-muted-foreground hover:text-foreground'}`}>{b}</button>
        ))}
      </div>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        {SOCIAL_PLATFORMS.map(p => {
          const c = find(p);
          const help = FIELD_HELP[p];
          return (
            <div key={p} className="border border-border rounded-lg p-3">
              <div className="flex items-center justify-between gap-2">
                <span className={`badge ${PLATFORM_COLORS[p]}`}>{p}</span>
                <span className={`text-xs font-semibold ${c?.isConnected ? 'text-green-600' : 'text-muted-foreground'}`}>{c?.isConnected ? 'Connected' : 'Not connected'}</span>
              </div>
              <p className="text-xs text-muted-foreground mt-1.5">{PLATFORM_LIMITS[p].note}</p>
              {c?.isConnected && <p className="text-xs mt-1 text-foreground">{c.accountLabel || c.accountId}</p>}
              {canManage && editing !== p && (
                <div className="flex gap-2 mt-2">
                  <button onClick={() => { setEditing(p); setAccountId(c?.accountId || ''); setLabel(c?.accountLabel || ''); setMsg(''); }} className="btn-secondary text-xs">{c?.isConnected ? 'Update' : 'Connect'}</button>
                  {c?.isConnected && <button onClick={async () => { await removeSocialConnection(p, brand); load(); }} className="px-3 py-2 rounded-lg text-xs text-red-600 border border-red-200 hover:bg-red-50">Disconnect</button>}
                </div>
              )}
              {canManage && editing === p && (
                <div className="mt-2 space-y-2">
                  <input value={label} onChange={e => setLabel(e.target.value)} placeholder="Account name (display)" className="w-full px-2 py-1.5 text-xs border border-border rounded bg-background" />
                  <input value={accountId} onChange={e => setAccountId(e.target.value)} placeholder={help.id} className="w-full px-2 py-1.5 text-xs border border-border rounded bg-background" />
                  <input type="password" value={token} onChange={e => setToken(e.target.value)} placeholder={help.token} className="w-full px-2 py-1.5 text-xs border border-border rounded bg-background" autoComplete="off" />
                  {msg && <p className="text-xs text-red-600">{msg}</p>}
                  <div className="flex gap-2">
                    <button disabled={busy} onClick={() => save(p)} className="btn-primary text-xs">{busy ? 'Saving…' : 'Save'}</button>
                    <button onClick={() => setEditing(null)} className="btn-secondary text-xs">Cancel</button>
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>
      {!canManage && <p className="text-xs text-muted-foreground flex items-center gap-1"><Icon name="LockClosedIcon" size={12} />Only the Head of Digital Media can change connections.</p>}
    </div>
  );
}
