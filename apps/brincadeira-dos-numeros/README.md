# Brincadeira dos Números

Jogo de cartelas para família e amigos, cada pessoa no próprio celular. Publicado em [`/brincadeira-dos-numeros/`](https://noriahworks.tech/brincadeira-dos-numeros/).

**Só para brincar.** O jogo não pode ser usado em bingo pago, com venda de cartelas, apostas ou prêmios em dinheiro. Por isso cada sala aceita no máximo 11 cartelas, e quem abre uma sala confirma esse uso.

## Como funciona

- **Sala.** O organizador abre a sala com o nome e escolhe se também joga. Recebe um código de 4 caracteres e um QR Code com o link da sala.
- **Entrada.** Cada pessoa entra com o nome, sem senha. O aparelho recebe um identificador guardado no navegador: um aparelho, uma cartela. Nomes repetidos são recusados.
- **Liberação.** Os pedidos ficam aguardando até o organizador liberar ou recusar. A sala aceita até 11 cartelas, contando a do organizador. Novas entradas só antes de a rodada começar.
- **Cartela.** Tradicional brasileira de 75 números: colunas B (1–15), I (16–30), N (31–45, com o centro livre), G (46–60) e O (61–75). As cartelas de uma sala não se repetem.
- **O que vale.** Linha horizontal, linha vertical, cartela cheia e azarão (a última cartela a ficar cheia; a rodada continua até todos completarem). O organizador escolhe antes de começar. Cada prêmio sai uma vez, na primeira bola em que alguém completa; empates são anunciados juntos.
- **Sorteio.** Manual (botão ou barra de espaço) ou automático a cada 5 a 20 segundos, com narração opcional em voz. A marcação é automática em todas as cartelas.
- **Avisos.** Quando 1 ou mais pessoas ganham, o organizador vê um aviso com o número de ganhadores e as cartelas para conferir. O sorteio automático pausa até ele continuar. O feed "Na roda" mostra frases como "na trave", "quase" e "Fulano tá na boa".
- **Encerrar.** O botão "Encerrar", no topo da tela do organizador (visível também no telão), oferece encerrar a rodada em andamento (a sala continua aberta para outra rodada) ou encerrar a sala: todos os aparelhos saem na hora e o código deixa de funcionar.
- **Telão.** A tela do organizador serve para TV ou projetor: o modo telão esconde os controles secundários e entra em tela cheia. "Levar o painel para outra tela" copia um link de organizador para abrir em outro aparelho (não envie aos jogadores).

## Execução

```sh
python3 server.py                     # http://127.0.0.1:8010/
python3 -m unittest -v test_server    # testes
```

| Variável | Padrão | Uso |
| --- | --- | --- |
| `BRINCADEIRA_HOST` / `BRINCADEIRA_PORT` | `127.0.0.1` / `8010` | Endereço do servidor |
| `BRINCADEIRA_DATA_DIR` | `./dados` | Onde `salas.json` é gravado (volume `brincadeira_salas` na VPS) |
| `BRINCADEIRA_REVISION` | vazio | Commit exibido em `api/versao` |

As salas ficam em memória e são gravadas em `salas.json` a cada mudança (no máximo a cada 2 s), para sobreviver a reinícios. Uma sala sem uso por 12 horas é apagada. Há limite de 60 salas ativas e de 20 salas por rede por hora. Os aparelhos acompanham a sala por long polling em `api/salas/<código>/estado`.

O QR Code usa `web/vendor/qrcode.js` ([qrcode-generator](https://github.com/kazuhikoarase/qrcode-generator) 1.4.4, licença MIT).
