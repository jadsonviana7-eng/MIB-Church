-- Tabela para salvar modelos reutilizáveis de gabaritos de provas (sincronizados entre PC e celular)
CREATE TABLE IF NOT EXISTS public.escolas_gabaritos_modelos (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  nome TEXT NOT NULL,
  questoes JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.escolas_gabaritos_modelos ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Acesso autenticado escolas_gabaritos_modelos" ON public.escolas_gabaritos_modelos;
CREATE POLICY "Acesso autenticado escolas_gabaritos_modelos"
  ON public.escolas_gabaritos_modelos
  FOR ALL
  TO authenticated
  USING (true)
  WITH CHECK (true);
