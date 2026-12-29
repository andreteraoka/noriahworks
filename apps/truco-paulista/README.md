# Truco Paulista

Truco de quatro lugares, em duas duplas, no navegador. Dá para jogar sozinho com três robôs ou abrir uma mesa e mandar o link: lugar vazio fica com um robô. Publicado em [`/truco-paulista/`](https://noriahworks.tech/truco-paulista/). Sem apostas em dinheiro: o placar é em feijões.

## Regras adotadas

- 40 cartas, `3 2 A K J Q 7 6 5 4`, vira e manilhas (paus/zap, copas, espadas, ouros). Partida até 12.
- Truco (3), seis, nove e doze, sempre na vez de quem pede. Quem corre entrega o valor anterior. Numa dupla com duas pessoas, vale a primeira resposta.
- Empate na primeira: decide a segunda. Empate na segunda ou na terceira: leva quem fez a primeira. Tudo empatado: ninguém pontua. Quem empatou por último sai jogando.
- **Mão de onze:** a dupla vê as cartas um do outro e decide se joga valendo 3 ou entrega 1. **Mão de ferro** (11 a 11): ninguém vê as próprias cartas.
- Fora da mão de onze, ninguém vê as cartas do parceiro, nem na terceira rodada.
- Carta coberta da segunda rodada em diante. Um sinal por mão ao parceiro, com 12% de chance de um robô rival flagrar.

## Arquivos

| Arquivo | Função |
| --- | --- |
| `truco.py` | Regras, sem rede nem relógio. |
| `robo.py` | Decisão dos robôs. `ponto_de_vista` é a única função que lê o estado completo e recorta o que o lugar pode saber. |
| `falas.py` | Personagens: temperamento, voz e 792 falas (72 por personagem). |
| `server.py` | Salas, tempo, visão de cada aparelho e HTTP. |
| `gerar_imagens.py`, `gerar_sons.py` | Geram imagens e sons (não vão para a VPS). |

## Como o robô pensa

Sorteia 260 distribuições possíveis para as cartas que não vê, joga cada uma até o fim e compara as opções pela chance de ganhar a partida, conforme o placar. Para pedir truco, estima também a chance de a outra dupla correr: daí vêm os blefes. O temperamento de cada personagem (`agressao`, `blefe`) muda a frequência, e `CARA_DE_PAU` garante blefes sem carta nenhuma. Durante a mesa, o robô aprende quem foi pego blefando e quem corre muito. A cara de nervoso é uma pista imperfeita (`tremor`).

## Sons e imagens

As vozes, os personagens, as figuras do baralho e a capa foram gerados com a API da OpenAI; a música e os efeitos são sintetizados em `gerar_sons.py`. Cada fala tem um MP3 com o nome derivado do texto: ao mudar uma fala em `falas.py`, rode `python3 gerar_sons.py` com `OPENAI_API_KEY` definida (o teste acusa áudio faltando). Ao regravar um arquivo sem mudar o nome, aumente `MATERIAL` em `web/app.js` para furar o cache dos aparelhos. As vozes são baixadas só quando tocam.

## Execução

```sh
python3 server.py                     # http://127.0.0.1:8040/
python3 -m unittest -v test_server    # testes
```

| Variável | Padrão | Uso |
| --- | --- | --- |
| `TRUCO_HOST` / `TRUCO_PORT` | `127.0.0.1` / `8040` | Endereço do servidor |
| `TRUCO_DATA_DIR` | `./dados` | Onde `salas.json` é gravado (volume `truco_salas` na VPS) |
| `TRUCO_REVISION` | vazio | Commit exibido em `api/versao` |

Até 120 mesas; com a casa cheia, a mais antiga parada há 30 minutos dá lugar. Mesas sem uso por 12 horas são apagadas. Com duas ou mais pessoas, quem passa de 75 s sem agir tem a jogada feita pelo robô.

### Memória e temperamento dos robôs

- **Blefes:** cada lugar tem uma ficha com os pedidos conferidos e quantos eram blefe. Só entra o que a mesa viu: todas as cartas que a pessoa tinha ao pedir foram abertas, ou ela as mostrou depois. A chance estimada é `(blefes + 0,5) / (vistos + 2)` e pesa, por Bayes, na leitura das mãos de quem pediu.
- **Corridas:** quem corre muito recebe mais blefe; quem paga sempre, menos.
- A ficha vale para pessoas e robôs, atravessa mãos e partidas da mesma mesa e zera quando alguém senta ou sai.
- **Apetite de risco:** `agressao` e `blefe` de cada personagem em `falas.py`, mais uma variação de até ±0,12 sorteada quando o robô nasce na mesa (`veia`). O peso em cada decisão está em `AP_PEDIR`, `AP_PAGAR` e `AP_AUMENTAR`, em `robo.py`.
- **Frequência do truco:** `MARGEM` em `robo.py`; com 0,05, sai truco em cerca de metade das mãos entre robôs.
- **Aumentos:** alternados entre as duplas; quem fez o último não pede de novo. Quem corre entrega o valor vigente.

### Quedas e saídas

- Cada consulta do aparelho (a cada 10 s, no máximo) vale como sinal de vida; página em segundo plano não conta. Depois de 17 s sem sinal (3 s se a página fechou), a pessoa aparece como 📵 e o robô joga por ela até voltar.
- Se todas as pessoas caírem, a partida espera (até 12 horas).
- Quem voltar pelo mesmo navegador retoma direto. Em outro aparelho, basta entrar com o mesmo nome, enquanto o lugar estiver marcado como caído. Não há senha: quem tem o link e sabe o nome pode assumir um lugar caído.
- Fora da partida, se quem abriu a mesa sumir por 90 s, outra pessoa passa a cuidar dela, até o titular voltar.
- As mesas são gravadas também ao receber SIGTERM. A `sessao` muda a cada início do servidor, para o aparelho aceitar uma versão anterior.
- As ações levam `ref`: um toque atrasado é recusado se a mesa já mudou.
