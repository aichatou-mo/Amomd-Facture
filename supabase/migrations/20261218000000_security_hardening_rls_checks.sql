-- ==============================================================================
-- MIGRATION DE DURCISSEMENT SÉCURITÉ AMOMD FACTURE / iziFACTURE (2026-12-18)
-- Exécuter ce script dans Supabase > SQL Editor (idempotent & sans perte de données)
-- ==============================================================================

BEGIN;

-- ------------------------------------------------------------------------------
-- 1. RÉVOCATION TOTALE DU RÔLE ANONYME (`anon`) & `PUBLIC`
-- ------------------------------------------------------------------------------
REVOKE ALL ON TABLE public.companies, public.clients, public.invoices, public.invoice_items FROM PUBLIC, anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.companies, public.clients, public.invoices, public.invoice_items TO authenticated;

-- ------------------------------------------------------------------------------
-- 2. NETTOYAGE DES LIGNES ORPHELINES (`user_id IS NULL`) ET VERROUILLAGE NOT NULL
-- ------------------------------------------------------------------------------
DELETE FROM public.invoice_items
WHERE invoice_id IN (SELECT id FROM public.invoices WHERE user_id IS NULL);

DELETE FROM public.invoices  WHERE user_id IS NULL;
DELETE FROM public.clients   WHERE user_id IS NULL;
DELETE FROM public.companies WHERE user_id IS NULL;

ALTER TABLE public.companies
  ALTER COLUMN user_id SET DEFAULT auth.uid(),
  ALTER COLUMN user_id SET NOT NULL;

ALTER TABLE public.clients
  ALTER COLUMN user_id SET DEFAULT auth.uid(),
  ALTER COLUMN user_id SET NOT NULL;

ALTER TABLE public.invoices
  ALTER COLUMN user_id SET DEFAULT auth.uid(),
  ALTER COLUMN user_id SET NOT NULL;

-- ------------------------------------------------------------------------------
-- 3. ACTIVATION & FORÇAGE RLS SUR 100 % DES TABLES
-- ------------------------------------------------------------------------------
ALTER TABLE public.companies ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.clients ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.invoices ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.invoice_items ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.companies FORCE ROW LEVEL SECURITY;
ALTER TABLE public.clients FORCE ROW LEVEL SECURITY;
ALTER TABLE public.invoices FORCE ROW LEVEL SECURITY;
ALTER TABLE public.invoice_items FORCE ROW LEVEL SECURITY;

-- Index dédiés aux colonnes utilisées dans les policies RLS (performances optimales)
CREATE INDEX IF NOT EXISTS idx_companies_user_id ON public.companies(user_id);
CREATE INDEX IF NOT EXISTS idx_clients_user_id ON public.clients(user_id);
CREATE INDEX IF NOT EXISTS idx_invoices_user_id ON public.invoices(user_id);
CREATE INDEX IF NOT EXISTS idx_invoice_items_invoice_id ON public.invoice_items(invoice_id);

-- ------------------------------------------------------------------------------
-- 4. POLICIES RLS STRICTES (TO authenticated + (select auth.uid()) + WITH CHECK)
-- ------------------------------------------------------------------------------

-- === COMPANIES ===
DROP POLICY IF EXISTS "companies_user_isolation" ON public.companies;
DROP POLICY IF EXISTS "companies_select_own" ON public.companies;
DROP POLICY IF EXISTS "companies_insert_own" ON public.companies;
DROP POLICY IF EXISTS "companies_update_own" ON public.companies;
DROP POLICY IF EXISTS "companies_delete_own" ON public.companies;

CREATE POLICY "companies_select_own" ON public.companies
  FOR SELECT TO authenticated
  USING ((select auth.uid()) = user_id);

CREATE POLICY "companies_insert_own" ON public.companies
  FOR INSERT TO authenticated
  WITH CHECK ((select auth.uid()) = user_id);

CREATE POLICY "companies_update_own" ON public.companies
  FOR UPDATE TO authenticated
  USING ((select auth.uid()) = user_id)
  WITH CHECK ((select auth.uid()) = user_id);

CREATE POLICY "companies_delete_own" ON public.companies
  FOR DELETE TO authenticated
  USING ((select auth.uid()) = user_id);

-- === CLIENTS ===
DROP POLICY IF EXISTS "clients_user_isolation" ON public.clients;
DROP POLICY IF EXISTS "clients_select_own" ON public.clients;
DROP POLICY IF EXISTS "clients_insert_own" ON public.clients;
DROP POLICY IF EXISTS "clients_update_own" ON public.clients;
DROP POLICY IF EXISTS "clients_delete_own" ON public.clients;

CREATE POLICY "clients_select_own" ON public.clients
  FOR SELECT TO authenticated
  USING ((select auth.uid()) = user_id);

