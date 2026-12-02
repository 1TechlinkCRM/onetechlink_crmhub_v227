-- Social Media: Analytics, Engagement Monitoring and Reports data

-- 1. Role helper (does not query the protected tables)
CREATE OR REPLACE FUNCTION public.is_social_analytics_user()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $func$
  SELECT EXISTS (
    SELECT 1 FROM public.user_profiles up
    WHERE up.id = auth.uid()
      AND up.is_active = true
      AND up.role::text IN ('CRM Admin', 'Head of Digital Media', 'Digital Marketing', 'Social Media Manager')
  )
$func$;

GRANT EXECUTE ON FUNCTION public.is_social_analytics_user() TO authenticated;

-- 2. Per-post, per-platform metric snapshots
CREATE TABLE IF NOT EXISTS public.social_post_metrics (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  post_id UUID NOT NULL REFERENCES public.social_posts(id) ON DELETE CASCADE,
  platform TEXT NOT NULL,
  brand TEXT NOT NULL DEFAULT '1Tech Academy',
  snapshot_date DATE NOT NULL DEFAULT CURRENT_DATE,
  reach INTEGER,
  impressions INTEGER,
  likes INTEGER,
  comments INTEGER,
  shares INTEGER,
  saves INTEGER,
  link_clicks INTEGER,
  video_views INTEGER,
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_social_post_metrics_unique ON public.social_post_metrics(post_id, platform, snapshot_date);
CREATE INDEX IF NOT EXISTS idx_social_post_metrics_brand_date ON public.social_post_metrics(brand, snapshot_date);
CREATE INDEX IF NOT EXISTS idx_social_post_metrics_platform ON public.social_post_metrics(platform);

-- 3. Follower snapshots per brand and platform
CREATE TABLE IF NOT EXISTS public.social_follower_snapshots (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  brand TEXT NOT NULL DEFAULT '1Tech Academy',
  platform TEXT NOT NULL,
  snapshot_date DATE NOT NULL DEFAULT CURRENT_DATE,
  followers INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_social_follower_snapshots_unique ON public.social_follower_snapshots(brand, platform, snapshot_date);

-- 4. Comments and messages for the shared engagement view
CREATE TABLE IF NOT EXISTS public.social_engagement_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  brand TEXT NOT NULL DEFAULT '1Tech Academy',
  platform TEXT NOT NULL,
  item_type TEXT NOT NULL DEFAULT 'comment',
  post_id UUID REFERENCES public.social_posts(id) ON DELETE SET NULL,
  external_id TEXT,
  author_name TEXT NOT NULL DEFAULT '',
  author_handle TEXT,
  body TEXT NOT NULL DEFAULT '',
  platform_url TEXT,
  status TEXT NOT NULL DEFAULT 'New',
  received_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  handled_by UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  handled_by_name TEXT,
  handled_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_social_engagement_items_received ON public.social_engagement_items(received_at DESC);
CREATE INDEX IF NOT EXISTS idx_social_engagement_items_brand_platform ON public.social_engagement_items(brand, platform);

-- 5. RLS
ALTER TABLE public.social_post_metrics ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.social_follower_snapshots ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.social_engagement_items ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "social_post_metrics_role_access" ON public.social_post_metrics;
CREATE POLICY "social_post_metrics_role_access"
ON public.social_post_metrics
FOR ALL
TO authenticated
USING (public.is_social_analytics_user())
WITH CHECK (public.is_social_analytics_user());

DROP POLICY IF EXISTS "social_follower_snapshots_role_access" ON public.social_follower_snapshots;
CREATE POLICY "social_follower_snapshots_role_access"
ON public.social_follower_snapshots
FOR ALL
TO authenticated
USING (public.is_social_analytics_user())
WITH CHECK (public.is_social_analytics_user());

DROP POLICY IF EXISTS "social_engagement_items_role_access" ON public.social_engagement_items;
CREATE POLICY "social_engagement_items_role_access"
ON public.social_engagement_items
FOR ALL
TO authenticated
USING (public.is_social_analytics_user())
WITH CHECK (public.is_social_analytics_user());

-- 6. Sample data derived from existing posts and platforms
DO $$
DECLARE
  b TEXT;
  p TEXT;
  d INTEGER;
  base_followers INTEGER;
  rec RECORD;
  seed INTEGER;
  plat TEXT;
  reach_v INTEGER;
  imp_v INTEGER;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'social_posts') THEN
    RAISE NOTICE 'social_posts missing, skipping sample data';
    RETURN;
  END IF;

  -- Follower history: 60 days per brand and platform
  FOREACH b IN ARRAY ARRAY['1Tech Academy', 'Qwikkie'] LOOP
    FOREACH p IN ARRAY ARRAY['Facebook', 'Instagram', 'LinkedIn', 'X', 'TikTok', 'YouTube'] LOOP
      base_followers := 1500 + (length(b) * 137) + (length(p) * 211);
      FOR d IN 0..59 LOOP
        INSERT INTO public.social_follower_snapshots (brand, platform, snapshot_date, followers)
        VALUES (b, p, CURRENT_DATE - (59 - d), base_followers + (d * (8 + length(p))) + ((d * 7 + length(b)) % 13))
        ON CONFLICT (brand, platform, snapshot_date) DO NOTHING;
      END LOOP;
    END LOOP;
  END LOOP;

  -- Metrics for published posts, one row per platform
  FOR rec IN
    SELECT sp.id, sp.brand, sp.platform::text AS platform, sp.platforms, sp.likes, sp.comments, sp.shares, sp.published_at, sp.created_at
    FROM public.social_posts sp
    WHERE sp.status::text = 'Published'
  LOOP
    FOR plat IN SELECT unnest(CASE WHEN COALESCE(array_length(rec.platforms, 1), 0) > 0 THEN rec.platforms ELSE ARRAY[rec.platform] END) LOOP
      seed := (abs(hashtext(rec.id::text || plat)) % 400) + 100;
      reach_v := seed * 12;
      imp_v := reach_v + (seed * 4);
      INSERT INTO public.social_post_metrics (
        post_id, platform, brand, snapshot_date, reach, impressions, likes, comments, shares, saves, link_clicks, video_views
      ) VALUES (
        rec.id, plat, COALESCE(rec.brand, '1Tech Academy'), CURRENT_DATE,
        reach_v, imp_v,
        GREATEST(COALESCE(rec.likes, 0), seed / 2),
        GREATEST(COALESCE(rec.comments, 0), seed / 15),
        GREATEST(COALESCE(rec.shares, 0), seed / 25),
        CASE WHEN plat IN ('Instagram', 'TikTok', 'Facebook') THEN seed / 20 ELSE NULL END,
        CASE WHEN plat IN ('Facebook', 'LinkedIn', 'X', 'YouTube') THEN seed / 8 ELSE NULL END,
        CASE WHEN plat IN ('TikTok', 'YouTube', 'Instagram', 'Facebook') THEN seed * 6 ELSE NULL END
      )
      ON CONFLICT (post_id, platform, snapshot_date) DO NOTHING;
    END LOOP;
  END LOOP;

  -- Shared inbox sample items
  IF NOT EXISTS (SELECT 1 FROM public.social_engagement_items LIMIT 1) THEN
    INSERT INTO public.social_engagement_items (brand, platform, item_type, author_name, author_handle, body, platform_url, status, received_at)
    VALUES
      ('1Tech Academy', 'Facebook', 'comment', 'Amaka Obi', '@amaka.obi', 'Is the next cohort still open for registration?', 'https://www.facebook.com/', 'New', now() - interval '2 hours'),
      ('1Tech Academy', 'Facebook', 'message', 'Tunde Bello', 'Tunde Bello', 'Hello, can I pay the course fee in two instalments?', 'https://business.facebook.com/latest/inbox', 'New', now() - interval '5 hours'),
      ('1Tech Academy', 'Instagram', 'comment', 'chioma_codes', '@chioma_codes', 'Love this! Do you offer weekend classes?', 'https://www.instagram.com/', 'New', now() - interval '1 day'),
      ('1Tech Academy', 'Instagram', 'message', 'david.ade', '@david.ade', 'Please share the syllabus for the data analytics track.', 'https://www.instagram.com/direct/inbox/', 'In Progress', now() - interval '1 day 3 hours'),
      ('1Tech Academy', 'LinkedIn', 'comment', 'Ngozi Eze', 'Ngozi Eze', 'Great insight. Are you hiring instructors this quarter?', 'https://www.linkedin.com/', 'New', now() - interval '2 days'),
      ('1Tech Academy', 'YouTube', 'comment', 'Kelechi M', '@kelechim', 'The tutorial was clear. Can you cover React hooks next?', 'https://studio.youtube.com/', 'Resolved', now() - interval '3 days'),
      ('Qwikkie', 'Instagram', 'comment', 'foodie_lagos', '@foodie_lagos', 'My order arrived late yesterday, who can I speak to?', 'https://www.instagram.com/', 'New', now() - interval '3 hours'),
      ('Qwikkie', 'Facebook', 'message', 'Sade Johnson', 'Sade Johnson', 'Do you deliver to Lekki Phase 1 after 9pm?', 'https://business.facebook.com/latest/inbox', 'New', now() - interval '6 hours'),
      ('Qwikkie', 'X', 'comment', 'ibrahim_k', '@ibrahim_k', 'Promo code did not work for me. Please help.', 'https://x.com/notifications', 'In Progress', now() - interval '1 day'),
      ('Qwikkie', 'TikTok', 'comment', 'yemi.eats', '@yemi.eats', 'This flash sale video is fire! When is the next one?', 'https://www.tiktok.com/', 'Resolved', now() - interval '2 days');
  END IF;
EXCEPTION
  WHEN OTHERS THEN
    RAISE NOTICE 'Sample data insertion failed: %', SQLERRM;
END $$;
