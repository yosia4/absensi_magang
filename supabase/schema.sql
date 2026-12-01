  -- Run this in the Supabase SQL editor. The RPC protects QR validation and timestamps.
  create table if not exists public.profiles (
    id uuid primary key references auth.users(id) on delete cascade,
    name text not null, email text, role text not null check (role in ('admin','intern')) default 'intern',
    photo_url text, department text, internship_start date, internship_end date,
    is_active boolean not null default true, created_at timestamptz not null default now()
  );
  create table if not exists public.qr_sessions (
  id uuid primary key default gen_random_uuid(), token text not null unique, expires_at timestamptz not null,
  is_active boolean not null default true, created_at timestamptz not null default now()
  );
  alter table public.qr_sessions add column if not exists latitude double precision;
  alter table public.qr_sessions add column if not exists longitude double precision;
  alter table public.qr_sessions add column if not exists radius_m integer not null default 150 check (radius_m between 25 and 1000);
  alter table public.qr_sessions add column if not exists is_static boolean not null default false;
  alter table public.qr_sessions add column if not exists label text;
  create table if not exists public.attendance (
  id uuid primary key default gen_random_uuid(), user_id uuid not null references public.profiles(id) on delete cascade,
  date date not null default current_date, check_in timestamptz, check_out timestamptz,
  status text not null default 'Hadir', created_at timestamptz not null default now(), unique(user_id,date)
  );
  alter table public.profiles enable row level security; alter table public.qr_sessions enable row level security; alter table public.attendance enable row level security;
  -- SECURITY DEFINER avoids recursive RLS checks when resolving the current user's role.
  create or replace function public.is_admin() returns boolean language sql stable security definer set search_path=public as $$
    select exists(select 1 from public.profiles where id=auth.uid() and role='admin' and is_active=true);
  $$;
  -- Create the intern profile at the same time an Authentication user is created.
  -- This prevents an account from being created without a matching login profile.
  create or replace function public.handle_new_intern() returns trigger language plpgsql security definer set search_path=public as $$
  begin
    insert into public.profiles (id, name, email, role, department, internship_start, internship_end, is_active)
    values (
      new.id,
      coalesce(new.raw_user_meta_data->>'name', split_part(new.email, '@', 1)),
      new.email,
      'intern',
      nullif(new.raw_user_meta_data->>'department', ''),
      nullif(new.raw_user_meta_data->>'internship_start', '')::date,
      nullif(new.raw_user_meta_data->>'internship_end', '')::date,
      true
    )
    on conflict (id) do update set
      name = excluded.name, email = excluded.email, department = excluded.department,
      internship_start = excluded.internship_start, internship_end = excluded.internship_end;
    return new;
  end;
  $$;
  drop trigger if exists on_auth_user_created on auth.users;
  create trigger on_auth_user_created after insert on auth.users for each row execute procedure public.handle_new_intern();
  drop policy if exists "own profile" on public.profiles;
  drop policy if exists "admin create profile" on public.profiles;
  drop policy if exists "admin update profile" on public.profiles;
  drop policy if exists "admin delete profile" on public.profiles;
  drop policy if exists "own attendance" on public.attendance;
  drop policy if exists "admin qr management" on public.qr_sessions;
  create policy "own profile" on public.profiles for select using (auth.uid()=id or public.is_admin());
  create policy "admin create profile" on public.profiles for insert with check (public.is_admin());
  create policy "admin update profile" on public.profiles for update using (public.is_admin()) with check (public.is_admin());
  create policy "admin delete profile" on public.profiles for delete using (public.is_admin());
  create policy "own attendance" on public.attendance for select using (auth.uid()=user_id or public.is_admin());
  create policy "admin qr management" on public.qr_sessions for all using (public.is_admin()) with check (public.is_admin());
  drop function if exists public.scan_attendance(text);
  create or replace function public.scan_attendance(qr_token text, scan_latitude double precision, scan_longitude double precision) returns public.attendance language plpgsql security definer set search_path=public as $$
  declare a public.attendance; session_record public.qr_sessions; attendance_day date := (now() at time zone 'Asia/Jakarta')::date; distance_m double precision; begin
  select * into session_record from qr_sessions where token=qr_token and is_active and expires_at>now();
  if session_record.id is null then raise exception 'QR Code tidak valid atau sudah kedaluwarsa'; end if;
  if session_record.latitude is null or session_record.longitude is null then raise exception 'QR ini tidak memiliki lokasi gedung yang valid'; end if;
  if scan_latitude is null or scan_longitude is null then raise exception 'Lokasi GPS diperlukan untuk absensi'; end if;
  distance_m := 6371000 * acos(least(1.0, greatest(-1.0, cos(radians(session_record.latitude)) * cos(radians(scan_latitude)) * cos(radians(scan_longitude) - radians(session_record.longitude)) + sin(radians(session_record.latitude)) * sin(radians(scan_latitude)))));
  if distance_m > session_record.radius_m then raise exception 'Anda berada di luar area absensi gedung (jarak % meter)', round(distance_m); end if;
  select * into a from attendance where user_id=auth.uid() and date=attendance_day for update;
  if a.id is null then insert into attendance(user_id,date,check_in,status) values(auth.uid(),attendance_day,now(),case when (now() at time zone 'Asia/Jakarta')::time > time '08:00' then 'Terlambat' else 'Hadir' end) returning * into a;
  elsif a.check_out is null then update attendance set check_out=now() where id=a.id returning * into a;
  else raise exception 'Absensi hari ini sudah selesai'; end if; return a; end; $$;

  -- Create settings before the additive ALTER statements below so a fresh run succeeds.
  create table if not exists public.system_settings (
    id smallint primary key default 1 check (id = 1),
    work_start_time time not null default time '08:00'
  );
  insert into public.system_settings (id, work_start_time)
  values (1, time '08:00') on conflict (id) do nothing;

  -- Additional operational settings, audit log, and per-user notifications.
  alter table public.system_settings add column if not exists work_end_time time not null default time '16:00';
  alter table public.system_settings add column if not exists late_tolerance_minutes integer not null default 0 check (late_tolerance_minutes between 0 and 120);
  alter table public.system_settings add column if not exists work_days smallint[] not null default array[1,2,3,4,5];
  alter table public.system_settings add column if not exists qr_enabled boolean not null default true;
  create table if not exists public.audit_logs (id bigint generated always as identity primary key, actor_id uuid references public.profiles(id) on delete set null, action text not null, target_id uuid, details jsonb not null default '{}'::jsonb, created_at timestamptz not null default now());
  create table if not exists public.notifications (id bigint generated always as identity primary key, user_id uuid not null references public.profiles(id) on delete cascade, title text not null, message text not null, read_at timestamptz, created_at timestamptz not null default now());
  alter table public.audit_logs enable row level security; alter table public.notifications enable row level security;
  drop policy if exists "admin audit logs" on public.audit_logs;
  drop policy if exists "own notifications" on public.notifications;
  create policy "admin audit logs" on public.audit_logs for select using (public.is_admin());
  create policy "own notifications" on public.notifications for select using (auth.uid()=user_id);

  -- Final, restricted attendance RPC: only active interns can scan, and it respects all settings.
  create or replace function public.scan_attendance(qr_token text, scan_latitude double precision, scan_longitude double precision) returns public.attendance language plpgsql security definer set search_path=public as $$
  declare a public.attendance; session_record public.qr_sessions; attendance_day date := (now() at time zone 'Asia/Jakarta')::date; distance_m double precision; configured_start time; configured_tolerance integer; allowed_days smallint[]; qr_is_enabled boolean; begin
  if not exists(select 1 from profiles where id=auth.uid() and role='intern' and is_active) then raise exception 'Hanya akun anak magang aktif yang dapat melakukan absensi'; end if;
  select work_start_time,late_tolerance_minutes,work_days,qr_enabled into configured_start,configured_tolerance,allowed_days,qr_is_enabled from system_settings where id=1;
  configured_start:=coalesce(configured_start,time '08:00'); configured_tolerance:=coalesce(configured_tolerance,0); allowed_days:=coalesce(allowed_days,array[1,2,3,4,5]); qr_is_enabled:=coalesce(qr_is_enabled,true);
  if not qr_is_enabled then raise exception 'QR absensi sedang dinonaktifkan oleh admin'; end if;
  if not (extract(isodow from (now() at time zone 'Asia/Jakarta'))::smallint = any(allowed_days)) then raise exception 'Absensi tidak tersedia pada hari ini'; end if;
  select * into session_record from qr_sessions where token=qr_token and is_active and expires_at>now();
  if session_record.id is null then raise exception 'QR Code tidak valid atau sudah kedaluwarsa'; end if;
  if session_record.latitude is null or session_record.longitude is null or scan_latitude is null or scan_longitude is null then raise exception 'Lokasi GPS diperlukan untuk absensi'; end if;
  distance_m:=6371000*acos(least(1.0,greatest(-1.0,cos(radians(session_record.latitude))*cos(radians(scan_latitude))*cos(radians(scan_longitude)-radians(session_record.longitude))+sin(radians(session_record.latitude))*sin(radians(scan_latitude)))));
  if distance_m>session_record.radius_m then raise exception 'Anda berada di luar area absensi gedung (jarak % meter)',round(distance_m); end if;
  select * into a from attendance where user_id=auth.uid() and date=attendance_day for update;
  if a.id is null then insert into attendance(user_id,date,check_in,status) values(auth.uid(),attendance_day,now(),case when (now() at time zone 'Asia/Jakarta')::time > configured_start+(configured_tolerance||' minutes')::interval then 'Terlambat' else 'Hadir' end) returning * into a; insert into audit_logs(actor_id,action,target_id,details) values(auth.uid(),'check_in',a.id,jsonb_build_object('status',a.status));
  elsif a.check_out is null then update attendance set check_out=now() where id=a.id returning * into a; insert into audit_logs(actor_id,action,target_id) values(auth.uid(),'check_out',a.id);
  else raise exception 'Absensi hari ini sudah selesai'; end if; return a; end; $$;
  grant execute on function public.scan_attendance(text, double precision, double precision) to authenticated;

  -- Enable live dashboard updates (safe to run more than once).
  do $$ begin
    if not exists (select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='attendance') then
      alter publication supabase_realtime add table public.attendance;
    end if;
    if not exists (select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='profiles') then
      alter publication supabase_realtime add table public.profiles;
    end if;
  end $$;

  -- Admin-managed attendance configuration.
  create table if not exists public.system_settings (
    id smallint primary key default 1 check (id = 1),
    work_start_time time not null default time '08:00'
  );
  insert into public.system_settings (id, work_start_time) values (1, time '08:00') on conflict (id) do nothing;
  alter table public.system_settings enable row level security;
  drop policy if exists "admin manage system settings" on public.system_settings;
  create policy "admin manage system settings" on public.system_settings for all using (public.is_admin()) with check (public.is_admin());

  -- Profile photos uploaded from the account settings form.
  insert into storage.buckets (id, name, public) values ('profile-photos', 'profile-photos', true) on conflict (id) do update set public = true;
  drop policy if exists "profile photo view" on storage.objects;
  drop policy if exists "profile photo upload" on storage.objects;
  drop policy if exists "profile photo update" on storage.objects;
  create policy "profile photo view" on storage.objects for select using (bucket_id = 'profile-photos');
  create policy "profile photo upload" on storage.objects for insert to authenticated with check (bucket_id = 'profile-photos' and (storage.foldername(name))[1] = auth.uid()::text);
  create policy "profile photo update" on storage.objects for update to authenticated using (bucket_id = 'profile-photos' and (storage.foldername(name))[1] = auth.uid()::text) with check (bucket_id = 'profile-photos' and (storage.foldername(name))[1] = auth.uid()::text);

  -- Read the current admin setting whenever a new check-in is written.
  create or replace function public.scan_attendance(qr_token text, scan_latitude double precision, scan_longitude double precision) returns public.attendance language plpgsql security definer set search_path=public as $$
  declare a public.attendance; session_record public.qr_sessions; attendance_day date := (now() at time zone 'Asia/Jakarta')::date; distance_m double precision; configured_start time; begin
  select work_start_time into configured_start from system_settings where id=1;
  configured_start := coalesce(configured_start, time '08:00');
  select * into session_record from qr_sessions where token=qr_token and is_active and expires_at>now();
  if session_record.id is null then raise exception 'QR Code tidak valid atau sudah kedaluwarsa'; end if;
  if session_record.latitude is null or session_record.longitude is null then raise exception 'QR ini tidak memiliki lokasi gedung yang valid'; end if;
  if scan_latitude is null or scan_longitude is null then raise exception 'Lokasi GPS diperlukan untuk absensi'; end if;
  distance_m := 6371000 * acos(
    least(1.0, greatest(-1.0,
      cos(radians(session_record.latitude)) * cos(radians(scan_latitude)) * cos(radians(scan_longitude) - radians(session_record.longitude))
      + sin(radians(session_record.latitude)) * sin(radians(scan_latitude))
    ))
  );
  if distance_m > session_record.radius_m then raise exception 'Anda berada di luar area absensi gedung (jarak % meter)', round(distance_m); end if;
  select * into a from attendance where user_id=auth.uid() and date=attendance_day for update;
  if a.id is null then insert into attendance(user_id,date,check_in,status) values(auth.uid(),attendance_day,now(),case when (now() at time zone 'Asia/Jakarta')::time > configured_start then 'Terlambat' else 'Hadir' end) returning * into a;
  elsif a.check_out is null then update attendance set check_out=now() where id=a.id returning * into a;
  else raise exception 'Absensi hari ini sudah selesai'; end if; return a; end; $$;


