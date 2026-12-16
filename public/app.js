/* 职业提示词库 · 前端 */
const state = {
  lib: null,
  tasks: [],
  q: '',
  industry: 'all',
  favOnly: false,
  favs: new Set(JSON.parse(localStorage.getItem('promptlib_favs') || '[]')),
  vars: {},
  aiEnabled: false,
  engine: 'rules'
};

const $app = document.getElementById('app');
const $search = document.getElementById('search');
const $clear = document.getElementById('clearBtn');
const $favToggle = document.getElementById('favToggle');
const $favCount = document.getElementById('favCount');
const $toast = document.getElementById('toast');
const $modal = document.getElementById('modal');
const $form = document.getElementById('submitForm');
const $auditResult = document.getElementById('auditResult');

/* ---------- 基础工具 ---------- */
function esc(s) {
  return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}
function varsOf(prompt) {
  const m = String(prompt).match(/\{\{([^}]+)\}\}/g) || [];
  const out = [];
  m.forEach(x => { const k = x.slice(2, -2).trim(); if (out.indexOf(k) === -1) out.push(k); });
  return out;
}
function fillPrompt(task) {
  const v = state.vars[task.id] || {};
  return String(task.prompt).replace(/\{\{([^}]+)\}\}/g, (_, key) => {
    const k = key.trim();
    const val = (v[k] || '').trim();
    return val || '{{' + k + '}}';
  });
}
function promptHTML(task) {
  const v = state.vars[task.id] || {};
  let html = esc(task.prompt);
  html = html.replace(/\{\{([^}]+)\}\}/g, (_, key) => {
    const k = key.trim();
    const val = (v[k] || '').trim();
    return '<span class="ph">' + esc(val || '{{' + k + '}}') + '</span>';
  });
  return html.replace(/\n/g, '<br>');
}
function toast(msg) {
  $toast.textContent = msg;
  $toast.classList.add('show');
  clearTimeout($toast._t);
  $toast._t = setTimeout(() => $toast.classList.remove('show'), 1700);
}
function saveFavs() {
  localStorage.setItem('promptlib_favs', JSON.stringify(Array.from(state.favs)));
  $favCount.textContent = state.favs.size;
}

/* ---------- 数据 ---------- */
async function loadLibrary() {
  const resp = await fetch('/api/library', { cache: 'no-store' });
  const data = await resp.json();
  if (!data.ok) throw new Error(data.error || '加载失败');
  state.lib = data;
  const tasks = [];
  data.industries.forEach(ind => ind.roles.forEach(role => role.tasks.forEach(t => {
    tasks.push(Object.assign({}, t, {
      industryId: ind.id, industryName: ind.name, industryIcon: ind.icon,
      roleId: role.id, roleName: role.name, roleIcon: role.icon
    }));
  })));
  state.tasks = tasks;
  return data;
}

/* ---------- 任务卡 ---------- */
function taskCard(t, i) {
  const vars = varsOf(t.prompt);
  const v = state.vars[t.id] || {};
  let html = '<article class="task" data-tid="' + esc(t.id) + '">';
  html += '<div class="task-head">';
  html += '<span class="idx">' + (i + 1 < 10 ? '0' : '') + (i + 1) + '</span>';
  html += '<span class="task-title-wrap">';
  html += '<span class="task-title">' + esc(t.title) + (t.source === 'community' ? '<span class="badge-community">社区投稿</span>' : '') + '</span>';
  html += '<span class="task-scene">' + esc(t.scene) + '</span>';
  html += '</span>';
  if (state.q.trim()) html += '<span class="role-count">' + esc(t.roleName) + '</span>';
  html += '<button class="fav-btn' + (state.favs.has(t.id) ? ' on' : '') + '" data-fav="' + esc(t.id) + '" title="收藏"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M12 3.5l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17.5 6.6 20.4l1-6.1-4.4-4.3 6.1-.9z"/></svg></button>';
  html += '</div>';

  if (vars.length) {
    html += '<div class="var-row">';
    vars.forEach(k => {
      html += '<span class="var-field"><label>' + esc(k) + '</label><input type="text" data-var="' + esc(k) + '" value="' + esc(v[k] || '') + '" placeholder="填入' + esc(k) + '"></span>';
    });
    html += '</div>';
  }

  html += '<div class="prompt-box"><p class="prompt-text">' + promptHTML(t) + '</p></div>';
  html += '<div class="task-foot"><span class="tags">' + (t.tags || []).map(g => '<span class="tag">' + esc(g) + '</span>').join('');
  if (t.author) html += '<span class="task-author">by ' + esc(t.author) + '</span>';
  html += '</span>';
  html += '<button class="copy-btn" data-copy="' + esc(t.id) + '"><span>复制提示词</span></button></div>';
  html += '</article>';
  return html;
}

