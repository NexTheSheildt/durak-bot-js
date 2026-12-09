// Точка входа для Node.js. Игра хранит раздачу, а бот получает вид со своего места.
module.exports = { ...require('./src/engine'), ...require('./src/bot') };
