const DRAFT_KEY = 'wanuza-catalog-draft';
const CATEGORIES = ['cozinha', 'quarto', 'casa', 'pessoal'];
const CATEGORY_NAMES = {
  cozinha: 'Cozinha',
  quarto: 'Quarto',
  casa: 'Casa',
  pessoal: 'Pessoal',
};

let catalog = null;
let editingId = null;

const form = document.getElementById('productForm');
const productList = document.getElementById('productList');
const status = document.getElementById('adminStatus');
const productFilter = document.getElementById('productFilter');

initAdmin();

async function initAdmin() {
  try {
    const publishedCatalog = await loadPublishedCatalog();
    const savedDraft = localStorage.getItem(DRAFT_KEY);
    if (savedDraft) {
      try {
        catalog = validateCatalog(JSON.parse(savedDraft));
        setStatus('Rascunho local carregado. Exporte o catálogo para publicar as alterações.', 'success');
      } catch (error) {
        catalog = publishedCatalog;
        setStatus(`O rascunho salvo está inválido e foi ignorado: ${error.message}`, 'error');
      }
    } else {
      catalog = publishedCatalog;
      setStatus('Catálogo publicado carregado. Suas alterações serão salvas como rascunho neste navegador.');
    }

    bindAdminEvents();
    renderProductList();
    resetForm();
  } catch (error) {
    setStatus(`Não foi possível carregar o catálogo: ${error.message}`, 'error');
    document.getElementById('saveProduct').disabled = true;
    document.getElementById('exportCatalog').disabled = true;
  }
}

async function loadPublishedCatalog() {
  const response = await fetch('/products.json', { cache: 'no-store' });
  if (!response.ok) throw new Error(`products.json respondeu com status ${response.status}.`);
  return validateCatalog(await response.json());
}

function validateCatalog(value) {
  if (!value || !Array.isArray(value.products) || !Array.isArray(value.featuredProductIds)) {
    throw new Error('O catálogo precisa conter produtos e produtos em destaque.');
  }

  const ids = new Set();
  const products = value.products.map(product => {
    const images = Array.isArray(product.images)
      ? product.images.filter(image => typeof image === 'string' && image.trim())
      : [];
    const imageList = images.length ? images : [product.img].filter(Boolean);

    if (!Number.isInteger(product.id) || product.id < 1 || ids.has(product.id)) {
      throw new Error(`ID de produto inválido ou duplicado: ${product.id}.`);
    }
    if (typeof product.name !== 'string' || !product.name.trim()) {
      throw new Error(`O produto ${product.id} precisa de um nome.`);
    }
    if (!Number.isFinite(product.price) || product.price < 0) {
      throw new Error(`O preço do produto ${product.id} é inválido.`);
    }
    if (!CATEGORIES.includes(product.category)) {
      throw new Error(`A categoria do produto ${product.id} é inválida.`);
    }
    if (!imageList.length) {
      throw new Error(`Adicione pelo menos uma imagem ao produto ${product.id}.`);
    }

    ids.add(product.id);
    return { ...product, name: product.name.trim(), img: imageList[0], images: imageList };
  });

  return {
    featuredProductIds: [...new Set(value.featuredProductIds.filter(id => ids.has(id)))],
    products,
  };
}

function bindAdminEvents() {
  form.addEventListener('submit', saveProduct);
  document.getElementById('cancelEdit').addEventListener('click', resetForm);
  document.getElementById('exportCatalog').addEventListener('click', exportCatalog);
  document.getElementById('discardDraft').addEventListener('click', discardDraft);
  productFilter.addEventListener('input', renderProductList);
  productList.addEventListener('click', handleProductAction);
}

function saveProduct(event) {
  event.preventDefault();
  const images = document.getElementById('productImages').value
    .split(/\r?\n/)
    .map(image => image.trim())
    .filter(Boolean);
  const name = document.getElementById('productName').value.trim();
  const price = Number(document.getElementById('productPrice').value);
  const category = document.getElementById('productCategory').value;
  const isFeatured = document.getElementById('productFeatured').checked;

  if (!name || !Number.isFinite(price) || price < 0 || !images.length || !CATEGORIES.includes(category)) {
    setStatus('Confira nome, preço, categoria e informe ao menos uma imagem.', 'error');
    return;
  }

  const id = editingId ?? Math.max(0, ...catalog.products.map(product => product.id)) + 1;
  const previousProduct = catalog.products.find(product => product.id === id);
  const product = {
    ...previousProduct,
    id,
    name,
    price,
    category,
    img: images[0],
    images: [...new Set(images)],
    bg: previousProduct?.bg || 'linear-gradient(135deg, #f3f3f3 0%, #e8e8e8 100%)',
  };
  const products = previousProduct
    ? catalog.products.map(item => item.id === id ? product : item)
    : [...catalog.products, product];
  const featuredProductIds = new Set(catalog.featuredProductIds);
  if (isFeatured) featuredProductIds.add(id);
  else featuredProductIds.delete(id);

  const saved = persistCatalog({
    products,
    featuredProductIds: [...featuredProductIds],
  }, previousProduct ? 'Produto atualizado no rascunho local.' : 'Produto adicionado ao rascunho local.');
  if (saved) resetForm();
}