-- Koreksi salah scan pulang (migration 013).
-- Koreksi khusus salah scan: kosongkan jam pulang tanpa mengubah jam masuk/status.
create or replace function public.clear_attendance_checkout(
  target_user_id uuid,
  target_date date,
  expected_check_out timestamptz,
  correction_reason text
) returns public.attendance
language plpgsql security definer set search_path = public as $$
declare
  existing public.attendance;
  result public.attendance;
begin
  if not public.is_admin() then
    raise exception 'Hanya admin yang dapat menghapus absen pulang';
  end if;
  if correction_reason is null or length(btrim(correction_reason)) < 5 then
    raise exception 'Alasan koreksi minimal 5 karakter';
  end if;
  if target_user_id is null or target_date is null then
    raise exception 'Pilih peserta dan tanggal absensi';
  end if;
  select * into existing from public.attendance
    where user_id = target_user_id and date = target_date for update;
  if existing.id is null then
    raise exception 'Absensi pada tanggal ini belum tercatat';
  end if;
  if existing.check_in is null then
    raise exception 'Jam masuk belum tercatat. Gunakan koreksi jam/status untuk meninjau absensi ini';
  end if;
  if existing.check_out is null then
    raise exception 'Jam pulang sudah kosong. Tidak ada yang perlu dihapus';
  end if;
  if expected_check_out is null or existing.check_out is distinct from expected_check_out then
    raise exception 'Jam pulang sudah berubah. Muat ulang dan periksa kembali sebelum menghapus';
  end if;
  update public.attendance set check_out = null where id = existing.id
    returning * into result;
  insert into public.audit_logs(actor_id, action, target_id, details)
    values(auth.uid(), 'clear_attendance_checkout', result.id, jsonb_build_object(
      'reason', btrim(correction_reason), 'user_id', target_user_id, 'date', target_date,
      'previous_check_out', existing.check_out, 'check_in', result.check_in, 'status', result.status
    ));
  insert into public.notifications(user_id, title, message)
    values(target_user_id, 'Absen pulang dikoreksi',
      'Jam pulang tanggal ' || to_char(target_date, 'DD-MM-YYYY') ||
      ' dihapus oleh pembimbing. Jam masuk dan status tetap tersimpan. Alasan: ' || btrim(correction_reason));
  return result;
