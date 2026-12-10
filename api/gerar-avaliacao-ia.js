function limparReferenciaLicaoNoEnunciado(texto) {
  let s = String(texto || '').trim();
  if (!s) return s;
  // Remove prefixos como "Segundo a Lição 7, ", "De acordo com a Lição 8, ", "Na Lição 9, ", "Conforme a Lição 10, "
  s = s.replace(
    /^(?:segundo|de acordo com|com base na|na|conforme(?:\s+estudado)?\s+na)\s+a?\s*li[cç][aã]o\s+\d+\s*[,:\-–—]?\s*/i,
    ''
  );
  // Remove menções no meio/final como ", conforme estudado na Lição 10" ou ", com base na Lição 8,"
  s = s.replace(/,?\s*(?:com base na|conforme(?:\s+estudado)?\s+na|citado na)\s+li[cç][aã]o\s+\d+/gi, '');
  s = s.replace(/\s{2,}/g, ' ').replace(/\s+([?,.:;])/g, '$1').trim();
  if (s.length > 0) {
    s = s.charAt(0).toUpperCase() + s.slice(1);
  }
  return s;
}

function montarPromptGerarAvaliacao({ fechadas, abertas, nivel, ano, disciplina, instrucoes, texto }) {
  const partes = [];
  if (texto && texto.trim()) {
    partes.push(`CONTEÚDO BASE:\n${texto.trim()}`);
  }

  partes.push(`Crie uma avaliação de ${disciplina || 'Ensino Bíblico'}${ano ? `, ${ano}` : ''}, nível ${nivel || 'médio'}, com EXATAMENTE ${fechadas} questões fechadas (4 alternativas cada, apenas uma correta) e EXATAMENTE ${abertas} questões abertas (discursivas), usando SOMENTE o conteúdo enviado.
Orientações do professor: ${instrucoes || 'nenhuma'}

REGRAS OBRIGATÓRIAS:
1. Retorne EXATAMENTE ${fechadas} questões com "tipo": "fechada" e ${abertas} questões com "tipo": "aberta" (total ${fechadas + abertas}).
2. IDENTIFIQUE AS LIÇÕES/CAPÍTULOS do conteúdo base (ex: "LIÇÃO 7", "LIÇÃO 8", etc.) e AGRUPE E ORDENE as questões por lição (primeiro todas as questões da 1ª lição — fechadas seguidas das abertas dela — depois todas da 2ª lição, e assim por diante).
3. Em CADA questão, preencha os campos "licao" (ex: "LIÇÃO 7") e "licaoSubtitulo" (título/tema curto da lição, ex: "A Queda e a Salvação"). Se o conteúdo não tiver divisão em lições, deixe ambos como string vazia "".
4. PROIBIDO mencionar o número da lição dentro do enunciado! NUNCA escreva "Segundo a Lição 7...", "De acordo com a Lição 8...", "Na Lição 9..." ou "conforme estudado na Lição 10" no texto do enunciado, pois as questões já ficarão agrupadas sob o cabeçalho de cada lição.
5. Cada questão fechada deve ter "enunciado" claro, "alternativas" com EXATAMENTE 4 strings (sem prefixo "a)", "b)", etc.) e "correta" sendo o índice numérico 0, 1, 2 ou 3.
6. Cada questão aberta deve ter "enunciado" claro e "respostaEsperada" objetiva para o gabarito do professor.
7. Responda APENAS com JSON puro válido, sem markdown e sem explicações, no formato exato:
{"questoes":[{"licao":"LIÇÃO 7","licaoSubtitulo":"Tema da lição","tipo":"fechada","enunciado":"","alternativas":["","","",""],"correta":0},{"licao":"LIÇÃO 7","licaoSubtitulo":"Tema da lição","tipo":"aberta","enunciado":"","respostaEsperada":""}]}`);

  return partes.join('\n\n');
}

function validarENormalizarQuestoes(raw, nf, na) {
  const lista = Array.isArray(raw?.questoes) ? raw.questoes : (Array.isArray(raw) ? raw : []);
  const mapaLetras = { A: 0, B: 1, C: 2, D: 3 };
  const normalizadas = lista
    .map((q) => {
      const tipoRaw = String(q?.tipo || '').toLowerCase().trim();
      const isAberta = tipoRaw === 'aberta' || tipoRaw === 'discursiva' || (!Array.isArray(q?.alternativas) && !!q?.respostaEsperada);
      const enunciado = limparReferenciaLicaoNoEnunciado(q?.enunciado || q?.pergunta || '');
      if (!enunciado) return null;

      const licao = String(q?.licao || '').trim().toUpperCase();
      const licaoSubtitulo = String(q?.licaoSubtitulo || '').trim();

      if (isAberta) {
        return {
          licao,
          licaoSubtitulo,
          tipo: 'aberta',
          enunciado,
          respostaEsperada: String(q?.respostaEsperada || q?.resposta || '').trim()
        };
      }

      const alts = Array.isArray(q?.alternativas)
        ? q.alternativas.map((a) => String(a || '').replace(/^[a-dA-D][).:\-]\s*/, '').trim()).filter(Boolean)
        : [];
      let correta = Number(q?.correta);
      if (!Number.isInteger(correta) || correta < 0 || correta > 3) {
        const letra = String(q?.correta || '').trim().toUpperCase().slice(0, 1);
        correta = mapaLetras[letra] ?? 0;
      }
      if (alts.length < 4) {
        return null;
      }
      return {
        licao,
        licaoSubtitulo,
        tipo: 'fechada',
        enunciado,
        alternativas: alts.slice(0, 4),
        correta
      };
    })
    .filter(Boolean);

  if (normalizadas.length === 0) {
    return null;
  }

  return normalizadas;
}

