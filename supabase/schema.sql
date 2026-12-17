-- EDC Circle schema. Paste into Supabase → SQL Editor → Run. Safe to re-run.
-- All app access goes through Next.js server routes using the service-role key.
-- RLS is ON with no anon policies, so the public anon key can read nothing directly.
create extension if not exists pgcrypto;

create table if not exists stages (id text primary key, name text not null, sort int not null default 0);
create table if not exists sets (
  id text primary key, day text not null check (day in ('fri','sat','sun')),
  stage_id text not null references stages(id), artist text not null, members text[] not null default '{}',
  start_at timestamptz not null, end_at timestamptz not null, end_is_estimated boolean not null default false,
  updated_at timestamptz not null default now());
create table if not exists walk_times (from_stage text references stages(id), to_stage text references stages(id), minutes int not null, primary key (from_stage, to_stage));
create table if not exists artists (
  name text primary key, genre_tags text[] not null default '{}', subgenre text, energy int, bpm_range text,
  vibe_blurb_en text, vibe_blurb_th text, confidence real,
  preview_url text, preview_track text, preview_source text, cover_url text, preview_override boolean not null default false,
  updated_at timestamptz not null default now());

create table if not exists circles (
  id uuid primary key default gen_random_uuid(), name text not null, invite_code text not null unique,
  meetup_spots jsonb not null default '{}', lost_protocol_en text not null default 'If you lose the group, go to the meet-up spot at the top of every hour.',
  lost_protocol_th text not null default 'ถ้าพลัดหลงกับกลุ่ม ให้ไปที่จุดนัดพบทุกต้นชั่วโมง',
  created_at timestamptz not null default now());
create table if not exists members (
  id uuid primary key default gen_random_uuid(), circle_id uuid not null references circles(id) on delete cascade,
  nickname text not null, avatar_color text not null, device_token_hash text not null, claim_pin_hash text,
  is_admin boolean not null default false, phone text, phone_in_pdf boolean not null default false,
  solo_ok jsonb not null default '{}', created_at timestamptz not null default now(),
  unique (circle_id, nickname));
create index if not exists members_token on members(device_token_hash);

create table if not exists prefs (
  member_id uuid not null references members(id) on delete cascade, set_id text not null references sets(id) on delete cascade,
  day text not null, level text not null check (level in ('like','must_see')), updated_at timestamptz not null default now(),
  primary key (member_id, set_id));
create unique index if not exists one_must_see_per_day on prefs(member_id, day) where level = 'must_see';
create table if not exists prefs_history (id bigserial primary key, member_id uuid not null, set_id text not null, level text, at timestamptz not null default now());

create table if not exists pois (id uuid primary key default gen_random_uuid(), type text not null check (type in ('medical','water','lockers','toilets','other')), label text not null, near_stage_id text references stages(id), note text);

create table if not exists plan_versions (
  id uuid primary key default gen_random_uuid(), circle_id uuid not null references circles(id) on delete cascade,
  day text not null, kind text not null, owner_member_id uuid references members(id) on delete cascade,
  version int not null, label_en text, label_th text, items jsonb not null, notices jsonb not null default '[]',
  explanation_en text, explanation_th text, diff_summary_en text, diff_summary_th text,
  score real, input_hash text, source text, created_at timestamptz not null default now());
create unique index if not exists plan_versions_uniq on plan_versions(circle_id, day, kind, coalesce(owner_member_id, '00000000-0000-0000-0000-000000000000'::uuid), version);
create table if not exists plan_choices (member_id uuid not null references members(id) on delete cascade, day text not null, plan_kind text not null, updated_at timestamptz not null default now(), primary key (member_id, day));
create table if not exists pdf_downloads (id bigserial primary key, member_id uuid not null references members(id) on delete cascade, day text not null, plan_kind text not null, plan_version int not null, snapshot_hash text, downloaded_at timestamptz not null default now());

