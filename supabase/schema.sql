-- =====================================================================
--  UniRoom — Universitet auditoriyalarini onlayn bron qilish va monitoring
--  Supabase (PostgreSQL) to'liq sxemasi: jadvallar, triggerlar, RLS, seed
--
--  Ishlatish: Supabase Dashboard → SQL Editor → New query → butun faylni
--  joylab "Run" bosing. Skript qayta ishga tushirilganda ham xato bermaydi.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. JADVALLAR
-- ---------------------------------------------------------------------

-- 1.1 Foydalanuvchi profillari (auth.users bilan 1:1)
create table if not exists public.profiles (
  id          uuid primary key references auth.users (id) on delete cascade,
  full_name   text        not null default '',
  department  text,
  email       text,
  role        text        not null default 'user' check (role in ('user', 'admin')),
  created_at  timestamptz not null default now()
);
alter table public.profiles add column if not exists email      text;
alter table public.profiles add column if not exists department text;
alter table public.profiles add column if not exists created_at timestamptz not null default now();

-- 1.2 Auditoriyalar fondi
create table if not exists public.rooms (
  id             uuid primary key default gen_random_uuid(),
  code           text        not null,
  name           text        not null,
  building       text        not null,
  floor          int         not null default 1 check (floor >= 0),
  capacity       int         not null check (capacity > 0),
  room_type      text        not null default 'lecture'
                 check (room_type in ('lecture', 'lab', 'computer', 'conference')),
  has_projector  boolean     not null default false,
  has_ac         boolean     not null default false,
  has_computers  int         not null default 0 check (has_computers >= 0),
  notes          text,
  is_active      boolean     not null default true,
  created_at     timestamptz not null default now()
);
create unique index if not exists rooms_code_key on public.rooms (code);

-- 1.3 Bron arizalari
create table if not exists public.bookings (
  id                uuid primary key default gen_random_uuid(),
  room_id           uuid        not null references public.rooms (id) on delete restrict,
  user_id           uuid        not null references public.profiles (id) on delete cascade,
  booking_date      date        not null,
  time_slot         text        not null
                    check (time_slot in ('08:30 - 09:50', '10:00 - 11:20', '11:30 - 12:50',
                                         '14:00 - 15:20', '15:30 - 16:50')),
  purpose_type      text        not null default 'class' check (purpose_type in ('class', 'event')),
  title             text        not null check (char_length(btrim(title)) between 3 and 200),
  group_or_org      text,
  attendees         int         check (attendees is null or attendees > 0),
  status            text        not null default 'pending'
                    check (status in ('pending', 'approved', 'rejected', 'cancelled')),
  rejection_reason  text,
  decided_by        uuid,
  decided_at        timestamptz,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now()
);
alter table public.bookings add column if not exists attendees  int;
alter table public.bookings add column if not exists decided_by uuid;
alter table public.bookings add column if not exists decided_at timestamptz;
alter table public.bookings add column if not exists updated_at timestamptz not null default now();

-- Bir xona + sana + juftlik uchun faqat BITTA tasdiqlangan bron bo'lishi mumkin
create unique index if not exists bookings_one_approved_per_slot
  on public.bookings (room_id, booking_date, time_slot)
  where status = 'approved';

-- Bir foydalanuvchi bir xona/vaqtga takroran faol ariza yubora olmaydi
create unique index if not exists bookings_one_active_per_user_slot
  on public.bookings (user_id, room_id, booking_date, time_slot)
  where status in ('pending', 'approved');

create index if not exists bookings_date_idx      on public.bookings (booking_date);
create index if not exists bookings_user_idx      on public.bookings (user_id);
create index if not exists bookings_room_date_idx on public.bookings (room_id, booking_date);

-- ---------------------------------------------------------------------
-- 2. YORDAMCHI FUNKSIYALAR
-- ---------------------------------------------------------------------

-- Joriy foydalanuvchi admin ekanini tekshiradi (RLS rekursiyasidan qochish uchun security definer)
create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.profiles where id = auth.uid() and role = 'admin'
  );
$$;

-- Yangi ro'yxatdan o'tgan foydalanuvchi uchun profil yaratish
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, full_name, department, email)
  values (
    new.id,
    coalesce(new.raw_user_meta_data ->> 'full_name', ''),
    new.raw_user_meta_data ->> 'department',
    new.email
  )
  on conflict (id) do update set email = excluded.email;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Allaqachon mavjud foydalanuvchilar uchun profillarni to'ldirish
insert into public.profiles (id, full_name, email)
select u.id, coalesce(u.raw_user_meta_data ->> 'full_name', ''), u.email
from auth.users u
on conflict (id) do nothing;

-- Oddiy foydalanuvchi o'z rolini admin qilib qo'ya olmasligi uchun himoya
create or replace function public.guard_profile_update()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.id is distinct from old.id then
    raise exception 'Profil identifikatorini o‘zgartirib bo‘lmaydi' using errcode = '42501';
  end if;
  -- auth.uid() null bo'lsa — SQL Editor / service_role (ishonchli kontekst)
  if new.role is distinct from old.role and auth.uid() is not null and not public.is_admin() then
    raise exception 'Rolni o‘zgartirish huquqingiz yo‘q' using errcode = '42501';
  end if;
  return new;
