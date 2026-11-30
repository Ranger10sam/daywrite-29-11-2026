-- Atomic owner-isolated companion snapshot. CAS prevents silent cross-device overwrites.
create table public.companion_workspaces (
  owner_id uuid primary key references auth.users(id) on delete cascade,
  version bigint not null default 1 check(version > 0),
  workspace jsonb not null check(jsonb_typeof(workspace)='object'),
  updated_at timestamptz not null default now()
);
alter table public.companion_workspaces enable row level security;
revoke all on public.companion_workspaces from anon, authenticated;
create function public.sync_companion_workspace(p_expected bigint, p_workspace jsonb default null)
returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare account uuid:=auth.uid(); existing public.companion_workspaces; begin
  if account is null then raise exception 'Authentication required'; end if;
  perform pg_advisory_xact_lock(hashtextextended(account::text,42));
  select * into existing from public.companion_workspaces where owner_id=account for update;
  if p_workspace is null then
    return jsonb_build_object('version',coalesce(existing.version,0),'conflict',false,'workspace',existing.workspace);
  end if;
  if p_expected is distinct from coalesce(existing.version,0) then
    if existing.version=p_expected+1 and existing.workspace=p_workspace then
      return jsonb_build_object('version',existing.version,'conflict',false,'workspace',existing.workspace);
    end if;
    return jsonb_build_object('version',coalesce(existing.version,0),'conflict',true,'workspace',null);
  end if;
  if octet_length(p_workspace::text)>20000000 or p_workspace->>'version' is distinct from '2'
    or jsonb_typeof(p_workspace->'nodes') is distinct from 'array'
    or jsonb_typeof(p_workspace->'activities') is distinct from 'array'
    or jsonb_typeof(p_workspace->'habits') is distinct from 'array'
    or jsonb_array_length(coalesce(p_workspace->'checkIns','[]'))<>0
    or jsonb_array_length(coalesce(p_workspace->'history','[]'))<>0 then raise exception 'Invalid workspace'; end if;
  insert into public.companion_workspaces(owner_id,version,workspace) values(account,p_expected+1,p_workspace)
    on conflict(owner_id) do update set version=excluded.version,workspace=excluded.workspace,updated_at=now();
  return jsonb_build_object('version',p_expected+1,'conflict',false,'workspace',p_workspace);
end $$;
revoke all on function public.sync_companion_workspace(bigint,jsonb) from public,anon;
grant execute on function public.sync_companion_workspace(bigint,jsonb) to authenticated;
