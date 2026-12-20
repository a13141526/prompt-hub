/* 管理后台：投稿审核 + 词条管理 + 数据看板 */
const $list = document.getElementById('list');
const $token = document.getElementById('tokenInput');
const $toast = document.getElementById('toast');
const $taskList = document.getElementById('taskList');
const $statsBox = document.getElementById('statsBox');

let currentStatus = 'pending';
let currentSec = 'subs';
let ALL_TASKS = [];
let LIB_INDS = [];
let editing = null;

let token = sessionStorage.getItem('promptlib_admin') || '';
const urlToken = new URLSearchParams(location.search).get('token');
if (urlToken) { token = urlToken; sessionStorage.setItem('promptlib_admin', token); }

function esc(s) {
  return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}
function toast(msg) {
  $toast.textContent = msg;
  $toast.classList.add('show');
  clearTimeout($toast._t);
  $toast._t = setTimeout(() => $toast.classList.remove('show'), 2400);
}
function timeText(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  const p = n => (n < 10 ? '0' + n : n);
  return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()) + ' ' + p(d.getHours()) + ':' + p(d.getMinutes());
}
function apiUrl(p) {
  return p + (p.includes('?') ? '&' : '?') + 'token=' + encodeURIComponent(token);
}
async function getJson(p) {
  const resp = await fetch(apiUrl(p), { cache: 'no-store' });
  const data = await resp.json();
  if (!data.ok) throw new Error(data.error || '请求失败');
  return data;
}
async function postJson(p, body) {
  const resp = await fetch(apiUrl(p), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body || {})
  });
  const data = await resp.json();
  if (!data.ok) throw new Error(data.error || '操作失败');
  return data;
}

const STATUS_LABEL = { approved: '已通过', pending: '待复核', rejected: '已驳回' };

/* ================= 分区切换 ================= */
const SEC_IDS = { subs: 'secSubs', tasks: 'secTasks', stats: 'secStats' };
function showSec(sec) {
  if (!SEC_IDS[sec]) sec = 'subs';
  currentSec = sec;
  if (location.hash !== '#' + sec) { try { history.replaceState(null, '', '#' + sec); } catch (e) {} }
  document.querySelectorAll('#mainTabs .tab').forEach(t => t.classList.toggle('on', t.getAttribute('data-sec') === sec));
  Object.keys(SEC_IDS).forEach(k => { document.getElementById(SEC_IDS[k]).hidden = k !== sec; });
  loadCurrent();
}
function loadCurrent() {
  if (!token) return;
  if (currentSec === 'subs') loadSubs(currentStatus);
  else if (currentSec === 'tasks') loadTasks();
  else if (currentSec === 'stats') loadStats();
}
document.querySelectorAll('#mainTabs .tab').forEach(tab => {
  tab.onclick = () => showSec(tab.getAttribute('data-sec'));
});

/* ================= 投稿审核 ================= */
function subIndName(it) {
  if (it.industryName) return it.industryName;
  const ind = LIB_INDS.find(i => i.id === it.industryId);
  return (ind && ind.name) || it.industryId || '';
}
function subRoleName(it) {
  if (it.roleName) return it.roleName;
  const ind = LIB_INDS.find(i => i.id === it.industryId);
  const role = ind && ind.roles.find(r => r.id === (it.roleId || it.newRoleId));
  return (role && role.name) || it.newRoleName || it.roleId || '';
}

async function loadSubs(status) {
  if (!token) { $list.innerHTML = '<div class="empty-box">输入管理口令后查看投稿</div>'; return; }
  $list.innerHTML = '<div class="empty-box">加载中…</div>';
  try {
    try { await ensureLib(); } catch (e) {}
    const data = await getJson('/api/admin/submissions?status=' + status);
    renderSubs(data.items);
  } catch (e) {
    $list.innerHTML = '<div class="empty-box">' + esc(e.message) + '</div>';
  }
}

