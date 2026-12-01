-- ============================================================================
-- MÓDULO SOCIAL — MIB CHURCH
-- Execute este script no SQL Editor do Supabase para criar as tabelas,
-- índices e políticas de segurança (RLS) do Módulo Social.
-- ============================================================================

-- 1. Tipos de Ação Social
CREATE TABLE IF NOT EXISTS public.social_tipos_acao (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  nome TEXT NOT NULL,
  descricao TEXT DEFAULT '',
  icone TEXT DEFAULT 'heart',
  cor TEXT DEFAULT '#10b981',
  unidade TEXT DEFAULT 'UN',
  valor_estimado NUMERIC(12,2) DEFAULT 0,
  ativo BOOLEAN DEFAULT true,
  criado_em TIMESTAMPTZ DEFAULT now()
);

-- 2. Beneficiários (Pessoas / Famílias assistidas)
CREATE TABLE IF NOT EXISTS public.social_beneficiarios (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  nome TEXT NOT NULL,
  cpf TEXT DEFAULT '',
  telefone TEXT DEFAULT '',
  endereco TEXT DEFAULT '',
  bairro TEXT DEFAULT '',
  cidade TEXT DEFAULT '',
  membros_familia INTEGER DEFAULT 1,
  vulnerabilidade TEXT DEFAULT 'media' CHECK (vulnerabilidade IN ('baixa', 'media', 'alta', 'emergencia')),
  necessidades TEXT DEFAULT '',
  observacoes TEXT DEFAULT '',
  pessoa_id UUID REFERENCES public.pessoas(id) ON DELETE SET NULL,
  status TEXT DEFAULT 'ativo' CHECK (status IN ('ativo', 'acompanhamento', 'atendido', 'arquivado')),
  criado_em TIMESTAMPTZ DEFAULT now(),
  atualizado_em TIMESTAMPTZ DEFAULT now()
);

-- 3. Entregas e Atendimentos de Ação Social
CREATE TABLE IF NOT EXISTS public.social_acoes_entregas (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  beneficiario_id UUID REFERENCES public.social_beneficiarios(id) ON DELETE CASCADE,
  tipo_acao_id UUID REFERENCES public.social_tipos_acao(id) ON DELETE SET NULL,
  titulo TEXT NOT NULL,
  descricao TEXT DEFAULT '',
  quantidade NUMERIC(10,2) DEFAULT 1,
  unidade TEXT DEFAULT 'UN',
  data_prevista DATE DEFAULT CURRENT_DATE,
  data_entrega TIMESTAMPTZ,
  responsavel TEXT DEFAULT '',
  status TEXT DEFAULT 'solicitado' CHECK (status IN ('solicitado', 'agendado', 'entregue', 'cancelado')),
  token_confirmacao TEXT UNIQUE DEFAULT replace(gen_random_uuid()::text, '-', ''),
  confirmado_por TEXT DEFAULT '',
  observacao_confirmacao TEXT DEFAULT '',
  confirmado_em TIMESTAMPTZ,
  criado_em TIMESTAMPTZ DEFAULT now()
);

-- 4. Vaquinhas / Campanhas de Arrecadação (Situações Extremas e Campanhas)
CREATE TABLE IF NOT EXISTS public.social_vaquinhas (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  titulo TEXT NOT NULL,
  slug TEXT UNIQUE NOT NULL,
  resumo TEXT DEFAULT '',
  historia TEXT DEFAULT '',
  categoria TEXT DEFAULT 'Emergência',
  urgencia TEXT DEFAULT 'alta' CHECK (urgencia IN ('emergencia', 'alta', 'normal')),
  beneficiario_id UUID REFERENCES public.social_beneficiarios(id) ON DELETE SET NULL,
  meta_valor NUMERIC(12,2) NOT NULL DEFAULT 1000,
  valor_arrecadado NUMERIC(12,2) NOT NULL DEFAULT 0,
  chave_pix TEXT NOT NULL DEFAULT '',
  nome_recebedor_pix TEXT DEFAULT 'MIB CHURCH',
  cidade_pix TEXT DEFAULT 'GARANHUNS',
  imagem_capa TEXT DEFAULT '',
  data_limite DATE,
  status TEXT DEFAULT 'ativa' CHECK (status IN ('ativa', 'pausada', 'concluida', 'encerrada')),
  visibilidade_publica BOOLEAN DEFAULT true,
  destaque BOOLEAN DEFAULT false,
  atualizacoes_json JSONB DEFAULT '[]'::jsonb,
  criado_em TIMESTAMPTZ DEFAULT now(),
  atualizado_em TIMESTAMPTZ DEFAULT now()
);

