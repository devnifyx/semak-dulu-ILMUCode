-- Allow "qr" as a check source: a QR code scanned on the phone ("Imbas kod QR", docs/API.md).
-- The QR's content is never stored, only the verdict, rule IDs and link domains, as for any check.
-- 0001 created the rule inline, so Postgres named it checks_source_check.
-- Apply once after 0003, in the Supabase SQL editor or DBeaver.

alter table checks drop constraint if exists checks_source_check;
alter table checks add constraint checks_source_check
  check (source in ('paste', 'screenshot', 'share', 'qr'));
