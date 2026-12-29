# Treta em Família

Jogo de cartas de cor e número para 2 a 6 lugares, no navegador. Dá para jogar sozinho contra 1 a 5 robôs ou abrir uma mesa e mandar o link. Endereço: [`/treta-em-familia/`](https://noriahworks.tech/treta-em-familia/). Segue os moldes do [Truco Paulista](../truco-paulista/README.md): cada um no seu celular, personagens com expressões e vozes, música e mesas que sobrevivem a quedas. Sem apostas.

## Regras adotadas

- 116 cartas em vermelho, amarelo, verde e azul, 7 para cada um. Joga-se carta da mesma cor ou do mesmo número ou desenho. Quem fica sem cartas ganha a rodada; a partida vai até 1, 2 ou 3 rodadas (padrão 2).
- Sem carta que sirva, compra-se uma; se ela servir, pode ser jogada na hora.
- **Tá cabando!** Quem vai ficar com uma carta aperta o botão antes de jogar a penúltima. Se esquecer, ainda pode gritar até alguém dedurar (depois de 1,2 s) ou até a vez voltar. Dedurado compra 2.

| Carta | Quantas | Efeito |
| --- | --- | --- |
| Soneca | 8 | O próximo perde a vez. |
| Meia-volta | 8 | Inverte o sentido. Entre dois, quem jogou joga de novo. |
| Boleto | 8 | O próximo compra 2 e perde a vez. |
| Faxina | 4 | Leva junto todas as suas cartas da mesma cor. |
| Camaleão | 4 | Serve em tudo; escolhe a cor. |
| Visita surpresa | 4 | O próximo compra 4; escolhe a cor. |
| Chinelada | 2 | Todos os outros compram 1; escolhe a cor. |
| Troca de marmita | 2 | Troca a mão com quem quiser; escolhe a cor. |

**Conta acumulada** (ligada por padrão): boleto se rebate com boleto ou visita; visita, só com visita. A soma passa adiante até alguém pagar.

### Mesa aberta

Não há número fixo de lugares. Quem abre a mesa põe ou tira robôs e começa com 2 a 6. Quem chega com a partida em andamento ganha um lugar novo e 7 cartas; com seis lugares ocupados, assume o de um robô. Quem sai deixa um robô.

### Mão grande

O servidor informa quais cartas servem, e a tela separa: em cima, maiores e destacadas, as que podem ser jogadas; embaixo, apagadas, as outras. As cartas se aproximam para caber e a fila rola quando ficariam estreitas demais para o dedo. Na escolha de cor, a que você mais tem vem marcada. Em ajustes há uma dica de jogada (desligada por padrão).

## Arquivos

| Arquivo | Função |
| --- | --- |
| `treta.py` | Regras, sem rede nem relógio. |
| `robo.py` | Decisão dos robôs. `ponto_de_vista` é a única função que lê a rodada completa e recorta o que o lugar pode saber. |
| `falas.py` | 18 personagens: 7 da família e 11 do Truco. Temperamento, voz e 678 falas. |
| `server.py` | Salas, tempo, visão de cada aparelho e HTTP. |
| `gerar_imagens.py`, `gerar_sons.py` | Geram imagens e sons (não vão para a VPS). |

Os robôs dão nota a cada carta: guardam curingas, atacam quem está perto de ganhar, preferem a cor que mais têm e lembram as cores que faltaram a quem comprou. `ousadia` aumenta a pressa de atacar; `caos`, a chance de jogar por impulso. Também esquecem de gritar de vez em quando (12% no nível normal).

Vozes, personagens e desenhos foram gerados com a API da OpenAI; música e efeitos são sintetizados em `gerar_sons.py`. Cada fala tem um MP3 com o nome derivado do texto: ao mudar uma fala, rode `python3 gerar_sons.py` com `OPENAI_API_KEY` definida (o teste acusa áudio faltando ou sobrando). Ao regravar um arquivo sem mudar o nome, aumente `MATERIAL` em `web/app.js`.

## Execução

```sh
python3 server.py                     # http://127.0.0.1:8050/
python3 -m unittest -v test_server    # testes
```

| Variável | Padrão | Uso |
| --- | --- | --- |
| `TRETA_HOST` / `TRETA_PORT` | `127.0.0.1` / `8050` | Endereço do servidor |
| `TRETA_DATA_DIR` | `./dados` | Onde `salas.json` é gravado (volume `treta_salas` na VPS) |
| `TRETA_REVISION` | vazio | Commit exibido em `api/versao` |

Limites, quedas, retomada pelo nome e prazos são os mesmos do Truco: até 120 mesas, 12 horas sem uso, 75 s por jogada com duas ou mais pessoas, robô no lugar de quem cai até a volta.
