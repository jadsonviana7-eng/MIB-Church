const PROMPT_EXTRAIR_GABARITO = `Você é um extrator preciso de gabaritos de provas escolares em português.
Analise o documento/imagem do gabarito do professor enviado e retorne APENAS um JSON válido com a estrutura exata abaixo:

{
  "titulo": "Título da avaliação (ex: II Avaliação do Módulo I)",
  "valorPadrao": 0.4,
  "questoes": [
    {
      "numero": 1,
      "tipo": "objetiva",
      "gabarito": "B",
      "peso": 0.4,
      "referencia": "Texto curto da resposta correta"
    },
    {
      "numero": 7,
      "tipo": "discursiva",
      "gabarito": "",
      "peso": 0.4,
      "referencia": "Resposta esperada completa para o professor conferir"
    }
  ]
}

REGRAS OBRIGATÓRIAS:
1. Extraia TODAS as questões em ordem numérica crescente (1, 2, 3, ...).
2. Se a questão tiver alternativa de múltipla escolha (ex: "1. b) ...", "10. c) ..."), defina "tipo": "objetiva" e "gabarito" com APENAS a letra maiúscula ("A", "B", "C", "D" ou "E"). Coloque o texto da alternativa em "referencia".
3. Se a questão NÃO tiver letra de alternativa (for resposta aberta/dissertativa), defina "tipo": "discursiva", "gabarito": "" e coloque a resposta esperada completa em "referencia".
4. Se o documento informar o valor por questão (ex: "0,4 ponto por questão"), use esse número decimal em "valorPadrao" e em "peso" de cada questão. Se não informar, calcule 10 / total_questoes arredondado para 2 casas.
5. Todos os números devem ser números JSON com ponto decimal (ex: 0.4).
6. Retorne SOMENTE o JSON puro, sem markdown e sem explicações.`;

function montarPromptCorrigirCartao(gabarito = []) {
  const objetivas = gabarito
    .filter((q) => q.tipo === 'objetiva')
    .map((q) => Number(q.numero))
    .filter((n) => Number.isFinite(n))
    .sort((a, b) => a - b);

  const discursivas = gabarito
    .filter((q) => q.tipo === 'discursiva')
    .map((q) => Number(q.numero))
    .filter((n) => Number.isFinite(n))
    .sort((a, b) => a - b);

  const listaObjTexto = objetivas.length > 0
    ? `As questões OBJETIVAS deste cartão são EXATAMENTE os números: ${objetivas.join(', ')}.`
    : 'Identifique todas as questões objetivas numeradas visíveis no cartão.';

  const listaDiscTexto = discursivas.length > 0
    ? `As questões ${discursivas.join(', ')} são DISCURSIVAS (responder no caderno) e NÃO possuem quadradinhos de alternativas — ignore-as na leitura de marcações.`
    : '';

  return `Você é um leitor óptico (OMR) especialista em cartões de respostas preenchidos à mão por alunos.
Analise cuidadosamente a foto/imagem do CARTÃO DE RESPOSTAS enviado e retorne APENAS um JSON válido com a estrutura exata abaixo:

{
  "nomeAluno": "Nome manuscrito do aluno no campo Nome (ou string vazia se ilegível/em branco)",
  "dataProva": "Data escrita no campo Data no formato DD/MM/AAAA (ou string vazia)",
  "respostas": [
    {
      "numero": 1,
      "marcada": "B",
      "status": "ok",
      "confianca": "alta"
    }
  ]
}

CONTEXTO DO CARTÃO:
- ${listaObjTexto}
- ${listaDiscTexto}
- Em cada questão objetiva há opções em quadradinhos ou bolinhas (A, B, C, D ou E).
- O aluno deve preencher/pintar/marcar UMA única opção por questão (geralmente pintando o quadrado de preto/azul, ou fazendo um X / risco forte dentro dele).

REGRAS OBRIGATÓRIAS DE LEITURA:
1. Retorne um objeto em "respostas" para CADA questão objetiva listada acima, na ordem crescente.
2. Analise linha por linha com máxima atenção para NÃO trocar colunas (A é a 1ª opção, B é a 2ª, C é a 3ª, D é a 4ª, E é a 5ª) e NÃO desalinhar os números das questões entre a coluna da esquerda e a coluna da direita.
3. Para cada questão objetiva:
   - Se exatamente UMA alternativa estiver preenchida/marcada claramente: "marcada": "A" (ou B/C/D/E), "status": "ok".
   - Se NENHUMA alternativa estiver marcada: "marcada": "", "status": "branco".
   - Se DUAS ou mais alternativas estiverem marcadas ou houver rasura forte anulando a questão: "marcada": "A,C" (as letras marcadas separadas por vírgula), "status": "dupla".
   - Se a marcação estiver muito fraca, borrada ou ambígua: coloque a letra mais provável em "marcada" e defina "status": "duvida" e "confianca": "baixa".
4. "confianca" deve ser "alta", "media" ou "baixa".
5. Retorne SOMENTE o JSON puro, sem markdown e sem explicações.`;
}

