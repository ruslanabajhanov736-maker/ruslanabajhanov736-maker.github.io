const CART_KEY = 'demo_shop_cart';
const MAX_CART_QUANTITY = 99;

function fmt(n) { return n.toLocaleString('ru-RU') + ' ₽'; }

function getCart() {
  try {
    const saved = JSON.parse(localStorage.getItem(CART_KEY));
    if (!Array.isArray(saved)) return [];
    const quantities = new Map();
    for (const item of saved) {
      if (!item || !findProduct(item.id) || !Number.isSafeInteger(item.qty) || item.qty < 1) continue;
      quantities.set(item.id, Math.min(MAX_CART_QUANTITY, (quantities.get(item.id) || 0) + item.qty));
    }
    return [...quantities].map(([id, qty]) => ({ id, qty }));
  } catch {
    return [];
  }
}

function saveCart(cart) {
  localStorage.setItem(CART_KEY, JSON.stringify(cart));
  updateCartBadge();
}

function findProduct(id) {
  return SHOP_PRODUCTS.find(p => p.id === id);
}

function addToCart(id, qty = 1) {
  if (!findProduct(id) || !Number.isSafeInteger(qty) || qty < 1) return;
  const cart = getCart();
  const existing = cart.find(i => i.id === id);
  if (existing) existing.qty = Math.min(MAX_CART_QUANTITY, existing.qty + qty);
  else cart.push({ id, qty: Math.min(MAX_CART_QUANTITY, qty) });
  saveCart(cart);
}

function changeQty(id, delta) {
  const cart = getCart();
  const item = cart.find(i => i.id === id);
  if (!item) return;
  if (!Number.isSafeInteger(delta)) return;
  item.qty = Math.min(MAX_CART_QUANTITY, item.qty + delta);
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
