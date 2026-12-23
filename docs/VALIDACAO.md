# Validação

Versão 2.0.0, 9 de novembro de 2026, com Node 24.21.0 e Google Chrome 157 no Linux.

| Verificação | Resultado |
|---|---|
| `npm test` | 77 de 77 |
| `npm run typecheck` | sem erros |
| `npm run check` | 8 de 8 arquivos |
| `npm run test:e2e` | 28 de 28, no Chrome com API, SQLite e extensão reais |
| `npm audit` | nenhuma vulnerabilidade conhecida |

O teste de ponta a ponta usa uma página local, uma porta aleatória e um banco temporário, então não toca no banco pessoal. O resultado de cada verificação fica em `docs/e2e-checks.json`.

## O que o teste percorre no Chrome

1. Desenha a caneta com o mouse, identifica o preço, confere a prévia e salva o alerta.
2. Cria alertas de aparecer e sumir pelo editor.
3. Muda o HTML da página, checa pelo painel e confere os três tipos no histórico.
4. Testa busca, filtros, modo escuro, popup, exclusão e a tela de 390 px sem rolagem horizontal.
5. Responde com HTTP 503 e confere que o erro não vira mudança falsa.

## Falhas reproduzidas em teste e corrigidas

- Criar um alerta com outro já vencido podia checar o antigo e deixar o novo sem leitura inicial.
- O erro de uma requisição antiga podia aparecer no alvo recém-editado.
- Mudar só o intervalo durante uma requisição com falha não alterava o próximo horário.

## O que ainda não foi testado

- Funcionamento contínuo por vários dias em sites reais.
- A aparência da notificação em cada sistema operacional. O teste confere só o fluxo dentro da extensão.
- Webhook para um destino externo.

Páginas que exigem login, dependem de JavaScript para mostrar o conteúdo ou bloqueiam robôs estão fora do alcance da ferramenta.
