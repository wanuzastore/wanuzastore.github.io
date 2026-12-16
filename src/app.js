// ══════════════════════════════════════════
//  Ponto a onto — App JavaScript
//  Puro JS, sem dependências externas
// ══════════════════════════════════════════

// ── CONFIGURAÇÃO ─────────────────────────
const WHATSAPP_NUMBER = '5592992555260';
const PRODUCT_FALLBACK_SVG = `
  <svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <path d="M4 7l8-4 8 4v10l-8 4-8-4V7z"/>
    <path d="M4 7l8 4 8-4M12 11v10"/>
  </svg>`;

// ── DADOS DOS PRODUTOS ────────────────────
let PRODUCTS = [];
let FEATURED_PRODUCT_IDS = [];

// ── ESTADO ────────────────────────────────
let cart = [];
let currentFilter = 'all';
let searchTerm = '';
let currentSlide = 0;
let slideTimer = null;
let isDark = false;
let toastTimer = null;
let lightboxProduct = null;
let lightboxImageIndex = 0;
let deferredInstallPrompt = null;
let installSheetPreviousOverflow = '';

// ── INICIALIZAÇÃO ─────────────────────────
init();

async function init() {
  loadTheme();
  setupCarousel();
  setupSearch();
  setupCart();
  setupSidebar();
  setupThemeToggle();
  setupInstallPrompt();
  setupNavCart();
  loadCart();
  setupLightbox();

  try {
    await loadProductCatalog();
  } catch (error) {
    console.error('Falha ao carregar o catálogo de produtos:', error);
    showToast('Não foi possível carregar os produtos. Atualize a página.');
    return;
  }

  renderProducts();
  setupNavObserver();
  const sharedParams = new URLSearchParams(location.search);
  const sharedProductId = Number(sharedParams.get('produto'));
  const sharedProduct = PRODUCTS.find(product => product.id === sharedProductId);
  if (sharedProduct) {
    const sharedImages = getSharedProductImages(sharedParams);
    openLightbox(sharedImages.length > 1
      ? { ...sharedProduct, img: sharedImages[0], images: sharedImages }
      : sharedProduct);
  }
}

async function loadProductCatalog() {
  const response = await fetch(`/products.json?v=${Date.now()}`, { cache: 'no-store' });
  if (!response.ok) throw new Error(`Catálogo indisponível (${response.status}).`);

  const catalog = await response.json();
  if (!catalog || !Array.isArray(catalog.products) || !Array.isArray(catalog.featuredProductIds)) {
    throw new Error('Formato inválido em products.json.');
  }

  const ids = new Set();
  catalog.products.forEach(product => {
    if (!Number.isInteger(product.id) || product.id < 1 || ids.has(product.id)) {
      throw new Error(`ID de produto inválido ou duplicado: ${product.id}.`);
    }
    if (!product.name?.trim() || !Number.isFinite(product.price) || product.price < 0) {
      throw new Error(`Dados inválidos para o produto ${product.id}.`);
    }
    if (!['cozinha', 'quarto', 'casa', 'pessoal'].includes(product.category)) {
      throw new Error(`Categoria inválida para o produto ${product.id}.`);
    }
    const images = Array.isArray(product.images)
      ? product.images.filter(image => typeof image === 'string' && image.trim())
      : [];
    if (!images.length && (typeof product.img !== 'string' || !product.img.trim())) {
      throw new Error(`Imagem principal ausente no produto ${product.id}.`);
    }
    product.images = images.length ? images : [product.img];
    product.img = product.images[0];
    ids.add(product.id);
  });

  PRODUCTS = catalog.products;
  FEATURED_PRODUCT_IDS = catalog.featuredProductIds.filter(id => ids.has(id));
}

// ── TEMA ──────────────────────────────────
function loadTheme() {
  const saved = localStorage.getItem('wanuza-theme');
  isDark = saved === 'dark' || (!saved && window.matchMedia('(prefers-color-scheme: dark)').matches);
  applyTheme();
}

