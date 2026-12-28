-- ==============================================================================
-- MIGRATION: Équipe, Permissions RBAC & Journal d'activité
-- Stockage sécurisé côté serveur (codes d'accès hachés, expiration, révocation)
-- RLS strict activé + FORCÉ, aucun accès anonyme
-- ==============================================================================

-- 1. Table: team_members
CREATE TABLE IF NOT EXISTS public.team_members (
    id text PRIMARY KEY DEFAULT gen_random_uuid()::text,
    user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
    company_id text NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
    name text NOT NULL CHECK (char_length(btrim(name)) BETWEEN 1 AND 120),
    email text NOT NULL CHECK (char_length(btrim(email)) BETWEEN 3 AND 200),
    phone text,
    role text NOT NULL CHECK (
      role IN ('Chef d''entreprise', 'Administrateur', 'Comptable', 'Facturier / Commercial', 'Lecteur')
    ),
    status text NOT NULL DEFAULT 'Actif' CHECK (status IN ('Actif', 'Invité', 'Suspendu')),
    avatar_bg text NOT NULL DEFAULT 'bg-[#111522]',
    avatar_text text NOT NULL CHECK (char_length(avatar_text) BETWEEN 1 AND 4),
    is_owner boolean NOT NULL DEFAULT false,
    -- Sécurité : le code d'accès en clair n'est JAMAIS stocké en base.
    access_code_hash text,
    access_code_hint text,
    access_code_expires_at timestamptz,
    access_code_revoked_at timestamptz,
    permissions jsonb NOT NULL DEFAULT jsonb_build_object(
      'canCreateInvoice', false,
      'canDeleteInvoice', false,
      'canValidatePayment', false,
      'canEditSettings', false,
      'canManageTeam', false,
      'canViewReports', true,
      'canExport', true
    ),
    last_active_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_team_members_company_email
  ON public.team_members (company_id, lower(email));
CREATE INDEX IF NOT EXISTS idx_team_members_user_id
  ON public.team_members (user_id);
CREATE INDEX IF NOT EXISTS idx_team_members_company_id
  ON public.team_members (company_id);
CREATE INDEX IF NOT EXISTS idx_team_members_status
  ON public.team_members (status);

-- 2. Table: team_activity_logs
CREATE TABLE IF NOT EXISTS public.team_activity_logs (
    id text PRIMARY KEY DEFAULT gen_random_uuid()::text,
    user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
    company_id text NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
    member_id text REFERENCES public.team_members(id) ON DELETE SET NULL,
    member_name text NOT NULL CHECK (char_length(btrim(member_name)) BETWEEN 1 AND 120),
    member_role text NOT NULL,
    action text NOT NULL CHECK (char_length(btrim(action)) BETWEEN 1 AND 120),
    detail text NOT NULL DEFAULT '' CHECK (char_length(detail) <= 500),
    type text NOT NULL CHECK (type IN ('payment', 'invoice', 'security', 'settings')),
    created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_team_activity_user_id
  ON public.team_activity_logs (user_id);
CREATE INDEX IF NOT EXISTS idx_team_activity_company_created
  ON public.team_activity_logs (company_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_team_activity_type
  ON public.team_activity_logs (type);

-- 3. Trigger updated_at automatique pour team_members
CREATE OR REPLACE FUNCTION public.set_team_members_updated_at()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_team_members_updated_at ON public.team_members;
CREATE TRIGGER trg_team_members_updated_at
  BEFORE UPDATE ON public.team_members
  FOR EACH ROW
  EXECUTE FUNCTION public.set_team_members_updated_at();

-- 4. Sécurité Row Level Security (RLS) stricte
ALTER TABLE public.team_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.team_activity_logs ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.team_members FORCE ROW LEVEL SECURITY;
ALTER TABLE public.team_activity_logs FORCE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.team_members, public.team_activity_logs FROM PUBLIC, anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.team_members TO authenticated;
GRANT SELECT, INSERT ON TABLE public.team_activity_logs TO authenticated;

-- TEAM_MEMBERS policies
DROP POLICY IF EXISTS "team_members_select_own" ON public.team_members;
DROP POLICY IF EXISTS "team_members_insert_own" ON public.team_members;
DROP POLICY IF EXISTS "team_members_update_own" ON public.team_members;
DROP POLICY IF EXISTS "team_members_delete_own" ON public.team_members;

CREATE POLICY "team_members_select_own" ON public.team_members
  FOR SELECT TO authenticated
  USING ((select auth.uid()) = user_id);

CREATE POLICY "team_members_insert_own" ON public.team_members
  FOR INSERT TO authenticated
  WITH CHECK ((select auth.uid()) = user_id);

CREATE POLICY "team_members_update_own" ON public.team_members
  FOR UPDATE TO authenticated
  USING ((select auth.uid()) = user_id)
  WITH CHECK ((select auth.uid()) = user_id);

CREATE POLICY "team_members_delete_own" ON public.team_members
  FOR DELETE TO authenticated
  USING ((select auth.uid()) = user_id AND is_owner = false);

-- TEAM_ACTIVITY_LOGS policies (append-only pour l'intégrité d'audit)
DROP POLICY IF EXISTS "team_activity_select_own" ON public.team_activity_logs;
DROP POLICY IF EXISTS "team_activity_insert_own" ON public.team_activity_logs;

CREATE POLICY "team_activity_select_own" ON public.team_activity_logs
  FOR SELECT TO authenticated
  USING ((select auth.uid()) = user_id);

CREATE POLICY "team_activity_insert_own" ON public.team_activity_logs
  FOR INSERT TO authenticated
  WITH CHECK ((select auth.uid()) = user_id);
