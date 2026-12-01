-- Apply one correction to existing attendance records in an inclusive date range.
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

  for result in
    update public.attendance as a
    set check_in = case
          when new_check_in is null then null
          else (a.date + new_check_in) at time zone 'Asia/Jakarta'
        end,
        check_out = case
          when new_check_out is null then null
          else (a.date + new_check_out) at time zone 'Asia/Jakarta'
        end,
        status = new_status
    where a.user_id = target_user_id
      and a.date between start_date and end_date
    returning a.*
  loop
    changed_count := changed_count + 1;
    insert into public.audit_logs(actor_id, action, target_id, details)
    values (
      auth.uid(),
      'correct_attendance_range',
      result.id,
      jsonb_build_object(
        'reason', trim(correction_reason),
        'user_id', target_user_id,
        'date', result.date,
        'date_from', start_date,
        'date_to', end_date,
        'status', new_status
      )
    );
  end loop;

  if changed_count = 0 then
    raise exception 'Tidak ada catatan absensi pada rentang tanggal tersebut';
  end if;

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
