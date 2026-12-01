-- Let the server's key (service_role) use the tables (docs/DATABASE.md §4).
-- Newer Supabase projects no longer expose tables created in SQL to the Data API automatically,
-- so without these grants every request got "permission denied" (42501). Only what the app needs:
-- insert checks, read them for /statistik, upsert feedback, read the brand list.
-- anon and authenticated (the public keys) get nothing, and RLS stays on with no policies.
-- Apply once after 0002, in the Supabase SQL editor or DBeaver.

grant usage on schema public to service_role;

grant select, insert         on checks         to service_role;
grant select, insert, update on feedback       to service_role;
grant select                 on official_sites to service_role;
