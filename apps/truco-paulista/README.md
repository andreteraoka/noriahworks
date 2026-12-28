# Truco Paulista

Truco de quatro lugares, em duas duplas, no navegador. Dá para jogar sozinho com três robôs ou abrir uma mesa e mandar o link: lugar vazio fica com um robô. Publicado em [`/truco-paulista/`](https://noriahworks.tech/truco-paulista/). Sem apostas em dinheiro: o placar é em feijões.

## Regras adotadas

- 40 cartas, `3 2 A K J Q 7 6 5 4`, vira e manilhas (paus/zap, copas, espadas, ouros). Partida até 12.
- Truco (3), seis, nove e doze, sempre na vez de quem pede. Quem corre entrega o valor anterior. Numa dupla com duas pessoas, vale a primeira resposta.
- Empate na primeira: decide a segunda. Empate na segunda ou na terceira: leva quem fez a primeira. Tudo empatado: ninguém pontua. Quem empatou por último sai jogando.
- **Mão de onze:** a dupla vê as cartas um do outro e decide se joga valendo 3 ou entrega 1. **Mão de ferro** (11 a 11): ninguém vê as próprias cartas.
- **Terceira rodada:** parceiros veem a última carta um do outro. É uma opção da mesa, ligada por padrão.
- Carta coberta da segunda rodada em diante. Um sinal por mão ao parceiro, com 12% de chance de um robô rival flagrar.

## Arquivos

| Arquivo | Função |
| --- | --- |
| `truco.py` | Regras, sem rede nem relógio. |
| `robo.py` | Decisão dos robôs. `ponto_de_vista` é a única função que lê o estado completo e recorta o que o lugar pode saber. |
| `falas.py` | Personagens: temperamento, voz e 304 falas. |
| `server.py` | Salas, tempo, visão de cada aparelho e HTTP. |
| `gerar_imagens.py`, `gerar_sons.py` | Geram imagens e sons (não vão para a VPS). |

## Como o robô pensa

Sorteia 260 distribuições possíveis para as cartas que não vê, joga cada uma até o fim e compara as opções pela chance de ganhar a partida, conforme o placar. Para pedir truco, estima também a chance de a outra dupla correr: daí vêm os blefes. O temperamento de cada personagem (`agressao`, `blefe`) muda a frequência, e `CARA_DE_PAU` garante blefes sem carta nenhuma. Durante a mesa, o robô aprende quem foi pego blefando e quem corre muito. A cara de nervoso é uma pista imperfeita (`tremor`).

## Sons e imagens

As vozes, os personagens, as figuras do baralho e a capa foram gerados com a API da OpenAI; a música e os efeitos são sintetizados em `gerar_sons.py`. Cada fala tem um MP3 com o nome derivado do texto: ao mudar uma fala em `falas.py`, rode `python3 gerar_sons.py` com `OPENAI_API_KEY` definida (o teste acusa áudio faltando). As vozes são baixadas só quando tocam.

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
