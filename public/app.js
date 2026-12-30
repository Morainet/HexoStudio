const state = { csrf: null, root: null, site: null, connection: { type: 'local' }, git: null, gitMessage: '', posts: [], drafts: [], pages: [], contentKind: 'post', view: 'dashboard', current: null, config: null, configDirty: false, search: '', filter: 'all', busy: false, saving: false, editorDirty: false, editorBuffer: null, editorBaseModified: null, metadataValues: {}, metadataBase: {}, previewVersion: 0 };
const $ = selector => document.querySelector(selector);
const escapeHTML = value => String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const icon = (name, className = 'icon') => `<svg class="${className}" aria-hidden="true"><use href="#i-${name}"/></svg>`;
const endpoint = (name, params = {}) => `/api/${name}${Object.keys(params).length ? '?' + new URLSearchParams(params) : ''}`;
function setPasswordVisible(input, visible) {
  input.type = visible ? 'text' : 'password';
  const button = input.parentElement.querySelector('[data-password-toggle]');
  const label = visible ? '隐藏密码' : '显示密码';
  button.dataset.i18nAriaLabel = label;
  button.setAttribute('aria-label', t(label));
  button.innerHTML = icon(visible ? 'eye-off' : 'eye');
}
document.addEventListener('click', event => {
  const button = event.target.closest('[data-password-toggle]');
  if (!button || button.disabled) return;
  const input = document.getElementById(button.dataset.passwordToggle);
  if (!input || input.disabled || input.readOnly) return;
  const start = input.selectionStart, end = input.selectionEnd;
  setPasswordVisible(input, input.type === 'password');
  input.focus({ preventScroll: true });
  if (start !== null) input.setSelectionRange(start, end);
});
document.addEventListener('reset', event => {
  event.target.querySelectorAll('[data-password-toggle]').forEach(button => {
    setPasswordVisible(document.getElementById(button.dataset.passwordToggle), false);
  });
});
async function api(name, options = {}) {
  const method = options.method || 'GET';
  const response = await fetch(endpoint(name, options.params), {
    method,
    headers: { ...(options.data ? { 'Content-Type': 'application/json' } : {}), ...(method !== 'GET' && state.csrf ? { 'X-CSRF-Token': state.csrf } : {}) },
    body: options.data ? JSON.stringify(options.data) : undefined
  }).catch(() => { throw new Error(t("无法连接服务，请检查服务是否运行后重试")); });
  const result = await response.json().catch(() => { throw new Error(t("服务返回异常，请稍后重试")); });
  if (response.status === 401 && !name.startsWith('auth/')) { state.csrf = null; closeModal(true); showAuth(true); }
  if (!response.ok) throw Object.assign(new Error(HexoI18n.error(result.error || "请求失败")), { status: response.status });
  return result;
}
function toast(message, tone = 'success') {
  const el = $('#toast');
  el.textContent = message; el.dataset.tone = tone;
  el.classList.remove('hidden'); clearTimeout(toast.timer);
  toast.timer = setTimeout(() => el.classList.add('hidden'), tone === 'error' ? 7000 : 3500);
}
function modal(content) {
  if (state.modalBusy) return false;
  if ($('#modal').classList.contains('hidden')) modal.previousFocus = document.activeElement;
  modal.beforeClose = null;
  state.dialogVersion = (state.dialogVersion || 0) + 1;
  $('#modal-content').innerHTML = content;
  $('#modal-feedback').textContent = '';
  $('#modal-feedback').classList.add('hidden');
  $('#modal').classList.remove('hidden');
  $('#app').inert = true; $('#setup-blog-screen').inert = true;
  const focus = $('#modal-content').querySelector('input:not([type="hidden"]):not(:disabled),textarea,select,button:not(:disabled)');
  (focus || $('#modal-close')).focus();
  return true;
}
function closeModal(force = false) {
  if (force !== true && (state.connecting || state.modalBusy)) return;
  if (force !== true && modal.beforeClose && modal.beforeClose() === false) return;
  modal.beforeClose = null;
  state.dialogVersion = (state.dialogVersion || 0) + 1;
  $('#modal').classList.add('hidden'); $('#modal-content').innerHTML = '';
  $('#modal-feedback').classList.add('hidden');
  $('#app').inert = false; $('#setup-blog-screen').inert = false;
  if (force !== true && modal.previousFocus?.isConnected) modal.previousFocus.focus();
}
async function modalAction(button, action, label = t("处理中…")) {
  if (!button || button.disabled || state.modalBusy || state.connecting) return { ok: false };
  const version = state.dialogVersion;
  const content = $('#modal-content'), feedback = $('#modal-feedback');
  const controls = [...content.querySelectorAll('button,input,select,textarea'), $('#modal-close')];
  const disabled = controls.map(control => control.disabled);
  const original = button.textContent;
  state.modalBusy = true;
  controls.forEach(control => control.disabled = true);
  content.setAttribute('aria-busy', 'true'); button.textContent = label;
  feedback.dataset.tone = 'pending'; feedback.setAttribute('role', 'status');
  feedback.textContent = label; feedback.classList.remove('hidden'); feedback.focus();
  try {
    const value = await action();
    if (version !== state.dialogVersion) return { ok: false };
    feedback.classList.add('hidden');
    return { ok: true, value };
  } catch (error) {
    if (version === state.dialogVersion) {
      feedback.dataset.tone = 'error'; feedback.setAttribute('role', 'alert'); feedback.textContent = error.message;
    }
    return { ok: false };
  } finally {
    state.modalBusy = false;
    content.removeAttribute('aria-busy');
    controls.forEach((control, i) => { if (control.isConnected) control.disabled = disabled[i]; });
    if (button.isConnected) {
      button.textContent = original;
      if (version === state.dialogVersion) button.focus();
    }
  }
}
async function withButton(button, action, label = t("处理中…")) {
  if (!button || button.disabled) return;
  const original = button.textContent;
  button.disabled = true; button.textContent = label;
  try { return await action(); }
  catch (error) { toast(error.message, 'error'); }
  finally { if (button.isConnected) { button.disabled = false; button.textContent = original; } }
}
function viewError(title, message, retry) {
  $('#view').innerHTML = `${pageHead('WORKSPACE', title, '')}<section class="panel empty"><div class="symbol">${icon('folder')}</div><h2>${t("暂时无法加载")}</h2><p>${escapeHTML(message)}</p><button id="retry-view" class="secondary">${t("重新加载")}</button></section>`;
  $('#retry-view').onclick = retry;
}
function date(value) { return /^\d{4}-\d{2}-\d{2}/.test(String(value)) ? String(value).slice(0, 10) : t("未设置日期"); }
function fullName(path) { return path?.split('/').at(-1) || ''; }
function draftKey(path, kind = state.current?.kind || 'post') { return `hexostudio:draft:${state.root}:${kind}:${path}`; }
function metadataValues(meta = {}) { return { title: meta.title || '', date: meta.date || '', tags: (meta.tags || []).join(', '), categories: (meta.categories || []).join(', ') }; }
function metadataEdits() {
  const changes = {};
  for (const key of ['title', 'date', 'tags', 'categories']) {
    if (state.metadataValues[key] === state.metadataBase[key]) continue;
    changes[key] = key === 'tags' || key === 'categories'
      ? state.metadataValues[key].split(/[,，]/).map(value => value.trim()).filter(Boolean)
      : state.metadataValues[key].trim();
  }
  return changes;
}
function readDraft(path, kind) { try { return JSON.parse(localStorage.getItem(draftKey(path, kind)) || (kind === 'post' ? localStorage.getItem(`hexostudio:draft:${state.root}:${path}`) : null)); } catch { return null; } }
function clearDraft(path, kind) { try { localStorage.removeItem(draftKey(path, kind)); if (kind === 'post') localStorage.removeItem(`hexostudio:draft:${state.root}:${path}`); } catch { /* storage may be disabled */ } }
function saveDraft() {
  if (!state.current || !state.editorDirty) return;
  try { localStorage.setItem(draftKey(state.current.path), JSON.stringify({ content: state.editorBuffer, metadataValues: state.metadataValues, modified: state.editorBaseModified, savedAt: Date.now() })); }
  catch { if ($('#editor-status')) $('#editor-status').textContent = t("本机草稿未备份，请及时保存"); }
}
function canLeaveEditor() { if (state.uploading) { toast(t("图片正在上传，请稍候")); return false; } if (state.saving) { toast(t("文章正在保存，请稍候")); return false; } if (!state.editorDirty) return true; saveDraft(); return window.confirm(t("文章还有未保存的改动，确定离开吗？建议先保存到博客。")); }
function setEditorDirty() {
  state.editorBuffer = $('#editor').value;
  if (document.activeElement === $('#editor')) rememberEditorSelection();
  document.querySelectorAll('[data-meta]').forEach(input => { state.metadataValues[input.dataset.meta] = input.value; });
  state.editorDirty = state.editorBuffer !== state.current.content || Object.keys(metadataEdits()).length > 0;
  $('#save-post').textContent = state.editorDirty ? t("保存更改 ●") : t`保存${state.current.kind === 'draft' ? t("草稿") : state.current.kind === 'page' ? t("页面") : t("文章")}`;
  $('#editor-status').textContent = state.editorDirty ? t("未保存更改") : t("所有更改已保存");
  clearTimeout(state.draftTimer);
  if (state.editorDirty) state.draftTimer = setTimeout(saveDraft, 350); else clearDraft(state.current.path);
  schedulePreview();
}
function schedulePreview(delay = 280) {
  const version = ++state.previewVersion;
  clearTimeout(state.previewTimer);
  const preview = $('#preview');
  if (!preview || preview.classList.contains('hidden')) return;
  const content = $('#editor')?.value ?? state.editorBuffer ?? '';
  if (preview.renderedContent === content) return;
  const current = () => version === state.previewVersion && preview === $('#preview');
  state.previewTimer = setTimeout(async () => {
    if (!current()) return;
    try {
      const result = await api('preview', { method: 'POST', data: { content } });
      if (!current()) return;
      preview.innerHTML = result.html;
      window.RichPreview?.enhance(preview);
      preview.renderedContent = content;
    } catch (error) {
      if (current()) {
        delete preview.renderedContent;
        preview.textContent = t`预览失败：${error.message}`;
      }
    }
  }, delay);
}
function updateShell() {
  $('#project-name').textContent = state.root ? (state.site?.title || fullName(state.root)) : t("尚未连接项目");
  $('#project-path').textContent = state.connection?.type === 'remote' ? `${state.connection.provider} · ${state.connection.repository}` : state.root || t("请选择 Hexo 目录");
  $('#top-new').disabled = !state.root;
  $('#top-new span').textContent = (state.view === 'pages' || (state.view === 'editor' && state.current?.kind === 'page')) ? t("新建页面") : t("新建文章");
  document.querySelectorAll('.nav button').forEach(button => {
    const active = button.dataset.view === (state.view === 'editor' ? state.current?.kind === 'page' ? 'pages' : 'posts' : state.view);
    button.classList.toggle('active', active);
    if (active) button.setAttribute('aria-current', 'page'); else button.removeAttribute('aria-current');
  });
  const title = { dashboard: t("概览"), posts: t("文章管理"), pages: t("页面管理"), editor: state.current?.kind === 'draft' ? t("编辑草稿") : state.current?.kind === 'page' ? t("编辑页面") : t("编辑文章"), config: t("站点配置"), git: t("Git 仓库"), deploy: t("构建与部署") }[state.view];
  $('#breadcrumb').textContent = t`工作空间 / ${title}`;
}
function pageHead(kicker, title, subtitle, actions = '') { return `<div class="page-head"><div><h1>${title}</h1><p>${subtitle}</p>${state.cloud ? `<p class="cloud-note">${t("云端模式：保存、上传和删除会直接提交到远端仓库。")}</p>` : ''}</div><div class="head-actions">${actions}</div></div>`; }
function row(post, compact = false) {
  const identity = `data-kind="${post.kind}" data-open="${escapeHTML(post.path)}"`;
  if (compact) return `<div class="post-row"><div class="post-avatar">${icon('post')}</div><div class="post-summary"><div class="post-title">${escapeHTML(post.title)}</div><div class="post-meta">${escapeHTML(date(post.date || post.modified))} · ${post.words} ${t("字 ·")} ${escapeHTML(post.path)}</div></div><button ${identity}>${t("编辑")} ${icon('arrow')}</button></div>`;
  return `<div class="article-row"><div><span class="title">${escapeHTML(post.title)}</span><div class="excerpt">${escapeHTML(post.excerpt || post.path)}</div></div><span>${post.tags.length ? post.tags.slice(0, 2).map(tag => `<span class="pill">${escapeHTML(tag)}</span>`).join('') : `<span class="muted">${t("无标签")}</span>`}</span><span class="muted">${escapeHTML(date(post.date || post.modified))}</span><div class="row-actions"><button ${identity}>${t("编辑")}</button>${post.kind === 'draft' ? `<button data-publish="${escapeHTML(post.path)}">${t("发布")}</button>` : ''}<button data-kind="${post.kind}" data-delete="${escapeHTML(post.path)}">${t("删除")}</button></div></div>`;
}
function dashboard() {
  const count = state.posts.length;
  const recent = state.posts.slice(0, 5);
  $('#view').innerHTML = `${pageHead('WORKSPACE', t("工作台"), state.site?.title ? t`${escapeHTML(state.site.title)} · 内容概览` : t("查看博客内容，继续你的创作。"), `<button data-ai-write="new" class="secondary">${icon('sparkles')} ${t("AI 写作")}</button><button id="hero-new" class="primary">${icon('plus')} ${t("新建草稿")}</button>`)}
    <div class="stats"><div class="stat-card" data-tone="posts"><span class="stat-icon">${icon('post')}</span><div><small>${t("文章总数")}</small><strong>${count}</strong></div><span class="stat-tail">${t("已发布")}</span></div><div class="stat-card" data-tone="pages"><span class="stat-icon">${icon('pages')}</span><div><small>${t("页面总数")}</small><strong>${state.pages.length}</strong></div><span class="stat-tail">${t("独立页面")}</span></div><div class="stat-card" data-tone="drafts"><span class="stat-icon">${icon('pen')}</span><div><small>${t("草稿数量")}</small><strong>${state.drafts.length}</strong></div><span class="stat-tail">${t("待完成")}</span></div></div>
    <div class="columns"><section class="panel"><div class="panel-title"><h3>${t("最近的文章")}</h3><button data-view="posts">${t("查看全部")} ${icon('arrow')}</button></div><div class="post-list">${recent.length ? recent.map(post => row(post, true)).join('') : `<div class="empty"><div class="symbol">${icon('post')}</div>${t("还没有文章，创建第一篇吧。")}</div>`}</div></section><section class="panel"><div class="panel-title"><h3>${t("常用操作")}</h3></div><div class="quick-actions"><button class="quick-action" id="quick-new"><span class="q-icon">${icon('pen')}</span><span><strong>${t("新建草稿")}</strong><small>${t("记录想法，稍后发布")}</small></span>${icon('arrow', 'icon quick-arrow')}</button><button class="quick-action" data-view="pages"><span class="q-icon">${icon('pages')}</span><span><strong>${t("管理页面")}</strong><small>${t("编辑关于、友链等独立页面")}</small></span>${icon('arrow', 'icon quick-arrow')}</button><button class="quick-action" data-view="config"><span class="q-icon">${icon('settings')}</span><span><strong>${t("编辑站点配置")}</strong><small>${t("调整 Hexo 与主题设置")}</small></span>${icon('arrow', 'icon quick-arrow')}</button></div><div class="hint-card">${t("草稿不会展示在博客中。准备好后发布，再构建站点。")}</div></section></div>`;
  $('#hero-new').onclick = () => showNewPost('draft');
  $('#quick-new').onclick = () => showNewPost('draft');
}
function listPreferences(kind) {
  state.lists ||= {};
  return state.lists[kind] ||= { query: '', tag: 'all', sort: 'recent', page: 1, timeKey: kind === 'page' ? 'modified' : 'date' };
}
function listPage(items, prefs) {
  const sorted = [...items].sort((a, b) => prefs.sort === 'title'
    ? a.title.localeCompare(b.title, HexoI18n.language)
    : String(b[prefs.timeKey || 'date'] || b.modified || '').localeCompare(String(a[prefs.timeKey || 'date'] || a.modified || '')));
  const pages = Math.max(1, Math.ceil(sorted.length / 20));
  prefs.page = Math.min(Math.max(prefs.page, 1), pages);
  return { items: sorted.slice((prefs.page - 1) * 20, prefs.page * 20), pages, total: sorted.length };
}
function listFooter(page, prefs) {
  return `<footer class="list-footer"><span role="status">${t("共")} ${page.total} ${t("项")}${page.total ? t` · 第 ${(prefs.page - 1) * 20 + 1}–${Math.min(prefs.page * 20, page.total)} 项` : ''}</span><div><button id="list-prev" class="secondary" ${prefs.page <= 1 ? 'disabled' : ''} aria-label="${t("上一页")}">${t("上一页")}</button><span>${prefs.page} / ${page.pages}</span><button id="list-next" class="secondary" ${prefs.page >= page.pages ? 'disabled' : ''} aria-label="${t("下一页")}">${t("下一页")}</button></div></footer>`;
}
function listSort(prefs) {
  return `<select id="list-sort" class="filter" aria-label="${t("排序方式")}"><option value="recent" ${prefs.sort === 'recent' ? 'selected' : ''}>${t("最新优先")}</option><option value="title" ${prefs.sort === 'title' ? 'selected' : ''}>${t("标题排序")}</option></select>`;
}
function bindList(prefs, draw, searchId) {
  const input = $(searchId);
  const search = () => {
    const cursor = input.selectionStart;
    prefs.query = input.value; prefs.page = 1;
    draw(); $(searchId).focus(); $(searchId).setSelectionRange(cursor, cursor);
  };
  input.oninput = event => { if (!event.isComposing) search(); };
  input.oncompositionend = search;
  $('#list-sort').onchange = event => { prefs.sort = event.target.value; prefs.page = 1; draw(); };
  $('#list-prev').onclick = () => { prefs.page--; draw(); $('#view').scrollIntoView({ block: 'start' }); };
  $('#list-next').onclick = () => { prefs.page++; draw(); $('#view').scrollIntoView({ block: 'start' }); };
  if ($('#clear-filter')) $('#clear-filter').onclick = () => { prefs.query = ''; prefs.tag = 'all'; prefs.page = 1; draw(); $(searchId).focus(); };
  $('#refresh-list').onclick = () => withButton($('#refresh-list'), async () => {
    const view = state.view; await refreshPosts(); if (state.view === view) draw();
  }, t("刷新中…"));
}
function postsPage() {
  const items = state.contentKind === 'draft' ? state.drafts : state.posts;
  const prefs = listPreferences(state.contentKind);
  const query = prefs.query.trim().toLowerCase();
  const tags = [...new Set(items.flatMap(post => post.tags))].sort();
  if (prefs.tag !== 'all' && !tags.includes(prefs.tag)) prefs.tag = 'all';
  const page = listPage(items.filter(post => (post.title + post.path + post.tags.join(' ')).toLowerCase().includes(query) && (prefs.tag === 'all' || post.tags.includes(prefs.tag))), prefs);
  const filtered = query || prefs.tag !== 'all';
  $('#view').innerHTML = `${pageHead('CONTENT LIBRARY', t("文章管理"), t`已发布 ${state.posts.length} 篇文章 · ${state.drafts.length} 篇草稿。`, `<button id="refresh-list" class="secondary">${t("刷新")}</button><button data-ai-write="new" class="secondary">${icon('sparkles')} ${t("AI 写作")}</button><button id="new-draft" class="secondary">${t("＋ 新建草稿")}</button><button id="new-post" class="primary">${t("＋ 新建文章")}</button>`)}
  <div class="content-tabs"><button data-content-kind="post" class="${state.contentKind === 'post' ? 'active' : ''}">${t("已发布文章")} <span>${state.posts.length}</span></button><button data-content-kind="draft" class="${state.contentKind === 'draft' ? 'active' : ''}">${t("草稿箱")} <span>${state.drafts.length}</span></button></div>
  <div class="toolbar"><label class="search">${icon('search')}<input id="search" type="search" aria-label="${t("搜索文章")}" placeholder="${t("搜索标题、路径或标签")}" value="${escapeHTML(prefs.query)}"></label><div class="list-filters"><select id="filter" class="filter" aria-label="${t("按标签筛选")}"><option value="all">${t("全部标签")}</option>${tags.map(tag => `<option value="${escapeHTML(tag)}" ${tag === prefs.tag ? 'selected' : ''}>${escapeHTML(tag)}</option>`).join('')}</select>${listSort(prefs)}</div></div>
  <section class="panel table-panel"><div class="table-head"><span>${t("文章")}</span><span>${t("标签")}</span><span>${t("日期")}</span><span>${t("操作")}</span></div>${page.total ? page.items.map(post => row(post)).join('') : `<div class="empty"><div class="symbol">${icon('post')}</div><h2>${filtered ? t("没有匹配的文章") : state.contentKind === 'draft' ? t("开始记录新的想法") : t("还没有文章")}</h2><p>${filtered ? t("试试其他关键词，或清除筛选。") : t("点击上方按钮，创建你的第一篇内容。")}</p>${filtered ? `<button id="clear-filter" class="secondary">${t("清除筛选")}</button>` : ''}</div>`}${listFooter(page, prefs)}</section>`;
  $('#new-post').onclick = () => showNewPost('post');
  $('#new-draft').onclick = () => showNewPost('draft');
  document.querySelectorAll('[data-content-kind]').forEach(button => button.onclick = () => { state.contentKind = button.dataset.contentKind; postsPage(); });
  $('#filter').onchange = event => { prefs.tag = event.target.value; prefs.page = 1; postsPage(); };
  bindList(prefs, postsPage, '#search');
}
function pagesPage() {
  const prefs = listPreferences('page');
  const query = prefs.query.trim().toLowerCase();
  const page = listPage(state.pages.filter(item => `${item.title} ${item.path}`.toLowerCase().includes(query)), prefs);
  $('#view').innerHTML = `${pageHead('INDEPENDENT PAGES', t("页面管理"), t`共 ${state.pages.length} 个独立页面，位于 Hexo 的 source 目录。`, `<button id="refresh-list" class="secondary">${t("刷新")}</button><button id="new-page" class="primary">${t("＋ 新建页面")}</button>`)}
    <div class="toolbar"><label class="search">${icon('search')}<input id="page-search" type="search" aria-label="${t("搜索页面")}" placeholder="${t("搜索页面标题或路径")}" value="${escapeHTML(prefs.query)}"></label>${listSort(prefs)}</div>
    <section class="panel table-panel"><div class="table-head page-table"><span>${t("页面")}</span><span>${t("文件路径")}</span><span>${t("最近修改")}</span><span>${t("操作")}</span></div>${page.total ? page.items.map(item => `<div class="article-row page-table"><div><span class="title">${escapeHTML(item.title)}</span><div class="excerpt">${escapeHTML(item.excerpt || t("独立页面"))}</div></div><span class="muted page-path" title="${escapeHTML(item.path)}">${escapeHTML(item.path)}</span><span class="muted">${escapeHTML(date(item.modified))}</span><div class="row-actions"><button data-kind="page" data-open="${escapeHTML(item.path)}">${t("编辑")}</button><button data-kind="page" data-delete="${escapeHTML(item.path)}">${t("删除")}</button></div></div>`).join('') : `<div class="empty"><div class="symbol">${icon('pages')}</div><h2>${query ? t("没有匹配的页面") : t("创建你的第一个页面")}</h2><p>${query ? t("换个关键词试试。") : t("关于、友链等独立内容都可以在这里管理。")}</p>${query ? `<button id="clear-filter" class="secondary">${t("清除搜索")}</button>` : ''}</div>`}${listFooter(page, prefs)}</section>`;
  $('#new-page').onclick = () => showNewPost('page');
  bindList(prefs, pagesPage, '#page-search');
}
function editorPage() {
  const post = state.current;
  if (!post) return navigate('posts');
  const label = post.kind === 'draft' ? t("草稿") : post.kind === 'page' ? t("页面") : t("文章");
  $('#view').innerHTML = `${pageHead(post.kind === 'draft' ? 'DRAFT EDITOR' : post.kind === 'page' ? 'PAGE EDITOR' : 'EDITOR', escapeHTML(state.metadataValues.title || fullName(post.path)), `${label} · ${escapeHTML(post.path)}`, `<span id="editor-status" class="editor-status">${t("所有更改已保存")}</span><button id="back-posts" class="secondary">${t("返回列表")}</button>${post.kind === 'draft' ? `<button id="publish-draft" class="secondary">${t("发布草稿")}</button>` : ''}<button id="save-post" class="primary">${t`保存${label}`}</button>`)}
    <div class="editor-layout"><section class="panel editor-panel"><div class="editor-tabs"><button class="active" data-editor-tab="write">Markdown</button><button data-editor-tab="preview">${t("实时预览")}</button></div><div class="editor-toolbar" aria-label="${t("编辑工具")}"><button type="button" data-insert="bold" title="${t("加粗")}">B</button><button type="button" data-insert="italic" title="${t("斜体")}"><i>I</i></button><button type="button" data-insert="heading" title="${t("二级标题")}">H₂</button><button type="button" data-insert="link" title="${t("链接")}">${icon('link')}</button><select id="editor-snippet" aria-label="${t('插入 Markdown')}" title="${t('插入 Markdown')}"><option value="">${t('插入…')}</option><option value="code">${t('代码块')}</option><option value="table">${t('表格')}</option><option value="mermaid">Mermaid</option><option value="math">${t('数学公式')}</option></select><button type="button" id="editor-find-toggle" title="${t('查找替换')} (Ctrl/⌘ F)" aria-label="${t('查找替换')}" aria-controls="editor-find-panel" aria-expanded="false">${icon('search')}</button><span class="toolbar-separator"></span><button type="button" id="upload-image" title="${t("上传图片到博客")}">${icon('upload')} ${t("上传图片")}</button><button type="button" data-ai-write="editor">${icon('sparkles')} ${t("AI 写作")}</button><button type="button" id="media-toggle" title="${t("选择已上传的图片")}">${icon('image')} ${t("图片库")}</button><input id="image-file" type="file" accept="image/png,image/jpeg,image/gif,image/webp" multiple hidden><small>${t("可粘贴或拖入图片")}</small></div>${EditorTools.markup(t)}<div id="media-library" class="media-library hidden"><div class="media-head"><strong>${t("已上传图片")}</strong><span>${t`点击图片插入${label}`}</span></div><div id="media-list" class="media-grid">${t("加载中…")}</div></div><textarea id="editor" class="editor-textarea" spellcheck="false" aria-label="${t`Markdown ${label}内容`}"></textarea><div id="preview" class="preview hidden">${t("正在生成预览…")}</div></section>
    <aside class="panel meta-panel"><h3>${t`${label}信息`}</h3><label for="meta-title">${t("标题")}</label><input id="meta-title" data-meta="title" value="${escapeHTML(state.metadataValues.title)}" maxlength="300"><label for="meta-date">${t("日期")}</label><input id="meta-date" data-meta="date" value="${escapeHTML(state.metadataValues.date)}" placeholder="YYYY-MM-DD HH:mm:ss">${post.kind === 'page' ? '' : `<label for="meta-tags">${t("标签")}</label><input id="meta-tags" data-meta="tags" value="${escapeHTML(state.metadataValues.tags)}" placeholder="${t("用逗号分隔")}"><label for="meta-categories">${t("分类")}</label><input id="meta-categories" data-meta="categories" value="${escapeHTML(state.metadataValues.categories)}" placeholder="${t("用逗号分隔")}">`}<div class="article-fields-entry"><button id="article-fields-open" class="secondary" type="button">${icon('image')} ${t("封面与自定义参数")}</button><p>${t("设置封面、摘要、置顶及主题专属参数。")}</p></div><label>${t("文件路径")}</label><div class="meta-value">${escapeHTML(post.path)}</div><div class="hint-card">${t`修改${label}信息时只更新对应字段；主题自定义字段保持原样。也可以直接编辑文首的 YAML。`}</div></aside></div>`;
  $('#editor').value = state.editorBuffer ?? post.content;
  $('#editor').oninput = setEditorDirty;
  $('#editor').onselect = rememberEditorSelection;
  $('#editor').onkeyup = rememberEditorSelection;
  $('#editor').onmouseup = rememberEditorSelection;
  $('#editor').onpaste = event => { const images = [...(event.clipboardData?.files || [])].filter(file => file.type.startsWith('image/')); if (images.length) { event.preventDefault(); uploadImages(images); } };
  $('#editor').ondragover = event => { if ([...(event.dataTransfer?.items || [])].some(item => item.type.startsWith('image/'))) event.preventDefault(); };
  $('#editor').ondrop = event => { const images = [...(event.dataTransfer?.files || [])].filter(file => file.type.startsWith('image/')); if (images.length) { event.preventDefault(); uploadImages(images); } };
  $('#upload-image').onclick = () => $('#image-file').click();
  $('#image-file').onchange = event => { uploadImages([...event.target.files]); event.target.value = ''; };
  $('#media-toggle').onclick = toggleMediaLibrary;
  document.querySelectorAll('[data-meta]').forEach(input => input.oninput = setEditorDirty);
  document.querySelectorAll('[data-insert]').forEach(button => button.onclick = () => insertMarkup(button.dataset.insert));
  $('#save-post').textContent = state.editorDirty ? t("保存更改 ●") : t`保存${label}`;
  $('#editor-status').textContent = state.editorDirty ? t("未保存更改") : t("所有更改已保存");
  schedulePreview(0);
  document.querySelectorAll('[data-editor-tab]').forEach(button => button.onclick = () => {
    const preview = button.dataset.editorTab === 'preview';
    document.querySelectorAll('[data-editor-tab]').forEach(tab => tab.classList.toggle('active', tab === button));
    $('#editor').classList.toggle('hidden', preview);
    $('#preview').classList.toggle('hidden', !preview);
    schedulePreview(0);
  });
  $('#editor-snippet').onchange = event => {
    const kind = event.target.value; event.target.value = '';
    if (!kind || state.saving || state.uploading) return;
    const range = state.editorSelection;
    const selected = range ? $('#editor').value.slice(range.start, range.end) : '';
    const snippet = EditorTools.snippet(kind, selected, t);
    if (snippet) insertAtCursor(snippet.text, snippet.start, snippet.end);
  };
  EditorTools.attach({ editor: $('#editor'), t, changed: setEditorDirty, remember: rememberEditorSelection,
    writable: () => !state.saving && !state.uploading,
    showWrite: () => { if ($('#editor').classList.contains('hidden')) document.querySelector('[data-editor-tab="write"]').click(); }
  });
  $('#back-posts').onclick = () => navigate(post.kind === 'page' ? 'pages' : 'posts');
  $('#save-post').onclick = savePost;
  if (post.kind === 'draft') $('#publish-draft').onclick = () => requestPublish(post.path);
}
function insertAtCursor(text, selectStart = 0, selectEnd = 0) {
  if (state.saving || !$('#editor')) return;
  if ($('#editor').classList.contains('hidden')) document.querySelector('[data-editor-tab="write"]').click();
  const editor = $('#editor');
  const start = state.editorSelection?.start ?? editor.value.length;
  const end = state.editorSelection?.end ?? start;
  EditorTools.replaceRange(editor, start, end, text);
  editor.focus();
  if (selectEnd > selectStart) editor.setSelectionRange(start + selectStart, start + selectEnd);
  rememberEditorSelection();
  setEditorDirty();
}
function rememberEditorSelection() { const editor = $('#editor'); if (editor) state.editorSelection = { start: editor.selectionStart, end: editor.selectionEnd }; }
async function toggleMediaLibrary() {
  const library = $('#media-library');
  library.classList.toggle('hidden');
  if (!library.classList.contains('hidden')) await loadMediaLibrary();
}
async function loadMediaLibrary() {
  const container = $('#media-list');
  if (!container) return;
  try {
    const result = await api('assets');
    if (!$('#media-list') || container !== $('#media-list')) return;
    container.innerHTML = result.images.length ? result.images.map(item => `<button class="media-card" type="button" data-media-url="${escapeHTML(item.url)}" data-media-name="${escapeHTML(item.name)}"><img src="${escapeHTML(item.url)}" alt=""><span>${escapeHTML(item.name)}</span></button>`).join('') : `<p class="media-empty">${t("还没有上传图片。可用上方按钮选择图片，或粘贴、拖入图片。")}</p>`;
    container.querySelectorAll('[data-media-url]').forEach(button => button.onclick = () => {
      const name = button.dataset.mediaName.replace(/[\[\]\\]/g, '\\$&');
      insertAtCursor(`![${name}](${button.dataset.mediaUrl})\n`);
      $('#media-library').classList.add('hidden');
    });
  } catch (error) { container.textContent = t`图片库加载失败：${error.message}`; }
}
function insertMarkup(kind) {
  const editor = $('#editor');
  const selected = editor.value.slice(state.editorSelection?.start ?? editor.value.length, state.editorSelection?.end ?? editor.value.length);
  if (kind === 'bold') insertAtCursor(`**${selected || t("加粗文字")}**`, 2, 2 + (selected || t("加粗文字")).length);
  if (kind === 'italic') insertAtCursor(`*${selected || t("斜体文字")}*`, 1, 1 + (selected || t("斜体文字")).length);
  if (kind === 'heading') insertAtCursor(`\n## ${selected || t("小标题")}\n`, 4, 4 + (selected || t("小标题")).length);
  if (kind === 'link') insertAtCursor(`[${selected || t("链接文字")}](https://)`, 1, 1 + (selected || t("链接文字")).length);
}
function imageBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(',')[1]);
    reader.onerror = () => reject(new Error(t("读取图片失败")));
    reader.readAsDataURL(file);
  });
}
async function uploadImages(files) {
  const button = $('#upload-image');
  if (!button || state.uploading || state.saving) return;
  const currentPath = state.current?.path;
  const currentRoot = state.root;
  state.uploading = true;
  button.disabled = true;
  try {
    for (const file of files) {
      if (state.cloud && file.size > 3_000_000) throw new Error(t("云端图片不能超过 3 MB"));
      if (file.size > 8_000_000) throw new Error(t`${file.name} 超过 8 MB`);
      $('#editor-status').textContent = t`正在上传 ${file.name}…`;
      const result = await api('assets', { method: 'POST', data: { name: file.name, data: await imageBase64(file) } });
      if (state.current?.path !== currentPath || state.root !== currentRoot || !$('#editor')) return;
      insertAtCursor(`![${result.name}](${result.url})\n`);
      toast(t`图片已插入：${result.name}`);
    }
    if (!$('#media-library')?.classList.contains('hidden')) loadMediaLibrary();
  } catch (error) { toast(t`上传失败：${error.message}`); }
  finally { state.uploading = false; button.disabled = false; if ($('#editor-status')) $('#editor-status').textContent = state.editorDirty ? t("未保存更改") : t("所有更改已保存"); }
}
function configFileLabel(scope) {
  return scope === 'site' ? '_config.yml' : scope.startsWith('override:') ? scope.slice(9) : `themes/${scope.slice(6)}/_config.yml`;
}
function configFilesPage() {
  const files = state.configFiles || [];
  const prefs = state.configListPrefs ||= { page: 1 };
  const pages = Math.max(1, Math.ceil(files.length / 20));
  prefs.page = Math.max(1, Math.min(prefs.page, pages));
  const visible = files.slice((prefs.page - 1) * 20, prefs.page * 20);
  const kinds = {site: t("站点配置"), override: t("主题覆盖配置"), theme: t("主题目录配置")};
  const size = bytes => Number.isSafeInteger(bytes) && bytes >= 0 ? bytes < 1024 ? `${bytes} B` : `${(bytes / 1024).toFixed(1)} KB` : '—';
  $('#view').innerHTML = `${pageHead('SITE SETTINGS', t("站点配置"), t("选择要编辑的配置文件。"), `<button id="refresh-configs" class="secondary">${t("刷新列表")}</button>`)}
    <section class="panel config-files-panel"><div class="config-files-header"><h3>${t("配置文件")}</h3><span>${files.length}</span></div>
    <div class="config-table-wrap"><table class="config-files-table"><thead><tr><th scope="col">${t("文件名称")}</th><th scope="col">${t("大小")}</th><th scope="col">${t("操作")}</th></tr></thead><tbody>${visible.length ? visible.map(file => `<tr><td><div class="config-file-row"><span class="config-file-icon">${icon('settings')}</span><div><button class="config-file-name" data-config-open="${escapeHTML(file.scope)}">${escapeHTML(file.path)}</button><small>${kinds[file.kind] || t("配置文件")}</small></div></div></td><td class="config-file-size">${size(file.bytes)}</td><td><button class="config-edit-button" data-config-open="${escapeHTML(file.scope)}" aria-label="${escapeHTML(t`编辑配置：${file.path}`)}">${icon('pen')}<span>${t("编辑")}</span></button></td></tr>`).join('') : `<tr><td colspan="3"><div class="empty">${t("未找到可编辑的配置文件")}</div></td></tr>`}</tbody></table></div>
    ${listFooter({ total: files.length, pages }, prefs)}</section>`;
  document.querySelectorAll('[data-config-open]').forEach(button => { button.onclick = () => loadConfig(button.dataset.configOpen); });
  $('#refresh-configs').onclick = loadConfigs;
  $('#list-prev').onclick = () => { prefs.page--; configFilesPage(); };
  $('#list-next').onclick = () => { prefs.page++; configFilesPage(); };
}
function configPage() {
  if (!state.config || state.configScreen === 'list') return configFilesPage();
  const config = state.config, filename = configFileLabel(config.scope);
  const format = filename.endsWith('.json') ? 'JSON' : 'YAML';
  $('#view').innerHTML = `<button id="back-configs" class="config-back">${icon('arrow', 'icon config-back-arrow')}${t("返回配置列表")}</button>
    ${pageHead('SITE SETTINGS', t("编辑配置"), escapeHTML(filename), `<button id="reload-config" class="secondary">${t("重新读取")}</button><button id="save-config" class="primary">${t("保存配置")}</button>`)}
    <section class="panel config-edit-panel"><div class="config-edit-header"><span>${format}</span><span id="config-status" class="editor-status" role="status"></span></div><p id="config-error" class="config-error" role="alert" hidden></p>
    <textarea id="config-editor" class="code-area" spellcheck="false" aria-label="${format} ${t("配置")}"></textarea>
    <div class="config-edit-footer"><span>${t(state.cloud ? "保存后直接提交到远端分支" : "保存后需重新构建博客才能生效")}</span><kbd>⌘ / Ctrl + S</kbd></div></section>`;
  const editor = $('#config-editor');
  editor.value = state.configBuffer ?? config.content;
  editor.setSelectionRange(0, 0);
  editor.oninput = () => { state.configBuffer = editor.value; state.configDirty = state.configBuffer !== state.config.content; state.configSaveError = false; state.configErrorMessage = ''; updateConfigStatus(); };
  $('#back-configs').onclick = loadConfigs;
  $('#reload-config').onclick = () => loadConfig(config.scope);
  $('#save-config').onclick = saveConfig;
  updateConfigStatus();
}
function cloudRepositoryPage(deploy = false) {
  const connection = state.connection;
  const host = connection.provider === 'github' ? 'github.com' : 'gitlab.com';
  const url = `https://${host}/${connection.repository.split('/').map(encodeURIComponent).join('/')}`;
  const pipeline = url + (connection.provider === 'github' ? '/actions' : '/-/pipelines');
  const commits = url + (connection.provider === 'github' ? '/commits/' : '/-/commits/') + encodeURIComponent(connection.branch);
  $('#view').innerHTML = `${pageHead('CLOUD', deploy ? t('构建与部署') : t('Git 仓库'), t('云端保存直接提交到当前分支。'))}
    <section class="panel git-summary"><div><small>${t('远端仓库')}</small><strong>${escapeHTML(connection.repository)}</strong></div><div><small>${t('当前分支')}</small><strong>${escapeHTML(connection.branch)}</strong></div><div><small>${t('博客路径')}</small><strong>${escapeHTML(connection.blogPath || '/')}</strong></div></section>
    <section class="panel cloud-publish-flow"><h3>${t(deploy ? '通过仓库流水线部署' : '内容保存即提交')}</h3><ol><li>${t('在工作台编辑并保存内容')}</li><li>${t('变更提交到当前仓库分支')}</li><li>${t('由仓库流水线构建并发布站点')}</li></ol><p class="workflow-note">${t('保存成功仅代表源码已提交，部署结果请在流水线中确认。云端不运行本机 Hexo 命令。')}</p><div class="actions"><a class="secondary" href="${url}" target="_blank" rel="noopener noreferrer">${t('打开仓库')}</a><a class="secondary" href="${commits}" target="_blank" rel="noopener noreferrer">${t('查看分支提交')}</a><a class="primary" href="${pipeline}" target="_blank" rel="noopener noreferrer">${t('查看部署流水线')}</a></div></section>`;
}
function commandStatusText() {
  const task = state.commandTask;
  if (!task) return state.busy ? t('正在启动…') : t('尚未运行任务');
  const labels = { running: t('运行中'), succeeded: t('已完成'), failed: t('运行失败'), cancelled: t('已停止') };
  const elapsed = Math.max(0, Math.floor(((task.finishedAt || Date.now()) - task.startedAt) / 1000));
  return `${labels[task.status] || t('状态未知')} · ${task.step ? `hexo ${task.step} · ` : ''}${t`${elapsed} 秒`}`;
}
function updateCommandStatus() {
  clearTimeout(state.commandClock);
  if (state.view !== 'deploy' || !$('#command-state')) return;
  $('#command-state').textContent = commandStatusText();
  if (state.busy) state.commandClock = setTimeout(updateCommandStatus, 1000);
}
function deployPage() {
  if (state.cloud) return cloudRepositoryPage(true);
  const info = state.commandInfo, task = state.commandTask;
  $('#view').innerHTML = `${pageHead('PUBLISH WORKFLOW', t('构建与部署'), t('生成最新内容，成功后再部署到博客。'), `<button class="primary" data-command="generate-deploy">${icon('rocket')} ${t('生成并部署')}</button>`)}
    <section class="panel deploy-readiness"><div><strong>${t('项目环境')}</strong><span>${info ? t(info.hexoInstalled ? '已安装 Hexo' : '未安装 Hexo，请先在博客目录执行 npm install') : t('正在检查项目环境…')}</span></div><div><strong>${t('部署方式')}</strong><span>${info?.deployTypes?.length ? escapeHTML(info.deployTypes.join(' / ')) : t('未检测到 deploy.type，请检查站点配置')}</span></div><p>${t('生成并部署会依次运行 generate、deploy；生成失败时不会继续部署。')}</p>${state.commandError ? `<p class="workflow-error" role="alert">${escapeHTML(state.commandError)}</p>` : ''}<button id="command-refresh" class="text-button">${t('刷新任务状态')}</button></section>
    <div class="command-grid"><button class="command-card" data-command="generate"><span class="command-icon">${icon('pages')}</span><strong>${t('仅生成站点')}</strong><small>hexo generate</small></button><button class="command-card" data-command="deploy"><span class="command-icon">${icon('rocket')}</span><strong>${t('仅部署现有文件')}</strong><small>${t('不会重新生成，请确认生成文件已更新。')}</small></button><button class="command-card" data-command="clean"><span class="command-icon">${icon('settings')}</span><strong>${t('清理缓存')}</strong><small>hexo clean</small></button></div>
    <section class="panel"><div class="panel-title command-log-title"><div><h3>${t('运行日志')}</h3><span id="command-state" class="command-state" data-status="${escapeHTML(task?.status || '')}" role="status">${escapeHTML(commandStatusText())}</span></div><div class="command-log-actions">${task && task.status !== 'running' ? `<button id="command-retry">${t('再次运行')}</button>` : ''}<button id="command-stop" ${!state.busy || !task?.id || state.commandCancelling ? 'disabled' : ''}>${t(state.commandCancelling ? '正在停止…' : '停止任务')}</button><button id="clear-log">${t('清空显示')}</button></div></div><div id="terminal" class="terminal" role="log" aria-label="${t('构建日志')}">${escapeHTML(state.commandLog || t('准备就绪。选择上方操作以运行 Hexo 命令。'))}</div><p class="workflow-note">${t('刷新页面后可找回当前任务。停止任务无法撤销已完成的部署步骤；服务重启后不保留任务记录。')}</p></section>`;
  document.querySelectorAll('[data-command]').forEach(button => { button.disabled = Boolean(state.busy || state.gitBusy || info?.hexoInstalled === false); button.onclick = () => runCommand(button.dataset.command); });
  $('#command-refresh').onclick = () => loadDeploy();
  $('#command-stop').onclick = () => cancelCommand();
  if ($('#command-retry')) $('#command-retry').onclick = () => runCommand(task.action);
  $('#clear-log').disabled = Boolean(state.busy);
  $('#clear-log').onclick = () => { state.commandLog = ''; $('#terminal').textContent = t('日志已清空。'); };
  $('#terminal').scrollTop = $('#terminal').scrollHeight;
  updateCommandStatus();
}
async function loadDeploy() {
  if (!state.root || state.cloud || state.commandStreaming) return;
  clearTimeout(state.commandPoll);
  const root = state.root, request = state.commandRequest = {};
  try {
    const result = await api('command/status');
    if (state.root !== root || state.commandRequest !== request || state.commandStreaming) return;
    state.commandInfo = result; state.commandError = '';
    state.commandTask = result.task; state.busy = result.task?.status === 'running';
    state.commandLog = result.task?.log || '';
    if (state.view === 'deploy') deployPage();
    else if (state.view === 'git') render();
  } catch (error) {
    if (state.root !== root || state.commandRequest !== request) return;
    state.commandError = error.message;
    if (state.view === 'deploy') deployPage();
  }
  if (state.root === root && state.busy) state.commandPoll = setTimeout(loadDeploy, 1500);
}
async function cancelCommand(confirmed = false) {
  const task = state.commandTask;
  if (!task?.id || task.status !== 'running' || state.commandCancelling) return;
  if (confirmed !== true) {
    if (!modal(`<h2 id="modal-title">${t('停止任务')}</h2><p>${t('停止当前任务？已完成的部署步骤不会回滚。')}</p><div class="actions"><button id="command-keep-running" class="secondary">${t('继续运行')}</button><button id="command-confirm-stop" class="primary">${t('停止任务')}</button></div>`)) return;
    $('#command-keep-running').onclick = closeModal;
    $('#command-confirm-stop').onclick = () => { closeModal(); cancelCommand(true); };
    return;
  }
  const root = state.root;
  state.commandCancelling = true; deployPage();
  try { await api('command/cancel', { method: 'POST', data: { id: task.id } }); }
  catch (error) { if (state.root === root) { state.commandError = error.message; toast(error.message, 'error'); } }
  finally { state.commandCancelling = false; if (state.view === 'deploy') deployPage(); if (!state.commandStreaming) loadDeploy(); }
}
function gitPage() {
  if (state.cloud) return cloudRepositoryPage();
  const git = state.git;
  if (!git) { $('#view').innerHTML = `${pageHead('GIT WORKSPACE', t('Git 仓库'), t('正在读取仓库状态…'))}`; return; }
  if (!git.isRepository) { $('#view').innerHTML = `${pageHead('GIT WORKSPACE', t('Git 仓库'), t('当前 Hexo 项目不是 Git 仓库。'))}<section class="panel"><p class="muted">${t('可以切换到 GitHub 或 GitLab 远端仓库，或连接已有的本机 Git 仓库。')}</p><button id="git-connect" class="primary">${t('连接仓库')}</button></section>`; $('#git-connect').onclick = showProjectModal; return; }
  const staged = git.changes.filter(item => item.staged), working = git.changes.filter(item => item.unstaged);
  const conflicts = git.changes.filter(item => item.conflicted).length;
  state.gitSelectedPaths ||= new Set();
  const available = new Set(working.map(item => item.path));
  for (const file of state.gitSelectedPaths) if (!available.has(file)) state.gitSelectedPaths.delete(file);
  const rows = (items, area) => items.length ? items.map(item => `<div class="git-file">${area === 'working' ? `<input type="checkbox" data-git-path="${escapeHTML(item.path)}" aria-label="${t('选择文件')} ${escapeHTML(item.path)}" ${state.gitSelectedPaths.has(item.path) ? 'checked' : ''}>` : icon('check')}<span class="git-badge ${item.conflicted ? 'conflict' : area === 'staged' ? 'staged' : ''}">${escapeHTML(item.index)}</span><span class="git-file-name">${escapeHTML(item.path)}${item.originalPath ? `<small>${escapeHTML(item.originalPath)} → ${escapeHTML(item.path)}</small>` : ''}${item.conflicted ? `<small>${t('存在合并冲突')}</small>` : item.staged && item.unstaged ? `<small>${t('暂存后又有修改')}</small>` : ''}</span><div class="git-file-actions"><button data-git-diff="${area}" data-git-file="${escapeHTML(item.path)}">${t('查看差异')}</button>${area === 'staged' ? `<button data-git-unstage="${escapeHTML(item.path)}">${t('取消暂存')}</button>` : ''}</div></div>`).join('') : `<div class="git-empty">${t(area === 'staged' ? '尚未暂存文件' : '工作区没有变更')}</div>`;
  $('#view').innerHTML = `${pageHead('GIT WORKSPACE', t('Git 仓库'), t('查看变更、暂存、提交，再同步到远端。'), `<button id="git-refresh" class="secondary">${t('刷新本机')}</button><button id="git-fetch" class="secondary" ${git.remote ? '' : 'disabled'}>${t('检查远端')}</button><button id="git-pull" class="secondary" ${!git.remote || git.changes.length || !git.upstream || conflicts ? 'disabled' : ''}>${t('拉取更新')}</button><button id="git-push" class="primary" ${!git.remote || !git.branch || !git.hasHead || conflicts ? 'disabled' : ''}>${t(git.upstream ? '推送提交' : '首次推送')}</button>`)}
    <section class="panel git-summary"><div><small>${t('当前分支')}</small><strong>${escapeHTML(git.branch || t('分离的 HEAD'))}</strong></div><div><small>${t('上游分支')}</small><strong>${escapeHTML(git.upstream || t('尚未关联上游'))}</strong></div><div><small>${t('同步状态')}</small><strong>${git.upstream ? t`领先 ${git.ahead} / 落后 ${git.behind}` : t(git.remote ? '首次推送时自动关联 origin' : '请先配置远端 origin')}</strong></div><div><small>${t('远端仓库')}</small><strong>${escapeHTML(git.remote || t('未配置 origin'))}</strong></div></section>
    <section class="workflow-notice" role="status">${state.gitBusy ? escapeHTML(state.gitProgress || t('处理中…')) : state.busy ? t('Hexo 命令正在运行，请稍候') : conflicts ? t('请先在 Git 工具中解决冲突，再提交或同步。') : git.ahead && git.behind ? t('本机与远端已分叉，请在 Git 工具中合并后再同步。') : git.changes.length ? t('拉取前需要先提交工作区变更。') : t('远端计数来自本机缓存，点击检查远端获取最新状态。')}</section>
    ${state.gitFeedback ? `<p class="workflow-feedback ${state.gitFeedbackError ? 'workflow-error' : ''}" role="${state.gitFeedbackError ? 'alert' : 'status'}">${escapeHTML(state.gitFeedback)}</p>` : ''}
    <div class="git-workspace-grid"><section class="panel git-files"><div class="panel-title"><h3>${t('工作区')} <span class="muted">${working.length}</span></h3><label class="git-select-all"><input id="git-select-all" type="checkbox" ${working.length && working.every(item => state.gitSelectedPaths.has(item.path)) ? 'checked' : ''} ${working.length ? '' : 'disabled'}>${t('全选')}</label></div>${rows(working, 'working')}<div class="git-actions"><span id="git-selected-count" class="muted"></span><button id="git-stage" class="secondary">${t('暂存所选文件')}</button></div></section>
    <section class="panel git-files"><div class="panel-title"><h3>${t('已暂存')} <span class="muted">${staged.length}</span></h3></div>${rows(staged, 'staged')}<div class="git-commit"><h3>${t('创建提交')}</h3><p>${t('仅提交上方已暂存的版本，不会自动推送。')}</p><label class="sr-only" for="git-message">${t('提交说明')}</label><div class="git-commit-row"><input id="git-message" placeholder="${t('填写本次提交说明')}" maxlength="300" value="${escapeHTML(state.gitMessage)}"><button id="git-commit" class="primary" ${!staged.length || conflicts ? 'disabled' : ''}>${t('创建提交')}</button></div></div></section></div>
    <section class="panel git-history"><div class="panel-title"><h3>${t('最近提交')}</h3><span class="muted">${t('最近 8 条')}</span></div>${git.commits?.length ? git.commits.map(item => `<div class="git-history-row"><code>${escapeHTML(item.shortHash)}</code><span>${escapeHTML(item.subject)}</span><time>${escapeHTML(new Date(item.timestamp).toLocaleString(HexoI18n.language === 'en' ? 'en-US' : 'zh-CN'))}</time></div>`).join('') : `<p class="muted">${t('还没有提交记录')}</p>`}</section>`;
  const updateSelection = () => {
    const checked = document.querySelectorAll('[data-git-path]:checked').length;
    $('#git-selected-count').textContent = t`已选择 ${checked} 个文件`;
    $('#git-stage').disabled = !checked || state.gitBusy || state.busy;
    $('#git-select-all').checked = Boolean(working.length && checked === working.length);
    $('#git-select-all').indeterminate = checked > 0 && checked < working.length;
  };
  document.querySelectorAll('[data-git-path]').forEach(input => input.onchange = () => { input.checked ? state.gitSelectedPaths.add(input.dataset.gitPath) : state.gitSelectedPaths.delete(input.dataset.gitPath); updateSelection(); });
  $('#git-select-all').onchange = event => { document.querySelectorAll('[data-git-path]').forEach(input => { input.checked = event.target.checked; input.checked ? state.gitSelectedPaths.add(input.dataset.gitPath) : state.gitSelectedPaths.delete(input.dataset.gitPath); }); updateSelection(); };
  updateSelection();
  if (state.gitBusy || state.busy || state.gitLoading) document.querySelectorAll('#view button, #view input').forEach(input => input.disabled = true);
  $('#git-refresh').onclick = loadGit;
  $('#git-fetch').onclick = () => gitSync('fetch');
  $('#git-pull').onclick = () => gitSync('pull');
  $('#git-push').onclick = () => gitSync('push');
  $('#git-stage').onclick = gitStage;
  $('#git-message').oninput = event => { state.gitMessage = event.target.value; };
  $('#git-message').onkeydown = event => { if ((event.ctrlKey || event.metaKey) && event.key === 'Enter' && !$('#git-commit').disabled) { event.preventDefault(); gitCommit(); } };
  $('#git-commit').onclick = gitCommit;
  document.querySelectorAll('[data-git-diff]').forEach(button => button.onclick = () => showGitDiff(button.dataset.gitFile, button.dataset.gitDiff));
  document.querySelectorAll('[data-git-unstage]').forEach(button => button.onclick = () => gitUnstage(button.dataset.gitUnstage));
}
async function loadGit() {
  if (state.gitBusy || state.gitLoading) return;
  const root = state.root, request = state.gitRequest = {};
  state.gitLoading = true;
  if (state.view === 'git') gitPage();
  try { const git = await api('git/status'); if (root !== state.root || state.gitRequest !== request) return; state.git = git; }
  catch (error) { if (state.view === 'git' && root === state.root) { state.gitFeedback = error.message; state.gitFeedbackError = true; if (!state.git) viewError(t('Git 仓库'), error.message, loadGit); } }
  finally { if (state.gitRequest === request) { state.gitLoading = false; if (root === state.root && state.view === 'git' && state.git) render(); } }
}
async function gitAction(action, data, message) {
  if (state.gitBusy || state.gitLoading) return;
  if (state.busy) return toast(t('Hexo 命令正在运行，请稍候'));
  const root = state.root;
  state.gitBusy = true; state.gitFeedback = '';
  state.gitProgress = { stage: t('正在暂存文件…'), unstage: t('正在取消暂存…'), commit: t('正在创建提交…'), fetch: t('正在检查远端…'), pull: t('正在拉取更新…'), push: t('正在推送提交…') }[action];
  if (state.view === 'git') gitPage();
  try {
    const result = await api(`git/${action}`, { method: 'POST', data });
    if (root !== state.root) return;
    state.git = result;
    if (action === 'commit') state.gitMessage = '';
    if (action === 'pull') { state.configFiles = null; state.configScreen = 'list'; state.config = null; state.configBuffer = null; await refreshPosts(); }
    state.gitFeedback = message; state.gitFeedbackError = false; toast(message);
  } catch (error) { if (root === state.root) { state.gitFeedback = error.message; state.gitFeedbackError = true; toast(error.message, 'error'); } }
  finally { state.gitBusy = false; if (root === state.root && state.view === 'git') render(); }
}
async function gitStage() {
  const paths = [...document.querySelectorAll('[data-git-path]:checked')].map(input => input.dataset.gitPath);
  if (!paths.length) return toast(t("请先选择文件"));
  return gitAction('stage', { paths }, t("所选文件已暂存"));
}
async function gitUnstage(path) { return gitAction('unstage', { path }, t("已取消暂存，文件修改仍保留")); }
async function showGitDiff(path, area) {
  modal(`<h2 id="modal-title">${area === 'staged' ? t("暂存差异") : t("工作区差异")}</h2><p>${escapeHTML(path)}</p><pre id="git-diff-content" class="git-diff-content">${t("正在读取差异…")}</pre><div class="actions"><button id="close-diff" class="secondary">${t("关闭")}</button></div>`);
  $('#close-diff').onclick = closeModal;
  const target = $('#git-diff-content');
  try {
    const result = await api('git/diff', { params: { path, area } });
    if (target.isConnected && $('#git-diff-content') === target) {
      const content = result.content + (result.truncated ? t("\n…差异过长，已截断") : '');
      target.innerHTML = content.split('\n').map(line => {
        const style = line.startsWith('+') && !line.startsWith('+++') ? 'diff-add' : line.startsWith('-') && !line.startsWith('---') ? 'diff-remove' : line.startsWith('@@') ? 'diff-hunk' : '';
        return `<span class="${style}">${escapeHTML(line)}</span>`;
      }).join('\n');
    }
  } catch (error) { if (target.isConnected && $('#git-diff-content') === target) target.textContent = error.message; }
}
async function gitCommit() {
  const message = $('#git-message').value.trim();
  if (!message) { toast(t("请填写提交说明")); $('#git-message').focus(); return; }
  return gitAction('commit', { message }, t("提交已创建，可以推送到远端"));
}
async function gitSync(action) {
  return gitAction(action, undefined, { fetch: t("远端状态已更新"), pull: t("已拉取远端更新"), push: t("提交已推送到远端") }[action]);
}
function render() { if (state.view !== 'deploy') clearTimeout(state.commandClock); if (!$('#auth-screen').classList.contains('hidden')) return; updateShell(); if (!state.root) return onboarding(); $('#setup-blog-screen').classList.add('hidden'); $('#setup-blog-screen').replaceChildren(); $('#app').classList.remove('hidden'); ({ dashboard, posts: postsPage, pages: pagesPage, editor: editorPage, config: configPage, git: gitPage, deploy: deployPage })[state.view](); DisplayPreferences.place(); }
function connectionForm() {
  return `<div class="connection-choices" role="group" aria-label="${t("博客来源")}"><button type="button" data-connect-mode="local" class="active" aria-pressed="true">${icon("folder")}<span><strong>${t("本机目录")}</strong><small>${t("管理已有的 Hexo 项目")}</small></span></button><button type="button" data-connect-mode="remote" aria-pressed="false">${icon("git")}<span><strong>GitHub / GitLab</strong><small>${t("使用仓库地址与 Token")}</small></span></button></div>
    <div id="local-fields" class="connection-fields"><p>${t("输入包含")} <code>_config.yml</code> ${t("与")} <code>source/_posts</code> ${t("的项目目录。")}</p><label for="root-input">${t("Hexo 项目目录")}</label><input id="root-input" placeholder="${t("/Users/name/blog 或 C:\\Users\\name\\blog")}"><div class="connect-actions"><button id="connect-project" class="primary">${t("连接本机项目")}</button><button id="browse-project" class="secondary hidden">${t("浏览目录…")}</button></div></div>
    <div id="remote-fields" class="connection-fields hidden"><p>${t(state.cloud ? "通过仓库 API 管理内容，保存后直接提交到所选分支。" : "用 HTTPS 仓库地址和 Token 连接，项目会克隆到本机工作目录。")}</p><div class="connection-grid"><div><label for="remote-provider">${t("服务商")}</label><select id="remote-provider"><option value="github">GitHub</option><option value="gitlab">GitLab</option></select></div><div><label for="remote-repo">${t("仓库")}</label><input id="remote-repo" placeholder="${t("username/repo 或 HTTPS 地址")}" autocomplete="off"></div><div class="full"><label for="remote-token">${t("访问 Token")}</label><input id="remote-token" type="password" placeholder="${t("有仓库读写权限的 Token")}" autocomplete="off"></div><div class="full"><details class="advanced-options"><summary>${t("更多选项 · 分支与博客路径")}</summary><div><label for="remote-branch">${t("项目分支")}</label><input id="remote-branch" placeholder="${t("留空使用默认分支")}" autocomplete="off"></div><div class="full"><label for="remote-path">${t("博客路径")}</label><input id="remote-path" placeholder="${t("留空为仓库根目录；例如 blog")}" autocomplete="off"></div></details></div></div><button id="connect-remote" class="primary">${t("连接远端仓库")}</button><p class="secret-note">${t(state.cloud ? "Token 加密保存在云端数据库中。" : "Token 保存在本机设置文件中，不写入 Git 远端地址。")}</p></div><p id="connection-error" class="form-error hidden" role="alert"></p>`;
}
function bindConnectionForm() {
  document.querySelectorAll('[data-connect-mode]').forEach(button => button.onclick = () => {
    if (state.connecting) return;
    $('#connection-error').classList.add('hidden');
    const remote = button.dataset.connectMode === 'remote';
    document.querySelectorAll('[data-connect-mode]').forEach(tab => { tab.classList.toggle('active', tab === button); tab.setAttribute('aria-pressed', String(tab === button)); });
    $('#local-fields').classList.toggle('hidden', remote);
    $('#remote-fields').classList.toggle('hidden', !remote);
  });
  if (state.cloud) {
    document.querySelector('[data-connect-mode="remote"]').click();
    document.querySelector('.connection-choices').classList.add('hidden');
  }
  $('#connect-project').onclick = connectProject;
  $('#connect-remote').onclick = connectRemote;
  $('#root-input').onkeydown = event => { if (event.key === 'Enter') connectProject(); };
  if (window.hexoStudio) { $('#browse-project').classList.remove('hidden'); $('#browse-project').onclick = chooseDirectory; }
}
function onboarding() {
  $('#app').classList.add('hidden');
  $('#setup-blog-screen').classList.remove('hidden');
  $('#setup-blog-screen').innerHTML = `<section class="auth-card setup-blog-card"><div class="setup-progress" data-step="3" role="progressbar" aria-valuemin="1" aria-valuemax="${state.cloud ? 2 : 3}" aria-valuenow="${state.cloud ? 2 : 3}" aria-label="${t("初始化进度")}"><div class="setup-progress-caption"><span>${t("首次设置")}</span><span>${state.cloud ? "2 / 2" : "3 / 3"}</span></div><div class="setup-progress-track" aria-hidden="true"><span></span></div></div><div class="auth-heading"><div class="auth-brand" aria-hidden="true">H</div><div><div class="eyebrow" data-brand-name>HEXOSTUDIO</div><h1>${t("连接你的博客")}</h1></div></div><p>${t("管理员已就绪，连接博客后即可开始管理。")}</p>${connectionForm()}<button id="setup-logout" class="setup-exit">${t("退出登录")}</button></section>`;
  bindConnectionForm();
  DisplayPreferences.place();
  $('#setup-logout').onclick = () => { if (!state.connecting) $('#logout').click(); };
}
function connectionError(message) {
  const error = $('#connection-error');
  if (error) { error.textContent = message; error.classList.remove('hidden'); } else toast(message, 'error');
}
async function connectBlog(remote) {
  if (state.connecting) return;
  if (state.cloud && !remote) return;
  if (state.busy || state.gitBusy) return toast(t("当前操作完成后才能切换项目"));
  if (!canLeaveEditor() || !canLeaveConfig()) return;
  const button = $(remote ? '#connect-remote' : '#connect-project');
  const data = remote ? { provider: $('#remote-provider').value, repository: $('#remote-repo').value.trim(), token: $('#remote-token').value.trim(), branch: $('#remote-branch').value.trim(), blogPath: $('#remote-path').value.trim() } : { path: $('#root-input').value.trim() };
  if (remote ? !data.repository || !data.token : !data.path) {
    connectionError(remote ? t("请填写仓库地址和访问 Token。") : t("请先填写 Hexo 项目目录。")); return;
  }
  $('#connection-error').classList.add('hidden');
  state.contentRequest = null;
  state.connecting = true;
  const original = button.textContent;
  const controls = [...document.querySelectorAll('.connection-fields input,.connection-fields select,.connection-fields button,[data-connect-mode]')];
  controls.forEach(control => control.disabled = true); button.textContent = remote ? t("正在连接仓库…") : t("正在连接…");
  try {
    const result = await api(remote ? 'remote/connect' : 'project', { method: 'POST', data });
    state.root = result.root; state.site = result.site; state.connection = result.connection || { type: 'local' };
    state.gitSelectedPaths = new Set(); state.gitFeedback = ''; state.gitLoading = false; state.gitRequest = null; state.commandTask = null; state.commandInfo = null; state.commandError = ''; state.commandRequest = null; clearTimeout(state.commandPoll);
    state.git = null; state.configFiles = null; state.configScreen = 'list'; state.configListPrefs = null; state.config = null; state.configBuffer = null; state.configDirty = false; state.configSaveError = false;
    state.current = null; state.editorDirty = false; state.contentKind = 'post'; state.lists = {};
    state.posts = []; state.drafts = []; state.pages = []; state.commandLog = '';
    let refreshError;
    try { await refreshPosts(); } catch (error) { refreshError = error; }
    state.connecting = false; closeModal(); state.view = 'dashboard'; render();
    toast(refreshError ? t`项目已连接，内容刷新失败：${refreshError.message}。请在列表中重试刷新。` : t("博客已连接，可以开始创作了"), refreshError ? 'error' : 'success');
  } catch (error) { connectionError(error.message); }
  finally { state.connecting = false; controls.forEach(control => { if (control.isConnected) control.disabled = false; }); if (button.isConnected) button.textContent = original; }
}
async function connectProject() { return connectBlog(false); }
async function connectRemote() { return connectBlog(true); }
function showProjectModal() {
  if (state.busy || state.gitBusy) return toast(t("当前操作完成后才能切换项目"));
  modal(`<h2 id="modal-title">${t("切换 Hexo 项目")}</h2>${connectionForm()}<div class="actions"><button class="secondary" id="cancel-modal">${t("取消")}</button></div>`);
  bindConnectionForm(); $('#cancel-modal').onclick = closeModal;
}
async function chooseDirectory() { const selected = await window.hexoStudio?.selectDirectory(); if (selected && $('#root-input')) $('#root-input').value = selected; }
function localDateTime() { const now = new Date(); return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')} ${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}:${String(now.getSeconds()).padStart(2, '0')}`; }
function showNewPost(kind = 'post') { if (state.gitBusy) return toast(t("Git 操作正在进行，请稍候")); if (!state.root || (state.view === 'editor' && !canLeaveEditor()) || (state.view === 'config' && !canLeaveConfig())) return; state.newKind = ['post', 'draft', 'page'].includes(kind) ? kind : 'post'; const label = state.newKind === 'draft' ? t("草稿") : state.newKind === 'page' ? t("页面") : t("文章"); const folder = state.newKind === 'draft' ? 'source/_drafts' : state.newKind === 'page' ? t("source/页面路径/index.md") : 'source/_posts'; modal(`<h2 id="modal-title">${t`新建${label}`}</h2><p>${t`给${label}取个名字，将在 ${folder} 中创建 Markdown 文件。`}</p><label for="new-title">${t`${label}标题`}</label><input id="new-title" placeholder="${t`写下${label}标题`}"><div class="actions"><button class="secondary" id="cancel-modal">${t("取消")}</button><button class="primary" id="create-post">${t("创建并编辑")}</button></div>`); $('#new-title').focus(); $('#cancel-modal').onclick = closeModal; $('#create-post').onclick = createPost; $('#new-title').onkeydown = event => { if (event.key === 'Enter') createPost(); }; }
async function createPost() {
  if (state.modalBusy) return;
  const title = $('#new-title').value.trim();
  if (!title) { toast(t("请填写标题")); $('#new-title').focus(); return; }
  const kind = state.newKind;
  const result = await modalAction($('#create-post'), async () => {
    const post = await api('posts', { method: 'POST', data: { title, localDate: localDateTime(), kind } });
    try { await refreshPosts(); } catch (error) { toast(t`内容已创建，列表刷新失败：${error.message}`, 'error'); }
    return post;
  }, t("正在创建…"));
  if (!result.ok) return;
  closeModal();
  await openPost(result.value.path, kind, true);
}
async function refreshPosts() {
  const root = state.root;
  const request = state.listRequest = Symbol();
  const lists = state.cloud ? await api('content-lists') : await Promise.all([
    api('posts'), api('posts', { params: { kind: 'draft' } }), api('posts', { params: { kind: 'page' } })
  ]).then(([posts, drafts, pages]) => ({ posts: posts.posts, drafts: drafts.posts, pages: pages.posts }));
  if (root !== state.root || request !== state.listRequest) return;
  state.posts = lists.posts;
  state.drafts = lists.drafts;
  state.pages = lists.pages;
}
async function openPost(path, kind = 'post', skipGuard = false) {
  if (!skipGuard && ((state.view === 'editor' && !canLeaveEditor()) || (state.view === 'config' && !canLeaveConfig()))) return;
  const request = state.contentRequest = {};
  const root = state.root, view = state.view, dialogVersion = state.dialogVersion;
  const buffer = state.editorBuffer, metadata = JSON.stringify(state.metadataValues), configBuffer = state.configBuffer;
  const active = () => state.contentRequest === request && state.root === root && state.view === view && state.dialogVersion === dialogVersion;
  try {
    const post = await api('post', { params: { path, kind } });
    if (!active()) return;
    // The previous editor stays usable while the request is in flight.
    if (state.saving || state.configSaving || state.uploading || buffer !== state.editorBuffer || metadata !== JSON.stringify(state.metadataValues) || configBuffer !== state.configBuffer) {
      toast(t("编辑内容已变化，请重新打开目标文章")); return;
    }
    state.configDirty = false; state.configBuffer = state.config?.content; state.configSaveError = false;
    state.current = post;
    if (kind !== 'page') state.contentKind = kind;
    state.editorBuffer = post.content;
    state.editorSelection = { start: post.content.length, end: post.content.length };
    state.editorBaseModified = post.modified;
    state.metadataBase = metadataValues(post.meta);
    state.metadataValues = { ...state.metadataBase };
    state.editorDirty = false;
    state.view = 'editor'; render();
    const draft = readDraft(path, kind);
    if (typeof draft?.content === 'string' && (draft.content !== post.content || (draft.metadataValues && JSON.stringify(draft.metadataValues) !== JSON.stringify(state.metadataBase)))) {
      const stale = draft.modified !== post.modified;
      modal(`<h2 id="modal-title">${t("发现未保存草稿")}</h2><p>${t("这篇文章在本机留有未保存内容。")}${stale ? t("磁盘文件后来发生了变化；恢复后保存时会先提示冲突。") : t("可以继续编辑草稿，或使用磁盘上的版本。")}</p><div class="actions"><button class="secondary" id="discard-draft">${t("使用磁盘版本")}</button><button class="primary" id="restore-draft">${t("恢复草稿")}</button></div>`);
      $('#discard-draft').onclick = () => { clearDraft(path, kind); closeModal(); };
      $('#restore-draft').onclick = () => { state.editorBuffer = draft.content; state.editorBaseModified = draft.modified; state.metadataValues = { ...state.metadataBase, ...(draft.metadataValues || {}) }; state.editorDirty = true; editorPage(); closeModal(); };
    }
  } catch (error) { if (active()) toast(error.message, 'error'); }
  finally { if (state.contentRequest === request) state.contentRequest = null; }
}
function reviewSaveConflict(kind) {
  const root = state.root;
  if (kind === 'config') {
    const config = state.config, mine = $('#config-editor').value;
    return SaveConflicts.open({
      label: config.scope, base: config.content, mine: async () => mine,
      current: () => state.root === root && state.view === 'config' && state.config === config && $('#config-editor')?.value === mine,
      read: () => api('config', { params: { scope: config.scope } }),
      prepare: async content => ({ content }),
      apply(latest, merged) {
        state.config = latest; state.configBuffer = merged.content; state.configDirty = merged.content !== latest.content;
        state.configSaveError = false; state.configErrorMessage = ''; configPage();
      }
    });
  }
  const post = state.current, mine = $('#editor').value;
  const values = JSON.stringify(state.metadataValues), edits = metadataEdits();
  return SaveConflicts.open({
    label: post.path, base: post.content,
    mine: async () => (await api('article-fields', { method: 'POST', data: { content: mine, metadata: edits, metadataOnly: true } })).content,
    current: () => state.root === root && state.view === 'editor' && state.current === post && $('#editor')?.value === mine && JSON.stringify(state.metadataValues) === values,
    read: () => api('post', { params: { path: post.path, kind: post.kind } }),
    prepare: content => api('article-fields', { method: 'POST', data: { content, metadataOnly: true } }),
    apply(latest, merged) {
      state.current = latest; state.editorBuffer = merged.content; state.editorBaseModified = latest.modified;
      state.metadataBase = metadataValues(merged.meta); state.metadataValues = { ...state.metadataBase };
      state.editorDirty = merged.content !== latest.content; state.editorSelection = { start: 0, end: 0 };
      editorPage(); if (state.editorDirty) saveDraft(); else clearDraft(post.path, post.kind);
    }
  });
}
async function savePost() {
  if (!state.current || state.saving) return false;
  if (state.uploading) { toast(t("图片正在上传，完成后再保存")); return false; }
  const editor = $('#editor');
  const content = editor.value;
  const scroll = editor.scrollTop;
  const cursor = editor.selectionStart;
  const previewActive = document.querySelector('[data-editor-tab="preview"]')?.classList.contains('active');
  const metadata = metadataEdits();
  state.saving = true;
  editor.readOnly = true;
  $('#save-post').disabled = true;
  document.querySelectorAll('[data-meta]').forEach(input => input.disabled = true);
  try {
    const updated = await api('post', { method: 'PUT', params: { path: state.current.path, kind: state.current.kind }, data: { content, modified: state.editorBaseModified, metadata } });
    state.current = updated;
    state.editorBuffer = updated.content;
    state.editorBaseModified = updated.modified;
    state.metadataBase = metadataValues(updated.meta);
    state.metadataValues = { ...state.metadataBase };
    state.editorDirty = false;
    clearDraft(updated.path, updated.kind);
    let refreshError = null;
    try { await refreshPosts(); } catch (error) { refreshError = error; }
    editorPage();
    $('#editor').scrollTop = scroll;
    $('#editor').setSelectionRange(Math.min(cursor, updated.content.length), Math.min(cursor, updated.content.length));
    if (previewActive) document.querySelector('[data-editor-tab="preview"]').click();
    toast(refreshError ? t`已保存，列表刷新失败：${refreshError.message}` : updated.kind === 'draft' ? t("草稿已保存") : updated.kind === 'page' ? t("页面已保存") : t("文章已保存"));
    return true;
  } catch (error) { saveDraft(); toast(error.message, 'error'); if (error.status === 409) void reviewSaveConflict('post'); return false; }
  finally { state.saving = false; if ($('#editor') === editor) { editor.readOnly = false; $('#save-post').disabled = false; document.querySelectorAll('[data-meta]').forEach(input => input.disabled = false); } }
}
async function requestPublish(path) {
  if (state.saving) return toast(t("文章正在保存，请稍候"));
  if (state.view === 'editor' && state.current?.kind === 'draft' && state.current.path === path && state.editorDirty) {
    if (!await savePost()) return;
  }
  const draft = state.drafts.find(item => item.path === path);
  if (!draft) return toast(t("草稿不存在，请刷新列表"));
  modal(`<h2 id="modal-title">${t("发布草稿？")}</h2><p>${t("将")} <strong>${escapeHTML(draft.title)}</strong> ${t(state.cloud ? "移入 source/_posts 并提交到远端分支。博客是否更新取决于仓库的自动部署配置。" : "移入 source/_posts。发布后可继续编辑，再到「构建与部署」生成静态站点。")}</p><div class="actions"><button class="secondary" id="cancel-modal">${t("取消")}</button><button class="primary" id="confirm-publish">${t("发布为文章")}</button></div>`);
  $('#cancel-modal').onclick = closeModal;
  $('#confirm-publish').onclick = async () => {
    const outcome = await modalAction($('#confirm-publish'), async () => {
      const result = await api('publish', { method: 'POST', data: { path, modified: draft.modified, localDate: localDateTime() } });
      clearDraft(path, 'draft');
      let refreshError;
      state.drafts = state.drafts.filter(item => item.path !== path);
      try { await refreshPosts(); } catch (error) { refreshError = error; }
      return { result, refreshError };
    }, t("正在发布…"));
    if (!outcome.ok) return;
    const { result, refreshError } = outcome.value;
    closeModal();
    state.current = null; state.editorDirty = false; state.contentKind = 'post'; state.view = 'posts';
    render();
    toast(refreshError ? t`草稿已发布，列表刷新失败：${refreshError.message}` : t`草稿已发布：${result.path}`, refreshError ? 'error' : 'success');
  };
}
function confirmDelete(path, kind = 'post') {
  const label = kind === 'draft' ? t("草稿") : kind === 'page' ? t("页面") : t("文章");
  modal(`<h2 id="modal-title">${t("删除")}${label}？</h2><p>${t("这会从 Hexo 源码目录删除")} <strong>${escapeHTML(path)}</strong>${t("。此操作无法在后台撤销。")}</p><div class="actions"><button class="secondary" id="cancel-modal">${t("取消")}</button><button class="secondary danger" id="confirm-delete">${t("删除")}${label}</button></div>`);
  $('#cancel-modal').onclick = closeModal;
  $('#confirm-delete').onclick = async () => {
    const outcome = await modalAction($('#confirm-delete'), async () => {
      await api('post', { method: 'DELETE', params: { path, kind, ...(state.cloud ? { modified: state[kind === 'draft' ? 'drafts' : kind === 'page' ? 'pages' : 'posts'].find(item => item.path === path)?.modified || '' } : {}) } });
      clearDraft(path, kind);
      const key = kind === 'draft' ? 'drafts' : kind === 'page' ? 'pages' : 'posts';
      state[key] = state[key].filter(item => item.path !== path);
      let refreshError;
      try { await refreshPosts(); } catch (error) { refreshError = error; }
      return refreshError;
    }, t("正在删除…"));
    if (!outcome.ok) return;
    closeModal(); render();
    const refreshError = outcome.value;
    toast(refreshError ? t`${label}已删除，列表刷新失败：${refreshError.message}` : t`${label}已删除`, refreshError ? 'error' : 'success');
  };
}
function updateConfigStatus() {
  const status = $('#config-status');
  if (status) status.textContent = state.configSaving ? t("正在保存…") : state.configSaveError ? t("保存失败，修改仍保留") : state.configDirty ? t("未保存更改") : t("所有更改已保存");
  const button = $('#save-config');
  if (button) {
    button.textContent = state.configSaving ? t("正在保存…") : t("保存配置");
    button.disabled = Boolean(state.configSaving || !state.configDirty);
  }
  const back = $('#back-configs');
  if (back) back.disabled = Boolean(state.configSaving);
  const error = $('#config-error');
  if (error) { error.textContent = t(state.configErrorMessage || ''); error.hidden = !state.configSaveError; }
}
function canLeaveConfig() {
  if (state.configSaving) { toast(t("配置正在保存，请稍候")); return false; }
  return !state.configDirty || window.confirm(t("配置还有未保存的改动，确定放弃吗？"));
}
async function loadConfigs() {
  if (state.view === 'config' && !canLeaveConfig()) return false;
  const request = state.contentRequest = {}, root = state.root;
  const active = () => state.contentRequest === request && state.root === root && state.view === 'config';
  state.view = 'config'; updateShell();
  $('#view').innerHTML = pageHead('SITE SETTINGS', t("站点配置"), t("正在读取配置列表…"));
  try {
    const result = await api('configs');
    if (!active()) return false;
    state.configFiles = result.files; state.configScreen = 'list'; state.config = null;
    state.configBuffer = null; state.configDirty = false; state.configSaveError = false; state.configErrorMessage = '';
    render(); return true;
  } catch (error) {
    if (active()) {
      if (state.config || state.configFiles) { render(); toast(error.message, 'error'); }
      else viewError(t("站点配置"), error.message, loadConfigs);
    }
    return false;
  } finally { if (state.contentRequest === request) state.contentRequest = null; }
}
async function loadConfig(scope = 'site') {
  if (state.view === 'config' && !canLeaveConfig()) return false;
  const request = state.contentRequest = {};
  const root = state.root;
  const active = () => state.contentRequest === request && root === state.root && state.view === 'config';
  state.view = 'config'; updateShell();
  $('#view').innerHTML = `${pageHead('SITE SETTINGS', t("站点配置"), t("正在读取配置…"))}`;
  try {
    const config = await api('config', { params: { scope } });
    if (!active()) return false;
    state.configScreen = 'editor'; state.config = config; state.configBuffer = config.content; state.configDirty = false; state.configSaveError = false; state.configErrorMessage = "";
    render(); return true;
  } catch (error) {
    if (active()) {
      // Keep the previous buffer until its replacement has loaded successfully.
      if (state.config || state.configFiles) { render(); toast(error.message, 'error'); }
      else viewError(t("站点配置"), error.message, () => loadConfig(scope));
    }
    return false;
  } finally { if (state.contentRequest === request) state.contentRequest = null; }
}
async function saveConfig() {
  if (state.configSaving) return;
  const button = $('#save-config'); const editor = $('#config-editor');
  if (!editor || !state.config) return;
  const config = state.config; const content = editor.value;
  if (content === config.content) return;
  state.configErrorMessage = "";
  state.configSaving = true; state.configSaveError = false; button.disabled = true; editor.readOnly = true;
  $('#reload-config').disabled = true; updateConfigStatus();
  button.textContent = t("正在保存…");
  try {
    const result = await api('config', { method: 'PUT', data: { scope: config.scope, content, modified: config.modified } });
    config.content = content; config.modified = result.modified;
    state.configBuffer = content; state.configDirty = false;
    toast(t("配置已保存"));
  } catch (error) { state.configSaveError = true; state.configErrorMessage = error.message; toast(error.message, 'error'); if (error.status === 409) void reviewSaveConflict('config'); }
  finally {
    state.configSaving = false;
    if (button.isConnected) { button.disabled = false; editor.readOnly = false; $('#reload-config').disabled = false; updateConfigStatus(); }
  }
}
function appendCommandLog(text) {
  state.commandLog = ((state.commandLog || '') + text).slice(-200000);
  const terminal = $('#terminal');
  if (terminal) { terminal.textContent = state.commandLog; terminal.scrollTop = terminal.scrollHeight; }
}
async function runCommand(action, confirmed = false) {
  if (state.busy) return toast(t("已有命令正在运行"));
  if (state.gitBusy) return toast(t("Git 操作正在进行，请稍候"));
  if (['deploy', 'generate-deploy'].includes(action) && confirmed !== true) {
    if (!modal(`<h2 id="modal-title">${t(action === 'generate-deploy' ? '生成并部署' : '仅部署现有文件')}</h2><p>${t(action === 'generate-deploy' ? '将先生成最新站点，再按当前 Hexo 配置部署，确定继续？' : '将部署现有生成文件，不会重新生成，确定继续？')}</p><div class="actions"><button id="command-confirm-cancel" class="secondary">${t('取消')}</button><button id="command-confirm-run" class="primary">${t('开始执行')}</button></div>`)) return;
    $('#command-confirm-cancel').onclick = closeModal;
    $('#command-confirm-run').onclick = () => { closeModal(); runCommand(action, true); };
    return;
  }
  state.busy = true; state.commandStreaming = true; state.commandTask = null; state.commandError = ''; state.commandLog = `$ hexo ${action}\n`; deployPage();
  let exitCode = null;
  try {
    const response = await fetch('/api/command', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': state.csrf || '' }, body: JSON.stringify({ action }) });
    if (!response.ok) { const result = await response.json(); if (response.status === 401) { state.csrf = null; showAuth(true); } throw new Error(result.error || t("命令运行失败")); }
    const reader = response.body.getReader(); const decoder = new TextDecoder(); let pending = '';
    const consume = line => {
      if (!line.trim()) return;
      const item = JSON.parse(line);
      if (item.type === 'task') { state.commandTask = item.task; state.commandLog = item.task.log || ''; if (state.view === 'deploy') deployPage(); }
      else if (item.type === 'step') { if (state.commandTask) state.commandTask.step = item.step; if (state.view === 'deploy') updateCommandStatus(); }
      else if (item.type === 'exit') { exitCode = item.code; if (state.commandTask) Object.assign(state.commandTask, { status: item.status || (item.code === 0 ? 'succeeded' : 'failed'), code: item.code, finishedAt: Date.now() }); appendCommandLog(t`\n进程结束，退出码 ${item.code}\n`); }
      else appendCommandLog(item.text || '');
    };
    while (true) {
      const { value, done } = await reader.read();
      pending += done ? decoder.decode() : decoder.decode(value, { stream: true });
      const lines = pending.split('\n'); pending = lines.pop(); lines.forEach(consume);
      if (done) { if (pending) consume(pending); break; }
    }
    if (exitCode === null) throw new Error(t("连接已中断，未收到命令完成结果，请检查日志"));
    if (state.commandTask?.status === 'cancelled') toast(t('任务已停止'));
    else toast(exitCode === 0 ? t("Hexo 命令执行完成") : t`命令未成功，退出码 ${exitCode}，请查看日志`, exitCode === 0 ? 'success' : 'error');
  } catch (error) { appendCommandLog(t`\n错误：${error.message}\n`); toast(error.message, 'error'); }
  finally { state.commandStreaming = false; state.busy = false; if (state.view === 'deploy' && $('#terminal')) deployPage(); await loadDeploy(); }
}
async function navigate(view) {
  if (state.gitBusy) { toast(t("Git 操作正在进行，请稍候")); return; }
  if (view === state.view && !state.contentRequest && (view !== 'config' || (state.configScreen === 'list' && state.configFiles))) return;
  if (state.view === 'editor' && view !== 'editor') { if (!canLeaveEditor()) return; state.editorDirty = false; }
  if (state.view === 'config' && view !== 'config' && !canLeaveConfig()) return;
  state.contentRequest = null;
  if (state.view === 'config' && view !== 'config') { state.configDirty = false; state.configBuffer = state.config?.content; state.configSaveError = false; }
  if (view === 'config') return loadConfigs();
  state.view = view;
  if (view === 'git') { render(); return loadGit(); }
  if (view === 'deploy' && !state.cloud) { render(); return loadDeploy(); }
  render();
}
document.addEventListener('click', event => { const view = event.target.closest('[data-view]'); if (view) navigate(view.dataset.view); const open = event.target.closest('[data-open]'); if (open) openPost(open.dataset.open, open.dataset.kind || 'post'); const deletion = event.target.closest('[data-delete]'); if (deletion) confirmDelete(deletion.dataset.delete, deletion.dataset.kind || 'post'); const publish = event.target.closest('[data-publish]'); if (publish) requestPublish(publish.dataset.publish); });
$('#change-project').onclick = showProjectModal;
$('#brand-settings').onclick = () => BrandUI.open();
const releaseHome = 'https://github.com/Morainet/HexoStudio/releases';
const loadedBuild = $('meta[name="hexostudio-build"]')?.content;
function syncUpdateNotice() {
  const refresh = state.mode !== 'desktop' && Boolean(state.webUpdateAvailable);
  $('#web-update-notice').classList.toggle('hidden', !refresh);
  const badge = $('#update-badge');
  const label = refresh ? '可刷新' : '有新版';
  badge.dataset.i18n = label; badge.textContent = t(label);
  badge.classList.toggle('hidden', !refresh && state.updateInfo?.status !== 'available');
}
async function checkDeployment() {
  if (!['web', 'cloud'].includes(state.mode) || !/^[a-f0-9]{64}$/.test(loadedBuild || '')) return;
  if (state.deploymentRequest) return state.deploymentRequest;
  state.deploymentRequest = (async () => {
    try {
      const info = await api('version');
      if (!/^[a-f0-9]{64}$/.test(info.buildId || '')) return;
      state.deployedVersion = info.version;
      state.webUpdateAvailable = info.buildId !== loadedBuild;
      syncUpdateNotice();
    } catch { /* A failed probe must not dismiss an already known update. */ }
  })().finally(() => { state.deploymentRequest = null; state.deploymentCheckedAt = Date.now(); });
  return state.deploymentRequest;
}
function refreshUpdatedWebsite() {
  if (state.mode === 'desktop' || !state.webUpdateAvailable) return;
  if (state.busy || state.gitBusy || state.connecting || state.modalBusy || state.saving || state.uploading) return toast(t("请等待当前操作完成后刷新"), 'error');
  if (!canLeaveEditor() || !canLeaveConfig()) return;
  window.location.reload();
}
$('#web-update-reload').onclick = refreshUpdatedWebsite;
async function checkForUpdates() {
  if (state.updateRequest) return state.updateRequest;
  state.updateRequest = (async () => {
    const deployment = checkDeployment();
    try { state.updateInfo = await api('updates'); }
    catch { state.updateInfo = { currentVersion: state.updateInfo?.currentVersion, status: 'unavailable' }; }
    await deployment;
    syncUpdateNotice();
    return state.updateInfo;
  })().finally(() => { state.updateRequest = null; });
  return state.updateRequest;
}
function paintUpdateStatus() {
  const info = state.updateInfo || {};
  const desktop = state.mode === 'desktop';
  const labels = { available: desktop ? '应用有新版本可安装' : '网站服务有新版可部署', current: desktop ? '当前应用没有更新的正式版' : '当前部署没有更新的正式版', 'no-release': '尚未发布正式版本', unavailable: '暂时无法检查更新，请稍后重试', disabled: '正式版本检查已关闭' };
  $('#update-status').textContent = t(labels[info.status] || '正在检查更新…');
  $('#update-status').dataset.tone = info.status || 'checking';
  const current = desktop ? info.currentVersion : state.deployedVersion || info.currentVersion;
  $('#update-current').textContent = current ? `v${current}` : '—';
  $('#update-web-ready').classList.toggle('hidden', desktop || !state.webUpdateAvailable);
  $('#update-latest').textContent = info.latestVersion ? `v${info.latestVersion}` : '—';
  const checked = info.checkedAt && new Date(info.checkedAt);
  $('#update-checked').textContent = checked && Number.isFinite(checked.getTime()) ? checked.toLocaleString(HexoI18n.language === 'en' ? 'en-US' : 'zh-CN') : '—';
  $('#update-release').innerHTML = t(desktop && info.status === 'available' ? '下载新版' : '查看发布记录') + icon('arrow');
  const home = /^https:\/\/github\.com\/[a-zA-Z0-9-]+\/[a-zA-Z0-9_.-]+\/releases$/.test(info.releasesUrl || '') ? info.releasesUrl : releaseHome;
  $('#update-release').classList.toggle('hidden', info.status === 'disabled');
  $('#update-release').href = home;
  // The server preserves tags with or without a v prefix; restrict links to this repository.
  if (info.releaseUrl?.startsWith(`${home}/tag/`)) $('#update-release').href = info.releaseUrl;
}
$('#version-updates').onclick = async () => {
  const desktop = state.mode === 'desktop';
  const guidance = desktop
    ? '下载对应系统的安装包，退出应用后安装新版。'
    : state.cloud
      ? '将部署项目更新至新版源码，再在 Vercel、Netlify 或服务器重新部署。'
      : '源码运行请更新代码并重启；npm 安装请按发布说明升级软件包。';
  if (!modal(`<div class="eyebrow" data-brand-name>HEXOSTUDIO</div><h2 id="modal-title">${t(desktop ? "应用更新" : "网站更新")}</h2><div id="update-web-ready" class="update-status hidden"><p>${t("网站已更新，刷新后即可使用。")}</p><button id="update-refresh" class="primary small">${t("刷新页面")}</button></div><div id="update-status" class="update-status" role="status"></div><dl class="update-details"><div><dt>${t(desktop ? "已安装版本" : "当前部署版本")}</dt><dd id="update-current"></dd></div><div><dt>${t("最新正式版")}</dt><dd id="update-latest"></dd></div><div><dt>${t("检查时间")}</dt><dd id="update-checked"></dd></div></dl><p>${t(guidance)}</p><div class="actions update-actions"><button id="update-check" class="secondary">${t("检查更新")}</button><a id="update-release" href="${releaseHome}" target="_blank" rel="noopener noreferrer">${t("查看发布记录")}${icon('arrow')}</a></div><p class="update-note">${t(desktop ? "仅检查 GitHub 正式发布；结果缓存 1 分钟。更新前请备份配置。" : "网页更新由当前服务器检测；正式版本来自 GitHub，结果缓存 1 分钟。")}</p>`)) return;
  const dialog = state.dialogVersion;
  const refresh = async () => {
    const button = $('#update-check');
    const restoreFocus = document.activeElement === button;
    button.disabled = true; button.textContent = t("正在检查更新…");
    await checkForUpdates();
    if (dialog !== state.dialogVersion) return;
    paintUpdateStatus();
    button.disabled = false; button.textContent = t("检查更新");
    if (restoreFocus) button.focus();
  };
  $('#update-check').onclick = refresh;
  $('#update-refresh').onclick = refreshUpdatedWebsite;
  paintUpdateStatus();
  $('#update-check').focus();
  await refresh();
};

function storageFields(type, prefix) {
  const fields = $(`#${prefix}-storage-fields`);
  fields.replaceChildren();
  const add = (label, id, placeholder, required = true, target = fields) => {
    const row = document.createElement('label');
    const caption = document.createElement('span');
    caption.dataset.i18n = label; caption.textContent = t(label); row.append(caption);
    const input = document.createElement('input');
    input.id = `${prefix}-${id}`;
    input.placeholder = t(placeholder);
    input.dataset.i18nPlaceholder = placeholder;
    input.required = required;
    input.autocomplete = 'off';
    row.append(input);
    target.append(row);
  };
  if (type === 'postgres') add("PostgreSQL 连接地址", 'storage-url', 'postgresql://user:password@host:5432/database');
  if (type === 'mysql') add("MySQL 连接地址", 'storage-url', 'mysql://user:password@host:3306/database');
  if (type === 'mongodb') {
    add("MongoDB 连接地址", 'storage-url', 'mongodb+srv://user:password@cluster.mongodb.net/hexostudio');
    add("数据库名称（地址中已包含可留空）", 'storage-database', "例如 hexostudio", false);
  }
  if (['postgres', 'mysql', 'mongodb'].includes(type)) {
    const advanced = document.createElement('details'); advanced.className = 'database-advanced';
    const summary = document.createElement('summary'); summary.dataset.i18n = '代理设置（可选）'; summary.textContent = t('代理设置（可选）'); advanced.append(summary);
    add('SOCKS5 代理地址', 'storage-proxy', 'socks5://127.0.0.1:端口', false, advanced);
    const help = document.createElement('p');
    help.dataset.i18n = '留空使用统一网络设置。可填写数据库专用 SOCKS5 代理；数据库 IP 访问列表需允许实际出口 IP。';
    help.textContent = t(help.dataset.i18n); advanced.append(help); fields.append(advanced);
  }
}
function storageValue(prefix) {
  const type = $(`#${prefix}-storage-type`).value;
  const value = { type, url: $(`#${prefix}-storage-url`).value.trim() };
  if (type === 'mongodb') {
    value.database = $(`#${prefix}-storage-database`).value.trim();
  }
  value.proxyUrl = $(`#${prefix}-storage-proxy`).value.trim();
  return value;
}
$('#auth-storage-type').onchange = () => {
  storageFields($('#auth-storage-type').value, 'auth');
  $('#auth-error').classList.add('hidden');
};
function authStep(step) {
  const setup = $('#auth-form').dataset.mode === 'setup';
  const storage = setup && step === 'storage' && !state.cloud;
  $('#auth-form').dataset.step = storage ? 'storage' : 'account';
  $('#auth-account-fields').disabled = storage;
  $('#auth-account-fields').classList.toggle('hidden', storage);
  $('#auth-storage-row').disabled = !storage;
  $('#auth-storage-row').classList.toggle('hidden', !storage);
  $('#auth-back').classList.toggle('hidden', !setup || storage || Boolean(state.cloud));
  $('#auth-steps').classList.toggle('hidden', !setup);
  $('#auth-steps').dataset.step = storage ? '1' : '2';
  $('#auth-steps').setAttribute('aria-valuemax', state.cloud ? '2' : '3');
  $('#auth-steps').setAttribute('aria-valuenow', state.cloud || storage ? '1' : '2');
  $('#auth-steps').classList.toggle('cloud-setup', Boolean(state.cloud));
  $('#auth-step-count').textContent = state.cloud ? '1 / 2' : storage ? '1 / 3' : '2 / 3';
  $('#auth-title').textContent = !setup ? t("登录工作台") : storage ? t("连接数据库") : t("设置管理员");
  $('#auth-description').textContent = !setup ? t("使用管理员账号继续管理博客。") : storage ? t("先连接数据库，用于保存管理员账号。") : t(state.cloud ? "数据库已就绪，输入部署时设置的初始化密钥并创建管理员。" : "数据库已连接，设置后台登录账号。");
  $('#auth-submit').textContent = !setup ? t("登录") : storage ? t("验证并继续") : t("创建账号并继续");
  $('#auth-error').classList.add('hidden');
  $(storage ? '#auth-storage-type' : '#auth-username').focus();
}
$('#auth-back').onclick = () => authStep('storage');
function showAuth(configured) {
  state.contentRequest = null;
  $('#app').classList.add('hidden');
  $('#setup-blog-screen').classList.add('hidden');
  $('#setup-blog-screen').replaceChildren();
  $('#auth-screen').classList.remove('hidden');
  state.authReady = false;
  $('#auth-form').noValidate = false;
  $('#auth-form').reset();
  $('#auth-error').classList.add('hidden');
  $('#auth-form').classList.toggle('auth-setup', !configured);
  $('#auth-confirm-row').classList.toggle('hidden', configured);
  storageFields($('#auth-storage-type').value, 'auth');
  $('#auth-confirm').required = !configured;
  $('#auth-confirm').disabled = configured;
  $('#auth-setup-key-row').classList.toggle('hidden', !state.cloud || configured);
  $('#auth-setup-key').disabled = !state.cloud || configured;
  $('#auth-setup-key').required = Boolean(state.cloud && !configured);
  $('#auth-username').pattern = configured ? '.*' : '[\\p{L}\\p{N}_\\-]{3,32}';
  $('#auth-username').title = t("3–32 位字母、数字、下划线或连字符");
  $('#auth-password').minLength = configured ? 1 : 8;
  $('#auth-password').placeholder = configured ? '' : t("至少 8 个字符");
  $('#auth-password').autocomplete = configured ? 'current-password' : 'new-password';
  $('#auth-form').dataset.mode = configured ? 'login' : 'setup';
  authStep(configured || state.cloud ? 'account' : 'storage');
  DisplayPreferences.place();
}
async function loadWorkspace() {
  state.gitSelectedPaths = new Set(); state.gitFeedback = ''; state.gitLoading = false; state.gitRequest = null; state.commandTask = null; state.commandInfo = null; state.commandError = ''; state.commandRequest = null; if (typeof clearTimeout === 'function') clearTimeout(state.commandPoll);
  const status = await api('status');
  if (state.root !== status.root) { state.configFiles = null; state.config = null; state.configScreen = 'list'; state.configListPrefs = null; }
  state.root = status.root;
  state.site = status.site;
  state.connection = status.connection;
  state.mode = status.mode; state.cloud = status.mode === 'cloud';
  $('#account-storage').classList.toggle('hidden', state.cloud);
  $('#connection').textContent = status.mode === 'cloud' ? t("云端工作台") : status.mode === 'desktop' ? t("桌面工作台") : t("本地工作台");
  if (state.root) await refreshPosts();
  state.view = 'dashboard';
  $('#auth-screen').classList.add('hidden');
  render();
  void checkForUpdates();
}
$('#auth-form').onsubmit = async event => {
  event.preventDefault();
  if ($('#auth-submit').disabled) return;
  const mode = $('#auth-form').dataset.mode;
  if (state.authReady) { await withButton($('#auth-submit'), loadWorkspace, t("正在加载…")); return; }
  const storageStep = mode === 'setup' && $('#auth-form').dataset.step === 'storage';
  const username = $('#auth-username').value.trim();
  const password = $('#auth-password').value;
  if (mode === 'setup' && !storageStep && password !== $('#auth-confirm').value) {
    $('#auth-error').textContent = t("两次输入的密码不一致");
    $('#auth-error').classList.remove('hidden');
    return;
  }
  $('#auth-submit').disabled = true;
  $('#auth-back').disabled = true;
  $('#auth-error').classList.add('hidden');
  const label = $('#auth-submit').textContent;
  $('#auth-submit').textContent = storageStep ? t("正在验证…") : mode === 'setup' ? t("正在创建…") : t("正在登录…");
  try {
    if (storageStep) {
      const storage = storageValue('auth');
      $('#auth-storage-row').disabled = true;
      await api('auth/storage/test', { method: 'POST', data: { storage } });
      authStep('account');
      return;
    }
    const result = await api(`auth/${mode}`, { method: 'POST', data: { username, password, ...(mode === 'setup' ? state.cloud ? { setupKey: $('#auth-setup-key').value } : { storage: storageValue('auth') } : {}) } });
    state.csrf = result.csrf;
    state.authReady = true;
    $('#auth-form').noValidate = true;
    $('#auth-password').value = '';
    $('#auth-confirm').value = '';
    $('#auth-setup-key').value = '';
    storageFields($('#auth-storage-type').value, 'auth');
    await loadWorkspace();
  } catch (error) {
    $('#auth-error').textContent = error.message;
    $('#auth-error').classList.remove('hidden');
  } finally {
    $('#auth-submit').disabled = false;
    $('#auth-back').disabled = false;
    $('#auth-storage-row').disabled = $('#auth-form').dataset.step !== 'storage';
    if (state.authReady) { $('#auth-submit').textContent = t("继续进入工作台"); $('#auth-back').disabled = true; $('#auth-account-fields').disabled = true; }
    else if (!storageStep || $('#auth-form').dataset.step === 'storage') $('#auth-submit').textContent = label;
  }
};
$('#logout').onclick = async () => {
  if (state.busy || state.gitBusy) return toast(t("当前操作完成后再退出"));
  if (!canLeaveEditor() || !canLeaveConfig()) return;
  try { await api('auth/logout', { method: 'POST' }); }
  catch (error) { return toast(error.message, 'error'); }
  state.csrf = null;
  state.root = null;
  state.posts = [];
  state.drafts = [];
  state.pages = [];
  state.current = null;
  state.config = null; state.configFiles = null; state.configScreen = 'list';
  state.configDirty = false; state.configBuffer = null; state.commandLog = ''; state.lists = {};
  state.editorBuffer = null;
  $('#view').replaceChildren();
  showAuth(true);
};
$('#account-settings').onclick = () => {
  modal(`<h2 id="modal-title">${t("修改管理员密码")}</h2><p>${t("修改后所有设备都需要重新登录。")}</p><form id="password-form" class="password-form"><label>${t("当前密码")}<span class="password-control"><input id="old-password" type="password" autocomplete="current-password" required><button type="button" class="password-toggle" data-password-toggle="old-password" aria-controls="old-password" aria-label="${t("显示密码")}" data-i18n-aria-label="显示密码">${icon("eye")}</button></span></label><label>${t("新密码")}<span class="password-control"><input id="new-password" type="password" autocomplete="new-password" minlength="8" required><button type="button" class="password-toggle" data-password-toggle="new-password" aria-controls="new-password" aria-label="${t("显示密码")}" data-i18n-aria-label="显示密码">${icon("eye")}</button></span></label><label>${t("确认新密码")}<span class="password-control"><input id="confirm-password" type="password" autocomplete="new-password" required><button type="button" class="password-toggle" data-password-toggle="confirm-password" aria-controls="confirm-password" aria-label="${t("显示密码")}" data-i18n-aria-label="显示密码">${icon("eye")}</button></span></label><div class="actions"><button type="button" class="secondary" id="cancel-password">${t("取消")}</button><button type="submit" class="primary">${t("保存并退出")}</button></div></form>`);
  $('#cancel-password').onclick = closeModal;
  $('#password-form').onsubmit = async event => {
    event.preventDefault();
    if (state.modalBusy) return;
    if ($('#new-password').value !== $('#confirm-password').value) return toast(t("两次输入的新密码不一致"));
    if (!canLeaveEditor() || !canLeaveConfig()) return;
    const data = { oldPassword: $('#old-password').value, newPassword: $('#new-password').value };
    const outcome = await modalAction($('#password-form button[type="submit"]'), () => api('auth/password', { method: 'POST', data }), t("正在保存…"));
    if (!outcome.ok) return;
    closeModal();
    state.csrf = null; state.current = null; state.configFiles = null; state.configScreen = 'list'; state.config = null; state.configDirty = false;
    $('#view').replaceChildren(); showAuth(true);
    toast(t("密码已更新，请重新登录"));
  };
};
$('#account-storage').onclick = async () => {
  if (modal(`<h2 id="modal-title">${t("账号存储")}</h2><p>${t("正在读取账号存储…")}</p>`) === false) return;
  const version = state.dialogVersion;
  let current;
  try { current = (await api('auth/storage')).storage; }
  catch (error) { if (version === state.dialogVersion) { closeModal(); toast(error.message, 'error'); } return; }
  if (version !== state.dialogVersion) return;
  modal(`<h2 id="modal-title">${t("账号存储")}</h2><p id="current-storage"></p><form id="storage-form"><label>${t("目标存储")}<select id="move-storage-type"><option value="postgres">PostgreSQL</option><option value="mysql">MySQL</option><option value="mongodb">MongoDB</option></select></label><div id="move-storage-fields"></div><label>${t("当前管理员密码")}<input id="move-password" type="password" autocomplete="current-password" required></label><p>${t("切换后需要重新登录。原数据库中的账号记录会保留，便于手动回退。")}</p><div class="actions"><button id="move-test" type="button" class="secondary">${t("测试连接")}</button><button id="move-submit" type="submit" class="primary">${t("迁移并退出")}</button></div></form>`);
  $('#current-storage').textContent = t`当前：${current.type} · ${current.label}`;
  $('#move-storage-type').value = ['postgres', 'mysql', 'mongodb'].includes(current.type) ? current.type : 'postgres';
  storageFields($('#move-storage-type').value, 'move');
  $('#move-storage-type').onchange = () => storageFields($('#move-storage-type').value, 'move');
  $('#move-test').onclick = async () => {
    const storage = storageValue('move');
    const outcome = await modalAction($('#move-test'), () => api('auth/storage/test', { method: 'POST', data: { storage } }), t("正在验证…"));
    if (outcome.ok) toast(t("存储连接成功"));
  };
  $('#storage-form').onsubmit = async event => {
    event.preventDefault();
    if (state.modalBusy || !canLeaveEditor() || !canLeaveConfig()) return;
    const data = { password: $('#move-password').value, storage: storageValue('move') };
    const outcome = await modalAction($('#move-submit'), () => api('auth/storage/migrate', { method: 'POST', data }), t("正在迁移…"));
    if (!outcome.ok) return;
    closeModal(); state.csrf = null; $('#view').replaceChildren(); showAuth(true); toast(t("账号已迁移，请重新登录"));
  };
};
$('#top-new').onclick = () => showNewPost((state.view === 'pages' || (state.view === 'editor' && state.current?.kind === 'page')) ? 'page' : 'post');
$('#modal-close').onclick = closeModal;
$('#modal').onclick = event => { if (event.target === $('#modal')) closeModal(); };
document.addEventListener('keydown', event => {
  const modalOpen = !$('#modal').classList.contains('hidden');
  if (event.key === 'Escape' && modalOpen) closeModal();
  if (event.key === 'Tab' && modalOpen) {
    if (state.modalBusy) { event.preventDefault(); $('#modal-feedback').focus(); return; }
    const focusable = [...$('#modal').querySelectorAll('button:not(:disabled),input:not(:disabled),select:not(:disabled),textarea:not(:disabled),a[href],summary')].filter(el => el.getClientRects().length);
    const first = focusable[0], last = focusable.at(-1);
    if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus(); }
    else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
  }
  if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 's' && !modalOpen) {
    if (state.view === 'editor' || state.view === 'config') { event.preventDefault(); state.view === 'editor' ? savePost() : saveConfig(); }
  }
});

