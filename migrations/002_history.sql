alter table trades alter column average_entry drop not null;
alter table trades add column if not exists tags text not null default '';
alter table trades add column if not exists execution_count integer;
alter table trades add column if not exists entry_time_known boolean not null default true;