function applyTheme() {
  document.documentElement.setAttribute('data-theme', isDark ? 'dark' : 'light');
  const meta = document.getElementById('themeColorMeta');
  if (meta) meta.setAttribute('content', isDark ? '#121212' : '#ebebeb');
}

function toggleTheme() {
  isDark = !isDark;
  applyTheme();
  localStorage.setItem('wanuza-theme', isDark ? 'dark' : 'light');
}

function setupThemeToggle() {
  document.getElementById('themeToggleSidebar')?.addEventListener('click', () => {
    toggleTheme();
    closeSidebar();
  });
}

function setupInstallPrompt() {
  const installButton = document.getElementById('installButton');
  const installSheet = document.getElementById('installSheet');
  if (!installButton || !installSheet) return;

  installButton.hidden = isAppInstalled();
  installButton.addEventListener('click', () => showInstallSheet(!deferredInstallPrompt));
  installSheet.querySelector('.install-sheet-close')?.addEventListener('click', dismissInstallSheet);
  installSheet.querySelector('.install-sheet-backdrop')?.addEventListener('click', dismissInstallSheet);
  document.getElementById('installLaterButton')?.addEventListener('click', dismissInstallSheet);
  document.getElementById('installNowButton')?.addEventListener('click', installApp);

  window.addEventListener('beforeinstallprompt', event => {
    event.preventDefault();
    deferredInstallPrompt = event;
    if (isAppInstalled()) return;
    installButton.hidden = false;
    if (!sessionStorage.getItem('wanuza-install-prompt-dismissed')) showInstallSheet(false);
  });

  window.addEventListener('appinstalled', () => {
    deferredInstallPrompt = null;
    installButton.hidden = true;
    closeInstallSheet(false);
    sessionStorage.removeItem('wanuza-install-prompt-dismissed');
  });
}

function isAppInstalled() {
  return window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
}

function showInstallSheet(showInstructions) {
  const sheet = document.getElementById('installSheet');
  if (!sheet) return;

  const title = document.getElementById('installSheetTitle');
  const description = document.getElementById('installSheetDescription');
  const help = document.getElementById('installSheetHelp');
  const installNow = document.getElementById('installNowButton');
  const installLater = document.getElementById('installLaterButton');

  if (showInstructions) {
    title.textContent = 'Instale pelo navegador';
    description.textContent = 'Você pode adicionar a loja à tela inicial usando as opções do navegador.';
    help.textContent = getInstallInstructions();
    help.hidden = false;
    installNow.hidden = true;
    installLater.textContent = 'Entendi';
  } else {
    title.textContent = 'Tenha a Ponto a Ponto sempre por perto';
    description.textContent = 'Instale a loja para abrir mais rápido e encontrar suas peças favoritas direto pela tela inicial.';
    help.hidden = true;
    installNow.hidden = false;
    installLater.textContent = 'Agora não';
  }

  if (!sheet.classList.contains('open')) {
    installSheetPreviousOverflow = document.body.style.overflow;
  }
  document.body.style.overflow = 'hidden';
  sheet.classList.add('open');
  sheet.setAttribute('aria-hidden', 'false');
  requestAnimationFrame(() => sheet.classList.add('is-visible'));
  (showInstructions ? installLater : installNow).focus();
}

function getInstallInstructions() {
  const userAgent = navigator.userAgent;
  const isAppleMobile = /iPhone|iPad|iPod/.test(userAgent)
    || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  if (isAppleMobile) return 'No Safari, toque em Compartilhar e escolha “Adicionar à Tela de Início”.';
  if (/Android/i.test(userAgent)) return 'Abra o menu ⋮ do navegador e escolha “Instalar app” ou “Adicionar à tela inicial”.';
  return 'Abra o menu do navegador e escolha “Instalar Ponto a Ponto” ou use o ícone de instalação na barra de endereço.';
}

