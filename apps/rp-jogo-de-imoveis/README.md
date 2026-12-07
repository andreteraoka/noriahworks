# RP Jogo de Imóveis

Jogo de compra e venda de bairros de São José do Rio Preto para a família. O tabuleiro fica na tela do organizador (TV ou projetor) e cada pessoa joga no próprio celular. Publicado em [`/rp-jogo-de-imoveis/`](https://noriahworks.tech/rp-jogo-de-imoveis/).

É um jogo independente: usa a ideia geral dos jogos de comprar imóveis (dados, compra, aluguel), que não é protegida, com nome, tabuleiro, regras e visual próprios. Não usa nomes, cartas ou elementos de jogos de marca registrada.

## Como funciona

- **Sala.** O organizador abre a sala e escolhe se também joga. A entrada segue o modelo da Roda de Perguntas: QR Code, só o nome, um aparelho por pessoa, e o organizador libera quem entra. De 2 a 6 jogadores.
- **Tabuleiro.** 24 casas no contorno de uma grade 7 × 7: 18 bairros em 6 grupos de 3, a Saída, 3 casas de Notícia, o IPTU e a Represa Municipal (descanso). Toque numa casa para ver dono, valor, aluguel e melhorias.
- **Vez.** Quem está na vez joga dois dados no celular e anda. Bairro à venda: compra ou passa. Bairro de outra pessoa: paga o aluguel na hora. Bairro próprio: pode fazer uma melhoria (até 3), que multiplica o aluguel por 3, 6 e 10. Quem tem o grupo inteiro cobra aluguel em dobro nos bairros sem melhoria. Passar pela Saída rende o salário.
- **Notícias.** Cair numa casa de Notícia sorteia uma notícia que valoriza ou desvaloriza bairros, ou dá ou tira dinheiro de quem caiu. No começo de cada rodada sai também uma notícia de bairro. O valor de cada bairro fica entre 50% e 200% do preço de tabela e muda o preço de compra, o aluguel e o patrimônio.
- **Negociação.** A qualquer momento da partida, um jogador propõe uma troca: bairros dele, e dinheiro se quiser, por bairros de outro, com ou sem dinheiro. O outro aceita ou recusa no celular. As melhorias vão junto com o bairro.
- **Sem eliminação.** Quem não consegue pagar vende ao banco, pela metade do valor, os bairros mais baratos até cobrir a conta. Se ainda faltar, paga o que tem e continua com zero.
- **Fim.** A partida tem de 6 a 20 rodadas, à escolha do organizador (padrão: 12). Vence quem tiver o maior patrimônio: dinheiro, valor atual dos bairros e melhorias.
- **Organizador.** Libera e tira jogadores (os bairros de quem sai voltam ao banco), destrava a vez de quem sumiu (joga os dados por ele, sem comprar) e usa o botão "Encerrar" para terminar a partida ou fechar a sala. O modo telão e a voz (lê as notícias e a vez) servem para a TV.

## A cidade: `cidade/rio-preto.json`

Todo o conteúdo do jogo fica num arquivo JSON: regras numéricas, grupos (nome e cor), bairros (nome, nome curto, grupo, preço, aluguel, custo da melhoria e descrição), casas especiais, a ordem do tabuleiro e as notícias. O formato está em `cidade/esquema.json` (JSON Schema) e `cidade.py` confere o resto: ids, referências, limites e equilíbrio entre notícias boas e ruins.

```sh
python3 cidade.py                     # valida cidade/rio-preto.json
python3 cidade.py outro-arquivo.json  # valida outro arquivo
```

Os bairros Eco Village, Santa Regina, Vila Ideal e Jardim Tarraf são obrigatórios (os testes conferem). Os preços e a divisão em grupos são uma primeira proposta para o jogo, não uma avaliação do mercado. As notícias são fictícias e não citam pessoas, empresas ou marcas.

Cada notícia tem um alvo e um efeito:

| `alvo.tipo` | `alvo.id` | Efeito usado |
| --- | --- | --- |
| `bairro`, `grupo` | id do bairro ou do grupo | `valorizacao` (−30 a 30 pontos percentuais) |
| `bairro_sorteado`, `grupo_sorteado` | vazio (use `{bairro}` ou `{grupo}` no texto) | `valorizacao` |
| `todos_bairros` | vazio | `valorizacao` |
| `jogador` (quem caiu na casa) | vazio | `dinheiro` e/ou `dinheiro_por_bairro` |
| `todos_jogadores` | vazio | `dinheiro` |

O servidor lê o arquivo ao iniciar. Se um bairro for incluído ou removido, as partidas em andamento voltam para a sala de espera na próxima reinicialização.

### Revisar ou ampliar com a API da OpenAI

`gerar_cidade.py` envia o arquivo atual e o esquema para a API da OpenAI (Responses API com saída estruturada estrita) e grava a resposta em `cidade/rio-preto.sugerido.json`, que fica fora do Git. O script valida o arquivo novo e mostra o que mudou. Ele roda no computador de quem cuida do conteúdo, nunca no servidor do jogo, e não vai para a VPS.

```sh
export OPENAI_API_KEY=...   # a chave fica só no ambiente, nunca no repositório
python3 gerar_cidade.py
python3 gerar_cidade.py --pedido "Troque Vila Toninho por Jardim Bordon e crie 20 notícias novas."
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