/* ---------- 首页 ---------- */
function renderHome() {
  if (!state.lib) return;
  const stats = state.lib.stats || {};
  let list = state.tasks.slice();
  if (state.favOnly) list = list.filter(t => state.favs.has(t.id));
  if (state.industry !== 'all') list = list.filter(t => t.industryId === state.industry);
  if (state.q.trim()) {
    const q = state.q.trim().toLowerCase();
    list = list.filter(t => (t.roleName + t.title + t.scene + t.prompt + (t.tags || []).join(' ') + (t.author || '')).toLowerCase().indexOf(q) > -1);
  }

  const searching = state.q.trim().length > 0;

  if (searching) {
    let html = '<div class="section-title"><h2>搜索结果</h2><span>' + list.length + ' 条匹配「' + esc(state.q.trim()) + '」</span></div>';
    html += list.length
      ? '<div class="task-list">' + list.map((t, i) => taskCard(t, i)).join('') + '</div>'
      : '<div class="empty"><b>没有找到相关提示词</b><span>换个关键词试试，比如「周报」「谈判」「差评」「公文」</span></div>';
    $app.innerHTML = html;
    bindTaskEvents();
    return;
  }

  if (state.favOnly) {
    let html = '<div class="section-title"><h2>我的收藏</h2><span>' + list.length + ' 条</span></div>';
    html += list.length
      ? '<div class="task-list">' + list.map((t, i) => taskCard(t, i)).join('') + '</div>'
      : '<div class="empty"><b>还没有收藏</b><span>进入任意职业详情，点右上角 ☆ 即可收藏</span></div>';
    $app.innerHTML = html;
    bindTaskEvents();
    return;
  }

  const chips = [{ id: 'all', name: '全部行业', icon: '✦' }].concat(state.lib.industries.map(i => ({ id: i.id, name: i.name, icon: i.icon })));
  const roles = [];
  state.lib.industries.forEach(ind => {
    if (state.industry !== 'all' && ind.id !== state.industry) return;
    ind.roles.forEach(r => roles.push(Object.assign({}, r, { industryName: ind.name })));
  });

  let html = '<section class="hero">';
  html += '<span class="hero-tag"><i></i><span>覆盖 ' + (stats.industries || 0) + ' 个行业 · ' + (stats.roles || 0) + ' 个职业 · ' + (stats.tasks || 0) + ' 条提示词</span></span>';
  html += '<h1>每个职业，<em>都有能直接抄的提示词</em></h1>';
  html += '<p>选一个职业看具体活儿，每件事都配好一段提示词。把 {{变量}} 填上就能用。没有你那条？点右上角投稿，AI 审核通过后所有人可见。</p>';
  html += '<div class="stat-row">';
  html += '<span class="stat"><b>' + (stats.tasks || 0) + '</b><span>条提示词</span></span>';
  html += '<span class="stat"><b>' + (stats.community || 0) + '</b><span>条社区投稿</span></span>';
  html += '<span class="stat"><b>' + (stats.roles || 0) + '</b><span>个职业</span></span>';
  html += '<span class="stat"><b>' + (stats.industries || 0) + '</b><span>个行业</span></span>';
  html += '</div></section>';

  html += '<div class="filter-bar">' + chips.map(c => '<button class="chip' + (state.industry === c.id ? ' on' : '') + '" data-ind="' + c.id + '"><span>' + c.icon + '</span><span>' + esc(c.name) + '</span></button>').join('') + '</div>';

  const currentInd = state.lib.industries.filter(i => i.id === state.industry)[0];
  html += '<div class="section-title"><h2>' + (currentInd ? esc(currentInd.name) : '全部职业') + '</h2><span>' + roles.length + ' 个职业，点开看具体任务</span></div>';

  html += '<div class="role-grid">' + roles.map(r => {
    const communityCount = (r.tasks || []).filter(t => t.source === 'community').length;
    return '<button class="role-card" data-role="' + esc(r.id) + '">' +
      '<span class="role-icon">' + r.icon + '</span>' +
      '<span class="role-body"><span class="role-name">' + esc(r.name) + '</span><span class="role-desc">' + esc(r.desc) + '</span></span>' +
      '<span class="role-count' + (communityCount ? ' new' : '') + '">' + r.tasks.length + ' 条</span>' +
      '</button>';
  }).join('') + '</div>';

  html += '<div class="foot-note"><span>提示词为通用模板，涉及医疗、法律、金融等专业结论时请由持证人员复核。</span><span>' + (stats.tasks || 0) + ' 条 · <a href="/admin" style="color:#8a8fa3">管理台</a></span></div>';

  $app.innerHTML = html;
  bindHomeEvents();
}

