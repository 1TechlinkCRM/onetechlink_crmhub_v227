-- ============================================================
-- Ticket Attachments: table + storage bucket + RLS
-- ============================================================

-- 1. Create ticket_attachments table
CREATE TABLE IF NOT EXISTS public.ticket_attachments (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  ticket_id    UUID NOT NULL REFERENCES public.tickets(id) ON DELETE CASCADE,
  uploader_id  UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  uploader_name TEXT NOT NULL DEFAULT '',
  file_name    TEXT NOT NULL,
  file_size    BIGINT NOT NULL DEFAULT 0,
  mime_type    TEXT NOT NULL DEFAULT '',
  storage_path TEXT NOT NULL,
  created_at   TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

-- 2. Indexes
CREATE INDEX IF NOT EXISTS idx_ticket_attachments_ticket_id ON public.ticket_attachments(ticket_id);
CREATE INDEX IF NOT EXISTS idx_ticket_attachments_uploader_id ON public.ticket_attachments(uploader_id);

-- 3. Enable RLS
ALTER TABLE public.ticket_attachments ENABLE ROW LEVEL SECURITY;

-- 4. RLS Policies
DROP POLICY IF EXISTS "authenticated_read_ticket_attachments" ON public.ticket_attachments;
CREATE POLICY "authenticated_read_ticket_attachments"
ON public.ticket_attachments
FOR SELECT
TO authenticated
USING (true);

DROP POLICY IF EXISTS "authenticated_insert_ticket_attachments" ON public.ticket_attachments;
CREATE POLICY "authenticated_insert_ticket_attachments"
ON public.ticket_attachments
FOR INSERT
TO authenticated
WITH CHECK (true);

DROP POLICY IF EXISTS "authenticated_delete_ticket_attachments" ON public.ticket_attachments;
CREATE POLICY "authenticated_delete_ticket_attachments"
ON public.ticket_attachments
FOR DELETE
TO authenticated
USING (uploader_id = auth.uid());

-- 5. Storage bucket (idempotent via INSERT ... ON CONFLICT)
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'ticket-attachments',
  'ticket-attachments',
  false,
  10485760,  -- 10 MB limit
  ARRAY['image/jpeg','image/png','image/gif','image/webp','application/pdf',
        'application/msword',
        'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        'application/vnd.ms-excel',
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        'text/plain','audio/mpeg','audio/mp4','audio/wav','video/mp4','video/webm']
)
ON CONFLICT (id) DO NOTHING;

-- 6. Storage RLS policies
DROP POLICY IF EXISTS "authenticated_upload_ticket_attachments" ON storage.objects;
CREATE POLICY "authenticated_upload_ticket_attachments"
ON storage.objects
FOR INSERT
TO authenticated
WITH CHECK (bucket_id = 'ticket-attachments');

DROP POLICY IF EXISTS "authenticated_read_ticket_attachment_objects" ON storage.objects;
CREATE POLICY "authenticated_read_ticket_attachment_objects"
ON storage.objects
FOR SELECT
TO authenticated
USING (bucket_id = 'ticket-attachments');

DROP POLICY IF EXISTS "authenticated_delete_ticket_attachment_objects" ON storage.objects;
CREATE POLICY "authenticated_delete_ticket_attachment_objects"
ON storage.objects
FOR DELETE
TO authenticated
USING (bucket_id = 'ticket-attachments' AND auth.uid()::text = (storage.foldername(name))[1]);