async function installApp() {
  if (!deferredInstallPrompt) {
    showInstallSheet(true);
    return;
  }

  const promptEvent = deferredInstallPrompt;
  deferredInstallPrompt = null;
  try {
    await promptEvent.prompt();
    const choice = await promptEvent.userChoice;
    if (choice.outcome === 'accepted') {
      const installButton = document.getElementById('installButton');
      if (installButton) installButton.hidden = true;
    } else {
      sessionStorage.setItem('wanuza-install-prompt-dismissed', 'true');
    }
    closeInstallSheet(choice.outcome !== 'accepted');
  } catch (error) {
    console.error('Falha ao iniciar a instalação do app:', error);
    showInstallSheet(true);
  }
}

function dismissInstallSheet() {
  sessionStorage.setItem('wanuza-install-prompt-dismissed', 'true');
  closeInstallSheet();
}

function closeInstallSheet(restoreFocus = true) {
  const sheet = document.getElementById('installSheet');
  if (!sheet || !sheet.classList.contains('open')) return;
  sheet.classList.remove('is-visible', 'open');
  sheet.setAttribute('aria-hidden', 'true');
  document.body.style.overflow = installSheetPreviousOverflow;
  if (restoreFocus) document.getElementById('installButton')?.focus();
}

// ── PRODUTOS ──────────────────────────────
function renderProducts(filter = currentFilter, search = searchTerm) {
  const grid = document.getElementById('productsGrid');
  const emptyState = document.getElementById('emptyState');
  const titleEl = document.getElementById('productsTitle');
  const featuredGrid = document.getElementById('featuredProductsGrid');

  let filtered = PRODUCTS;

  if (filter !== 'all') {
    filtered = filtered.filter(p => p.category === filter);
  }

  if (search.trim()) {
    const q = search.toLowerCase().trim();
    filtered = filtered.filter(p => p.name.toLowerCase().includes(q));
  }

  const catNames = { all: 'Produtos', cozinha: 'Cozinha', quarto: 'Quarto', casa: 'Casa', pessoal: 'Pessoal' };
  if (titleEl) {
    titleEl.textContent = search.trim()
      ? `Resultados para: ${search.trim()}`
      : catNames[filter] || 'Produtos';
  }

  renderProductCards(featuredGrid, FEATURED_PRODUCT_IDS
    .map(id => PRODUCTS.find(product => product.id === id))
    .filter(Boolean));

  grid.innerHTML = '';
  if (filtered.length === 0) {
    emptyState.removeAttribute('hidden');
    return;
  }

  emptyState.setAttribute('hidden', '');
  renderProductCards(grid, filtered);
}

function renderProductCards(grid, products) {
  if (!grid) return;
  grid.innerHTML = '';

  products.forEach(product => {
    const inCart = cart.find(i => i.id === product.id);
    const card = document.createElement('div');
    card.className = 'product-card';
    card.innerHTML = `
      <div class="product-img-wrap" role="button" tabindex="0" aria-label="Ver imagem ampliada de ${product.name}">
        <img
          class="product-img-real"
          src="${getProductImages(product)[0]}"
          alt="${product.name}"
          loading="lazy"
          onerror="this.style.display='none';this.nextElementSibling.style.display='flex'"
        />
        <div class="product-img-fallback" style="background:${product.bg};display:none" aria-hidden="true">${PRODUCT_FALLBACK_SVG}</div>
        <div class="product-img-zoom-icon" aria-hidden="true">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/><line x1="11" y1="8" x2="11" y2="14"/><line x1="8" y1="11" x2="14" y2="11"/></svg>
        </div>
      </div>
      <div class="product-info">
        <p class="product-name" title="${product.name}">${product.name}</p>
        <div class="product-footer">
          <span class="product-price">R$&nbsp;${product.price.toFixed(2).replace('.', ',')}</span>
          <button class="product-cart-btn${inCart ? ' added' : ''}"
            aria-label="Adicionar ${product.name} ao carrinho"
            data-product-id="${product.id}">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round">
              ${inCart
                ? '<polyline points="20 6 9 17 4 12"/>'
                : '<path d="M6 2L3 6v14a2 2 0 002 2h14a2 2 0 002-2V6l-3-4z"/><line x1="3" y1="6" x2="21" y2="6"/><path d="M16 10a4 4 0 01-8 0"/>'}
            </svg>
          </button>
        </div>
      </div>
    `;
    card.querySelector('.product-img-wrap').addEventListener('click', () => openLightbox(product));
    card.querySelector('.product-img-wrap').addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') openLightbox(product); });
    card.querySelector('.product-cart-btn').addEventListener('click', e => { e.stopPropagation(); addToCart(product.id); });
    grid.appendChild(card);
  });
}