end;
$$;
revoke all on function public.clear_attendance_checkout(uuid, date, timestamptz, text) from public, anon;
grant execute on function public.clear_attendance_checkout(uuid, date, timestamptz, text) to authenticated;

-- Admin-only removal of an incorrect attendance record, with an audit trail.
create or replace function public.delete_attendance(
  target_user_id uuid,
  target_date date,
  deletion_reason text
) returns void
language plpgsql security definer set search_path = public as $$
declare existing public.attendance;
begin
  if not public.is_admin() then raise exception 'Hanya admin yang dapat menghapus catatan absensi'; end if;
  if target_user_id is null or target_date is null then raise exception 'Pilih peserta dan tanggal absensi'; end if;
  if deletion_reason is null or length(trim(deletion_reason)) < 5 then raise exception 'Alasan penghapusan minimal 5 karakter'; end if;
  select * into existing from public.attendance
    where user_id = target_user_id and date = target_date for update;
  if existing.id is null then raise exception 'Catatan absensi untuk peserta dan tanggal tersebut tidak ditemukan'; end if;
  delete from public.attendance where id = existing.id;
  insert into public.audit_logs(actor_id, action, target_id, details)
    values (auth.uid(), 'delete_attendance', existing.id, jsonb_build_object(
      'reason', trim(deletion_reason), 'user_id', existing.user_id,
      'date', existing.date, 'deleted_record', to_jsonb(existing)
    ));
  insert into public.notifications(user_id, title, message)
    values (existing.user_id, 'Catatan absensi dihapus',
      'Catatan absensi tanggal ' || to_char(existing.date, 'DD-MM-YYYY') ||
      ' dihapus oleh admin. Alasan: ' || trim(deletion_reason));
