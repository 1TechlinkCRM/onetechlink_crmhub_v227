export const SOCIAL_PLATFORMS = ['Facebook', 'Instagram', 'LinkedIn', 'X', 'TikTok', 'YouTube'] as const;
export type SocialPlatform = (typeof SOCIAL_PLATFORMS)[number];

export const POST_STATUSES = [
  'Draft',
  'In Review',
  'Changes Requested',
  'Approved',
  'Scheduled',
  'Published',
  'Failed',
] as const;
export type PostStatus = (typeof POST_STATUSES)[number];

export interface PlatformLimit {
  maxCaption: number;
  maxHashtags: number;
  maxImages: number;
  allowsVideo: boolean;
  requiresMedia: 'none' | 'image_or_video' | 'video' | 'image';
  allowsLink: boolean;
  maxPostsPerDay: number;
  note: string;
}

// Limits reflect each network's published API constraints.
export const PLATFORM_LIMITS: Record<SocialPlatform, PlatformLimit> = {
  Facebook: { maxCaption: 63206, maxHashtags: 30, maxImages: 10, allowsVideo: true, requiresMedia: 'none', allowsLink: true, maxPostsPerDay: 25, note: 'Page posts via Graph API' },
  Instagram: { maxCaption: 2200, maxHashtags: 30, maxImages: 10, allowsVideo: true, requiresMedia: 'image_or_video', allowsLink: false, maxPostsPerDay: 25, note: 'Requires an image or video; links in captions are not clickable; 25 API posts per 24h' },
  LinkedIn: { maxCaption: 3000, maxHashtags: 30, maxImages: 1, allowsVideo: true, requiresMedia: 'none', allowsLink: true, maxPostsPerDay: 100, note: 'Posts API; 3,000 character commentary' },
  X: { maxCaption: 280, maxHashtags: 10, maxImages: 4, allowsVideo: true, requiresMedia: 'none', allowsLink: true, maxPostsPerDay: 100, note: '280 characters including hashtags and links; up to 4 images' },
  TikTok: { maxCaption: 2200, maxHashtags: 30, maxImages: 0, allowsVideo: true, requiresMedia: 'video', allowsLink: false, maxPostsPerDay: 15, note: 'Video required; unaudited apps can post private only; ~15 posts per day' },
  YouTube: { maxCaption: 5000, maxHashtags: 15, maxImages: 0, allowsVideo: true, requiresMedia: 'video', allowsLink: true, maxPostsPerDay: 6, note: 'Video required; title up to 100 chars; daily quota limits uploads' },
};

export const PLATFORM_COLORS: Record<string, string> = {
  Instagram: 'bg-pink-100 text-pink-700',
  TikTok: 'bg-gray-900 text-white',
  Facebook: 'bg-blue-100 text-blue-700',
  X: 'bg-gray-200 text-gray-800',
  LinkedIn: 'bg-sky-100 text-sky-700',
  YouTube: 'bg-red-100 text-red-700',
};

export const STATUS_COLORS: Record<string, string> = {
  Draft: 'bg-gray-100 text-gray-600',
  'In Review': 'bg-amber-100 text-amber-700',
  'Changes Requested': 'bg-orange-100 text-orange-700',
  Approved: 'bg-emerald-100 text-emerald-700',
  Scheduled: 'bg-blue-100 text-blue-700',
  Published: 'bg-green-100 text-green-700',
  Failed: 'bg-red-100 text-red-700',
};

export interface PostDraftInput {
  caption: string;
  title?: string;
  hashtags: string[];
  linkUrl?: string;
  imageUrls: string[];
  videoUrl?: string;
  platforms: string[];
}

export function buildFullCaption(caption: string, hashtags: string[], linkUrl?: string): string {
  const tags = (hashtags || []).map(h => (h.startsWith('#') ? h : `#${h}`)).join(' ');
  return [caption?.trim(), linkUrl?.trim(), tags].filter(Boolean).join('\n\n');
}

export function normalizeHashtags(raw: string): string[] {
  return Array.from(
    new Set(
      raw
        .split(/[\s,]+/)
        .map(t => t.trim().replace(/^#+/, ''))
        .filter(Boolean)
        .map(t => `#${t}`)
    )
  );
}

// Returns a map of platform -> list of problems. Empty arrays mean valid.
export function validateForPlatforms(input: PostDraftInput): Record<string, string[]> {
  const result: Record<string, string[]> = {};
  const hasVideo = !!input.videoUrl?.trim();
  const imageCount = input.imageUrls?.length || 0;
  for (const p of input.platforms || []) {
    const limit = PLATFORM_LIMITS[p as SocialPlatform];
    const problems: string[] = [];
    if (!limit) {
      result[p] = [`${p} is not a supported platform`];
      continue;
    }
    const full = buildFullCaption(input.caption, input.hashtags, limit.allowsLink ? input.linkUrl : undefined);
    if (!input.caption?.trim() && limit.requiresMedia === 'none') problems.push('Caption is required');
    if (full.length > limit.maxCaption) problems.push(`Caption is ${full.length} characters; ${p} allows ${limit.maxCaption}`);
    if ((input.hashtags?.length || 0) > limit.maxHashtags) problems.push(`${input.hashtags.length} hashtags; ${p} allows ${limit.maxHashtags}`);
    if (imageCount > limit.maxImages) problems.push(limit.maxImages === 0 ? `${p} does not support image posts` : `${imageCount} images; ${p} allows ${limit.maxImages}`);
    if (hasVideo && !limit.allowsVideo) problems.push(`${p} does not support video`);
    if (limit.requiresMedia === 'video' && !hasVideo) problems.push(`${p} requires a video`);
    if (limit.requiresMedia === 'image_or_video' && !hasVideo && imageCount === 0) problems.push(`${p} requires an image or a video`);
    if (limit.requiresMedia === 'image' && imageCount === 0) problems.push(`${p} requires an image`);
    if (hasVideo && imageCount > 0 && (p === 'LinkedIn' || p === 'X' || p === 'Facebook')) problems.push(`${p} cannot mix images and video in one post`);
    if (input.linkUrl && !limit.allowsLink) problems.push(`${p} does not support clickable links; the link will be omitted`);
    if (p === 'YouTube' && (input.title || '').length > 100) problems.push('YouTube title must be 100 characters or fewer');
    if (p === 'YouTube' && !input.title?.trim()) problems.push('YouTube requires a title');
    result[p] = problems.filter(x => !x.includes('will be omitted') || true);
  }
  return result;
}

export function hasBlockingProblems(map: Record<string, string[]>): boolean {
  return Object.values(map).some(list => list.some(p => !p.includes('will be omitted')));
}
