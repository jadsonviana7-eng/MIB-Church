import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { lerCupomComGemini } from './api/ler-cupom-ia.js'
import { processarAvaliacaoComGemini } from './api/corrigir-avaliacao-ia.js'
import { gerarAvaliacaoComGemini } from './api/gerar-avaliacao-ia.js'
import { executarRequisicaoAgente } from './api/agente.js'

function sefazDevProxyPlugin(mode = 'development') {
  return {
    name: 'sefaz-dev-proxy',
    configureServer(server) {
      server.middlewares.use('/api/gerar-avaliacao-ia', async (req, res) => {
        res.setHeader('Access-Control-Allow-Origin', '*');
        res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
        res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

        if (req.method === 'OPTIONS') {
          res.statusCode = 200;
          res.end();
          return;
        }

        if (req.method !== 'POST') {
          res.statusCode = 405;
          res.setHeader('Content-Type', 'application/json');
          res.end(JSON.stringify({ error: 'Método não permitido.' }));
          return;
        }

        try {
          const chunks = [];
          for await (const chunk of req) chunks.push(chunk);
          const body = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}');
          const envAtual = loadEnv(mode, process.cwd(), '');
          const apiKey = (envAtual.GEMINI_API_KEY || envAtual.VITE_GEMINI_API_KEY || process.env.GEMINI_API_KEY || '').trim();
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
          res.statusCode = 200;
          res.setHeader('Content-Type', 'application/json');
          res.end(JSON.stringify(resultado));
        } catch (err) {
          const status = err?.statusCode && err.statusCode >= 400 && err.statusCode < 600 ? err.statusCode : 500;
          res.statusCode = status;
          res.setHeader('Content-Type', 'application/json');
          res.end(JSON.stringify({ error: err?.message || 'Erro ao gerar avaliação com IA.' }));
        }
      });

      server.middlewares.use('/api/corrigir-avaliacao-ia', async (req, res) => {
        res.setHeader('Access-Control-Allow-Origin', '*');
        res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
        res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

        if (req.method === 'OPTIONS') {
          res.statusCode = 200;
          res.end();
          return;
        }

        if (req.method !== 'POST') {
          res.statusCode = 405;
          res.setHeader('Content-Type', 'application/json');
          res.end(JSON.stringify({ error: 'Método não permitido.' }));
          return;
        }

        try {
          const chunks = [];
          for await (const chunk of req) chunks.push(chunk);
          const body = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}');
          const envAtual = loadEnv(mode, process.cwd(), '');
          const apiKey = (envAtual.GEMINI_API_KEY || envAtual.VITE_GEMINI_API_KEY || process.env.GEMINI_API_KEY || '').trim();
          const resultado = await processarAvaliacaoComGemini({
            modo: body?.modo || 'corrigir_cartao',
            fileBase64: body?.fileBase64,
            mimeType: body?.mimeType || 'image/jpeg',
            gabarito: Array.isArray(body?.gabarito) ? body.gabarito : [],
            apiKey
          });
          res.statusCode = 200;
          res.setHeader('Content-Type', 'application/json');
          res.end(JSON.stringify(resultado));
        } catch (err) {
          const status = err?.statusCode && err.statusCode >= 400 && err.statusCode < 600 ? err.statusCode : 500;
          res.statusCode = status;
          res.setHeader('Content-Type', 'application/json');
          res.end(JSON.stringify({ error: err?.message || 'Erro ao processar avaliação com IA.' }));
        }
      });

      server.middlewares.use('/api/ler-cupom-ia', async (req, res) => {
        res.setHeader('Access-Control-Allow-Origin', '*');
        res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
        res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

        if (req.method === 'OPTIONS') {
          res.statusCode = 200;
          res.end();
          return;
        }

        if (req.method !== 'POST') {
          res.statusCode = 405;
          res.setHeader('Content-Type', 'application/json');
          res.end(JSON.stringify({ error: 'Método não permitido.' }));
          return;
        }

        try {
          const chunks = [];
          for await (const chunk of req) chunks.push(chunk);
          const body = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}');
          const envAtual = loadEnv(mode, process.cwd(), '');
          const apiKey = (envAtual.GEMINI_API_KEY || envAtual.VITE_GEMINI_API_KEY || process.env.GEMINI_API_KEY || '').trim();
          const resultado = await lerCupomComGemini({
            imageBase64: body?.imageBase64,
            mimeType: body?.mimeType || 'image/jpeg',
            apiKey
          });
          res.statusCode = 200;
          res.setHeader('Content-Type', 'application/json');
          res.end(JSON.stringify(resultado));
        } catch (err) {
          const status = err?.statusCode && err.statusCode >= 400 && err.statusCode < 600 ? err.statusCode : 500;
          res.statusCode = status;
          res.setHeader('Content-Type', 'application/json');
          res.end(JSON.stringify({ error: err?.message || 'Erro ao analisar foto do cupom.' }));
        }
      });

      server.middlewares.use('/api/consultar-nfce', async (req, res) => {
        res.setHeader('Access-Control-Allow-Origin', '*');
        res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
        res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

        if (req.method === 'OPTIONS') {
          res.statusCode = 200;
          res.end();
          return;
        }

        if (req.method !== 'POST') {
          res.statusCode = 405;
          res.setHeader('Content-Type', 'application/json');
          res.end(JSON.stringify({ error: 'Método não permitido.' }));
          return;
        }

        try {
          const chunks = [];
          for await (const chunk of req) chunks.push(chunk);
          const body = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}');
          let url = String(body?.url || '').trim();
          const chave = String(body?.chave || '').trim();

          if (!url && chave) {
            url = `http://nfce.sefaz.pe.gov.br/nfce-web/consultarNFCe?p=${chave}|2|1`;
          }

          url = url.replace(/%7C/gi, '|');

          const parsed = new URL(url);
          const host = parsed.hostname.toLowerCase();
          const isSefaz =
            host.endsWith('.gov.br') &&
            (host.includes('sefaz') || host.includes('fazenda') || host.includes('nfce') || host.includes('nfe') || host.includes('sefa'));

          if (!isSefaz) {
            res.statusCode = 400;
            res.setHeader('Content-Type', 'application/json');
            res.end(JSON.stringify({ error: 'Domínio não permitido.' }));
            return;
          }

          const response = await fetch(url, {
            headers: {
              'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
              Accept: 'application/xml, text/xml, text/html, */*'
            }
          });
          const xml = await response.text();
          res.statusCode = response.ok ? 200 : response.status;
          res.setHeader('Content-Type', 'application/json');
          res.end(JSON.stringify({ xml }));
        } catch (err) {
          res.statusCode = 500;
          res.setHeader('Content-Type', 'application/json');
          res.end(JSON.stringify({ error: err?.message || 'Erro ao consultar SEFAZ.' }));
        }
      });

      server.middlewares.use('/api/agente', async (req, res) => {
        res.setHeader('Access-Control-Allow-Origin', '*');
        res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
        res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, x-api-key, x-whatsapp-sender, x-sender-phone');

        if (req.method === 'OPTIONS') {
          res.statusCode = 200;
          res.end();
          return;
        }

        try {
          const urlObj = new URL(req.url || '/', 'http://localhost');
          const query = Object.fromEntries(urlObj.searchParams.entries());
          let body = {};
          if (req.method !== 'GET' && req.method !== 'HEAD') {
            const chunks = [];
            for await (const chunk of req) chunks.push(chunk);
            const raw = Buffer.concat(chunks).toString('utf8');
            if (raw) body = JSON.parse(raw);
          }

          const envAtual = loadEnv(mode, process.cwd(), '');
          const resultado = await executarRequisicaoAgente({
            method: req.method,
            query,
            headers: req.headers || {},
            body,
            env: { ...process.env, ...envAtual },
            ip: req.socket?.remoteAddress || ''
          });

          res.statusCode = resultado.status;
          res.setHeader('Content-Type', 'application/json');
          res.end(JSON.stringify(resultado.data));
        } catch (err) {
          res.statusCode = 500;
          res.setHeader('Content-Type', 'application/json');
          res.end(JSON.stringify({ ok: false, error: err?.message || 'Erro interno no proxy /api/agente.' }));
        }
      });
    }
  };
}

export default defineConfig(({ mode }) => {
  return {
    plugins: [
      react(),
      tailwindcss(),
      sefazDevProxyPlugin(mode),
    ],
  };
})
