# Treta em Família

Jogo de cartas de cor e número para 2 a 6 lugares, no navegador. Dá para jogar sozinho contra 1 a 5 robôs ou abrir uma mesa e mandar o link. Endereço: [`/treta-em-familia/`](https://noriahworks.tech/treta-em-familia/). Segue os moldes do [Truco Paulista](../truco-paulista/README.md): cada um no seu celular, personagens com expressões e vozes, música e mesas que sobrevivem a quedas. Sem apostas.

## Regras adotadas

- 116 cartas em vermelho, amarelo, verde e azul, 7 para cada um. Joga-se carta da mesma cor ou do mesmo número ou desenho. Quem fica sem cartas ganha a rodada; a partida vai até 1, 2 ou 3 rodadas (padrão 2).
- Sem carta que sirva, compra-se uma; se ela servir, pode ser jogada na hora.
- **Tá cabando!** Quem vai ficar com uma carta aperta o botão antes de jogar a penúltima. Se esquecer, o botão continua na tela e há 2 segundos garantidos antes que alguém possa dedurar; depois, ainda pode gritar até ser dedurado ou até a vez voltar. Dedurado compra 2.

| Carta | Quantas | Efeito |
| --- | --- | --- |
| Soneca | 8 | O próximo perde a vez. |
| Meia-volta | 8 | Inverte o sentido. Entre dois, quem jogou joga de novo. |
| Boleto | 8 | O próximo compra 2 e perde a vez. |
| Faxina | 4 | Leva junto todas as suas cartas da mesma cor. |
| Camaleão | 5 | Serve em tudo; escolhe a cor. |
| Visita surpresa | 3 | O próximo compra 4; escolhe a cor. |
| Chinelada | 3 | Todos os outros compram 1; escolhe a cor. |
| Troca de marmita | 1 | Troca a mão com quem quiser; escolhe a cor. |

**Conta acumulada** (ligada por padrão): boleto se rebate com boleto ou visita; visita, só com visita. A soma passa adiante até alguém pagar.

**Monte vazio:** as cartas jogadas são embaralhadas e viram o novo monte; só a do topo fica na mesa, e todos recebem um aviso.

As quantidades foram escolhidas com simulações de 9 a 16 mil rodadas por opção. A Troca de marmita e a Visita são as mais fortes na mão de quem as tem, por isso são raras.

### Mesa aberta

Não há número fixo de lugares. Quem abre a mesa põe ou tira robôs e começa com 2 a 6. Quem chega com a partida em andamento ganha um lugar novo e 7 cartas; com seis lugares ocupados, assume o de um robô. Quem sai deixa um robô guardando o lugar: ao voltar, pelo mesmo aparelho ou com o mesmo nome, recebe de volta as cartas e os troféus. A mesa vê 📶 após 6,5 s sem notícia de alguém e 📵 após 17 s, quando um robô passa a jogar por essa pessoa.

### Mão grande

O servidor informa quais cartas servem, e a tela separa: em cima, maiores e destacadas, as que podem ser jogadas; embaixo, apagadas, as outras. As cartas se aproximam para caber e a fila rola quando ficariam estreitas demais para o dedo. Na escolha de cor, a que você mais tem vem marcada. Em ajustes há uma dica de jogada (desligada por padrão).

### Celular

A tela foi ajustada para o Galaxy S23 FE (360 a 384 pontos de largura): em pé, com e sem as barras do navegador, e deitado. O botão ⛶ abre em tela cheia; "Adicionar à tela inicial" instala com ícone e abre sem barras (`app.webmanifest`).

### Vídeo das regras

`web/regras.mp4` (vertical, 3 minutos, narrado e legendado) abre pelo botão da tela inicial e pelo ❔ da mesa. Mudou uma regra ou `video/roteiro.json`? Deixe o servidor local ligado e rode `python3 gerar_video.py`.

## Arquivos

| Arquivo | Função |
| --- | --- |
| `treta.py` | Regras, sem rede nem relógio. |
| `robo.py` | Decisão dos robôs. `ponto_de_vista` é a única função que lê a rodada completa e recorta o que o lugar pode saber. |
| `falas.py` | 18 personagens: 7 da família e 11 do Truco. Estilo de jogo, voz e 908 falas, revisadas por um agente roteirista. |
| `server.py` | Salas, tempo, visão de cada aparelho e HTTP. |
| `gerar_imagens.py`, `gerar_sons.py`, `gerar_video.py` | Geram imagens, sons e o vídeo das regras (não vão para a VPS). |
| `video/` | Roteiro, cenas e gravação do vídeo (não vai para a VPS). |

Todos os robôs jogam para ganhar: dão nota a cada carta, seguram quem está perto de bater e lembram as cores que faltaram a quem comprou. O caminho muda com o estilo (`ESTILOS`, em `robo.py`):

| Estilo | Como joga | Quem |
| --- | --- | --- |
| `paciente` | Guarda curingas e boletos para o fim | Vovô Tão, Dona Cida |
| `cor` | Puxa a mesa para a cor de que mais tem | Rafa, Creuza, Duda |
| `acelerado` | Gasta soneca e meia-volta cedo | Hector, Juninho, Caramelo |
| `oportunista` | Fica quieto e ataca quando o próximo está acabando | Micke, Dirceu |
| `vigia` | Mira quem tem menos cartas, onde estiver | Tia Carol, Keiko, Osvaldo |
| `faxina` | Junta uma cor e segura a faxina até valer a pena | Tio Tera, Tião |
| `pressao` | Ataca o próximo o tempo todo | Tio Massa, Genaro, Valquíria |

Em simulações com mesas de quatro estilos sorteados, cada um vence entre 21% e 28% das rodadas (o acaso daria 25%). No nível sossegado, todos jogam simples. Também esquecem de gritar de vez em quando (12% no nível normal).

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