function getProductImages(product) {
  const images = Array.isArray(product.images)
    ? product.images.filter(image => typeof image === 'string' && image.trim())
    : [];
  return images.length ? images : [product.img];
}

function getSharedProductImages(params) {
  const images = [];
  params.getAll('foto').forEach(path => {
    try {
      const url = new URL(path, location.href);
      if (url.origin === location.origin && !images.includes(url.href)) images.push(url.href);
    } catch {
      // Ignore malformed image paths from a shared URL.
    }
  });
  return images;
}

function createProductUrl(product) {
  const url = new URL(location.href);
  url.searchParams.set('produto', product.id);
  url.searchParams.delete('foto');
  getProductImages(product).forEach(image => url.searchParams.append('foto', image));
  return url;
}

function filterProducts(category) {
  currentFilter = category;
  searchTerm = '';
  document.querySelector('.app')?.classList.remove('search-active');

  const input = document.getElementById('searchInput');
  if (input) input.value = '';

  const clearBtn = document.getElementById('searchClear');
  if (clearBtn) clearBtn.hidden = true;

  document.querySelectorAll('.category-filter-btn').forEach(btn => {
    const active = btn.dataset.cat === category;
    btn.classList.toggle('active', active);
    btn.setAttribute('aria-pressed', String(active));
  });

  renderProducts(category, '');
  if (document.getElementById('sidebar')?.classList.contains('open')) closeSidebar();
  document.getElementById('products')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

// ── BUSCA ─────────────────────────────────
function setupSearch() {
  const input = document.getElementById('searchInput');
  const clearBtn = document.getElementById('searchClear');
  const searchWrap = document.getElementById('searchWrap');
  const searchToggle = document.getElementById('searchToggle');
  if (!input) return;

  const closeSearch = () => {
    searchWrap?.classList.remove('open');
    searchToggle?.classList.remove('active');
    searchWrap?.setAttribute('aria-hidden', 'true');
    searchToggle?.setAttribute('aria-expanded', 'false');
    searchToggle?.setAttribute('aria-label', 'Abrir busca');
  };

  searchToggle?.addEventListener('click', () => {
    const isOpen = searchWrap?.classList.toggle('open') ?? false;
    searchToggle.classList.toggle('active', isOpen);
    searchWrap?.setAttribute('aria-hidden', String(!isOpen));
    searchToggle.setAttribute('aria-expanded', String(isOpen));
    searchToggle.setAttribute('aria-label', isOpen ? 'Fechar busca' : 'Abrir busca');
    if (isOpen) {
      requestAnimationFrame(() => input.focus());
    }
  });

  input.addEventListener('input', () => {
    searchTerm = input.value;
    clearBtn.hidden = !searchTerm;
    document.querySelector('.app')?.classList.toggle('search-active', Boolean(searchTerm.trim()));
    renderProducts(currentFilter, searchTerm);
  });

  clearBtn?.addEventListener('click', () => {
    input.value = '';
    searchTerm = '';
    clearBtn.hidden = true;
    document.querySelector('.app')?.classList.remove('search-active');
    renderProducts(currentFilter, '');
    input.focus();
  });

  document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && searchWrap?.classList.contains('open')) {
      closeSearch();
      searchToggle?.focus();
    }
  });
}

// ── CARRINHO ──────────────────────────────
function loadCart() {
  try {
    const saved = localStorage.getItem('wanuza-cart');
    if (saved) cart = JSON.parse(saved);
  } catch {
    cart = [];
  }
  updateCartUI();
}

