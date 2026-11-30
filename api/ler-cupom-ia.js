const PROMPT_CUPOM_FISCAL = `Você é um extrator preciso de dados de cupons fiscais brasileiros (NFC-e, DANFE NFC-e, Cupom em Contingência, SAT, NF-e).
Analise a imagem do cupom fiscal enviada e retorne APENAS um objeto JSON válido com a seguinte estrutura exata:

{
  "emitente": "Nome do estabelecimento (ex: ATACADAO S.A.)",
  "cnpj": "14 dígitos do CNPJ apenas números, ou string vazia se ilegível",
  "data": "Data de emissão no formato YYYY-MM-DD (se ilegível, string vazia)",
  "numeroNota": "Número da NFC-e/nota apenas números, ou string vazia",
  "chaveAcesso": "44 dígitos da chave de acesso sem espaços, ou string vazia se ilegível",
  "valorTotal": 0.00,
  "descontoTotal": 0.00,
  "itens": [
    {
      "descricao": "Nome do produto (ex: DESINF. DRAGAO FLORAL 1X5L)",
      "quantidade": 1,
      "unidade": "UN",
      "valorUnitario": 0.00,
      "desconto": 0.00,
      "valorTotal": 0.00
    }
  ]
}

REGRAS OBRIGATÓRIAS:
1. Extraia TODOS os produtos listados no cupom, na ordem em que aparecem.
2. Atenção a linhas de desconto logo abaixo de um produto (ex: "desconto sobre item 3,00" ou "DESC. ITEM -1,60"): NÃO crie um item separado para o desconto! Aplique esse valor no campo "desconto" do item IMEDIATAMENTE ANTERIOR e calcule o "valorTotal" daquele item como o valor líquido (quantidade * valorUnitario - desconto).
3. Se o cupom mostrar o valor bruto na coluna "Vl Total" e um "desconto sobre item" na linha seguinte, o campo "valorTotal" do item no JSON deve ser o valor LÍQUIDO (bruto menos o desconto).
4. Todos os valores numéricos (quantidade, valorUnitario, desconto, valorTotal, descontoTotal) devem ser números JSON com ponto decimal (ex: 16.90, nunca string "16,90").
5. Se a quantidade for decimal (ex: 0.450 KG), preserve o decimal (0.45) e unidade "KG".
6. Ignore linhas de cabeçalho, rodapé, tributos, forma de pagamento, troco e propagandas.
7. Retorne SOMENTE o JSON puro, sem markdown e sem explicações.`;

function toNumber(val, fallback = 0) {
  if (typeof val === 'number' && Number.isFinite(val)) return val;
  if (typeof val === 'string') {
    const cleaned = val.replace(/[^\d.,-]/g, '').replace(',', '.');
    const n = parseFloat(cleaned);
    if (Number.isFinite(n)) return n;
  }
  return fallback;
}