function toNumber(val, fallback = 0) {
  if (typeof val === 'number' && Number.isFinite(val)) return val;
  if (typeof val === 'string') {
    const cleaned = val.replace(/[^\d.,-]/g, '').replace(',', '.');
    const n = parseFloat(cleaned);
    if (Number.isFinite(n)) return n;
  }
  return fallback;
}

function normalizarGabaritoIA(raw) {
  const lista = Array.isArray(raw?.questoes) ? raw.questoes : [];
  const total = lista.length || 1;
  const valorPadraoRaw = toNumber(raw?.valorPadrao, 0);
  const valorPadrao = valorPadraoRaw > 0
    ? Math.round(valorPadraoRaw * 100) / 100
    : Math.round((10 / total) * 100) / 100;

  const questoes = lista
    .map((q, idx) => {
      const numero = Math.max(1, Math.round(toNumber(q?.numero, idx + 1)));
      const letraLimpa = String(q?.gabarito || '').trim().toUpperCase().replace(/[^A-E]/g, '').slice(0, 1);
      const tipoInformado = String(q?.tipo || '').trim().toLowerCase();
      const tipo = tipoInformado === 'discursiva' || (!letraLimpa && tipoInformado !== 'objetiva')
        ? 'discursiva'
        : 'objetiva';
      const pesoRaw = toNumber(q?.peso, valorPadrao);
      const peso = pesoRaw > 0 ? Math.round(pesoRaw * 100) / 100 : valorPadrao;

      return {
        numero,
        tipo,
        gabarito: tipo === 'objetiva' ? (letraLimpa || 'A') : '',
        peso,
        referencia: String(q?.referencia || '').trim()
      };
    })
    .sort((a, b) => a.numero - b.numero);

  return {
    titulo: String(raw?.titulo || '').trim(),
    valorPadrao,
    questoes
  };
}

function normalizarLeituraCartaoIA(raw, gabarito = []) {
  const mapaRespostas = new Map();
  const lista = Array.isArray(raw?.respostas) ? raw.respostas : [];

  for (const r of lista) {
    const numero = Math.round(toNumber(r?.numero, 0));
    if (numero <= 0) continue;

    const statusRaw = String(r?.status || 'ok').trim().toLowerCase();
    const marcadaRaw = String(r?.marcada || '').trim().toUpperCase();
    const letras = marcadaRaw.match(/[A-E]/g) || [];

    let status = ['ok', 'branco', 'dupla', 'duvida'].includes(statusRaw) ? statusRaw : 'ok';
    let marcada = '';

    if (letras.length === 0) {
      status = status === 'duvida' ? 'duvida' : 'branco';
      marcada = '';
    } else if (letras.length > 1 || status === 'dupla') {
      status = 'dupla';
      marcada = [...new Set(letras)].join(',');
    } else {
      marcada = letras[0];
      if (status === 'branco') status = 'ok';
    }

    const confiancaRaw = String(r?.confianca || 'alta').trim().toLowerCase();
    const confianca = ['alta', 'media', 'baixa'].includes(confiancaRaw) ? confiancaRaw : 'media';

    mapaRespostas.set(numero, { numero, marcada, status, confianca });
  }

  const objetivas = gabarito
    .filter((q) => q.tipo === 'objetiva')
    .map((q) => Number(q.numero))
    .filter((n) => Number.isFinite(n))
    .sort((a, b) => a - b);

  const respostas = objetivas.length > 0
    ? objetivas.map((num) => mapaRespostas.get(num) || { numero: num, marcada: '', status: 'branco', confianca: 'baixa' })
    : Array.from(mapaRespostas.values()).sort((a, b) => a.numero - b.numero);

  return {
    nomeAluno: String(raw?.nomeAluno || '').trim(),
    dataProva: String(raw?.dataProva || '').trim(),
    respostas
  };
}

