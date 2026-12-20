(() => {
  let draft;
  try {
    draft = sessionStorage.getItem('info-studio-draft');
  } catch {
    return;
  }
  if (!draft) return;
  const link = document.querySelector('#draft-telegram');
  const url = new URL(link.href);
  url.searchParams.set('text', draft);
  link.href = url.href;
  document.querySelector('#draft-title').textContent = 'Спасибо, черновик готов';
  document.querySelector('#draft-help').textContent = 'Откройте Telegram и нажмите «Отправить», чтобы Тео получил заявку.';
})();
