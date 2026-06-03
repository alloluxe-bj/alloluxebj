
-- Roles enum
create type public.app_role as enum ('admin', 'delivery');
create type public.profile_status as enum ('pending', 'approved', 'rejected');
create type public.sale_status as enum ('programmee', 'en_cours', 'livre', 'annule');

-- Profiles
create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text not null,
  full_name text,
  status public.profile_status not null default 'pending',
  created_at timestamptz not null default now()
);

grant select, insert, update on public.profiles to authenticated;
grant all on public.profiles to service_role;
alter table public.profiles enable row level security;

-- User roles
create table public.user_roles (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  role public.app_role not null,
  unique(user_id, role)
);

grant select on public.user_roles to authenticated;
grant all on public.user_roles to service_role;
alter table public.user_roles enable row level security;

-- has_role function
create or replace function public.has_role(_user_id uuid, _role public.app_role)
returns boolean
language sql stable security definer set search_path = public
as $$
  select exists (select 1 from public.user_roles where user_id = _user_id and role = _role);
$$;

-- Profile policies
create policy "Users read own profile" on public.profiles for select to authenticated using (id = auth.uid());
create policy "Admin reads all profiles" on public.profiles for select to authenticated using (public.has_role(auth.uid(), 'admin'));
create policy "Admin updates profiles" on public.profiles for update to authenticated using (public.has_role(auth.uid(), 'admin'));

-- user_roles policies
create policy "Users read own roles" on public.user_roles for select to authenticated using (user_id = auth.uid());
create policy "Admin reads all roles" on public.user_roles for select to authenticated using (public.has_role(auth.uid(), 'admin'));

-- Trigger: on signup, create profile and bootstrap admin
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public
as $$
declare
  admin_exists boolean;
begin
  select exists(select 1 from public.user_roles where role = 'admin') into admin_exists;

  if new.email = 'alloluxebj@gmail.com' and not admin_exists then
    insert into public.profiles(id, email, full_name, status)
      values (new.id, new.email, coalesce(new.raw_user_meta_data->>'full_name', 'Admin'), 'approved');
    insert into public.user_roles(user_id, role) values (new.id, 'admin');
  else
    insert into public.profiles(id, email, full_name, status)
      values (new.id, new.email, coalesce(new.raw_user_meta_data->>'full_name', new.email), 'pending');
  end if;
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Sales
create table public.sales (
  id uuid primary key default gen_random_uuid(),
  article text not null,
  dimension text not null,
  color text not null,
  amount numeric not null check (amount >= 0),
  supplier_price numeric not null check (supplier_price >= 0),
  client_phone text not null,
  scheduled_delivery_date date,
  status public.sale_status not null default 'en_cours',
  week_number int not null,
  delivered_at timestamptz,
  delivered_by uuid references auth.users(id),
  created_by uuid not null references auth.users(id),
  created_at timestamptz not null default now()
);

create index sales_status_idx on public.sales(status);
create index sales_created_at_idx on public.sales(created_at desc);

grant select, insert, update on public.sales to authenticated;
grant all on public.sales to service_role;
alter table public.sales enable row level security;

-- Admin full access
create policy "Admin manages sales" on public.sales for all to authenticated
  using (public.has_role(auth.uid(), 'admin'))
  with check (public.has_role(auth.uid(), 'admin'));

-- Delivery agents: see active and delivered sales (not scheduled future, not cancelled)
create policy "Delivery reads active sales" on public.sales for select to authenticated
  using (
    public.has_role(auth.uid(), 'delivery')
    and status in ('en_cours','livre')
  );

-- Delivery agents: update only to mark as delivered
create policy "Delivery confirms delivery" on public.sales for update to authenticated
  using (public.has_role(auth.uid(), 'delivery') and status = 'en_cours')
  with check (public.has_role(auth.uid(), 'delivery') and status = 'livre');

-- Expenses
create table public.expenses (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  amount numeric not null check (amount >= 0),
  date date not null default current_date,
  note text,
  created_by uuid not null references auth.users(id),
  created_at timestamptz not null default now()
);

create index expenses_date_idx on public.expenses(date desc);

grant select, insert, update, delete on public.expenses to authenticated;
grant all on public.expenses to service_role;
alter table public.expenses enable row level security;

create policy "Admin manages expenses" on public.expenses for all to authenticated
  using (public.has_role(auth.uid(), 'admin'))
  with check (public.has_role(auth.uid(), 'admin'));

-- History
create table public.history (
  id uuid primary key default gen_random_uuid(),
  entity_type text not null,
  entity_id uuid,
  action text not null,
  details jsonb,
  user_id uuid references auth.users(id),
  created_at timestamptz not null default now()
);

create index history_created_at_idx on public.history(created_at desc);

grant select, insert on public.history to authenticated;
grant all on public.history to service_role;
alter table public.history enable row level security;

create policy "Admin reads history" on public.history for select to authenticated
  using (public.has_role(auth.uid(), 'admin'));

create policy "Authenticated inserts history" on public.history for insert to authenticated
  with check (user_id = auth.uid());
