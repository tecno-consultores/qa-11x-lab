-- Intentional QA-PG17-RLS defect: queries nonexistent pg_tables.forcerowsecurity
SELECT tablename
FROM pg_catalog.pg_tables
WHERE forcerowsecurity = true;
