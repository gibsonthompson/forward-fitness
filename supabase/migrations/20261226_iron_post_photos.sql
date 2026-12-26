-- Photos on posts. Private: only the owner and people who can see the post can open one.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('iron-post-photos', 'iron-post-photos', false, 1500000, array['image/jpeg']);

-- The file lives in the owner's own folder: <user id>/<random>.jpg
alter table public.iron_posts add column photo text
  constraint iron_posts_photo_own check (photo ~ ('^' || user_id || '/[0-9a-f-]{36}\.jpg$'));
create unique index iron_posts_photo on public.iron_posts (photo) where photo is not null;
grant insert (photo) on public.iron_posts to authenticated;

create policy iron_post_photos_read on storage.objects for select to authenticated
  using (bucket_id = 'iron-post-photos' and ((storage.foldername(name))[1] = (select auth.uid())::text
    or exists (select 1 from public.iron_posts p where p.photo = name)));
create policy iron_post_photos_add on storage.objects for insert to authenticated
  with check (bucket_id = 'iron-post-photos' and name ~ ('^' || (select auth.uid())::text || '/[0-9a-f-]{36}\.jpg$'));
create policy iron_post_photos_delete on storage.objects for delete to authenticated
  using (bucket_id = 'iron-post-photos' and (storage.foldername(name))[1] = (select auth.uid())::text);
