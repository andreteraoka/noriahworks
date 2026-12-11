// Nova Vida · textos de cena da versão 0.8 (revisões editoriais de 11/12/2026).
// Fonte: docs/narrativa.md e docs/almas/campanha.md. Frases marcadas com "proposta"
// foram escritas para a v1 e devem ser revistas pelo autor.
window.ROTEIRO = {
  aviso: 'Esta história fala de morte, perda e escolhas difíceis. Você pode fazer uma pausa entre os casos.',

  abertura: [
    { quem: 'marechal', fala: 'Finalmente acordou. O senhor vai cuidar das almas da Terceira Pedra.' },
    { quem: 'demiurgo', fala: 'E se eu errar?' },
    { quem: 'marechal', fala: 'Vamos contar. É para isso que serve o livro.' },
    { quem: 'marechal', objeto: 'caco-azul', fala: 'A mesa balança. Calce o pé com este caco azul.' },
    { quem: 'caronte', fala: 'Carta para o senhor! Duas chaves: uma casa no céu e uma no inferno. Pode escolher. Eu só entrego.' },
  ],

  tutorial: [
    { quem: 'marechal', fala: 'Leia o relato e as barras. Toque numa casa com vaga e carimbe. Cada casa recebe {vagas} almas.' },
    { quem: 'marechal', objeto: 'ampulheta', fala: 'O senhor tem 30 segundos. Se o tempo acabar, a alma deixa de existir e eu anoto duas faltas. Nove faltas e o senhor sai da mesa.' },
    { quem: 'caronte', fala: 'Cada casa lê três barras. A principal vale dobrado. Combinou, rende moedas. Não combinou, é falta.' },
    { quem: 'caronte', objeto: 'chave', fala: 'Na dúvida, o portal manda a alma para outra vida. Três vezes por partida. Com {preco} moedas eu trago outra chave. Sem desconto.' },
  ],

  avisos: {
    1: 'Primeiro aviso. Três faltas. O senhor esquece. O livro, não.',
    2: 'Segundo aviso. Mais três e o senhor sai da mesa.',
    3: 'Nove faltas. Pode soltar o carimbo.',
  },

  derrota: {
    'Terceiro aviso': { quem: 'marechal', fala: 'A cadeira fica vazia até chegar outro julgador.' },
    'Lotação': { quem: 'caronte', fala: 'Moedas de menos para outra chave. Sinto muito: carimbo devolvido.' },
  },

  // Depois da decisão de cada parte de "Os onze segundos"
  partes: {
    2: { quem: 'caronte', objeto: 'foto', fala: 'Rosa deixou uma foto. Bicicleta amassada. Na cesta, uma caixa de pizza.' },
    3: { quem: 'caronte', fala: 'Pedido rasgado. Da pizzaria para a pizzaria. Arquivei mesmo assim.' },
    6: { quem: 'senhor', objeto: 'foto', fala: 'Você viu uma caixa na bicicleta. Chegou a ver a menina fazendo uma entrega?' },
    9: { quem: 'caronte', fala: 'Na filmagem completa, um rapaz mexe nos fios do semáforo. Ninguém viu isso no jornal.' },
    10: { quem: 'caronte', fala: 'O estagiário pediu a peça certa por escrito. Arquivaram o pedido.' },
    11: { quem: 'caronte', fala: 'Na fita da esquina, antes da freada, alguém grita “Parem!”. O semáforo estava apagado.' },
    12: { quem: 'caronte', fala: 'Pedido de teste. A pizza era de mentira. A pressa do Davi, não.' },
    13: { quem: 'senhor', fala: 'Nove minutos parado. A ficha de Davi mostrava isso?' },
    14: { quem: 'caronte', tira: true, fala: 'Boletim corrigido. Bia vinha na mão certa. E foi o próprio Davi quem contou.' },
  },

  memorias: {
    '08.01': 'O menino escondido na foto da cozinha... era eu.',
    '08.03': 'Ela errava sempre a mesma nota. Eu marcava o compasso com a colher.',
    '08.04': 'Ele levou dois guarda-chuvas quando foi me buscar.',
    '08.05': 'A piada sobre o aluguel foi contada no meu casamento.',
    '08.06': 'Ela pôs duas passagens no bolso da mala. Eu não perguntei pela segunda.',
    '08.07': 'Meu primo ainda guarda uma cama livre na pensão.',
    '08.08': 'A costura no forro daquele casaco fui eu que fiz.',
    '08.09': 'Foi ela quem me ligou naquela noite. Eu não atendi.',
    '08.10': 'Meu irmão mandou encurtar as pernas da mesa para me dar.',
  },

  // proposta: profissão, frase dita em vida, morte. Ver docs/almas/campanha.md
  passados: {
    Pastor: { frase: 'Quem quer perdão pede em voz alta.', morte: 'Morreu na estrada, depois de adiar uma visita. A última mensagem no telefone começava com “Se der tempo”.',
      Rigidez: 'Recusou uma visita porque a pessoa não pediu desculpas em público.',
      Vaidade: 'Cortou a confissão de um fiel da fita para preservar o sermão.',
      Indiferença: 'Mandou retirar da lista de alimentos quem não contribuía.' },
    Juiz: { frase: 'Prazo é prazo.', morte: 'Sofreu um infarto numa homenagem. Quem pediu ajuda foi alguém que ele nunca quis ouvir no tribunal.',
      Rigidez: 'Recusou um documento recebido doze minutos depois do prazo.',
      Vaidade: 'Leu a sentença para a imprensa antes de ouvir a defesa.',
      Indiferença: 'Mandou famílias saírem de casa sem conferir quem ainda não tinha para onde ir.' },
    Árbitro: { frase: 'Apito dado não volta.', morte: 'Passou mal numa partida beneficente. Um antigo reserva parou o jogo para chamar ajuda.',
      Rigidez: 'Expulsou o garoto que saiu do campo para abraçar o pai.',
      Vaidade: 'Pediu ao telão que repetisse seu gesto enquanto um atleta chorava.',
      Indiferença: 'Deixou o reserva de fora da foto oficial e lhe entregou a câmera.' },
  },

  alzira: [
    { quem: 'demiurgo', objeto: 'prato-azul', fala: 'O caco... encaixa na borda deste prato.' },
    { quem: 'demiurgo', fala: 'Ela punha um prato para mim toda noite. Mãe.' },
  ],
  alziraExterminada: { quem: 'senhor', fala: 'A mesa voltou a balançar. Posso segurar com o pé?' },

  epilogo: {
    senhorPergunta: 'Se soubesse que era ela, o que você teria perguntado antes de decidir?',
    comCondenacao: 'Mandei {nome} {para_casa} por menos que isso. Se a medida é a mesma, eu mereço o inferno.',
    semCondenacao: 'Passei a vida achando que só os outros falhavam.',
    senhor: 'E agora que sabe quanto pesa essa medida, ainda quer usá-la para todos?',
    mediano: 'O livro fechou. Nem limpo, nem perdido.',
    excepcional: 'Raras vezes este livro chegou ao fim tão limpo.',
    excepcionalMae: 'O livro chegou ao fim quase limpo. Uma página pesa mais que as outras.',
    maeNaFolha: { casa: 'Mandou a própria mãe {para_casa}, sem saber quem era.', reencarnacao: 'Deu à própria mãe uma vida nova, sem lembrança dele.', exterminio: 'Deixou a própria mãe esperar até o relógio acabar.' },
    mae: 'Deixou um prato esperando na mesa da mãe, noite após noite.',
  },

  finais: {
    aceitar: { titulo: 'O julgamento', texto: 'O demiurgo carimba a própria ficha. O carimbo pesa o mesmo de sempre. Para onde ele vai, e por quanto tempo, o livro não diz.' },
    reencarnar: { titulo: 'Nova vida', texto: 'O portal se abre. Uma vida nova, sem lembrança. Talvez, desta vez, ele pergunte antes de decidir.' },
    todos: { titulo: 'Justiça para todos', texto: 'O Marechal tira o quepe e pergunta: “Todos?”. Põe na mesa uma segunda ficha. É a dele, ainda em branco.' },
  },

  // Frases do resultado (revisão editorial 0.6). {nome}, {no_casa} = "no Pomar da Aurora", {a_casa} = "O Pomar da Aurora".
  resultados: {
    100: ['{nome} nem precisou perguntar onde ficava o quarto.', 'Carimbo limpo. {nome} entrou sem bater.', '{nome} parecia ter a chave desde sempre.',
          '{nome} entrou {no_casa} como quem volta para casa.', '{a_casa} parecia esperar por {nome} havia muito tempo.',
          '{nome} reconheceu o caminho antes de ver a porta.', 'Encaixe perfeito. {a_casa} abriu espaço sem ninguém pedir.'],
    85: ['Não é perfeito, mas {nome} já arrumou a cama.', '{nome} levou um tempo, mas se ajeitou {no_casa}.',
         '{nome} hesitou na porta, mas ficou {no_casa}.', 'Bom lugar. {nome} desfez a mala devagar.',
         '{nome} achou um canto seu {no_casa}.', 'Combina bem. {nome} ainda olha para trás, às vezes.'],
    50: ['{nome} ficou {no_casa}, mas não desfez a mala.', 'Serve. {nome} e a casa ainda não se entendem.',
         '{a_casa} aceitou {nome}. Os vizinhos estranharam.', 'Coube por pouco. {nome} dorme perto da porta.'],
    0: ['{nome} bateu na porta errada.', 'Ninguém {no_casa} entendeu por que {nome} chegou.',
        'Carimbo torto. {nome} não combina com esta casa.', '{a_casa} recebeu {nome} de má vontade.'],
    reencarnacao: ['{nome} atravessou o portal sem olhar para trás.', 'Outra vida para {nome}. Sem lembrança, sem ficha.',
                   'O portal piscou. Em algum lugar, alguém nasceu chorando.', '{nome} ganhou uma página em branco.'],
    exterminio: ['O relógio bateu. {nome} virou poeira antes do carimbo.', 'Ninguém escolheu. {nome} deixou de existir. O livro anotou.',
                 '{nome} esperou uma palavra que não veio. A cadeira ficou vazia.', 'O relógio não esperou. Uma pessoa a menos.'],
    semVaga: ['Não havia porta aberta para {nome}. Apagou-se no corredor.', 'Todas as casas cheias. {nome} se apagou na fila.'],
  },
  // 0.8 · reação logo depois do carimbo: quem fala diz a qualidade da decisão e o ganho em moedas.
  reacoes: {
    100: { quem: 'caronte', falas: ['Três moedas! Isso é que é encaixe.', 'Na mosca. Três moedas para a bolsa.', 'Três moedas. Vou ter que preencher o recibo em três vias.', 'Casa certa, três moedas. Nem precisei de mapa.'] },
    85: { quem: 'caronte', falas: ['Duas moedas. Bom encaixe, sem papelada extra.', 'Duas moedas para a bolsa. Combinou bem.', 'Duas moedas. Para três, a casa precisava combinar mais.', 'Duas moedas. O formulário de reclamação fica na gaveta.'] },
    50: { quem: 'senhor', falas: ['Coube. Mas caber é o mesmo que combinar?', 'Uma moeda. O que dizia a barra que vale o dobro?', 'Uma moeda só. Não havia casa melhor?', 'Passou raspando. Você leu a história até o fim?'] },
    0: { quem: 'marechal', falas: ['Erro. Nenhuma moeda e uma falta.', 'Casa errada para esta alma. Falta anotada.', 'Falta. Olhe a barra que vale o dobro antes de carimbar.', 'Carimbo errado. Uma falta no livro.'] },
    reencarnacao: { quem: 'caronte', falas: ['Portal usado. Nenhuma moeda, nenhuma falta. Mas eu anoto.', 'Mais uma vida nova. Não rende moeda, mas não gasta vaga.', 'Portal aberto. Sem moeda, sem falta e com uma reencarnação a menos.'] },
    exterminio: { quem: 'marechal', falas: ['Tempo esgotado. Duas faltas.', 'O relógio decidiu pelo senhor. Duas faltas.', 'Trinta segundos não esperam. Duas faltas.'] },
  },
  // Uma vez por partida cada, no lugar da reação comum (nunca depois de erro). No máximo uma a cada cinco almas.
  especiais: {
    primeiraCheia: { quem: 'caronte', fala: 'Casa lotada. Tenho outras chaves. Por {preco} moedas, claro.' },
    tresSeguidas: { quem: 'marechal', fala: 'Três carimbos perfeitos seguidos. Não se acostume.' },
    rapida: { quem: 'senhor', fala: 'Menos de quatro segundos. Deu tempo de ler o nome?' },
    ultimoSegundo: { quem: 'marechal', fala: 'No limite. A ampulheta reparou.' },
    metade: { quem: 'caronte', fala: 'Metade do livro. O correio do além não fecha para almoço.' },
    mesmoGrupo: { quem: 'caronte', fala: 'Outra alma da mesma profissão. Devem ter combinado a viagem.' },
  },
  // Quando as moedas chegam ao preço de uma casa.
  compra: ['Uma casa nova custa {preco} moedas, e o senhor já tem. Toque em “Comprar casa”.', 'Moedas suficientes para uma chave nova. Quer mais uma casa?', 'O saldo já paga outra chave de {preco} moedas. Recibo por minha conta.'],
  // Caronte abre a gaveta da loja.
  loja: ['Chaves novas, recém-polidas. Escolha com calma.', 'Céu ou inferno? Eu só cobro.', 'Cada chave abre uma casa com {vagas} vagas. Os vizinhos vêm de brinde.', 'O relógio espera aqui fora. Pode olhar à vontade.'],

  // 0.9 · o Senhor comenta quando a casa combina, mas a história pesa no outro lado (proposta).
  moral: {
    ceu: ['{nome} tinha {traco} em 5 e foi para o céu. A casa combinou. E a história?', '{traco} em 5, e a porta do céu abriu. A conta fecha. Você fecharia?', 'O carimbo diz céu. A barra de {traco} diz outra coisa. Quem você ouviu?'],
    inferno: ['{nome} tinha {traco} em 5 e foi para o inferno. O carimbo não pergunta. Eu pergunto.', '{traco} em 5, e mesmo assim, inferno. Foi pela história ou pela barra?', 'Inferno com {traco} em 5. A casa combinou. Você leu até o fim?'],
  },
  // 0.9 · para quem já terminou uma partida (proposta)
  aberturaDeNovo: [
    { quem: 'marechal', fala: 'De volta. O senhor não lembra, mas o livro lembra.' },
    { quem: 'demiurgo', fala: 'Eu já estive aqui?' },
    { quem: 'marechal', objeto: 'caco-azul', fala: 'A mesa balança de novo. Calce o pé com este caco azul. Dessa vez, repare na cor.' },
    { quem: 'caronte', fala: 'Carta para o senhor! As mesmas duas chaves de sempre. Pode escolher outras. Eu só entrego.' },
  ],
  // 0.9 · o que fica na tela de derrota: um pedaço do passado e o caco (proposta)
  derrotaPista: 'Debaixo da mesa, o caco azul continua calçando o pé. De onde ele veio? Talvez numa próxima vez você descubra.',
  // 0.9 · caderno dos onze segundos: uma pergunta antes da folha final. Não rende ponto (proposta).
  caderno: {
    pergunta: 'Antes de virar a folha: o que derrubou Bia naquela noite?',
    opcoes: [
      ['contramao', 'Ela vinha na contramão.'],
      ['semaforo', 'Um semáforo apagado e um entregador com pressa.'],
      ['entrega', 'Ela fazia entregas escondida e se distraiu.'],
    ],
    certa: 'semaforo',
    acertou: 'Você juntou os onze segundos. Davi não mentiu sozinho: muita gente ajudou a contar a versão errada.',
    errou: 'O boletim corrigido diz outra coisa. Bia vinha na mão certa, e o semáforo estava apagado.',
  },

  // 1.0 · tutorial dentro da mesa: cada passo aponta uma parte da tela. O relógio só começa no fim (proposta).
  guia: [
    { quem: 'marechal', alvo: '.historia', fala: 'Cada alma conta um pedaço da vida. Leia primeiro. Hoje o relógio espera; amanhã, não.' },
    { quem: 'caronte', alvo: '.barras', fala: 'Verde é virtude, vermelho é pecado, de 1 a 5. É isso que as casas leem.' },
    { quem: 'marechal', alvo: '.faixas', fala: 'Céu em cima, inferno embaixo. Toque numa casa para ver o que ela lê.', espera: 'casa' },
    { quem: 'caronte', alvo: '.ficha', fala: 'As barras douradas são as que essa casa lê. A do ×2 vale dobrado. Combinou, rende moedas. Não combinou, é falta.' },
    { quem: 'marechal', alvo: '.acoes', fala: 'Carimbe para decidir. Na dúvida, o portal manda a alma para outra vida: três vezes por partida. O relógio começa agora.' },
  ],

  // 1.0 · a partida tem cinco dias. Entre eles, o Boletim do Além e uma carta surpresa (proposta).
  dias: {
    titulos: ['Primeiro dia', 'Segundo dia', 'Terceiro dia', 'Quarto dia', 'Último dia'],
    aberturas: [
      'A fila começa na porta e some na neblina. Hoje é o seu primeiro dia.',
      'O café do além é frio, mas é pontual. A fila já está maior que ontem.',
      'Caronte chegou com a bolsa pesada. Diz que é correspondência atrasada.',
      'O Marechal mandou trocar a lâmpada da mesa. Ninguém lembra quando ela queimou.',
      'Último dia. O livro tem poucas páginas em branco.',
    ],
    boletins: [
      { manchete: 'SEMÁFORO DA AVENIDA CONTINUA APAGADO', texto: 'A prefeitura insiste que o conserto foi feito às seis. Os moradores contam outra coisa.' },
      { manchete: 'PIZZARIA FECHA AS PORTAS', texto: 'Ex-entregadores dizem que o prazo de onze segundos por esquina era impossível. O dono não quis falar.' },
      { manchete: 'MENINA DA BICICLETA VOLTA A TREINAR', texto: 'Bia ainda manca, mas já corre. Diz que um dia vai contar a história inteira.' },
      { manchete: 'PENSÃO DA RUA DAS LOUÇAS É VENDIDA', texto: 'Os móveis foram para o depósito. Entre eles, uma mesa de cozinha com um pé mais curto.' },
    ],
  },
  cartas: {
    galochas: { titulo: 'Quatro pares de galochas', quem: 'caronte', grupo: 4, lado: 'Céu', vale: 8,
      texto: 'Quatro crianças chegaram juntas, cada uma com as botas de outra, para ninguém ir embora sozinho. Elas querem ficar na mesma casa do céu.' },
    foto: { titulo: 'A fotografia dobrada', quem: 'marechal', grupo: 3, lado: null, vale: 8,
      texto: 'Três soldados trazem uma foto dobrada ao meio. Pedem para ficar juntos. O terceiro pergunta se, desta vez, pode aparecer inteiro.' },
    chave: { titulo: 'A chave reserva', quem: 'caronte', grupo: 5, lado: 'Céu', vale: 13,
      texto: 'Cinco vizinhas cuidavam juntas das crianças do prédio. Todas tinham a mesma chave. Querem continuar no mesmo endereço.' },
    obra: { titulo: 'Obra no fim de semana', quem: 'caronte',
      texto: 'Sobrou tijolo da última reforma. Escolha uma casa sua para ganhar duas vagas. Uma obra por casa.' },
    senhor: { titulo: 'Visita do Senhor', quem: 'senhor',
      texto: 'O Senhor sentou na beira da mesa. “Você trabalhou bastante. Escolha um presente. Só um.”' },
    bolso: { titulo: 'O bolso do casaco', quem: 'caronte',
      texto: 'Caronte achou moedas no forro do casaco de uma alma. “Achado não é roubado. É arquivado. Fica com o senhor.”', moedas: 3 },
  },
  grupoAcolhido: 'O grupo ficou junto. As famílias mandaram um agradecimento: +2 moedas. O que sobrou do vale voltou para o arquivo.',
  grupoAdiado: 'O grupo vai esperar no corredor de cima. Nenhuma falta. Mas elas não voltam nesta partida.',

  // proposta: dita uma única vez, no primeiro extermínio da partida
  primeiroExterminio: { quem: 'marechal', objeto: 'vela-apagada', fala: 'Não foi para o céu nem para o inferno. Não foi para lugar nenhum. Isso é o nada.' },
  // Frase de traço sob as barras (revisão editorial 0.7): só para a barra principal da casa que mais combina, quando vale 5.
  tracos: {"Humildade": ["Nunca contou o que fez de bom.", "Pedia ajuda sem se envergonhar."], "Generosidade": ["Dava antes de pedirem.", "Dividia até o que faltava."], "Castidade": ["Guardou a promessa que fez.", "Fiel mesmo quando ninguém via."], "Bondade": ["Cuidava de quem ninguém via.", "Não deixava ninguém chorar sozinho."], "Temperança": ["Sabia a hora de parar.", "Nunca pediu mais que o bastante."], "Paciência": ["Esperava sem brigar com o relógio.", "Ouvia até o fim."], "Diligência": ["Terminava tudo o que começava.", "Trabalhava até a última luz."], "Soberba": ["Queria sempre a última palavra.", "Pedia aplausos para os próprios gestos."], "Avareza": ["Cobrava até o troco do favor.", "Contava o lucro antes da pessoa."], "Luxúria": ["Queria sempre quem não podia ter.", "Confundia insistência com carinho."], "Inveja": ["Doía ver alguém chegar antes.", "Contava os sucessos dos outros."], "Gula": ["Sempre cabia mais um copo.", "Comia primeiro, dividia depois."], "Ira": ["Gritava antes de perguntar.", "Explodia por pouco, pedia desculpa tarde."], "Preguiça": ["Sempre deixava para segunda-feira.", "Esperava que outro resolvesse."]},
};
