(() => {
  const filters = document.querySelector('.case-filters');
  if (filters) {
    const projects = [...document.querySelectorAll('[data-category]')];
    const buttons = [...filters.querySelectorAll('button')];
    filters.hidden = false;
    buttons.forEach(button => button.addEventListener('click', () => {
      const category = button.dataset.filter;
      buttons.forEach(item => item.setAttribute('aria-pressed', String(item === button)));
      projects.forEach(project => {
        project.hidden = category !== 'all' && project.dataset.category !== category;
      });
      document.querySelector('#case-count').textContent =
        'Работ в категории: ' + projects.filter(project => !project.hidden).length;
    }));
    projects.forEach(project => {
      const image = project.querySelector('.case-frame img');
      const destination = project.querySelector('.case-top a[href]');
      if (!image || !destination) return;
      const link = destination.cloneNode(false);
      link.className = 'case-preview';
      link.setAttribute('aria-label', 'Открыть проект «' + project.querySelector('h3').textContent + '»');
      image.before(link);
      link.append(image);
    });
  }

  const dialog = document.querySelector('#demo-dialog');
  if (!dialog) return;
  const controls = document.querySelector('#demo-options');
  const questions = [
    { text: 'Какую услугу показать?', options: ['Стрижка', 'Укладка'] },
    { text: 'Выберите время для примера.', options: ['Завтра в 12:00', 'Завтра в 16:00'] },
    { text: 'Показать итог записи?', options: ['Показать итог'] },
  ];
  const answers = [];
  function say(text, visitor = false) {
    const message = document.createElement('li');
    message.classList.toggle('tool-chat-reply', visitor);
    message.textContent = text;
    dialog.append(message);
  }
  function showChoices(step) {
    controls.replaceChildren();
    const question = questions[step];
    if (question) say(question.text);
    else say(`Демо-запись готова. Услуга — ${answers[0]}. Время — ${answers[1]}. Реальной записи нет.`);
    const labels = question ? question.options : ['Начать заново'];
    labels.forEach(label => {
      const choice = document.createElement('button');
      choice.type = 'button';
      choice.textContent = label;
      choice.addEventListener('click', () => {
        if (question) {
          answers.push(label);
          say(label, true);
          showChoices(step + 1);
        } else {
          answers.length = 0;
          dialog.replaceChildren();
          say('Здравствуйте! Давайте подберём услугу.');
          showChoices(0);
        }
        controls.firstElementChild.focus({ preventScroll: true });
      });
      controls.append(choice);
    });
  }
  showChoices(0);
})();