CREATE POLICY "clients_insert_own" ON public.clients
  FOR INSERT TO authenticated
  WITH CHECK ((select auth.uid()) = user_id);

CREATE POLICY "clients_update_own" ON public.clients
  FOR UPDATE TO authenticated
  USING ((select auth.uid()) = user_id)
  WITH CHECK ((select auth.uid()) = user_id);

CREATE POLICY "clients_delete_own" ON public.clients
  FOR DELETE TO authenticated
  USING ((select auth.uid()) = user_id);

-- === INVOICES ===
DROP POLICY IF EXISTS "invoices_user_isolation" ON public.invoices;
DROP POLICY IF EXISTS "invoices_select_own" ON public.invoices;
DROP POLICY IF EXISTS "invoices_insert_own" ON public.invoices;
DROP POLICY IF EXISTS "invoices_update_own" ON public.invoices;
DROP POLICY IF EXISTS "invoices_delete_own" ON public.invoices;

CREATE POLICY "invoices_select_own" ON public.invoices
  FOR SELECT TO authenticated
  USING ((select auth.uid()) = user_id);

CREATE POLICY "invoices_insert_own" ON public.invoices
  FOR INSERT TO authenticated
  WITH CHECK ((select auth.uid()) = user_id);

CREATE POLICY "invoices_update_own" ON public.invoices
  FOR UPDATE TO authenticated
  USING ((select auth.uid()) = user_id)
  WITH CHECK ((select auth.uid()) = user_id);

CREATE POLICY "invoices_delete_own" ON public.invoices
  FOR DELETE TO authenticated
  USING ((select auth.uid()) = user_id);

-- === INVOICE_ITEMS ===
DROP POLICY IF EXISTS "invoice_items_user_isolation" ON public.invoice_items;
DROP POLICY IF EXISTS "invoice_items_select_own" ON public.invoice_items;
DROP POLICY IF EXISTS "invoice_items_insert_own" ON public.invoice_items;
DROP POLICY IF EXISTS "invoice_items_update_own" ON public.invoice_items;
DROP POLICY IF EXISTS "invoice_items_delete_own" ON public.invoice_items;

CREATE POLICY "invoice_items_select_own" ON public.invoice_items
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.invoices inv
      WHERE inv.id = public.invoice_items.invoice_id
        AND inv.user_id = (select auth.uid())
    )
  );

CREATE POLICY "invoice_items_insert_own" ON public.invoice_items
  FOR INSERT TO authenticated
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.invoices inv
      WHERE inv.id = public.invoice_items.invoice_id
        AND inv.user_id = (select auth.uid())
    )
  );

CREATE POLICY "invoice_items_update_own" ON public.invoice_items
  FOR UPDATE TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.invoices inv
      WHERE inv.id = public.invoice_items.invoice_id
        AND inv.user_id = (select auth.uid())
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.invoices inv
      WHERE inv.id = public.invoice_items.invoice_id
        AND inv.user_id = (select auth.uid())
    )
  );

CREATE POLICY "invoice_items_delete_own" ON public.invoice_items
  FOR DELETE TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.invoices inv
      WHERE inv.id = public.invoice_items.invoice_id
        AND inv.user_id = (select auth.uid())
    )
  );

-- ------------------------------------------------------------------------------
-- 5. VALIDATION CÔTÉ BASE DE DONNÉES (CONTRAINTES SQL CHECK)
-- ------------------------------------------------------------------------------

-- Normalisation préventive des anciennes lignes avant ajout des CHECK
UPDATE public.companies
SET invoice_template_id = 'tpl-1'
WHERE invoice_template_id IS NOT NULL
  AND invoice_template_id NOT IN ('tpl-1', 'tpl-2', 'tpl-3', 'tpl-4');

UPDATE public.companies
SET logo_url = NULL
WHERE logo_url IS NOT NULL
  AND (
    char_length(logo_url) > 350000
    OR NOT (
      logo_url LIKE 'data:image/png;base64,%'
      OR logo_url LIKE 'data:image/jpeg;base64,%'
      OR logo_url LIKE 'data:image/webp;base64,%'
      OR logo_url LIKE 'https://%'
    )
  );

UPDATE public.invoices
SET status = 'brouillon'
WHERE status NOT IN ('payee', 'envoyee', 'en_retard', 'brouillon');

UPDATE public.invoices
SET invoice_type = 'doit'
WHERE invoice_type NOT IN ('doit', 'avoir', 'proforma');

UPDATE public.invoices
SET template_id = 'tpl-1'
WHERE template_id IS NOT NULL
  AND template_id NOT IN ('tpl-1', 'tpl-2', 'tpl-3', 'tpl-4');

