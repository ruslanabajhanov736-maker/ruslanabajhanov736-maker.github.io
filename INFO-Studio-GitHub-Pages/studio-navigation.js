const header = document.querySelector('.book-header');
const menuToggle = header.querySelector('.book-nav-toggle');
const navigation = document.getElementById(menuToggle.getAttribute('aria-controls'));
const compactMenu = window.matchMedia('(max-width: 900px)');

function setMenu(open) {
  menuToggle.setAttribute('aria-expanded', String(open));
  navigation.inert = compactMenu.matches && !open;
}

menuToggle.addEventListener('click', () => {
  setMenu(menuToggle.getAttribute('aria-expanded') !== 'true');
});
document.addEventListener('click', event => {
  if (!header.contains(event.target) || navigation.contains(event.target)) setMenu(false);
});
document.addEventListener('keydown', event => {
  if (event.key === 'Escape' && menuToggle.getAttribute('aria-expanded') === 'true') {
    setMenu(false);
    menuToggle.focus();
  }
});
compactMenu.addEventListener('change', () => setMenu(false));
setMenu(false);
menuToggle.hidden = false;
header.classList.add('menu-ready');
