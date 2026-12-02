import { buildFullCaption, PLATFORM_LIMITS, SocialPlatform } from '@/lib/socialLimits';

export interface PublishInput {
  title?: string;
  caption: string;
  hashtags: string[];
  linkUrl?: string;
  imageUrls: string[];
  videoUrl?: string;
}

export interface Connection {
  platform: string;
  account_id?: string | null;
  access_token?: string | null;
  refresh_token?: string | null;
  extra?: Record<string, any> | null;
}

export interface PublishOutcome {
  ok: boolean;
  platformPostId?: string;
  postUrl?: string;
  error?: string;
  retryable?: boolean;
}

const GRAPH = 'https://graph.facebook.com/v21.0';

async function safeJson(res: Response): Promise<any> {
  const text = await res.text();
  try {
    return JSON.parse(text);
  } catch {
    return { raw: text };
  }
}

function fail(message: string, retryable = false): PublishOutcome {
  return { ok: false, error: message, retryable };
}

function httpRetryable(status: number): boolean {
  return status === 429 || status >= 500;
}

// ─── Facebook Page (Graph API) ───────────────────────────────────────────────
async function publishFacebook(input: PublishInput, conn: Connection): Promise<PublishOutcome> {
  const pageId = conn.account_id;
  const token = conn.access_token;
  if (!pageId || !token) return fail('Facebook is not connected. Add the Page ID and Page access token.');
  const message = buildFullCaption(input.caption, input.hashtags);
  let url = `${GRAPH}/${pageId}/feed`;
  const params = new URLSearchParams({ access_token: token });

  if (input.videoUrl) {
    url = `${GRAPH}/${pageId}/videos`;
    params.set('file_url', input.videoUrl);
    params.set('description', message);
    if (input.title) params.set('title', input.title);
  } else if (input.imageUrls.length === 1) {
    url = `${GRAPH}/${pageId}/photos`;
    params.set('url', input.imageUrls[0]);
    params.set('caption', message);
  } else if (input.imageUrls.length > 1) {
    const ids: string[] = [];
    for (const img of input.imageUrls) {
      const r = await fetch(`${GRAPH}/${pageId}/photos`, {
        method: 'POST',
        body: new URLSearchParams({ access_token: token, url: img, published: 'false' }),
      });
      const j = await safeJson(r);
      if (!r.ok || !j.id) return fail(`Facebook photo upload failed: ${j?.error?.message || 'unknown error'}`, httpRetryable(r.status));
      ids.push(j.id);
    }
    params.set('message', message);
    ids.forEach((id, i) => params.set(`attached_media[${i}]`, JSON.stringify({ media_fbid: id })));
  } else {
    params.set('message', message);
    if (input.linkUrl) params.set('link', input.linkUrl);
  }

  const res = await fetch(url, { method: 'POST', body: params });
  const json = await safeJson(res);
  if (!res.ok) return fail(`Facebook: ${json?.error?.message || `HTTP ${res.status}`}`, httpRetryable(res.status));
  const id = json.post_id || json.id;
  return { ok: true, platformPostId: id, postUrl: id ? `https://www.facebook.com/${id}` : undefined };
}

