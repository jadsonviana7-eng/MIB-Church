-- ==============================================================================
-- MIB Church: Ponte Nuvem para Controle Remoto do Holyrics (Celular -> PC)
-- Economia máxima no plano grátis:
--   - Tabela de linha única (id = 1), nunca acumula histórico no banco
--   - Realtime (postgres_changes) com 0 bytes de egress em repouso
--   - RLS estrita: apenas pastores, admin, secretaria, líderes e equipe de mídia/louvor
--   - Tokens da API do Holyrics NÃO ficam salvos no banco (ficam só no PC local)
-- ==============================================================================

CREATE TABLE IF NOT EXISTS public.holyrics_bridge_mib (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  status TEXT NOT NULL DEFAULT 'offline',
  holyrics_conectado BOOLEAN NOT NULL DEFAULT false,
  pasta_imagens_detectada TEXT,
  musicas_qtd INTEGER NOT NULL DEFAULT 0,
  config JSONB NOT NULL DEFAULT '{}'::jsonb,
  pending_cmd JSONB,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

INSERT INTO public.holyrics_bridge_mib (id, status)
VALUES (1, 'offline')
ON CONFLICT (id) DO NOTHING;

CREATE OR REPLACE FUNCTION public.rls_pode_operar_holyrics()
RETURNS BOOLEAN
AS $fn$
  WITH usuario_atual AS (
    SELECT
      p.id,
      lower(COALESCE(p.permissao, 'membro')) AS perfil,
      COALESCE(p.atuacao, '') AS atuacao
    FROM public.pessoas p
    WHERE p.acesso_ativo IS DISTINCT FROM false
      AND (
        p.auth_user_id = auth.uid()
        OR lower(COALESCE(p.email, '')) = lower(COALESCE((SELECT email FROM auth.users WHERE id = auth.uid()), ''))
      )
    LIMIT 1
  )
  SELECT EXISTS (
    SELECT 1
    FROM usuario_atual u
    WHERE u.perfil IN (
      'admin', 'administrador', 'pastor', 'pastores',
      'secretario', 'secretaria', 'lider', 'lider-celula', 'supervisor'
    )
    OR u.atuacao ~* '(projec|midia|louvor|som|audio|multimid|transmiss)'
    OR EXISTS (
      SELECT 1
      FROM public.ministerio_membros mm
      JOIN public.ministerios m ON m.id = mm.ministerio_id
      WHERE mm.pessoa_id::text = u.id::text
        AND COALESCE(m.nome, '') ~* '(projec|midia|louvor|som|audio|multimid|transmiss)'
    )
  );
$fn$
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, auth;

ALTER TABLE public.holyrics_bridge_mib ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "holyrics_bridge_select_autorizados" ON public.holyrics_bridge_mib;
CREATE POLICY "holyrics_bridge_select_autorizados"
  ON public.holyrics_bridge_mib
  FOR SELECT
  TO authenticated
  USING (public.rls_pode_operar_holyrics());

DROP POLICY IF EXISTS "holyrics_bridge_update_autorizados" ON public.holyrics_bridge_mib;
CREATE POLICY "holyrics_bridge_update_autorizados"
  ON public.holyrics_bridge_mib
  FOR UPDATE
  TO authenticated
  USING (public.rls_pode_operar_holyrics())
  WITH CHECK (public.rls_pode_operar_holyrics());

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime'
      AND schemaname = 'public'
      AND tablename = 'holyrics_bridge_mib'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.holyrics_bridge_mib;
  END IF;
EXCEPTION
  WHEN OTHERS THEN NULL;
END $$;