function renderSubs(items) {
  if (!items.length) {
    $list.innerHTML = '<div class="empty-box">这个分类下暂时没有投稿</div>';
    return;
  }
  $list.innerHTML = items.map(it => {
    const audit = it.audit || {};
    let html = '<div class="sub-item">';
    html += '<div class="sub-top"><div style="flex:1 1 auto;min-width:0">';
    html += '<h3>' + esc(it.title) + '</h3>';
    html += '<div class="sub-meta">' + esc(subIndName(it)) + ' › ' + esc(subRoleName(it)) +
      ' · ' + esc(it.author || '匿名同事') + ' · ' + timeText(it.createdAt) +
      ' · 审核分 ' + (audit.score != null ? audit.score : '—') + ' · ' + (audit.engine === 'model' ? 'AI 模型' : '规则引擎') + '</div>';
    html += '</div><span class="pill ' + esc(it.status) + '">' + (STATUS_LABEL[it.status] || it.status) + '</span></div>';

    if (it.scene) html += '<div class="sub-reasons">场景：' + esc(it.scene) + '</div>';
    html += '<div class="sub-prompt">' + esc(it.prompt) + '</div>';
    if (it.demoText) html += '<div class="sub-reasons">效果说明：' + esc(it.demoText) + '</div>';

    if (audit.reasons && audit.reasons.length) {
      html += '<div class="sub-reasons">审核意见：' + audit.reasons.map(esc).join('；') + '</div>';
    }

    if (it.status !== 'approved') {
      html += '<div class="sub-actions">';
      html += '<button class="ok-btn" data-approve="' + esc(it.id) + '">通过并入库</button>';
      html += '<button class="no-btn" data-reject="' + esc(it.id) + '">驳回</button>';
      html += '</div>';
    } else {
      html += '<div class="sub-reasons">已入库' + (it.publishedTaskId ? '（' + esc(it.publishedTaskId) + '）' : '') + (it.reviewedBy === 'admin' ? ' · 人工通过' : ' · 自动通过') + '</div>';
    }
    html += '</div>';
    return html;
  }).join('');

  $list.querySelectorAll('[data-approve]').forEach(b => {
    b.onclick = () => decide(b.getAttribute('data-approve'), 'approve', b);
  });
  $list.querySelectorAll('[data-reject]').forEach(b => {
    b.onclick = () => decide(b.getAttribute('data-reject'), 'reject', b);
  });
}

async function decide(id, action, btn) {
  if (action === 'reject' && !confirm('确认驳回这条投稿？')) return;
  const old = btn.textContent;
  btn.disabled = true;
  btn.textContent = '处理中…';
  try {
    const data = await postJson('/api/admin/decision', { id, action });
    toast((action === 'approve' ? '已通过并入库' : '已驳回') + (action === 'approve' ? ' · ' + syncMsg(data.sync) : ''));
    loadSubs(currentStatus);
  } catch (e) {
    toast(e.message);
    btn.disabled = false;
    btn.textContent = old;
  }
}

/* ================= 词条管理 ================= */
function syncMsg(sync) {
  if (!sync || !sync.enabled) return '已保存到服务器（未配置 GitHub 同步）';
  const l = sync.last;
  if (l && l.ok) return '已同步到 GitHub';
  if (l && !l.ok) return '同步 GitHub 失败：' + (l.error || '未知错误');
  return '已保存';
}

async function ensureLib() {
  if (LIB_INDS.length) return;
  const r = await fetch('/api/library', { cache: 'no-store' });
  const d = await r.json();
  LIB_INDS = (d && d.industries) || [];
}

async function loadTasks() {
  $taskList.innerHTML = '<div class="empty-box">加载中…</div>';
  try {
    await ensureLib();
    const data = await getJson('/api/admin/tasks');
    ALL_TASKS = data.items || [];
    const sel = document.getElementById('taskInd');
    if (!sel.options.length) {
      sel.innerHTML = '<option value="">全部工作类型</option>' + LIB_INDS.map(i => '<option value="' + esc(i.id) + '">' + esc(i.name) + '</option>').join('');
    }
    renderTasks();
    const wantEdit = new URLSearchParams(location.search).get('edit');
    if (wantEdit) {
      const hit = ALL_TASKS.find(x => x.id === wantEdit);
      if (hit) openEditor(hit);
    }
  } catch (e) {
    $taskList.innerHTML = '<div class="empty-box">' + esc(e.message) + '</div>';
  }
}

