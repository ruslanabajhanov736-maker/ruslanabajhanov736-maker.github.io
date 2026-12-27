(() => {
  const stage = document.querySelector('#book-stage');
  const book = stage.querySelector('.book-object');
  const leaves = [...book.querySelectorAll('.book-leaf')];
  const pager = stage.closest('.book-viewport').querySelector('.book-pager');
  const project = pager.querySelector('a');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const compact = matchMedia('(max-width: 700px)');
  let current = 0, frame = 0, timer;

  function layout() {
    frame = 0;
    const rect = stage.getBoundingClientRect();
    const open = reduced.matches || stage.parentElement.contains(document.activeElement);
    const t = Math.max(0, Math.min(1, (innerHeight * .7 - rect.top) / (innerHeight * .28 + rect.height * .32)));
    const spread = open ? 1 : t * t * (3 - 2 * t);
    const half = Math.floor(leaves.length / 2);
    leaves.forEach((leaf, index) => {
      const i = (index - current + leaves.length + half) % leaves.length - half;
      leaf.hidden = Math.abs(i) > (compact.matches ? 1 : 2);
      if (leaf.hidden) return;
      leaf.style.setProperty('--x', i * spread * (compact.matches ? 94 : 113) + '%');
      leaf.style.setProperty('--y', (i * 13 * (1 - spread) + (Math.abs(i) === 1 ? -10 : 4) * spread) + '%');
      leaf.style.setProperty('--z', -Math.abs(i) * 32 + 'px');
      leaf.style.setProperty('--tilt', -62 * (1 - spread) + 'deg');
      leaf.style.setProperty('--yaw', -i * spread * 5 + 'deg');
      leaf.style.setProperty('--bank', i * spread * 2 + (1 - spread) * -22 + 'deg');
    });
  }

  function turn(step) {
    book.classList.add('switching');
    clearTimeout(timer);
    timer = setTimeout(() => book.classList.remove('switching'), 440);
    leaves[current].removeAttribute('data-current');
    current = (current + step + leaves.length) % leaves.length;
    const leaf = leaves[current];
    leaf.setAttribute('data-current', '');
    project.href = leaf.getAttribute('href');
    project.textContent = leaf.getAttribute('aria-label').split(' — ')[0] + ' ↗';
    if (book.contains(document.activeElement)) project.focus({preventScroll: true});
    layout();
  }

  pager.querySelectorAll('button').forEach(button => {
    button.addEventListener('click', () => turn(Number(button.dataset.step)));
  });
  stage.parentElement.addEventListener('keydown', event => {
    if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
      event.preventDefault();
      turn(event.key === 'ArrowLeft' ? -1 : 1);
    }
  });
  let start;
  stage.addEventListener('touchstart', event => {
    start = event.touches.length === 1 ? event.touches[0] : null;
  }, { passive: true });
  stage.addEventListener('touchend', event => {
    if (!start) return;
    const end = event.changedTouches[0];
    const dx = end.clientX - start.clientX;
    if (Math.abs(dx) > Math.max(45, Math.abs(end.clientY - start.clientY) * 2)) turn(dx < 0 ? 1 : -1);
    start = null;
  }, { passive: true });
  function queue() {
    if (!frame) frame = requestAnimationFrame(layout);
  }
  stage.parentElement.addEventListener('focusin', queue);
  window.addEventListener('scroll', queue, { passive: true });
  window.addEventListener('resize', queue);
  reduced.addEventListener('change', queue);
  pager.hidden = false;
  stage.classList.add('is-ready');
  layout();
})();
