/* ============================================================
   AMBLE — общие скрипты: меню, появление блоков,
   активная карточка в разделе «Особенности», форма контактов
   ============================================================ */

(function () {
  'use strict';

  /* ---------- Плавающее меню ---------- */

  var burger = document.getElementById('burger');
  var drop = document.getElementById('navDrop');

  if (burger && drop) {
    burger.addEventListener('click', function () {
      var open = drop.classList.toggle('open');
      burger.classList.toggle('open', open);
      if (open) {
        drop.classList.remove('anim-fade-in-down');
        void drop.offsetWidth; // перезапуск CSS-анимации
        drop.classList.add('anim-fade-in-down');
      }
    });

    document.addEventListener('click', function (e) {
      if (!drop.classList.contains('open')) return;
      if (drop.contains(e.target) || burger.contains(e.target)) return;
      drop.classList.remove('open');
      burger.classList.remove('open');
    });
  }

  /* ---------- Появление блоков при скролле ---------- */

  var reveals = document.querySelectorAll('.reveal');
  if (reveals.length) {
    var io = new IntersectionObserver(
      function (entries) {
        entries.forEach(function (entry) {
          if (!entry.isIntersecting) return;
          entry.target.classList.add('vis');
          io.unobserve(entry.target);
        });
      },
      { threshold: 0, rootMargin: '-40px' }
    );
    reveals.forEach(function (el) { io.observe(el); });
  }

  /* ---------- Раздел «Особенности»: карточки + активный пункт меню ---------- */

  var cards = document.querySelectorAll('.feat-card');
  var navBtns = document.querySelectorAll('.feat-nav button');

  if (cards.length) {
    var revealIO = new IntersectionObserver(
      function (entries) {
        entries.forEach(function (e) {
          if (e.isIntersecting) e.target.classList.add('in');
        });
      },
      { threshold: 0.15 }
    );
    cards.forEach(function (c) { revealIO.observe(c); });

    if (navBtns.length) {
      var activeIO = new IntersectionObserver(
        function (entries) {
          entries.forEach(function (e) {
            if (!e.isIntersecting) return;
            var idx = [].indexOf.call(cards, e.target);
            navBtns.forEach(function (b, i) { b.classList.toggle('active', i === idx); });
          });
        },
        { threshold: 0.6 }
      );
      cards.forEach(function (c) { activeIO.observe(c); });

      navBtns.forEach(function (btn, i) {
        btn.addEventListener('click', function () {
          cards[i].scrollIntoView({ behavior: 'smooth', block: 'center' });
        });
      });
    }
  }

  /* ---------- Форма контактов (демо: без реальной отправки) ---------- */

  var form = document.getElementById('bookForm');
  if (form) {
    form.addEventListener('submit', function (e) {
      e.preventDefault();
      form.style.display = 'none';
      var ok = document.getElementById('formSuccess');
      if (ok) ok.classList.add('on');
    });
  }
})();
