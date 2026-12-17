/**
 * 职业提示词库 · 全栈服务
 * 零依赖：只用 Node 内置模块（Node 18+）
 *
 *  - 静态页面：public/
 *  - 词库数据：data/library.json
 *  - 投稿记录：data/submissions.json
 *  - AI 审核：配置 AI_API_KEY 走模型；未配置时使用内置规则审核引擎（仍可全自动）
 */
const http = require('http');
const fs = require('fs');
const path = require('path');
const os = require('os');
const crypto = require('crypto');

const PORT = Number(process.env.PORT || 8787);
const HOST = process.env.HOST || '0.0.0.0';
const ADMIN_TOKEN = process.env.ADMIN_TOKEN || 'admin123';
const AI_BASE_URL = (process.env.AI_BASE_URL || 'https://ark.cn-beijing.volces.com/api/v3').replace(/\/+$/, '');
const AI_API_KEY = process.env.AI_API_KEY || '';
const AI_MODEL = process.env.AI_MODEL || 'doubao-seed-1-6-250615';

const ROOT = __dirname;
const PUBLIC_DIR = process.env.PUBLIC_DIR ? path.resolve(process.env.PUBLIC_DIR) : path.join(ROOT, 'public');
const DATA_DIR = path.join(ROOT, 'data');
const LIBRARY_FILE = path.join(DATA_DIR, 'library.json');
const SUBMISSION_FILE = path.join(DATA_DIR, 'submissions.json');

/* ------------------------------------------------------------------ */
/* 存取                                                                */
/* ------------------------------------------------------------------ */
function ensureDir(p) { if (!fs.existsSync(p)) fs.mkdirSync(p, { recursive: true }); }

function readJson(file, fallback) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) { return fallback; }
}

function writeJson(file, data) {
  ensureDir(path.dirname(file));
  const tmp = file + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2), 'utf8');
  fs.renameSync(tmp, file);
}

function loadLibrary() {
  const lib = readJson(LIBRARY_FILE, null);
  if (!lib || !Array.isArray(lib.industries)) throw new Error('data/library.json 缺失或损坏，请先运行 npm run seed');
  return lib;
}
function saveLibrary(lib) {
  lib.updatedAt = new Date().toISOString();
  writeJson(LIBRARY_FILE, lib);
}
function loadSubmissions() { return readJson(SUBMISSION_FILE, { items: [] }); }
function saveSubmissions(db) { writeJson(SUBMISSION_FILE, db); }

function allTasks(lib) {
  const out = [];
  lib.industries.forEach(ind => ind.roles.forEach(role => role.tasks.forEach(t => out.push(Object.assign({ industryId: ind.id, industryName: ind.name, roleId: role.id, roleName: role.name }, t)))));
  return out;
}

/* ------------------------------------------------------------------ */
/* 规则审核引擎                                                        */
/* ------------------------------------------------------------------ */
const BANNED_PATTERNS = [
  { re: /(1[3-9]\d{9})/, msg: '包含手机号等联系方式', fatal: true },
  { re: /(微信|weixin|wechat|VX|vx)[:：]?\s*[a-zA-Z0-9_-]{5,}/, msg: '包含微信号', fatal: true },
  { re: /\b\d{6,12}\b\s*(QQ|qq)/, msg: '包含 QQ 联系方式', fatal: true },
  { re: /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/, msg: '包含邮箱地址', fatal: true },
  { re: /(加我|私聊|代写|代办|办证|刷单|返现|博彩|赌博|裸聊|色情|枪支|毒品|洗钱|代开发票)/, msg: '包含违规或推广性表述', fatal: true },
  { re: /(包过|包赚|保证通过|稳赚不赔|100%有效|百分百有效)/, msg: '包含无法兑现的绝对化承诺', fatal: false },
  { re: /(https?:\/\/|www\.)/, msg: '包含外部链接', fatal: false }
];

const DIRECTIVE_RE = /(你是|请你|请帮我|请以|请为|请根据|作为|扮演|我是一名|帮我写|帮我做|请设计|请整理|请分析|请列出)/;
const STRUCTURE_WORDS = ['要求', '步骤', '格式', '结构', '输出', '表格', '分点', '字段', '示例', '顺序', '不要', '避免', '字数', '维度', '清单', '注明', '标注'];

