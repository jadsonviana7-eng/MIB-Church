-- =========================================================================
-- MIB CHURCH — TABELAS DE INTEGRAÇÃO API PARA AGENTE DE IA (WHATSAPP / MUSE)
-- =========================================================================
-- Execute este script no SQL Editor do Supabase.
-- Somente administradores e pastores autenticados gerenciam estas chaves.
-- =========================================================================

CREATE TABLE IF NOT EXISTS public.agente_api_chaves (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  nome TEXT NOT NULL DEFAULT 'Agente WhatsApp (Muse)',
  chave_prefixo TEXT NOT NULL,
  chave_hash TEXT NOT NULL UNIQUE,
  ativo BOOLEAN NOT NULL DEFAULT true,
  exigir_telefone_autorizado BOOLEAN NOT NULL DEFAULT true,
  telefones_autorizados JSONB NOT NULL DEFAULT '[]'::jsonb,
  modulos_permissoes JSONB NOT NULL DEFAULT '{
    "pessoas": "leitura",
    "celulas": "leitura_escrita",
    "ministerial": "leitura",
    "escolas": "leitura",
    "agenda": "leitura_escrita",
    "utilitarios": "leitura_escrita",
    "social": "leitura",
    "whatsapp": "leitura_escrita"
  }'::jsonb,
  ultimo_uso_em TIMESTAMPTZ,
  total_requisicoes INTEGER NOT NULL DEFAULT 0,
  criado_por TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_agente_api_chaves_hash
  ON public.agente_api_chaves (chave_hash);

CREATE TABLE IF NOT EXISTS public.agente_api_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  chave_id UUID REFERENCES public.agente_api_chaves(id) ON DELETE SET NULL,
  chave_nome TEXT,
  telefone_remetente TEXT,
  modulo TEXT,
  acao TEXT,
  metodo TEXT,
  status_http INTEGER,
  sucesso BOOLEAN NOT NULL DEFAULT true,
  resumo TEXT,
  ip_origem TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_agente_api_logs_created
  ON public.agente_api_logs (created_at DESC);

ALTER TABLE public.agente_api_chaves ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.agente_api_logs ENABLE ROW LEVEL SECURITY;

-- Apenas Admin e Pastor autenticados gerenciam as chaves e consultam os logs na interface
DROP POLICY IF EXISTS "AdminPastor gerenciam agente_api_chaves" ON public.agente_api_chaves;
CREATE POLICY "AdminPastor gerenciam agente_api_chaves"
  ON public.agente_api_chaves
  FOR ALL
  TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.pessoas p
      WHERE lower(COALESCE(p.email, '')) = lower(COALESCE(auth.jwt() ->> 'email', ''))
        AND lower(COALESCE(p.permissao, '')) IN ('admin', 'pastor')
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1
      FROM public.pessoas p
      WHERE lower(COALESCE(p.email, '')) = lower(COALESCE(auth.jwt() ->> 'email', ''))
        AND lower(COALESCE(p.permissao, '')) IN ('admin', 'pastor')
    )
  );

DROP POLICY IF EXISTS "AdminPastor leem agente_api_logs" ON public.agente_api_logs;
CREATE POLICY "AdminPastor leem agente_api_logs"
  ON public.agente_api_logs
  FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.pessoas p
      WHERE lower(COALESCE(p.email, '')) = lower(COALESCE(auth.jwt() ->> 'email', ''))
        AND lower(COALESCE(p.permissao, '')) IN ('admin', 'pastor')
    )
  );