/* ---------- 职业详情 ---------- */
function findRole(roleId) {
  let found = null;
  state.lib.industries.forEach(ind => ind.roles.forEach(r => { if (r.id === roleId) found = { ind, role: r }; }));
  return found;
}

function renderRole(roleId) {
  const f = findRole(roleId);
  if (!f) { location.hash = ''; renderHome(); return; }
  const { ind, role } = f;
  const tasks = role.tasks.map(t => Object.assign({}, t, {
    industryId: ind.id, industryName: ind.name, roleId: role.id, roleName: role.name
  }));

  let html = '<button class="back-btn" id="backBtn">← 返回全部职业</button>';
  html += '<div class="role-hero"><span class="role-icon">' + role.icon + '</span><div class="hero-meta">';
  html += '<div class="hero-crumbs"><span>' + ind.icon + ' ' + esc(ind.name) + '</span><span>' + tasks.length + ' 个具体任务</span></div>';
  html += '<h1>' + esc(role.name) + '</h1><p>' + esc(role.desc) + '</p></div></div>';
  html += '<div class="task-list">' + tasks.map((t, i) => taskCard(t, i)).join('') + '</div>';
  html += '<div class="foot-note"><span>同一个提示词换个变量就是另一个场景，常用版本建议收藏。</span><span><button class="back-btn" id="backBtn2" style="margin:0;padding:0;font-size:12px;">← 返回全部职业</button></span></div>';

  $app.innerHTML = html;
  bindTaskEvents();
  document.getElementById('backBtn').onclick = () => { location.hash = ''; };
  document.getElementById('backBtn2').onclick = () => { location.hash = ''; };
}

/* ---------- 事件 ---------- */
function bindHomeEvents() {
  $app.querySelectorAll('[data-ind]').forEach(el => {
    el.onclick = () => { state.industry = el.getAttribute('data-ind'); renderHome(); window.scrollTo({ top: 0, behavior: 'smooth' }); };
  });
  $app.querySelectorAll('[data-role]').forEach(el => {
    el.onclick = () => { location.hash = '#/role/' + el.getAttribute('data-role'); };
  });
  bindTaskEvents();
}

