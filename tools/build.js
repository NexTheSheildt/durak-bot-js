// Собираем те же исходники для браузера. Все модули включены и в Web Worker,
// поэтому демо открывается прямо с диска и не скачивает код во время партии.
const fs = require('node:fs');
const path = require('node:path');
const root = path.join(__dirname, '..');
const read = name => fs.readFileSync(path.join(root, 'src', name + '.js'), 'utf8');
const modules = ['engine', 'belief', 'difficulty', 'endgame', 'rollout', 'ismcts', 'response', 'bot'];
const code = `// Собрано командой npm run build из файлов src/.
(function () {
function install() {
${modules.map(read).join('\n')}
}
install();
${read('worker')}
globalThis.Durak = {
  ...DurakEngine, ...DurakBot,
  createWorkerBot: options => DurakWorker.createWorkerBot(options, '(' + install.toString() + ')();')
};
})();
`;
fs.writeFileSync(path.join(root, 'durak.browser.js'), code);
