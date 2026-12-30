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
