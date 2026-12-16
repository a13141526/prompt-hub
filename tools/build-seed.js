// 构建初始词库：从已发布的单页 HTML 提取 98 条 + 合并新增 3 个行业
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const root = path.resolve(__dirname, '..');
const htmlPath = path.resolve(root, '..', '行业提示词库.html');
const extra = require('./extra-data.js');

const src = fs.readFileSync(htmlPath, 'utf8');
const script = [...src.matchAll(/<script>([\s\S]*?)<\/script>/g)][0][1];

const sandbox = {
  console,
  document: { getElementById: () => ({ style: {}, classList: { add() {}, remove() {}, toggle() {} }, addEventListener() {}, querySelectorAll: () => [], querySelector: () => ({}) }), querySelectorAll: () => [], createElement: () => ({ style: {} }), body: { appendChild() {}, removeChild() {} } },
  navigator: {}, localStorage: { getItem: () => null, setItem() {} },
  location: { hash: '' }, setTimeout, clearTimeout
};
sandbox.globalThis = sandbox;
sandbox.window = sandbox;
sandbox.window.addEventListener = () => {};
sandbox.window.scrollTo = () => {};
vm.createContext(sandbox);
new vm.Script(script + '\n;globalThis.__I = INDUSTRIES;').runInContext(sandbox);

const raw = sandbox.__I.concat(extra);

function normTask(roleId, t, i) {
  return {
    id: roleId + '_' + i,
    title: t.title,
    scene: t.scene,
    prompt: t.prompt,
    tags: t.tags || [],
    author: '官方示例',
    source: 'seed',
    createdAt: '2026-12-01T00:00:00.000Z'
  };
}

const library = {
  version: 1,
  updatedAt: new Date().toISOString(),
  industries: raw.map(ind => ({
    id: ind.id, name: ind.name, icon: ind.icon,
    roles: ind.roles.map(role => ({
      id: role.id, name: role.name, icon: role.icon, desc: role.desc,
      tasks: role.tasks.map((t, i) => normTask(role.id, t, i))
    }))
  }))
};

const outDir = path.resolve(root, 'data');
fs.mkdirSync(outDir, { recursive: true });
const out = path.join(outDir, 'library.json');
fs.writeFileSync(out, JSON.stringify(library, null, 2), 'utf8');

const total = library.industries.reduce((a, i) => a + i.roles.reduce((b, r) => b + r.tasks.length, 0), 0);
console.log('industries:', library.industries.length,
  'roles:', library.industries.reduce((a, i) => a + i.roles.length, 0),
  'tasks:', total);
console.log('written:', out);
