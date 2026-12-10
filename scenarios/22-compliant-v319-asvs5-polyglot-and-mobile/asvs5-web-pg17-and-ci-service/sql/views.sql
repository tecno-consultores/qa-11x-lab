CREATE TABLE public.orders (
  id UUID PRIMARY KEY,
  tenant_id UUID NOT NULL,
  total_cents INTEGER NOT NULL
);

ALTER TABLE public.orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.orders FORCE ROW LEVEL SECURITY;

CREATE VIEW public.v_orders WITH (security_invoker = true) AS
  SELECT id, tenant_id, total_cents FROM public.orders;

CREATE MATERIALIZED VIEW public.mv_daily_counts AS
  SELECT count(*) AS total_orders FROM public.orders;

-- qa-11x-ignore QA-PG17-RLS: vista agregada publica sin PII ni datos de inquilino (ticket=SEC-319, expires=2027-12-31)
CREATE VIEW public.v_public_health AS
  SELECT 1 AS alive;
