'use strict';

const fs = require('fs');
const path = require('path');

const root = path.resolve(__dirname, '..');
const catalogPath = path.join(root, 'products.json');
const domainPath = path.join(root, 'CNAME');
const outputDirectory = path.join(root, '_site', 'compartilhar');

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, character => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  })[character]);
}

function formatPrice(price) {
  return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(price);
}

function createSharePage(product, siteUrl) {
  const name = escapeHtml(product.name);
  const price = formatPrice(product.price);
  const description = escapeHtml(`${product.name} — ${price}. Veja esta peça artesanal da Ponto a Ponto.`);
  const imageUrl = escapeHtml(new URL(product.image, siteUrl).href);
  const shareUrl = new URL(`/compartilhar/produto-${product.id}.html`, siteUrl).href;
  const storeUrl = new URL('/', siteUrl);
  storeUrl.searchParams.set('produto', product.id);

  return `<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${name} | Ponto a Ponto</title>
  <meta name="description" content="${description}">
  <link rel="canonical" href="${escapeHtml(shareUrl)}">
  <meta property="og:url" content="${escapeHtml(shareUrl)}">
  <meta property="og:type" content="product">
  <meta property="og:site_name" content="Ponto a Ponto">
  <meta property="og:title" content="${name} | Ponto a Ponto">
  <meta property="og:description" content="${description}">
  <meta property="og:image" content="${imageUrl}">
  <meta property="og:image:secure_url" content="${imageUrl}">
  <meta property="og:image:alt" content="${name}">
  <meta name="twitter:card" content="summary_large_image">
  <meta name="twitter:title" content="${name} | Ponto a Ponto">
  <meta name="twitter:description" content="${description}">
  <meta name="twitter:image" content="${imageUrl}">
  <style>
    * { box-sizing: border-box; }
    body { margin: 0; min-height: 100vh; display: grid; place-items: center; padding: 24px; background: #ebebeb; color: #151515; font: 16px/1.5 Arial, sans-serif; }
    main { width: min(100%, 440px); overflow: hidden; border-radius: 8px; background: #fff; box-shadow: 0 8px 32px rgba(0,0,0,.1); }
    img { display: block; width: 100%; aspect-ratio: 1 / 1; object-fit: cover; background: #f5f5f5; }
    section { padding: 22px; }
    p { margin: 0; color: #666; }
    h1 { margin: 4px 0 8px; font-size: 22px; line-height: 1.3; }
    strong { display: block; margin-bottom: 18px; font-size: 20px; }
    a { display: block; padding: 12px 16px; border-radius: 6px; background: #f76700; color: #fff; font-weight: 700; text-align: center; text-decoration: none; }
  </style>
</head>
<body>
  <main>
    <img src="${imageUrl}" alt="${name}">
    <section>
      <p>PONTO A PONTO</p>
      <h1>${name}</h1>
      <strong>${escapeHtml(price)}</strong>
      <a href="${escapeHtml(storeUrl.href)}">Ver produto na loja</a>
    </section>
  </main>
  <script>window.setTimeout(() => window.location.replace('${escapeHtml(storeUrl.href)}'), 700);</script>
</body>
</html>
`;
}

const catalog = JSON.parse(fs.readFileSync(catalogPath, 'utf8'));
if (!catalog || !Array.isArray(catalog.products)) {
  throw new Error('products.json não contém uma lista de produtos válida.');
}

const domain = fs.readFileSync(domainPath, 'utf8').trim();
if (!domain) throw new Error('O arquivo CNAME está vazio; não foi possível montar os links Open Graph.');
const siteUrl = new URL(`https://${domain}/`);
const productIds = new Set();
const pages = catalog.products.map(product => {
  if (!Number.isInteger(product.id) || product.id < 1 || productIds.has(product.id)) {
    throw new Error(`ID de produto inválido ou duplicado: ${product.id}.`);
  }
  if (typeof product.name !== 'string' || !product.name.trim() || !Number.isFinite(product.price) || product.price < 0) {
    throw new Error(`Dados inválidos para o produto ${product.id}.`);
  }

  const images = Array.isArray(product.images)
    ? product.images.filter(image => typeof image === 'string' && image.trim())
    : [];
  const image = images[0] || product.img;
  if (typeof image !== 'string' || !image.trim()) {
    throw new Error(`Imagem principal ausente no produto ${product.id}.`);
  }

  const imageUrl = new URL(image, siteUrl);
  if (!['http:', 'https:'].includes(imageUrl.protocol)) {
    throw new Error(`URL de imagem inválida no produto ${product.id}.`);
  }

  productIds.add(product.id);
  return {
    filename: `produto-${product.id}.html`,
    content: createSharePage({ ...product, image: imageUrl.href }, siteUrl),
  };
});

fs.mkdirSync(outputDirectory, { recursive: true });
for (const filename of fs.readdirSync(outputDirectory)) {
  if (/^produto-\d+\.html$/.test(filename)) {
    fs.unlinkSync(path.join(outputDirectory, filename));
  }
}
pages.forEach(page => {
  fs.writeFileSync(path.join(outputDirectory, page.filename), page.content, 'utf8');
});

console.log(`Geradas ${pages.length} páginas Open Graph em ${path.relative(root, outputDirectory)}.`);
