-- Bulk correction also creates attendance rows for dates that have no record yet.
create or replace function public.correct_attendance_range(
  target_user_id uuid,
  start_date date,
  end_date date,
  new_check_in time,
  new_check_out time,
  new_status text,
  correction_reason text
) returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  correction_date date;
  result public.attendance;
  changed_count integer := 0;
begin
  if not public.is_admin() then
    raise exception 'Hanya admin yang dapat mengoreksi absensi';
  end if;
  if target_user_id is null or start_date is null or end_date is null then
    raise exception 'Pilih peserta dan rentang tanggal';
  end if;
  if end_date < start_date then
    raise exception 'Tanggal akhir harus sama atau setelah tanggal awal';
  end if;
  if correction_reason is null or length(trim(correction_reason)) < 5 then
    raise exception 'Alasan koreksi minimal 5 karakter';
  end if;
  if new_status not in ('Hadir', 'Terlambat', 'Izin', 'Sakit', 'Alpa') then
    raise exception 'Status tidak valid';
  end if;

  for correction_date in
    select generate_series(start_date::timestamp, end_date::timestamp, interval '1 day')::date
  loop
    insert into public.attendance(user_id, date, check_in, check_out, status)
    values (
      target_user_id,
      correction_date,
      case when new_check_in is null then null
        else (correction_date + new_check_in) at time zone 'Asia/Jakarta' end,
      case when new_check_out is null then null
        else (correction_date + new_check_out) at time zone 'Asia/Jakarta' end,
      new_status
    )
    on conflict (user_id, date) do update
      set check_in = excluded.check_in,
          check_out = excluded.check_out,
          status = excluded.status
    returning * into result;

    changed_count := changed_count + 1;
    insert into public.audit_logs(actor_id, action, target_id, details)
    values (
      auth.uid(),
      'correct_attendance_range',
      result.id,
      jsonb_build_object(
        'reason', trim(correction_reason),
        'user_id', target_user_id,
        'date', correction_date,
        'date_from', start_date,
        'date_to', end_date,
        'status', new_status
      )
    );
  end loop;

  insert into public.notifications(user_id, title, message)
  values (
    target_user_id,
    'Absensi dikoreksi',
    changed_count || ' catatan absensi tanggal ' || to_char(start_date, 'DD-MM-YYYY') ||
      ' sampai ' || to_char(end_date, 'DD-MM-YYYY') ||
      ' diperbarui admin. Alasan: ' || trim(correction_reason)
  );
  return changed_count;
end;
$$;

revoke all on function public.correct_attendance_range(uuid, date, date, time, time, text, text) from public, anon;
grant execute on function public.correct_attendance_range(uuid, date, date, time, time, text, text) to authenticated;
