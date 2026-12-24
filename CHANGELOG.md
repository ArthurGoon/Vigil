# Histórico de versões

## Demonstração nova (2026-12-24)

- [Página](https://arthurgoon.github.io/Vigil/) refeita: circule um trecho de um dos três sites fictícios, veja a noite passar e arraste a lua para rever cada checagem.
- O intervalo entre checagens pode ser trocado ali mesmo, e a página mostra quanto tempo você levaria para saber da mudança.
- Desafio em que você é o dono do site e tenta trocar o trecho sem ser visto.
- O agendador do produto também roda na demonstração, com o relógio acelerado.

## 2.1.0 (2026-12-23)

- [Demonstração](https://arthurgoon.github.io/Vigil/) que roda no navegador, com a mesma API, o mesmo painel e a mesma caneta do produto.
- Endereços da rede interna são recusados por padrão, também em redirecionamentos e nomes. `VIGIL_ALLOW_PRIVATE=1` libera.
- O limite de 3 MB vale durante a leitura e depois da descompactação. Páginas com estrutura anormal são recusadas, e arquivos que não são texto viram erro.
- Sem elemento marcado, o Vigil continua no mesmo ponto da página depois que o trecho muda.
- Acentos gravados de outra forma, páginas longas e elementos vazios são tratados corretamente nos avisos de sumir e aparecer.
- Texto que só existe no cabeçalho da página é encontrado na conferência, como já era na prévia.
- Primeira nova tentativa depois de uma falha em até 15 minutos.
- Trocar o servidor ou o banco não repete nem silencia avisos na extensão.
- Leitura de HTML com parse5 e css-select. Letras maiores no painel e na extensão.

## 2.0.0 (2026-11-09)

### Instalação

- Um único servidor com SQLite no lugar de Postgres, login e worker separado. Basta `npm ci` e `npm start`, sem Docker nem conta externa.
- Não há migração automática do banco Postgres antigo.

### Uso

- Primeiro alerta criado direto na tela inicial.
- Extensão com caneta, ajuste do trecho, prévia no servidor e popup. Seletores mais estáveis e leitura por HTTP/2.
- Painel com busca, filtros, leitura atual, histórico com antes e depois, modos claro e escuro e versão para celular.
- Exclusão com confirmação, que devolve o foco ao ponto de origem.

### Comportamento

- A primeira leitura é sempre do alerta recém-criado, mesmo com outros vencidos.
- A falha de uma requisição antiga não sobrescreve um alvo editado, e a mudança de intervalo vale no próximo agendamento.
- Dependências atualizadas.

Testes e limites em [docs/VALIDACAO.md](docs/VALIDACAO.md).