-- 5. Doações (Monetárias via PIX/outros e Doações de Itens)
CREATE TABLE IF NOT EXISTS public.social_doacoes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  vaquinha_id UUID REFERENCES public.social_vaquinhas(id) ON DELETE SET NULL,
  tipo_acao_id UUID REFERENCES public.social_tipos_acao(id) ON DELETE SET NULL,
  doador_nome TEXT NOT NULL DEFAULT 'Anônimo',
  doador_telefone TEXT DEFAULT '',
  doador_email TEXT DEFAULT '',
  anonimo BOOLEAN DEFAULT false,
  tipo_doacao TEXT DEFAULT 'dinheiro' CHECK (tipo_doacao IN ('dinheiro', 'item')),
  valor NUMERIC(12,2) DEFAULT 0,
  descricao_item TEXT DEFAULT '',
  quantidade_item NUMERIC(10,2) DEFAULT 1,
  forma_pagamento TEXT DEFAULT 'pix',
  status TEXT DEFAULT 'pendente' CHECK (status IN ('pendente', 'confirmada', 'cancelada')),
  mensagem_apoio TEXT DEFAULT '',
  codigo_pix_txid TEXT DEFAULT '',
  token_comprovante TEXT UNIQUE DEFAULT replace(gen_random_uuid()::text, '-', ''),
  confirmado_em TIMESTAMPTZ,
  criado_em TIMESTAMPTZ DEFAULT now()
);

-- Índices para performance
CREATE INDEX IF NOT EXISTS idx_social_vaquinhas_slug ON public.social_vaquinhas(slug);
CREATE INDEX IF NOT EXISTS idx_social_doacoes_vaquinha ON public.social_doacoes(vaquinha_id);
CREATE INDEX IF NOT EXISTS idx_social_doacoes_token ON public.social_doacoes(token_comprovante);
CREATE INDEX IF NOT EXISTS idx_social_entregas_token ON public.social_acoes_entregas(token_confirmacao);
CREATE INDEX IF NOT EXISTS idx_social_entregas_beneficiario ON public.social_acoes_entregas(beneficiario_id);

-- ============================================================================
-- ROW LEVEL SECURITY (RLS)
-- ============================================================================
ALTER TABLE public.social_tipos_acao ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.social_beneficiarios ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.social_acoes_entregas ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.social_vaquinhas ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.social_doacoes ENABLE ROW LEVEL SECURITY;

-- Equipe autenticada: gestão completa
DROP POLICY IF EXISTS "auth_all_social_tipos_acao" ON public.social_tipos_acao;
CREATE POLICY "auth_all_social_tipos_acao" ON public.social_tipos_acao FOR ALL TO authenticated USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "auth_all_social_beneficiarios" ON public.social_beneficiarios;
CREATE POLICY "auth_all_social_beneficiarios" ON public.social_beneficiarios FOR ALL TO authenticated USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "auth_all_social_acoes_entregas" ON public.social_acoes_entregas;
CREATE POLICY "auth_all_social_acoes_entregas" ON public.social_acoes_entregas FOR ALL TO authenticated USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "auth_all_social_vaquinhas" ON public.social_vaquinhas;
CREATE POLICY "auth_all_social_vaquinhas" ON public.social_vaquinhas FOR ALL TO authenticated USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "auth_all_social_doacoes" ON public.social_doacoes;
CREATE POLICY "auth_all_social_doacoes" ON public.social_doacoes FOR ALL TO authenticated USING (true) WITH CHECK (true);

-- Acesso público controlado (links públicos de vaquinha, doação e confirmação)
DROP POLICY IF EXISTS "anon_read_social_tipos_acao" ON public.social_tipos_acao;
CREATE POLICY "anon_read_social_tipos_acao" ON public.social_tipos_acao FOR SELECT TO anon USING (ativo = true);

DROP POLICY IF EXISTS "anon_read_social_vaquinhas" ON public.social_vaquinhas;
CREATE POLICY "anon_read_social_vaquinhas" ON public.social_vaquinhas FOR SELECT TO anon USING (visibilidade_publica = true);

DROP POLICY IF EXISTS "anon_read_social_doacoes" ON public.social_doacoes;
CREATE POLICY "anon_read_social_doacoes" ON public.social_doacoes FOR SELECT TO anon USING (true);

DROP POLICY IF EXISTS "anon_insert_social_doacoes" ON public.social_doacoes;
CREATE POLICY "anon_insert_social_doacoes" ON public.social_doacoes FOR INSERT TO anon WITH CHECK (status = 'pendente');

DROP POLICY IF EXISTS "anon_read_social_entregas_token" ON public.social_acoes_entregas;
CREATE POLICY "anon_read_social_entregas_token" ON public.social_acoes_entregas FOR SELECT TO anon USING (token_confirmacao IS NOT NULL);

DROP POLICY IF EXISTS "anon_update_social_entregas_confirm" ON public.social_acoes_entregas;
CREATE POLICY "anon_update_social_entregas_confirm" ON public.social_acoes_entregas FOR UPDATE TO anon USING (token_confirmacao IS NOT NULL) WITH CHECK (status = 'entregue');

