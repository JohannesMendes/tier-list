-- Rode uma vez no SQL Editor do Supabase.
create table public.profiles (
  id uuid primary key references auth.users on delete cascade,
  username text not null unique check (username ~ '^[a-z0-9_.]{3,20}$'),
  name text not null default '' check (length(name) <= 40),
  avatar text,
  contact_email text not null default '' check (length(contact_email) <= 120)
);
create table public.lists (
  id uuid primary key,
  root_id uuid not null,            -- todas as versões da mesma tier list têm o mesmo root_id
  owner uuid not null default auth.uid() references public.profiles on delete cascade,
  title text not null default 'Minha tier list' check (length(title) <= 120),
  data jsonb not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table public.members (
  root_id uuid not null,
  user_id uuid not null references public.profiles on delete cascade,
  primary key (root_id, user_id)
);

create function public.is_member(r uuid) returns boolean
language sql stable security definer set search_path = '' as
$$ select exists (select 1 from public.members m where m.root_id = r and m.user_id = auth.uid()) $$;

-- perfil (com e-mail) só aparece pra quem divide alguma tier list com você
create function public.knows(other uuid) returns boolean
language sql stable security definer set search_path = '' as
$$ select other = auth.uid() or exists (
  select 1 from public.members a join public.members b using (root_id)
  where a.user_id = auth.uid() and b.user_id = other) $$;

create function public.new_user() returns trigger
language plpgsql security definer set search_path = '' as
$$ begin
  insert into public.profiles (id, username) values (new.id, lower(new.raw_user_meta_data->>'username'));
  return new;
end $$;
create trigger on_signup after insert on auth.users for each row execute function public.new_user();

create function public.join_own_list() returns trigger
language plpgsql security definer set search_path = '' as
$$ begin
  insert into public.members values (new.root_id, new.owner) on conflict do nothing;
  return new;
end $$;
create trigger on_list_created after insert on public.lists for each row execute function public.join_own_list();

create function public.keep_identity() returns trigger language plpgsql as
$$ begin
  new.id := old.id; new.root_id := old.root_id; new.owner := old.owner; new.updated_at := now();
  return new;
end $$;
create trigger on_list_updated before update on public.lists for each row execute function public.keep_identity();

-- enviar pra outro usuário
create function public.share_list(root uuid, to_username text) returns void
language plpgsql security definer set search_path = '' as
$$ declare target uuid;
begin
  if not public.is_member(root) then raise exception 'Sem acesso a essa tier list'; end if;
  select id into target from public.profiles where username = lower(to_username);
  if target is null then raise exception 'Usuário não encontrado'; end if;
  insert into public.members values (root, target) on conflict do nothing;
end $$;

alter table public.profiles enable row level security;
alter table public.lists enable row level security;
alter table public.members enable row level security;

create policy "ver perfis" on public.profiles for select to authenticated using (public.knows(id));
create policy "editar meu perfil" on public.profiles for update to authenticated using (id = auth.uid()) with check (id = auth.uid());
revoke update on public.profiles from anon, authenticated;
grant update (name, avatar, contact_email) on public.profiles to authenticated;
create policy "ver minhas" on public.lists for select to authenticated using (owner = auth.uid() or public.is_member(root_id));
create policy "criar" on public.lists for insert to authenticated with check (owner = auth.uid() and (root_id = id or public.is_member(root_id)));
create policy "editar a minha" on public.lists for update to authenticated using (owner = auth.uid()) with check (owner = auth.uid());
create policy "apagar a minha" on public.lists for delete to authenticated using (owner = auth.uid());
create policy "ver membros" on public.members for select to authenticated using (public.is_member(root_id));

revoke execute on function public.share_list(uuid, text) from public, anon;
grant execute on function public.share_list(uuid, text) to authenticated;

-- fotos: quem tem o endereço da imagem consegue ver; cada um só envia na própria pasta
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('fotos', 'fotos', true, 2097152, array['image/webp','image/png','image/jpeg']);
create policy "enviar foto" on storage.objects for insert to authenticated
  with check (bucket_id = 'fotos' and (storage.foldername(name))[1] = auth.uid()::text);

revoke execute on function public.is_member(uuid), public.knows(uuid) from public, anon;
grant execute on function public.is_member(uuid), public.knows(uuid) to authenticated;

-- links de compartilhamento e edição conjunta
alter table public.lists add column no_link boolean not null default false;
create table public.links (
  token text primary key default replace(gen_random_uuid()::text, '-', ''),
  list_id uuid not null references public.lists on delete cascade,
  can_edit boolean not null,
  unique (list_id, can_edit)
);
create table public.editors (
  list_id uuid not null references public.lists on delete cascade,
  user_id uuid not null references public.profiles on delete cascade,
  primary key (list_id, user_id)
);
alter table public.links enable row level security;
alter table public.editors enable row level security;
create policy "ver meu acesso" on public.editors for select to authenticated using (user_id = auth.uid());

create function public.guard_link() returns trigger language plpgsql security definer set search_path = '' as
$$ begin
  if tg_op = 'UPDATE' then new.no_link := old.no_link; else new.no_link := false; end if;
  if not new.no_link and exists (
    select 1 from public.lists l, jsonb_each(coalesce(l.data->'items','{}')) a, jsonb_each(coalesce(new.data->'items','{}')) b
    where l.no_link and a.value->>'src' = b.value->>'src')
  then new.no_link := true; end if;
  return new;
end $$;
create trigger guard_link before insert or update on public.lists for each row execute function public.guard_link();

create function public.create_link(list uuid, edit boolean) returns text language plpgsql security definer set search_path = '' as
$$ declare t text; r uuid;
begin
  select root_id into r from public.lists where id = list and owner = auth.uid();
  if r is null then raise exception 'Só o dono da lista cria link'; end if;
  if exists (select 1 from public.lists where root_id = r and no_link) then raise exception 'Esta lista não pode ser compartilhada por link'; end if;
  insert into public.links (list_id, can_edit) values (list, edit) on conflict (list_id, can_edit) do nothing;
  select token into t from public.links where list_id = list and can_edit = edit;
  return t;
end $$;

create function public.join_link(t text) returns uuid language plpgsql security definer set search_path = '' as
$$ declare k record;
begin
  if auth.uid() is null then raise exception 'Entre na sua conta'; end if;
  select l.id, l.root_id, l.owner, x.can_edit into k from public.links x join public.lists l on l.id = x.list_id where x.token = t;
  if k.id is null or exists (select 1 from public.lists where root_id = k.root_id and no_link) then raise exception 'Link inválido ou desativado'; end if;
  insert into public.members values (k.root_id, auth.uid()) on conflict do nothing;
  if k.can_edit and k.owner <> auth.uid() then insert into public.editors values (k.id, auth.uid()) on conflict do nothing; end if;
  return k.id;
end $$;

create function public.stop_links(list uuid) returns void language plpgsql security definer set search_path = '' as
$$ begin
  if not exists (select 1 from public.lists where id = list and owner = auth.uid()) then raise exception 'Só o dono da lista desativa'; end if;
  delete from public.links where list_id = list;
  delete from public.editors where list_id = list;
end $$;

drop policy "editar a minha" on public.lists;
create policy "editar a minha ou convidado" on public.lists for update to authenticated
  using (owner = auth.uid() or exists (select 1 from public.editors e where e.list_id = id and e.user_id = auth.uid()))
  with check (owner = auth.uid() or exists (select 1 from public.editors e where e.list_id = id and e.user_id = auth.uid()));
revoke execute on function public.guard_link() from public, anon, authenticated;
revoke execute on function public.create_link(uuid, boolean), public.join_link(text), public.stop_links(uuid) from public, anon;
grant execute on function public.create_link(uuid, boolean), public.join_link(text), public.stop_links(uuid) to authenticated;
alter publication supabase_realtime add table public.lists;

-- apagar fotos sem uso
create policy "ver minhas fotos" on storage.objects for select to authenticated using (bucket_id = 'fotos' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "apagar minhas fotos" on storage.objects for delete to authenticated using (bucket_id = 'fotos' and (storage.foldername(name))[1] = auth.uid()::text);
create function public.orphan_photos() returns setof text language sql stable security definer set search_path = '' as
$$ select o.name from storage.objects o
  where o.bucket_id = 'fotos' and (storage.foldername(o.name))[1] = auth.uid()::text and o.created_at < now() - interval '10 minutes'
    and not exists (select 1 from public.lists l where strpos(l.data::text, o.name) > 0)
    and not exists (select 1 from public.profiles p where strpos(coalesce(p.avatar,''), o.name) > 0) $$;
revoke execute on function public.orphan_photos() from public, anon;
grant execute on function public.orphan_photos() to authenticated;

-- opiniões: quem vê a lista pode dizer onde colocaria cada foto
create table public.opinions (
  list_id uuid not null references public.lists on delete cascade,
  item_id text not null check (length(item_id) <= 64),
  user_id uuid not null default auth.uid() references public.profiles on delete cascade,
  tier_id text check (length(tier_id) <= 64),
  body text not null default '' check (length(body) <= 300),
  updated_at timestamptz not null default now(),
  primary key (list_id, item_id, user_id),
  check (tier_id is not null or body <> '')
);
alter table public.opinions enable row level security;
revoke all on public.opinions from anon;
grant select, insert, update, delete on public.opinions to authenticated;
create policy "ver opinioes" on public.opinions for select to authenticated
  using (exists (select 1 from public.lists l where l.id = list_id));
create policy "opinar" on public.opinions for insert to authenticated
  with check (user_id = auth.uid() and exists (select 1 from public.lists l where l.id = list_id));
create policy "mudar minha opiniao" on public.opinions for update to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid() and exists (select 1 from public.lists l where l.id = list_id));
create policy "apagar opiniao" on public.opinions for delete to authenticated
  using (user_id = auth.uid() or exists (select 1 from public.lists l where l.id = list_id and l.owner = auth.uid()));
