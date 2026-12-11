// Nova Vida · textos de cena da versão 0.5.
// Fonte: docs/narrativa.md e docs/almas/campanha.md. Frases marcadas com "proposta"
// foram escritas para a v1 e devem ser revistas pelo autor.
window.ROTEIRO = {
  aviso: 'Esta história fala de morte, perda e escolhas difíceis. Você pode fazer uma pausa entre os casos.',

  abertura: [
    { quem: 'marechal', fala: 'Finalmente acordou. O senhor vai cuidar das almas da Terceira Pedra.' },
    { quem: 'demiurgo', fala: 'E se eu errar?' },
    { quem: 'marechal', fala: 'Vamos contar. É para isso que serve o livro.' },
    { quem: 'marechal', objeto: 'caco', fala: 'A mesa balança. Tome, ponha este caco azul embaixo do pé.' },
    { quem: 'caronte', fala: 'Carta para o senhor! Duas chaves: uma casa no céu e uma no inferno. Pode escolher. Eu só entrego.' },
  ],

  tutorial: [
    { quem: 'marechal', fala: 'Cada casa recebe cinco almas. Leia o que a pessoa conta, confira as barras e escolha uma casa com vaga.' },
    { quem: 'marechal', objeto: 'ampulheta', fala: 'O senhor tem 30 segundos. Quando o tempo acaba, a alma desaparece de vez. E eu anoto duas faltas.' },
    { quem: 'marechal', fala: 'Cada casa olha para uma qualidade principal e duas parecidas. Quanto mais a pessoa combina com a casa, mais moedas o senhor ganha.' },
    { quem: 'marechal', objeto: 'portal', fala: 'Em dúvida, mande a alma reencarnar. São só três chances na partida inteira.' },
    { quem: 'caronte', objeto: 'chave', fala: 'Com oito moedas eu trago a chave de uma casa nova. Qualquer lado. Sem juros, só um pouco de fuligem.' },
  ],

  avisos: {
    1: 'Primeiro aviso. Três faltas no livro. Eu não esqueço, mesmo sem memória.',
    2: 'Segundo aviso. Mais três e o senhor sai da mesa.',
    3: 'Terceiro aviso. Nove faltas. O livro está cheio de rasuras. O senhor está dispensado.',
  },

  derrota: {
    'Terceiro aviso': { quem: 'marechal', fala: 'Nove faltas. A cadeira fica vazia até chegar outro julgador.' },
    'Lotação': { quem: 'caronte', fala: 'Não há vaga em casa nenhuma, nem moeda para outra chave. O livro fechou sozinho.' },
  },

  // Depois da decisão de cada parte de "Os onze segundos"
  partes: {
    2: { quem: 'caronte', objeto: 'foto', fala: 'Rosa deixou uma fotografia na mesa. A bicicleta amassada, e uma caixa de pizza na cesta.' },
    3: { quem: 'caronte', fala: 'Nilo mandou rasgar o pedido. O endereço de entrega era a própria pizzaria. Curioso, não?' },
    6: { quem: 'senhor', objeto: 'foto', fala: 'Você viu uma caixa na bicicleta. Chegou a ver a menina fazendo uma entrega?' },
    9: { quem: 'caronte', fala: 'Na filmagem completa, um rapaz mexe nos fios do semáforo. Ninguém viu isso no jornal.' },
    10: { quem: 'caronte', fala: 'A peça do semáforo era usada. O estagiário avisou que não servia. Mandaram esperar.' },
    11: { quem: 'caronte', fala: 'Na fita da esquina, antes da freada, alguém grita “Parem!”. O semáforo estava apagado.' },
    12: { quem: 'caronte', fala: 'O pedido daquela noite era um teste. A pizza saía da loja para voltar à loja.' },
    13: { quem: 'senhor', fala: 'Os nove minutos parados no mapa. Davi estava socorrendo um homem na calçada.' },
    14: { quem: 'caronte', tira: true, fala: 'Boletim corrigido. Bia vinha na mão certa. E foi o próprio Davi quem contou.' },
  },

  memorias: {
    '08.01': 'O menino escondido na foto da cozinha... era você.',
    '08.03': 'Ela errava sempre a mesma nota. Você marcava o compasso com a colher.',
    '08.04': 'Ele levou dois guarda-chuvas quando foi buscar você.',
    '08.05': 'A piada sobre o aluguel foi contada no seu casamento.',
    '08.06': 'Ela pôs duas passagens no bolso da mala. Você não perguntou pela segunda.',
    '08.07': 'Seu primo ainda guarda uma cama livre na pensão.',
    '08.08': 'A costura no forro daquele casaco foi você quem fez.',
    '08.09': 'Do outro lado da ligação, a mãe pediu silêncio só para ouvir o filho respirar.',
    '08.10': 'Seu irmão mandou encurtar as pernas da mesa para dar a você.',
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
    Árbitro: { frase: 'Regra é regra.', morte: 'Passou mal numa partida beneficente. Um antigo reserva parou o jogo para chamar ajuda.',
      Rigidez: 'Expulsou o garoto que saiu do campo para abraçar o pai.',
      Vaidade: 'Pediu ao telão que repetisse seu gesto enquanto um atleta chorava.',
      Indiferença: 'Deixou o reserva de fora da foto oficial e lhe entregou a câmera.' },
  },

  alzira: [
    { quem: 'demiurgo', objeto: 'prato', fala: 'O caco... encaixa na borda deste prato.' },
    { quem: 'demiurgo', fala: 'Ela punha um prato para mim toda noite. Mãe.' },
  ],
  alziraExterminada: { quem: 'senhor', fala: 'A mesa voltou a balançar. Deixe, eu seguro com o pé.' },

  epilogo: {
    senhorPergunta: 'Se fosse sua mãe, o que o senhor teria perguntado antes de decidir?',
    comCondenacao: 'Eu sei para onde mandei quem fez isso. Se a medida é a mesma, eu mereço o inferno.',
    semCondenacao: 'Passei a vida achando que só os outros falhavam.',
    senhor: 'E agora que sabe quanto pesa essa medida, ainda quer usá-la para todos?',
    mediano: 'Seu desempenho foi mediano.',
    excepcional: 'Raras vezes este livro chegou ao fim tão limpo.',
    mae: 'Deixou um prato esperando na mesa da mãe, noite após noite.',
  },

  finais: {
    aceitar: { titulo: 'O julgamento', texto: 'O demiurgo carimba a própria ficha. O carimbo pesa o mesmo de sempre. Para onde ele vai, e por quanto tempo, o livro não diz.' },
    reencarnar: { titulo: 'Nova vida', texto: 'O portal se abre. Uma vida nova, sem lembrança. Talvez, desta vez, ele pergunte antes de decidir.' },
    todos: { titulo: 'Justiça para todos', texto: 'O Marechal tira o quepe. — Todos? Ele põe na mesa uma segunda ficha. É a dele. A história ainda está em branco.' },
  },
};
