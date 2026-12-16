// 清理测试期写入的数据：删除测试投稿条目，重置投稿记录
const fs = require('fs');
const path = require('path');
const root = path.resolve(__dirname, '..');

const libFile = path.join(root, 'data', 'library.json');
const lib = JSON.parse(fs.readFileSync(libFile, 'utf8'));

let removed = 0;
lib.industries.forEach(ind => ind.roles.forEach(role => {
  const before = role.tasks.length;
  role.tasks = role.tasks.filter(t => t.source !== 'community');
  removed += before - role.tasks.length;
}));

fs.writeFileSync(libFile, JSON.stringify(lib, null, 2), 'utf8');
fs.writeFileSync(path.join(root, 'data', 'submissions.json'), JSON.stringify({ items: [] }, null, 2), 'utf8');

const total = lib.industries.reduce((a, i) => a + i.roles.reduce((b, r) => b + r.tasks.length, 0), 0);
console.log('removed community tasks:', removed, '| remaining tasks:', total);
