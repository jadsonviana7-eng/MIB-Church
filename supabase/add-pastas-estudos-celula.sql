-- Criação de pastas e subpastas hierárquicas para Estudos de Célula (visão Pastor/Admin)
CREATE TABLE IF NOT EXISTS public.estudos_celula_pastas (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  nome TEXT NOT NULL,
  pasta_pai_id UUID REFERENCES public.estudos_celula_pastas(id) ON DELETE CASCADE,
  cor TEXT DEFAULT 'blue',
  ordem INTEGER NOT NULL DEFAULT 0,
  criado_por TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_estudos_celula_pastas_pai
  ON public.estudos_celula_pastas (pasta_pai_id, ordem, nome);

ALTER TABLE public.estudos_celula
  ADD COLUMN IF NOT EXISTS pasta_id UUID REFERENCES public.estudos_celula_pastas(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_estudos_celula_pasta
  ON public.estudos_celula (pasta_id);

ALTER TABLE public.estudos_celula_pastas ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Acesso autenticado estudos_celula_pastas" ON public.estudos_celula_pastas;
CREATE POLICY "Acesso autenticado estudos_celula_pastas"
  ON public.estudos_celula_pastas
  FOR ALL
  TO authenticated
  USING (true)
  WITH CHECK (true);