end;
$$;
revoke all on function public.delete_attendance(uuid, date, text) from public, anon;
grant execute on function public.delete_attendance(uuid, date, text) to authenticated;

create or replace function public.correct_attendance_range(
  target_user_id uuid,
  start_date date,
  end_date date,
  new_check_in time,
  new_check_out time,
  new_status text,
  correction_reason text
) returns integer
language plpgsql security definer set search_path = public as $$
declare
  correction_date date;
  result public.attendance;
  changed_count integer := 0;
begin
  if not public.is_admin() then raise exception 'Hanya admin yang dapat mengoreksi absensi'; end if;
  if target_user_id is null or start_date is null or end_date is null then raise exception 'Pilih peserta dan rentang tanggal'; end if;
  if end_date < start_date then raise exception 'Tanggal akhir harus sama atau setelah tanggal awal'; end if;
  if correction_reason is null or length(trim(correction_reason)) < 5 then raise exception 'Alasan koreksi minimal 5 karakter'; end if;
  if new_status not in ('Hadir', 'Terlambat', 'Izin', 'Sakit', 'Alpa') then raise exception 'Status tidak valid'; end if;

  for correction_date in
    select generate_series(start_date::timestamp, end_date::timestamp, interval '1 day')::date
  loop
    insert into public.attendance(user_id, date, check_in, check_out, status)
    values (
      target_user_id,
      correction_date,
      case when new_check_in is null then null else (correction_date + new_check_in) at time zone 'Asia/Jakarta' end,
      case when new_check_out is null then null else (correction_date + new_check_out) at time zone 'Asia/Jakarta' end,
      new_status
    )
    on conflict (user_id, date) do update
      set check_in = excluded.check_in, check_out = excluded.check_out, status = excluded.status
    returning * into result;
    changed_count := changed_count + 1;
    insert into public.audit_logs(actor_id, action, target_id, details)
      values (auth.uid(), 'correct_attendance_range', result.id, jsonb_build_object(
        'reason', trim(correction_reason), 'user_id', target_user_id, 'date', correction_date,
        'date_from', start_date, 'date_to', end_date, 'status', new_status
      ));
  end loop;

  insert into public.notifications(user_id, title, message)
    values (target_user_id, 'Absensi dikoreksi',
      changed_count || ' catatan absensi tanggal ' || to_char(start_date, 'DD-MM-YYYY') ||
      ' sampai ' || to_char(end_date, 'DD-MM-YYYY') ||
      ' diperbarui admin. Alasan: ' || trim(correction_reason));
  return changed_count;
