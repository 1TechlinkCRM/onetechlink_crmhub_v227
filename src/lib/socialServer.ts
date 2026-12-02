import { NextRequest } from 'next/server';
import { createClient, SupabaseClient } from '@supabase/supabase-js';
import { publishToPlatform, Connection } from '@/lib/socialPublishers';
import { PLATFORM_LIMITS, SocialPlatform, validateForPlatforms, hasBlockingProblems } from '@/lib/socialLimits';

export function adminClient(): SupabaseClient {
  return createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}

export async function getCaller(req: NextRequest, admin: SupabaseClient) {
  const header = req.headers.get('authorization') || '';
  const token = header.replace(/^Bearer\s+/i, '');
  if (!token) return null;
  const { data, error } = await admin.auth.getUser(token);
  if (error || !data?.user) return null;
  const { data: profile } = await admin.from('user_profiles').select('id, full_name, role, is_active').eq('id', data.user.id).maybeSingle();
  if (!profile || profile.is_active === false) return null;
  return profile as { id: string; full_name: string; role: string; is_active: boolean };
}

export const PUBLISH_ROLES = ['CRM Admin', 'Head of Digital Media', 'Digital Marketing', 'Social Media Manager'];

interface PostRecord {
  id: string;
  title?: string | null;
  content: string;
  brand: string;
  platforms: string[] | null;
  platform: string;
  hashtags: string[] | null;
  link_url: string | null;
  image_urls: string[] | null;
  video_url: string | null;
  platform_results: Record<string, any> | null;
  retry_count: number | null;
}

// Publishes one post to all its selected platforms. Only platforms that have not
// already succeeded are attempted, so a retry never double-posts.
export async function publishPost(admin: SupabaseClient, post: PostRecord, onlyFailed: boolean) {
  const platforms = post.platforms && post.platforms.length ? post.platforms : [post.platform];
  const results: Record<string, any> = { ...(post.platform_results || {}) };

  const problems = validateForPlatforms({
    caption: post.content,
    title: post.title || undefined,
    hashtags: post.hashtags || [],
    linkUrl: post.link_url || undefined,
    imageUrls: post.image_urls || [],
    videoUrl: post.video_url || undefined,
    platforms,
  });

  // Daily limit check per platform (published in the last 24h by this system)
  const since = new Date(Date.now() - 24 * 3600 * 1000).toISOString();
  const { data: recent } = await admin.from('social_posts').select('platform_results').gte('published_at', since).eq('brand', post.brand);

  for (const p of platforms) {
    if (results[p]?.status === 'published') continue;
    if (onlyFailed && results[p] && results[p].status !== 'failed') continue;

    const blocking = (problems[p] || []).filter(x => !x.includes('will be omitted'));
    if (blocking.length) {
      results[p] = { status: 'failed', error: blocking.join('; '), retryable: false, at: new Date().toISOString() };
      continue;
    }

    const limit = PLATFORM_LIMITS[p as SocialPlatform];
    const usedToday = (recent || []).reduce((n, r: any) => n + (r.platform_results?.[p]?.status === 'published' ? 1 : 0), 0);
    if (limit && usedToday >= limit.maxPostsPerDay) {
      results[p] = { status: 'failed', error: `Daily publishing limit reached for ${p} (${limit.maxPostsPerDay} per 24h).`, retryable: true, at: new Date().toISOString() };
      continue;
    }

    const { data: conn } = await admin.from('social_connections').select('*').eq('platform', p).eq('brand', post.brand).maybeSingle();
    const outcome = await publishToPlatform(
      p,
      {
        title: post.title || undefined,
        caption: post.content,
        hashtags: post.hashtags || [],
        linkUrl: post.link_url || undefined,
        imageUrls: post.image_urls || [],
        videoUrl: post.video_url || undefined,
      },
      (conn as Connection) || null
    );
    results[p] = outcome.ok
      ? { status: 'published', platformPostId: outcome.platformPostId, postUrl: outcome.postUrl, at: new Date().toISOString() }
      : { status: 'failed', error: outcome.error, retryable: !!outcome.retryable, at: new Date().toISOString() };
  }

  const states = platforms.map(p => results[p]?.status);
  const allPublished = states.every(s => s === 'published');
  const anyPublished = states.some(s => s === 'published');
  const errors = platforms.filter(p => results[p]?.status === 'failed').map(p => `${p}: ${results[p].error}`);
  const firstUrl = platforms.map(p => results[p]?.postUrl).find(Boolean);
  const firstId = platforms.map(p => results[p]?.platformPostId).find(Boolean);

  const update: Record<string, any> = {
    platform_results: results,
    status: allPublished ? 'Published' : 'Failed',
    last_error: errors.length ? errors.join(' | ') : null,
    retry_count: onlyFailed ? (post.retry_count || 0) + 1 : post.retry_count || 0,
    updated_at: new Date().toISOString(),
  };
  if (anyPublished) update.published_at = new Date().toISOString();
  if (firstUrl) update.post_url = firstUrl;
  if (firstId) update.post_id_on_platform = firstId;

  const { error } = await admin.from('social_posts').update(update).eq('id', post.id);
  return { results, status: update.status as string, error: error?.message, blocking: hasBlockingProblems(problems) };
}
