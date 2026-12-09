# Roda de Perguntas

Jogo de perguntas e respostas para a família, cada pessoa no próprio celular e a pergunta na tela do organizador (TV ou projetor). Publicado em [`/roda-de-perguntas/`](https://noriahworks.tech/roda-de-perguntas/).

## Como funciona

- **Sala.** O organizador abre a sala com o nome e escolhe se também joga. Recebe um código de 4 caracteres e um QR Code. A entrada segue o modelo da Brincadeira dos Números: cada pessoa entra só com o nome, um aparelho por pessoa, e o organizador libera ou recusa. Até 16 participantes, contando o organizador.
- **Regras.** Antes de cada partida o organizador escolhe os temas, a faixa de idade (todas as idades, só adultos, até 12 anos ou o nível mais fácil de 9 a 10 anos) e o tempo de resposta (15 a 60 s, ou sem limite).
- **Partida.** Até 15 perguntas, conforme os filtros. A pergunta aparece no painel e nos celulares; cada um toca numa alternativa e não pode trocar. A resposta é revelada quando o tempo acaba, quando todos responderam ou quando o organizador manda. O servidor só envia a alternativa certa na revelação, por isso o organizador pode jogar sem vantagem.
- **Pontos.** Acerto vale 100 pontos, mais até 50 de bônus pela rapidez (proporcional ao tempo que sobrou). Empate em pontos divide a posição.
- **Revelação.** Todos veem a alternativa certa e a explicação. O organizador vê quantos marcaram cada alternativa e quem marcou o quê.
- **Final.** Depois da última pergunta aparece o pódio e a classificação. "Jogar outra partida" sorteia novas perguntas para as mesmas pessoas.
- **Encerrar.** O botão "Encerrar", no topo da tela do organizador (visível também no telão), oferece encerrar a partida em andamento (mostra o pódio com os pontos até ali e a sala continua aberta) ou encerrar a sala: todos os aparelhos saem na hora e o código deixa de funcionar.
- **Quem chega atrasado** pode pedir para entrar durante a partida e começa com zero ponto.

## Perguntas

O banco padrão tem 368 perguntas em doze temas. Os dez temas originais têm 34 perguntas cada. **Economia doméstica** e **Saúde humana** têm 14 questões cada. As perguntas de economia doméstica ensinam decisões de compra e planejamento de materiais, refeições, orçamento e tempo. As questões de saúde trazem links para as fontes.

**Só adultos** sorteia 173 perguntas dos temas padrão. Com Encontros cristãos ativado, são 191. A seleção dá preferência a raciocínio, interpretação e conhecimento de nível intermediário ou avançado.

O filtro “Até 12 anos” inclui 136 perguntas dos temas padrão. A opção **9 a 10 anos · mais fácil** tem 60 perguntas próprias, seis de cada tema original, com frases mais curtas e exemplos familiares.

**Encontros cristãos** tem 28 perguntas e começa desmarcado. O organizador pode selecioná-lo junto de outros temas ou jogar apenas com esse tema. As 10 perguntas de parábolas também aparecem com o filtro “Até 12 anos”. A revelação traz uma explicação principal, um comentário para cada alternativa incorreta e a referência bíblica ou histórica.

O agente [editor-auditor](../../.codex/agents/editor-auditor.toml) pode revisar o banco inteiro ou apenas as perguntas alteradas. No Codex, peça «Use o agente editor-auditor para revisar as perguntas da Roda».

As [100 sugestões de perguntas](sugestoes-100.md) estão disponíveis para revisão editorial.

Cada arquivo JSON direto em `perguntas/` representa um tema. O campo `certa` contém a resposta correta e `erradas` lista duas ou três alternativas. O servidor embaralha as opções. Nas questões com `motivos`, cada comentário segue a posição correspondente em `erradas`, e `fonte` traz uma referência e um link. O servidor envia esses dados somente na revelação.

Use um `id` novo ao substituir perguntas para evitar colisões com o histórico dos jogadores. Os arquivos em `perguntas/legado/` permitem retomar salas abertas na versão anterior, preservando o texto e a ordem das alternativas. Essas perguntas não voltam ao sorteio.

### Sem repetição

Cada aparelho guarda no navegador a lista das perguntas que já viu e a envia ao entrar na sala (o organizador envia a sua ao começar a partida). Na escolha das 15 perguntas, o peso de cada uma é o número de pessoas da sala que já a viram, e as já usadas na sala pesam muito mais. O sorteio pega sempre as de menor peso e, entre as empatadas, alterna os temas. Com os temas padrão e a faixa “Todas as idades”, uma mesma família joga 24 partidas completas antes de ver uma pergunta repetida; quando o banco filtrado acaba, repete as menos vistas.

## Execução

```sh
python3 server.py                     # http://127.0.0.1:8020/
python3 -m unittest -v test_server    # testes
```

| Variável | Padrão | Uso |
| --- | --- | --- |
| `RODA_HOST` / `RODA_PORT` | `127.0.0.1` / `8020` | Endereço do servidor |
| `RODA_DATA_DIR` | `./dados` | Onde `salas.json` é gravado (volume `roda_salas` na VPS) |
| `RODA_REVISION` | vazio | Commit exibido em `api/versao` |

As salas ficam em memória e são gravadas em `salas.json` (no máximo a cada 2 s), para sobreviver a reinícios; o tempo da pergunta aberta é devolvido depois do reinício. Uma sala sem uso por 12 horas é apagada. Há limite de 60 salas ativas e de 20 salas por rede por hora. Os aparelhos acompanham a sala por long polling em `api/salas/<código>/estado`. Os arquivos de `perguntas/` não são servidos pela web.

O QR Code usa `web/vendor/qrcode.js` ([qrcode-generator](https://github.com/kazuhikoarase/qrcode-generator) 1.4.4, licença MIT).
