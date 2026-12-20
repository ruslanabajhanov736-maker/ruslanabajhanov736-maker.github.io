const products = [
  { id: 'dome', name: 'Dome', category: 'soft', price: 8900, alt: 'Красный настольный светильник с купольным плафоном', description: 'Красный купол направляет мягкий свет вниз. Поставьте Dome на тумбу или полку рядом с креслом.', spec: ['Окрашенная сталь', '29 × 24 см', '2700 K', 'На шнуре'] },
  { id: 'orb', name: 'Orb', category: 'soft', price: 10900, alt: 'Светильник с матовым стеклянным шаром', description: 'Матовый шар рассеивает свет по комнате. Серебристое основание занимает мало места на тумбе.', spec: ['Опаловое стекло и алюминий', '25 × 21 см', '2700 K', 'На шнуре'] },
  { id: 'pivot', name: 'Pivot', category: 'task', price: 12900, alt: 'Синий настольный светильник с поворотным цилиндрическим плафоном', description: 'Поверните плафон и направьте свет на книгу или рабочую поверхность.', spec: ['Окрашенный алюминий', '37 × 19 см', '3000 K', 'На шнуре'] },
];
const money = new Intl.NumberFormat('ru-RU', { style: 'currency', currency: 'RUB', maximumFractionDigits: 0 });
const catalog = document.querySelector('#products');
const productDialog = document.querySelector('#product-dialog');
const cartDialog = document.querySelector('#cart-dialog');
const cartItems = document.querySelector('#cart-items');
const total = document.querySelector('#cart-total');
const checkout = document.querySelector('#checkout');
const status = document.querySelector('#status');
const storageKey = 'lumen-demo-cart';
const cart = new Map();
let selected;
let statusTimer;

try {
  const saved = JSON.parse(localStorage.getItem(storageKey) || '{}');
  for (const product of products) {
    const quantity = saved?.[product.id];
    if (Number.isInteger(quantity) && quantity > 0) cart.set(product.id, Math.min(99, quantity));
  }
} catch {
  // The demo can run without browser storage.
}

function notify(message) {
  clearTimeout(statusTimer);
  status.textContent = message;
  statusTimer = setTimeout(() => { status.textContent = ''; }, 4000);
}

function adjust(product, amount) {
  const quantity = Math.min(99, (cart.get(product.id) || 0) + amount);
  if (quantity > 0) cart.set(product.id, quantity);
  else cart.delete(product.id);
  updateCart();
}

function updateCart() {
  try {
    localStorage.setItem(storageKey, JSON.stringify(Object.fromEntries(cart)));
  } catch {
    // Quantities remain available in memory.
  }
  let count = 0;
  let amount = 0;
  for (const product of products) {
    const quantity = cart.get(product.id) || 0;
    count += quantity;
    amount += quantity * product.price;
  }
  document.querySelector('#cart-count').textContent = count;
  total.textContent = count ? 'Итого ' + money.format(amount) : 'Корзина пока пуста.';
  checkout.hidden = count === 0;
  cartItems.innerHTML = products.filter(product => cart.has(product.id)).map(product => {
    const quantity = cart.get(product.id);
    return `<div class="cart-row"><span><strong>${product.name}</strong> · ${money.format(product.price * quantity)}</span>
      <div class="quantity"><button type="button" data-id="${product.id}" data-change="-1" aria-label="Уменьшить количество ${product.name}">−</button>
      <span>${quantity}</span><button type="button" data-id="${product.id}" data-change="1" aria-label="Увеличить количество ${product.name}">+</button>
      <button class="remove" type="button" data-id="${product.id}" data-change="${-quantity}" aria-label="Удалить ${product.name}">×</button></div></div>`;
  }).join('');
}

function renderCatalog(category) {
  catalog.innerHTML = products.filter(product => category === 'all' || product.category === category)
    .map(product => `<article><button type="button" class="product-open" data-id="${product.id}" aria-label="Подробнее о ${product.name}">
      <img src="${product.id}.jpg" width="724" height="724" loading="lazy" alt="${product.alt}">
      <span class="product-caption"><strong>${product.name}</strong><span>${money.format(product.price)}</span></span>
      <span class="product-material">${product.spec[0]}</span></button></article>`).join('');
}

const categorySelect = document.querySelector('#category');
const shortcuts = document.querySelector('.catalog-shortcuts');
function selectCategory(category) {
  categorySelect.value = category;
  for (const button of shortcuts.querySelectorAll('button')) {
    button.setAttribute('aria-pressed', String(button.dataset.category === category));
  }
  renderCatalog(category);
}
categorySelect.addEventListener('change', event => selectCategory(event.target.value));
shortcuts.addEventListener('click', event => {
  const button = event.target.closest('button[data-category]');
  if (button) selectCategory(button.dataset.category);
});
shortcuts.hidden = false;
function openProduct(id) {
  selected = products.find(product => product.id === id);
  const image = document.querySelector('#product-image');
  image.src = selected.id + '.jpg';
  image.alt = selected.alt;
  document.querySelector('#product-title').textContent = selected.name;
  document.querySelector('#product-description').textContent = selected.description;
  const labels = ['Материал', 'Высота × ширина', 'Цветовая температура', 'Выключатель'];
  document.querySelector('#product-spec').innerHTML = labels.map((label, index) =>
    `<div><dt>${label}</dt><dd>${selected.spec[index]}</dd></div>`).join('');
  document.querySelector('#add-product').textContent = 'В корзину · ' + money.format(selected.price);
  productDialog.showModal();
}
catalog.addEventListener('click', event => {
  const button = event.target.closest('button[data-id]');
  if (button) openProduct(button.dataset.id);
});
document.querySelectorAll('[data-model]').forEach(link => {
  link.addEventListener('click', event => {
    event.preventDefault();
    openProduct(link.dataset.model);
  });
});
document.querySelector('#add-product').addEventListener('click', () => {
  adjust(selected, 1);
  productDialog.close();
  notify(selected.name + ' в корзине');
});
document.querySelector('#open-cart').addEventListener('click', () => cartDialog.showModal());
cartItems.addEventListener('click', event => {
  const button = event.target.closest('button[data-id]');
  if (!button) return;
  adjust(products.find(product => product.id === button.dataset.id), Number(button.dataset.change));
  const replacement = cartItems.querySelector(`[data-id="${button.dataset.id}"][data-change="${button.dataset.change}"]`);
  (replacement || cartDialog.querySelector('.dialog-close button')).focus();
});
checkout.addEventListener('click', () => {
  if (!cart.size) return;
  cart.clear();
  updateCart();
  cartDialog.close();
  notify('Тестовый заказ оформлен.');
});
renderCatalog('all');
updateCart();