function saveCart() {
  localStorage.setItem('wanuza-cart', JSON.stringify(cart));
}

function addToCart(productId) {
  const product = PRODUCTS.find(p => p.id === productId);
  if (!product) return;

  const existing = cart.find(i => i.id === productId);
  if (existing) {
    existing.qty += 1;
    showToast(`+1 ${product.name}`);
  } else {
    cart.push({ ...product, qty: 1 });
    showToast(`${product.name} adicionado!`);
  }

  saveCart();
  updateCartUI();
  renderProducts();

}

function increaseQty(productId) {
  const item = cart.find(i => i.id === productId);
  if (item) { item.qty += 1; saveCart(); updateCartUI(); renderCartPanel(); }
}

function decreaseQty(productId) {
  const item = cart.find(i => i.id === productId);
  if (!item) return;
  if (item.qty > 1) {
    item.qty -= 1;
  } else {
    cart = cart.filter(i => i.id !== productId);
    renderProducts();
  }
  saveCart();
  updateCartUI();
  renderCartPanel();
}

function updateCartUI() {
  const total = cart.reduce((sum, i) => sum + i.qty, 0);
  const badge = document.getElementById('cartBadge');
  if (badge) {
    badge.textContent = total;
    badge.setAttribute('data-count', total);
    badge.style.display = total > 0 ? '' : 'none';
  }
  const navCount = document.getElementById('navCartCount');
  if (navCount) navCount.textContent = total;
}

function renderCartPanel() {
  const list = document.getElementById('cartList');
  const empty = document.getElementById('cartEmpty');
  const footer = document.getElementById('cartFooter');
  const subtotalEl = document.getElementById('cartSubtotal');
  const totalEl = document.getElementById('cartTotal');
  if (!list) return;

  list.innerHTML = '';

  if (cart.length === 0) {
    empty.style.display = '';
    footer.hidden = true;
    return;
  }

  empty.style.display = 'none';
  footer.hidden = false;

  cart.forEach(item => {
    const li = document.createElement('li');
    li.className = 'cart-item';
    li.innerHTML = `
      <div class="cart-item-img" style="background:${item.bg}">
        <img src="${item.img}" alt="" loading="lazy" onerror="this.style.display='none';this.nextElementSibling.style.display='flex'" />
        <div class="cart-item-fallback" aria-hidden="true">${PRODUCT_FALLBACK_SVG}</div>
      </div>
      <div class="cart-item-info">
        <p class="cart-item-name">${item.name}</p>
        <p class="cart-item-price">R$&nbsp;${(item.price * item.qty).toFixed(2).replace('.', ',')}</p>
      </div>
      <div class="cart-item-qty">
        <button class="qty-btn" data-action="decrease" data-id="${item.id}" aria-label="Diminuir quantidade">−</button>
        <span class="qty-num">${item.qty}</span>
        <button class="qty-btn" data-action="increase" data-id="${item.id}" aria-label="Aumentar quantidade">+</button>
      </div>
    `;
    li.querySelector('[data-action="decrease"]').addEventListener('click', () => decreaseQty(item.id));
    li.querySelector('[data-action="increase"]').addEventListener('click', () => increaseQty(item.id));
    list.appendChild(li);
  });

  const subtotal = cart.reduce((sum, i) => sum + i.price * i.qty, 0);
  if (subtotalEl) subtotalEl.textContent = `R$\u00a0${subtotal.toFixed(2).replace('.', ',')}`;
  if (totalEl) totalEl.textContent = `R$\u00a0${subtotal.toFixed(2).replace('.', ',')}`;
}

function setupCart() {
  document.getElementById('cartBtn')?.addEventListener('click', openCart);
  document.getElementById('cartClose')?.addEventListener('click', closeCart);
  document.getElementById('cartOverlay')?.addEventListener('click', closeCart);
  document.getElementById('whatsappBtn')?.addEventListener('click', goToWhatsApp);
  document.getElementById('cartEmptyBtn')?.addEventListener('click', closeCart);
}

