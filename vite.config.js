import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

function sefazDevProxyPlugin() {
  return {
    name: 'sefaz-dev-proxy',
    configureServer(server) {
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
    }
  };
}

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    sefazDevProxyPlugin(),
  ],
})
