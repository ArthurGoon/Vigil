# Validação

Versão 2.1.0, 24 de dezembro de 2026, com Node 24.21.0 e Google Chrome 159 no Linux.

| Verificação | Resultado |
|---|---|
| `npm test` | 103 de 103 |
| `npm run typecheck` | sem erros |
| `npm run check` | 28 de 28 arquivos |
| `npm run test:e2e` | 29 de 29, no Chrome com API, SQLite e extensão reais |
| `npm run test:demo` | 34 de 34, em telas de 1240 e 390 px e com animações desligadas |
| `npm audit` | nenhuma vulnerabilidade conhecida nesta data |

Os testes usam páginas locais, portas aleatórias e bancos temporários, sem tocar no banco pessoal. O resultado de cada passo do produto no Chrome está em [e2e-checks.json](e2e-checks.json).

## O que os testes cobrem

- **Produto no Chrome:** desenhar com a caneta, salvar, mudar a página, conferir os três tipos de aviso, busca, filtros, modo escuro, exclusão e tela de celular.
- **Regras de aviso:** primeira leitura, trecho que muda várias vezes, valor repetido em outro ponto da página, acentos, páginas longas e elemento que fica vazio.
- **Rede:** site fora do ar, redirecionamento em círculo, página que nunca termina, arquivo compactado que cresce demais e arquivo que não é texto.
- **Segurança:** endereços internos escritos de várias formas, por redirecionamento e por nome, pedidos de outros sites e arquivos fora da pasta do painel.
- **Concorrência:** um alerta nunca é conferido duas vezes ao mesmo tempo, e uma edição feita durante a leitura prevalece sobre o resultado antigo.
- **Demonstração:** os arquivos publicados saem do código atual, as respostas são iguais às da API sobre SQLite no mesmo roteiro, e a noite acelerada segue o intervalo escolhido. No Chrome, o teste circula um trecho com o mouse, revê a noite pelo teclado, abre o painel e passa pelo desafio inteiro.

## O que não foi testado

- Funcionamento contínuo por vários dias em sites reais.
- A aparência do aviso em cada sistema operacional. O teste confere só o fluxo dentro da extensão.
- Webhook entregue a um serviço externo.
- Windows e macOS.
