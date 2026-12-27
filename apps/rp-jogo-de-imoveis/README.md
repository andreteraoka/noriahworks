# RP Jogo de Imóveis

Jogo de compra e venda de bairros de São José do Rio Preto para a família. O tabuleiro fica na tela do organizador (TV ou projetor) e cada pessoa joga no próprio celular. Publicado em [`/rp-jogo-de-imoveis/`](https://noriahworks.tech/rp-jogo-de-imoveis/).

É um jogo independente: usa a ideia geral dos jogos de comprar imóveis (dados, compra, aluguel), que não é protegida, com nome, tabuleiro, regras e visual próprios. Não usa nomes, cartas ou elementos de jogos de marca registrada.

## Como funciona

- **Personagens.** Seis personagens fixos, cada um com a sua cor: Vovô Salim, Madame Arlete, Manoel Portuga, Enzo Z, Almofadinha e Rafinha (ginasta de 9 anos). Cada pessoa escolhe um ao entrar (um por pessoa; quem não escolhe recebe um livre) e pode trocar até a partida começar. O rosto do personagem é a ficha no tabuleiro.
- **Sala.** O organizador abre a sala e escolhe se também joga. A entrada segue o modelo da Roda de Perguntas: QR Code, só o nome, um aparelho por pessoa, e o organizador libera quem entra. De 2 a 6 jogadores.
- **Tabuleiro.** 24 casas no contorno de uma grade 7 × 7: 18 bairros em 6 grupos de 3, um por região da cidade (Zona Norte, Zona Oeste, Centro, Zona Leste, Zona Sul e Sul alto padrão), a Saída, 2 casas de Notícia, o Imprevisto, o IPTU e a Represa Municipal. Toque numa casa para ver dono, valor, aluguel e as três construções possíveis.
- **Vez.** Quem está na vez joga dois dados no celular e anda. Bairro à venda: compra ou passa. Bairro de outra pessoa: paga o aluguel na hora. Bairro próprio: pode fazer uma melhoria (até 3), que multiplica o aluguel por 3, 6 e 10. Na sua vez e antes de jogar os dados, qualquer jogador pode melhorar um bairro próprio, sem precisar cair nele ou ter outros da mesma região (uma melhoria por vez, pagando a obra e respeitando o limite de 3). `bairros_para_melhorar` continua em `/api/cidade` com valor 1 para compatibilidade. Quem tem o grupo inteiro cobra aluguel em dobro nos bairros sem melhoria. Passar pela Saída rende o salário. Dados iguais: joga de novo, uma vez por vez (`DUPLA_JOGA_DE_NOVO` no `server.py`); o tabuleiro mostra "Dados iguais! X joga de novo" por 2,5 s (`AVISO_DUPLA`) e o celular de quem joga diz "🎲🎲 Jogue de novo!".
- **Quem começa.** Ao iniciar a partida, todos jogam os dois dados (`sortear_ordem`): quem tira mais começa, o segundo maior vem depois e assim por diante. Empate: só os empatados jogam de novo, até desempatar (depois de 6 empates seguidos, a ordem deles é sorteada). TV e celulares mostram o sorteio dado a dado, o desempate e a ordem final com "🍀 Que sorte!" para quem começa; o servidor só libera os primeiros dados quando a animação acaba (`SORTEIO_LANCE`, `SORTEIO_EMPATE`, `SORTEIO_FINAL`). Quem recarrega a página no meio continua de onde estava.
- **Construções.** Cada bairro tem o seu tipo de construção (campo `construcao` do bairro): casas (casa térrea, sobrado, prédio residencial), comércio (quitanda, padaria, supermercado), prédios comerciais (escritório, edifício comercial, arranha-céu), escola (escolinha, colégio, universidade) ou hospital (posto de saúde, hospital, complexo hospitalar). Cada melhoria troca o desenho pela etapa seguinte, e as bolinhas na cor do dono mostram quantas das 3 já foram feitas.
- **IPTU.** Quem cai no IPTU escolhe: por imóvel (por bairro e por melhoria), 10% do patrimônio, ou recorrer na prefeitura (metade das vezes não paga nada; na outra metade, paga o dobro do valor por imóvel). Quem não tem imóveis não paga.
- **Represa Municipal.** O IPTU e as multas das cartas ficam acumulados na Represa; quem parar lá leva tudo. O valor aparece na casa.
- **Imprevisto.** Cartas de sorte ou azar (`cartas` em `cidade/rio-preto.json`): ganhar ou pagar ao banco, multa que vai para a Represa, receber de cada jogador ou pagar a cada um, andar ou voltar casas, ir até a Saída, a Represa ou o Centro, reforma por melhoria, melhoria grátis, herança (ganha um bairro à venda, sorteado; sem bairro à venda, recebe dinheiro), desabamento (uma construção sua, sorteada, cai um nível; só com terreno, paga a limpeza), e duas cartas para guardar e usar depois, sozinhas, quando servirem: vale-aluguel e isenção de IPTU.
- **Na tela.** Depois dos dados, a ficha anda casa por casa, com um "toc" a cada passo (`PASSO_MS` no `web/app.js`). Se uma carta manda andar, a ficha segue depois de uma pausa para ler a carta. Só na chegada aparecem o aviso grande de aluguel (quem pagou a quem, quanto e em que bairro), de IPTU, da bolada da Represa ou do vale-aluguel, a notícia e os sons do que aconteceu. O centro do tabuleiro diz quem jogou e o que tirou; os dados ficam apagados quando a vez já passou. Cada bairro comprado mostra o rosto do dono, e uma estrela marca a região inteira de uma pessoa. O painel "Quem é dono de cada região" mostra os três bairros de cada região, quem pode melhorar antes dos dados e quem cobra aluguel em dobro.
- **Barra do topo.** Durante a partida, a barra de cima (sala e controles; no celular, o menu ⚙️) sobe sozinha depois de 3,5 s (`BARRA_MS` no `web/app.js`) e libera a tela para o tabuleiro. A alça "▾ controles" no alto traz a barra de volta; com o menu ⚙️ aberto, ela não sobe; rolar para baixo esconde de novo. Sem conexão, a barra fica à vista com "Reconectando…". Na sala de espera, ela fica fixa.
- **Celular.** Em cima, a vez, a rodada, o dinheiro e a fortuna. Logo abaixo, o tabuleiro ocupando a largura da tela e, embaixo dele, o que fazer agora: as opções visíveis de "🔨 Melhore um imóvel antes dos dados", com custo e aumento de aluguel, seguidas do botão grande "Jogar os dados", o cartão de compra ou construção, a escolha do imposto ou, fora da vez, de quem é a vez. Logo abaixo vem a Negociação (propor troca e as propostas abertas), depois os seus bairros; "Quem é dono de cada região" fica recolhido até a pessoa abrir. Quando chega a vez, a tela mostra primeiro as melhorias disponíveis ou, se não houver, o botão de dados; depois de cada toque (dados, compra, construção, imposto), volta para o tabuleiro, para ver a ficha andar e a obra crescer. A compra mostra "Quem cair aqui te paga…" e as três construções possíveis. O organizador que também joga usa a mesma tela no celular (até 820 px de largura), com os controles da sala no fim; em tela larga, o painel de ação e a negociação ficam embaixo do tabuleiro. Os textos evitam palavras difíceis: "fortuna" no lugar de patrimônio, "imposto da cidade" e "arriscar" no IPTU.
- **Câmera.** O tabuleiro se aproxima (`ZOOM` 1,6 no `web/app.js`) e segue a ficha de quem anda, uma casa a cada 0,23 s (`PASSO_MS`); a casa de destino pisca com 📍 desde o primeiro passo, e o centro do tabuleiro some durante o zoom para não aparecer em pedaços. O celular de quem anda vibra a cada casa (Android; o iPhone não vibra pelo navegador). Um letreiro diz quantas casas faltam e de quem é a casa por onde passa; na chegada, também o preço ou o aluguel. Carta de Imprevisto que manda andar: o tabuleiro inteiro fica 5 s parado para ler a carta (`PAUSA_CARTA_MS`). A câmera fica na casa de chegada enquanto a pessoa decide. Na compra, o rosto do dono cai como um carimbo; na construção, a obra antiga some e a nova cresce com brilhos; no desabamento, a casa treme e a obra cai. A herança aparece como "🎁 Ganhou um bairro!". A última jogada da partida também é mostrada antes do pódio. O botão "🔍 Zoom na ficha", embaixo do tabuleiro, desliga a câmera naquele aparelho; com "reduzir movimento" ligado no sistema, ela começa desligada.
- **Dinheiro.** Toda vez que o dinheiro de alguém muda, o valor aparece ao lado do saldo, na mesma linha (vermelho com 💸 quando paga, verde com 🪙 quando recebe), no placar da TV e no topo do celular. No aluguel, notas voam de quem pagou para o dono no aviso do centro do tabuleiro; depois de uns segundos, o aviso vira uma faixa compacta que divide o centro com a notícia. Quem cai num bairro à venda sem dinheiro vê "😕 Faltou dinheiro".
- **Notícias.** Cair numa casa de Notícia sorteia uma notícia que valoriza ou desvaloriza bairros, ou dá ou tira dinheiro de quem caiu. Algumas são piadas da cidade com figurinha (a capivara que invade um terreno, mais uma sorveteria italiana, a fumaça da churrascaria, mais uma dupla sertaneja, o carro da pamonha); nas da capivara e da dupla sertaneja, o dono do bairro (ou de cada bairro da região) paga e o dinheiro vai para a Represa. A figurinha cola no cartão da notícia e aparece no letreiro da TV quando a ficha chega na casa. No começo de cada rodada sai também uma notícia de bairro. O valor de cada bairro fica entre 50% e 200% do preço de tabela e muda o preço de compra, o aluguel e o patrimônio.
- **Negociação.** A qualquer momento da partida, um jogador propõe uma troca: bairros dele, e dinheiro se quiser, por bairros de outro, com ou sem dinheiro. O outro aceita ou recusa no celular. As melhorias vão junto com o bairro.
- **Sem eliminação.** Quem não consegue pagar vende ao banco, pela metade do valor, os bairros mais baratos até cobrir a conta. Se ainda faltar, paga o que tem e continua com zero.
- **Fim.** A partida tem 12, 16, 24, 30 ou 40 rodadas, à escolha do organizador (padrão: 24; com 4 jogadores, cerca de 25 a 40 min). Vence quem tiver o maior patrimônio: dinheiro, valor atual dos bairros e melhorias.
- **Robôs.** Na sala, o organizador toca em "🤖 Adicionar robô" para completar a mesa (até 6, contando as pessoas). O robô pega um personagem livre, joga sozinho na vez dele (espera a ficha anterior chegar e mais 1,6 s), compra quando sobra dinheiro, constrói, paga o IPTU mais barato e responde às propostas de troca em 4 s: aceita só trocas boas para ele e não entrega bairro de grupo completo. A cada duas rodadas, antes dos dados, o robô também propõe negócio: oferece comprar (acima do valor) o bairro que falta no grupo dele, ou vender a alguém o bairro que completa o grupo dessa pessoa (`robo_propoe`); não repete a mesma proposta. O servidor faz as jogadas no mesmo laço que grava as salas (`robos_jogam` no `server.py`). "Tirar" remove o robô a qualquer momento.
- **Vez em fila e tempo para ler.** Ninguém joga os dados enquanto a jogada anterior ainda está na tela: o servidor recusa até passar o tempo da caminhada (`duracao_da_caminhada`), mais 7 s quando sai uma notícia (`LEITURA_NOTICIA`) e mais o aviso de venda ao banco. A notícia do começo da rodada só sai depois disso (`passo_do_tempo`), então ela não apaga a notícia de quem caiu na casa de Notícia no fim da rodada. A resposta traz `espera` (segundos), e o celular de quem é a vez mostra "Sua vez já vem!" com o botão apagado e o motivo ("Leia a notícia no tabuleiro").
- **Avisos grandes.** Cada notícia ocupa o centro do tabuleiro, com figurinha, texto inteiro, efeito e uma barrinha do tempo de leitura; tocar fecha. No celular (testado com 384 px de largura, como o Galaxy S23 FE) o texto fica entre 13 e 17 px. As frases dos avisos são curtas para caber no centro do tabuleiro; no celular, o texto da notícia fica em até 3 linhas e a carta de Imprevisto mostra só o título e o efeito.
- **Sem dinheiro.** Quando alguém não consegue pagar, o banco compra os bairros mais baratos pela metade do preço até cobrir a conta. A tela mostra "🏦 Faltou dinheiro!": quanto faltou, o bairro com o carimbo VENDIDO indo para o banco e quanto a pessoa recebeu; no tabuleiro, a casa treme, o rosto do dono cai e o banco carimba. Sem bairros para vender, a pessoa recomeça do zero ("😮 Ficou sem nada!"). Com menos de R$ 100, o saldo no celular fica vermelho com "⚠️ Pouco dinheiro".
- **Organizador.** Libera e tira jogadores (os bairros de quem sai voltam ao banco), destrava a vez de quem sumiu (joga os dados por ele, sem comprar) e usa o botão "Encerrar" para terminar a partida ou fechar a sala. O modo telão e a voz (lê as notícias e a vez) servem para a TV.

## Visual, sons e música

- **Página inicial para crianças.** Abre com os personagens, uma frase sobre o jogo e o campo do código da sala. Depois vêm o como jogar em seis passos com imagens, um tabuleiro de exemplo em que o Vovô Salim joga os dados, compra a Vila Itália e para na Represa (em loop; toque numa casa para ver o que ela faz), as casas especiais com a Represa explicada como o cofrinho da cidade, a abertura da sala na TV e o álbum.
- **Álbum de Rio Preto.** Nove cartões-postais em estilo de maquete de brinquedo mostram lugares famosos da cidade: Catedral de São José, Represa Municipal, Cristo Redentor, Ponte Estaiada, Estação Ferroviária, Terminal Rodoviário, Teixeirão, Zoobotânico e Biblioteca Municipal. Cada um tem nome, onde fica, um pouco da história e as fontes. Na capa, o álbum troca de foto a cada 8 s; no centro do tabuleiro, a cada 20 s, atrás da vez, dos dados e das notícias. Tocar na legenda abre o álbum completo. Os textos ficam em `cidade/lugares.json` e as imagens em `web/lugares/<id>.webp`; o servidor só mostra os lugares que têm imagem.
- `web/personagens/<id>.webp` (figura, 480 px) e `<id>-rosto.webp` (ficha, 240 px) foram gerados por IA de imagem a partir de descrições originais (a figura do Vovô Salim foi refeita com a API de imagens da OpenAI), todos no mesmo estilo de boneco colecionável. Os ids ficam em `PERSONAGENS` no `server.py`.
- `web/construcoes/<tipo>-<nível>.webp`: os 15 desenhos das construções (5 tipos × 3 etapas), gerados com a API de imagens da OpenAI no mesmo estilo dos personagens (`gerar_construcoes.py`, abaixo).
- Os dados rolando (3 gravações diferentes, sorteadas a cada lance) e os passos da ficha (4 gravações alternadas) são sons gravados dos pacotes *Casino Audio* e *RPG Audio* de Kenney (kenney.nl), em domínio público (CC0), convertidos para `web/sons/dados-<n>.mp3` e `passo-<n>.mp3`. Os outros efeitos (compra, aluguel com caixa registradora, melhoria, notícia boa ou ruim, vez, proposta, negócio, rodada e vitória) são sintetizados no navegador com Web Audio; se um som gravado não carregar, toca o sintetizado. A TV toca o que acontece na mesa; o celular toca só o que é da própria pessoa.
- `web/sons/tema.mp3` é a música ambiente (instrumental de 30 s em loop, gerada por IA de música). Liga sozinha na tela do organizador e fica desligada nos celulares; os botões 🎵 e 🔊 do topo ligam e desligam música e efeitos, e a escolha fica no aparelho. No celular (até 560 px), o topo fica numa linha só: a marca, o código da sala e um botão ⚙️ que abre música, efeitos e, para o organizador, voz, modo telão e Encerrar. Os navegadores só liberam o som depois do primeiro toque na tela. A música abaixa enquanto a voz lê as notícias.

## A cidade: `cidade/rio-preto.json`

Todo o conteúdo do jogo fica num arquivo JSON: regras numéricas, grupos (nome e cor), bairros (nome, nome curto, grupo, preço, aluguel, custo da melhoria, tipo de construção e descrição), casas especiais, a ordem do tabuleiro, as notícias e as cartas de Imprevisto. O formato está em `cidade/esquema.json` (JSON Schema) e `cidade.py` confere o resto: ids, referências, limites e equilíbrio entre notícias boas e ruins.

```sh
python3 cidade.py                     # valida cidade/rio-preto.json
python3 cidade.py outro-arquivo.json  # valida outro arquivo
```

Os bairros Eco Village, Santa Regina, Vila Ideal e Jardim Tarraf são obrigatórios (os testes conferem). Cada grupo reúne bairros vizinhos de uma região, conforme guias de bairros e listas de imóveis da cidade; o percurso do tabuleiro passa por regiões vizinhas (Norte → Oeste → Centro → Represa → Leste → Sul). Os preços são uma proposta para o jogo, não uma avaliação do mercado. As notícias são fictícias e não citam pessoas, empresas ou marcas.

Cada notícia tem um alvo e um efeito:

| `alvo.tipo` | `alvo.id` | Efeito usado |
| --- | --- | --- |
| `bairro`, `grupo` | id do bairro ou do grupo | `valorizacao` (−30 a 30 pontos percentuais) |
| `bairro_sorteado`, `grupo_sorteado` | vazio (use `{bairro}` ou `{grupo}` no texto) | `valorizacao` |
| `todos_bairros` | vazio | `valorizacao` |
| `jogador` (quem caiu na casa) | vazio | `dinheiro` e/ou `dinheiro_por_bairro` |
| `todos_jogadores` | vazio | `dinheiro` |

Nas notícias de `bairro`, `grupo`, `bairro_sorteado` e `grupo_sorteado`, `efeito.dono_paga` (0 a 200) cobra esse valor de cada dono de bairro atingido, uma vez por dono, e põe o dinheiro na Represa; a notícia pode usar só `dono_paga`, sem `valorizacao`. Com `bairro_sorteado`, o sorteio escolhe um bairro que já tem dono, se houver. `figura` (opcional) é o id da figurinha em `web/noticias/<figura>.webp`; sem o arquivo, a notícia aparece sem figurinha.

O servidor lê o arquivo ao iniciar. Se um bairro for incluído ou removido, as partidas em andamento voltam para a sala de espera na próxima reinicialização.

### Preços e equilíbrio

Os preços seguem o valor do m² de casas à venda em cada bairro ([A Corrida dos Bairros](https://acorridadosbairros.com.br/sp/sao-jose-do-rio-preto/), dezembro de 2026): cada região tem um preço-base pela média dos seus bairros, e dentro do grupo a ordem segue o m² de cada um. Zona Norte e Zona Oeste ficam perto (cerca de R$ 1.800 a R$ 2.600/m²), Zona Leste e Zona Sul um degrau acima, e o Sul alto padrão bem acima (Quinta do Golfe e Eco Village passam de R$ 9.000/m²). Nova Esperança e São José Operário não têm amostra no levantamento; os preços deles são estimativas de bairro popular.

O aluguel vai de 15% a 21% do preço, conforme a região, para compensar a posição no tabuleiro (a Zona Oeste fica onde o primeiro lance mais cai), e a melhoria custa metade do preço. Com R$ 1.000 no começo e R$ 150 de salário, comprar tudo não cabe no bolso.

`simular.py` joga milhares de partidas com robôs usando as regras do `server.py` e mostra o tamanho dos aluguéis, o dinheiro parado, o que separa os jogadores, as trocas de líder e o retorno de cada região. Rode-o depois de mexer em preços, aluguéis ou regras:

```sh
python3 simular.py
python3 simular.py --cidade cidade/rio-preto.sugerido.json --cenarios 4x12 6x12
```

Com 4 jogadores e 12 rodadas, o aluguel típico é de R$ 34 (1 em 10 passa de R$ 100), o aluguel decide mais da metade da diferença entre os jogadores, a liderança troca umas 4 vezes e cada região rende de R$ 20 a R$ 24 por R$ 100 gastos. Antes eram R$ 18 de aluguel típico, 63% do patrimônio em dinheiro parado e 14% de diferença do 1º ao último.

### Imagens do álbum com a API da OpenAI

`gerar_imagens.py` pede cada cartão-postal à API de imagens da OpenAI (`/v1/images/edits`), mandando as figuras dos personagens como referência de estilo, e grava `web/lugares/<id>.webp`. O prompt de cada lugar fica no campo `cena` de `cidade/lugares.json`. Assim como o `gerar_cidade.py`, o script roda no computador de quem cuida do conteúdo, precisa do Pillow e não vai para a VPS. A chave fica só na variável de ambiente.

```sh
export OPENAI_API_KEY=...
python3 gerar_imagens.py                        # gera os lugares que ainda não têm imagem
python3 gerar_imagens.py catedral --qualidade high
python3 gerar_imagens.py --foto biblioteca=fachada.jpg biblioteca   # foto real do prédio como referência
```

Para incluir um lugar novo, acrescente-o a `cidade/lugares.json` e rode o script. Com `--foto`, uma foto real vai junto como referência, para o prédio ficar reconhecível; use foto com licença livre (por exemplo do Wikimedia Commons) e ponha o link dela em `fontes`. A foto não vai para o repositório. A Biblioteca usou a foto de "Fiscal de Posturas" (CC BY 3.0) do Wikimedia Commons; a Catedral, uma foto da fachada enviada por quem cuida do jogo.

### Desenhos das construções

`gerar_construcoes.py` pede à mesma API um desenho por tipo de construção com as três etapas lado a lado (fundo transparente), corta nas três construções e grava `web/construcoes/<tipo>-<nível>.webp` (320 px). Os prompts ficam em `TIPOS` no próprio script. Também roda só no computador de quem cuida do conteúdo.

```sh
export OPENAI_API_KEY=...
python3 gerar_construcoes.py --original /tmp/originais   # gera os tipos que faltam e guarda as imagens inteiras
python3 gerar_construcoes.py hospital                    # refaz um tipo
python3 gerar_construcoes.py --recortar /tmp/originais   # só refaz os recortes, sem chamar a API
```

### Figurinhas das notícias

`gerar_figurinhas.py` pede à mesma API uma figurinha (adesivo com borda branca e fundo transparente) para cada notícia engraçada, com os personagens do jogo como referência, e grava `web/noticias/<id>.webp` (512 px). As cenas ficam em `FIGURAS` no próprio script.

```sh
export OPENAI_API_KEY=...
python3 gerar_figurinhas.py              # gera as figurinhas que faltam
python3 gerar_figurinhas.py capivara     # refaz uma
```

### Revisar ou ampliar com a API da OpenAI

`gerar_cidade.py` envia o arquivo atual e o esquema para a API da OpenAI (Responses API com saída estruturada estrita) e grava a resposta em `cidade/rio-preto.sugerido.json`, que fica fora do Git. O script valida o arquivo novo e mostra o que mudou. Ele roda no computador de quem cuida do conteúdo, nunca no servidor do jogo, e não vai para a VPS.

```sh
export OPENAI_API_KEY=...   # a chave fica só no ambiente, nunca no repositório
python3 gerar_cidade.py
python3 gerar_cidade.py --pedido "Troque Jardim Nazaré por outro bairro da Zona Norte e crie 20 notícias novas."
python3 gerar_cidade.py --modelo gpt-4.1 --saida cidade/teste.json
```

O modelo padrão vem de `OPENAI_MODEL` (ou `gpt-4.1`). As instruções pedem bairros reais de Rio Preto, descrições curtas e verdadeiras, notícias fictícias e leves, adequadas a crianças, e mantêm os quatro bairros obrigatórios. Depois de revisar o texto, renomeie o arquivo para `rio-preto.json`, rode os testes e publique.

## Execução

```sh
python3 server.py                     # http://127.0.0.1:8030/
python3 -m unittest -v test_server    # testes
```

| Variável | Padrão | Uso |
| --- | --- | --- |
| `RPI_HOST` / `RPI_PORT` | `127.0.0.1` / `8030` | Endereço do servidor |
| `RPI_DATA_DIR` | `./dados` | Onde `salas.json` é gravado (volume `rp_imoveis_salas` na VPS) |
| `RPI_REVISION` | vazio | Commit exibido em `api/versao` |
| `RPI_CIDADE` | `cidade/rio-preto.json` | Arquivo da cidade |

As salas ficam em memória e são gravadas em `salas.json` (no máximo a cada 2 s) para sobreviver a reinícios. Uma sala sem uso por 12 horas é apagada. Há limite de 60 salas ativas e de 20 salas por rede por hora. Os aparelhos acompanham a sala por long polling em `api/salas/<código>/estado`; `api/cidade` entrega o tabuleiro sem o baralho de notícias. Os arquivos de `cidade/` não são servidos pela web.

O QR Code usa `web/vendor/qrcode.js` ([qrcode-generator](https://github.com/kazuhikoarase/qrcode-generator) 1.4.4, licença MIT).
