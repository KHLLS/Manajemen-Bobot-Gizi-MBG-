-- Apply once in Supabase SQL Editor to enable pgvector + tsvector hybrid nutrition search
-- and persistent storage bucket for user meal photos.

create or replace function public.search_nutrition_hybrid(
  query_text text,
  query_embedding extensions.vector(1024) default null,
  match_count int default 8
)
returns table (
  id uuid,
  source_code text,
  food_name text,
  category text,
  source text,
  kcal_per_100g numeric,
  protein_g numeric,
  carbs_g numeric,
  fat_g numeric,
  fiber_g numeric,
  score float8
)
language sql
stable
set search_path = public, extensions
as $$
  with q as (
    select websearch_to_tsquery('indonesian', coalesce(nullif(trim(query_text), ''), 'nasi')) as tsq
  )
  select
    n.id,
    n.source_code,
    n.food_name,
    n.category,
    n.source,
    n.kcal_per_100g,
    n.protein_g,
    n.carbs_g,
    n.fat_g,
    n.fiber_g,
    (
      coalesce(ts_rank(n.fts, q.tsq), 0) * 0.45
      + case
          when query_embedding is not null and n.embedding is not null
          then (1 - (n.embedding <=> query_embedding)) * 0.55
          else 0
        end
    )::float8 as score
  from public.nutrition_items n, q
  where
    trim(coalesce(query_text, '')) = ''
    or n.food_name ilike '%' || trim(query_text) || '%'
    or coalesce(n.category, '') ilike '%' || trim(query_text) || '%'
    or n.fts @@ q.tsq
    or (query_embedding is not null and n.embedding is not null and (1 - (n.embedding <=> query_embedding)) >= 0.35)
  order by score desc, n.food_name asc
  limit greatest(1, least(25, coalesce(match_count, 8)));
$$;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('food-photos', 'food-photos', false, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update
  set public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

do $$
begin
  if not exists (
    select 1 from pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname = 'food_photos_auth_upload'
  ) then
    create policy "food_photos_auth_upload"
      on storage.objects for insert to authenticated
      with check (bucket_id = 'food-photos' and auth.uid()::text = (storage.foldername(name))[1]);
  end if;

  drop policy if exists "food_photos_public_read" on storage.objects;
  if not exists (
    select 1 from pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname = 'food_photos_owner_read'
  ) then
    create policy "food_photos_owner_read"
      on storage.objects for select to authenticated
      using (bucket_id = 'food-photos' and auth.uid()::text = (storage.foldername(name))[1]);
  end if;
end $$;
