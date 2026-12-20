const CART_KEY = 'demo_shop_cart';

function fmt(n) { return n.toLocaleString('ru-RU') + ' ₽'; }

function getCart() {
  try { return JSON.parse(localStorage.getItem(CART_KEY)) || []; }
  catch (e) { return []; }
}

function saveCart(cart) {
  localStorage.setItem(CART_KEY, JSON.stringify(cart));
  updateCartBadge();
}

function findProduct(id) {
  return SHOP_PRODUCTS.find(p => p.id === id);
}

function addToCart(id, qty) {
  qty = qty || 1;
  const cart = getCart();
  const existing = cart.find(i => i.id === id);
  if (existing) existing.qty += qty;
  else cart.push({ id, qty });
  saveCart(cart);
}

function changeQty(id, delta) {
  const cart = getCart();
  const item = cart.find(i => i.id === id);
  if (!item) return;
  item.qty += delta;
  const next = item.qty <= 0 ? cart.filter(i => i.id !== id) : cart;
  saveCart(next);
  if (typeof renderCartPage === 'function') renderCartPage();
}

function removeFromCart(id) {
  saveCart(getCart().filter(i => i.id !== id));
  if (typeof renderCartPage === 'function') renderCartPage();
}

function cartCount() {
  return getCart().reduce((s, i) => s + i.qty, 0);
}

function cartTotal() {
  return getCart().reduce((s, i) => {
    const p = findProduct(i.id);
    return p ? s + p.price * i.qty : s;
  }, 0);
}

function updateCartBadge() {
  const el = document.getElementById('cartCount');
  if (el) el.textContent = cartCount();
}

window.addEventListener('DOMContentLoaded', updateCartBadge);