end;
$$;

drop trigger if exists profiles_guard on public.profiles;
create trigger profiles_guard
  before update on public.profiles
  for each row execute function public.guard_profile_update();

-- Bron arizalari uchun biznes-qoidalar (server tomonida majburiy tekshiruv)
create or replace function public.bookings_guard()
returns trigger
language plpgsql
as $$
declare
  v_room   public.rooms%rowtype;
  v_now    timestamp := now() at time zone 'Asia/Tashkent';
  v_today  date      := (now() at time zone 'Asia/Tashkent')::date;
  v_uid    uuid      := auth.uid();
  v_admin  boolean   := public.is_admin();
begin
  if tg_op = 'INSERT' then
    select * into v_room from public.rooms where id = new.room_id;
    if not found or not v_room.is_active then
      raise exception 'Auditoriya topilmadi yoki faol emas' using errcode = 'P0001';
    end if;

    if new.attendees is not null and new.attendees > v_room.capacity then
      raise exception 'Ishtirokchilar soni xona sig‘imidan (%) oshib ketdi', v_room.capacity
        using errcode = 'P0001';
    end if;

    if extract(isodow from new.booking_date) = 7 then
      raise exception 'Yakshanba kuni auditoriyalar bron qilinmaydi' using errcode = 'P0001';
    end if;

    if v_uid is not null and not v_admin then
      new.status := 'pending';           -- foydalanuvchi faqat "kutilmoqda" holatida yarata oladi
      new.user_id := v_uid;
      new.rejection_reason := null;
      new.decided_by := null;
      new.decided_at := null;

      if new.booking_date < v_today then
        raise exception 'O‘tib ketgan sanaga bron qilib bo‘lmaydi' using errcode = 'P0001';
      end if;
      if new.booking_date > v_today + 90 then
        raise exception 'Bron faqat 90 kun oldindan qilinadi' using errcode = 'P0001';
      end if;
      if new.booking_date = v_today
         and split_part(new.time_slot, ' - ', 1)::time < v_now::time then
        raise exception 'Bu juftlik vaqti allaqachon boshlangan' using errcode = 'P0001';
      end if;
    end if;

  else -- UPDATE
    new.updated_at := now();

    if v_uid is not null and not v_admin then
      -- Oddiy foydalanuvchi faqat o'z arizasini BEKOR QILA oladi
      if new.room_id        is distinct from old.room_id
         or new.user_id     is distinct from old.user_id
         or new.booking_date is distinct from old.booking_date
         or new.time_slot   is distinct from old.time_slot
         or new.purpose_type is distinct from old.purpose_type
         or new.title       is distinct from old.title
         or new.group_or_org is distinct from old.group_or_org
         or new.attendees   is distinct from old.attendees
         or new.rejection_reason is distinct from old.rejection_reason
         or new.decided_by  is distinct from old.decided_by
         or new.decided_at  is distinct from old.decided_at then
        raise exception 'Arizani tahrirlash mumkin emas, faqat bekor qilish mumkin'
          using errcode = '42501';
      end if;
      if new.status is distinct from old.status
         and not (new.status = 'cancelled' and old.status in ('pending', 'approved')) then
        raise exception 'Faqat kutilayotgan yoki tasdiqlangan arizani bekor qilish mumkin'
          using errcode = '42501';
      end if;
    end if;

    if new.status is distinct from old.status and new.status in ('approved', 'rejected') then
      new.decided_by := v_uid;
      new.decided_at := now();
    end if;
  end if;

  return new;
end;
$$;

drop trigger if exists bookings_guard_trg on public.bookings;
create trigger bookings_guard_trg
  before insert or update on public.bookings
  for each row execute function public.bookings_guard();

-- Ariza tasdiqlanganda shu xona/vaqtga yuborilgan boshqa kutilayotgan arizalar avtomatik rad etiladi
create or replace function public.bookings_after_approve()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  update public.bookings
     set status = 'rejected',
         rejection_reason = 'Shu vaqt uchun boshqa ariza tasdiqlandi',
         decided_at = now()
   where room_id = new.room_id
     and booking_date = new.booking_date
     and time_slot = new.time_slot
     and status = 'pending'
     and id <> new.id;
  return null;
end;
$$;

drop trigger if exists bookings_after_approve_trg on public.bookings;
create trigger bookings_after_approve_trg
  after insert or update of status on public.bookings
  for each row
  when (new.status = 'approved')
  execute function public.bookings_after_approve();

-- ---------------------------------------------------------------------
-- 3. ROW LEVEL SECURITY (RLS)
-- ---------------------------------------------------------------------
alter table public.profiles enable row level security;
alter table public.rooms    enable row level security;
alter table public.bookings enable row level security;

-- profiles
drop policy if exists "profiles_select_own_or_admin" on public.profiles;
create policy "profiles_select_own_or_admin" on public.profiles
  for select to authenticated
  using (id = auth.uid() or public.is_admin());