end;
$$;
revoke all on function public.correct_attendance_range(uuid, date, date, time, time, text, text) from public, anon;
grant execute on function public.correct_attendance_range(uuid, date, date, time, time, text, text) to authenticated;


-- Explicit scan intent (migration 014).
-- QR yang sama, aksi masuk/pulang eksplisit. Permintaan masuk tidak pernah menjadi pulang.
begin;
create or replace function public.scan_attendance(
  qr_token text, scan_latitude double precision, scan_longitude double precision,
  scan_action text, scan_date date
) returns public.attendance
language plpgsql security definer set search_path = public as $$
declare
  attendance_record public.attendance;
  qr_record public.qr_sessions;
  configured_start time;
  tolerance_minutes integer;
  allowed_days smallint[];
  qr_is_enabled boolean;
  scan_time timestamptz := clock_timestamp();
  local_day date := (scan_time at time zone 'Asia/Jakarta')::date;
  distance_m double precision;
begin
  if auth.uid() is null or not exists (
    select 1 from public.profiles where id = auth.uid() and role = 'intern' and is_active
  ) then raise exception 'Hanya anak magang aktif yang dapat absensi'; end if;
  if scan_action is null or scan_action not in ('check_in', 'check_out') then
    raise exception 'Pilih Absen Masuk atau Absen Pulang';
  end if;
  if scan_date is null or scan_date <> local_day then
    raise exception 'Tanggal sudah berganti. Kembali ke beranda dan mulai scan kembali';
  end if;
  select work_start_time, late_tolerance_minutes, work_days, qr_enabled
    into configured_start, tolerance_minutes, allowed_days, qr_is_enabled
    from public.system_settings where id = 1;
  if not coalesce(qr_is_enabled, true) then raise exception 'QR absensi sedang dinonaktifkan'; end if;
  if not (extract(isodow from local_day)::smallint = any(coalesce(allowed_days, array[1,2,3,4,5]::smallint[]))) then
    raise exception 'Absensi tidak tersedia pada hari ini';
  end if;
  select * into qr_record from public.qr_sessions
    where token = qr_token and is_active and expires_at > scan_time;
  if qr_record.id is null then raise exception 'QR tidak valid atau sudah kedaluwarsa'; end if;
  if qr_record.latitude is null or qr_record.longitude is null
    or scan_latitude is null or scan_longitude is null
    or scan_latitude not between -90 and 90 or scan_longitude not between -180 and 180 then
    raise exception 'QR atau lokasi GPS tidak valid';
  end if;
  distance_m := 6371000 * acos(least(1.0, greatest(-1.0,
    cos(radians(qr_record.latitude)) * cos(radians(scan_latitude))
    * cos(radians(scan_longitude) - radians(qr_record.longitude))
    + sin(radians(qr_record.latitude)) * sin(radians(scan_latitude))
  )));
  if distance_m is null or distance_m > qr_record.radius_m then raise exception 'Anda berada di luar area absensi'; end if;

  -- Serialisasi juga berlaku ketika baris absensi pertama belum ada.
  perform pg_advisory_xact_lock(hashtextextended(auth.uid()::text || ':' || local_day::text, 0));
  if scan_action = 'check_in' then
    insert into public.attendance(user_id, date, check_in, status)
      values(auth.uid(), local_day, scan_time,
        case when (scan_time at time zone 'Asia/Jakarta')::time > coalesce(configured_start, time '08:00')
          + make_interval(mins => coalesce(tolerance_minutes, 0)) then 'Terlambat' else 'Hadir' end)
      on conflict (user_id, date) do nothing;
  end if;
  select * into attendance_record from public.attendance
    where user_id = auth.uid() and date = local_day for update;
  if attendance_record.id is null or attendance_record.check_in is null then
    raise exception 'Jam masuk belum tercatat. Lakukan absen masuk atau hubungi pembimbing';
  end if;
  if attendance_record.status not in ('Hadir', 'Terlambat') then
    raise exception 'Status absensi tidak mengizinkan scan. Hubungi pembimbing';
  end if;
  -- Scan masuk berulang hanya mengembalikan catatan yang ada, tanpa mengubah jam.
  if scan_action = 'check_out' and attendance_record.check_out is null then
    if attendance_record.check_in > scan_time then raise exception 'Jam masuk belum valid untuk absen pulang'; end if;
    update public.attendance set check_out = scan_time where id = attendance_record.id
      returning * into attendance_record;
  end if;
  return attendance_record;
