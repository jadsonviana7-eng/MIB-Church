-- Tabela para salvar provas completas geradas com IA (sincronizadas entre PC e celular)
CREATE TABLE IF NOT EXISTS public.escolas_provas_geradas (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  escola TEXT,
  titulo TEXT NOT NULL,
  disciplina TEXT,
  professor TEXT,
  turma_id TEXT,
  turma TEXT,
  ano TEXT,
  ano_letivo TEXT,
  nivel TEXT,
  fechadas INTEGER DEFAULT 0,
  abertas INTEGER DEFAULT 0,
  instrucoes TEXT,
  questoes JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.escolas_provas_geradas ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Acesso autenticado escolas_provas_geradas" ON public.escolas_provas_geradas;
CREATE POLICY "Acesso autenticado escolas_provas_geradas"
  ON public.escolas_provas_geradas
  FOR ALL
  TO authenticated
  USING (true)
  WITH CHECK (true);
