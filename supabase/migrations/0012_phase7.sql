-- ─── Phase 7 : compte admin en base, limites de débit, suivi d'espace ────
--
-- Appliquer APRÈS 0001 → 0011. Idempotent (if not exists / or replace).

-- ─── 1. Identifiants du compte administrateur unique ─────────────────────
-- Une seule ligne (id = 1) : email + hash bcrypt. Jamais lisible par le
-- public : pas de policy, accès clé service uniquement. Si la ligne est
-- vide, les variables ADMIN_EMAIL / ADMIN_PASSWORD_HASH reprennent la main.
create table if not exists admin_credentials (
  id            smallint primary key default 1 check (id = 1),
  email         text not null,
  password_hash text not null,
  updated_at    timestamptz not null default now()
);
alter table admin_credentials enable row level security;

-- ─── 2. Limites de débit en base (remplace les compteurs en mémoire) ─────
create table if not exists rate_limits (
  key        text primary key,
  window_start timestamptz not null default now(),
  count      integer not null default 0
);
alter table rate_limits enable row level security;

-- Compteur par fenêtre fixe, atomique. p_inc = 1 pour enregistrer un essai,
-- 0 pour lire sans compter. Renvoie { over, retryAfter } (secondes avant la
-- fin de la fenêtre si over=true).
create or replace function check_rate_limit(p_key text, p_max integer, p_window integer, p_inc integer default 1)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_count integer;
  v_start timestamptz;
begin
  insert into rate_limits (key, window_start, count)
  values (p_key, now(), least(p_inc, 1))
  on conflict (key) do update
    set window_start = case
          when rate_limits.window_start + make_interval(secs => p_window) < now()
          then now()
          else rate_limits.window_start
        end,
        count = case
          when rate_limits.window_start + make_interval(secs => p_window) < now()
          then least(p_inc, 1)
          else rate_limits.count + p_inc
        end
  returning count, window_start into v_count, v_start;

  -- Purge opportuniste des entrées expirées (1 chance sur 50).
  if random() < 0.02 then
    delete from rate_limits where window_start < now() - interval '1 day';
  end if;

  return jsonb_build_object(
    'over', v_count > p_max,
    'retryAfter', greatest(0, extract(epoch from (v_start + make_interval(secs => p_window) - now()))::integer)
  );
end;
$$;
revoke execute on function check_rate_limit(text, integer, integer, integer) from anon, authenticated;

-- ─── 3. Numérotation des membres (jamais réattribuée) ────────────────────
create or replace function next_member_id(p_kind text)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_next integer;
begin
  insert into member_sequence (kind, next) values (p_kind, 2)
  on conflict (kind) do update set next = member_sequence.next + 1
  returning next - 1 into v_next;
  return v_next;
end;
$$;
revoke execute on function next_member_id(text) from anon, authenticated;

-- ─── 4. Relevés quotidiens d'espace (historique du dashboard stockage) ───
create table if not exists usage_snapshots (
  day        date primary key,
  db_bytes   bigint not null default 0,
  file_bytes bigint not null default 0,
  taken_at   timestamptz not null default now()
);
alter table usage_snapshots enable row level security;

-- Enregistre le relevé du jour (remplacé si déjà pris : on garde le plus récent).
create or replace function record_usage_snapshot(p_db_bytes bigint, p_file_bytes bigint)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into usage_snapshots (day, db_bytes, file_bytes)
  values (current_date, p_db_bytes, p_file_bytes)
  on conflict (day) do update
    set db_bytes = excluded.db_bytes,
        file_bytes = excluded.file_bytes,
        taken_at = now();
end;
$$;
revoke execute on function record_usage_snapshot(bigint, bigint) from anon, authenticated;

-- ─── 5. Relevé global d'espace (base + storage) ──────────────────────────
create or replace function get_platform_usage()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_db bigint;
  v_tables jsonb;
  v_buckets jsonb;
  v_files bigint;
begin
  select pg_database_size(current_database()) into v_db;

  select coalesce(jsonb_agg(jsonb_build_object(
      'name', c.relname,
      'bytes', pg_total_relation_size(c.oid),
      'rows', c.reltuples::bigint
    ) order by pg_total_relation_size(c.oid) desc), '[]'::jsonb)
  into v_tables
  from pg_class c
  join pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'public' and c.relkind = 'r';

  select coalesce(jsonb_agg(jsonb_build_object(
      'name', b.name,
      'files', coalesce(o.cnt, 0),
      'bytes', coalesce(o.total, 0)
    ) order by coalesce(o.total, 0) desc), '[]'::jsonb)
  into v_buckets
  from storage.buckets b
  left join (
    select bucket_id, count(*) as cnt,
           sum((metadata->>'size')::bigint) as total
    from storage.objects
    group by bucket_id
  ) o on o.bucket_id = b.id;

  select coalesce(sum((metadata->>'size')::bigint), 0)
  into v_files
  from storage.objects;

  return jsonb_build_object(
    'at', now(),
    'dbBytes', v_db,
    'fileBytes', v_files,
    'tables', v_tables,
    'buckets', v_buckets
  );
end;
$$;
revoke execute on function get_platform_usage() from anon, authenticated;

-- ─── 6. Buckets Storage ──────────────────────────────────────────────────
-- "uploads" : public (images, vidéos, PDF publics de la médiathèque).
-- "recruitment-files" et "payment-files" : PRIVÉS (URL signées côté serveur).
-- Les limites de taille et de type MIME sont aussi imposées au niveau bucket.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values
	('uploads', 'uploads', true, 52428800, null),
	('recruitment-files', 'recruitment-files', false, 20971520,
		array['image/png','image/jpeg','image/webp','application/pdf',
			'application/msword',
			'application/vnd.openxmlformats-officedocument.wordprocessingml.document']),
	('payment-files', 'payment-files', false, 5242880,
		array['image/png','image/jpeg','image/webp'])
on conflict (id) do update
	set public = excluded.public,
	    file_size_limit = excluded.file_size_limit,
	    allowed_mime_types = excluded.allowed_mime_types;

-- Aucune policy storage : la clé service contourne le RLS. Les objets des
-- buckets privés ne sont accessibles que par URL signée générée côté serveur.