// ─── Instagram (Graph API content publishing) ────────────────────────────────
async function publishInstagram(input: PublishInput, conn: Connection): Promise<PublishOutcome> {
  const igId = conn.account_id;
  const token = conn.access_token;
  if (!igId || !token) return fail('Instagram is not connected. Add the Instagram Business account ID and access token.');
  const caption = buildFullCaption(input.caption, input.hashtags);

  async function createContainer(extra: Record<string, string>): Promise<{ id?: string; err?: PublishOutcome }> {
    const res = await fetch(`${GRAPH}/${igId}/media`, {
      method: 'POST',
      body: new URLSearchParams({ access_token: token!, ...extra }),
    });
    const json = await safeJson(res);
    if (!res.ok || !json.id) return { err: fail(`Instagram: ${json?.error?.message || `HTTP ${res.status}`}`, httpRetryable(res.status)) };
    return { id: json.id };
  }

  async function waitReady(containerId: string): Promise<PublishOutcome | null> {
    for (let i = 0; i < 20; i++) {
      const res = await fetch(`${GRAPH}/${containerId}?fields=status_code&access_token=${encodeURIComponent(token!)}`);
      const json = await safeJson(res);
      if (json.status_code === 'FINISHED') return null;
      if (json.status_code === 'ERROR' || json.status_code === 'EXPIRED') return fail(`Instagram media processing failed (${json.status_code})`);
      await new Promise(r => setTimeout(r, 3000));
    }
    return fail('Instagram media is still processing. Retry in a few minutes.', true);
  }

  let containerId: string | undefined;
  if (input.videoUrl) {
    const c = await createContainer({ media_type: 'REELS', video_url: input.videoUrl, caption });
    if (c.err) return c.err;
    containerId = c.id;
  } else if (input.imageUrls.length === 1) {
    const c = await createContainer({ image_url: input.imageUrls[0], caption });
    if (c.err) return c.err;
    containerId = c.id;
  } else if (input.imageUrls.length > 1) {
    const children: string[] = [];
    for (const img of input.imageUrls) {
      const c = await createContainer({ image_url: img, is_carousel_item: 'true' });
      if (c.err) return c.err;
      children.push(c.id!);
    }
    const c = await createContainer({ media_type: 'CAROUSEL', children: children.join(','), caption });
    if (c.err) return c.err;
    containerId = c.id;
  } else {
    return fail('Instagram requires at least one image or a video.');
  }

  const notReady = await waitReady(containerId!);
  if (notReady) return notReady;

  const pub = await fetch(`${GRAPH}/${igId}/media_publish`, {
    method: 'POST',
    body: new URLSearchParams({ access_token: token, creation_id: containerId! }),
  });
  const pj = await safeJson(pub);
  if (!pub.ok || !pj.id) return fail(`Instagram publish: ${pj?.error?.message || `HTTP ${pub.status}`}`, httpRetryable(pub.status));

  let permalink: string | undefined;
  try {
    const pr = await fetch(`${GRAPH}/${pj.id}?fields=permalink&access_token=${encodeURIComponent(token)}`);
    permalink = (await safeJson(pr)).permalink;
  } catch {
    permalink = undefined;
  }
  return { ok: true, platformPostId: pj.id, postUrl: permalink };
}

// ─── LinkedIn (Posts API) ────────────────────────────────────────────────────
const LI_VERSION = process.env.LINKEDIN_API_VERSION || '202510';

function liHeaders(token: string): Record<string, string> {
  return {
    Authorization: `Bearer ${token}`,
    'X-Restli-Protocol-Version': '2.0.0',
    'Linkedin-Version': LI_VERSION,
    'Content-Type': 'application/json',
  };
}

async function linkedInUploadImage(author: string, token: string, imageUrl: string): Promise<{ urn?: string; err?: PublishOutcome }> {
  const init = await fetch('https://api.linkedin.com/rest/images?action=initializeUpload', {
    method: 'POST',
    headers: liHeaders(token),
    body: JSON.stringify({ initializeUploadRequest: { owner: author } }),
  });
  const ij = await safeJson(init);
  if (!init.ok || !ij?.value?.uploadUrl) return { err: fail(`LinkedIn image init: ${ij?.message || `HTTP ${init.status}`}`, httpRetryable(init.status)) };
  const src = await fetch(imageUrl);
  if (!src.ok) return { err: fail(`Could not download image: ${imageUrl}`) };
  const buf = Buffer.from(await src.arrayBuffer());
  const up = await fetch(ij.value.uploadUrl, { method: 'PUT', headers: { Authorization: `Bearer ${token}` }, body: buf });
  if (!up.ok) return { err: fail(`LinkedIn image upload failed (HTTP ${up.status})`, httpRetryable(up.status)) };
  return { urn: ij.value.image };
}