drop policy if exists "profiles_update_own" on public.profiles;
create policy "profiles_update_own" on public.profiles
  for update to authenticated
  using (id = auth.uid())
  with check (id = auth.uid());

drop policy if exists "profiles_update_admin" on public.profiles;
create policy "profiles_update_admin" on public.profiles
  for update to authenticated
  using (public.is_admin())
  with check (public.is_admin());

-- rooms
drop policy if exists "rooms_select_public" on public.rooms;
create policy "rooms_select_public" on public.rooms
  for select to anon, authenticated
  using (is_active or public.is_admin());

drop policy if exists "rooms_admin_insert" on public.rooms;
create policy "rooms_admin_insert" on public.rooms
  for insert to authenticated with check (public.is_admin());

drop policy if exists "rooms_admin_update" on public.rooms;
create policy "rooms_admin_update" on public.rooms
  for update to authenticated using (public.is_admin()) with check (public.is_admin());

drop policy if exists "rooms_admin_delete" on public.rooms;
create policy "rooms_admin_delete" on public.rooms
  for delete to authenticated using (public.is_admin());

-- bookings
drop policy if exists "bookings_select" on public.bookings;
create policy "bookings_select" on public.bookings
  for select to anon, authenticated
  using (
    status in ('pending', 'approved')      -- monitoring uchun hamma ko'ra oladi
    or user_id = auth.uid()                -- o'z arizalari (rad etilgan/bekor qilingan ham)
    or public.is_admin()
  );

drop policy if exists "bookings_insert_own" on public.bookings;
create policy "bookings_insert_own" on public.bookings
  for insert to authenticated
  with check (user_id = auth.uid() or public.is_admin());

drop policy if exists "bookings_update_own" on public.bookings;
create policy "bookings_update_own" on public.bookings
  for update to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

drop policy if exists "bookings_update_admin" on public.bookings;
create policy "bookings_update_admin" on public.bookings
  for update to authenticated
  using (public.is_admin()) with check (public.is_admin());

drop policy if exists "bookings_delete_admin" on public.bookings;
create policy "bookings_delete_admin" on public.bookings
  for delete to authenticated using (public.is_admin());

-- ---------------------------------------------------------------------
-- 4. REAL-TIME (jonli yangilanish)
-- ---------------------------------------------------------------------
do $$
begin
  begin
    alter publication supabase_realtime add table public.bookings;
  exception when duplicate_object or undefined_object then null;
  end;
  begin
    alter publication supabase_realtime add table public.rooms;
  exception when duplicate_object or undefined_object then null;
  end;
end $$;

-- ---------------------------------------------------------------------
-- 5. BOSHLANG'ICH MA'LUMOTLAR (auditoriyalar)
-- ---------------------------------------------------------------------
insert into public.rooms
  (code, name, building, floor, capacity, room_type, has_projector, has_ac, has_computers, notes)
values
  ('A-101', 'Katta ma‘ruza zali',          'A-bino', 1, 120, 'lecture',    true,  true,  0,  'Oqim ma‘ruzalari uchun'),
  ('A-102', 'Ma‘ruza zali №2',             'A-bino', 1,  80, 'lecture',    true,  true,  0,  null),
  ('A-201', 'Ma‘ruza zali №3',             'A-bino', 2,  60, 'lecture',    true,  false, 0,  null),
  ('A-205', 'Seminar xonasi',              'A-bino', 2,  40, 'conference', true,  true,  0,  'Davra stoli, mikrofon'),
  ('B-101', 'Kompyuter xonasi №1',         'B-bino', 1,  30, 'computer',   true,  true,  30, 'Windows 11, Visual Studio Code'),
  ('B-102', 'Kompyuter xonasi №2',         'B-bino', 1,  24, 'computer',   true,  true,  24, null),
  ('B-203', 'Elektronika laboratoriyasi',  'B-bino', 2,  20, 'lab',        false, true,  4,  'Maxsus jihozlar bilan'),
  ('B-204', 'Tarmoq laboratoriyasi',       'B-bino', 2,  24, 'lab',        true,  true,  12, 'Cisco jihozlari'),
  ('D-104', 'Dasturiy injiniring xonasi',  'D-bino', 1,  28, 'computer',   true,  true,  28, null),
  ('D-201', 'Ma‘ruza zali №4',             'D-bino', 2,  50, 'lecture',    true,  true,  0,  null),
  ('D-301', 'Konferensiya zali',           'D-bino', 3, 150, 'conference', true,  true,  0,  'Tadbirlar, anjumanlar uchun')
on conflict (code) do nothing;

-- ---------------------------------------------------------------------
-- 6. BIRINCHI ADMINNI TAYINLASH
--    Avval saytda ro'yxatdan o'ting, so'ng pastdagi so'rovni o'z emailingiz
--    bilan alohida ishga tushiring (izohni olib tashlang):
-- ---------------------------------------------------------------------
-- update public.profiles set role = 'admin' where email = 'sizning@emailingiz.uz';