function persistCatalog(nextCatalog, message) {
  try {
    const validatedCatalog = validateCatalog(nextCatalog);
    localStorage.setItem(DRAFT_KEY, JSON.stringify(validatedCatalog));
    catalog = validatedCatalog;
    renderProductList();
    setStatus(message, 'success');
    return true;
  } catch (error) {
    setStatus(`Não foi possível salvar o rascunho: ${error.message}`, 'error');
    return false;
  }
}

function handleProductAction(event) {
  const button = event.target.closest('button[data-action]');
  if (!button) return;
  const id = Number(button.dataset.id);
  const product = catalog.products.find(item => item.id === id);
  if (!product) {
    setStatus('Produto não encontrado no catálogo atual.', 'error');
    return;
  }

  if (button.dataset.action === 'edit') {
    editingId = id;
    document.getElementById('productId').value = id;
    document.getElementById('productName').value = product.name;
    document.getElementById('productPrice').value = product.price;
    document.getElementById('productCategory').value = product.category;
    document.getElementById('productImages').value = product.images.join('\n');
    document.getElementById('productFeatured').checked = catalog.featuredProductIds.includes(id);
    document.getElementById('formTitle').textContent = 'Editar produto';
    document.getElementById('saveProduct').textContent = 'Salvar alterações';
    document.getElementById('cancelEdit').hidden = false;
    document.getElementById('productName').focus();
    return;
  }

  if (button.dataset.action === 'delete' && window.confirm(`Remover "${product.name}" do rascunho?`)) {
    const nextCatalog = {
      products: catalog.products.filter(item => item.id !== id),
      featuredProductIds: catalog.featuredProductIds.filter(featuredId => featuredId !== id),
    };
    if (persistCatalog(nextCatalog, 'Produto removido do rascunho local.') && editingId === id) resetForm();
  }
}

function renderProductList() {
  if (!catalog) return;
  const query = productFilter.value.trim().toLocaleLowerCase('pt-BR');
  const products = catalog.products.filter(product => product.name.toLocaleLowerCase('pt-BR').includes(query));
  document.getElementById('productCount').textContent = catalog.products.length;
  productList.replaceChildren();

  if (!products.length) {
    const empty = document.createElement('p');
    empty.className = 'admin-empty';
    empty.textContent = query ? 'Nenhum produto encontrado.' : 'Seu catálogo ainda não tem produtos.';
    productList.appendChild(empty);
    return;
  }

  products.forEach(product => {
    const row = document.createElement('article');
    row.className = 'admin-product';

    const image = document.createElement('img');
    image.className = 'admin-product-image';
    image.src = product.images[0];
    image.alt = '';
    image.onerror = () => { image.hidden = true; };

    const details = document.createElement('div');
    const name = document.createElement('p');
    name.className = 'admin-product-name';
    name.textContent = product.name;
    const meta = document.createElement('p');
    meta.className = 'admin-product-meta';
    meta.textContent = `${CATEGORY_NAMES[product.category]} · ${formatPrice(product.price)} · ${product.images.length} foto(s)`;
    details.append(name, meta);
    if (catalog.featuredProductIds.includes(product.id)) {
      const featured = document.createElement('span');
      featured.className = 'admin-product-featured';
      featured.textContent = 'Em destaque';
      details.appendChild(featured);
    }

    const actions = document.createElement('div');
    actions.className = 'admin-product-actions';
    actions.append(
      createActionButton('edit', product.id, 'Editar', 'admin-button-secondary'),
      createActionButton('delete', product.id, 'Excluir', 'admin-button-danger'),
    );
    row.append(image, details, actions);
    productList.appendChild(row);
  });
}

function createActionButton(action, id, label, style) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = `admin-button ${style}`;
  button.dataset.action = action;
  button.dataset.id = id;
  button.textContent = label;
  return button;
}

function resetForm() {
  form.reset();
  editingId = null;
  document.getElementById('productId').value = '';
  document.getElementById('formTitle').textContent = 'Adicionar produto';
  document.getElementById('saveProduct').textContent = 'Adicionar produto';
  document.getElementById('cancelEdit').hidden = true;
}

function exportCatalog() {
  if (!catalog) return;
  const content = `${JSON.stringify(catalog, null, 2)}\n`;
  const blob = new Blob([content], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = 'products.json';
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  setStatus('Catálogo exportado. Publique o products.json baixado e as imagens correspondentes.', 'success');
}

async function discardDraft() {
  if (!window.confirm('Descartar todas as alterações locais e recarregar o catálogo publicado?')) return;
  try {
    const publishedCatalog = await loadPublishedCatalog();
    localStorage.removeItem(DRAFT_KEY);
    catalog = publishedCatalog;
    resetForm();
    renderProductList();
    setStatus('Rascunho descartado. Catálogo publicado recarregado.', 'success');
  } catch (error) {
    setStatus(`Não foi possível recarregar o catálogo publicado: ${error.message}`, 'error');
  }
}

function formatPrice(price) {
  return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(price);
}

function setStatus(message, state = '') {
  status.textContent = message;
  status.dataset.state = state;
}
