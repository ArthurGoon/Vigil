# Changelog

## 2.0.0 (2026-11-09)

### Instalação

- Um único servidor com SQLite no lugar de Postgres, login e worker separado. Basta `npm ci` e `npm start`, sem Docker nem conta externa.
- Não há migração automática do banco Postgres antigo.

### Uso

- Primeiro alerta criado direto na tela inicial.
- Extensão com caneta, ajuste do trecho, prévia no servidor e popup. Seletores mais estáveis e leitura por HTTP/2.
- Painel com busca, filtros, leitura atual, histórico com antes e depois, modos claro e escuro e versão para celular.
- Exclusão com confirmação, que devolve o foco ao ponto de origem.

### Correções

- A primeira leitura é sempre do alerta recém-criado, mesmo com outros vencidos.
- A falha de uma requisição antiga não sobrescreve um alvo editado, e a mudança de intervalo vale no próximo agendamento.
- Dependências atualizadas, com `npm audit` sem vulnerabilidades conhecidas.

Testes e limites em [docs/VALIDACAO.md](docs/VALIDACAO.md).
