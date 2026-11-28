-- Izin eksplisit untuk role aplikasi. Project Supabase baru tidak lagi memberi grant otomatis
-- pada tabel yang dibuat lewat SQL Editor. Keamanan baris tetap dijaga RLS (lihat init.sql).
-- Aman dijalankan berulang.
grant usage on schema public to anon, authenticated;

grant select, insert, update, delete on all tables in schema public to authenticated;
grant usage, select on all sequences in schema public to authenticated;
grant execute on all functions in schema public to authenticated;

-- anon (belum login) tidak butuh akses data apa pun
revoke all on all tables in schema public from anon;

-- objek yang dibuat nanti ikut mendapat izin yang sama
alter default privileges in schema public grant select, insert, update, delete on tables to authenticated;
alter default privileges in schema public grant usage, select on sequences to authenticated;
alter default privileges in schema public grant execute on functions to authenticated;
