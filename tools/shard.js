/* 把 data/library.json 拆成 data/industries/NN-id.json（一个工作类型一个文件，便于单独提交与同步）
   同时生成 data/industries-gz/NN-id.json.b64（gzip+base64 压缩分片，仓库里体积更小；存在同 id 明文分片时以明文为准） */
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const file = path.join(__dirname, '..', 'data', 'library.json');
const dir = path.join(__dirname, '..', 'data', 'industries');
const gzDir = path.join(__dirname, '..', 'data', 'industries-gz');
const lib = JSON.parse(fs.readFileSync(file, 'utf8'));
fs.rmSync(dir, { recursive: true, force: true });
fs.rmSync(gzDir, { recursive: true, force: true });
fs.mkdirSync(dir, { recursive: true });
fs.mkdirSync(gzDir, { recursive: true });
lib.industries.forEach((ind, i) => {
  const name = String(i + 1).padStart(2, '0') + '-' + ind.id + '.json';
  const text = JSON.stringify(ind);
  fs.writeFileSync(path.join(dir, name), text, 'utf8');
  fs.writeFileSync(path.join(gzDir, name + '.b64'), zlib.gzipSync(Buffer.from(text, 'utf8'), { level: 9 }).toString('base64'), 'utf8');
});
const files = fs.readdirSync(dir).sort();
console.log('已生成', files.length, '个分片：');
files.forEach(f => console.log('  ' + f + '  ' + fs.statSync(path.join(dir, f)).size + 'B'));
