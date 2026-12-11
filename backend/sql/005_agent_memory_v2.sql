-- Migration 005: Agent Memory v2 (rule / fact / episode, supersede, TTL, forget, chat_messages)
-- Apply once in Supabase SQL Editor or via Supabase MCP apply_migration.

alter table public.user_semantic_memories
  add column if not exists kind text not null default 'fact'
    check (kind in ('rule', 'fact', 'episode')),
  add column if not exists key text,
  add column if not exists source_message_id uuid,
  add column if not exists superseded_at timestamptz,
  add column if not exists expires_at timestamptz;

create unique index if not exists idx_user_semantic_memories_active_fact_key
  on public.user_semantic_memories (user_id, key)
  where kind = 'fact' and superseded_at is null and key is not null;

create index if not exists idx_user_semantic_memories_active_user
  on public.user_semantic_memories (user_id, kind, created_at desc)
  where superseded_at is null;

-- Clean up known duplicate from initial rollout and classify existing memories
delete from public.user_semantic_memories
where id = 'd8a3befd-31a0-442c-973c-d60de805ff6d';

update public.user_semantic_memories
set kind = 'fact',
    key = 'nickname'
where id = '21630c8a-a69d-4346-9fc1-7413801f7233'
  and key is null;

update public.user_semantic_memories
set kind = 'rule',
    key = 'flavor_preference'
where id = '4bc5650c-fc8f-413f-ac85-5fe8a5c5068d'
  and key is null;

-- Session conversation history across Web, WhatsApp, and Telegram
create table if not exists public.chat_messages (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  channel text not null default 'web' check (channel in ('web', 'openwa', 'telegram')),
  role text not null check (role in ('user', 'assistant')),
  content text not null,
  is_summary boolean not null default false,
  created_at timestamptz not null default now()
);

create index if not exists idx_chat_messages_user_channel_created
  on public.chat_messages (user_id, channel, created_at desc);

alter table public.chat_messages enable row level security;

drop policy if exists "chat_messages_select_own" on public.chat_messages;
create policy "chat_messages_select_own"
  on public.chat_messages for select
  using (auth.uid() = user_id);

drop policy if exists "chat_messages_insert_own" on public.chat_messages;
create policy "chat_messages_insert_own"
  on public.chat_messages for insert
  with check (auth.uid() = user_id);

drop policy if exists "chat_messages_delete_own" on public.chat_messages;
create policy "chat_messages_delete_own"
  on public.chat_messages for delete
  using (auth.uid() = user_id);

-- Semantic + recency search for active user episodes
create or replace function public.search_user_episodes(
  target_user_id uuid,
  query_embedding extensions.vector(1024),
  match_count int default 4
)
returns table (
  id uuid,
  kind text,
  key text,
  content text,
  created_at timestamptz,
  similarity float
)
language sql
stable
security invoker
as $$
  select
    m.id,
    m.kind,
    m.key,
    m.content,
    m.created_at,
    1 - (m.embedding <=> query_embedding) as similarity
  from public.user_semantic_memories m
  where m.user_id = target_user_id
    and m.kind = 'episode'
    and m.superseded_at is null
    and (m.expires_at is null or m.expires_at > now())
    and m.embedding is not null
  order by m.embedding <=> query_embedding
  limit greatest(1, least(match_count, 12));
$$;
