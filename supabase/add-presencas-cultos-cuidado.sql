-- ==============================================================================
-- MIB Church: Controle de Presença nos Cultos + Termômetro de Cuidado Pastoral
-- Segurança: RLS por perfil + equipe de Introdução/Recepção + RPC anti-fraude
-- ==============================================================================

-- 1. Sessões de Culto (ex: Culto de Domingo, Culto de Ensino)
CREATE TABLE IF NOT EXISTS public.cultos_sessoes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  data_culto DATE NOT NULL DEFAULT (now() AT TIME ZONE 'America/Sao_Paulo')::date,
  titulo TEXT NOT NULL,
  horario TEXT,
  codigo_checkin TEXT UNIQUE NOT NULL,
  checkin_aberto BOOLEAN NOT NULL DEFAULT true,
  criado_por_id UUID,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_cultos_sessoes_data
  ON public.cultos_sessoes (data_culto DESC, created_at DESC);

-- 2. Registros de Presença nos Cultos (1 registro por pessoa por culto)
CREATE TABLE IF NOT EXISTS public.cultos_presencas (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  culto_sessao_id UUID NOT NULL REFERENCES public.cultos_sessoes(id) ON DELETE CASCADE,
  pessoa_id UUID NOT NULL REFERENCES public.pessoas(id) ON DELETE CASCADE,
  origem TEXT NOT NULL DEFAULT 'recepcao', -- 'qr_carteirinha' | 'recepcao' | 'auto_checkin' | 'familia'
  registrado_por_id UUID,
  registrado_por_nome TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (culto_sessao_id, pessoa_id)
);

CREATE INDEX IF NOT EXISTS idx_cultos_presencas_sessao
  ON public.cultos_presencas (culto_sessao_id);

CREATE INDEX IF NOT EXISTS idx_cultos_presencas_pessoa_data
  ON public.cultos_presencas (pessoa_id, created_at DESC);