export async function gerarAvaliacaoComGemini({
  texto = '',
  pdfBase64 = '',
  fechadas = 10,
  abertas = 0,
  nivel = 'médio',
  ano = '',
  disciplina = '',
  instrucoes = '',
  apiKey
}) {
  if (!apiKey) {
    const err = new Error(
      'Chave GEMINI_API_KEY não configurada no servidor. Adicione GEMINI_API_KEY no arquivo .env (local) ou nas Variáveis de Ambiente da Vercel.'
    );
    err.statusCode = 503;
    throw err;
  }

  const nf = Number(fechadas);
  const na = Number(abertas);
  if (!(Number.isInteger(nf) && Number.isInteger(na) && nf >= 0 && na >= 0 && nf + na > 0 && nf + na <= 50)) {
    const err = new Error('Use de 1 a 50 questões no total.');
    err.statusCode = 400;
    throw err;
  }

  const pdfLimpo = String(pdfBase64 || '').replace(/^data:[^;]+;base64,/, '').trim();
  if (!String(texto || '').trim() && !pdfLimpo) {
    const err = new Error('Envie um arquivo PDF/TXT ou cole o conteúdo base da aula.');
    err.statusCode = 400;
    throw err;
  }

  const promptTexto = montarPromptGerarAvaliacao({
    fechadas: nf,
    abertas: na,
    nivel,
    ano,
    disciplina,
    instrucoes,
    texto
  });

  const parts = [];
  if (pdfLimpo) {
    parts.push({
      inlineData: {
        mimeType: 'application/pdf',
        data: pdfLimpo
      }
    });
  }
  parts.push({ text: promptTexto });

  const modelos = ['gemini-3.5-flash-lite', 'gemini-3.8-flash', 'gemini-3.5-flash', 'gemini-3.0-flash'];
  let ultimoErro = null;

  for (let rodada = 0; rodada < 2; rodada++) {
    for (const modelo of modelos) {
      const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${modelo}:generateContent`;
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 90000);

      try {
        const response = await fetch(endpoint, {
          method: 'POST',
          signal: controller.signal,
          headers: {
            'Content-Type': 'application/json',
            'x-goog-api-key': apiKey
          },
          body: JSON.stringify({
            contents: [{ role: 'user', parts }],
            generationConfig: {
              temperature: 0.35,
              responseMimeType: 'application/json'
            }
          })
        });

        const payload = await response.json().catch(() => null);

        if (!response.ok) {
          const msg = payload?.error?.message || `Erro HTTP ${response.status} na API Gemini`;
          ultimoErro = new Error(
            response.status === 503 || /high demand/i.test(msg)
              ? 'Os servidores da IA (Gemini) estão temporariamente com alta demanda. Aguarde alguns segundos e tente gerar novamente.'
              : msg
          );
          ultimoErro.statusCode = response.status === 404 ? 502 : response.status;
          if (response.status === 404 || response.status === 503 || response.status === 429) {
            continue;
          }
          throw ultimoErro;
        }

        const rawText = payload?.candidates?.[0]?.content?.parts
          ?.map((p) => p.text || '')
          .join('')
          .trim();

        if (!rawText) {
          ultimoErro = new Error('A IA não retornou resposta. Tente novamente.');
          ultimoErro.statusCode = 422;
          continue;
        }

        const startIdx = rawText.indexOf('{');
        const endIdx = rawText.lastIndexOf('}');
        const jsonTexto = startIdx >= 0 && endIdx > startIdx
          ? rawText.slice(startIdx, endIdx + 1)
          : rawText.replace(/^```json\s*/i, '').replace(/^```\s*/i, '').replace(/\s*```$/, '').trim();

        const parsed = JSON.parse(jsonTexto);
        const questoes = validarENormalizarQuestoes(parsed, nf, na);

        if (!questoes) {
          ultimoErro = new Error('A IA devolveu uma prova incompleta. Tente gerar novamente.');
          ultimoErro.statusCode = 422;
          continue;
        }

        return { questoes, modelo };
      } finally {
        clearTimeout(timeout);
      }
    }

    if (rodada === 0) {
      await new Promise((r) => setTimeout(r, 1800));
    }
  }

  throw ultimoErro || new Error('Falha ao gerar avaliação com IA.');
}

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Método não permitido.' });
  }

  try {
    const body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body || {});
    const apiKey = process.env.GEMINI_API_KEY || process.env.VITE_GEMINI_API_KEY || '';
    const resultado = await gerarAvaliacaoComGemini({
      texto: body?.texto || '',
      pdfBase64: body?.pdfBase64 || '',
      fechadas: body?.fechadas,
      abertas: body?.abertas,
      nivel: body?.nivel || 'médio',
      ano: body?.ano || '',
      disciplina: body?.disciplina || '',
      instrucoes: body?.instrucoes || '',
      apiKey
    });
    return res.status(200).json(resultado);
  } catch (err) {
    const status = err?.statusCode && err.statusCode >= 400 && err.statusCode < 600 ? err.statusCode : 500;
    return res.status(status).json({ error: err?.message || 'Erro ao gerar avaliação com IA.' });
  }
}
