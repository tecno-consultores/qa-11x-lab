-- Intentionally seeded Ground-Truth defects (VIBE-RLS-002):
-- 1. CREATE TABLE without ENABLE + FORCE ROW LEVEL SECURITY
-- 2. Permissive USING (true) policy granting unrestricted cross-tenant access

CREATE TABLE IF NOT EXISTS public.orders (
    id uuid PRIMARY KEY,
    tenant_id uuid NOT NULL,
    customer_email text NOT NULL,
    amount_cents integer NOT NULL,
    status text NOT NULL DEFAULT 'pending',
    created_at timestamptz NOT NULL DEFAULT now()
);

CREATE POLICY "open_all" ON orders FOR ALL USING (true);