async function linkedInUploadVideo(author: string, token: string, videoUrl: string): Promise<{ urn?: string; err?: PublishOutcome }> {
  const src = await fetch(videoUrl);
  if (!src.ok) return { err: fail(`Could not download video: ${videoUrl}`) };
  const buf = Buffer.from(await src.arrayBuffer());
  const init = await fetch('https://api.linkedin.com/rest/videos?action=initializeUpload', {
    method: 'POST',
    headers: liHeaders(token),
    body: JSON.stringify({ initializeUploadRequest: { owner: author, fileSizeBytes: buf.length, uploadCaptions: false, uploadThumbnail: false } }),
  });
  const ij = await safeJson(init);
  if (!init.ok || !ij?.value?.uploadInstructions) return { err: fail(`LinkedIn video init: ${ij?.message || `HTTP ${init.status}`}`, httpRetryable(init.status)) };
  const etags: string[] = [];
  for (const ins of ij.value.uploadInstructions as Array<{ uploadUrl: string; firstByte: number; lastByte: number }>) {
    const part = buf.subarray(ins.firstByte, ins.lastByte + 1);
    const up = await fetch(ins.uploadUrl, { method: 'PUT', headers: { 'Content-Type': 'application/octet-stream' }, body: part });
    if (!up.ok) return { err: fail(`LinkedIn video upload failed (HTTP ${up.status})`, httpRetryable(up.status)) };
    etags.push(up.headers.get('etag') || '');
  }
  const fin = await fetch('https://api.linkedin.com/rest/videos?action=finalizeUpload', {
    method: 'POST',
    headers: liHeaders(token),
    body: JSON.stringify({ finalizeUploadRequest: { video: ij.value.video, uploadToken: ij.value.uploadToken || '', uploadedPartIds: etags } }),
  });
  if (!fin.ok) {
    const fj = await safeJson(fin);
    return { err: fail(`LinkedIn video finalize: ${fj?.message || `HTTP ${fin.status}`}`, httpRetryable(fin.status)) };
  }
  return { urn: ij.value.video };
}

async function publishLinkedIn(input: PublishInput, conn: Connection): Promise<PublishOutcome> {
  const author = conn.account_id; // urn:li:organization:123 or urn:li:person:abc
  const token = conn.access_token;
  if (!author || !token) return fail('LinkedIn is not connected. Add the author URN and access token.');
  const authorUrn = author.startsWith('urn:') ? author : `urn:li:organization:${author}`;
  const commentary = buildFullCaption(input.caption, input.hashtags, input.linkUrl);

  const body: Record<string, any> = {
    author: authorUrn,
    commentary,
    visibility: 'PUBLIC',
    distribution: { feedDistribution: 'MAIN_FEED', targetEntities: [], thirdPartyDistributionChannels: [] },
    lifecycleState: 'PUBLISHED',
    isReshareDisabledByAuthor: false,
  };

  if (input.videoUrl) {
    const v = await linkedInUploadVideo(authorUrn, token, input.videoUrl);
    if (v.err) return v.err;
    body.content = { media: { title: input.title || 'Video', id: v.urn } };
  } else if (input.imageUrls.length > 0) {
    let i = await linkedInUploadImage(authorUrn, token, input.imageUrls[0]);
    if (i.err) return i.err;
    body.content = { media: { id: i.urn } };
  } else if (input.linkUrl) {
    body.content = { article: { source: input.linkUrl, title: input.title || input.linkUrl } };
  }

  const res = await fetch('https://api.linkedin.com/rest/posts', { method: 'POST', headers: liHeaders(token), body: JSON.stringify(body) });
  if (res.status !== 201) {
    const j = await safeJson(res);
    return fail(`LinkedIn: ${j?.message || `HTTP ${res.status}`}`, httpRetryable(res.status));
  }
  const id = res.headers.get('x-restli-id') || undefined;
  return { ok: true, platformPostId: id, postUrl: id ? `https://www.linkedin.com/feed/update/${id}/` : undefined };
}

