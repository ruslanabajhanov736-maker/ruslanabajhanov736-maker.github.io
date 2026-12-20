(() => {
  const stage = document.querySelector('#book-stage');
  const scene = stage.closest('.book-scene');
  const leaves = [...stage.querySelectorAll('.book-leaf')];
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const compact = window.matchMedia('(max-width: 600px)');
  const angles = [-142, -63, 21, 104, 162, -102, -173, -25, 59, 133];
  let frame = 0;
  let pointerX = 0;
  let pointerY = 0;
  let yaw = 0;
  let pitch = 0;
  let current = 0;
  let turn = 0;
  let targetTurn = 0;
  const pager = scene.querySelector('.book-pager');
  const projectLink = pager.querySelector('a');

  pager.querySelectorAll('button').forEach(button => {
    button.addEventListener('click', () => {
      leaves[current].removeAttribute('data-current');
      current = (current + Number(button.dataset.step) + leaves.length) % leaves.length;
      const leaf = leaves[current];
      leaf.setAttribute('data-current', '');
      projectLink.href = leaf.href;
      projectLink.textContent = leaf.getAttribute('aria-label').split(' — ')[0] + ' ↗';
      const delta = -angles[current] - targetTurn;
      targetTurn += ((delta % 360 + 540) % 360) - 180;
      queue();
    });
  });
  pager.hidden = false;

  leaves.forEach(leaf => {
    const back = leaf.firstElementChild.cloneNode(true);
    back.classList.add('book-face--back');
    back.setAttribute('aria-hidden', 'true');
    leaf.append(back);
  });

  function render() {
    frame = 0;
    if (compact.matches) return;
    const still = reducedMotion.matches;
    const stageTop = stage.getBoundingClientRect().top;
    const scroll = still ? 0 : Math.min(1, Math.max(0, (window.innerHeight * .55 - stageTop) / window.innerHeight));
    yaw += ((still ? 0 : pointerX) - yaw) * .12;
    pitch += ((still ? 0 : pointerY) - pitch) * .12;
    turn = still ? targetTurn : turn + (targetTurn - turn) * .14;
    stage.style.setProperty('--spin', (scroll * 190 + yaw * 19 + turn) + 'deg');
    stage.style.setProperty('--pitch', (12 + scroll * 15 + pitch * 13) + 'deg');
    stage.style.setProperty('--bank', (-23 + scroll * 15) + 'deg');
    leaves.forEach((leaf, index) => {
      const flutter = 22 * Math.sin(scroll * Math.PI) * Math.sin(index * 1.9 + scroll * 5);
      const turning = 12 * Math.sin((targetTurn - turn) * Math.PI / 180);
      leaf.style.setProperty('--leaf-angle', (angles[index] + flutter + (index === current && !still ? turning : 0)) + 'deg');
      leaf.style.setProperty('--page-shade', index === current && !still ? String(Math.abs(turning) / 65) : '0');
    });
    if (!still && (Math.abs(targetTurn - turn) > .1 || Math.abs(pointerX - yaw) + Math.abs(pointerY - pitch) > .006)) queue();
  }
  function queue() {
    if (!frame) frame = requestAnimationFrame(render);
  }
  stage.addEventListener('pointermove', event => {
    if (event.pointerType !== 'mouse' || reducedMotion.matches) return;
    const rect = stage.getBoundingClientRect();
    pointerX = (event.clientX - rect.left) / rect.width - .5;
    pointerY = (event.clientY - rect.top) / rect.height - .5;
    queue();
  });
  stage.addEventListener('pointerleave', () => {
    pointerX = pointerY = 0;
    queue();
  });
  window.addEventListener('scroll', () => { if (!compact.matches) queue(); }, { passive: true });
  window.addEventListener('resize', queue);
  reducedMotion.addEventListener('change', queue);
  render();
  stage.classList.add('is-ready');
})();