function setupNavCart() {
  document.getElementById('navCartBtn')?.addEventListener('click', openCart);
}

function openCart() {
  renderCartPanel();
  document.getElementById('cartPanel')?.classList.add('open');
  document.getElementById('cartPanel')?.setAttribute('aria-hidden', 'false');
  document.getElementById('cartOverlay')?.classList.add('active');
  document.body.style.overflow = 'hidden';
}

function closeCart() {
  document.getElementById('cartPanel')?.classList.remove('open');
  document.getElementById('cartPanel')?.setAttribute('aria-hidden', 'true');
  document.getElementById('cartOverlay')?.classList.remove('active');
  document.body.style.overflow = '';
}

function goToWhatsApp() {
  if (cart.length === 0) return;

  const items = cart.map(i =>
    `• ${i.name} (x${i.qty}) — R$ ${(i.price * i.qty).toFixed(2).replace('.', ',')}`
  ).join('\n');

  const total = cart.reduce((sum, i) => sum + i.price * i.qty, 0);

  const message = encodeURIComponent(
    `Olá! Gostaria de fazer um pedido na Ponto a Ponto.\n\n` +
    `*Meu pedido:*\n${items}\n\n` +
    `*Total: R$ ${total.toFixed(2).replace('.', ',')}*\n\n` +
    `Aguardo retorno para confirmar o pedido e combinar a entrega. Obrigada!`
  );

  window.open(`https://wa.me/${WHATSAPP_NUMBER}?text=${message}`, '_blank');
}

// ── CAROUSEL ──────────────────────────────
function setupCarousel() {
  const track = document.getElementById('carouselTrack');

  document.getElementById('prevBtn')?.addEventListener('click', () => { goToSlide(currentSlide - 1); resetTimer(); });
  document.getElementById('nextBtn')?.addEventListener('click', () => { goToSlide(currentSlide + 1); resetTimer(); });

  document.querySelectorAll('.dot').forEach(dot => {
    dot.addEventListener('click', () => { goToSlide(parseInt(dot.dataset.index)); resetTimer(); });
  });

  if (track) {
    let startX = 0, startY = 0, dragging = false;
    track.addEventListener('touchstart', e => { startX = e.touches[0].clientX; startY = e.touches[0].clientY; dragging = true; }, { passive: true });
    track.addEventListener('touchend', e => {
      if (!dragging) return;
      dragging = false;
      const dx = e.changedTouches[0].clientX - startX;
      const dy = e.changedTouches[0].clientY - startY;
      if (Math.abs(dx) > Math.abs(dy) && Math.abs(dx) > 40) {
        dx < 0 ? goToSlide(currentSlide + 1) : goToSlide(currentSlide - 1);
        resetTimer();
      }
    }, { passive: true });
  }

  startTimer();
}

function goToSlide(index) {
  const slides = document.querySelectorAll('.slide');
  const track = document.getElementById('carouselTrack');
  if (!slides.length) return;
  currentSlide = ((index % slides.length) + slides.length) % slides.length;
  if (track) track.style.transform = `translateX(-${currentSlide * 100}%)`;
  document.querySelectorAll('.dot').forEach((dot, i) => dot.classList.toggle('active', i === currentSlide));
}

function startTimer() { slideTimer = setInterval(() => goToSlide(currentSlide + 1), 4500); }
function resetTimer() { clearInterval(slideTimer); startTimer(); }

// ── SIDEBAR ───────────────────────────────
function setupSidebar() {
  document.getElementById('menuBtn')?.addEventListener('click', openSidebar);
  document.getElementById('sidebarClose')?.addEventListener('click', closeSidebar);
  document.getElementById('overlay')?.addEventListener('click', closeSidebar);
}

function openSidebar() {
  document.getElementById('sidebar')?.classList.add('open');
  document.getElementById('sidebar')?.setAttribute('aria-hidden', 'false');
  document.getElementById('overlay')?.classList.add('active');
  document.body.style.overflow = 'hidden';
}

