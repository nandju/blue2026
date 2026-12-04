-- BLUE — phase 7, migration 0014
-- Alignement du seuil check_rate_limit sur le pilote local : la lecture
-- (p_inc = 0) bloque dès que le compteur atteint le max ; l'incrément
-- (p_inc > 0) signale le dépassement. Avant, la lecture utilisait '>' pour
-- les deux cas → une tentative de trop était autorisée avant le blocage.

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
    'over', case when p_inc > 0 then v_count > p_max else v_count >= p_max end,
    'retryAfter', greatest(0, extract(epoch from (v_start + make_interval(secs => p_window) - now()))::integer)
  );
end;
$$;
revoke execute on function check_rate_limit(text, integer, integer, integer) from anon, authenticated;
grant execute on function check_rate_limit(text, integer, integer, integer) to service_role;