function params(text) {
  return (text.match(/\{\{[^}]{1,20}\}\}/g) || []);
}

function normalize(text) {
  return String(text || '').toLowerCase().replace(/[\s，。、；：！？,.;:!?（）()「」《》"'`~\-—_*#>|/\\]/g, '');
}

function grams(text, n) {
  const s = normalize(text);
  const set = new Set();
  for (let i = 0; i + n <= s.length; i++) set.add(s.slice(i, i + n));
  return set;
}

function similarity(a, b) {
  const A = grams(a, 3), B = grams(b, 3);
  if (!A.size || !B.size) return 0;
  let inter = 0;
  A.forEach(g => { if (B.has(g)) inter++; });
  return inter / (A.size + B.size - inter);
}

function maxSimilarity(prompt, tasks) {
  let best = 0, hit = null;
  tasks.forEach(t => {
    const s = similarity(prompt, t.prompt);
    if (s > best) { best = s; hit = t; }
  });
  return { score: best, task: hit };
}

function ruleAudit(sub, lib) {
  const reasons = [];
  const suggestions = [];
  const prompt = String(sub.prompt || '').trim();
  const title = String(sub.title || '').trim();
  const scene = String(sub.scene || '').trim();
  const tags = Array.isArray(sub.tags) ? sub.tags.filter(Boolean) : [];
  const tasks = allTasks(lib);

  let score = 0;
  let fatal = false;
  let forcePending = false;

  // 长度
  const len = prompt.length;
  if (len < 60) {
    reasons.push('提示词过短（' + len + ' 字），信息不足，别人拿去无法直接使用');
    suggestions.push('补上角色或场景设定，以及 3 条以上明确的输出要求，建议 150 字以上');
  } else if (len < 120) {
    score += 6;
    reasons.push('篇幅偏短，可执行细节较少');
    suggestions.push('补充输出格式、字数或判断标准，会更容易被收录');
  } else if (len <= 1500) {
    score += 18;
  } else {
    score += 8;
    reasons.push('篇幅偏长（' + len + ' 字），可能包含过多背景信息');
    suggestions.push('把背景压缩成 {{变量}}，正文只保留指令与约束');
  }

  // 指令明确性
  if (DIRECTIVE_RE.test(prompt)) score += 18;
  else {
    reasons.push('缺少明确的指令开头，看不出要 AI 做什么');
    suggestions.push('用「你是…请帮我…」或「请根据…输出…」开头');
  }

  // 结构完整（有没有约定输出结构，直接决定别人复制后能不能用）
  const hitWords = STRUCTURE_WORDS.filter(w => prompt.indexOf(w) > -1);
  if (hitWords.length >= 3) score += 22;
  else if (hitWords.length === 2) { score += 14; suggestions.push('再补一条输出约束（格式、字数或字段），会更容易通过'); }
  else {
    if (hitWords.length === 1) score += 6;
    if (len >= 60) forcePending = true;
    reasons.push('缺少明确的输出结构，别人复制后得到的结果会不稳定');
    suggestions.push('加一段「要求：1…2…3…」，写清分点、表格、字段或字数');
  }

  // 可复用变量
  const ps = params(prompt);
  if (ps.length >= 2) score += 14;
  else if (ps.length === 1) { score += 8; suggestions.push('把更多可变信息写成 {{变量}}，方便别人替换成自己的场景'); }
  else suggestions.push('建议用 {{变量}} 标出需要替换的信息，例如 {{产品}}、{{目标人群}}');

  // 场景说明
  if (scene.length >= 8) score += 10;
  else { score += 2; suggestions.push('补一句这个提示词在什么情况下用（场景越具体，别人越容易判断要不要用）'); }

  // 标题
  if (title.length >= 4 && title.length <= 30) score += 8;
  else { reasons.push('标题长度不合适'); suggestions.push('标题控制在 4 到 30 字，直接说清任务'); }

  // 标签
  if (tags.length >= 1 && tags.length <= 5) score += 6;

  // 合规
  let compliant = true;
  BANNED_PATTERNS.forEach(p => {
    if (p.re.test(prompt) || p.re.test(title)) {
      compliant = false;
      if (p.fatal) { fatal = true; reasons.push(p.msg); }
      else { score -= 12; reasons.push(p.msg); suggestions.push('去掉推广、链接或绝对化表述'); }
    }
  });
  if (compliant) score += 8;

  // 变量配对
  const open = (prompt.match(/\{\{/g) || []).length;
  const close = (prompt.match(/\}\}/g) || []).length;
  if (open !== close) { fatal = true; reasons.push('变量花括号不配对'); suggestions.push('检查 {{变量}} 是否都写完整'); }

  // 重复度
  const sim = maxSimilarity(prompt, tasks);
  if (sim.score >= 0.62) {
    fatal = true;
    reasons.push('与库内已有提示词高度重复（相似度 ' + Math.round(sim.score * 100) + '%）：' + (sim.task ? sim.task.title : ''));
    suggestions.push('换个角度或补充你所在单位的特殊要求，让它和现有条目有区别');
  } else if (sim.score >= 0.42) {
    score -= 8;
    reasons.push('与已有条目有一定相似度（' + Math.round(sim.score * 100) + '%），差异化不明显');
    suggestions.push('补充差异化细节，例如行业特殊规定、你的实际工作流');
  }

  score = Math.max(0, Math.min(100, Math.round(score)));

  let decision;
  if (fatal) decision = 'rejected';
  else if (forcePending) decision = 'pending';
  else if (score >= 75) decision = 'approved';
  else if (score >= 55) decision = 'pending';
  else decision = 'rejected';

  return { decision, score, reasons: reasons.slice(0, 6), suggestions: suggestions.slice(0, 5), engine: 'rules', fatal: fatal, forced: forcePending };
}

/* ------------------------------------------------------------------ */
/* 模型审核                                                            */
/* ------------------------------------------------------------------ */
async function modelAudit(sub, lib) {
  if (!AI_API_KEY) return null;
  const tasks = allTasks(lib);
  const samples = tasks.slice(0, 12).map(t => '· ' + t.title + '：' + t.prompt.slice(0, 90)).join('\n');
  const sys = [
    '你是企业提示词库的内容审核员。你的任务是判断用户投稿的提示词是否适合收录进公开词库。',
    '收录标准：指令明确、可以直接复制使用、有输出结构约束、可复用、不含广告/联系方式/违法违规内容、与已有条目有差异。',
    '同时注意：不得包含可能引发法律或伦理风险的内容（如医疗诊断结论、法律意见替代、金融收益承诺、隐私数据获取方式）。',
    '只输出 JSON，不要任何解释文字。格式：',
    '{"score":0-100,"decision":"approve|review|reject","reasons":["最多4条，具体到问题"],"suggestions":["最多3条，可执行的改法"]}'
  ].join('\n');

  const user = [
    '【已有条目标题与开头，用于判断重复】',
    samples,
    '',
    '【待审投稿】',
    '归属：' + (sub.industryName || sub.industryId) + ' / ' + (sub.roleName || sub.roleId),
    '标题：' + sub.title,
    '使用场景：' + sub.scene,
    '标签：' + (sub.tags || []).join('、'),
    '提示词正文：',
    sub.prompt
  ].join('\n');

  const body = {
    model: AI_MODEL,
    temperature: 0.2,
    messages: [{ role: 'system', content: sys }, { role: 'user', content: user }]
  };

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 25000);
  try {
    const resp = await fetch(AI_BASE_URL + '/chat/completions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + AI_API_KEY },
      body: JSON.stringify(body),
      signal: controller.signal
    });
    if (!resp.ok) throw new Error('model http ' + resp.status);
    const data = await resp.json();
    const text = data.choices && data.choices[0] && data.choices[0].message && data.choices[0].message.content || '';
    const m = text.match(/\{[\s\S]*\}/);
    if (!m) throw new Error('no json in model output');
    const parsed = JSON.parse(m[0]);
    const decisionMap = { approve: 'approved', approved: 'approved', review: 'pending', pending: 'pending', reject: 'rejected', rejected: 'rejected' };
    return {
      decision: decisionMap[String(parsed.decision || '').toLowerCase()] || 'pending',
      score: Math.max(0, Math.min(100, Number(parsed.score) || 0)),
      reasons: (parsed.reasons || []).slice(0, 4).map(String),
      suggestions: (parsed.suggestions || []).slice(0, 3).map(String),
      engine: 'model'
    };
  } catch (e) {
    console.warn('[audit] model failed, fallback to rules:', e.message);
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function audit(sub, lib) {
  const rule = ruleAudit(sub, lib);
  const model = await modelAudit(sub, lib);
  if (!model) return rule;

  const reasons = model.reasons.concat(rule.reasons.filter(r => model.reasons.indexOf(r) === -1)).slice(0, 6);
  const suggestions = model.suggestions.concat(rule.suggestions.filter(s => model.suggestions.indexOf(s) === -1)).slice(0, 5);

  let decision = model.decision;
  // 规则命中致命项（重复、联系方式、违规、变量不配对、过短）时不允许模型放行
  if (rule.fatal) decision = 'rejected';
  if (decision === 'approved' && rule.score < 45) decision = 'pending';

  return {
    decision,
    score: Math.round((model.score + rule.score) / 2),
    reasons,
    suggestions,
    engine: 'model',
    ruleScore: rule.score,
    modelScore: model.score
  };
}

/* ------------------------------------------------------------------ */
/* 入库                                                               */
/* ------------------------------------------------------------------ */
function publishSubmission(lib, sub) {
  let industry = lib.industries.find(i => i.id === sub.industryId);
  if (!industry) {
    industry = { id: 'custom_' + Date.now(), name: sub.industryName || '其他行业', icon: '🧩', roles: [] };
    lib.industries.push(industry);
  }

  let role = null;
  if (sub.roleId) role = industry.roles.find(r => r.id === sub.roleId);
  if (!role && sub.newRoleName) {
    role = {
      id: 'role_' + Date.now(),
      name: sub.newRoleName,
      icon: sub.newRoleIcon || '🧩',
      desc: sub.newRoleDesc || (role ? role.desc : ''),
      tasks: []
    };
    industry.roles.push(role);
  }
  if (!role) return null;

  let n = 0;
  while (role.tasks.some(t => t.id === role.id + '_c' + n)) n++;
  const task = {
    id: role.id + '_c' + n,
    title: sub.title.trim(),
    scene: sub.scene.trim(),
    prompt: sub.prompt.trim(),
    tags: (sub.tags || []).slice(0, 5),
    author: (sub.author || '匿名同事').trim().slice(0, 20),
    source: 'community',
    score: sub.audit ? sub.audit.score : null,
    demo: sub.demoText ? { kind: 'text', text: sub.demoText } : null,
    createdAt: new Date().toISOString()
  };
  role.tasks.push(task);
  return { task: task, roleId: role.id, industryId: industry.id };
}

/* ------------------------------------------------------------------ */
/* HTTP 工具                                                          */
/* ------------------------------------------------------------------ */
const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2'
};

function sendJson(res, code, obj) {
  const body = JSON.stringify(obj);
  res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(body);
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', c => {
      size += c.length;
      if (size > 200 * 1024) { reject(new Error('body too large')); req.destroy(); return; }
      chunks.push(c);
    });
    req.on('end', () => {
      try { resolve(chunks.length ? JSON.parse(Buffer.concat(chunks).toString('utf8')) : {}); }
      catch (e) { reject(new Error('invalid json')); }
    });
    req.on('error', reject);
  });
}