function closeSidebar() {
  document.getElementById('sidebar')?.classList.remove('open');
  document.getElementById('sidebar')?.setAttribute('aria-hidden', 'true');
  document.getElementById('overlay')?.classList.remove('active');
  document.body.style.overflow = '';
}

// ── NAVIGATION ────────────────────────────
function navTo(sectionId) {
  document.querySelectorAll('.nav-btn').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.nav === sectionId);
  });
  if (sectionId === 'categories') {
    openSidebar();
    return;
  }
  document.getElementById(sectionId)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function setupNavObserver() {
  const navObserver = new IntersectionObserver((entries) => {
    entries.forEach(entry => {
      if (entry.isIntersecting) {
        const mapping = { products: 'products', about: 'about' };
        const navId = mapping[entry.target.id];
        if (navId) {
          document.querySelectorAll('.nav-btn').forEach(btn => {
            btn.classList.toggle('active', btn.dataset.nav === navId);
          });
        }
      }
    });
  }, { threshold: 0.4, rootMargin: '-60px 0px -40% 0px' });

  ['products', 'about'].forEach(id => {
    const el = document.getElementById(id);
    if (el) navObserver.observe(el);
  });

  // Nav button click handlers
  document.querySelectorAll('.nav-btn[data-nav]').forEach(btn => {
    btn.addEventListener('click', () => navTo(btn.dataset.nav));
  });
}

// ── TOAST ─────────────────────────────────
function showToast(message) {
  const toast = document.getElementById('toast');
  if (!toast) return;
  clearTimeout(toastTimer);
  toast.textContent = message;
  toast.classList.add('show');
  toastTimer = setTimeout(() => toast.classList.remove('show'), 2400);
}

// ── LIGHTBOX ──────────────────────────────
function openLightbox(product) {
  const lb = document.getElementById('lightbox');
  if (!lb) return;

  lightboxProduct = product;
  lightboxImageIndex = 0;
  updateLightboxImage();
  lb.querySelector('.lb-name').textContent = product.name;
  lb.querySelector('.lb-price').textContent = `R$ ${product.price.toFixed(2).replace('.', ',')}`;
  lb.querySelector('.lb-add-btn').onclick = () => { addToCart(product.id); closeLightbox(); };
  lb.querySelector('.lb-share-btn').onclick = shareLightboxProduct;

  lb.classList.add('open');
  lb.setAttribute('aria-hidden', 'false');
  document.body.style.overflow = 'hidden';
  lb.querySelector('.lb-close').focus();
  history.replaceState(null, '', createProductUrl(product));
}

function updateLightboxImage() {
  if (!lightboxProduct) return;
  const lb = document.getElementById('lightbox');
  const images = getProductImages(lightboxProduct);
  const image = lb?.querySelector('.lb-img');
  const counter = lb?.querySelector('.lb-image-count');
  const hasMultipleImages = images.length > 1;
  if (image) {
    image.src = images[lightboxImageIndex];
    image.alt = `${lightboxProduct.name} - imagem ${lightboxImageIndex + 1} de ${images.length}`;
  }
  if (counter) {
    counter.textContent = `${lightboxImageIndex + 1}/${images.length}`;
    counter.hidden = !hasMultipleImages;
  }
  lb?.querySelectorAll('.lb-image-nav').forEach(button => {
    button.hidden = !hasMultipleImages;
  });
}

function changeLightboxImage(direction) {
  if (!lightboxProduct) return;
  const images = getProductImages(lightboxProduct);
  if (images.length < 2) return;
  lightboxImageIndex = (lightboxImageIndex + direction + images.length) % images.length;
  updateLightboxImage();
}

