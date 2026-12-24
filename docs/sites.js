// Os três sites fictícios e o que o dono pode mudar em cada um.
// `principal` é o trecho que a página circula sozinha; `textos` traz o texto novo de cada elemento.

const t = (nome) => `[data-testid="${nome}"]`;

export const SITES = {
  show: {
    aba: "Ingresso",
    arquivo: "sites/show.html",
    endereco: "https://teatromiramar.example/mare-alta",
    principal: t("lugares"),
    fora: t("faixa"),
    textos: {
      [t("faixa")]: "Bar aberto a partir das 19h",
      [t("casa")]: "Novo Teatro Miramar",
      [t("menu")]: "Programação de abril",
      [t("nome")]: "Quarteto",
      [t("nome-2")]: "Maré Alta",
      [t("quando")]: "Sábado, 13 de março, às 20h",
      [t("setor")]: "Ingressos para o balcão",
      [t("lugares")]: "38 lugares, R$ 60",
    },
  },
  passagem: {
    aba: "Passagem",
    arquivo: "sites/passagem.html",
    endereco: "https://ventonorte.example/recife-lisboa",
    principal: t("preco"),
    fora: t("outro-1"),
    textos: {
      [t("faixa")]: "Remarcação sem taxa até sexta",
      [t("casa")]: "Vento Norte Brasil",
      [t("menu")]: "Ofertas do mês",
      [t("origem")]: "Natal",
      [t("destino")]: "para o Porto",
      [t("datas")]: "De 4 a 18 de fevereiro, ida e volta",
      [t("detalhe")]: "Uma parada, 11h20 de viagem",
      [t("preco")]: "R$ 2.790",
      [t("outro-1")]: "Recife para Santiago, R$ 1.870",
      [t("outro-2")]: "Recife para Belém, R$ 720",
    },
  },
  consulta: {
    aba: "Consulta",
    arquivo: "sites/consulta.html",
    endereco: "https://clinicajacaranda.example/agenda",
    principal: t("data"),
    fora: t("faixa"),
    textos: {
      [t("faixa")]: "Chegue 15 minutos antes",
      [t("casa")]: "Jacarandá Saúde",
      [t("menu")]: "Agenda da semana",
      [t("titulo")]: "Dermatologia adulta",
      [t("quem")]: "Consulta com o Dr. Caio Menezes",
      [t("rotulo")]: "Próximo encaixe livre na agenda",
      [t("data")]: "5 de janeiro",
    },
  },
};