end;
$$;
revoke all on function public.scan_attendance(text, double precision, double precision, text, date) from public, anon;
grant execute on function public.scan_attendance(text, double precision, double precision, text, date) to authenticated;

-- Aplikasi lama harus dimuat ulang; jangan biarkan jalur lama tetap melakukan toggle.
create or replace function public.scan_attendance(
  qr_token text, scan_latitude double precision, scan_longitude double precision
) returns public.attendance language plpgsql security definer set search_path = public as $$
begin
  raise exception 'Muat ulang aplikasi, lalu pilih tombol Absen Masuk atau Absen Pulang';
end;
$$;
revoke all on function public.scan_attendance(text, double precision, double precision) from public, anon;
grant execute on function public.scan_attendance(text, double precision, double precision) to authenticated;
commit;


-- Automatic internship expiry (migration 020; requires pg_cron).
-- Nonaktif otomatis setelah tanggal selesai magang terlewati (WIB).
-- Memerlukan pg_cron, sama seperti migrasi pengingat 007.
begin;
create extension if not exists pg_cron with schema extensions;
create index if not exists profiles_active_internship_end
  on public.profiles(internship_end) where role = 'intern' and is_active;

create or replace function public.enforce_internship_end_status()
returns trigger language plpgsql set search_path = public as $$
begin
  if new.role = 'intern' and new.internship_end < (now() at time zone 'Asia/Jakarta')::date then
    new.is_active := false;
  end if;
  return new;
