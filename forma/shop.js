const products = [
  { id: 'dress', name: 'Атласное платье', price: 7990, copy: 'Миди из струящегося атласа. Длинные рукава, закрытая горловина и свободная посадка.' },
  { id: 'jacket', name: 'Жакет прямого кроя', price: 10990, copy: 'Жакет цвета эспрессо с выраженной линией плеч. Свободно сидит поверх тонкого трикотажа.' },
  { id: 'knit', name: 'Джемпер крупной вязки', price: 5990, copy: 'Джемпер оттенка слоновой кости с круглым вырезом. Свободный крой и широкие манжеты.' },
];
const sizes = ['XS', 'S', 'M', 'L'];
const rubles = new Intl.NumberFormat('ru-RU', { style: 'currency', currency: 'RUB', maximumFractionDigits: 0 });
const category = document.querySelector('#category');
const grid = document.querySelector('#products');
const productDialog = document.querySelector('#product');
const bagDialog = document.querySelector('#bag');
const sizeForm = document.querySelector('#select-size');
const lines = document.querySelector('#bag-lines');
const checkout = document.querySelector('#checkout');
const notice = document.querySelector('#notice');
const cart = new Map();
let selected;
let timer;

try {
  const saved = JSON.parse(localStorage.getItem('forma-demo-cart') || '{}');
  for (const product of products) {
    for (const size of sizes) {
      const key = product.id + ':' + size;
      const count = saved?.[key];
      if (Number.isInteger(count) && count > 0) cart.set(key, Math.min(99, count));
    }
  }
} catch {
  // The cart remains usable in memory.
}

function showNotice(message) {
  notice.textContent = message;
  clearTimeout(timer);
  timer = setTimeout(() => { notice.textContent = ''; }, 4000);
}

function showProducts(filter) {
  category.value = filter;
  grid.innerHTML = products.filter(product => filter === 'all' || product.id === filter)
    .map(product => `<article><button type="button" class="product-button" data-id="${product.id}">
      <img src="${product.id}.jpg" width="724" height="724" alt="" loading="lazy">
      <strong>${product.name}</strong><span>${rubles.format(product.price)}</span>
    </button></article>`).join('');
}

function updateBag() {
  let total = 0;
  let quantity = 0;
  lines.innerHTML = [...cart].map(([key, count]) => {
    const [id, size] = key.split(':');
    const product = products.find(item => item.id === id);
    total += count * product.price;
    quantity += count;
    return `<div class="bag-line"><span>${product.name} · ${size} · ${rubles.format(count * product.price)}</span>
      <div><button type="button" data-key="${key}" data-step="-1" aria-label="Уменьшить количество ${product.name}, ${size}">−</button>
      <span>${count}</span><button type="button" data-key="${key}" data-step="1" aria-label="Увеличить количество ${product.name}, ${size}">+</button></div></div>`;
  }).join('');
  document.querySelector('#bag-count').textContent = quantity;
  document.querySelector('#total').textContent = quantity ? 'Итого ' + rubles.format(total) : 'Корзина пуста.';
  checkout.hidden = quantity === 0;
  try {
    localStorage.setItem('forma-demo-cart', JSON.stringify(Object.fromEntries(cart)));
  } catch {
    // The cart remains usable in memory.
  }
}

category.addEventListener('change', () => showProducts(category.value));
document.querySelectorAll('[data-filter]').forEach(link => {
  link.addEventListener('click', () => showProducts(link.dataset.filter));
});
grid.addEventListener('click', event => {
  const button = event.target.closest('[data-id]');
  if (!button) return;
  selected = products.find(product => product.id === button.dataset.id);
  const photo = document.querySelector('#product-photo');
  photo.src = selected.id + '.jpg';
  photo.alt = selected.name + ' на модели';
  document.querySelector('#product-name').textContent = selected.name;
  document.querySelector('#product-price').textContent = rubles.format(selected.price);
  document.querySelector('#product-copy').textContent = selected.copy;
  sizeForm.reset();
  productDialog.showModal();
});
sizeForm.addEventListener('submit', event => {
  event.preventDefault();
  const key = selected.id + ':' + sizeForm.elements.size.value;
  cart.set(key, Math.min(99, (cart.get(key) || 0) + 1));
  updateBag();
  productDialog.close();
  showNotice('Размер добавлен в корзину.');
});
document.querySelector('#bag-button').addEventListener('click', () => bagDialog.showModal());
lines.addEventListener('click', event => {
  const button = event.target.closest('[data-key]');
  if (!button) return;
  const { key, step } = button.dataset;
  const next = Math.min(99, cart.get(key) + Number(step));
  if (next === 0) cart.delete(key);
  else cart.set(key, next);
  updateBag();
  const replacement = [...lines.querySelectorAll('button')].find(item => item.dataset.key === key && item.dataset.step === step);
  (replacement || bagDialog.querySelector('.close button')).focus();
});
checkout.addEventListener('click', () => {
  if (!cart.size) return;
  cart.clear();
  updateBag();
  bagDialog.close();
  showNotice('Тестовый заказ оформлен.');
});
showProducts('all');
updateBag();
