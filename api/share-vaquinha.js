function escapeHtml(str = '') {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function formatBRL(v) {
  return Number(v || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

export default async function handler(req, res) {
  const slug = String(req.query?.slug || '').trim();
  const proto = req.headers['x-forwarded-proto'] || 'https';
  const host = req.headers['x-forwarded-host'] || req.headers.host || 'localhost';
  const origin = `${proto}://${host}`;
  const destino = slug
    ? `${origin}/vaquinha?slug=${encodeURIComponent(slug)}`
    : `${origin}/doar-social`;

  let titulo = 'MIB Social — Vaquinha & Ação Social';
  let descricao = 'Apoie esta causa solidária da MIB Church via PIX com 100% de transparência e zero taxas.';
  let imagem = `${origin}/pwa-512x512.png`;

  try {
    const supabaseUrl = process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL || '';
    const supabaseKey = process.env.VITE_SUPABASE_ANON_KEY || process.env.SUPABASE_ANON_KEY || '';

    if (slug && supabaseUrl && supabaseKey) {
      const apiUrl = `${supabaseUrl.replace(/\/$/, '')}/rest/v1/social_vaquinhas?slug=eq.${encodeURIComponent(slug)}&visibilidade_publica=eq.true&select=titulo,resumo,meta_valor,valor_arrecadado,imagem_capa,urgencia&limit=1`;
      const resp = await fetch(apiUrl, {
        headers: {
          apikey: supabaseKey,
          Authorization: `Bearer ${supabaseKey}`,
          Accept: 'application/json'
        }
      });
      if (resp.ok) {
        const rows = await resp.json();
        const v = Array.isArray(rows) ? rows[0] : null;
        if (v) {
          const pct = Number(v.meta_valor) > 0
            ? Math.min(100, Math.round((Number(v.valor_arrecadado || 0) / Number(v.meta_valor)) * 100))
            : 0;
          const prefixo = v.urgencia === 'emergencia' ? '🚨 EMERGÊNCIA: ' : '❤️ ';
          titulo = `${prefixo}${v.titulo} — MIB Social`;
          descricao = `${v.resumo ? v.resumo + ' • ' : ''}Arrecadado: ${formatBRL(v.valor_arrecadado)} de ${formatBRL(v.meta_valor)} (${pct}%). Apoie via PIX!`;
          if (v.imagem_capa && /^https?:\/\//i.test(v.imagem_capa)) {
            imagem = v.imagem_capa;
          }
        }
      }
    }
  } catch (err) {
    console.warn('OG vaquinha fallback:', err?.message);
  }

  const html = `<!doctype html>
<html lang="pt-BR">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${escapeHtml(titulo)}</title>
  <meta name="description" content="${escapeHtml(descricao)}" />

  <!-- Open Graph (WhatsApp, Facebook, LinkedIn) -->
  <meta property="og:type" content="website" />
  <meta property="og:site_name" content="MIB Church • Ação Social" />
  <meta property="og:title" content="${escapeHtml(titulo)}" />
  <meta property="og:description" content="${escapeHtml(descricao)}" />
  <meta property="og:image" content="${escapeHtml(imagem)}" />
  <meta property="og:url" content="${escapeHtml(destino)}" />

  <!-- Twitter / X -->
  <meta name="twitter:card" content="summary_large_image" />
  <meta name="twitter:title" content="${escapeHtml(titulo)}" />
  <meta name="twitter:description" content="${escapeHtml(descricao)}" />
  <meta name="twitter:image" content="${escapeHtml(imagem)}" />

  <meta http-equiv="refresh" content="0;url=${escapeHtml(destino)}" />
  <script>window.location.replace(${JSON.stringify(destino)});</script>
</head>
<body style="font-family:system-ui,sans-serif;display:flex;align-items:center;justify-content:center;min-height:100vh;background:#0b1329;color:#fff;margin:0;padding:24px;text-align:center;">
  <div>
    <p style="font-weight:700;font-size:16px;margin-bottom:8px;">${escapeHtml(titulo)}</p>
    <p style="font-size:13px;opacity:0.8;">Redirecionando para a página da vaquinha...</p>
    <a href="${escapeHtml(destino)}" style="display:inline-block;margin-top:16px;padding:10px 18px;border-radius:12px;background:#10b981;color:#fff;text-decoration:none;font-weight:700;font-size:13px;">Abrir Vaquinha</a>
  </div>
</body>
</html>`;

  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.setHeader('Cache-Control', 'public, s-maxage=60, stale-while-revalidate=300');
  return res.status(200).send(html);
}