function normalizarNotaIA(raw) {
  const itensBrutos = Array.isArray(raw?.itens) ? raw.itens : [];
  const itens = itensBrutos
    .map((item, idx) => {
      const descricao = String(item?.descricao || '').trim();
      if (!descricao) return null;

      const quantidade = toNumber(item?.quantidade, 1) || 1;
      const desconto = Math.max(0, toNumber(item?.desconto, 0));
      let valorUnitario = Math.max(0, toNumber(item?.valorUnitario, 0));
      let valorTotal = Math.max(0, toNumber(item?.valorTotal, 0));

      const bruto = Math.round(quantidade * valorUnitario * 100) / 100;
      const liquidoCalc = Math.max(0, Math.round((bruto - desconto) * 100) / 100);

      if (valorTotal === 0 && bruto > 0) {
        valorTotal = liquidoCalc;
      } else if (desconto > 0 && Math.abs(valorTotal - bruto) < 0.02) {
        // Caso a IA tenha retornado o bruto no valorTotal mesmo informando desconto
        valorTotal = liquidoCalc;
      }

      if (valorUnitario === 0 && valorTotal > 0 && quantidade > 0) {
        valorUnitario = Math.round(((valorTotal + desconto) / quantidade) * 100) / 100;
      }

      return {
        codigo: String(item?.codigo || idx + 1),
        descricao,
        quantidade,
        unidade: String(item?.unidade || 'UN').trim().toUpperCase().slice(0, 6) || 'UN',
        valorUnitario: Math.round(valorUnitario * 100) / 100,
        desconto: Math.round(desconto * 100) / 100,
        valorTotal: Math.round(valorTotal * 100) / 100
      };
    })
    .filter(Boolean);

  const somaItens = Math.round(itens.reduce((acc, i) => acc + i.valorTotal, 0) * 100) / 100;
  const somaDescontos = Math.round(itens.reduce((acc, i) => acc + i.desconto, 0) * 100) / 100;

  const valorTotal = toNumber(raw?.valorTotal, 0) || somaItens;
  const descontoTotal = toNumber(raw?.descontoTotal, 0) || somaDescontos;

  const cnpjLimpo = String(raw?.cnpj || '').replace(/\D/g, '').slice(0, 14);
  const chaveLimpa = String(raw?.chaveAcesso || '').replace(/\D/g, '');
  const chaveAcesso = chaveLimpa.length === 44 ? chaveLimpa : '';

  let data = String(raw?.data || '').trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(data)) {
    const matchBr = data.match(/(\d{2})\/(\d{2})\/(20\d{2})/);
    data = matchBr ? `${matchBr[3]}-${matchBr[2]}-${matchBr[1]}` : '';
  }

  return {
    emitente: String(raw?.emitente || '').trim() || 'Estabelecimento',
    cnpj: cnpjLimpo,
    data,
    numeroNota: String(raw?.numeroNota || '').replace(/\D/g, ''),
    chaveAcesso,
    valorTotal: Math.round(valorTotal * 100) / 100,
    descontoTotal: Math.round(descontoTotal * 100) / 100,
    itens
  };
}

export async function lerCupomComGemini({ imageBase64, mimeType = 'image/jpeg', apiKey }) {
  if (!apiKey) {
    const err = new Error(
      'Chave GEMINI_API_KEY não configurada no servidor. Adicione GEMINI_API_KEY no arquivo .env (local) ou nas Variáveis de Ambiente da Vercel.'
    );
    err.statusCode = 503;
    throw err;
  }

  const base64Limpo = String(imageBase64 || '').replace(/^data:[^;]+;base64,/, '').trim();
  if (!base64Limpo) {
    const err = new Error('Imagem do cupom não informada.');
    err.statusCode = 400;
    throw err;
  }

  const modelos = ['gemini-3.8-flash', 'gemini-3.5-flash-lite', 'gemini-2.5-flash'];
  let ultimoErro = null;

  for (const modelo of modelos) {
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${modelo}:generateContent`;
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 30000);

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
                { text: PROMPT_CUPOM_FISCAL },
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
            temperature: 0.1,
            responseMimeType: 'application/json'
          }
        })
      });

      const payload = await response.json().catch(() => null);

      if (!response.ok) {
        const msg = payload?.error?.message || `Erro HTTP ${response.status} na API Gemini`;
        ultimoErro = new Error(msg);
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
        ultimoErro = new Error('A IA não retornou dados legíveis para esta imagem. Tente uma foto mais nítida e bem iluminada.');
        ultimoErro.statusCode = 422;
        continue;
      }

      const jsonTexto = texto
        .replace(/^```json\s*/i, '')
        .replace(/^```\s*/i, '')
        .replace(/\s*```$/, '')
        .trim();

      const parsed = JSON.parse(jsonTexto);
      const nota = normalizarNotaIA(parsed);

      if (!nota.itens.length) {
        const err = new Error('Não foi possível identificar os itens do cupom nesta foto. Tente enquadrar melhor a lista de produtos.');
        err.statusCode = 422;
        throw err;
      }

      return { nota, modelo };
    } finally {
      clearTimeout(timeout);
    }
  }

  throw ultimoErro || new Error('Falha ao processar a foto do cupom com IA.');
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
    const resultado = await lerCupomComGemini({
      imageBase64: body?.imageBase64,
      mimeType: body?.mimeType || 'image/jpeg',
      apiKey
    });
    return res.status(200).json(resultado);
  } catch (err) {
    const status = err?.statusCode && err.statusCode >= 400 && err.statusCode < 600 ? err.statusCode : 500;
    return res.status(status).json({ error: err?.message || 'Erro ao analisar foto do cupom.' });
  }
}
