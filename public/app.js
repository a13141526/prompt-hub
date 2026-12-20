/* 提示词工作台 · 前端（无框架） */
(function () {
  'use strict';

  const $ = (s) => document.querySelector(s);
  const el = (tag, cls, text) => {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  };

  const state = { type: 'all', tag: null, q: '', onlyDemo: false, onlyFav: false, sort: 'default' };
  let FLAT = [];
  let LIB = null;
  let current = null;      // 当前打开的详情
  let fillVals = {};       // 详情里填的变量
  const NEW_MS = 14 * 24 * 3600 * 1000;

  /* ---------------- 收藏（存在本机浏览器） ---------------- */
  function loadFavs() {
    try { return new Set(JSON.parse(localStorage.getItem('ph_favs') || '[]')); } catch (e) { return new Set(); }
  }
  let favs = loadFavs();
  function saveFavs() {
    try { localStorage.setItem('ph_favs', JSON.stringify([...favs])); } catch (e) { /* 忽略 */ }
  }
  function toggleFav(id) {
    if (favs.has(id)) { favs.delete(id); }
    else { favs.add(id); toast('已收藏，点顶部「★ 我的收藏」可以只看收藏的'); }
    saveFavs();
    renderTagbar();
    render();
    if (current && current.id === id) syncDetailFav();
  }

  /* ---------------- 匿名计数（不发送任何身份信息） ---------------- */
  function hit(t, id) {
    try {
      const body = JSON.stringify(id ? { t: t, id: id } : { t: t });
      if (navigator.sendBeacon) {
        navigator.sendBeacon('/api/hit', new Blob([body], { type: 'application/json' }));
      } else {
        fetch('/api/hit', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: body, keepalive: true }).catch(() => {});
      }
    } catch (e) { /* 忽略 */ }
  }

  /* ---------------- 数据 ---------------- */
  function flatten(lib) {
    const out = [];
    (lib.industries || []).forEach((ind) => {
      (ind.roles || []).forEach((role) => {
        (role.tasks || []).forEach((t) => {
          out.push({
            id: t.id,
            title: t.title || '',
            scene: t.scene || '',
            prompt: t.prompt || '',
            tags: Array.isArray(t.tags) ? t.tags : [],
            author: t.author || '',
            source: t.source || 'seed',
            createdAt: t.createdAt || '',
            demo: (t.demo && (t.demo.kind === 'image' ? t.demo.image : (t.demo.output || t.demo.text))) ? t.demo : null,
            industryId: ind.id,
            industryName: ind.name,
            industryIcon: ind.icon || '',
            roleId: role.id,
            roleName: role.name,
            roleDesc: role.desc || ''
          });
        });
      });
    });
    return out;
  }

  async function boot() {
    try {
      const r = await fetch('/api/library', { cache: 'no-store' });
      const data = await r.json();
      if (!data || !data.ok) throw new Error('数据读取失败');
      LIB = data;
      FLAT = flatten(data);
      hit('view');
      renderStats();
      renderTabs();
      renderTagbar();
      render();
      fillTypeSelect();
      applyUrl();
    } catch (e) {
      $('#statText').textContent = '词库暂时读不出来，请刷新重试';
      $('#grid').innerHTML = '';
    }
  }

  /* 支持直接分享某条 / 某类：?id=aimg_1 或 ?type=design */
  function applyUrl() {
    const sp = new URLSearchParams(location.search);
    const type = sp.get('type');
    if (type && (LIB.industries || []).some((i) => i.id === type)) {
      state.type = type;
      renderTabs();
      renderTagbar();
      render();
    }
    const id = sp.get('id');
    if (id) {
      const t = FLAT.find((x) => x.id === decodeURIComponent(id));
      if (t) setTimeout(() => openDetail(t), 80);
    }
    const openWhat = sp.get('open');
    if (openWhat === 'mine') { renderMine(); open('#mineModal'); }
    if (openWhat === 'submit') { $('#openSubmit').click(); }
  }

  function renderStats() {
    const st = LIB.stats || {};
    const demoN = FLAT.filter((t) => t.demo).length;
    $('#statText').innerHTML =
      '共 <b>' + (st.tasks || FLAT.length) + '</b> 条 · <b>' + (st.industries || 0) +
      '</b> 类工作 · <b>' + (st.roles || 0) + '</b> 个工作环节 · <b>' + demoN + '</b> 条带效果示例';
    updateCopyStat();
  }

  function copiedCount() {
    return Number(localStorage.getItem('ph_copied_count') || 0);
  }
  function bumpCopied() {
    const n = copiedCount() + 1;
    localStorage.setItem('ph_copied_count', String(n));
    updateCopyStat();
  }
  function updateCopyStat() {
    const n = copiedCount();
    $('#statCopy').textContent = n > 0 ? '你已复制 ' + n + ' 次' : '你还没复制过';
  }

  /* ---------------- 顶部筛选 ---------------- */
  function renderTabs() {
    const box = $('#tabs');
    box.innerHTML = '';
    const all = el('button', 'tab' + (state.type === 'all' ? ' on' : ''));
    all.innerHTML = '全部 <span class="n">' + FLAT.length + '</span>';
    all.onclick = () => { state.type = 'all'; state.tag = null; renderTabs(); renderTagbar(); render(); };
    box.appendChild(all);

    (LIB.industries || []).forEach((ind) => {
      const n = (ind.roles || []).reduce((s, r) => s + (r.tasks || []).length, 0);
      const b = el('button', 'tab' + (state.type === ind.id ? ' on' : ''));
      b.innerHTML = escapeHtml(ind.icon ? ind.icon + ' ' : '') + escapeHtml(ind.name) + ' <span class="n">' + n + '</span>';
      b.onclick = () => {
        state.type = ind.id;
        state.tag = null;
        renderTabs();
        renderTagbar();
        render();
        window.scrollTo({ top: 0, behavior: 'smooth' });
      };
      box.appendChild(b);
    });
  }

  function currentPool() {
    return state.type === 'all' ? FLAT : FLAT.filter((t) => t.industryId === state.type);
  }

  function renderTagbar() {
    const pool = currentPool();
    const freq = new Map();
    pool.forEach((t) => t.tags.forEach((x) => freq.set(x, (freq.get(x) || 0) + 1)));
    const top = [...freq.entries()].filter((x) => x[1] >= 2).sort((a, b) => b[1] - a[1]).slice(0, 16);
    const bar = $('#tagbar');
    bar.innerHTML = '';
    const demoN = pool.filter((t) => t.demo).length;
    if (favs.size === 0 && demoN === 0 && !top.length) { bar.hidden = true; return; }
    bar.hidden = false;

    if (favs.size > 0) {
      const f = el('button', 'chiptag fav' + (state.onlyFav ? ' on' : ''));
      f.innerHTML = '★ 我的收藏 <span class="n">' + favs.size + '</span>';
      f.onclick = () => {
        state.onlyFav = !state.onlyFav;
        renderTagbar();
        render();
      };
      bar.appendChild(f);
    }
    if (demoN > 0) {
      const d = el('button', 'chiptag demo' + (state.onlyDemo ? ' on' : ''));
      d.innerHTML = '✧ 有示例 <span class="n">' + demoN + '</span>';
      d.onclick = () => {
        state.onlyDemo = !state.onlyDemo;
        renderTagbar();
        render();
      };
      bar.appendChild(d);
    }
    top.forEach((pair) => {
      const tag = pair[0];
      const b = el('button', 'chiptag' + (state.tag === tag ? ' on' : ''), '#' + tag + '  ' + pair[1]);
      b.onclick = () => {
        state.tag = state.tag === tag ? null : tag;
        renderTagbar();
        render();
      };
      bar.appendChild(b);
    });
  }

  /* ---------------- 卡片 ---------------- */
  function matches(t) {
    if (state.onlyDemo && !t.demo) return false;
    if (state.onlyFav && !favs.has(t.id)) return false;
    if (state.tag && !t.tags.includes(state.tag)) return false;
    const q = state.q.trim().toLowerCase();
    if (!q) return true;
    const hay = [t.title, t.scene, t.prompt, t.roleName, t.industryName, t.tags.join(' ')].join(' ').toLowerCase();
    return hay.includes(q);
  }

  function sortPool(list) {
    const arr = list.slice();
    if (state.sort === 'demo') arr.sort((a, b) => (b.demo ? 1 : 0) - (a.demo ? 1 : 0));
    else if (state.sort === 'newest') arr.sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
    return arr;
  }

  function isNew(t) {
    if (!t.createdAt) return false;
    const ts = new Date(t.createdAt).getTime();
    return !isNaN(ts) && (Date.now() - ts) < NEW_MS;
  }

  function render() {
    const pool = sortPool(currentPool().filter(matches));
    const grid = $('#grid');
    grid.innerHTML = '';
    $('#empty').hidden = pool.length > 0;
    if (!pool.length) {
      $('#emptyText').textContent = state.q ? '没有包含「' + state.q + '」的提示词' : '这个条件下暂时没有内容';
    }

    const parts = [];
    if (state.type !== 'all') {
      const ind = (LIB.industries || []).find((i) => i.id === state.type);
      if (ind) parts.push(ind.name);
    }
    if (state.onlyFav) parts.push('只看收藏');
    if (state.onlyDemo) parts.push('有示例');
    if (state.tag) parts.push('#' + state.tag);
    if (state.q) parts.push('「' + state.q + '」');
    $('#resultText').textContent = parts.length
      ? '筛选：' + parts.join(' · ') + '，命中 ' + pool.length + ' 条'
      : '共 ' + pool.length + ' 条提示词';

    const frag = document.createDocumentFragment();
    pool.forEach((t) => frag.appendChild(card(t)));
    grid.appendChild(frag);
  }

  function card(t) {
    const c = el('article', 'card');
    const isImg = Boolean(t.demo && t.demo.kind === 'image');
    if (isImg) {
      const fig = el('div', 'card-thumb');
      const img = document.createElement('img');
      img.src = t.demo.image;
      img.alt = t.title + ' 的效果示例';
      img.loading = 'lazy';
      fig.appendChild(img);
      c.appendChild(fig);
    }
    const top = el('div', 'card-top');
    top.appendChild(el('span', 'badge', t.industryName));
    if (isNew(t)) top.appendChild(el('span', 'badge new-badge', '新'));
    if (t.demo) top.appendChild(el('span', 'badge demo-badge', '✧ 有示例'));
    if (t.source === 'community') top.appendChild(el('span', 'badge community', '社区投稿'));
    top.appendChild(el('span', 'role', t.roleName));

    const fav = el('button', 'fav-btn' + (favs.has(t.id) ? ' on' : ''), favs.has(t.id) ? '★' : '☆');
    fav.type = 'button';
    fav.title = favs.has(t.id) ? '取消收藏' : '收藏';
    fav.setAttribute('aria-label', fav.title);
    fav.setAttribute('aria-pressed', favs.has(t.id) ? 'true' : 'false');
    fav.onclick = (e) => { e.stopPropagation(); toggleFav(t.id); };
    top.appendChild(fav);
    c.appendChild(top);

    c.appendChild(el('h3', null, t.title));
    if (t.scene) c.appendChild(el('p', 'scene', t.scene));

    const limit = isImg ? 110 : 220;
    const pre = el('pre', 'preview', t.prompt.length > limit ? t.prompt.slice(0, limit) + '…' : t.prompt);
    c.appendChild(pre);

    if (t.tags.length) {
      const tags = el('div', 'tags');
      t.tags.slice(0, 4).forEach((x) => {
        const s = el('span', 'tag', '#' + x);
        s.onclick = (e) => {
          e.stopPropagation();
          state.tag = x; state.type = 'all';
          renderTabs(); renderTagbar(); render();
        };
        tags.appendChild(s);
      });
      c.appendChild(tags);
    }

    const acts = el('div', 'card-actions');
    const copy = el('button', 'btn btn-primary', '复制');
    copy.onclick = (e) => { e.stopPropagation(); copyText(t.prompt, t.id); };
    const more = el('button', 'btn btn-ghost', '看全文');
    more.onclick = (e) => { e.stopPropagation(); openDetail(t); };
    acts.appendChild(copy);
    acts.appendChild(more);
    c.appendChild(acts);

    c.onclick = () => openDetail(t);
    return c;
  }

  /* ---------------- 变量填空 ---------------- */
  function promptVars(prompt) {
    const out = [];
    const re = /\{\{([^{}]+)\}\}/g;
    let m;
    while ((m = re.exec(prompt))) {
      const k = m[1];
      if (!out.includes(k)) out.push(k);
    }
    return out;
  }
  function fillPrompt(tpl, vals) {
    return tpl.replace(/\{\{([^{}]+)\}\}/g, (s, k) => (vals[k] && vals[k].trim()) ? vals[k].trim() : s);
  }
  function renderPrompt() {
    if (!current) return;
    const tpl = current.prompt;
    const re = /\{\{([^{}]+)\}\}/g;
    let html = '', last = 0, m;
    while ((m = re.exec(tpl))) {
      html += escapeHtml(tpl.slice(last, m.index));
      const k = m[1];
      const v = fillVals[k];
      if (v && v.trim()) html += '<span class="var-filled">' + escapeHtml(v.trim()) + '</span>';
      else html += '<span class="var">{{' + escapeHtml(k) + '}}</span>';
      last = m.index + m[0].length;
    }
    html += escapeHtml(tpl.slice(last));
    $('#dPrompt').innerHTML = html;
  }
  function buildFill(t) {
    const box = $('#dFill');
    box.innerHTML = '';
    const vars = promptVars(t.prompt).slice(0, 24);
    box.hidden = vars.length === 0;
    if (!vars.length) return;

    const head = el('div', 'fill-head');
    const tip = el('div');
    tip.innerHTML = '<b>填空直接用</b> <span>把下面几项换成你的内容，提示词会自动替换</span>';
    head.appendChild(tip);
    const clr = el('button', 'fill-reset', '清空');
    clr.type = 'button';
    clr.onclick = () => {
      fillVals = {};
      box.querySelectorAll('input').forEach((i) => { i.value = ''; });
      renderPrompt();
    };
    head.appendChild(clr);
    box.appendChild(head);

    const grid = el('div', 'fill-grid');
    vars.forEach((k) => {
      const lab = el('label', 'fill-field');
      lab.appendChild(el('span', null, k));
      const inp = document.createElement('input');
      inp.type = 'text';
      inp.maxLength = 140;
      inp.placeholder = '填' + k;
      inp.value = fillVals[k] || '';
      inp.addEventListener('input', () => { fillVals[k] = inp.value; renderPrompt(); });
      lab.appendChild(inp);
      grid.appendChild(lab);
    });
    box.appendChild(grid);
  }

  /* ---------------- 详情 ---------------- */
  function openDetail(t) {
    current = t;
    fillVals = {};
    $('#dCrumbs').textContent = t.industryName + (t.roleName ? ' / ' + t.roleName : '');
    $('#dTitle').textContent = t.title;
    $('#dScene').textContent = t.scene || '';
    $('#dScene').style.display = t.scene ? '' : 'none';
    buildFill(t);
    renderPrompt();
    renderDemo(t);
    const tags = $('#dTags');
    tags.innerHTML = '';
    t.tags.forEach((x) => tags.appendChild(el('span', 'tag', '#' + x)));
    $('#dBy').textContent = t.author ? '— ' + t.author + (t.source === 'community' ? '（社区投稿）' : '') : '';
    syncDetailFav();
    open('#detailModal');
    hit('detail', t.id);
  }

  function syncDetailFav() {
    const btn = $('#dFav');
    const on = Boolean(current && favs.has(current.id));
    btn.textContent = on ? '★ 已收藏' : '☆ 收藏';
    btn.classList.toggle('on', on);
  }
  $('#dFav').onclick = () => { if (current) toggleFav(current.id); };

  $('#dCopy').onclick = () => {
    if (!current) return;
    const filled = Object.keys(fillVals).some((k) => fillVals[k] && fillVals[k].trim());
    const text = fillPrompt(current.prompt, fillVals);
    copyText(text, current.id, filled ? '已复制（已代入你填的内容）' : null);
  };

  $('#dLink').onclick = async () => {
    if (!current) return;
    const url = location.origin + '/?id=' + encodeURIComponent(current.id);
    const ok = await copyRaw(url);
    if (ok) toast('链接已复制，发给别人能直接打开这条');
    else toast('复制失败，请手动复制地址栏链接');
  };

  function renderDemo(t) {
    const box = $('#dDemo');
    box.innerHTML = '';
    box.hidden = !t.demo;
    if (!t.demo) return;

    const head = el('div', 'demo-head');
    head.innerHTML = t.demo.kind === 'image'
      ? '<b>用了会出什么图</b><span>下面这张就是用这条提示词生成的</span>'
      : '<b>用了会出什么</b><span>左边是你给的信息，右边是 AI 按这条提示词输出的结果</span>';
    box.appendChild(head);

    if (t.demo.kind === 'image') {
      const fig = el('figure', 'demo-fig');
      const img = document.createElement('img');
      img.src = t.demo.image;
      img.alt = t.title + ' 的效果示例';
      img.onclick = () => window.open(t.demo.image, '_blank');
      fig.appendChild(img);
      if (t.demo.caption) fig.appendChild(el('figcaption', null, t.demo.caption));
      box.appendChild(fig);
      return;
    }

    const hasIn = Boolean(t.demo.input);
    const cols = el('div', 'demo-cols' + (hasIn ? '' : ' single'));
    if (hasIn) {
      const a = el('div', 'demo-col din');
      a.appendChild(el('div', 'demo-label', '你填进去的信息'));
      a.appendChild(el('pre', null, t.demo.input));
      cols.appendChild(a);
    }
    const b = el('div', 'demo-col dout');
    b.appendChild(el('div', 'demo-label', 'AI 输出的样子'));
    b.appendChild(el('pre', null, t.demo.output || t.demo.text || ''));
    cols.appendChild(b);
    box.appendChild(cols);
  }

  function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, (m) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m]));
  }

  async function copyRaw(text) {
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(text);
      } else {
        const ta = document.createElement('textarea');
        ta.value = text;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        document.body.removeChild(ta);
      }
      return true;
    } catch (e) { return false; }
  }

  async function copyText(text, id, msg) {
    const ok = await copyRaw(text);
    if (!ok) { toast('复制失败，长按选中文字手动复制'); return; }
    bumpCopied();
    hit('copy', id);
    toast(msg || '已复制，去粘贴给 AI 吧');
  }

  /* ---------------- 弹窗基础 ---------------- */
  function open(sel) { $(sel).hidden = false; document.body.style.overflow = 'hidden'; }
  function close(sel) { $(sel).hidden = true; document.body.style.overflow = ''; }
  document.querySelectorAll('.modal').forEach((m) => {
    m.addEventListener('click', (e) => {
      if (e.target.dataset.close) close('#' + m.id);
    });
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') document.querySelectorAll('.modal:not([hidden])').forEach((m) => close('#' + m.id));
  });

  let toastTimer = null;
  function toast(msg) {
    const t = $('#toast');
    t.textContent = msg;
    t.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { t.hidden = true; }, 2200);
  }

  /* ---------------- 搜索 / 排序 ---------------- */
  let qTimer = null;
  $('#q').addEventListener('input', (e) => {
    const v = e.target.value;
    $('#qClear').hidden = !v;
    clearTimeout(qTimer);
    qTimer = setTimeout(() => { state.q = v; render(); }, 120);
  });
  $('#qClear').onclick = () => {
    $('#q').value = '';
    $('#qClear').hidden = true;
    state.q = '';
    render();
  };
  $('#sort').addEventListener('change', (e) => { state.sort = e.target.value; render(); });
  $('#resetFilter').onclick = () => {
    state.type = 'all'; state.tag = null; state.q = ''; state.onlyDemo = false; state.onlyFav = false;
    $('#q').value = ''; $('#qClear').hidden = true;
    renderTabs(); renderTagbar(); render();
  };

  /* ---------------- 投稿 ---------------- */
  function fillTypeSelect() {
    const sel = $('#fType');
    sel.innerHTML = '';
    (LIB.industries || []).forEach((ind) => {
      const o = document.createElement('option');
      o.value = ind.id;
      o.textContent = ind.name;
      sel.appendChild(o);
    });
    if (state.type !== 'all') sel.value = state.type;
    fillRoleSelect();
  }

  function fillRoleSelect() {
    const typeId = $('#fType').value;
    const ind = (LIB.industries || []).find((i) => i.id === typeId);
    const sel = $('#fRole');
    sel.innerHTML = '';
    const none = document.createElement('option');
    none.value = '';
    none.textContent = '（不选，在下面新建）';
    sel.appendChild(none);
    (ind ? ind.roles : []).forEach((r) => {
      const o = document.createElement('option');
      o.value = r.id;
      o.textContent = r.name;
      sel.appendChild(o);
    });
  }
  $('#fType').addEventListener('change', fillRoleSelect);

  $('#openSubmit').onclick = () => {
    if (LIB) fillTypeSelect();
    open('#submitModal');
  };

  /* 从某条详情带出内容，改成自己的一版再投 */
  function prefill(t) {
    if (!LIB) return;
    fillTypeSelect();
    if ((LIB.industries || []).some((i) => i.id === t.industryId)) {
      $('#fType').value = t.industryId;
      fillRoleSelect();
      $('#fRole').value = t.roleId || '';
    }
    const form = document.querySelector('#subForm');
    form.elements['title'].value = t.title || '';
    form.elements['scene'].value = t.scene || '';
    form.elements['prompt'].value = t.prompt || '';
    form.elements['tags'].value = t.tags.join(',');
    form.elements['author'].value = '';
    form.elements['demoText'].value = '';
  }

  $('#dRemix').onclick = () => {
    const t = current;
    if (!t) return;
    close('#detailModal');
    $('#openSubmit').click();
    prefill(t);
  };

  $('#footSubmit').onclick = (e) => {
    e.preventDefault();
    $('#openSubmit').click();
  };

  $('#subForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const f = e.target;
    const btn = $('#subBtn');
    const fd = new FormData(f);
    const typeId = fd.get('industryId');
    const ind = (LIB.industries || []).find((i) => i.id === typeId);
    const roleId = fd.get('roleId') || '';
    const role = ind ? (ind.roles || []).find((r) => r.id === roleId) : null;

    const body = {
      title: String(fd.get('title') || '').trim(),
      scene: String(fd.get('scene') || '').trim(),
      prompt: String(fd.get('prompt') || '').trim(),
      tags: String(fd.get('tags') || '').trim(),
      author: String(fd.get('author') || '').trim(),
      industryId: typeId,
      industryName: ind ? ind.name : '',
      roleId: roleId,
      roleName: role ? role.name : '',
      newRoleName: roleId ? '' : String(fd.get('newRoleName') || '').trim(),
      demoText: String(fd.get('demoText') || '').trim()
    };

    if (!body.title || !body.prompt) return toast('标题和正文不能为空');
    if (!body.roleId && !body.newRoleName) return toast('请选一个环节，或在下面填一个新环节');

    btn.disabled = true;
    btn.textContent = '审核中…';
    try {
      const r = await fetch('/api/submissions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body)
      });
      const data = await r.json();
      close('#submitModal');
      if (data.ok) { saveMine(data, body); f.reset(); }
      showResult(data, body);
      if (data.ok && data.published) setTimeout(reload, 600);
    } catch (err) {
      toast('网络不太顺，稍后再试一次');
    } finally {
      btn.disabled = false;
      btn.textContent = '提交审核';
    }
  });

  function showResult(data, body) {
    const box = $('#resBody');
    box.innerHTML = '';
    let title = '已收到，转人工复核';
    let cls = 'rad-warn';
    let sub = '';
    if (data.status === 'approved') { title = '通过，已经进词库了'; cls = 'rad-ok'; }
    else if (data.status === 'rejected') { title = '这次没通过'; cls = 'rad-bad'; }
    if (!data.ok && data.error) { title = '提交失败'; cls = 'rad-bad'; sub = data.error; }

    box.appendChild(el('h3', cls, title));
    box.appendChild(el('p', 'score', sub || ('综合评分 ' + (data.score != null ? data.score : '-') + ' 分 · 审核引擎 ' + (data.engine === 'model' ? 'AI 模型' : '规则引擎'))));

    const passLabel = data.status === 'approved'
      ? '做得好的地方'
      : (data.status === 'rejected' ? '没通过的原因' : '还差一点的地方');
    if (data.reasons && data.reasons.length) {
      const b = el('div', 'block');
      b.innerHTML = '<b>' + passLabel + '</b>' + escapeHtml(data.reasons.join('；'));
      box.appendChild(b);
    }
    if (data.suggestions && data.suggestions.length) {
      const b = el('div', 'block');
      b.innerHTML = '<b>可以再好一点</b>' + escapeHtml(data.suggestions.join('；'));
      box.appendChild(b);
    }

    const acts = el('div', 'result-actions');
    if (data.published) {
      const go = el('button', 'btn btn-primary', '去看看');
      go.onclick = () => {
        close('#resultModal');
        state.type = body.industryId; state.tag = null; state.q = ''; state.onlyDemo = false; state.onlyFav = false;
        $('#q').value = ''; $('#qClear').hidden = true;
        renderTabs(); renderTagbar(); render();
      };
      acts.appendChild(go);
    }
    const again = el('button', 'btn', '再投一条');
    again.onclick = () => { close('#resultModal'); $('#openSubmit').click(); };
    acts.appendChild(again);
    const done = el('button', 'btn btn-ghost', '关闭');
    done.onclick = () => close('#resultModal');
    acts.appendChild(done);
    box.appendChild(acts);

    open('#resultModal');
  }

  /* ---------------- 我的投稿 ---------------- */
  function loadMine() {
    try { return JSON.parse(localStorage.getItem('ph_my_subs') || '[]'); } catch (e) { return []; }
  }
  function saveMine(data, body) {
    const arr = loadMine();
    arr.unshift({
      id: data.id || '',
      title: body.title,
      type: body.industryName,
      role: body.roleName || body.newRoleName,
      status: data.status,
      score: data.score,
      published: Boolean(data.published),
      time: new Date().toISOString()
    });
    try { localStorage.setItem('ph_my_subs', JSON.stringify(arr.slice(0, 40))); } catch (e) { /* 忽略 */ }
  }
  const STATUS_TEXT = {
    approved: ['已通过', 'ok'],
    pending: ['待复核', 'warn'],
    rejected: ['未通过', 'bad']
  };

  function renderMine() {
    const box = $('#mineList');
    box.innerHTML = '';
    const arr = loadMine();
    if (!arr.length) {
      box.appendChild(el('p', 'mine-empty', '还没投过。哪条提示词你用得顺手，点右上角「投稿」扔进来，别人也能用上。'));
      return;
    }
    arr.forEach((it) => {
      const row = el('div', 'mine-item');
      const main = el('div', 'mine-main');
      main.appendChild(el('div', 'mine-title', it.title || '（无标题）'));
      const meta = el('div', 'mine-meta');
      meta.textContent = [it.type, it.role, it.time ? String(it.time).slice(0, 10) : ''].filter(Boolean).join(' · ');
      main.appendChild(meta);
      row.appendChild(main);
      const st = STATUS_TEXT[it.status] || ['已提交', 'warn'];
      row.appendChild(el('span', 'mine-status ' + st[1], st[0]));
      box.appendChild(row);
    });
  }
  $('#openMine').onclick = () => { renderMine(); open('#mineModal'); };
  $('#mineAgain').onclick = () => { close('#mineModal'); $('#openSubmit').click(); };

  async function reload() {
    try {
      const r = await fetch('/api/library', { cache: 'no-store' });
      const data = await r.json();
      if (data && data.ok) {
        LIB = data;
        FLAT = flatten(data);
        renderStats(); renderTabs(); renderTagbar(); render(); fillTypeSelect();
      }
    } catch (e) { /* 忽略 */ }
  }

  $('#toAdmin').onclick = (e) => {
    e.preventDefault();
    const token = window.prompt('输入管理口令');
    if (token) location.href = '/admin?token=' + encodeURIComponent(token);
  };

  boot();
})();
