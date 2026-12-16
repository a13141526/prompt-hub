const fs = require('fs');
const path = require('path');

const root = path.resolve(__dirname, '..');
const htmlPath = path.resolve(root, '..', '行业提示词库.html');
const src = fs.readFileSync(htmlPath, 'utf8');
const css = src.match(/<style>([\s\S]*?)<\/style>/)[1];

const outDir = path.resolve(root, 'public');
fs.mkdirSync(outDir, { recursive: true });
fs.writeFileSync(path.join(outDir, 'base.css'), css.trim() + '\n', 'utf8');
console.log('base.css bytes:', css.length);
