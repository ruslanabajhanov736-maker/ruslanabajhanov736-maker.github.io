/* ============================================================
   info — общие скрипты
   Меню · появление при скролле · лента работ ·
   посимвольный текст · стопка кейсов · магнитные кнопки
   ============================================================ */

(function () {
  'use strict';

  // Живой запрос, а не снимок на старте: значение проверяется в момент
  // вызова, поэтому смена настройки (или её позднее применение браузером)
  // не отключает анимации навсегда.
  var motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');

  function motionOff() {
    return motionQuery.matches;
  }

  /* ---------- Мобильное меню ---------- */

  var navToggle = document.getElementById('navToggle');
  var navLinks = document.querySelector('.nav-links');

  if (navToggle && navLinks) {
    navToggle.addEventListener('click', function () {
      navToggle.classList.toggle('open');
      navLinks.classList.toggle('open');
    });
    navLinks.querySelectorAll('a').forEach(function (a) {
      a.addEventListener('click', function () {
        navToggle.classList.remove('open');
        navLinks.classList.remove('open');
      });
    });
  }

  /* ---------- Появление блоков при скролле ---------- */

  var reveals = document.querySelectorAll('.reveal');

  if (reveals.length) {
    var io = new IntersectionObserver(
      function (entries) {
        entries.forEach(function (entry) {
          if (!entry.isIntersecting) return;
          var delay = parseFloat(entry.target.dataset.delay || 0) * 1000;
          setTimeout(function () {
            entry.target.classList.add('visible');
          }, delay);
          io.unobserve(entry.target);
        });
      },
      { threshold: 0, rootMargin: '50px' }
    );
    reveals.forEach(function (el) {
      io.observe(el);
    });

    // Подстраховка: если IntersectionObserver почему-то не сработал.
    setTimeout(function () {
      reveals.forEach(function (el) {
        el.classList.add('visible');
      });
    }, 2500);
  }

  /* ---------- Лента работ: едет от скролла страницы ---------- */

  var marquee = document.querySelector('.marquee');
  var track1 = document.querySelector('.mq-track[data-dir="1"]');
  var track2 = document.querySelector('.mq-track[data-dir="-1"]');

  // Плитки в разметке лежат в одном экземпляре — размножаем до трёх,
  // чтобы лента не заканчивалась при прокрутке.
  [track1, track2].forEach(function (track) {
    if (!track) return;
    var original = track.innerHTML;
    track.innerHTML = original + original + original;
  });

  function updateMarquee() {
    if (!marquee || !track1 || !track2) return;
    var top = marquee.getBoundingClientRect().top + window.scrollY;
    var offset = (window.scrollY - top + window.innerHeight) * 0.3;
    var shift = offset - 200;
    track1.style.transform = 'translateX(' + shift + 'px)';
    track2.style.transform = 'translateX(' + -shift + 'px)';
  }

  /* ---------- Текст, проявляющийся по буквам ---------- */

  var charText = document.querySelector('[data-chars]');
  var chars = [];

  if (charText) {
    // Разбиваем по словам, чтобы перенос строк остался нормальным,
    // а внутри слова — по буквам.
    var words = charText.textContent.trim().split(/\s+/);
    charText.textContent = '';

    words.forEach(function (word, wi) {
      var wordEl = document.createElement('span');
      wordEl.style.whiteSpace = 'nowrap';
      wordEl.style.display = 'inline-block';

      word.split('').forEach(function (letter) {
        var span = document.createElement('span');
        span.className = 'ch';
        span.textContent = letter;
        wordEl.appendChild(span);
        chars.push(span);
      });

      charText.appendChild(wordEl);

      if (wi < words.length - 1) {
        charText.appendChild(document.createTextNode(' '));
        // Пробел тоже занимает позицию в прогрессе — иначе буквы съезжают.
        chars.push(null);
      }
    });
  }

  function updateChars() {
    if (!charText || !chars.length) return;

    var rect = charText.getBoundingClientRect();
    var vh = window.innerHeight;
    // Прогресс от «верх блока на 80% экрана» до «низ блока на 20% экрана».
    var travel = vh * 0.6 + rect.height;
    var p = (vh * 0.8 - rect.top) / travel;
    p = Math.max(0, Math.min(1, p));

    var head = p * chars.length;

    chars.forEach(function (span, i) {
      if (!span) return;
      var local = Math.max(0, Math.min(1, head - i));
      span.style.opacity = 0.2 + 0.8 * local;
    });
  }

  /* ---------- Стопка кейсов: карточки уменьшаются друг под другом ---------- */

  var stack = document.querySelector('.case-stack');
  var cards = stack ? stack.querySelectorAll('.case-card') : [];

  function updateCards() {
    if (!stack || !cards.length) return;
    // На мобильных карточки идут просто в столбик — масштаб не трогаем.
    if (window.innerWidth <= 640) return;

    var rect = stack.getBoundingClientRect();
    var total = cards.length;
    var scrollable = rect.height - window.innerHeight;
    if (scrollable <= 0) return;

    var p = Math.max(0, Math.min(1, -rect.top / scrollable));

    cards.forEach(function (card, i) {
      var targetScale = 1 - (total - 1 - i) * 0.03;
      var start = i / total;
      var local = Math.max(0, Math.min(1, (p - start) / (1 - start)));
      var scale = 1 + (targetScale - 1) * local;
      card.style.transform = 'scale(' + scale + ')';
    });
  }

  /* ---------- Превью демо-страниц: вписываем 1280px в ширину плитки ---------- */

  var frames = document.querySelectorAll('.case-frame iframe');

  function scaleFrames() {
    frames.forEach(function (frame) {
      var box = frame.parentElement.getBoundingClientRect();
      if (!box.width) return;
      frame.style.transform = 'scale(' + box.width / 1280 + ')';
    });
  }

  if (frames.length) {
    scaleFrames();
    window.addEventListener('resize', scaleFrames, { passive: true });
    window.addEventListener('load', scaleFrames);
  }

  /* ---------- Один общий обработчик скролла ---------- */

  var ticking = false;

  function onScroll() {
    if (ticking || motionOff()) return;
    ticking = true;
    window.requestAnimationFrame(function () {
      updateMarquee();
      updateChars();
      updateCards();
      ticking = false;
    });
  }

  window.addEventListener('scroll', onScroll, { passive: true });
  window.addEventListener('resize', onScroll, { passive: true });
  window.addEventListener('load', onScroll);
  onScroll();

  /* ---------- Магнитные кнопки ---------- */

  var magnets = document.querySelectorAll('.btn-cta');

  if (magnets.length && window.matchMedia('(hover: hover)').matches) {
    var PADDING = 150;
    var STRENGTH = 3;

    window.addEventListener(
      'mousemove',
      function (e) {
        if (motionOff()) return;
        magnets.forEach(function (el) {
          var r = el.getBoundingClientRect();
          var cx = r.left + r.width / 2;
          var cy = r.top + r.height / 2;
          var dx = Math.abs(cx - e.clientX);
          var dy = Math.abs(cy - e.clientY);

          if (dx < r.width / 2 + PADDING && dy < r.height / 2 + PADDING) {
            el.style.transition = 'transform 0.3s ease-out, filter 0.3s';
            el.style.transform =
              'translate3d(' +
              (e.clientX - cx) / STRENGTH +
              'px,' +
              (e.clientY - cy) / STRENGTH +
              'px,0)';
          } else if (el.style.transform) {
            el.style.transition = 'transform 0.6s ease-in-out, filter 0.3s';
            el.style.transform = '';
          }
        });
      },
      { passive: true }
    );
  }

  /* ---------- Персонаж следит за курсором ---------- */

  var mascot = document.querySelector('.mascot');

  if (mascot && window.matchMedia('(hover: hover)').matches) {
    var head = mascot.querySelector('.mascot-head');
    var eyes = mascot.querySelector('.mascot-eyes');
    var body = mascot.querySelector('.mascot-body');

    function clamp(v, limit) {
      return Math.max(-limit, Math.min(limit, v));
    }

    window.addEventListener(
      'mousemove',
      function (e) {
        // Пока блок не проявился, трансформ занят анимацией появления.
        if (motionOff() || !mascot.classList.contains('visible')) return;

        var r = mascot.getBoundingClientRect();
        var dx = e.clientX - (r.left + r.width / 2);
        var dy = e.clientY - (r.top + r.height / 2);

        // Чем дальше от центра — тем сильнее смещение, но с потолком:
        // иначе персонаж уезжает из композиции.
        mascot.style.transform =
          'translate3d(' + clamp(dx / 10, 30) + 'px,' + clamp(dy / 16, 18) + 'px,0)';

        if (body) {
          body.style.transform = 'translate(' + clamp(dx / 40, 6) + 'px,0)';
        }
        if (head) {
          head.style.transform =
            'translate(' + clamp(dx / 22, 11) + 'px,' + clamp(dy / 30, 7) + 'px) ' +
            'rotate(' + clamp(dx / 110, 6) + 'deg)';
        }
        if (eyes) {
          eyes.style.transform =
            'translate(' + clamp(dx / 16, 7) + 'px,' + clamp(dy / 22, 5) + 'px)';
        }
      },
      { passive: true }
    );

    // Курсор ушёл со страницы — персонаж возвращается в исходную позу.
    document.addEventListener('mouseleave', function () {
      mascot.style.transform = '';
      [body, head, eyes].forEach(function (part) {
        if (part) part.style.transform = '';
      });
    });
  }
})();
