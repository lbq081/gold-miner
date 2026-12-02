// 把 index.html + style.css + audio.js + game.js 打包成单文件 gold-miner.html
const fs = require('fs');
const path = require('path');

const root = 'D:/gold';
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const css = fs.readFileSync(path.join(root, 'style.css'), 'utf8');
const audio = fs.readFileSync(path.join(root, 'audio.js'), 'utf8');
const game = fs.readFileSync(path.join(root, 'game.js'), 'utf8');

for (const [name, src] of [['audio.js', audio], ['game.js', game]]) {
  if (src.includes('</script')) throw new Error(name + ' 含有 </script，无法内联');
}

let out = html
  .replace('<link rel="stylesheet" href="style.css" />', '<style>\n' + css + '\n</style>')
  .replace('<script src="audio.js"></script>', '<script>\n' + audio + '\n</script>')
  .replace('<script src="game.js"></script>', '<script>\n' + game + '\n</script>');

if (out.includes('src="game.js"') || out.includes('href="style.css"')) {
  throw new Error('内联失败：仍存在外部引用');
}

fs.writeFileSync(path.join(root, 'gold-miner.html'), out, 'utf8');
console.log('gold-miner.html 生成成功，大小', (Buffer.byteLength(out) / 1024).toFixed(1) + ' KB');