document.addEventListener('hexostudio:before-language', event => {
  if (state.busy || state.gitBusy || state.saving || state.configSaving || state.uploading || state.connecting || $('#auth-submit').disabled || !$('#modal').classList.contains('hidden')) {
    event.preventDefault(); toast(t('当前操作完成后再切换语言'));
  }
});
document.addEventListener('hexostudio:language', () => {
  const active = document.activeElement?.id;
  const editorSelection = state.editorSelection;
  const stagedSelection = new Set([...document.querySelectorAll('[data-git-path]:checked')].map(el => el.dataset.gitPath));
  const preview = $('#preview') && !$('#preview').classList.contains('hidden');
  const library = $('#media-library') && !$('#media-library').classList.contains('hidden');
  const remote = $('#remote-fields') && !$('#remote-fields').classList.contains('hidden');
  const fields = [...document.querySelectorAll('#view input[id], #view textarea[id], #setup-blog-screen input[id], #setup-blog-screen select[id]')]
    .filter(el => el.type !== 'file').map(el => ({ id: el.id, value: el.value, start: el.selectionStart, end: el.selectionEnd, scroll: el.scrollTop }));
  const details = [...document.querySelectorAll('#setup-blog-screen details')].map(el => el.open);
  if (!$('#auth-screen').classList.contains('hidden')) {
    const error = $('#auth-error').textContent;
    const errorVisible = !$('#auth-error').classList.contains('hidden');
    authStep($('#auth-form').dataset.step);
    if (state.authReady) { $('#auth-submit').textContent = t('继续进入工作台'); $('#auth-back').disabled = true; $('#auth-account-fields').disabled = true; }
    $('#auth-username').title = t('3–32 位字母、数字、下划线或连字符');
    if ($('#auth-form').dataset.mode === 'setup') $('#auth-password').placeholder = t('至少 8 个字符');
    if (errorVisible) { $('#auth-error').textContent = t(error); $('#auth-error').classList.remove('hidden'); }
  } else {
    render();
    $('#connection').textContent = state.cloud ? t('云端工作台') : state.mode === 'desktop' ? t('桌面工作台') : t('本地工作台');
    if (remote) document.querySelector('[data-connect-mode="remote"]')?.click();
    for (const field of fields) {
      const el = document.getElementById(field.id);
      if (!el) continue;
      el.value = field.value;
      if (field.start !== null) el.setSelectionRange?.(field.start, field.end);
      el.scrollTop = field.scroll;
    }
    document.querySelectorAll('#setup-blog-screen details').forEach((el, i) => { el.open = details[i] || false; });
    if (preview) document.querySelector('[data-editor-tab="preview"]')?.click();
    if (library) toggleMediaLibrary();
    state.editorSelection = editorSelection;
    document.querySelectorAll('[data-git-path]').forEach(el => { el.checked = stagedSelection.has(el.dataset.gitPath); });
  }
  // Re-apply static labels only. Blog content, editor values and logs are never translated.
  HexoI18n.translateDocument();
  document.getElementById(active)?.focus({ preventScroll: true });
});

window.addEventListener('beforeunload', event => { if (state.editorDirty || state.configDirty || state.saving || state.configSaving || state.modalBusy || (state.busy && !state.commandTask?.id) || state.gitBusy || state.uploading || state.connecting) { if (state.editorDirty) saveDraft(); event.preventDefault(); event.returnValue = ''; } });
(async () => {
  try {
    await BrandUI.load();
    const status = await api('auth/status');
    state.cloud = Boolean(status.cloud);
    if (!status.authenticated) return showAuth(status.configured);
    state.csrf = status.csrf;
    await loadWorkspace();
  } catch (error) { showAuth(true); toast(error.message); }
})();

// Only check this deployment in the background; GitHub release checks stay explicit.
function probeVisibleDeployment() {
  if (!state.csrf || state.mode === 'desktop' || document.visibilityState !== 'visible') return;
  if (Date.now() - (state.deploymentCheckedAt || 0) < 60_000) return;
  void checkDeployment();
}
setInterval(probeVisibleDeployment, 5 * 60_000);
window.addEventListener('focus', probeVisibleDeployment);
document.addEventListener('visibilitychange', probeVisibleDeployment);
