/* 审核台 */
const $list = document.getElementById('list');
const $token = document.getElementById('tokenInput');
const $toast = document.getElementById('toast');
let currentStatus = 'pending';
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
  $toast._t = setTimeout(() => $toast.classList.remove('show'), 1700);
}
function timeText(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  const p = n => (n < 10 ? '0' + n : n);
  return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()) + ' ' + p(d.getHours()) + ':' + p(d.getMinutes());
}

const STATUS_LABEL = { approved: '已通过', pending: '待复核', rejected: '已驳回' };

async function load(status) {
  if (!token) { $list.innerHTML = '<div class="empty-box">输入管理口令后查看投稿</div>'; return; }
  $list.innerHTML = '<div class="empty-box">加载中…</div>';
  try {
    const resp = await fetch('/api/admin/submissions?status=' + status + '&token=' + encodeURIComponent(token), { cache: 'no-store' });
    const data = await resp.json();
    if (!data.ok) throw new Error(data.error || '加载失败');
    render(data.items);
  } catch (e) {
    $list.innerHTML = '<div class="empty-box">' + esc(e.message) + '</div>';
  }
}

function render(items) {
  if (!items.length) {
    $list.innerHTML = '<div class="empty-box">这个分类下暂时没有投稿</div>';
    return;
  }
  $list.innerHTML = items.map(it => {
    const audit = it.audit || {};
    let html = '<div class="sub-item">';
    html += '<div class="sub-top"><div style="flex:1 1 auto;min-width:0">';
    html += '<h3>' + esc(it.title) + '</h3>';
    html += '<div class="sub-meta">' + esc(it.industryName || it.industryId) + ' › ' + esc(it.roleName || it.newRoleName) +
      ' · ' + esc(it.author || '匿名同事') + ' · ' + timeText(it.createdAt) +
      ' · 审核分 ' + (audit.score != null ? audit.score : '—') + ' · ' + (audit.engine === 'model' ? 'AI 模型' : '规则引擎') + '</div>';
    html += '</div><span class="pill ' + esc(it.status) + '">' + (STATUS_LABEL[it.status] || it.status) + '</span></div>';

    if (it.scene) html += '<div class="sub-reasons">场景：' + esc(it.scene) + '</div>';
    html += '<div class="sub-prompt">' + esc(it.prompt) + '</div>';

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
    const resp = await fetch('/api/admin/decision?token=' + encodeURIComponent(token), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id, action })
    });
    const data = await resp.json();
    if (!data.ok) throw new Error(data.error || '操作失败');
    toast(action === 'approve' ? '已通过并入库' : '已驳回');
    load(currentStatus);
  } catch (e) {
    toast(e.message);
    btn.disabled = false;
    btn.textContent = old;
  }
}

document.getElementById('loginBtn').onclick = () => {
  token = $token.value.trim();
  sessionStorage.setItem('promptlib_admin', token);
  load(currentStatus);
};
$token.addEventListener('keydown', e => { if (e.key === 'Enter') document.getElementById('loginBtn').click(); });

document.querySelectorAll('.tab[data-status]').forEach(tab => {
  tab.onclick = () => {
    document.querySelectorAll('.tab[data-status]').forEach(t => t.classList.remove('on'));
    tab.classList.add('on');
    currentStatus = tab.getAttribute('data-status');
    load(currentStatus);
  };
});

if (token) { $token.value = token; load(currentStatus); }
