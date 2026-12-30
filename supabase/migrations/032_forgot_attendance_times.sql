-- Store the attendance times supplied with a "Lupa Absen" request.
begin;

alter table public.leave_requests
  add column if not exists requested_check_in time,
  add column if not exists requested_check_out time;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.leave_requests'::regclass
      and conname = 'leave_requests_requested_times_pair_check'
  ) then
    alter table public.leave_requests
      add constraint leave_requests_requested_times_pair_check
      check (
        (requested_check_in is null) = (requested_check_out is null)
        and (requested_check_in is null or requested_check_out > requested_check_in)
      );
  end if;
end;
$$;

create or replace function public.review_leave_request(
  request_id uuid,
  decision text,
  rejection_note text default null
)
returns public.leave_requests
language plpgsql
security definer
set search_path = public
as $$
declare
  request_record public.leave_requests;
  configured_start time;
  tolerance_minutes integer;
  attendance_status text;
begin
  if not public.is_admin() then
    raise exception 'Hanya admin yang dapat memproses pengajuan';
  end if;
  if decision not in ('Disetujui', 'Ditolak') then
    raise exception 'Keputusan tidak valid';
  end if;
  if decision = 'Ditolak' and nullif(trim(coalesce(rejection_note, '')), '') is null then
    raise exception 'Alasan penolakan wajib diisi';
  end if;

  update public.leave_requests
  set status = decision,
      reviewer_id = auth.uid(),
      reviewed_at = now(),
      rejection_reason = case when decision = 'Ditolak' then trim(rejection_note) else null end
  where id = request_id and status = 'Menunggu'
  returning * into request_record;

  if request_record.id is null then
    raise exception 'Pengajuan tidak ditemukan atau sudah diproses';
  end if;

  if decision = 'Disetujui' and request_record.type in ('Izin', 'Sakit') then
    insert into public.attendance(user_id, date, status)
    select request_record.user_id, day_value::date, request_record.type
    from generate_series(request_record.date_from, request_record.date_to, interval '1 day') day_value
    where extract(isodow from day_value) between 1 and 5
    on conflict (user_id, date) do update
      set status = excluded.status
      where public.attendance.check_in is null;
  elsif decision = 'Disetujui' and request_record.type = 'Lupa Absen' then
    if request_record.requested_check_in is null or request_record.requested_check_out is null then
      raise exception 'Pengajuan Lupa Absen belum memiliki jam masuk dan pulang';
    end if;

    select work_start_time, late_tolerance_minutes
      into configured_start, tolerance_minutes
    from public.system_settings
    where id = 1;
    configured_start := coalesce(configured_start, time '08:00');
    tolerance_minutes := coalesce(tolerance_minutes, 0);
    attendance_status := case
      when request_record.requested_check_in > configured_start + (tolerance_minutes || ' minutes')::interval
        then 'Terlambat'
      else 'Hadir'
    end;

    insert into public.attendance(user_id, date, check_in, check_out, status)
    values (
      request_record.user_id,
      request_record.date_from,
      (request_record.date_from + request_record.requested_check_in) at time zone 'Asia/Jakarta',
      (request_record.date_from + request_record.requested_check_out) at time zone 'Asia/Jakarta',
      attendance_status
    )
    on conflict (user_id, date) do update
      set check_in = excluded.check_in,
          check_out = excluded.check_out,
          status = excluded.status;
  end if;

  insert into public.notifications(user_id, title, message)
  values (
    request_record.user_id,
    'Pengajuan ' || lower(decision),
    case
      when decision = 'Ditolak' then request_record.type || ' ditolak. Alasan: ' || request_record.rejection_reason
      when request_record.type = 'Lupa Absen' then
        'Lupa Absen tanggal ' || to_char(request_record.date_from, 'DD-MM-YYYY') ||
        ' disetujui. Jam masuk ' || to_char(request_record.requested_check_in, 'HH24:MI') ||
        ' dan jam pulang ' || to_char(request_record.requested_check_out, 'HH24:MI') || ' telah dicatat.'
      else request_record.type || ' tanggal ' || to_char(request_record.date_from, 'DD-MM-YYYY') || ' telah disetujui.'
    end
  );

  insert into public.audit_logs(actor_id, action, target_id, details)
  values (
    auth.uid(),
    'review_leave',
    request_record.id,
    jsonb_build_object(
      'decision', decision,
      'user_id', request_record.user_id,
      'rejection_reason', request_record.rejection_reason,
      'requested_check_in', request_record.requested_check_in,
      'requested_check_out', request_record.requested_check_out,
      'attendance_status', attendance_status
    )
  );

  return request_record;
end;
$$;

revoke all on function public.review_leave_request(uuid, text, text) from public, anon;
grant execute on function public.review_leave_request(uuid, text, text) to authenticated;

commit;
