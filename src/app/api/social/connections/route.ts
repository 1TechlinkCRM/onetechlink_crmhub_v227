import { NextRequest, NextResponse } from 'next/server';
import { adminClient, getCaller } from '@/lib/socialServer';
import { SOCIAL_PLATFORMS } from '@/lib/socialLimits';

const MANAGE_ROLES = ['CRM Admin', 'Head of Digital Media'];

export async function GET(req: NextRequest) {
  const admin = adminClient();
  const caller = await getCaller(req, admin);
  if (!caller) return NextResponse.json({ error: 'Not authenticated' }, { status: 401 });
  const { data, error } = await admin.from('social_connections').select('platform, brand, account_label, account_id, access_token, expires_at');
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  const safe = (data || []).map(c => ({
    platform: c.platform,
    brand: c.brand,
    accountLabel: c.account_label,
    accountId: c.account_id,
    isConnected: !!c.access_token,
    expiresAt: c.expires_at,
  }));
  return NextResponse.json({ connections: safe });
}

export async function POST(req: NextRequest) {
  const admin = adminClient();
  const caller = await getCaller(req, admin);
  if (!caller) return NextResponse.json({ error: 'Not authenticated' }, { status: 401 });
  if (!MANAGE_ROLES.includes(caller.role)) return NextResponse.json({ error: 'Only the Head of Digital Media can manage connections' }, { status: 403 });

  const body = await req.json();
  const { platform, brand, accountLabel, accountId, accessToken, refreshToken, extra, expiresAt } = body || {};
  if (!SOCIAL_PLATFORMS.includes(platform)) return NextResponse.json({ error: 'Unsupported platform' }, { status: 400 });
  if (!brand) return NextResponse.json({ error: 'brand is required' }, { status: 400 });

  const row: Record<string, any> = {
    platform,
    brand,
    account_label: accountLabel || '',
    account_id: accountId || null,
    extra: extra || {},
    expires_at: expiresAt || null,
    created_by: caller.id,
    updated_at: new Date().toISOString(),
  };
  if (accessToken) row.access_token = accessToken;
  if (refreshToken) row.refresh_token = refreshToken;

  const { error } = await admin.from('social_connections').upsert(row, { onConflict: 'platform,brand' });
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true });
}

export async function DELETE(req: NextRequest) {
  const admin = adminClient();
  const caller = await getCaller(req, admin);
  if (!caller) return NextResponse.json({ error: 'Not authenticated' }, { status: 401 });
  if (!MANAGE_ROLES.includes(caller.role)) return NextResponse.json({ error: 'Only the Head of Digital Media can manage connections' }, { status: 403 });
  const { platform, brand } = await req.json();
  const { error } = await admin.from('social_connections').delete().eq('platform', platform).eq('brand', brand);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true });
}
