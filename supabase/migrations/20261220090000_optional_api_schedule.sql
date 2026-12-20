-- API measurement is optional. The worker asks this first, so an install that never enabled a
-- schedule finishes quietly instead of checking a Gateway it does not use.
create function public.seo_enabled_schedule_count(p_secret text) returns integer
 language plpgsql security definer stable set search_path='' as $$
begin
 if not public.seo_monitor_authorized(p_secret) then raise exception 'UNAUTHORIZED'; end if;
 return (select count(*)::integer from public.seo_schedules where enabled);
end;$$;
revoke all on function public.seo_enabled_schedule_count(text) from public,authenticated;
grant execute on function public.seo_enabled_schedule_count(text) to anon;
