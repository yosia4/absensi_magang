-- Admin-only removal of an incorrect attendance record, with an audit trail.
create or replace function public.delete_attendance(
  target_user_id uuid,
  target_date date,
  deletion_reason text
) returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  existing public.attendance;
begin
  if not public.is_admin() then
    raise exception 'Hanya admin yang dapat menghapus catatan absensi';
  end if;
  if target_user_id is null or target_date is null then
    raise exception 'Pilih peserta dan tanggal absensi';
  end if;
  if deletion_reason is null or length(trim(deletion_reason)) < 5 then
    raise exception 'Alasan penghapusan minimal 5 karakter';
  end if;

  select * into existing
  from public.attendance
  where user_id = target_user_id and date = target_date
  for update;
  if existing.id is null then
    raise exception 'Catatan absensi untuk peserta dan tanggal tersebut tidak ditemukan';
  end if;

  delete from public.attendance where id = existing.id;
  insert into public.audit_logs(actor_id, action, target_id, details)
  values (
    auth.uid(),
    'delete_attendance',
    existing.id,
    jsonb_build_object(
      'reason', trim(deletion_reason),
      'user_id', existing.user_id,
      'date', existing.date,
      'deleted_record', to_jsonb(existing)
    )
  );
  insert into public.notifications(user_id, title, message)
  values (
    existing.user_id,
    'Catatan absensi dihapus',
    'Catatan absensi tanggal ' || to_char(existing.date, 'DD-MM-YYYY') ||
      ' dihapus oleh admin. Alasan: ' || trim(deletion_reason)
  );
end;
$$;

revoke all on function public.delete_attendance(uuid, date, text) from public, anon;
grant execute on function public.delete_attendance(uuid, date, text) to authenticated;
