CREATE OR REPLACE FUNCTION public.handle_new_user()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  admin_exists boolean;
  requested_role text;
begin
  select exists(select 1 from public.user_roles where role = 'admin') into admin_exists;
  requested_role := coalesce(new.raw_user_meta_data->>'role', '');

  if new.email = 'alloluxebj@gmail.com' and not admin_exists then
    insert into public.profiles(id, email, full_name, status)
      values (new.id, new.email, coalesce(new.raw_user_meta_data->>'full_name', 'Admin'), 'approved');
    insert into public.user_roles(user_id, role) values (new.id, 'admin');
  elsif requested_role = 'assistant' then
    insert into public.profiles(id, email, full_name, status)
      values (new.id, new.email, coalesce(new.raw_user_meta_data->>'full_name', new.email), 'pending');
    insert into public.user_roles(user_id, role) values (new.id, 'assistant');
  elsif requested_role = 'supplier' then
    insert into public.profiles(id, email, full_name, status)
      values (new.id, new.email, coalesce(new.raw_user_meta_data->>'full_name', new.email), 'pending');
    insert into public.user_roles(user_id, role) values (new.id, 'supplier');
  elsif requested_role = 'supervisor' then
    insert into public.profiles(id, email, full_name, status)
      values (new.id, new.email, coalesce(new.raw_user_meta_data->>'full_name', new.email), 'pending');
    insert into public.user_roles(user_id, role) values (new.id, 'supervisor');
  else
    insert into public.profiles(id, email, full_name, status)
      values (new.id, new.email, coalesce(new.raw_user_meta_data->>'full_name', new.email), 'pending');
  end if;
  return new;
end;
$function$;