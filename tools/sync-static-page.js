// 把全栈版词库同步回只读单页（线下分享/发布用）
const fs = require('fs');
const path = require('path');

const root = path.resolve(__dirname, '..');
const lib = JSON.parse(fs.readFileSync(path.join(root, 'data', 'library.json'), 'utf8'));
const pagePath = path.resolve(root, '..', '行业提示词库.html');

const slim = {
  industries: lib.industries.map(ind => ({
    id: ind.id,
    name: ind.name,
    icon: ind.icon,
    roles: ind.roles.map(role => ({
      id: role.id,
      name: role.name,
      icon: role.icon,
      desc: role.desc,
      tasks: role.tasks.map(t => ({ title: t.title, scene: t.scene, prompt: t.prompt, tags: t.tags }))
    }))
  }))
};

const html = fs.readFileSync(pagePath, 'utf8');
const start = html.indexOf('const INDUSTRIES = [];');
const endMarker = '/* DATA-END */';
const end = html.indexOf(endMarker);
if (start === -1 || end === -1) throw new Error('数据段标记未找到，请检查页面结构');

const block = 'const INDUSTRIES = ' + JSON.stringify(slim.industries, null, 1) + ';\n\n' + endMarker;
const next = html.slice(0, start) + block + html.slice(end + endMarker.length);
fs.writeFileSync(pagePath, next, 'utf8');

const tasks = slim.industries.reduce((a, i) => a + i.roles.reduce((b, r) => b + r.tasks.length, 0), 0);
console.log('static page updated:', pagePath);
console.log('industries:', slim.industries.length, 'roles:', slim.industries.reduce((a, i) => a + i.roles.length, 0), 'tasks:', tasks);
console.log('size KB:', Math.round(next.length / 1024));