create table if not exists recompute_state (
  circle_id uuid not null references circles(id) on delete cascade, day text not null,
  dirty_at timestamptz, first_dirty_at timestamptz, running_since timestamptz, last_run_at timestamptz, primary key (circle_id, day));
create table if not exists ai_usage (id bigserial primary key, circle_id uuid, route text not null, input_tokens int, output_tokens int, ok boolean, at timestamptz not null default now());

-- Atomic ♥/⭐ toggle. level null = clear. A new must-see replaces the old one for that day in one transaction.
create or replace function set_pref(p_member uuid, p_set text, p_level text)
returns table (replaced_set text) language plpgsql as $$
declare v_day text; v_old text;
begin
  select day into v_day from sets where id = p_set;
  if v_day is null then raise exception 'unknown set'; end if;
  perform pg_advisory_xact_lock(hashtext(p_member::text || v_day));
  if p_level = 'must_see' then
    select set_id into v_old from prefs where member_id = p_member and day = v_day and level = 'must_see' and set_id <> p_set;
    if v_old is not null then
      update prefs set level = 'like', updated_at = now() where member_id = p_member and set_id = v_old;
      insert into prefs_history(member_id, set_id, level) values (p_member, v_old, 'like');
    end if;
  end if;
  if p_level is null then delete from prefs where member_id = p_member and set_id = p_set;
  else insert into prefs(member_id, set_id, day, level) values (p_member, p_set, v_day, p_level)
       on conflict (member_id, set_id) do update set level = excluded.level, updated_at = now();
  end if;
  insert into prefs_history(member_id, set_id, level) values (p_member, p_set, p_level);
  if (select end_at from sets where id = p_set) > now() then
    insert into recompute_state(circle_id, day, dirty_at, first_dirty_at) select circle_id, v_day, now(), now() from members where id = p_member
      on conflict (circle_id, day) do update set dirty_at = now(), first_dirty_at = coalesce(recompute_state.first_dirty_at, now());
  end if;
  replaced_set := v_old; return next;
end $$;

-- Single-flight claim: returns true if the caller may run the recompute now.
-- Mark a (circle, day) dirty, e.g. after an admin edit or a forced recompute.
create or replace function mark_dirty(p_circle uuid, p_day text) returns void language sql as $$
  insert into recompute_state(circle_id, day, dirty_at, first_dirty_at) values (p_circle, p_day, now(), now())
  on conflict (circle_id, day) do update set dirty_at = now(), first_dirty_at = coalesce(recompute_state.first_dirty_at, now());
$$;
create or replace function claim_recompute(p_circle uuid, p_day text, p_quiet_s int, p_min_interval_s int)
returns boolean language plpgsql as $$
declare ok boolean;
begin
  update recompute_state set running_since = now()
   where circle_id = p_circle and day = p_day and dirty_at is not null
     and (running_since is null or running_since < now() - interval '5 minutes')
     and (dirty_at < now() - make_interval(secs => p_quiet_s) or first_dirty_at < now() - make_interval(secs => p_min_interval_s))
     and (last_run_at is null or last_run_at < now() - make_interval(secs => p_min_interval_s))
  returning true into ok;
  return coalesce(ok, false);
end $$;
create or replace function finish_recompute(p_circle uuid, p_day text, p_started timestamptz)
returns void language sql as $$
  update recompute_state set running_since = null, last_run_at = now(),
    first_dirty_at = case when dirty_at > p_started then dirty_at else null end,
    dirty_at = case when dirty_at > p_started then dirty_at else null end
  where circle_id = p_circle and day = p_day;
$$;

do $$ declare t text; begin
  foreach t in array array['stages','sets','walk_times','artists','circles','members','prefs','prefs_history','pois','plan_versions','plan_choices','pdf_downloads','recompute_state','ai_usage'] loop
    execute format('alter table %I enable row level security', t);
  end loop; end $$;
revoke execute on function set_pref, mark_dirty, claim_recompute, finish_recompute from anon, authenticated;
