-- إصلاح صلاحيات المنتجات ورفع صور متجر زيد
-- نفّذ هذا الملف مرة واحدة من Supabase > SQL Editor.
-- يجب أن يكون حساب المدير موجوداً في public.profiles وأن تكون role = 'admin'.

alter table public.products enable row level security;

drop policy if exists "products public read active" on public.products;
create policy "products public read active" on public.products
for select to anon, authenticated
using (active = true or (auth.uid() is not null and exists (
  select 1 from public.profiles p where p.id = auth.uid() and p.role = 'admin'
)));

drop policy if exists "products admin insert" on public.products;
create policy "products admin insert" on public.products
for insert to authenticated
with check (exists (select 1 from public.profiles p where p.id = auth.uid() and p.role = 'admin'));

drop policy if exists "products admin update" on public.products;
create policy "products admin update" on public.products
for update to authenticated
using (exists (select 1 from public.profiles p where p.id = auth.uid() and p.role = 'admin'))
with check (exists (select 1 from public.profiles p where p.id = auth.uid() and p.role = 'admin'));

drop policy if exists "products admin delete" on public.products;
create policy "products admin delete" on public.products
for delete to authenticated
using (exists (select 1 from public.profiles p where p.id = auth.uid() and p.role = 'admin'));

-- مساحة عامة لعرض صور المنتجات، والرفع/الحذف للمدير فقط.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('product-images', 'product-images', true, 5242880, array['image/jpeg','image/png','image/webp','image/gif'])
on conflict (id) do update set public = true, file_size_limit = 5242880,
  allowed_mime_types = array['image/jpeg','image/png','image/webp','image/gif'];

drop policy if exists "product images public read" on storage.objects;
create policy "product images public read" on storage.objects
for select to anon, authenticated using (bucket_id = 'product-images');

drop policy if exists "product images admin upload" on storage.objects;
create policy "product images admin upload" on storage.objects
for insert to authenticated with check (
  bucket_id = 'product-images' and exists (
    select 1 from public.profiles p where p.id = auth.uid() and p.role = 'admin'
  )
);

drop policy if exists "product images admin update" on storage.objects;
create policy "product images admin update" on storage.objects
for update to authenticated using (
  bucket_id = 'product-images' and exists (
    select 1 from public.profiles p where p.id = auth.uid() and p.role = 'admin'
  )
) with check (
  bucket_id = 'product-images' and exists (
    select 1 from public.profiles p where p.id = auth.uid() and p.role = 'admin'
  )
);

drop policy if exists "product images admin delete" on storage.objects;
create policy "product images admin delete" on storage.objects
for delete to authenticated using (
  bucket_id = 'product-images' and exists (
    select 1 from public.profiles p where p.id = auth.uid() and p.role = 'admin'
  )
);
