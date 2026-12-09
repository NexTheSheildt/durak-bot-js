const test = require('node:test');
const assert = require('node:assert/strict');
const D = require('..');

// Одни и те же раздачи делают ошибку воспроизводимой. Движок проверяет каждый ход.
for (const deckSize of [36, 52]) {
  for (const transfer of [false, true]) {
    test('Полная партия: ' + deckSize + ', перевод ' + transfer, () => {
      const rules = { deckSize, transfer };
      const game = D.deal(rules, 89);
      const bots = ['medium', 'easy'].map((difficulty, seat) => D.createBot({ rules, difficulty, seed: seat + 71 }));
      let turns = 0;
      while (!game.result && turns++ < 2500) {
        const view = D.view(game, game.turn, { history: false });
        assert.equal(view.hands, undefined);
        assert.equal(view.stock, undefined);
        const bot = bots[view.self];
        const move = view.stage === 'defense' ? bot.chooseDefense(view)
          : view.stage === 'throw' ? bot.chooseThrowIn(view) : bot.chooseAttack(view);
        assert.ok(view.legal.some(candidate => D.sameMove(candidate, move)));
        D.play(game, move, event => bots.forEach(player => player.observe(event)));
      }
      assert.ok(game.result, 'Партия должна закончиться');
    });
  }
}
for (const algorithm of ['pimc', 'ismcts']) {
  test('Поиск ' + algorithm + ' выбирает разрешённую карту', () => {
    const game = D.deal({}, 53);
    const bot = D.createBot({ difficulty: 'hard', config: { algorithm, error: 0 } });
    const view = D.view(game, game.turn);
    assert.ok(view.legal.some(D.sameMove.bind(null, bot.chooseAttack(view))));
    assert.equal(bot.stats.algorithm, algorithm);
  });
}
