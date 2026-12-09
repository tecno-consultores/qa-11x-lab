CREATE TABLE public.invoices (
  id UUID PRIMARY KEY,
  tenant_id UUID NOT NULL,
  amount_cents INTEGER NOT NULL
);

ALTER TABLE public.invoices ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.invoices FORCE ROW LEVEL SECURITY;

CREATE VIEW public.v_invoices_summary AS
  SELECT tenant_id, sum(amount_cents) AS total_cents
  FROM public.invoices
  GROUP BY tenant_id;
