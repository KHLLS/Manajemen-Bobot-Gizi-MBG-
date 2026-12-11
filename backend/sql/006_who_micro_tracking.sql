-- Migration 006: Track sugar, sodium (salt), and fiber per food log for WHO daily limit alerts
-- Apply once in Supabase SQL Editor.

alter table public.food_logs
  add column if not exists sugar_g numeric not null default 0,
  add column if not exists sodium_mg numeric not null default 0,
  add column if not exists fiber_g numeric not null default 0;
