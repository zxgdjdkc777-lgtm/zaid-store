-- إعداد آمن للملفات الشخصية ولوحة مدير Zaid Store
-- شغّل هذا الملف في Supabase > SQL Editor بعد تشغيل المخطط الأصلي.

-- إنشاء ملف profile تلقائياً لكل حساب جديد.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, full_name, role)
  values (
    new.id,
    coalesce(nullif(new.raw_user_meta_data->>'full_name',''), split_part(new.email,'@',1), 'زبون'),
    'customer'
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
after insert on auth.users
for each row execute procedure public.handle_new_user();

-- المستخدم يستطيع قراءة ملفه فقط. لا توجد سياسة تسمح له بتغيير role.
drop policy if exists "users read own profile" on public.profiles;
create policy "users read own profile" on public.profiles
for select to authenticated
using (id = auth.uid());

-- تفعيل RLS صراحةً على profiles.
alter table public.profiles enable row level security;

-- بعد إنشاء حساب المدير من صفحة المتجر، بدّل البريد في السطر التالي ببريد حسابك
-- ثم نفّذ السطر وحده في SQL Editor لتعيين هذا الحساب مديراً.
-- update public.profiles
-- set role = 'admin'
-- where id = (select id from auth.users where email = 'YOUR-EMAIL@example.com');
