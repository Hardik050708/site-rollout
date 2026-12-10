begin;

create table public.rollout_workspaces (
  id uuid primary key default gen_random_uuid(),
  name text not null
);

create table public.rollout_members (
  workspace_id uuid not null references public.rollout_workspaces(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  can_write boolean not null default false,
  primary key (workspace_id, user_id)
);
create index rollout_members_user on public.rollout_members(user_id);

create function public.can_access_rollout(workspace_key text, write_required boolean default false)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.rollout_members
    where user_id = (select auth.uid()) and workspace_id::text = workspace_key
      and (not write_required or can_write)
  );
$$;
revoke all on function public.can_access_rollout(text, boolean) from public;
grant execute on function public.can_access_rollout(text, boolean) to authenticated;

create table public.rollout_projects (
  workspace_id uuid not null references public.rollout_workspaces(id) on delete cascade,
  id uuid not null default gen_random_uuid(),
  revision bigint not null default 1,
  site_code text not null,
  name text not null,
  city text not null,
  brand text not null,
  project_manager text not null,
  company text not null,
  currency text not null default 'INR' check (currency ~ '^[A-Z]{3}$'),
  carpet_area_sqft numeric not null default 0 check (carpet_area_sqft >= 0),
  handover_target_date date,
  phase text not null default 'Recce',
  status text not null default 'Open',
  health text not null default 'On Track',
  readiness_percent numeric not null default 0 check (readiness_percent between 0 and 100),
  floor_plan_asset_id uuid,
  primary key (workspace_id, id),
  unique (workspace_id, site_code)
);

create table public.rollout_boqs (
  workspace_id uuid not null,
  project_id uuid not null,
  revision bigint not null default 1,
  primary key (workspace_id, project_id),
  foreign key (workspace_id, project_id) references public.rollout_projects(workspace_id, id) on delete cascade
);

create table public.rollout_vendors (
  workspace_id uuid not null references public.rollout_workspaces(id) on delete cascade,
  id uuid not null default gen_random_uuid(),
  name text not null,
  vendor_group text not null default '',
  active boolean not null default true,
  primary key (workspace_id, id)
);

create table public.rollout_boq_items (
  workspace_id uuid not null,
  project_id uuid not null,
  id uuid not null default gen_random_uuid(),
  item_code text not null,
  erp_item_id text,
  trade text not null check (trade in ('Civil','Carpentry','MEP/Electrical','HVAC','Lighting','Signage','Other')),
  description text not null,
  uom text not null,
  boq_quantity numeric not null check (boq_quantity >= 0),
  executed_quantity numeric not null default 0 check (executed_quantity >= 0),
  boq_rate numeric not null check (boq_rate >= 0),
  actual_rate numeric not null default 0 check (actual_rate >= 0),
  budget_amount numeric check (budget_amount >= 0),
  vendor_id uuid,
  vendor_name text,
  position integer not null default 0,
  primary key (workspace_id, project_id, id),
  foreign key (workspace_id, project_id) references public.rollout_boqs(workspace_id, project_id) on delete cascade,
  foreign key (workspace_id, vendor_id) references public.rollout_vendors(workspace_id, id)
);

create table public.rollout_records (
  workspace_id uuid not null,
  project_id uuid not null,
  id uuid not null default gen_random_uuid(),
  revision bigint not null default 1,
  kind text not null check (kind in ('recce','snags','dailyReports','variations','drawings')),
  record_date date,
  status text,
  body jsonb not null check (jsonb_typeof(body) = 'object'),
  primary key (workspace_id, project_id, id),
  foreign key (workspace_id, project_id) references public.rollout_projects(workspace_id, id) on delete cascade
);
create index rollout_records_scope on public.rollout_records(workspace_id, project_id, kind, record_date desc);

create table public.rollout_assets (
  workspace_id uuid not null,
  project_id uuid not null,
  id uuid not null default gen_random_uuid(),
  kind text not null check (kind in ('photo','floorPlan','drawing','boqSource')),
  category text check (category in ('Recce','DPR','Snag','GRN/Material','Handover')),
  file_name text not null,
  captured_at timestamptz not null default now(),
  zone text,
  mime_type text not null,
  byte_size bigint not null check (byte_size > 0),
  comparison_stage text check (comparison_stage in ('Before','After')),
  comparison_key text,
  storage_key text not null unique check (
    split_part(storage_key, '/', 1) = workspace_id::text
    and split_part(storage_key, '/', 2) = project_id::text
    and split_part(storage_key, '/', 3) like id::text || '.%'
    and split_part(storage_key, '/', 4) = ''
  ),
  primary key (workspace_id, project_id, id),
  foreign key (workspace_id, project_id) references public.rollout_projects(workspace_id, id) on delete cascade,
  check (kind <> 'photo' or category is not null)
);
create index rollout_assets_scope on public.rollout_assets(workspace_id, project_id, kind, captured_at desc);
alter table public.rollout_projects add foreign key (workspace_id, id, floor_plan_asset_id)
  references public.rollout_assets(workspace_id, project_id, id) deferrable initially deferred;