function renderTasks() {
  const q = document.getElementById('taskSearch').value.trim().toLowerCase();
  const ind = document.getElementById('taskInd').value;
  const list = ALL_TASKS.filter(t => {
    if (ind && t.industryId !== ind) return false;
    if (!q) return true;
    return [t.title, t.prompt, t.scene, t.id, t.roleName, t.industryName, (t.tags || []).join(' ')].join(' ').toLowerCase().includes(q);
  });
  document.getElementById('taskCount').textContent = '显示 ' + list.length + ' / ' + ALL_TASKS.length + ' 条';
  if (!list.length) { $taskList.innerHTML = '<div class="empty-box">没有匹配的词条</div>'; return; }
  $taskList.innerHTML = list.slice(0, 300).map(t => {
    const chips = [];
    if (t.hasDemo) chips.push('<span class="tag-chip demo">' + (t.demoKind === 'image' ? '图片示例' : '有示例') + '</span>');
    if (t.source === 'community') chips.push('<span class="tag-chip community">社区投稿</span>');
    return '<div class="task-item">' +
      '<div class="task-main">' +
        '<div class="task-title">' + esc(t.title) + chips.join('') + '</div>' +
        '<div class="task-meta">' + esc(t.industryName) + ' › ' + esc(t.roleName) + ' · ' + esc(t.author || '—') + ' · ' + esc(t.id) + '</div>' +
        '<div class="task-preview">' + esc(String(t.prompt).slice(0, 140)) + '</div>' +
      '</div>' +
      '<div class="task-btns">' +
        '<button class="mini-btn" data-edit="' + esc(t.id) + '">编辑</button>' +
        '<button class="mini-btn danger" data-del="' + esc(t.id) + '">删除</button>' +
      '</div>' +
    '</div>';
  }).join('');
  $taskList.querySelectorAll('[data-edit]').forEach(b => { b.onclick = () => openEditor(ALL_TASKS.find(x => x.id === b.getAttribute('data-edit'))); });
  $taskList.querySelectorAll('[data-del]').forEach(b => { b.onclick = () => removeTask(ALL_TASKS.find(x => x.id === b.getAttribute('data-del'))); });
}

document.getElementById('taskSearch').addEventListener('input', renderTasks);
document.getElementById('taskInd').addEventListener('change', renderTasks);
document.getElementById('newTaskBtn').onclick = async () => {
  try { await ensureLib(); openEditor(null); } catch (e) { toast(e.message); }
};

const tmInd = document.getElementById('tmInd');
const tmRole = document.getElementById('tmRole');
const tmDemoMode = document.getElementById('tmDemoMode');
const tmDemoBox = document.getElementById('tmDemoBox');

function fillTmRoles(selected) {
  const ind = LIB_INDS.find(i => i.id === tmInd.value);
  tmRole.innerHTML = (ind ? ind.roles : []).map(r => '<option value="' + esc(r.id) + '">' + esc(r.name) + '</option>').join('');
  if (selected) tmRole.value = selected;
}
tmInd.onchange = () => fillTmRoles();
tmDemoMode.onchange = () => { tmDemoBox.classList.toggle('off', tmDemoMode.value !== 'set'); };

function openEditor(task) {
  editing = task || null;
  document.getElementById('tmTitle').textContent = task ? '编辑词条' : '新增词条';
  document.getElementById('tmSub').textContent = task ? ('词条 id：' + task.id) : '新增的条目归为「官方示例」，保存后立即出现在首页';
  tmInd.innerHTML = LIB_INDS.map(i => '<option value="' + esc(i.id) + '">' + esc(i.name) + '</option>').join('');
  if (task) tmInd.value = task.industryId;
  else if (currentSec === 'tasks' && document.getElementById('taskInd').value) tmInd.value = document.getElementById('taskInd').value;
  fillTmRoles(task ? task.roleId : null);

  document.getElementById('tmTitleInput').value = task ? task.title : '';
  document.getElementById('tmScene').value = task ? task.scene : '';
  document.getElementById('tmPrompt').value = task ? task.prompt : '';
  document.getElementById('tmTags').value = task ? (task.tags || []).join(',') : '';
  document.getElementById('tmAuthor').value = task ? (task.author || '') : '官方示例';
  tmDemoMode.value = 'keep';
  document.getElementById('tmDemoInput').value = task ? (task.demoInput || '') : '';
  document.getElementById('tmDemoOutput').value = task ? (task.demoOutput || '') : '';
  tmDemoBox.classList.add('off');

  let note = '';
  if (task && task.demoKind === 'image') note = '当前是图片示例（' + task.demoOutput + '）。选「保持原样」则不变；改成文字示例或清除会覆盖掉图片示例。';
  else if (task && task.hasDemo) note = '当前已有文字示例，继续编辑可把上方选项改为「填写 / 修改为文字示例」。';
  else note = '当前没有示例。补一段「输入 → 输出」示例，条目会多一个「✧ 有示例」标记。';
  document.getElementById('tmDemoNote').textContent = note;
  document.getElementById('tmHint').textContent = '';
  document.getElementById('taskModal').classList.add('open');
}

