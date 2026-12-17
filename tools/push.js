/**
 * 把本地 prompt-hub 全量推到 GitHub（只需 node，不需要 git）
 * 用法：先设环境变量 GITHUB_TOKEN，再 node tools/push.js
 */
const fs = require('fs');
const path = require('path');

const TOKEN = process.env.GITHUB_TOKEN || '';
const OWNER = process.env.GH_OWNER || 'a13141526';
const REPO = process.env.GH_REPO || 'prompt-hub';
const BRANCH = process.env.GH_BRANCH || 'main';
const ROOT = path.join(__dirname, '..');

if (!TOKEN) {
  console.error('缺少 GITHUB_TOKEN，先在环境变量里设置再运行');
  process.exit(1);
}

const SKIP_DIRS = new Set(['node_modules', '.git', '_本地工具', '.doubao']);
const SKIP_FILES = /(^|\/)(library\.bak.*\.json|submissions\.json|.*\.log|Thumbs\.db|\.DS_Store)$/i;

function walk(dir, base) {
  const out = [];
  for (const name of fs.readdirSync(dir)) {
    const full = path.join(dir, name);
    const rel = base ? base + '/' + name : name;
    const st = fs.statSync(full);
    if (st.isDirectory()) {
      if (SKIP_DIRS.has(name)) continue;
      out.push(...walk(full, rel));
    } else {
      if (SKIP_FILES.test(rel)) continue;
      out.push({ rel, full, size: st.size });
    }
  }
  return out;
}

async function gh(method, url, body) {
  const res = await fetch('https://api.github.com' + url, {
    method,
    headers: {
      Authorization: 'Bearer ' + TOKEN,
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
      'Content-Type': 'application/json',
      'User-Agent': 'prompt-hub-push'
    },
    body: body ? JSON.stringify(body) : undefined
  });
  const text = await res.text();
  let json = null;
  try { json = text ? JSON.parse(text) : null; } catch (e) { json = null; }
  if (!res.ok) {
    const err = new Error('GitHub ' + res.status + ' ' + method + ' ' + url + ' → ' + (json && json.message ? json.message : text.slice(0, 200)));
    err.status = res.status;
    throw err;
  }
  return json;
}

async function remoteSha(rel) {
  try {
    const j = await gh('GET', '/repos/' + OWNER + '/' + REPO + '/contents/' + encodeURI(rel) + '?ref=' + BRANCH);
    return j && j.sha ? j.sha : null;
  } catch (e) {
    if (e.status === 404) return null;
    throw e;
  }
}

(async () => {
  const files = walk(ROOT, '');
  console.log('准备推送 ' + files.length + ' 个文件到 ' + OWNER + '/' + REPO + ' @' + BRANCH);

  let ok = 0, same = 0, fail = 0;
  for (const f of files) {
    const rel = f.rel;
    try {
      const sha = await remoteSha(rel);
      const buf = fs.readFileSync(f.full);
      const content = buf.toString('base64');
      await gh('PUT', '/repos/' + OWNER + '/' + REPO + '/contents/' + encodeURI(rel), {
        message: 'update ' + rel,
        content: content,
        branch: BRANCH,
        ...(sha ? { sha } : {})
      });
      ok++;
      console.log('  ✓ ' + rel + '  (' + Math.round(f.size / 1024) + 'KB)');
    } catch (e) {
      fail++;
      console.log('  ✗ ' + rel + '  ' + e.message);
    }
  }
  console.log('完成：成功 ' + ok + '，失败 ' + fail);
  if (fail) process.exit(1);
})();
