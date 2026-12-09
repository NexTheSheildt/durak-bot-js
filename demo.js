// В окне хранится сама партия. В рабочий поток передаём разрешённые ходы,
// свои карты бота и публичные события. Можно начать новую партию во время расчёта.
const D = window.Durak;
const element = id => document.getElementById(id);
const ranks = ['2','3','4','5','6','7','8','9','10','В','Д','К','Т'];
const suits = ['♣','♦','♥','♠'];
const cardName = id => ranks[D.rank(id)] + suits[D.suit(id)];
let game;
let brain;

function card(id) {
  const node = document.createElement('span');
  node.className = 'card';
  node.setAttribute('role', 'img');
  node.setAttribute('aria-label', cardName(id));
  node.title = cardName(id);
  const column = D.rank(id) === 12 ? 1 : D.rank(id) + 2;
  const row = [3,2,0,1][D.suit(id)];
  node.style.backgroundPosition = (column * 100 / 13) + '% ' + (row * 100 / 3) + '%';
  return node;
}

function label(move) {
  switch (move.type) {
    case 'take': return 'Беру';
    case 'end': return game.taking ? 'Хватит' : 'Бито';
    case 'cover': return 'Побить ' + cardName(game.pairs[move.i][0]) + ' картой ' + cardName(move.c);
    case 'transfer': return 'Перевести ' + cardName(move.c);
    case 'attack': return (game.pairs.length ? 'Подкинуть ' : 'Пойти ') + cardName(move.c);
  }
}

function render() {
  element('info').textContent = 'Козырь ' + suits[game.trump] + ' · В колоде ' + game.stock.length + ' · У бота ' + game.hands[1].length;
  element('table').replaceChildren(...game.pairs.map(([attack, defense]) => {
    const pair = document.createElement('span');
    pair.className = 'pair';
    pair.append(card(attack));
    if (defense !== null) pair.append(card(defense));
    return pair;
  }));
  element('hand').replaceChildren(...game.hands[0].map(card));
  element('actions').replaceChildren();
  if (game.result) {
    const loser = game.result.loser;
    element('status').textContent = loser === null ? 'Ничья.' : loser === 1 ? 'Ты выиграл!' : 'Бот выиграл.';
    return;
  }
  element('status').textContent = game.turn === 0 ? 'Твой ход. Выбери действие.' : 'Бот выбирает ход…';
  if (game.turn === 0) {
    for (const move of D.moves(game)) {
      const button = document.createElement('button');
      button.textContent = label(move);
      button.onclick = () => play(move);
      element('actions').append(button);
    }
  }
}

function play(move) {
  D.play(game, move, event => brain.observe(event));
  nextTurn();
}

async function nextTurn() {
  const active = game;
  render();
  if (game.result || game.turn !== 1) return;
  const view = D.view(game, 1, { history: false });
  try {
    const move = await (view.stage === 'defense' ? brain.chooseDefense(view)
      : view.stage === 'throw' ? brain.chooseThrowIn(view) : brain.chooseAttack(view));
    // Если за время поиска уже раздали новые карты, старый ответ устарел.
    if (game === active) play(move);
  } catch (error) {
    if (game === active) element('status').textContent = 'Ошибка выбора хода: ' + error.message;
  }
}

function start() {
  brain?.dispose();
  const options = new FormData(element('settings'));
  const rules = { deckSize: Number(options.get('size')), transfer: options.get('variant') === 'transfer' };
  const seeds = crypto.getRandomValues(new Uint32Array(2));
  game = D.deal(rules, seeds[0]);
  brain = D.createWorkerBot({ difficulty: options.get('level'), seed: seeds[1], rules });
  nextTurn();
}
element('settings').onsubmit = event => { event.preventDefault(); start(); };
start();