function bindTaskEvents() {
  $app.querySelectorAll('input[data-var]').forEach(inp => {
    inp.oninput = () => {
      const card = inp.closest('.task');
      const tid = card.getAttribute('data-tid');
      const k = inp.getAttribute('data-var');
      state.vars[tid] = state.vars[tid] || {};
      state.vars[tid][k] = inp.value;
      const task = state.tasks.filter(t => t.id === tid)[0];
      if (task) card.querySelector('.prompt-text').innerHTML = promptHTML(task);
    };
  });

  $app.querySelectorAll('[data-copy]').forEach(btn => {
    btn.onclick = () => {
      const tid = btn.getAttribute('data-copy');
      const task = state.tasks.filter(t => t.id === tid)[0];
      if (!task) return;
      copyText(fillPrompt(task), btn);
    };
  });

  $app.querySelectorAll('[data-fav]').forEach(btn => {
    btn.onclick = () => {
      const tid = btn.getAttribute('data-fav');
      if (state.favs.has(tid)) { state.favs.delete(tid); btn.classList.remove('on'); toast('已取消收藏'); }
      else { state.favs.add(tid); btn.classList.add('on'); toast('已收藏'); }
      saveFavs();
      if (state.favOnly) renderHome();
    };
  });
}

function copyText(text, btn) {
  const done = () => {
    if (btn) {
      const old = btn.innerHTML;
      btn.classList.add('done');
      btn.innerHTML = '<span>已复制 ✓</span>';
      setTimeout(() => { btn.classList.remove('done'); btn.innerHTML = old; }, 1500);
    }
    toast('提示词已复制');
  };
  if (navigator.clipboard && navigator.clipboard.writeText && window.isSecureContext) {
    navigator.clipboard.writeText(text).then(done).catch(() => fallbackCopy(text, done));
  } else fallbackCopy(text, done);
}
function fallbackCopy(text, cb) {
  const ta = document.createElement('textarea');
  ta.value = text;
  ta.style.position = 'fixed';
  ta.style.opacity = '0';
  document.body.appendChild(ta);
  ta.select();
  try { document.execCommand('copy'); } catch (e) {}
  document.body.removeChild(ta);
  cb();
}

/* ---------- 路由 ---------- */
function route() {
  if (!state.lib) return;
  const h = location.hash;
  if (h.indexOf('#/role/') === 0) renderRole(h.replace('#/role/', ''));
  else renderHome();
  window.scrollTo({ top: 0 });
}

/* ---------- 投稿 ---------- */
const $industry = document.getElementById('fIndustry');
const $role = document.getElementById('fRole');
const $newRole = document.getElementById('fNewRole');
const $newRoleBox = document.getElementById('newRoleBox');
const $prompt = document.getElementById('fPrompt');
const $charCount = document.getElementById('charCount');
const $counter = document.getElementById('counter');
const $formHint = document.getElementById('formHint');
const $submitBtn = document.getElementById('submitBtn');
const $modalFoot = document.querySelector('.modal-foot');

function fillIndustrySelect() {
  $industry.innerHTML = '<option value="">请选择行业</option>' + state.lib.industries.map(i => '<option value="' + i.id + '">' + esc(i.name) + '</option>').join('');
}
function fillRoleSelect(industryId) {
  const ind = state.lib.industries.filter(i => i.id === industryId)[0];
  if (!ind) { $role.innerHTML = '<option value="">先选行业</option>'; return; }
  $role.innerHTML = '<option value="">请选择职业</option>' + ind.roles.map(r => '<option value="' + r.id + '">' + esc(r.name) + '</option>').join('');
}

function openModal() {
  $modal.classList.add('open');
  document.body.style.overflow = 'hidden';
  $form.classList.remove('hidden');
  $modalFoot.classList.remove('hidden');
  $auditResult.classList.add('hidden');
  $formHint.textContent = '';
  $submitBtn.disabled = false;
  $submitBtn.textContent = '提交并审核';
}
function closeModal() {
  $modal.classList.remove('open');
  document.body.style.overflow = '';
}