-- ============================================================================
-- SEED INICIAL DE TIPOS DE AÇÃO SOCIAL (opcional, não duplica)
-- ============================================================================
INSERT INTO public.social_tipos_acao (nome, descricao, icone, cor, unidade, valor_estimado)
SELECT v.nome, v.descricao, v.icone, v.cor, v.unidade, v.valor_estimado
FROM (VALUES
  ('Cesta Básica', 'Alimentos não perecíveis para sustento mensal de famílias', 'package', '#10b981', 'Cesta', 120.00),
  ('Medicamentos & Saúde', 'Apoio para compra de remédios, exames e consultas emergenciais', 'heart-pulse', '#ef4444', 'Atendimento', 150.00),
  ('Vestuário & Agasalhos', 'Roupas, calçados, cobertores e kits de inverno', 'shirt', '#3b82f6', 'Kit', 80.00),
  ('Enxoval & Bebê', 'Fraldas, leite infantil e itens para recém-nascidos', 'baby', '#ec4899', 'Kit', 140.00),
  ('Gás de Cozinha & Contas', 'Auxílio emergencial de botijão de gás, água ou energia', 'flame', '#f59e0b', 'Auxílio', 110.00),
  ('Reforma & Moradia', 'Material de construção, aluguel social e abrigo emergencial', 'home', '#8b5cf6', 'Apoio', 350.00)
) AS v(nome, descricao, icone, cor, unidade, valor_estimado)
WHERE NOT EXISTS (SELECT 1 FROM public.social_tipos_acao LIMIT 1);


-- ============================================================================
-- LISTA DIGITAL PÚBLICA DE DOAÇÃO DE ALIMENTOS — MIB SOCIAL
-- ============================================================================

-- 6. Itens da Lista de Alimentos (metas configuráveis pela igreja)
CREATE TABLE IF NOT EXISTS public.social_lista_alimentos_itens (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  nome TEXT NOT NULL,
  categoria TEXT DEFAULT 'Cesta Básica',
  unidade TEXT DEFAULT 'UN',
  quantidade_meta INTEGER NOT NULL DEFAULT 10,
  ativo BOOLEAN DEFAULT true,
  ordem INTEGER DEFAULT 0,
  criado_em TIMESTAMPTZ DEFAULT now()
);

-- 7. Compromissos dos Doadores (itens marcados na lista pública)
CREATE TABLE IF NOT EXISTS public.social_lista_alimentos_compromissos (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  item_id UUID REFERENCES public.social_lista_alimentos_itens(id) ON DELETE CASCADE,
  item_nome TEXT NOT NULL,
  unidade TEXT DEFAULT 'UN',
  quantidade INTEGER NOT NULL DEFAULT 1,
  doador_nome TEXT NOT NULL,
  doador_telefone TEXT NOT NULL,
  pessoa_id UUID REFERENCES public.pessoas(id) ON DELETE SET NULL,
  data_entrega DATE NOT NULL DEFAULT CURRENT_DATE,
  local_entrega TEXT NOT NULL DEFAULT 'Templo MIB Church',
  observacoes TEXT DEFAULT '',
  status TEXT DEFAULT 'comprometido' CHECK (status IN ('comprometido', 'entregue', 'cancelado')),
  lembretes_enviados INTEGER DEFAULT 0,
  ultimo_lembrete_em TIMESTAMPTZ,
  entregue_em TIMESTAMPTZ,
  criado_em TIMESTAMPTZ DEFAULT now()
);

