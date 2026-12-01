function escapeHtml(str = '') {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export default async function handler(req, res) {
  const proto = req.headers['x-forwarded-proto'] || 'https';
  const host = req.headers['x-forwarded-host'] || req.headers.host || 'localhost';
  const origin = `${proto}://${host}`;
  const destino = `${origin}/doar-social`;

  const titulo = '❤️ MIB Social — Juntos podemos transformar vidas na nossa cidade';
  let descricao = 'Apoie vaquinhas emergenciais via PIX com transparência total ou doe alimentos, roupas, agasalhos e medicamentos para famílias assistidas.';
  const imagem = `${origin}/og-doar-social.jpg`;

  try {
    const supabaseUrl = process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL || '';
    const supabaseKey = process.env.VITE_SUPABASE_ANON_KEY || process.env.SUPABASE_ANON_KEY || '';

    if (supabaseUrl && supabaseKey) {
      const headers = {
        apikey: supabaseKey,
        Authorization: `Bearer ${supabaseKey}`,
        Accept: 'application/json'
      };
      const base = supabaseUrl.replace(/\/$/, '');
      const resVaq = await fetch(
        `${base}/rest/v1/social_vaquinhas?visibilidade_publica=eq.true&status=eq.ativa&select=id,titulo`,
        { headers }
      );
      if (resVaq.ok) {
        const vaqs = await resVaq.json();
        if (Array.isArray(vaqs) && vaqs.length > 0) {
          descricao = `${vaqs.length} campanha(s) solidária(s) ativa(s)! Apoie via PIX ou registre doações de alimentos, roupas e medicamentos no portal oficial MIB Social.`;
        }
      }
    }
  } catch (err) {
    console.warn('OG doar-social fallback:', err?.message);
  }

  const html = `<!doctype html>
<html lang="pt-BR">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${escapeHtml(titulo)}</title>
  <meta name="description" content="${escapeHtml(descricao)}" />

  <!-- Open Graph (WhatsApp, Facebook, Telegram, LinkedIn) -->
  <meta property="og:type" content="website" />
  <meta property="og:site_name" content="MIB Church • Ação Social" />
  <meta property="og:title" content="${escapeHtml(titulo)}" />
  <meta property="og:description" content="${escapeHtml(descricao)}" />
  <meta property="og:image" content="${escapeHtml(imagem)}" />
  <meta property="og:image:type" content="image/jpeg" />
  <meta property="og:image:width" content="1200" />
  <meta property="og:image:height" content="630" />
  <meta property="og:url" content="${escapeHtml(destino)}" />

  <!-- Twitter / X -->
  <meta name="twitter:card" content="summary_large_image" />
  <meta name="twitter:title" content="${escapeHtml(titulo)}" />
  <meta name="twitter:description" content="${escapeHtml(descricao)}" />
  <meta name="twitter:image" content="${escapeHtml(imagem)}" />

  <script>window.location.replace(${JSON.stringify(destino)});</script>
</head>
<body style="font-family:system-ui,sans-serif;display:flex;align-items:center;justify-content:center;min-height:100vh;background:#0b1329;color:#fff;margin:0;padding:24px;text-align:center;">
  <div>
    <p style="font-weight:800;font-size:17px;margin-bottom:8px;">${escapeHtml(titulo)}</p>
    <p style="font-size:13px;opacity:0.85;max-width:420px;">${escapeHtml(descricao)}</p>
    <a href="${escapeHtml(destino)}" style="display:inline-block;margin-top:18px;padding:12px 20px;border-radius:12px;background:#10b981;color:#fff;text-decoration:none;font-weight:800;font-size:13px;">Abrir Portal MIB Social</a>
  </div>
</body>
</html>`;

  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.setHeader('Cache-Control', 'public, s-maxage=60, stale-while-revalidate=300');
  return res.status(200).send(html);
}
