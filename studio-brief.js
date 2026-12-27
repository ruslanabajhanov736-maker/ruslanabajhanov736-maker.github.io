(() => {
  const form = document.querySelector('.studio-brief form');
  const type = form.elements.type;
  const reference = form.querySelector('.brief-reference');
  const projects = new Map([
    ['cards', ['Карточки для маркетплейсов', 'product']],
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
  const steps = [...form.querySelectorAll('[data-step]')];
  const heading = form.querySelector('#brief-step');
  const back = form.querySelector('#brief-back');
  const submit = form.querySelector('[type="submit"]');
  const summary = form.querySelector('#brief-summary');
  const included = form.querySelector('#brief-included');
  const botType = form.querySelector('#brief-bot-type');
  const quantity = form.querySelector('#brief-quantity');
  const extras = form.querySelector('#brief-extras');
  const separate = [...extras.querySelectorAll('input')];
  const website = ['visit', 'landing', 'business', 'shop'];
  const rates = new Map([...document.querySelectorAll('[data-rate]')].map(row => {
    const price = row.textContent.match(/от\s+([\d\s]+)₽/);
    const description = row.nextElementSibling?.matches('dd')
      ? row.nextElementSibling.textContent : row.previousElementSibling?.textContent;
    return [row.dataset.rate, { amount: price ? Number(price[1].replace(/\s/g, '')) : null, description }];
  }));
  const money = new Intl.NumberFormat('ru-RU', { style: 'currency', currency: 'RUB', maximumFractionDigits: 2 });
  const titles = ['Выберите услугу', 'Уточните параметры', 'Проверьте расчёт'];
  let step = 0;

  function selectedRate() {
    return rates.get(type.value === 'bot' ? botType.value : type.value);
  }

  function showStep(index, focus = true) {
    step = index;
    quantity.disabled = index !== 1 || type.value !== 'product';
    steps.forEach((panel, position) => { panel.hidden = position !== index; });
    heading.textContent = `${index + 1} из 3 · ${titles[index]}`;
    back.hidden = index === 0;
    submit.textContent = ['Продолжить', 'Показать расчёт', 'Подготовить черновик'][index];
    if (focus) heading.focus();
  }

  function updateOptions() {
    reference.hidden = !project || project[1] !== type.value;
    const isSite = website.includes(type.value);
    const isBot = type.value === 'bot';
    const isCards = type.value === 'product';
    botType.parentElement.hidden = !isBot;
    quantity.parentElement.hidden = !isCards;
    quantity.disabled = step !== 1 || !isCards;
    extras.hidden = !isSite && !isBot;
    separate.forEach((option, index) => {
      const visible = index === 0 ? isSite : index === 1 ? isSite || isBot
        : index === 2 ? isSite || isBot : index === 3 ? isSite : type.value === 'shop';
      option.disabled = !visible;
      option.parentElement.hidden = !visible;
    });
    included.textContent = selectedRate()?.description || 'Подберём формат под вашу задачу.';
  }

  function orderSummary() {
    const rate = selectedRate();
    const isCards = type.value === 'product';
    const count = isCards ? quantity.valueAsNumber : 1;
    const discount = isCards && count >= 3;
    const total = rate?.amount == null ? null : rate.amount * count * (discount ? 0.8 : 1);
    const options = separate.filter(option => option.checked && !option.disabled);
    return [
      'Здравствуйте! Хочу обсудить проект.',
      'Формат: ' + type.selectedOptions[0].textContent,
      type.value === 'bot' && 'Тип бота: ' + botType.selectedOptions[0].textContent,
      isCards && 'Количество карточек: ' + count,
      !reference.hidden && 'Пример: ' + project[0],
      'Входит в расчёт: ' + (rate?.description || 'Состав работ согласуем.'),
      discount && 'Применена скидка 20% на все карточки.',
      'Предварительная стоимость: ' + (total === null ? 'По индивидуальной смете' : 'от ' + money.format(total)),
      ...options.map(option => option.value + ' — По индивидуальной смете'),
      !isCards && 'Домен, хостинг, платные сервисы и подключение оплаты в расчёт не входят.',
      form.elements.note.value.trim() && 'Задача: ' + form.elements.note.value.trim(),
    ].filter(Boolean).join('\n');
  }

  type.addEventListener('change', updateOptions);
  botType.addEventListener('change', updateOptions);
  back.addEventListener('click', () => showStep(step - 1));
  form.addEventListener('submit', event => {
    event.preventDefault();
    if (step === 0) {
      updateOptions();
      showStep(1);
      return;
    }
    const message = orderSummary();
    if (step === 1) {
      summary.textContent = message;
      showStep(2);
      return;
    }
    const link = new URL('https://t.me/Teo_uu_bot');
    link.searchParams.set('text', message);
    try {
      sessionStorage.setItem('info-studio-draft', message);
    } catch {
      const telegram = document.createElement('a');
      telegram.href = link.href;
      telegram.className = 'btn-cta';
      telegram.textContent = 'Открыть черновик в Telegram';
      submit.hidden = true;
      submit.after(telegram);
      back.addEventListener('click', () => { telegram.remove(); submit.hidden = false; }, { once: true });
      telegram.focus();
      return;
    }
    location.assign('thanks.html');
  });
  updateOptions();
  showStep(0, false);
  form.hidden = false;
})();
