do $$
begin
  if not exists(select 1 from pg_extension where extname='pg_cron') then
    create extension pg_cron with schema pg_catalog;
  end if;
end $$;

select cron.schedule(
  'daywrite-ai-balance-reset',
  '0 0 * * *',
  'select public.reset_journal_ai_balances();'
);
