/* ============================================================
   LGPSM — общая логика: корзина, шторки, тосты, фон-прожектор
   Корзина живёт в localStorage, поэтому переживает переход
   между страницами (лендинг <-> каталог).
   ============================================================ */

(function (global) {
  'use strict';

  var ICONS = {
    bag: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M6 2 3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4z"/><path d="M3 6h18"/><path d="M16 10a4 4 0 0 1-8 0"/></svg>',
    arrow: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M7 7h10v10"/><path d="M7 17 17 7"/></svg>',
    x: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M18 6 6 18"/><path d="M6 6l12 12"/></svg>',
    chevron: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="m9 18 6-6-6-6"/></svg>',
    check: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6 9 17l-5-5"/></svg>'
  };

  // Все каталожные данные ниже сейчас статичны и доверенные, но рендерятся
  // через innerHTML — экранируем на входе, чтобы паттерн оставался безопасным
  // и после того, как сюда добавят что-то пользовательское (поиск, кастом-текст и т.п.).
  function escapeHtml(str) {
    return String(str).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  /* ---------------- ДАННЫЕ ---------------- */

  var CATALOG = [
    { id: 'overcoat', title: 'CYBER-TEX OVERCOAT', price: 850, tag: 'LIMITED EDITION' },
    { id: 'hoodie', title: 'GEO-MESH TECH HOODIE', price: 320, tag: 'NEW DROP' },
    { id: 'trousers', title: 'ORBITAL TAPERED TROUSERS', price: 290, tag: 'IN STOCK' },
    { id: 'vest', title: 'MODULAR ALL-WEATHER VEST', price: 410, tag: 'PRE-ORDER' }
  ];

  /* Вещи на модели. Координаты — проценты внутри кадра 4:5,
     подобраны по исходнику 1920×960 с центральным кропом. */
  var LOOK = [
    { id:'hairwrap', x:52, y:8,  title:'FILAMENT HAIR WRAP', price:95,  tag:'ACCESSORY',
      desc:'Невесомая нить-обмотка из переработанного полимера. Держит форму без фиксирующих средств и не путает волосы.',
      spec:{ Material:'Recycled polymer filament', Weight:'12 g', Care:'Wipe clean' } },
    { id:'facemask', x:53, y:44, title:'AERO-SHIELD FACE MASK', price:240, tag:'LIMITED EDITION',
      desc:'Полужёсткая маска с воздушным контуром. Литой каркас распределяет давление по скулам, фильтрующий слой сменный.',
      spec:{ Material:'Thermo-formed resin', Filter:'Replaceable N95 insert', Fit:'Adjustable strap' } },
    { id:'harness',  x:53, y:87, title:'CYBER-TEX BODY HARNESS', price:680, tag:'SERIES 03',
      desc:'Несущий каркас верха: рёбра жёсткости повторяют линию грудной клетки, ткань между ними тянется в четырёх направлениях.',
      spec:{ Material:'Cyber-tex 4-way stretch', Structure:'Bonded rib frame', Sizes:'XS – XL' } },
    { id:'shoulder', x:79, y:81, title:'ORBITAL SHOULDER PLATE', price:310, tag:'NEW DROP',
      desc:'Съёмная накладка на плечо. Крепится магнитами к харнессу, снимается одним движением.',
      spec:{ Material:'Matte composite', Mount:'Magnetic', Weight:'85 g' } }
  ];

  var COLLECTIONS = [
    { n: 'SERIES 01', t: 'SYNTHETIC HORIZONS', d: 'Ultra-durable weather-sealed fabrics with minimalist silhouette architecture.' },
    { n: 'SERIES 02', t: 'KINETIC FORM', d: 'Ergonomic streetwear designed for maximum mobility and temperature equilibrium.' },
    { n: 'SERIES 03', t: 'MONOCHROME ZERO', d: 'Pure black and white structural tailoring crafted from 100% recycled polymers.' }
  ];

  var JOURNAL = [
    { d: 'AUG 2026', t: 'THE ARCHITECTURE OF NEXT-GEN TEXTILES', r: '4 MIN READ' },
    { d: 'JUL 2026', t: 'CIRCULAR DESIGN IN HIGH-END APPAREL', r: '6 MIN READ' },
    { d: 'JUN 2026', t: 'MINIMALISM AS A FUNCTIONAL STATEMENT', r: '3 MIN READ' }
  ];

  /* ---------------- КОРЗИНА ---------------- */

  var KEY = 'lgpsm_cart';
  var cart = [];
  var MAX_BAG_ITEMS = 99;

  function findItem(id) {
    return CATALOG.concat(LOOK).find(function (item) { return item.id === id; });
  }

  try {
    var saved = JSON.parse(localStorage.getItem(KEY) || '[]');
    if (Array.isArray(saved)) {
      cart = saved.map(function (entry) {
        return findItem(typeof entry === 'string' ? entry : entry && entry.id);
      }).filter(Boolean).slice(0, MAX_BAG_ITEMS);
    }
  } catch (e) {
    cart = []; // приватный режим или битые данные — просто начинаем с пустой
  }

  function save() {
    try { localStorage.setItem(KEY, JSON.stringify(cart.map(function (item) { return item.id; }))); } catch (e) {}
    paintBadge();
    if (document.querySelector('#drawer-cart.on')) renderCart();
  }

  function paintBadge() {
    document.querySelectorAll('.cart-badge').forEach(function (b) {
      b.textContent = cart.length;
      b.classList.toggle('on', cart.length > 0);
    });
  }

  function add(id) {
    var item = findItem(id);
    if (!item) return;
    if (cart.length >= MAX_BAG_ITEMS) {
      toast('Your shopping bag is full.');
      return;
    }
    cart.push(item);
    save();
    toast('Added "' + item.title + '" to your shopping bag.');
  }

  function removeAt(i) {
    if (!Number.isInteger(i) || i < 0 || i >= cart.length) return;
    cart.splice(i, 1);
    save();
  }

  /* ---------------- ТОСТ ---------------- */

  var toastEl, toastTimer;

  function toast(msg) {
    if (!toastEl) {
      toastEl = document.createElement('div');
      toastEl.className = 'toast';
      document.body.appendChild(toastEl);
    }
    toastEl.innerHTML = '<span style="width:1.1rem;height:1.1rem;display:block">' + ICONS.check + '</span><span></span>';
    toastEl.lastChild.textContent = msg;
    requestAnimationFrame(function () { toastEl.classList.add('on'); });
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { toastEl.classList.remove('on'); }, 3000);
  }

  /* ---------------- ШТОРКИ ---------------- */

  function open(id) {
    closeAll();
    var d = document.getElementById('drawer-' + id);
    if (!d) return;
    if (id === 'cart') renderCart();
    d.classList.add('on');
    // Закрытая шторка держит inert постоянно (кнопки внутри есть в DOM,
    // но визуально уехали за край экрана) — снятие inert делает их
    // фокусируемыми и видимыми для скринридера ровно на время открытия
    // (axe-core: aria-hidden-focus, serious — старый aria-hidden такого
    // не давал, потому что не трогал focusability сам по себе).
    d.inert = false;
    document.getElementById('backdrop').classList.add('on');
  }

  function closeAll() {
    document.querySelectorAll('.drawer').forEach(function (d) {
      d.classList.remove('on');
      d.inert = true;
    });
    var b = document.getElementById('backdrop');
    if (b) b.classList.remove('on');
  }

  function renderCart() {
    var body = document.querySelector('#drawer-cart .drawer-body');
    var foot = document.querySelector('#drawer-cart .drawer-foot');
    if (!body) return;

    if (!cart.length) {
      body.innerHTML = '<div class="empty"><span style="width:2rem;height:2rem;display:block">' + ICONS.bag + '</span>Your shopping bag is empty.</div>';
      foot.innerHTML = '<div class="drawer-note">LGPSM © 2026 — FUTURE FORWARD FASHION</div>';
      return;
    }

    var total = cart.reduce(function (s, i) { return s + i.price; }, 0);
    body.innerHTML = cart.map(function (i, idx) {
      return '<div class="row"><div><h3>' + escapeHtml(i.title) + '</h3><div class="price">$' + i.price + '</div></div>' +
             '<button class="row-remove" data-remove="' + idx + '">Remove</button></div>';
    }).join('');

    foot.innerHTML = '<div style="display:flex;justify-content:space-between;font-size:var(--body);font-weight:600;text-transform:uppercase;letter-spacing:.1em;margin-bottom:1rem">' +
                     '<span>Total</span><span>$' + total + '</span></div>' +
                     '<button class="btn-solid" id="checkout">Checkout now <span style="width:1rem;height:1rem;display:block">' + ICONS.chevron + '</span></button>';
  }

  /* ---------------- ФОН С ПРОЖЕКТОРОМ ---------------- */

  function initReveal() {
    var wrap = document.querySelector('.reveal-bg');
    if (!wrap) return;
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;

    var top = document.getElementById('revealTop');
    var grid = document.getElementById('revealGrid');
    var mouse = { x: innerWidth / 2, y: innerHeight / 2 };
    var smooth = { x: mouse.x, y: mouse.y };
    var gridOff = { x: 0, y: 0 };
    var cell = 48;

    function sizeGrid() {
      cell = Math.round(Math.min(64, Math.max(36, innerWidth * 0.028)));
      if (grid) {
        var p = grid.querySelector('pattern');
        p.setAttribute('width', cell);
        p.setAttribute('height', cell);
        p.querySelector('path').setAttribute('d', 'M ' + cell + ' 0 L 0 0 0 ' + cell);
      }
    }
    sizeGrid();
    addEventListener('resize', sizeGrid, { passive: true });

    addEventListener('mousemove', function (e) {
      mouse.x = e.clientX; mouse.y = e.clientY;
    }, { passive: true });

    function frame() {
      // Сглаживание с коэффициентом 0.1 — прожектор догоняет курсор мягко.
      smooth.x += (mouse.x - smooth.x) * 0.1;
      smooth.y += (mouse.y - smooth.y) * 0.1;

      var r = Math.round(Math.min(420, Math.max(160, innerWidth * 0.16)));

      // Маска градиентом вместо canvas.toDataURL() на каждом кадре:
      // те же стопы и радиус, но без пересоздания data-URL 60 раз в секунду.
      var m = 'radial-gradient(circle ' + r + 'px at ' + smooth.x + 'px ' + smooth.y + 'px,' +
              'rgba(255,255,255,1) 0%,rgba(255,255,255,1) 40%,rgba(255,255,255,.75) 60%,' +
              'rgba(255,255,255,.4) 75%,rgba(255,255,255,.12) 88%,rgba(255,255,255,0) 100%)';
      top.style.webkitMaskImage = m;
      top.style.maskImage = m;

      if (grid) {
        var cx = smooth.x / innerWidth - 0.5, cy = smooth.y / innerHeight - 0.5;
        gridOff.x += (cx * 16 - gridOff.x) * 0.06;
        gridOff.y += (cy * 16 - gridOff.y) * 0.06;
        var p = grid.querySelector('pattern');
        p.setAttribute('x', gridOff.x.toFixed(2));
        p.setAttribute('y', gridOff.y.toFixed(2));
      }
      requestAnimationFrame(frame);
    }
    frame();
  }

  /* ---------------- РАЗМЕТКА ШТОРОК ---------------- */

  function buildDrawers() {
    if (document.getElementById('backdrop')) return;

    function drawer(id, title, sub, body, foot) {
      return '<aside class="drawer" id="drawer-' + id + '" inert>' +
             '<div class="drawer-hd"><h2>' + title + '</h2>' +
             '<button class="drawer-close" aria-label="Close" style="width:var(--icon);height:var(--icon)">' + ICONS.x + '</button></div>' +
             '<div class="drawer-sub">' + sub + '</div>' +
             '<div class="drawer-body">' + body + '</div>' +
             '<div class="drawer-foot">' + foot + '</div></aside>';
    }

    var note = '<div class="drawer-note">LGPSM © 2026 — FUTURE FORWARD FASHION</div>';

    var shop = CATALOG.map(function (i) {
      return '<div class="row"><div><span class="tag">' + escapeHtml(i.tag) + '</span><h3>' + escapeHtml(i.title) + '</h3>' +
             '<div class="price">$' + i.price + '</div></div>' +
             '<button class="row-add" data-add="' + escapeHtml(i.id) + '">Add</button></div>';
    }).join('');

    var coll = COLLECTIONS.map(function (c) {
      return '<div class="row" style="flex-direction:column;align-items:flex-start;gap:.25rem">' +
             '<span class="tag">' + escapeHtml(c.n) + '</span><h3>' + escapeHtml(c.t) + '</h3><p class="desc">' + escapeHtml(c.d) + '</p></div>';
    }).join('');

    var jour = JOURNAL.map(function (j) {
      return '<div class="row" style="flex-direction:column;align-items:flex-start;gap:.25rem">' +
             '<span class="tag">' + escapeHtml(j.d) + '</span><h3>' + escapeHtml(j.t) + '</h3><span class="tag" style="margin:0">' + escapeHtml(j.r) + '</span></div>';
    }).join('');

    var html = '<div class="backdrop" id="backdrop"></div>' +
      drawer('shop', 'Catalog', 'Featured Garments', shop, note) +
      drawer('collections', 'Archive 2026', 'Season Lineup', coll, note) +
      drawer('journal', 'Editorial', 'Latest Dispatches', jour, note) +
      drawer('cart', 'Shopping Bag', 'Your Selection', '', note);

    document.body.insertAdjacentHTML('beforeend', html);
  }

  /* ---------------- СОБЫТИЯ ---------------- */

  function init() {
    buildDrawers();
    paintBadge();
    initReveal();

    // Мобильное меню шапки: на узких экранах Shop/Collections/Journal/Look
    // не помещаются рядом с корзиной, поэтому прячутся под гамбургер.
    var burger = document.getElementById('navBurger');
    var navLinks = document.getElementById('navLinks');
    if (burger && navLinks) {
      burger.addEventListener('click', function () {
        var isOpen = navLinks.classList.toggle('open');
        burger.classList.toggle('open', isOpen);
        burger.setAttribute('aria-expanded', String(isOpen));
      });
      document.addEventListener('click', function (e) {
        if (!navLinks.classList.contains('open')) return;
        if (navLinks.contains(e.target) || burger.contains(e.target)) return;
        navLinks.classList.remove('open');
        burger.classList.remove('open');
        burger.setAttribute('aria-expanded', 'false');
      });
    }

    document.addEventListener('click', function (e) {
      var t = e.target.closest('[data-open]');
      if (t) {
        open(t.dataset.open);
        if (navLinks) {
          navLinks.classList.remove('open');
          if (burger) { burger.classList.remove('open'); burger.setAttribute('aria-expanded', 'false'); }
        }
        return;
      }

      if (e.target.closest('.drawer-close') || e.target.id === 'backdrop') { closeAll(); return; }

      var a = e.target.closest('[data-add]');
      if (a) {
        add(a.dataset.add);
        return;
      }

      var r = e.target.closest('[data-remove]');
      if (r) { removeAt(+r.dataset.remove); return; }

      if (e.target.closest('#checkout')) {
        toast('Order submitted successfully!');
        cart = []; save(); closeAll();
      }
    });

    addEventListener('keydown', function (e) { if (e.key === 'Escape') closeAll(); });
  }

  global.LGPSM = {
    ICONS: ICONS, CATALOG: CATALOG, LOOK: LOOK, COLLECTIONS: COLLECTIONS, JOURNAL: JOURNAL,
    add: add, toast: toast, open: open, init: init, escapeHtml: escapeHtml
  };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})(window);