create table public.rollout_rate_contracts (
  workspace_id uuid not null,
  id uuid not null default gen_random_uuid(),
  vendor_id uuid not null,
  company text not null,
  valid_from date not null,
  valid_through date not null check (valid_through >= valid_from),
  lines jsonb not null check (jsonb_typeof(lines) = 'array'),
  primary key (workspace_id, id),
  foreign key (workspace_id, vendor_id) references public.rollout_vendors(workspace_id, id)
);

create table public.rollout_purchase_requests (
  workspace_id uuid not null,
  project_id uuid not null,
  id uuid not null default gen_random_uuid(),
  request_key text not null,
  requested_on date not null,
  required_by date not null check (required_by >= requested_on),
  status text not null default 'Draft',
  lines jsonb not null check (jsonb_typeof(lines) = 'array'),
  primary key (workspace_id, project_id, id),
  unique (workspace_id, project_id, request_key),
  foreign key (workspace_id, project_id) references public.rollout_projects(workspace_id, id) on delete cascade
);

create table public.rollout_purchase_orders (
  workspace_id uuid not null,
  project_id uuid not null,
  id uuid not null default gen_random_uuid(),
  vendor_id uuid not null,
  transaction_date date not null,
  doc_status integer not null default 0 check (doc_status between 0 and 2),
  status text not null,
  currency text not null check (currency ~ '^[A-Z]{3}$'),
  total numeric not null,
  base_total numeric not null,
  lines jsonb not null check (jsonb_typeof(lines) = 'array'),
  primary key (workspace_id, project_id, id),
  foreign key (workspace_id, project_id) references public.rollout_projects(workspace_id, id) on delete cascade,
  foreign key (workspace_id, vendor_id) references public.rollout_vendors(workspace_id, id)
);

create function public.bump_rollout_revision()
returns trigger language plpgsql set search_path = ''
as $$
begin
  new.revision := old.revision + 1;
  return new;
end;
$$;

create trigger rollout_project_revision before update on public.rollout_projects
  for each row execute function public.bump_rollout_revision();
create trigger rollout_record_revision before update on public.rollout_records
  for each row execute function public.bump_rollout_revision();
create trigger rollout_boq_revision before update on public.rollout_boqs
  for each row execute function public.bump_rollout_revision();

alter table public.rollout_workspaces enable row level security;
alter table public.rollout_members enable row level security;
grant select on public.rollout_workspaces, public.rollout_members to authenticated;
create policy rollout_workspace_read on public.rollout_workspaces for select to authenticated
  using (public.can_access_rollout(id::text));
create policy rollout_own_membership on public.rollout_members for select to authenticated
  using (user_id = (select auth.uid()));

do $$
declare relation text;
begin
  foreach relation in array array[
    'rollout_projects', 'rollout_boqs', 'rollout_boq_items', 'rollout_records',
    'rollout_assets', 'rollout_vendors', 'rollout_rate_contracts',
    'rollout_purchase_requests', 'rollout_purchase_orders'
  ] loop
    execute format('alter table public.%I enable row level security', relation);
    execute format('grant select, insert, update, delete on public.%I to authenticated', relation);
    execute format('create policy rollout_read on public.%I for select to authenticated using (public.can_access_rollout(workspace_id::text))', relation);
    execute format('create policy rollout_write on public.%I for all to authenticated using (public.can_access_rollout(workspace_id::text, true)) with check (public.can_access_rollout(workspace_id::text, true))', relation);
  end loop;
end;
$$;

insert into storage.buckets (id, name, public, file_size_limit)
values ('site-rollout-assets', 'site-rollout-assets', false, 15728640)
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit;

create policy rollout_objects_read on storage.objects for select to authenticated
  using (bucket_id = 'site-rollout-assets' and public.can_access_rollout(split_part(name, '/', 1)));

create policy rollout_objects_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'site-rollout-assets' and public.can_access_rollout(split_part(name, '/', 1), true));

create policy rollout_objects_update on storage.objects for update to authenticated
  using (bucket_id = 'site-rollout-assets' and public.can_access_rollout(split_part(name, '/', 1), true))
  with check (bucket_id = 'site-rollout-assets' and public.can_access_rollout(split_part(name, '/', 1), true));

create policy rollout_objects_delete on storage.objects for delete to authenticated
  using (bucket_id = 'site-rollout-assets' and public.can_access_rollout(split_part(name, '/', 1), true));

commit;