ALTER TABLE public.social_lista_alimentos_compromissos
  ADD COLUMN IF NOT EXISTS pessoa_id UUID REFERENCES public.pessoas(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_social_alimentos_comp_item ON public.social_lista_alimentos_compromissos(item_id);
CREATE INDEX IF NOT EXISTS idx_social_alimentos_comp_pessoa ON public.social_lista_alimentos_compromissos(pessoa_id);
CREATE INDEX IF NOT EXISTS idx_social_alimentos_comp_status ON public.social_lista_alimentos_compromissos(status);
CREATE INDEX IF NOT EXISTS idx_social_alimentos_comp_data ON public.social_lista_alimentos_compromissos(data_entrega);

ALTER TABLE public.social_lista_alimentos_itens ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.social_lista_alimentos_compromissos ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "auth_all_social_alimentos_itens" ON public.social_lista_alimentos_itens;
CREATE POLICY "auth_all_social_alimentos_itens" ON public.social_lista_alimentos_itens FOR ALL TO authenticated USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "auth_all_social_alimentos_comp" ON public.social_lista_alimentos_compromissos;
CREATE POLICY "auth_all_social_alimentos_comp" ON public.social_lista_alimentos_compromissos FOR ALL TO authenticated USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "anon_read_social_alimentos_itens" ON public.social_lista_alimentos_itens;
CREATE POLICY "anon_read_social_alimentos_itens" ON public.social_lista_alimentos_itens FOR SELECT TO anon USING (ativo = true);

DROP POLICY IF EXISTS "anon_read_social_alimentos_comp" ON public.social_lista_alimentos_compromissos;
CREATE POLICY "anon_read_social_alimentos_comp" ON public.social_lista_alimentos_compromissos FOR SELECT TO anon USING (true);

DROP POLICY IF EXISTS "anon_insert_social_alimentos_comp" ON public.social_lista_alimentos_compromissos;
CREATE POLICY "anon_insert_social_alimentos_comp" ON public.social_lista_alimentos_compromissos FOR INSERT TO anon WITH CHECK (status = 'comprometido');

-- Seed inicial de itens essenciais da Cesta Básica (não duplica)
INSERT INTO public.social_lista_alimentos_itens (nome, categoria, unidade, quantidade_meta, ordem)
SELECT v.nome, v.categoria, v.unidade, v.quantidade_meta, v.ordem
FROM (VALUES
  ('Arroz (Pct 1kg)', 'Grãos', 'Pct', 30, 1),
  ('Feijão Carioca / Preto (1kg)', 'Grãos', 'Pct', 30, 2),
  ('Açúcar Cristal (1kg)', 'Básicos', 'Pct', 20, 3),
  ('Óleo de Soja (900ml)', 'Básicos', 'Un', 20, 4),
  ('Macarrão Espaguete (500g)', 'Massas', 'Pct', 25, 5),
  ('Flocão de Milho (500g)', 'Básicos', 'Pct', 25, 6),
  ('Café Torrado e Moído (250g)', 'Café da Manhã', 'Pct', 20, 7),
  ('Leite em Pó Integral (200g)', 'Café da Manhã', 'Pct', 20, 8),
  ('Farinha de Mandioca (1kg)', 'Básicos', 'Pct', 15, 9),
  ('Molho de Tomate (Sachê)', 'Básicos', 'Un', 25, 10),
  ('Biscoito Cream Cracker', 'Café da Manhã', 'Pct', 20, 11),
  ('Sal Refinado (1kg)', 'Básicos', 'Pct', 15, 12)
) AS v(nome, categoria, unidade, quantidade_meta, ordem)
WHERE NOT EXISTS (SELECT 1 FROM public.social_lista_alimentos_itens LIMIT 1);

-- 8. Configurações da Lista Digital de Alimentos (título, meta de cestas, data/ocasião e local padrão)
CREATE TABLE IF NOT EXISTS public.social_lista_alimentos_config (
  id TEXT PRIMARY KEY DEFAULT 'padrao',
  titulo TEXT NOT NULL DEFAULT 'Lista Solidária de Alimentos',
  meta_cestas INTEGER NOT NULL DEFAULT 20,
  descricao_data TEXT DEFAULT 'Domingo, Culto de Santa Ceia',
  data_evento DATE,
  local_padrao TEXT NOT NULL DEFAULT 'Templo MIB Church',
  observacao_publica TEXT DEFAULT '',
  atualizado_em TIMESTAMPTZ DEFAULT now()
);

ALTER TABLE public.social_lista_alimentos_config
  ADD COLUMN IF NOT EXISTS meta_cestas INTEGER NOT NULL DEFAULT 20;

ALTER TABLE public.social_lista_alimentos_config
  ADD COLUMN IF NOT EXISTS chave_pix TEXT DEFAULT '',
  ADD COLUMN IF NOT EXISTS nome_recebedor_pix TEXT DEFAULT 'MIB CHURCH',
  ADD COLUMN IF NOT EXISTS cidade_pix TEXT DEFAULT 'GARANHUNS';

ALTER TABLE public.social_lista_alimentos_itens
  ADD COLUMN IF NOT EXISTS qtd_por_cesta INTEGER NOT NULL DEFAULT 1;

ALTER TABLE public.social_lista_alimentos_config ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "auth_all_social_alimentos_config" ON public.social_lista_alimentos_config;
CREATE POLICY "auth_all_social_alimentos_config" ON public.social_lista_alimentos_config FOR ALL TO authenticated USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "anon_read_social_alimentos_config" ON public.social_lista_alimentos_config;
CREATE POLICY "anon_read_social_alimentos_config" ON public.social_lista_alimentos_config FOR SELECT TO anon USING (true);

INSERT INTO public.social_lista_alimentos_config (id, titulo, descricao_data, local_padrao)
VALUES ('padrao', 'Lista Solidária de Alimentos', 'Domingo, Culto de Santa Ceia', 'Templo MIB Church')
ON CONFLICT (id) DO NOTHING;
