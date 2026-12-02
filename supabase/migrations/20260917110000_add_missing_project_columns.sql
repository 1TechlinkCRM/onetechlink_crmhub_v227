-- Migration: Add missing columns to projects table (body, start_date, subdivisions)
-- Timestamp: 20260917110000

ALTER TABLE public.projects
ADD COLUMN IF NOT EXISTS body TEXT,
ADD COLUMN IF NOT EXISTS start_date DATE,
ADD COLUMN IF NOT EXISTS subdivisions TEXT[] NOT NULL DEFAULT '{}';
