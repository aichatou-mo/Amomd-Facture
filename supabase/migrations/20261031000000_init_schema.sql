-- ==============================================================================
-- SCHEMA OFFICIEL AMOMD FACTURE / iziFACTURE POUR SUPABASE (POSTGRESQL 17)
-- Norme OHADA / UEMOA / Sahel (FCFA stricts, RLS strict activé, Contraintes CHECK)
-- ==============================================================================

-- 1. Table: companies (Profils d'entreprises émettrices)
CREATE TABLE IF NOT EXISTS public.companies (
    id text PRIMARY KEY DEFAULT gen_random_uuid()::text,
    user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
    name text NOT NULL CHECK (char_length(btrim(name)) BETWEEN 1 AND 200),
    short_name text,
    tagline text,
    logo_url text CHECK (
      logo_url IS NULL OR (
        char_length(logo_url) <= 350000 AND (
          logo_url LIKE 'data:image/png;base64,%'
          OR logo_url LIKE 'data:image/jpeg;base64,%'
          OR logo_url LIKE 'data:image/webp;base64,%'
          OR logo_url LIKE 'https://%'
        )
      )
    ),
    stamp_url text,
    nif text,
    rccm text,
    phone text,
    email text,
    address text,
    city text,
    country text DEFAULT 'Niger',
    bank_account text,
    signatory text,
    show_stamp boolean DEFAULT false,
    invoice_template_id text DEFAULT 'tpl-1' CHECK (
      invoice_template_id IS NULL OR invoice_template_id IN ('tpl-1', 'tpl-2', 'tpl-3', 'tpl-4')
    ),
    created_at timestamptz DEFAULT now() NOT NULL,
    updated_at timestamptz DEFAULT now() NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_companies_user_id ON public.companies(user_id);

-- 2. Table: clients (Annuaire CRM des clients)
CREATE TABLE IF NOT EXISTS public.clients (
    id text PRIMARY KEY DEFAULT gen_random_uuid()::text,
    user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
    company_id text REFERENCES public.companies(id) ON DELETE SET NULL,
    name text NOT NULL CHECK (char_length(btrim(name)) BETWEEN 1 AND 200),
    contact_person text,
    email text,
    phone text,
    address text,
    city text DEFAULT 'Niamey',
    country text DEFAULT 'Niger',
    total_billed bigint DEFAULT 0 NOT NULL CHECK (total_billed >= 0),
    invoices_count int DEFAULT 0 NOT NULL CHECK (invoices_count >= 0),
    nif text,
    whatsapp text,
    created_at timestamptz DEFAULT now() NOT NULL,
    updated_at timestamptz DEFAULT now() NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_clients_user_id ON public.clients(user_id);
CREATE INDEX IF NOT EXISTS idx_clients_company_id ON public.clients(company_id);
CREATE INDEX IF NOT EXISTS idx_clients_name ON public.clients(name);

-- 3. Table: invoices (Factures de Doit, Avoir, Proforma)
CREATE TABLE IF NOT EXISTS public.invoices (
    id text PRIMARY KEY DEFAULT gen_random_uuid()::text,
    user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
    company_id text REFERENCES public.companies(id) ON DELETE SET NULL,
    client_id text REFERENCES public.clients(id) ON DELETE SET NULL,
    number text NOT NULL CHECK (char_length(btrim(number)) BETWEEN 1 AND 80),
    invoice_type text NOT NULL DEFAULT 'doit' CHECK (invoice_type IN ('doit', 'avoir', 'proforma')),
    template_id text DEFAULT 'tpl-1' CHECK (
      template_id IS NULL OR template_id IN ('tpl-1', 'tpl-2', 'tpl-3', 'tpl-4')
    ),
    original_invoice_ref text,
    avoir_reason text,
    proforma_validity_days int,
    company_name text,
    client_name text NOT NULL CHECK (char_length(btrim(client_name)) BETWEEN 1 AND 200),
    client_email text,
    client_phone text,
    client_city text,
    client_address text,
    object text,
    issue_date text NOT NULL,
    due_date text NOT NULL,
    status text NOT NULL DEFAULT 'brouillon' CHECK (status IN ('payee', 'envoyee', 'en_retard', 'brouillon')),
    po_number text,
    contract_number text,
    vendor_number text,
    lti_number text,
    bank_account_ref text,
    subtotal_ht bigint DEFAULT 0 NOT NULL CHECK (subtotal_ht >= 0),
    discount_percent numeric CHECK (discount_percent IS NULL OR (discount_percent BETWEEN 0 AND 100)),
    discount_amount bigint DEFAULT 0 CHECK (COALESCE(discount_amount, 0) >= 0),
    net_commercial bigint DEFAULT 0 CHECK (COALESCE(net_commercial, 0) >= 0),
    escompte_percent numeric CHECK (escompte_percent IS NULL OR (escompte_percent BETWEEN 0 AND 100)),
    escompte_amount bigint DEFAULT 0 CHECK (COALESCE(escompte_amount, 0) >= 0),
    net_financier bigint DEFAULT 0 CHECK (COALESCE(net_financier, 0) >= 0),
    advance_amount bigint DEFAULT 0 CHECK (COALESCE(advance_amount, 0) >= 0),
    taxable_ht bigint DEFAULT 0 CHECK (COALESCE(taxable_ht, 0) >= 0),
    tax_rate numeric DEFAULT 19 CHECK (COALESCE(tax_rate, 0) BETWEEN 0 AND 100),
    tax_amount bigint DEFAULT 0 CHECK (COALESCE(tax_amount, 0) >= 0),
    total_ttc bigint DEFAULT 0 NOT NULL CHECK (total_ttc >= 0),
    precompte_rate numeric CHECK (precompte_rate IS NULL OR (precompte_rate BETWEEN 0 AND 100)),
    precompte_amount bigint DEFAULT 0 CHECK (COALESCE(precompte_amount, 0) >= 0),
    isb_rate numeric CHECK (isb_rate IS NULL OR (isb_rate BETWEEN 0 AND 100)),
    isb_amount bigint DEFAULT 0 CHECK (COALESCE(isb_amount, 0) >= 0),
    consignation_amount bigint DEFAULT 0 CHECK (COALESCE(consignation_amount, 0) >= 0),
    net_to_pay bigint DEFAULT 0 NOT NULL CHECK (net_to_pay >= 0),
    paid_amount bigint DEFAULT 0 CHECK (COALESCE(paid_amount, 0) >= 0),
    payment_method text DEFAULT 'Au choix',
    payment_detail text,
    items jsonb DEFAULT '[]'::jsonb,
    created_at timestamptz DEFAULT now() NOT NULL,
    updated_at timestamptz DEFAULT now() NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_invoices_user_id ON public.invoices(user_id);
CREATE INDEX IF NOT EXISTS idx_invoices_company_id ON public.invoices(company_id);
CREATE INDEX IF NOT EXISTS idx_invoices_client_id ON public.invoices(client_id);
CREATE INDEX IF NOT EXISTS idx_invoices_number ON public.invoices(number);
CREATE INDEX IF NOT EXISTS idx_invoices_status ON public.invoices(status);
CREATE INDEX IF NOT EXISTS idx_invoices_created_at ON public.invoices(created_at DESC);

-- 4. Table: invoice_items (Lignes d'articles et prestations normalisées)
CREATE TABLE IF NOT EXISTS public.invoice_items (
    id text PRIMARY KEY DEFAULT gen_random_uuid()::text,
    invoice_id text NOT NULL REFERENCES public.invoices(id) ON DELETE CASCADE,
    description text NOT NULL CHECK (char_length(btrim(description)) BETWEEN 1 AND 500),
    quantity numeric NOT NULL DEFAULT 1 CHECK (quantity >= 0),
    unit_price bigint NOT NULL DEFAULT 0 CHECK (unit_price >= 0),
    total_ht bigint NOT NULL DEFAULT 0 CHECK (total_ht >= 0),
    unit text DEFAULT 'ITEM',
    currency text DEFAULT 'FCFA',
    created_at timestamptz DEFAULT now() NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_invoice_items_invoice_id ON public.invoice_items(invoice_id);

-- ==============================================================================
-- 5. SÉCURITÉ ROW LEVEL SECURITY (RLS) STRICT & DROITS D'ACCÈS
-- ==============================================================================

ALTER TABLE public.companies ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.clients ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.invoices ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.invoice_items ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.companies FORCE ROW LEVEL SECURITY;
ALTER TABLE public.clients FORCE ROW LEVEL SECURITY;
ALTER TABLE public.invoices FORCE ROW LEVEL SECURITY;
ALTER TABLE public.invoice_items FORCE ROW LEVEL SECURITY;

-- Révocation totale de l'accès anonyme ; accès réservé exclusivement à authenticated
REVOKE ALL ON TABLE public.companies, public.clients, public.invoices, public.invoice_items FROM PUBLIC, anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.companies, public.clients, public.invoices, public.invoice_items TO authenticated;

-- Politiques RLS strictes par opération (TO authenticated + (select auth.uid()) + WITH CHECK)

-- COMPANIES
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

-- CLIENTS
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

-- INVOICES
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

-- INVOICE_ITEMS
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
