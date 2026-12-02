import { NextRequest, NextResponse } from 'next/server';
import { adminClient, getCaller, publishPost, PUBLISH_ROLES } from '@/lib/socialServer';

export const maxDuration = 300;

// Publishes all due Scheduled posts. Callable by a signed-in team member (the Calendar
// triggers it while open) or by an external cron using the CRON_SECRET header.
export async function POST(req: NextRequest) {
  try {
    const admin = adminClient();
    const cronSecret = process.env.CRON_SECRET;
    const isCron = !!cronSecret && req.headers.get('x-cron-secret') === cronSecret;
    if (!isCron) {
      const caller = await getCaller(req, admin);
      if (!caller) return NextResponse.json({ error: 'Not authenticated' }, { status: 401 });
      if (!PUBLISH_ROLES.includes(caller.role)) return NextResponse.json({ error: 'Your role cannot publish posts' }, { status: 403 });
    }

    const { data: due, error } = await admin
      .from('social_posts')
      .select('*')
      .eq('status', 'Scheduled')
      .lte('scheduled_date', new Date().toISOString())
      .limit(10);
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });

    const processed: Array<{ id: string; status: string }> = [];
    for (const post of due || []) {
      // Claim the post first so two callers never publish it twice
      const { data: claimed } = await admin
        .from('social_posts')
        .update({ status: 'Approved', updated_at: new Date().toISOString() })
        .eq('id', post.id)
        .eq('status', 'Scheduled')
        .select('id')
        .maybeSingle();
      if (!claimed) continue;
      const out = await publishPost(admin, { ...post, status: 'Approved' }, false);
      processed.push({ id: post.id, status: out.status });
    }
    return NextResponse.json({ processed });
  } catch (e: any) {
    return NextResponse.json({ error: e?.message || 'Scheduler failed' }, { status: 500 });
  }
}
