# Vigil: alertas de mudança em sites

**Como saber que uma página mudou sem ficar abrindo ela todo dia?**

[![Um site de show é circulado com uma caneta, a noite passa com uma checagem por hora e, de manhã, chega o aviso: "Esgotado" virou "38 lugares, R$ 60"](docs/demonstracao.gif)](https://arthurgoon.github.io/Vigil/)

**[Abrir a demonstração](https://arthurgoon.github.io/Vigil/)**: circule um trecho, veja a noite passar e tente enganar o vigia. Funciona no computador e no celular, sem instalar nada.

Um horário que muda, um ingresso que volta à venda, um edital que abre: muita informação importante aparece em um site sem que ninguém avise. No Vigil você circula o trecho que interessa com uma caneta, como em um papel. O programa confere a página no intervalo que você escolher e avisa quando o trecho muda, com o antes e o depois.

## O que ele faz

- **Três tipos de aviso:** quando o trecho mudar, quando um texto aparecer ou quando um texto sumir.
- **Marcação na própria página,** com uma extensão do Chrome. Antes de salvar, ela confere se o programa consegue ler aquele trecho.
- **Painel** com a leitura atual, o histórico de mudanças, busca e pausa.
- **Aviso no Chrome** e, se quiser, envio para outro sistema por webhook (um endereço que recebe a mudança em JSON).
- **Tudo no seu computador.** Sem conta, sem servidor de terceiros, em um único programa.

## Como é por dentro

```mermaid
flowchart LR
  E[Extensão do Chrome<br>caneta e avisos] --> A[API]
  P[Painel] --> A
  A --> C[Conferência<br>lê, compara e decide]
  G[Agendador] --> C
  C --> S[Site acompanhado]
  C --> B[(SQLite)]
```

O servidor é TypeScript sobre Node, com Hono na API e SQLite no banco. A extensão e o painel são JavaScript, sem framework. As decisões que mais importam:

- **A primeira leitura é só referência.** O aviso vem da comparação com a última leitura salva.
- **Só o conteúdo conta.** Espaços repetidos, quebras de linha, maiúsculas e a forma de gravar os acentos não geram aviso.
- **Erro não é mudança.** Site fora do ar, página de erro ou arquivo que não é texto viram uma falha visível no painel. A nova tentativa vem em até 15 minutos e o intervalo cresce até 24 horas.
- **O lugar é lembrado.** Sem um elemento marcado pela extensão, o Vigil guarda o texto em volta do trecho e continua no mesmo ponto depois que ele muda.
- **Uma conferência por alerta de cada vez,** mesmo com o agendador e o botão manual ao mesmo tempo.

### Segurança

O programa abre endereços que vêm de fora, então cada um é tratado como suspeito:

- Endereços da rede interna são recusados, inclusive quando chegam por redirecionamento ou por um nome que aponta para ela.
- Cada leitura tem limite de 15 segundos, 3 MB já descompactados e 5 redirecionamentos.
- O texto dos sites entra no painel como texto, nunca como HTML.
- A API só atende o próprio computador e recusa pedidos feitos por outros sites.

## Limites

- **Páginas montadas por JavaScript, com login ou que bloqueiam robôs** podem não ser lidas. Ao marcar um trecho que já está na tela, a extensão avisa antes de salvar. Ao esperar um texto novo, ela não tem como saber.
- **Trechos que mudam sozinhos,** como relógio, contador ou anúncio, geram avisos a cada conferência. Marque um trecho menor.
- **Troca de layout** pode fazer o elemento marcado deixar de existir. O painel mostra o erro até você marcar de novo.
- **O computador precisa estar ligado** com o Vigil rodando, e o Chrome aberto para os avisos.
- **Uso contínuo por vários dias** em sites reais ainda não foi medido.

## Rodar

Precisa do [Node](https://nodejs.org) 22.13 ou mais novo.

```bash
git clone https://github.com/ArthurGoon/Vigil.git
cd Vigil
npm ci
npm start
```

Abra [localhost:3000](http://localhost:3000). Para usar a caneta, entre em `chrome://extensions`, ative o modo do desenvolvedor, clique em **Carregar sem compactação** e escolha a pasta `extension/`. O atalho dela é `Alt+Shift+V`.

Os dados ficam em `data/vigil.db`. Para cópia de segurança, pare o programa e copie a pasta `data/`.

<details>
<summary>Configuração</summary>

As opções são variáveis de ambiente, por exemplo `PORT=3001 npm start`. Se mudar a porta, ajuste o servidor no rodapé da extensão.

| Variável | Padrão | Uso |
|---|---|---|
| `PORT` | `3000` | Porta do painel e da API |
| `VIGIL_DB` | `data/vigil.db` | Arquivo do banco |
| `VIGIL_ALLOW_PRIVATE` | desligado | `1` libera endereços da rede interna |
| `VIGIL_MIN_INTERVAL` | `5` | Menor intervalo permitido, em minutos |
| `VIGIL_CHECK_COOLDOWN` | `10` | Espera entre conferências manuais, em segundos |
| `VIGIL_CONCURRENCY` | `3` | Conferências ao mesmo tempo |
| `VIGIL_POLL_MS` | `5000` | De quanto em quanto tempo o agendador procura alertas vencidos |
| `VIGIL_FETCH_TIMEOUT_MS` | `15000` | Tempo máximo de cada leitura |

</details>

<details>
<summary>Testes e organização do código</summary>

```bash
npm run check       # sintaxe dos arquivos .js
npm run typecheck   # tipos
npm test            # testes automatizados
npm run test:e2e    # produto inteiro no Chrome
npm run test:demo   # demonstração no Chrome, em computador e celular
npm run build:demo  # gera docs/ de novo
```

O [resumo da validação](docs/VALIDACAO.md) traz os resultados e o que não foi testado.

| Pasta | Conteúdo |
|---|---|
| `src/domain/` | regras: comparar, decidir o aviso, agendar |
| `src/lib/` | leitura de páginas, proteção de rede, antes e depois, webhook |
| `src/db/` | SQLite |
| `web/` e `extension/` | painel e extensão, sem framework |
| `demo/` | a página da demonstração e o que a liga ao código acima |

A demonstração roda no navegador a mesma API, o mesmo agendador, o mesmo painel e a mesma caneta. O banco fica na memória, os sites são fictícios e o relógio corre acelerado. Um teste compara as respostas dela com as da API sobre SQLite.

</details>

[Histórico de versões](CHANGELOG.md) · [Como contribuir](CONTRIBUTING.md) · Código sob [licença MIT](LICENSE); a fonte Inter usa a [SIL Open Font License](web/fonts/OFL.txt).

<details>
<summary>English summary</summary>

Vigil watches a piece of a web page and tells you when it changes, appears or disappears. You circle the text with a Chrome extension, a local server checks the page on a schedule, and a dashboard keeps the before and after. A single Node process with SQLite: no account and no external service. [Try the demo](https://arthurgoon.github.io/Vigil/): it runs the real API, scheduler, dashboard and pen inside the browser, with fictional sites and a sped-up night. The server is written in TypeScript, the extension and dashboard in plain JavaScript, with unit and end-to-end tests.

</details>