async function shareLightboxProduct() {
  if (!lightboxProduct) return;
  const url = createProductUrl(lightboxProduct);
  const shareData = {
    title: lightboxProduct.name,
    text: `${lightboxProduct.name} - R$ ${lightboxProduct.price.toFixed(2).replace('.', ',')}`,
    url: url.href,
  };

  if (navigator.share) {
    try {
      await navigator.share(shareData);
      showToast('Produto compartilhado.');
      return;
    } catch (error) {
      if (error.name === 'AbortError') return;
    }
  }

  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(shareData.url);
    } else {
      copyTextToClipboard(shareData.url);
    }
    showToast('Link do produto copiado.');
  } catch {
    try {
      copyTextToClipboard(shareData.url);
      showToast('Link do produto copiado.');
    } catch {
      showToast('Não foi possível compartilhar. Copie o endereço da página.');
    }
  }
}

function copyTextToClipboard(text) {
  const field = document.createElement('textarea');
  field.value = text;
  field.setAttribute('readonly', '');
  field.style.position = 'fixed';
  field.style.opacity = '0';
  document.body.appendChild(field);
  let copied = false;
  try {
    field.select();
    copied = document.execCommand('copy');
  } finally {
    field.remove();
  }
  if (!copied) throw new Error('O navegador não permitiu copiar o link.');
}

function closeLightbox() {
  const lb = document.getElementById('lightbox');
  if (!lb) return;
  lb.classList.remove('open');
  lb.setAttribute('aria-hidden', 'true');
  document.body.style.overflow = '';
  lightboxProduct = null;
  const url = new URL(location.href);
  if (url.searchParams.has('produto') || url.searchParams.has('foto')) {
    url.searchParams.delete('produto');
    url.searchParams.delete('foto');
    history.replaceState(null, '', url);
  }
}

function setupLightbox() {
  const lb = document.getElementById('lightbox');
  if (!lb) return;
  lb.querySelector('.lb-close')?.addEventListener('click', closeLightbox);
  lb.querySelector('.lb-backdrop')?.addEventListener('click', closeLightbox);
  lb.querySelector('.lb-image-prev')?.addEventListener('click', () => changeLightboxImage(-1));
  lb.querySelector('.lb-image-next')?.addEventListener('click', () => changeLightboxImage(1));

  const imageWrap = lb.querySelector('.lb-img-wrap');
  let touchStart = null;
  imageWrap?.addEventListener('pointerdown', event => {
    if (event.pointerType === 'mouse') return;
    touchStart = { x: event.clientX, y: event.clientY };
  });
  imageWrap?.addEventListener('pointerup', event => {
    if (!touchStart) return;
    const deltaX = event.clientX - touchStart.x;
    const deltaY = event.clientY - touchStart.y;
    touchStart = null;
    if (Math.abs(deltaX) < 45 || Math.abs(deltaX) < Math.abs(deltaY)) return;
    changeLightboxImage(deltaX < 0 ? 1 : -1);
  });
  imageWrap?.addEventListener('pointercancel', () => { touchStart = null; });
}

// ── KEYBOARD ──────────────────────────────
document.addEventListener('keydown', e => {
  if (e.key === 'Escape') {
    if (document.getElementById('installSheet')?.classList.contains('open')) dismissInstallSheet();
    else if (document.getElementById('lightbox')?.classList.contains('open')) closeLightbox();
    else if (document.getElementById('cartPanel')?.classList.contains('open')) closeCart();
    else if (document.getElementById('sidebar')?.classList.contains('open')) closeSidebar();
  } else if (document.getElementById('lightbox')?.classList.contains('open')) {
    if (e.key === 'ArrowLeft') changeLightboxImage(-1);
    if (e.key === 'ArrowRight') changeLightboxImage(1);
  }
});

// ── REDUCED MOTION ────────────────────────
if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
  document.documentElement.style.setProperty('--transition', '0ms');
  document.documentElement.style.setProperty('--transition-slow', '0ms');
}


// ── EXPOSE GLOBALS (for inline onclick handlers) ──
Object.assign(window, {
  filterProducts,
  navTo,
  addToCart,
  openCart,
  closeCart,
  openSidebar,
  closeSidebar,
  openLightbox,
  closeLightbox,
});