document.getElementById('tmSave').onclick = async () => {
  const btn = document.getElementById('tmSave');
  const hint = document.getElementById('tmHint');
  const body = {
    action: editing ? 'save' : 'create',
    id: editing ? editing.id : undefined,
    industryId: tmInd.value,
    roleId: tmRole.value,
    title: document.getElementById('tmTitleInput').value.trim(),
    scene: document.getElementById('tmScene').value.trim(),
    prompt: document.getElementById('tmPrompt').value.trim(),
    tags: document.getElementById('tmTags').value.trim(),
    author: document.getElementById('tmAuthor').value.trim(),
    demoMode: tmDemoMode.value,
    demoInput: document.getElementById('tmDemoInput').value.trim(),
    demoOutput: document.getElementById('tmDemoOutput').value.trim()
  };
  if (!body.title || !body.prompt) { hint.textContent = '标题和提示词正文不能为空'; return; }
  if (tmDemoMode.value === 'set' && !body.demoOutput) { hint.textContent = '选择填写文字示例时，示例输出不能为空'; return; }
  hint.textContent = '';
  btn.disabled = true;
  btn.textContent = '保存中…';
  try {
    const data = await postJson('/api/admin/task', body);
    document.getElementById('taskModal').classList.remove('open');
    toast((editing ? '已保存' : '已新增') + ' · ' + syncMsg(data.sync));
    await reloadAfterEdit();
  } catch (e) {
    hint.textContent = e.message;
  } finally {
    btn.disabled = false;
    btn.textContent = '保存';
  }
};

async function removeTask(task) {
  if (!task) return;
  if (!confirm('确认删除「' + task.title + '」？\n删除后首页立即不再显示这条提示词。')) return;
  try {
    const data = await postJson('/api/admin/task', { action: 'delete', id: task.id });
    toast('已删除 · ' + syncMsg(data.sync));
    await reloadAfterEdit();
  } catch (e) {
    toast(e.message);
  }
}

async function reloadAfterEdit() {
  LIB_INDS = [];
  await loadTasks();
}

