-- Tabela de Estudos Semanais das Células (inseridos pelo Pastor local)
CREATE TABLE IF NOT EXISTS public.estudos_celula (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  numero_sequencial INTEGER NOT NULL,
  titulo TEXT NOT NULL,
  referencia_biblica TEXT,
  resumo TEXT,
  conteudo TEXT,
  arquivo_url TEXT,
  arquivo_nome TEXT,
  data_postagem DATE NOT NULL DEFAULT CURRENT_DATE,
  autor_id TEXT,
  autor_nome TEXT,
  ativo BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_estudos_celula_seq
  ON public.estudos_celula (numero_sequencial DESC, data_postagem DESC);

-- Tabela de Liberações por Célula (vinculada ao salvamento de relatório de reunião)
CREATE TABLE IF NOT EXISTS public.estudos_celula_liberacoes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  celula_id TEXT NOT NULL,
  estudo_id UUID NOT NULL REFERENCES public.estudos_celula(id) ON DELETE CASCADE,
  relatorio_id TEXT,
  lider_id TEXT,
  liberado_em TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (celula_id, estudo_id)
);

CREATE INDEX IF NOT EXISTS idx_estudos_liberacoes_celula
  ON public.estudos_celula_liberacoes (celula_id, liberado_em DESC);

ALTER TABLE public.estudos_celula ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.estudos_celula_liberacoes ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Acesso autenticado estudos_celula" ON public.estudos_celula;
CREATE POLICY "Acesso autenticado estudos_celula"
  ON public.estudos_celula
  FOR ALL
  TO authenticated
  USING (true)
  WITH CHECK (true);

DROP POLICY IF EXISTS "Acesso autenticado estudos_celula_liberacoes" ON public.estudos_celula_liberacoes;
CREATE POLICY "Acesso autenticado estudos_celula_liberacoes"
  ON public.estudos_celula_liberacoes
  FOR ALL
  TO authenticated
  USING (true)
  WITH CHECK (true);
