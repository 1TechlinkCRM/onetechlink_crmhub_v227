import { NextRequest, NextResponse } from 'next/server';
import { adminClient, getCaller, publishPost, PUBLISH_ROLES } from '@/lib/socialServer';

export const maxDuration = 300;

export async function POST(req: NextRequest) {
  try {
    const admin = adminClient();
    const caller = await getCaller(req, admin);
    if (!caller) return NextResponse.json({ error: 'Not authenticated' }, { status: 401 });
    if (!PUBLISH_ROLES.includes(caller.role)) return NextResponse.json({ error: 'Your role cannot publish posts' }, { status: 403 });

    const { postId, retry } = (await req.json()) as { postId?: string; retry?: boolean };
    if (!postId) return NextResponse.json({ error: 'postId is required' }, { status: 400 });

    const { data: post, error } = await admin.from('social_posts').select('*').eq('id', postId).maybeSingle();
    if (error || !post) return NextResponse.json({ error: 'Post not found' }, { status: 404 });

    if (retry) {
      if (post.status !== 'Failed') return NextResponse.json({ error: 'Only failed posts can be retried' }, { status: 400 });
    } else if (!['Approved', 'Scheduled'].includes(post.status)) {
      return NextResponse.json({ error: 'Only Approved or Scheduled posts can be published. Get the post approved first.' }, { status: 400 });
    }

    const outcome = await publishPost(admin, post, !!retry);
    return NextResponse.json({ status: outcome.status, results: outcome.results, error: outcome.error });
  } catch (e: any) {
    return NextResponse.json({ error: e?.message || 'Publishing failed' }, { status: 500 });
  }
}