function resetForm() {
  $form.reset();
  $newRoleBox.classList.add('hidden');
  $role.disabled = false;
  $charCount.textContent = '0';
  $counter.classList.remove('warn');
}

const STATUS_TEXT = {
  approved: { title: '已通过审核，已进入词库', cls: 'approved' },
  pending: { title: '已提交，等待人工复核', cls: 'pending' },
  rejected: { title: '未通过审核', cls: 'rejected' }
};

function renderAuditResult(data, ctx) {
  const meta = STATUS_TEXT[data.status] || STATUS_TEXT.pending;
  const engineText = data.engine === 'model' ? 'AI 模型审核' : '本地规则审核';
  let html = '<div class="audit-card ' + meta.cls + '">';
  html += '<div class="audit-head">';
  html += '<div class="audit-score">' + (data.score != null ? data.score : '—') + '</div>';
  html += '<div><b>' + meta.title + '</b><p>' + (data.status === 'approved'
    ? '已归入「' + esc(ctx.industryName) + ' › ' + esc(ctx.roleName) + '」，现在打开就能搜到'
    : data.status === 'pending'
      ? '内容基本可用，但还需要人工确认细节，管理员会在管理台处理'
      : '以下问题需要修改后重新提交') + '</p></div>';
  html += '</div>';

  if (data.reasons && data.reasons.length) {
    html += '<div class="audit-block"><h4>审核意见</h4><ul class="audit-list">' + data.reasons.map(r => '<li>' + esc(r) + '</li>').join('') + '</ul></div>';
  }
  if (data.suggestions && data.suggestions.length) {
    const sTitle = data.status === 'approved' ? '可选优化' : '怎么改能通过';
    html += '<div class="audit-block"><h4>' + sTitle + '</h4><ul class="audit-list">' + data.suggestions.map(r => '<li>' + esc(r) + '</li>').join('') + '</ul></div>';
  }
  if (!data.reasons.length && !data.suggestions.length) {
    html += '<div class="audit-block"><h4>审核意见</h4><ul class="audit-list"><li>指令清晰、结构完整、与已有条目有差异，可以直接使用。</li></ul></div>';
  }

  html += '<div class="audit-foot">';
  if (data.status === 'approved' && data.roleId) {
    html += '<a class="primary-btn" style="display:flex;align-items:center;justify-content:center;text-decoration:none" href="#/role/' + esc(data.roleId) + '" data-close-result>去看看</a>';
  }
  html += '<button class="ghost-btn" type="button" data-again>再投一条</button>';
  html += '<button class="ghost-btn" type="button" data-edit>返回修改</button>';
  html += '</div>';
  html += '<p class="audit-meta">审核引擎：' + engineText + ' · 提交编号 ' + esc(data.id) + '</p>';
  html += '</div>';

  $auditResult.innerHTML = html;
  $auditResult.classList.remove('hidden');
  $form.classList.add('hidden');
  $modalFoot.classList.add('hidden');

  $auditResult.querySelectorAll('[data-again]').forEach(b => b.onclick = () => { resetForm(); $auditResult.classList.add('hidden'); $form.classList.remove('hidden'); $modalFoot.classList.remove('hidden'); });
  $auditResult.querySelectorAll('[data-edit]').forEach(b => b.onclick = () => { $auditResult.classList.add('hidden'); $form.classList.remove('hidden'); $modalFoot.classList.remove('hidden'); });
  $auditResult.querySelectorAll('[data-close-result]').forEach(a => a.onclick = () => { closeModal(); });
}