end;
$$;
revoke all on function public.enforce_internship_end_status() from public, anon, authenticated;
drop trigger if exists enforce_internship_end_status on public.profiles;
create trigger enforce_internship_end_status
  before insert or update of role, internship_end, is_active on public.profiles
  for each row execute function public.enforce_internship_end_status();

create or replace function public.audit_internship_auto_deactivation()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.role = 'intern' and not new.is_active
    and new.internship_end < (now() at time zone 'Asia/Jakarta')::date then
    if tg_op = 'INSERT' or old.is_active then
      insert into public.audit_logs(actor_id, action, target_id, details)
        values(null, 'auto_deactivate_finished_intern', new.id,
          jsonb_build_object('internship_end', new.internship_end,
            'effective_date', (now() at time zone 'Asia/Jakarta')::date,
            'reason', 'Masa magang telah selesai'));
    end if;
  end if;
  return new;
end;
$$;
revoke all on function public.audit_internship_auto_deactivation() from public, anon, authenticated;
drop trigger if exists audit_internship_auto_deactivation on public.profiles;
create trigger audit_internship_auto_deactivation
  after insert or update of role, internship_end, is_active on public.profiles
  for each row execute function public.audit_internship_auto_deactivation();

create or replace function public.deactivate_finished_interns()
returns integer language plpgsql security definer set search_path = public as $$
declare changed_count integer;
begin
  update public.profiles set is_active = false
    where role = 'intern' and is_active
      and internship_end < (now() at time zone 'Asia/Jakarta')::date;
  get diagnostics changed_count = row_count;
  return changed_count;
end;
$$;
-- Hanya pemilik fungsi / scheduler database, bukan pemanggilan dari browser.
revoke all on function public.deactivate_finished_interns() from public, anon, authenticated;

-- Langsung bersihkan akun yang sudah selesai saat migrasi diterapkan.
select public.deactivate_finished_interns();

-- Nama job tetap membuat penjadwalan ulang idempoten.
select cron.schedule('auto-deactivate-finished-interns', '* * * * *',
  'select public.deactivate_finished_interns();');

do $$ begin
  if exists(select 1 from pg_publication where pubname = 'supabase_realtime') and not exists (
    select 1 from pg_publication_tables where pubname = 'supabase_realtime'
      and schemaname = 'public' and tablename = 'profiles'
  ) then
    alter publication supabase_realtime add table public.profiles;
  end if;
end $$;
commit;

-- Retire placement access on existing databases (migration 026).
-- Fitur penempatan dihentikan. Simpan data lama sebagai arsip administrator
-- database; browser dan klien lama tidak lagi dapat membaca atau mengubahnya.
begin;

do $$
declare
  feature_function regprocedure;
  feature_table text;
begin
  for feature_function in
    select p.oid::regprocedure
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname = any (array[
      'save_room_placements', 'cancel_room_placement',
      'save_daily_room_placement', 'fill_week_room_placements',
      'copy_previous_week_placements', 'bulk_place_interns',
      'bulk_place_interns_range', 'submit_placement_request',
      'submit_placement_request_range', 'review_placement_request',
      'review_placement_request_range', 'cancel_placement_request',
      'mark_placement_replies_read'
    ])
  loop
    execute format('revoke all on function %s from public, anon, authenticated', feature_function);
  end loop;

  foreach feature_table in array array[
    'room_placements', 'placement_rooms', 'weekly_placement_rooms',
    'daily_room_placements', 'placement_requests'
  ]
  loop
    if to_regclass(format('public.%I', feature_table)) is not null then
      execute format('revoke all on table public.%I from public, anon, authenticated', feature_table);
      if exists (
        select 1 from pg_publication_tables
        where pubname = 'supabase_realtime' and schemaname = 'public'
          and tablename = feature_table
      ) then
        execute format('alter publication supabase_realtime drop table public.%I', feature_table);
      end if;
    end if;
  end loop;
end;
$$;

commit;
