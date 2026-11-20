-- Rode este arquivo uma vez no Supabase: SQL Editor → New query → cole tudo → Run.
-- Cada usuário só enxerga e altera os próprios dados (Row Level Security).

create table if not exists public.configuracoes (
  user_id uuid primary key references auth.users (id) on delete cascade,
  nome text not null default 'Saulo Santos',
  programa text not null default 'Oração da Manhã',
  horario text not null default '04:00 da manhã',
  cta_final text not null default '',
  revisor boolean not null default true,
  tp_fonte integer not null default 56,
  tp_velocidade numeric not null default 5,
  tp_fundo text not null default 'preto' check (tp_fundo in ('branco', 'preto')),
  tp_espelhar boolean not null default false,
  evitar text not null default '',
  updated_at timestamptz not null default now()
);

create table if not exists public.testemunhos (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  titulo text not null,
  texto text not null,
  usos integer not null default 0,
  created_at timestamptz not null default now()
);

create table if not exists public.roteiros (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  data text not null default '',
  titulo text not null default '',
  tema text not null default '',
  passagens text[] not null default '{}',
  roteiro text not null default '',
  plano jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists testemunhos_user_idx on public.testemunhos (user_id);
create index if not exists roteiros_user_created_idx on public.roteiros (user_id, created_at desc);

alter table public.configuracoes enable row level security;
alter table public.testemunhos enable row level security;
alter table public.roteiros enable row level security;

drop policy if exists "config do proprio usuario" on public.configuracoes;
create policy "config do proprio usuario" on public.configuracoes
  for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "testemunhos do proprio usuario" on public.testemunhos;
create policy "testemunhos do proprio usuario" on public.testemunhos
  for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "roteiros do proprio usuario" on public.roteiros;
create policy "roteiros do proprio usuario" on public.roteiros
  for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

-- Se você já tinha rodado uma versão anterior deste arquivo:
alter table public.configuracoes add column if not exists evitar text not null default '';

-- ------------------------------------------------------------------
-- Versão 3: Programação, publicação e YouTube
-- (seguro rodar de novo; só adiciona o que falta)
-- ------------------------------------------------------------------
alter table public.roteiros add column if not exists status text not null default 'gerado';
alter table public.roteiros add column if not exists descricao text not null default '';
alter table public.roteiros add column if not exists palavras_chave text not null default '';
alter table public.roteiros add column if not exists youtube_id text not null default '';
alter table public.roteiros add column if not exists programado_para timestamptz;
alter table public.roteiros add column if not exists publicado_em timestamptz;
alter table public.roteiros add column if not exists metricas jsonb;

alter table public.roteiros drop constraint if exists roteiros_status_check;
alter table public.roteiros add constraint roteiros_status_check
  check (status in ('gerado', 'programado', 'publicado'));

alter table public.configuracoes add column if not exists cta_descricao text not null default '';
alter table public.configuracoes add column if not exists youtube_api_key text not null default '';
alter table public.configuracoes add column if not exists youtube_canal text not null default '';
