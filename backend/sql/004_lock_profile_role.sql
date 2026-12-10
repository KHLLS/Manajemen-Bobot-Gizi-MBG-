create or replace function public.prevent_user_profile_role_escalation()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.role is distinct from old.role
     and coalesce(current_setting('request.jwt.claim.role', true), '') <> 'service_role'
     and current_user <> 'postgres' then
    raise exception 'Role tidak dapat diubah oleh klien.';
  end if;
  return new;
end;
$$;

drop trigger if exists trg_prevent_user_profile_role_escalation on public.user_profiles;

create trigger trg_prevent_user_profile_role_escalation
before update on public.user_profiles
for each row
execute function public.prevent_user_profile_role_escalation();