// ─── X (API v2, OAuth 2.0 user token) ────────────────────────────────────────
async function publishX(input: PublishInput, conn: Connection): Promise<PublishOutcome> {
  const token = conn.access_token;
  if (!token) return fail('X is not connected. Add an OAuth 2.0 user access token with tweet.write and media.write scopes.');
  const text = buildFullCaption(input.caption, input.hashtags, input.linkUrl);
  const payload: Record<string, any> = { text };

  const mediaUrls = input.videoUrl ? [input.videoUrl] : input.imageUrls;
  if (mediaUrls.length > 0) {
    const ids: string[] = [];
    for (const m of mediaUrls) {
      const src = await fetch(m);
      if (!src.ok) return fail(`Could not download media: ${m}`);
      const blob = await src.blob();
      const isVideo = !!input.videoUrl;
      if (isVideo) {
        return fail('X video upload requires the chunked media upload flow, which is not enabled for this account tier. Use images or text, or upload the video manually.');
      }
      const form = new FormData();
      form.append('media', blob);
      form.append('media_category', 'tweet_image');
      const up = await fetch('https://api.x.com/2/media/upload', { method: 'POST', headers: { Authorization: `Bearer ${token}` }, body: form });
      const uj = await safeJson(up);
      const mid = uj?.data?.id || uj?.media_id_string;
      if (!up.ok || !mid) return fail(`X media upload: ${uj?.detail || uj?.title || `HTTP ${up.status}`}`, httpRetryable(up.status));
      ids.push(String(mid));
    }
    payload.media = { media_ids: ids };
  }

  const res = await fetch('https://api.x.com/2/tweets', {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const json = await safeJson(res);
  if (!res.ok) {
    const reset = res.headers.get('x-rate-limit-reset');
    const extra = res.status === 429 && reset ? ` Rate limit resets at ${new Date(Number(reset) * 1000).toISOString()}.` : '';
    return fail(`X: ${json?.detail || json?.title || `HTTP ${res.status}`}.${extra}`, httpRetryable(res.status));
  }
  const id = json?.data?.id;
  return { ok: true, platformPostId: id, postUrl: id ? `https://x.com/i/web/status/${id}` : undefined };
}

// ─── TikTok (Content Posting API, Direct Post, PULL_FROM_URL) ────────────────
async function publishTikTok(input: PublishInput, conn: Connection): Promise<PublishOutcome> {
  const token = conn.access_token;
  if (!token) return fail('TikTok is not connected. Add a user access token with the video.publish scope.');
  if (!input.videoUrl) return fail('TikTok requires a video.');

  const auth = { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json; charset=UTF-8' };
  const ci = await fetch('https://open.tiktokapis.com/v2/post/publish/creator_info/query/', { method: 'POST', headers: auth });
  const cj = await safeJson(ci);
  if (!ci.ok || (cj?.error?.code && cj.error.code !== 'ok')) {
    return fail(`TikTok creator info: ${cj?.error?.message || cj?.error?.code || `HTTP ${ci.status}`}`, httpRetryable(ci.status));
  }
  const options: string[] = cj?.data?.privacy_level_options || [];
  const wanted = (conn.extra as any)?.privacy_level || 'PUBLIC_TO_EVERYONE';
  const privacy = options.includes(wanted) ? wanted : options[0] || 'SELF_ONLY';

  const res = await fetch('https://open.tiktokapis.com/v2/post/publish/video/init/', {
    method: 'POST',
    headers: auth,
    body: JSON.stringify({
      post_info: { title: buildFullCaption(input.caption, input.hashtags).slice(0, PLATFORM_LIMITS.TikTok.maxCaption), privacy_level: privacy },
      source_info: { source: 'PULL_FROM_URL', video_url: input.videoUrl },
    }),
  });
  const json = await safeJson(res);
  if (!res.ok || (json?.error?.code && json.error.code !== 'ok')) {
    const code = json?.error?.code as string | undefined;
    const readable: Record<string, string> = {
      spam_risk_too_many_posts: 'TikTok daily post cap reached for this account.',
      unaudited_client_can_only_post_to_private_accounts: 'The TikTok app is not audited yet, so posts can only go to a private account.',
      url_ownership_unverified: 'The video URL domain is not verified in the TikTok developer portal.',
      access_token_invalid: 'TikTok access token is invalid or expired.',
      rate_limit_exceeded: 'TikTok rate limit exceeded (6 requests per minute per user).',
    };
    return fail(`TikTok: ${(code && readable[code]) || json?.error?.message || `HTTP ${res.status}`}`, code === 'rate_limit_exceeded' || httpRetryable(res.status));
  }
  const publishId = json?.data?.publish_id;
  return { ok: true, platformPostId: publishId };
}

// ─── YouTube (Data API v3 resumable upload) ──────────────────────────────────
async function publishYouTube(input: PublishInput, conn: Connection): Promise<PublishOutcome> {
  const token = conn.access_token;
  if (!token) return fail('YouTube is not connected. Add an OAuth access token with the youtube.upload scope.');
  if (!input.videoUrl) return fail('YouTube requires a video.');
  if (!input.title?.trim()) return fail('YouTube requires a title.');

  const src = await fetch(input.videoUrl);
  if (!src.ok) return fail(`Could not download video: ${input.videoUrl}`);
  const buf = Buffer.from(await src.arrayBuffer());
  const mime = src.headers.get('content-type') || 'video/mp4';

  const meta = {
    snippet: { title: input.title.slice(0, 100), description: buildFullCaption(input.caption, input.hashtags, input.linkUrl), tags: input.hashtags.map(h => h.replace(/^#/, '')) },
    status: { privacyStatus: (conn.extra as any)?.privacy_status || 'public', selfDeclaredMadeForKids: false },
  };
  const init = await fetch('https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&part=snippet,status', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json; charset=UTF-8',
      'X-Upload-Content-Length': String(buf.length),
      'X-Upload-Content-Type': mime,
    },
    body: JSON.stringify(meta),
  });
  if (!init.ok) {
    const ij = await safeJson(init);
    const reason = ij?.error?.errors?.[0]?.reason as string | undefined;
    const msg = reason === 'quotaExceeded' ? 'YouTube daily API quota exceeded.' : ij?.error?.message || `HTTP ${init.status}`;
    return fail(`YouTube: ${msg}`, reason === 'quotaExceeded' ? false : httpRetryable(init.status));
  }
  const uploadUrl = init.headers.get('location');
  if (!uploadUrl) return fail('YouTube did not return an upload URL.');

  const up = await fetch(uploadUrl, { method: 'PUT', headers: { 'Content-Type': mime, 'Content-Length': String(buf.length) }, body: buf });
  const uj = await safeJson(up);
  if (!up.ok) return fail(`YouTube upload: ${uj?.error?.message || `HTTP ${up.status}`}`, httpRetryable(up.status));
  return { ok: true, platformPostId: uj.id, postUrl: uj.id ? `https://www.youtube.com/watch?v=${uj.id}` : undefined };
}

export async function publishToPlatform(platform: string, input: PublishInput, conn: Connection | null): Promise<PublishOutcome> {
  if (!conn) return fail(`${platform} is not connected for this brand. Open Connections and add credentials.`);
  try {
    switch (platform as SocialPlatform) {
      case 'Facebook': return await publishFacebook(input, conn);
      case 'Instagram': return await publishInstagram(input, conn);
      case 'LinkedIn': return await publishLinkedIn(input, conn);
      case 'X': return await publishX(input, conn);
      case 'TikTok': return await publishTikTok(input, conn);
      case 'YouTube': return await publishYouTube(input, conn);
      default: return fail(`${platform} is not supported.`);
    }
  } catch (e: any) {
    return fail(`${platform}: network error - ${e?.message || 'unknown'}`, true);
  }
}