/* ================= 数据看板 ================= */
async function loadStats() {
  $statsBox.innerHTML = '<div class="empty-box">加载中…</div>';
  try {
    const d = await getJson('/api/admin/stats');
    const st = d.stats;
    const sync = d.sync || {};
    const maxView = Math.max(1, ...st.days.map(x => x.view));
    const syncText = !sync.enabled
      ? '未配置 GitHub 同步。审核通过或后台改动词条只会保存在当前服务器，免费实例重启后会丢。在 Railway 的 Variables 里加上 GITHUB_TOKEN（和 GITHUB_REPO）后会自动提交回仓库。'
      : (sync.last ? ('上次同步：' + timeText(sync.last.at) + ' · ' + (sync.last.ok ? '成功（' + (sync.last.file || '') + '）' : '失败：' + sync.last.error)) : '已启用，等待第一次同步（审核通过或后台改动词条时触发）');

    $statsBox.innerHTML =
      '<div class="stats-grid">' +
        '<div class="stat-card"><div class="num">' + (st.today.view || 0) + '</div><div class="lbl">今日访问（' + esc(st.today.date) + '）</div></div>' +
        '<div class="stat-card"><div class="num">' + (st.today.copy || 0) + '</div><div class="lbl">今日复制</div></div>' +
        '<div class="stat-card"><div class="num">' + (st.total.view || 0) + '</div><div class="lbl">累计访问</div></div>' +
        '<div class="stat-card"><div class="num">' + (st.total.copy || 0) + '</div><div class="lbl">累计复制</div></div>' +
      '</div>' +

      '<div class="panel"><h3>最近 14 天访问</h3>' +
        (st.days.length ? st.days.map(x =>
          '<div class="bar-row"><span class="d">' + esc(x.date.slice(5)) + '</span>' +
          '<span class="track"><span class="fill" style="width:' + Math.round(x.view / maxView * 100) + '%"></span></span>' +
          '<span class="v">' + x.view + ' 访问 · ' + x.copy + ' 复制</span></div>').join('')
          : '<div class="sync-note">还没有访问记录，刷新一下首页就会出现。</div>') +
      '</div>' +

      '<div class="panel"><h3>最常被复制的提示词</h3>' +
        (st.top.length ? st.top.map((x, i) =>
          '<div class="top-row"><span class="rk">' + (i + 1) + '</span><span class="t">' + esc(x.title) + ' <span style="color:#9ba0b2;font-size:12px">' + esc(x.industryName) + '</span></span>' +
          '<span class="n">复制 ' + x.copy + ' · 查看 ' + x.detail + '</span></div>').join('')
          : '<div class="sync-note">还没有复制记录。</div>') +
      '</div>' +

      '<div class="panel"><h3>词库与投稿</h3>' +
        '<div class="sync-note">词库：' + d.library.industries + ' 类 / ' + d.library.tasks + ' 条 · 最近更新 ' + timeText(d.library.updatedAt) + '<br>' +
        '投稿：共 ' + d.submissions.total + ' 条，待复核 ' + d.submissions.pending + ' 条，已通过 ' + d.submissions.approved + ' 条</div>' +
      '</div>' +

      '<div class="panel"><h3>数据备份与同步</h3>' +
        '<p class="sync-note" style="margin:0 0 10px">' + esc(syncText) + '</p>' +
        '<div class="ops-row">' +
          '<button class="ghost-btn" id="btnExport" type="button">导出全部数据（备份文件）</button>' +
          '<button class="ghost-btn" id="btnSync" type="button">立即同步到 GitHub</button>' +
        '</div>' +
        '<p class="sync-note" style="margin:10px 0 0">导出文件包含完整词库与投稿记录，可以保存到本地；「立即同步」会把 15 个词库分片逐个提交到 GitHub（已自动同步时不需要点）。</p>' +
      '</div>';

    document.getElementById('btnExport').onclick = exportAll;
    document.getElementById('btnSync').onclick = forceSync;
  } catch (e) {
    $statsBox.innerHTML = '<div class="empty-box">' + esc(e.message) + '</div>';
  }
}

async function exportAll() {
  try {
    const d = await getJson('/api/admin/export');
    const blob = new Blob([JSON.stringify(d, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'prompt-hub-backup-' + String(d.exportedAt).slice(0, 10) + '.json';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(a.href), 3000);
    toast('已导出备份文件');
  } catch (e) {
    toast(e.message);
  }
}

async function forceSync() {
  const btn = document.getElementById('btnSync');
  const old = btn.textContent;
  btn.disabled = true;
  btn.textContent = '同步中…';
  try {
    const resp = await fetch(apiUrl('/api/admin/sync'), { method: 'POST' });
    const data = await resp.json();
    if (data.ok) toast('已同步 ' + data.count + ' 个分片到 GitHub');
    else toast(data.error || '同步失败');
    loadStats();
  } catch (e) {
    toast('同步失败：' + e.message);
    btn.disabled = false;
    btn.textContent = old;
  }
}

/* ================= 登录 / 初始化 ================= */
document.getElementById('loginBtn').onclick = () => {
  token = $token.value.trim();
  sessionStorage.setItem('promptlib_admin', token);
  loadCurrent();
};
$token.addEventListener('keydown', e => { if (e.key === 'Enter') document.getElementById('loginBtn').click(); });

document.querySelectorAll('.tab[data-status]').forEach(tab => {
  tab.onclick = () => {
    document.querySelectorAll('.tab[data-status]').forEach(t => t.classList.remove('on'));
    tab.classList.add('on');
    currentStatus = tab.getAttribute('data-status');
    loadSubs(currentStatus);
  };
});

document.querySelectorAll('#taskModal [data-close]').forEach(n => {
  n.onclick = () => document.getElementById('taskModal').classList.remove('open');
});
document.getElementById('taskModal').addEventListener('click', e => {
  if (e.target.dataset.close) document.getElementById('taskModal').classList.remove('open');
});
document.addEventListener('keydown', e => {
  if (e.key === 'Escape') document.getElementById('taskModal').classList.remove('open');
});

const initSec = location.hash.replace('#', '');
if (token) {
  $token.value = token;
  if (SEC_IDS[initSec]) showSec(initSec); else loadCurrent();
}
