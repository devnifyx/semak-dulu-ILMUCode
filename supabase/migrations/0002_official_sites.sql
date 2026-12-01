-- Official websites of brands that scammers copy in Malaysia (docs/DATABASE.md §1.2).
-- A link whose address mentions a keyword but isn't on one of the brand's domains is flagged
-- "brand_lookalike", and the result shows the brand's first domain as "the official site".
-- Any *.gov.my site counts as official without a row here.
-- Apply once in the Supabase SQL editor (or DBeaver) after 0001. Never edit after applying;
-- change rows in the table itself, or add 0003_… for schema changes.

create table official_sites (
  name        text primary key,
  keywords    text[] not null check (cardinality(keywords) > 0),
  -- The first domain is the one shown to users, so put the one people know best first.
  domains     text[] not null check (cardinality(domains) > 0),
  updated_at  timestamptz not null default now()
);

alter table official_sites enable row level security;
-- No policies: only the server (service role key) can read it, and nobody but the database
-- owner can change it. Adding a scam site here would make the app call it official.

-- Every domain checked 29 Nov 2026: it loads the organisation's own site, or the domain registry
-- names the organisation as owner (hongleong.com.my, rhbbank.com.my, mybsn.com.my).
-- One row per line: tests/helpers/official-sites-seed.ts reads these lines for offline tests.
insert into official_sites (name, keywords, domains) values
  ('Maybank', '{maybank,maybank2u,mae}', '{maybank2u.com.my,maybank.com.my,maybank.com}'),
  ('CIMB', '{cimb,cimbclicks}', '{cimbclicks.com.my,cimb.com.my,cimb.com}'),
  ('Public Bank', '{publicbank,pbebank}', '{pbebank.com,publicbank.com.my}'),
  ('RHB', '{rhb,rhbbank,rhbgroup}', '{rhbgroup.com,rhbbank.com.my}'),
  ('Hong Leong', '{hongleong,hlb,hlbconnect}', '{hlb.com.my,hongleong.com,hongleong.com.my}'),
  ('AmBank', '{ambank,amonline}', '{ambank.com.my,ambankgroup.com}'),
  ('Bank Islam', '{bankislam}', '{bankislam.com}'),
  ('BSN', '{bsn,mybsn}', '{bsn.com.my,mybsn.com.my}'),
  ('Bank Rakyat', '{bankrakyat}', '{bankrakyat.com.my}'),
  ('LHDN', '{lhdn,hasil,mytax}', '{hasil.gov.my}'),
  ('PDRM', '{pdrm,polis,bukitaman}', '{rmp.gov.my}'),
  ('Bank Negara', '{bnm,banknegara}', '{bnm.gov.my}'),
  ('KWSP', '{kwsp,epf}', '{kwsp.gov.my}'),
  ('Pos Malaysia', '{poslaju,posmalaysia}', '{pos.com.my}'),
  ('J&T', '{jtexpress,jnt}', '{jtexpress.my}'),
  ('Shopee', '{shopee}', '{shopee.com.my,shopee.com}'),
  ('Lazada', '{lazada}', '{lazada.com.my,lazada.com}'),
  ('Touch ''n Go', '{touchngo,tngdigital,tng}', '{touchngo.com.my,tngdigital.com.my}'),
  ('JPJ', '{jpj}', '{jpj.gov.my}'),
  ('SSM', '{ssm}', '{ssm.com.my}');