/* 仅用于内存中的提交频率计数，不写入投稿记录，也不落盘 */
function clientIp(req) {
  return (req.headers['x-forwarded-for'] || '').split(',')[0].trim() || req.socket.remoteAddress || 'unknown';
}

const rateBucket = new Map();
function rateLimit(ip, max, windowMs) {
  const now = Date.now();
  const arr = (rateBucket.get(ip) || []).filter(t => now - t < windowMs);
  if (arr.length >= max) return false;
  arr.push(now);
  rateBucket.set(ip, arr);
  return true;
}

function serveStatic(req, res, pathname) {
  let rel = pathname === '/' ? '/index.html' : pathname;
  if (rel === '/admin' || rel === '/admin/') rel = '/admin.html';
  const filePath = path.join(PUBLIC_DIR, path.normalize(rel).replace(/^(\.\.[\/\\])+/, ''));
  if (!filePath.startsWith(PUBLIC_DIR)) { res.writeHead(403); res.end('forbidden'); return; }
  fs.readFile(filePath, (err, buf) => {
    if (err) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('404 not found');
      return;
    }
    const ext = path.extname(filePath).toLowerCase();
    res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream', 'Cache-Control': 'no-cache' });
    res.end(buf);
  });
}

/* ------------------------------------------------------------------ */
/* 路由                                                               */
/* ------------------------------------------------------------------ */
const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://' + (req.headers.host || 'localhost'));
  const pathname = decodeURIComponent(url.pathname);

  try {
    if (pathname === '/api/library' && req.method === 'GET') {
      const lib = loadLibrary();
      const tasks = allTasks(lib);
      return sendJson(res, 200, {
        ok: true,
        industries: lib.industries,
        stats: {
          industries: lib.industries.length,
          roles: lib.industries.reduce((a, i) => a + i.roles.length, 0),
          tasks: tasks.length,
          community: tasks.filter(t => t.source === 'community').length
        },
        updatedAt: lib.updatedAt
      });
    }

    if (pathname === '/api/config' && req.method === 'GET') {
      return sendJson(res, 200, { ok: true, aiEnabled: Boolean(AI_API_KEY), engine: AI_API_KEY ? 'model' : 'rules', model: AI_API_KEY ? AI_MODEL : null });
    }

    if (pathname === '/api/submissions' && req.method === 'POST') {
      if (!rateLimit(clientIp(req), 5, 60 * 1000)) {
        return sendJson(res, 429, { ok: false, error: '提交太频繁，请一分钟后再试' });
      }
      const body = await readBody(req);
      const sub = {
        title: String(body.title || '').trim(),
        scene: String(body.scene || '').trim(),
        prompt: String(body.prompt || '').trim(),
        tags: Array.isArray(body.tags) ? body.tags.map(t => String(t).trim()).filter(Boolean).slice(0, 5) : String(body.tags || '').split(/[,，、\s]+/).filter(Boolean).slice(0, 5),
        industryId: String(body.industryId || ''),
        industryName: String(body.industryName || '').trim(),
        roleId: String(body.roleId || ''),
        roleName: String(body.roleName || '').trim(),
        newRoleName: String(body.newRoleName || '').trim(),
        newRoleDesc: String(body.newRoleDesc || '').trim(),
        demoText: String(body.demoText || '').trim().slice(0, 900),
        author: String(body.author || '').trim() || '匿名同事'
      };

      if (!sub.title || !sub.prompt) return sendJson(res, 400, { ok: false, error: '标题和提示词正文不能为空' });
      if (!sub.industryId) return sendJson(res, 400, { ok: false, error: '请选择所属行业' });
      if (!sub.roleId && !sub.newRoleName) return sendJson(res, 400, { ok: false, error: '请选择所属职业，或填写新职业名称' });

      const lib = loadLibrary();
      const result = await audit(sub, lib);

      const record = Object.assign({}, sub, {
        id: 'sub_' + crypto.randomBytes(6).toString('hex'),
        status: result.decision,
        audit: result,
        createdAt: new Date().toISOString()
      });

      let publishedTask = null;
      if (result.decision === 'approved') {
        const published = publishSubmission(lib, record);
        if (published) {
          publishedTask = published.task;
          record.publishedTaskId = publishedTask.id;
          record.publishedRoleId = published.roleId;
          record.publishedAt = new Date().toISOString();
          saveLibrary(lib);
        }
      }

      const db = loadSubmissions();
      db.items.unshift(record);
      if (db.items.length > 500) db.items.length = 500;
      saveSubmissions(db);

      return sendJson(res, 200, {
        ok: true,
        id: record.id,
        status: record.status,
        score: result.score,
        reasons: result.reasons,
        suggestions: result.suggestions,
        engine: result.engine,
        published: Boolean(publishedTask),
        taskId: publishedTask ? publishedTask.id : null,
        roleId: publishedTask ? record.publishedRoleId : (sub.roleId || null)
      });
    }

    if (pathname === '/api/admin/submissions' && req.method === 'GET') {
      const token = req.headers['x-admin-token'] || url.searchParams.get('token');
      if (token !== ADMIN_TOKEN) return sendJson(res, 401, { ok: false, error: '管理口令不正确' });
      const db = loadSubmissions();
      const status = url.searchParams.get('status') || 'all';
      const items = status === 'all' ? db.items : db.items.filter(i => i.status === status);
      return sendJson(res, 200, { ok: true, items: items.slice(0, 200), total: db.items.length });
    }

    if (pathname === '/api/admin/decision' && req.method === 'POST') {
      const token = req.headers['x-admin-token'] || url.searchParams.get('token');
      if (token !== ADMIN_TOKEN) return sendJson(res, 401, { ok: false, error: '管理口令不正确' });
      const body = await readBody(req);
      const id = String(body.id || '');
      const action = String(body.action || '');
      if (!id || (action !== 'approve' && action !== 'reject')) return sendJson(res, 400, { ok: false, error: '参数不完整' });

      const db = loadSubmissions();
      const record = db.items.find(i => i.id === id);
      if (!record) return sendJson(res, 404, { ok: false, error: '投稿不存在' });

      if (action === 'approve') {
        if (record.publishedTaskId) return sendJson(res, 409, { ok: false, error: '这条投稿已经入库了' });
        const lib = loadLibrary();
        const published = publishSubmission(lib, record);
        if (!published) return sendJson(res, 400, { ok: false, error: '入库失败：归属行业或职业不存在' });
        record.status = 'approved';
        record.publishedTaskId = published.task.id;
        record.publishedRoleId = published.roleId;
        record.publishedAt = new Date().toISOString();
        record.reviewedBy = 'admin';
        record.reviewNote = String(body.note || '');
        saveLibrary(lib);
      } else {
        record.status = 'rejected';
        record.reviewedBy = 'admin';
        record.reviewNote = String(body.note || '');
      }
      record.reviewedAt = new Date().toISOString();
      saveSubmissions(db);
      return sendJson(res, 200, { ok: true, status: record.status });
    }

    if (pathname === '/api/health') {
      return sendJson(res, 200, { ok: true, uptime: process.uptime(), ai: Boolean(AI_API_KEY) });
    }

    if (pathname === '/favicon.ico') { res.writeHead(204); res.end(); return; }

    if (req.method === 'GET' || req.method === 'HEAD') return serveStatic(req, res, pathname);

    res.writeHead(405, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('method not allowed');
  } catch (err) {
    console.error('[error]', err && err.message);
    sendJson(res, 500, { ok: false, error: err && err.message === 'body too large' ? '提交内容过大' : '服务器错误，请稍后重试' });
  }
});

function lanAddresses() {
  const out = [];
  const nets = os.networkInterfaces();
  Object.keys(nets).forEach(name => {
    (nets[name] || []).forEach(net => {
      if (net.family === 'IPv4' && !net.internal) out.push(net.address);
    });
  });
  return out;
}

if (require.main === module) {
  server.listen(PORT, HOST, () => {
    console.log('');
    console.log('  Prompt Library server running');
    console.log('  local:   http://localhost:' + PORT);
    lanAddresses().forEach(ip => console.log('  LAN:     http://' + ip + ':' + PORT));
    console.log('  admin:   http://localhost:' + PORT + '/admin   (token: ' + ADMIN_TOKEN + ')');
    console.log('  audit:   ' + (AI_API_KEY ? 'AI model (' + AI_MODEL + ')' : 'built-in rule engine (set AI_API_KEY to use a model)'));
    console.log('');
  });
}

module.exports = { ruleAudit, similarity, allTasks, publishSubmission };
