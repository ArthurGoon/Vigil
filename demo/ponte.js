// O painel é o mesmo do produto. Aqui ele fala com a API que roda na página de fora,
// e não com um servidor, e segue o relógio da demonstração.
if (window.parent === window || !window.parent.vigilDemo) {
  location.replace("../");
} else {
  const { vigilDemo } = window.parent;
  window.fetch = (path, init) => vigilDemo.request(path, init);
  window.Date = class extends Date {
    constructor(...partes) {
      super(...(partes.length ? partes : [vigilDemo.agora()]));
    }
    static now() {
      return vigilDemo.agora();
    }
  };
  document.querySelector('#editor-form [name="url"]').defaultValue = vigilDemo.endereco();
}