$form.addEventListener('submit', async e => {
  e.preventDefault();
  $formHint.textContent = '';

  const industryId = $industry.value;
  const roleId = $newRole.checked ? '' : $role.value;
  const newRoleName = $newRole.checked ? document.getElementById('fNewRoleName').value.trim() : '';
  const title = document.getElementById('fTitle').value.trim();
  const prompt = $prompt.value.trim();

  if (!industryId) return ($formHint.textContent = '请选择所属行业');
  if (!roleId && !newRoleName) return ($formHint.textContent = '请选择职业，或勾选新建职业并填写名称');
  if (!title) return ($formHint.textContent = '请填写任务名称');
  if (prompt.length < 40) return ($formHint.textContent = '提示词正文太短，至少 40 字');

  const ind = state.lib.industries.filter(i => i.id === industryId)[0];
  const roleObj = !$newRole.checked ? ind.roles.filter(r => r.id === roleId)[0] : null;

  $submitBtn.disabled = true;
  $submitBtn.textContent = '审核中…';

  try {
    const resp = await fetch('/api/submissions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        industryId,
        industryName: ind ? ind.name : '',
        roleId,
        roleName: roleObj ? roleObj.name : newRoleName,
        newRoleName: $newRole.checked ? newRoleName : '',
        newRoleDesc: $newRole.checked ? document.getElementById('fNewRoleDesc').value.trim() : '',
        title,
        scene: document.getElementById('fScene').value.trim(),
        prompt,
        tags: document.getElementById('fTags').value,
        author: document.getElementById('fAuthor').value.trim()
      })
    });
    const data = await resp.json();
    if (!data.ok) throw new Error(data.error || '提交失败');

    renderAuditResult(data, { industryName: ind ? ind.name : '', roleName: roleObj ? roleObj.name : newRoleName });
    if (data.status === 'approved') {
      await loadLibrary();
      route();
      resetForm();
    }
  } catch (err) {
    $formHint.textContent = err.message || '网络异常，请稍后重试';
  } finally {
    $submitBtn.disabled = false;
    $submitBtn.textContent = '提交并审核';
  }
});

document.getElementById('openSubmit').onclick = () => { fillIndustrySelect(); fillRoleSelect(''); openModal(); };
document.querySelectorAll('[data-close]').forEach(el => el.onclick = closeModal);
document.addEventListener('keydown', e => { if (e.key === 'Escape' && $modal.classList.contains('open')) closeModal(); });

$industry.addEventListener('change', () => fillRoleSelect($industry.value));
$newRole.addEventListener('change', () => {
  const on = $newRole.checked;
  $newRoleBox.classList.toggle('hidden', !on);
  $role.disabled = on;
  if (on) $role.innerHTML = '<option value="">已改为新建职业</option>';
  else fillRoleSelect($industry.value);
});
$prompt.addEventListener('input', () => {
  const n = $prompt.value.trim().length;
  $charCount.textContent = n;
  $counter.classList.toggle('warn', n > 0 && n < 120);
});

/* ---------- 顶栏 ---------- */
$search.addEventListener('input', () => {
  state.q = $search.value;
  $clear.style.display = state.q ? 'flex' : 'none';
  if (location.hash) { location.hash = ''; renderHome(); }
  else renderHome();
});
$clear.addEventListener('click', () => {
  $search.value = ''; state.q = ''; $clear.style.display = 'none';
  if (location.hash) location.hash = '';
  renderHome();
  $search.focus();
});
$favToggle.addEventListener('click', () => {
  state.favOnly = !state.favOnly;
  $favToggle.classList.toggle('on', state.favOnly);
  state.q = ''; $search.value = ''; $clear.style.display = 'none';
  if (location.hash) location.hash = '';
  renderHome();
});

window.addEventListener('hashchange', route);

/* ---------- 启动 ---------- */
(async function init() {
  try {
    const data = await loadLibrary();
    fillIndustrySelect();
    saveFavs();
    route();
    if (location.search.indexOf('submit=1') > -1) openModal();
  } catch (e) {
    $app.innerHTML = '<div class="empty" style="margin-top:40px"><b>词库加载失败</b><span>' + esc(e.message) + '</span></div>';
  }
})();
