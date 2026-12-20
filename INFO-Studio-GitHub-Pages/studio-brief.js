(() => {
  const form = document.querySelector('.studio-brief form');
  const type = form.elements.type;
  const reference = form.querySelector('.brief-reference');
  const projects = new Map([
    ['info', ['INFO Studio', 'visit']],
    ['studio', ['Michael Smith', 'visit']],
    ['fashion', ['LGPSM', 'shop']],
    ['amble', ['Amble', 'business']],
    ['lumen', ['LUMEN', 'shop']],
    ['forma', ['FORMA', 'shop']],
    ['arch', ['ПЛАН 24', 'visit']],
    ['photo', ['ЛЕРА ВЕЙС', 'visit']],
    ['bike', ['ВТОРОЙ ХОД', 'landing']],
    ['clay', ['ГЛИНА И ТЕПЛО', 'landing']],
  ]);
  const project = projects.get(new URLSearchParams(location.search).get('project'));
  if (project) {
    type.value = project[1];
    reference.textContent = 'Пример проекта — ' + project[0];
    reference.hidden = false;
  }
  form.addEventListener('submit', event => {
    event.preventDefault();
    const note = form.elements.note.value.trim();
    const message = [
      'Здравствуйте! Хочу обсудить проект.',
      'Формат: ' + type.selectedOptions[0].textContent,
      project && 'Пример: ' + project[0],
      note && 'Задача: ' + note,
    ].filter(Boolean).join('\n');
    const link = new URL('https://t.me/Teo_uu_bot');
    link.searchParams.set('text', message);
    try {
      sessionStorage.setItem('info-studio-draft', message);
    } catch {
      location.assign(link.href);
      return;
    }
    location.assign('thanks.html');
  });
  form.hidden = false;
})();