export async function processarAvaliacaoComGemini({
  modo,
  fileBase64,
  mimeType = 'image/jpeg',
  gabarito = [],
  apiKey
}) {
  if (!apiKey) {
    const err = new Error(
      'Chave GEMINI_API_KEY não configurada no servidor. Adicione GEMINI_API_KEY no arquivo .env (local) ou nas Variáveis de Ambiente da Vercel.'
    );
    err.statusCode = 503;
    throw err;
  }

  const base64Limpo = String(fileBase64 || '').replace(/^data:[^;]+;base64,/, '').trim();
  if (!base64Limpo) {
    const err = new Error('Arquivo ou foto não informado.');
    err.statusCode = 400;
    throw err;
  }

  const prompt = modo === 'extrair_gabarito'
    ? PROMPT_EXTRAIR_GABARITO
    : montarPromptCorrigirCartao(gabarito);

  const modelos = ['gemini-3.5-flash-lite', 'gemini-3.8-flash', 'gemini-3.5-flash', 'gemini-3.0-flash'];
  let ultimoErro = null;

  for (let rodada = 0; rodada < 2; rodada++) {
    for (const modelo of modelos) {
      const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${modelo}:generateContent`;
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 45000);

      try {
        const response = await fetch(endpoint, {
          method: 'POST',
          signal: controller.signal,
          headers: {
            'Content-Type': 'application/json',
            'x-goog-api-key': apiKey
          },
          body: JSON.stringify({
            contents: [
              {
                role: 'user',
                parts: [
                  { text: prompt },
                  {
                    inlineData: {
                      mimeType: mimeType || 'image/jpeg',
                      data: base64Limpo
                    }
                  }
                ]
              }
            ],
            generationConfig: {
              temperature: 0.05,
              responseMimeType: 'application/json'
            }
          })
        });

        const payload = await response.json().catch(() => null);

        if (!response.ok) {
          const msg = payload?.error?.message || `Erro HTTP ${response.status} na API Gemini`;
          ultimoErro = new Error(
            response.status === 503 || /high demand/i.test(msg)
              ? 'Os servidores da IA (Gemini) estão temporariamente com alta demanda. Aguarde alguns segundos e tente novamente.'
              : msg
          );
          ultimoErro.statusCode = response.status === 404 ? 502 : response.status;
          if (response.status === 404 || response.status === 503 || response.status === 429) {
            continue;
          }
          throw ultimoErro;
        }

        const texto = payload?.candidates?.[0]?.content?.parts
          ?.map((p) => p.text || '')
          .join('')
          .trim();

        if (!texto) {
          ultimoErro = new Error('A IA não conseguiu ler este arquivo. Tente uma foto mais nítida e bem iluminada.');
          ultimoErro.statusCode = 422;
          continue;
        }

        const jsonTexto = texto
          .replace(/^```json\s*/i, '')
          .replace(/^```\s*/i, '')
          .replace(/\s*```$/, '')
          .trim();

        const parsed = JSON.parse(jsonTexto);

        if (modo === 'extrair_gabarito') {
          const gabaritoNormalizado = normalizarGabaritoIA(parsed);
          if (!gabaritoNormalizado.questoes.length) {
            const err = new Error('Não foi possível identificar questões no gabarito enviado.');
            err.statusCode = 422;
            throw err;
          }
          return { gabarito: gabaritoNormalizado, modelo };
        }

        const leitura = normalizarLeituraCartaoIA(parsed, gabarito);
        if (!leitura.respostas.length) {
          const err = new Error('Não foi possível ler as marcações do cartão-resposta. Tente enquadrar a folha inteira com boa luz.');
          err.statusCode = 422;
          throw err;
        }

        return { leitura, modelo };
      } finally {
        clearTimeout(timeout);
      }
    }

    if (rodada === 0) {
      await new Promise((r) => setTimeout(r, 1800));
    }
  }

  throw ultimoErro || new Error('Falha ao processar a avaliação com IA.');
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
    const resultado = await processarAvaliacaoComGemini({
      modo: body?.modo || 'corrigir_cartao',
      fileBase64: body?.fileBase64,
      mimeType: body?.mimeType || 'image/jpeg',
      gabarito: Array.isArray(body?.gabarito) ? body.gabarito : [],
      apiKey
    });
    return res.status(200).json(resultado);
  } catch (err) {
    const status = err?.statusCode && err.statusCode >= 400 && err.statusCode < 600 ? err.statusCode : 500;
    return res.status(status).json({ error: err?.message || 'Erro ao processar avaliação com IA.' });
  }
}