-- Contraintes COMPANIES
ALTER TABLE public.companies
  DROP CONSTRAINT IF EXISTS chk_companies_name_len,
  DROP CONSTRAINT IF EXISTS chk_companies_template,
  DROP CONSTRAINT IF EXISTS chk_companies_logo_url;

ALTER TABLE public.companies
  ADD CONSTRAINT chk_companies_name_len
    CHECK (char_length(btrim(name)) BETWEEN 1 AND 200),
  ADD CONSTRAINT chk_companies_template
    CHECK (invoice_template_id IS NULL OR invoice_template_id IN ('tpl-1', 'tpl-2', 'tpl-3', 'tpl-4')),
  ADD CONSTRAINT chk_companies_logo_url
    CHECK (
      logo_url IS NULL OR (
        char_length(logo_url) <= 350000 AND (
          logo_url LIKE 'data:image/png;base64,%'
          OR logo_url LIKE 'data:image/jpeg;base64,%'
          OR logo_url LIKE 'data:image/webp;base64,%'
          OR logo_url LIKE 'https://%'
        )
      )
    );

-- Contraintes CLIENTS
ALTER TABLE public.clients
  DROP CONSTRAINT IF EXISTS chk_clients_name_len,
  DROP CONSTRAINT IF EXISTS chk_clients_totals_non_negative;

ALTER TABLE public.clients
  ADD CONSTRAINT chk_clients_name_len
    CHECK (char_length(btrim(name)) BETWEEN 1 AND 200),
  ADD CONSTRAINT chk_clients_totals_non_negative
    CHECK (total_billed >= 0 AND invoices_count >= 0);

-- Contraintes INVOICES
ALTER TABLE public.invoices
  DROP CONSTRAINT IF EXISTS chk_invoices_number_len,
  DROP CONSTRAINT IF EXISTS chk_invoices_type,
  DROP CONSTRAINT IF EXISTS chk_invoices_status,
  DROP CONSTRAINT IF EXISTS chk_invoices_template,
  DROP CONSTRAINT IF EXISTS chk_invoices_amounts_non_negative,
  DROP CONSTRAINT IF EXISTS chk_invoices_rates_bounds;

ALTER TABLE public.invoices
  ADD CONSTRAINT chk_invoices_number_len
    CHECK (char_length(btrim(number)) BETWEEN 1 AND 80),
  ADD CONSTRAINT chk_invoices_type
    CHECK (invoice_type IN ('doit', 'avoir', 'proforma')),
  ADD CONSTRAINT chk_invoices_status
    CHECK (status IN ('payee', 'envoyee', 'en_retard', 'brouillon')),
  ADD CONSTRAINT chk_invoices_template
    CHECK (template_id IS NULL OR template_id IN ('tpl-1', 'tpl-2', 'tpl-3', 'tpl-4')),
  ADD CONSTRAINT chk_invoices_amounts_non_negative
    CHECK (
      subtotal_ht >= 0
      AND COALESCE(discount_amount, 0) >= 0
      AND COALESCE(net_commercial, 0) >= 0
      AND COALESCE(escompte_amount, 0) >= 0
      AND COALESCE(net_financier, 0) >= 0
      AND COALESCE(advance_amount, 0) >= 0
      AND COALESCE(taxable_ht, 0) >= 0
      AND COALESCE(tax_amount, 0) >= 0
      AND total_ttc >= 0
      AND COALESCE(precompte_amount, 0) >= 0
      AND COALESCE(isb_amount, 0) >= 0
      AND COALESCE(consignation_amount, 0) >= 0
      AND net_to_pay >= 0
      AND COALESCE(paid_amount, 0) >= 0
    ),
  ADD CONSTRAINT chk_invoices_rates_bounds
    CHECK (
      COALESCE(tax_rate, 0) BETWEEN 0 AND 100
      AND COALESCE(discount_percent, 0) BETWEEN 0 AND 100
      AND COALESCE(escompte_percent, 0) BETWEEN 0 AND 100
      AND COALESCE(precompte_rate, 0) BETWEEN 0 AND 100
      AND COALESCE(isb_rate, 0) BETWEEN 0 AND 100
    );

-- Contraintes INVOICE_ITEMS
ALTER TABLE public.invoice_items
  DROP CONSTRAINT IF EXISTS chk_invoice_items_non_negative,
  DROP CONSTRAINT IF EXISTS chk_invoice_items_desc_len;

ALTER TABLE public.invoice_items
  ADD CONSTRAINT chk_invoice_items_non_negative
    CHECK (quantity >= 0 AND unit_price >= 0 AND total_ht >= 0),
  ADD CONSTRAINT chk_invoice_items_desc_len
    CHECK (char_length(btrim(description)) BETWEEN 1 AND 500);

COMMIT;
