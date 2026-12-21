-- ==============================================================================
-- MIB Church: Caixa de Entrada do WhatsApp Oficial (Ester + Gemini Híbrido)
-- Economia máxima no plano grátis:
--   - Guarda apenas texto/metadados (0 bytes de áudio/mídia no Supabase Storage)
--   - message_id único evita duplicatas em reconexões
--   - Auto-limpeza de mensagens com mais de 90 dias feita pelo servidor
--   - Acesso restrito via RLS a Pastor/Admin (e service_role na API/servidor)
-- ==============================================================================

CREATE TABLE IF NOT EXISTS public.whatsapp_mensagens_recebidas (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  message_id TEXT UNIQUE NOT NULL,
  telefone TEXT NOT NULL,
  nome_contato TEXT,
  pessoa_id UUID REFERENCES public.pessoas(id) ON DELETE SET NULL,
  grupo_jid TEXT,
  grupo_nome TEXT,
  tipo TEXT NOT NULL DEFAULT 'texto',
  texto TEXT,
  midia_url TEXT,
  recebida_em TIMESTAMPTZ NOT NULL DEFAULT now(),
  lida_pela_ester BOOLEAN NOT NULL DEFAULT false,
  respondida BOOLEAN NOT NULL DEFAULT false,
  respondida_por TEXT,
  ia_categoria TEXT,
  ia_sugestao_resposta TEXT,
  resposta_texto TEXT,
  respondida_em TIMESTAMPTZ,
  criado_em TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_wa_msg_rec_recebida
  ON public.whatsapp_mensagens_recebidas (recebida_em DESC);

CREATE INDEX IF NOT EXISTS idx_wa_msg_rec_ester_pendente
  ON public.whatsapp_mensagens_recebidas (lida_pela_ester, respondida, recebida_em DESC);

CREATE INDEX IF NOT EXISTS idx_wa_msg_rec_telefone
  ON public.whatsapp_mensagens_recebidas (telefone, recebida_em DESC);

CREATE OR REPLACE FUNCTION public.rls_eh_pastor_ou_admin_wa_inbox()
RETURNS BOOLEAN
AS $fn$
  SELECT EXISTS (
    SELECT 1
    FROM public.pessoas p
    WHERE lower(COALESCE(p.status, 'ativo')) <> 'excluido'
      AND (
        p.auth_user_id = auth.uid()
        OR lower(trim(COALESCE(p.email, ''))) = lower(trim(COALESCE((SELECT email FROM auth.users WHERE id = auth.uid()), '')))
      )
      AND (
        lower(trim(COALESCE(p.permissao, 'membro'))) IN ('admin', 'administrador', 'pastor', 'pastores', 'pastora')
        OR lower(COALESCE(p.permissao, '')) LIKE '%admin%'
        OR lower(COALESCE(p.permissao, '')) LIKE '%pastor%'
      )
  );
$fn$
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, auth;

ALTER TABLE public.whatsapp_mensagens_recebidas ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "wa_inbox_pastor_admin_all" ON public.whatsapp_mensagens_recebidas;
CREATE POLICY "wa_inbox_pastor_admin_all"
  ON public.whatsapp_mensagens_recebidas
  FOR ALL
  TO authenticated
  USING (public.rls_eh_pastor_ou_admin_wa_inbox())
  WITH CHECK (public.rls_eh_pastor_ou_admin_wa_inbox());

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.whatsapp_mensagens_recebidas TO authenticated;
GRANT EXECUTE ON FUNCTION public.rls_eh_pastor_ou_admin_wa_inbox() TO authenticated;
