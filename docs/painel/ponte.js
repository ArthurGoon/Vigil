// O painel é o mesmo do produto. Aqui ele fala com a API que roda na página de fora, e não com um servidor.
if (window.parent === window || !window.parent.vigilDemo) {
  location.replace("../");
} else {
  window.fetch = (path, init) => window.parent.vigilDemo.request(path, init);
  document.querySelector('#editor-form [name="url"]').defaultValue = window.parent.vigilDemo.pageUrl;
}