-- 3. Registros Privados de Acompanhamento / Cuidado Pastoral
CREATE TABLE IF NOT EXISTS public.cuidado_pastoral_registros (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  pessoa_id UUID NOT NULL REFERENCES public.pessoas(id) ON DELETE CASCADE,
  motivo_suspeito TEXT NOT NULL DEFAULT 'ausencia_cultos', -- 'ausencia_cultos' | 'doenca' | 'desanimo' | 'viagem' | 'trabalho' | 'outro'
  status TEXT NOT NULL DEFAULT 'em_acompanhamento', -- 'em_acompanhamento' | 'contatado' | 'visitado' | 'resolvido'
  observacao TEXT,
  responsavel_id UUID,
  responsavel_nome TEXT,
  data_contato DATE NOT NULL DEFAULT (now() AT TIME ZONE 'America/Sao_Paulo')::date,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_cuidado_pastoral_pessoa
  ON public.cuidado_pastoral_registros (pessoa_id, created_at DESC);

-- 4. Funções auxiliares de segurança (SECURITY DEFINER, sem recursão de RLS)
CREATE OR REPLACE FUNCTION public.rls_culto_pessoa_atual()
RETURNS UUID
AS $fn$
  SELECT p.id
  FROM public.pessoas p
  WHERE lower(COALESCE(p.status, 'ativo')) <> 'excluido'
    AND (
      p.auth_user_id = auth.uid()
      OR lower(trim(COALESCE(p.email, ''))) = lower(trim(COALESCE((SELECT email FROM auth.users WHERE id = auth.uid()), '')))
    )
  ORDER BY (p.auth_user_id = auth.uid()) DESC NULLS LAST
  LIMIT 1;
$fn$
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, auth;

CREATE OR REPLACE FUNCTION public.rls_culto_perfil_atual()
RETURNS TEXT
AS $fn$
  SELECT COALESCE(
    (
      SELECT lower(trim(COALESCE(p.permissao, 'membro')))
      FROM public.pessoas p
      WHERE lower(COALESCE(p.status, 'ativo')) <> 'excluido'
        AND (
          p.auth_user_id = auth.uid()
          OR lower(trim(COALESCE(p.email, ''))) = lower(trim(COALESCE((SELECT email FROM auth.users WHERE id = auth.uid()), '')))
        )
      ORDER BY (p.auth_user_id = auth.uid()) DESC NULLS LAST,
               (lower(trim(COALESCE(p.permissao, ''))) IN ('admin', 'administrador', 'pastor', 'pastores', 'pastora', 'secretario', 'secretaria', 'lider', 'lider-celula', 'supervisor')) DESC
      LIMIT 1
    ),
    'anonimo'
  );
$fn$
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, auth;

CREATE OR REPLACE FUNCTION public.rls_equipe_recepcao_culto()
RETURNS BOOLEAN
AS $fn$
  SELECT (
    public.rls_culto_perfil_atual() IN (
      'admin', 'administrador', 'pastor', 'pastores', 'pastora',
      'secretario', 'secretaria', 'secretário', 'secretária',
      'lider', 'líder', 'lider-celula', 'supervisor'
    )
    OR public.rls_culto_perfil_atual() LIKE '%admin%'
    OR public.rls_culto_perfil_atual() LIKE '%pastor%'
    OR public.rls_culto_perfil_atual() LIKE '%lider%'
    OR EXISTS (
      SELECT 1
      FROM public.pessoas p
      WHERE p.id = public.rls_culto_pessoa_atual()
        AND COALESCE(p.atuacao, '') ~* '(introdu|recep|acolhim|portaria)'
    )
    OR EXISTS (
      SELECT 1
      FROM public.ministerio_membros mm
      JOIN public.ministerios m ON m.id = mm.ministerio_id
      WHERE mm.pessoa_id::text = public.rls_culto_pessoa_atual()::text
        AND COALESCE(m.nome, '') ~* '(introdu|recep|acolhim|portaria)'
    )
  );
$fn$
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, auth;

CREATE OR REPLACE FUNCTION public.rls_eh_pastor_ou_admin_culto()
RETURNS BOOLEAN
AS $fn$
  SELECT public.rls_culto_perfil_atual() IN ('admin', 'administrador', 'pastor', 'pastores', 'pastora')
      OR public.rls_culto_perfil_atual() LIKE '%admin%'
      OR public.rls_culto_perfil_atual() LIKE '%pastor%';
$fn$
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, auth;

CREATE OR REPLACE FUNCTION public.rls_pessoa_da_minha_celula(p_pessoa_id UUID)
RETURNS BOOLEAN
AS $fn$
  SELECT EXISTS (
    SELECT 1
    FROM public.pessoas alvo
    JOIN public.celulas c ON c.id::text = alvo.celula_id::text
    WHERE alvo.id = p_pessoa_id
      AND (
        c.lider_id::text = public.rls_culto_pessoa_atual()::text
        OR c.co_lider_id::text = public.rls_culto_pessoa_atual()::text
      )
  );
$fn$
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, auth;

-- 5. Habilitar RLS e Políticas
ALTER TABLE public.cultos_sessoes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cultos_presencas ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cuidado_pastoral_registros ENABLE ROW LEVEL SECURITY;

-- Sessões de culto: qualquer autenticado vê (para auto check-in); equipe de recepção/staff cria e gerencia
DROP POLICY IF EXISTS "cultos_sessoes_select_auth" ON public.cultos_sessoes;
CREATE POLICY "cultos_sessoes_select_auth"
  ON public.cultos_sessoes
  FOR SELECT
  TO authenticated
  USING (true);

DROP POLICY IF EXISTS "cultos_sessoes_write_equipe" ON public.cultos_sessoes;
CREATE POLICY "cultos_sessoes_write_equipe"
  ON public.cultos_sessoes
  FOR ALL
  TO authenticated
  USING (public.rls_equipe_recepcao_culto())
  WITH CHECK (public.rls_equipe_recepcao_culto());

-- Presenças: equipe de recepção/staff vê tudo; líder vê sua célula; membro vê apenas a si mesmo
DROP POLICY IF EXISTS "cultos_presencas_select" ON public.cultos_presencas;
CREATE POLICY "cultos_presencas_select"
  ON public.cultos_presencas
  FOR SELECT
  TO authenticated
  USING (
    public.rls_equipe_recepcao_culto()
    OR pessoa_id = public.rls_culto_pessoa_atual()
    OR public.rls_pessoa_da_minha_celula(pessoa_id)
  );

DROP POLICY IF EXISTS "cultos_presencas_insert" ON public.cultos_presencas;
CREATE POLICY "cultos_presencas_insert"
  ON public.cultos_presencas
  FOR INSERT
  TO authenticated
  WITH CHECK (
    public.rls_equipe_recepcao_culto()
    OR (
      pessoa_id = public.rls_culto_pessoa_atual()
      AND origem = 'auto_checkin'
    )
  );

DROP POLICY IF EXISTS "cultos_presencas_delete_equipe" ON public.cultos_presencas;
CREATE POLICY "cultos_presencas_delete_equipe"
  ON public.cultos_presencas
  FOR DELETE
  TO authenticated
  USING (public.rls_equipe_recepcao_culto());

-- Cuidado Pastoral: RESTRITO a Pastor/Admin e Líder de Célula (somente membros da própria célula)
DROP POLICY IF EXISTS "cuidado_pastoral_select" ON public.cuidado_pastoral_registros;
CREATE POLICY "cuidado_pastoral_select"
  ON public.cuidado_pastoral_registros
  FOR SELECT
  TO authenticated
  USING (
    public.rls_eh_pastor_ou_admin_culto()
    OR public.rls_pessoa_da_minha_celula(pessoa_id)
  );

DROP POLICY IF EXISTS "cuidado_pastoral_write" ON public.cuidado_pastoral_registros;
CREATE POLICY "cuidado_pastoral_write"
  ON public.cuidado_pastoral_registros
  FOR ALL
  TO authenticated
  USING (
    public.rls_eh_pastor_ou_admin_culto()
    OR public.rls_pessoa_da_minha_celula(pessoa_id)
  )
  WITH CHECK (
    public.rls_eh_pastor_ou_admin_culto()
    OR public.rls_pessoa_da_minha_celula(pessoa_id)
  );

-- 6. RPC Segura para Auto Check-in (valida código ativo, janela de data e vínculo familiar)
CREATE OR REPLACE FUNCTION public.registrar_auto_checkin_culto(
  p_codigo_checkin TEXT,
  p_familia_ids UUID[] DEFAULT NULL
)
RETURNS JSONB
AS $fn$
DECLARE
  v_pessoa_id UUID;
  v_pessoa_nome TEXT;
  v_sessao public.cultos_sessoes%ROWTYPE;
  v_hoje DATE;
  v_fam_id UUID;
  v_eh_familiar BOOLEAN;
  v_registrados UUID[] := ARRAY[]::UUID[];
BEGIN
  v_pessoa_id := public.rls_culto_pessoa_atual();
  IF v_pessoa_id IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Usuário autenticado não vinculado ao cadastro de membros.');
  END IF;

  SELECT nome INTO v_pessoa_nome FROM public.pessoas WHERE id = v_pessoa_id;

  SELECT *
  INTO v_sessao
  FROM public.cultos_sessoes
  WHERE upper(trim(codigo_checkin)) = upper(trim(COALESCE(p_codigo_checkin, '')))
  LIMIT 1;

  IF v_sessao.id IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Código do culto não encontrado.');
  END IF;

  IF NOT v_sessao.checkin_aberto THEN
    RETURN jsonb_build_object('ok', false, 'error', 'O auto check-in para este culto já foi encerrado.');
  END IF;

  v_hoje := (now() AT TIME ZONE 'America/Sao_Paulo')::date;
  IF v_sessao.data_culto < (v_hoje - 1) OR v_sessao.data_culto > (v_hoje + 1) THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Este código de culto está fora da janela de data válida.');
  END IF;

  -- Registra presença do próprio membro
  INSERT INTO public.cultos_presencas (culto_sessao_id, pessoa_id, origem, registrado_por_id, registrado_por_nome)
  VALUES (v_sessao.id, v_pessoa_id, 'auto_checkin', v_pessoa_id, COALESCE(v_pessoa_nome, 'Auto Check-in'))
  ON CONFLICT (culto_sessao_id, pessoa_id) DO NOTHING;

  v_registrados := array_append(v_registrados, v_pessoa_id);

  -- Opcional: registra familiares estritamente vinculados (cônjuge ou pais/filhos)
  IF p_familia_ids IS NOT NULL THEN
    FOREACH v_fam_id IN ARRAY p_familia_ids LOOP
      IF v_fam_id IS NOT NULL AND v_fam_id <> v_pessoa_id THEN
        SELECT (
          EXISTS (
            SELECT 1 FROM public.pessoas p
            WHERE (p.id = v_pessoa_id AND p.conjuge_id = v_fam_id)
               OR (p.id = v_fam_id AND p.conjuge_id = v_pessoa_id)
          )
          OR EXISTS (
            SELECT 1 FROM public.relacoes_familiares rf
            WHERE (rf.id_pai_mae = v_pessoa_id AND rf.id_filho = v_fam_id)
               OR (rf.id_pai_mae = v_fam_id AND rf.id_filho = v_pessoa_id)
          )
          OR EXISTS (
            SELECT 1
            FROM public.pessoas conj
            JOIN public.relacoes_familiares rf ON rf.id_pai_mae = conj.id
            WHERE rf.id_filho = v_fam_id
              AND (
                conj.id = (SELECT p2.conjuge_id FROM public.pessoas p2 WHERE p2.id = v_pessoa_id LIMIT 1)
                OR conj.conjuge_id = v_pessoa_id
              )
          )
        ) INTO v_eh_familiar;

        IF v_eh_familiar THEN
          INSERT INTO public.cultos_presencas (culto_sessao_id, pessoa_id, origem, registrado_por_id, registrado_por_nome)
          VALUES (v_sessao.id, v_fam_id, 'auto_checkin', v_pessoa_id, COALESCE(v_pessoa_nome, 'Auto Check-in (Família)'))
          ON CONFLICT (culto_sessao_id, pessoa_id) DO NOTHING;
          v_registrados := array_append(v_registrados, v_fam_id);
        END IF;
      END IF;
    END LOOP;
  END IF;

  RETURN jsonb_build_object(
    'ok', true,
    'sessao_id', v_sessao.id,
    'titulo', v_sessao.titulo,
    'data_culto', v_sessao.data_culto,
    'registrados', to_jsonb(v_registrados)
  );
END;
$fn$
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth;

-- 7. RPC enxuta para Recepção/Introdução buscar pessoa por nome/ID no check-in (sem expor CPF/email/dados sensíveis)
CREATE OR REPLACE FUNCTION public.buscar_pessoa_checkin_culto(
  p_termo TEXT DEFAULT NULL,
  p_pessoa_id UUID DEFAULT NULL
)
RETURNS TABLE (
  id UUID,
  nome TEXT,
  telefone TEXT,
  foto_url TEXT,
  status TEXT,
  celula_id UUID
)
AS $fn$
BEGIN
  IF NOT public.rls_equipe_recepcao_culto() THEN
    RETURN;
  END IF;

  IF p_pessoa_id IS NOT NULL THEN
    RETURN QUERY
    SELECT p.id, p.nome, p.telefone, p.foto_url, p.status, p.celula_id
    FROM public.pessoas p
    WHERE p.id = p_pessoa_id
      AND lower(COALESCE(p.status, 'ativo')) <> 'excluido'
    LIMIT 1;
    RETURN;
  END IF;

  RETURN QUERY
  SELECT p.id, p.nome, p.telefone, p.foto_url, p.status, p.celula_id
  FROM public.pessoas p
  WHERE lower(COALESCE(p.status, 'ativo')) <> 'excluido'
    AND (
      p_termo IS NULL
      OR trim(p_termo) = ''
      OR p.nome ILIKE ('%' || trim(p_termo) || '%')
      OR COALESCE(p.telefone, '') ILIKE ('%' || trim(p_termo) || '%')
    )
  ORDER BY p.nome ASC
  LIMIT 25;
END;
$fn$
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, auth;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.cultos_sessoes TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.cultos_presencas TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.cuidado_pastoral_registros TO authenticated;

GRANT EXECUTE ON FUNCTION public.rls_culto_pessoa_atual() TO authenticated;
GRANT EXECUTE ON FUNCTION public.rls_culto_perfil_atual() TO authenticated;
GRANT EXECUTE ON FUNCTION public.rls_equipe_recepcao_culto() TO authenticated;
GRANT EXECUTE ON FUNCTION public.rls_eh_pastor_ou_admin_culto() TO authenticated;
GRANT EXECUTE ON FUNCTION public.rls_pessoa_da_minha_celula(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.registrar_auto_checkin_culto(TEXT, UUID[]) TO authenticated;
GRANT EXECUTE ON FUNCTION public.buscar_pessoa_checkin_culto(TEXT, UUID) TO authenticated;
