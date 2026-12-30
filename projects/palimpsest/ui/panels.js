function renderIndex() {
  const types = $('#types');
  const list = [...new Set(records.map((r) => r.type))];
  const current = types.value;
  types.hidden = list.length < 2;
  types.replaceChildren(
    new Option('全部类型', ''),
    ...list.map((t) => new Option(t === 'note' ? '手记' : t, t)),
  );
  if (list.includes(current)) types.value = current;
  const tags = [...new Set(records.flatMap((r) => r.tags))].slice(0, 48);
  if (!tags.includes(tagFilter)) tagFilter = '';
  $('#tags').replaceChildren();
  for (const t of ['', ...tags]) {
    const chip = txt('button', 'chip' + (tagFilter === t ? ' active' : ''), t || '全部');
    chip.setAttribute('aria-pressed', String(tagFilter === t));
    chip.onclick = () => {
      tagFilter = t;
      renderIndex();
    };
    $('#tags').append(chip);
  }
  const q = $('#q').value.trim().toLowerCase();
  filtered = records.filter(
    (r) =>
      (!types.value || r.type === types.value) &&
      (!tagFilter || r.tags.includes(tagFilter)) &&
      (!q || [r.title, r.body, ...r.tags].some((v) => v.toLowerCase().includes(q))),
  );
  shown = 0;
  $('#listing').replaceChildren();
  if (!filtered.length) $('#listing').append(txt('p', 'note', '没有找到匹配的记忆。'));
  showRows();
  $('#index').scrollTop = 0;
}
function showRows() {
  const parent = $('#listing');
  $('#more')?.remove();
  for (const r of filtered.slice(shown, shown + 45)) {
    const row = txt('button', 'row', '');
    const copy = txt('div', 'body', '');
    copy.append(txt('strong', '', r.title), txt('span', '', r.body.slice(0, 156) || r.tags.join(' · ')));
    row.append(txt('time', '', prettyDate(r)), copy);
    row.insertAdjacentHTML('beforeend', icon('up'));
    row.onclick = () => {
      at = records.indexOf(r);
      renderDeck();
      reader(r, row);
    };
    parent.append(row);
    shown++;
  }
  if (shown < filtered.length) {
    const more = txt('button', 'quiet', '继续往前翻');
    more.id = 'more';
    more.onclick = showRows;
    parent.append(more);
  }
}
$('#q').oninput = renderIndex;
$('#types').onchange = renderIndex;
let anchor = null,
  discard = null,
  cleanup = null,
  locked = false,
  dialogID = 0;
window.addEventListener('beforeunload', (event) => {
  if (!discard?.()) return;
  event.preventDefault();
  event.returnValue = true;
});
const closeBtn = '<button class="icon dismiss" aria-label="关闭">' + icon('close') + '</button>';
function titleBar(label) {
  return '<div class="dialogTitle"><h2>' + label + '</h2>' + closeBtn + '</div>';
}
function pane(kind, html, from) {
  if (cleanup) cleanup();
  cleanup = null;
  discard = null;
  dialogID++;
  const open = modal.open;
  modal.getAnimations().forEach((a) => a.cancel());
  modal.className = kind;
  anchor = from || null;
  content.innerHTML = html + '<p class="error" role="alert"></p>';
  content.scrollTop = 0;
  if (!open) modal.showModal();
  modal.setAttribute('aria-label', content.querySelector('h2,h1')?.textContent || '手记');
  $$('#content .dismiss').forEach((node) => (node.onclick = () => closeDialog()));
  if (!open) {
    const f = originTransform(from);
    motion(
      modal,
      [
        { transform: f, opacity: 0.2 },
        { transform: 'translate(0,0) scale(1)', opacity: 1 },
      ],
      455,
    );
  } else
    motion(
      content,
      [
        { transform: 'translateY(9px)', opacity: 0.55 },
        { transform: 'translateY(0)', opacity: 1 },
      ],
      245,
    );
}
function originTransform(source) {
  const r = source?.getBoundingClientRect();
  if (!r || !r.width || r.top > innerHeight || r.bottom < 0) return 'scale(.92)';
  const x = r.x + r.width * 0.5 - innerWidth * 0.5,
    y = r.y + r.height * 0.5 - innerHeight * 0.5;
  const s = Math.max(0.17, Math.min(0.96, r.width / modal.offsetWidth));
  return (
    'translate(' +
    x +
    'px,' +
    y +
    'px) scale(' +
    s +
    ',' +
    Math.min(1, Math.max(0.18, r.height / modal.offsetHeight)) +
    ')'
  );
}
function closeDialog(force = false) {
  if (!modal.open || (!force && (locked || refreshing)) || modal.classList.contains('closing')) return;
  if (!force && discard && discard() && !confirm('放弃还没保存的修改？')) return;
  const id = ++dialogID;
  discard = null;
  if (cleanup) cleanup();
  cleanup = null;
  modal.classList.add('closing');
  content.inert = true;
  const f = originTransform(anchor);
  anchor = null;
  motion(
    modal,
    [
      { transform: 'none', opacity: 1 },
      { transform: f, opacity: 0 },
    ],
    force ? 150 : 235,
    'cubic-bezier(.37,0,.3,1)',
  ).onfinish = () => {
    if (id !== dialogID) return;
    modal.close();
    content.replaceChildren();
    content.inert = false;
    modal.className = '';
  };
}
modal.addEventListener('cancel', (e) => {
  e.preventDefault();
  closeDialog();
});
modal.addEventListener('click', (e) => {
  if (e.target === modal) closeDialog();
});
function showError(text) {
  if (!modal.open) {
    tell(text);
    return;
  }
  const err = $('#content .error');
  if (err) {
    err.textContent = text;
    err.scrollIntoView({ block: 'nearest' });
  }
}
async function busy(fn) {
  if (locked || refreshing) return;
  locked = true;
  content.inert = true;
  try {
    await fn();
  } catch (e) {
    showError('操作未完成，请检查本地存储。');
  } finally {
    locked = false;
    content.inert = modal.classList.contains('closing');
  }
}
// The write is already durable here. A failed read must never invite a second submission.
async function afterCommit(message, id, resetView = true) {
  discard = null;
  try {
    const state = await service.snapshot();
    if (resetView) view = 'deck';
    setData(state, id);
    closeDialog(true);
    tell(message);
  } catch {
    pane(
      'committed',
      '<h2>写入已完成</h2><p id="committedMessage" class="note"></p><div class="row-actions"><button class="primary" id="reload">刷新查看</button></div>',
    );
    $('#committedMessage').textContent = message + '。无法重新读取列表，请刷新后查看，无需重复提交。';
    $('#reload').onclick = () => location.reload();
  }
}
function reader(r, from) {
  if (!r) return;
  pane(
    'reader',
    '<div class="dialogTitle"><span class="date"></span><div class="modalTools"><button id="edit" title="编辑" aria-label="编辑">' +
      icon('feather') +
      '</button><button id="del" title="删除" aria-label="删除">' +
      icon('trash') +
      '</button>' +
      closeBtn +
      '</div></div><h1></h1><p class="contentBody"></p><div class="readerEnd"><span></span><button class="quiet" id="backdeck">回到叠页 ' +
      icon('right') +
      '</button></div>',
    from,
  );
  $('#content .date').textContent = prettyDate(r) + '　' + stamp(r);
  $('#content h1').textContent = r.title;
  modal.setAttribute('aria-label', r.title);
  $('.contentBody').textContent = r.body;
  $('.readerEnd span').textContent =
    r.tags.map((x) => '# ' + x).join('　') +
    (r.attachmentIds.length ? '　附件引用 ' + r.attachmentIds.length : '');
  $('#edit').onclick = () => editor(r);
  $('#backdeck').onclick = () => {
    switchView('deck');
    closeDialog(true);
  };
  const v = revision;
  $('#del').onclick = () => {
    pane(
      'confirm',
      titleBar('删除这篇记忆？') +
        '<p class="note" id="deleteName"></p><div class="row-actions"><button class="quiet" id="keep">保留</button><button class="primary" id="remove">确认删除</button></div>',
    );
    $('#deleteName').textContent =
      '《' + r.title + '》将从' + bookName() + '中删除。此操作无法直接撤销。';
    $('#keep').onclick = () => reader(r, from);
    $('#remove').onclick = () =>
      busy(async () => {
        const result = await service.remove(r.id, v);
        if (!result.ok) return showError(fail(result.error.code));
        await afterCommit('已删除', records[(at + 1) % records.length]?.id, false);
      });
  };
}
// Apply the existing v1 export limits before a local edit can strand a non-exportable book.
// The write is still conditional on the same snapshot revision.
function checkPortable(candidate, existing) {
  const time = new Date().toISOString();
  const row = { createdAt: time, ...existing, ...candidate, updatedAt: time };
  const next = existing ? records.map((item) => (item.id === row.id ? row : item)) : records.concat(row);
  const check = validateArchive({
    format: ARCHIVE_FORMAT,
    schemaVersion: ARCHIVE_SCHEMA_VERSION,
    exportedAt: time,
    records: next,
  });
  if (check.ok) return true;
  showError(fail(check.code) + ' 为保证仍可完整导出，这次修改未保存。');
  return false;
}
function editor(r = null) {
  if (!service || refreshing || locked) return;
  const original = localTime(r ? dateOf(r) : new Date()),
    v = revision;
  pane(
    'editor',
    titleBar(r ? '编辑记忆' : '写一页') +
      '<form id="draft"><input id="title" aria-label="标题" placeholder="标题" maxlength="200" autocomplete="off" required><textarea id="body" aria-label="正文" placeholder="想记住什么？" maxlength="200000"></textarea><label>发生时间<input id="date" type="datetime-local" min="0001-01-01T00:00" max="9999-12-31T23:59" required></label><label>标签<input id="labels" type="text" placeholder="用逗号分隔"></label><div class="row-actions"><span id="targetName" class="note" style="margin-right:auto"></span><button type="button" id="abort" class="quiet">取消</button><button type="submit" class="primary">保存</button></div></form>',
    r ? null : $('#write'),
  );
  const form = $('#draft'),
    title = $('#title'),
    body = $('#body'),
    date = $('#date'),
    labels = $('#labels');
  $('#targetName').textContent = '存入' + bookName();
  title.value = r?.title || '';
  body.value = r?.body || '';
  date.value = original;
  labels.value = r?.tags.join('，') || '';
  // Form controls normalize line endings. Only commit fields the writer actually changed.
  const initial = { title: title.value, body: body.value, date: date.value, labels: labels.value };
  discard = () =>
    title.value !== initial.title ||
    body.value !== initial.body ||
    date.value !== initial.date ||
    labels.value !== initial.labels;
  $('#abort').onclick = () => closeDialog();
  form.onsubmit = (e) => {
    e.preventDefault();
    if (!title.value.trim()) {
      title.focus();
      return showError('请填写标题。');
    }
    if (r && !discard()) {
      closeDialog(true);
      return;
    }
    const changes = {};
    if (!r || title.value !== initial.title) changes.title = title.value.trim();
    if (!r || body.value !== initial.body) changes.body = body.value;
    if (!r || labels.value !== initial.labels) {
      changes.tags = labels.value
        .split(/[,，]/)
        .map((s) => s.trim())
        .filter(Boolean);
      if (changes.tags.length > 50 || changes.tags.some((t) => t.length > 64))
        return showError('最多 50 个标签，每个不超过 64 字。');
    }
    if (!r || date.value !== initial.date) {
      const local = new Date(date.value);
      if (!Number.isFinite(local.getTime()) || localTime(local) !== date.value)
        return showError('请填写当前时区存在的日期和时间。');
      changes.occurredAt = local.toISOString();
    }
    const id = r?.id || crypto.randomUUID();
    busy(async () => {
      const candidate = r ? changes : { ...changes, id, type: 'note', attachmentIds: [] };
      if (!checkPortable(candidate, r)) return;
      const result = r ? await service.revise(r.id, changes, v) : await service.create(candidate, v);
      if (!result.ok) return showError(fail(result.error.code));
      await afterCommit('已保存到' + bookName(), id);
    });
  };
  title.focus();
}
function choice(id, i, label, note, active = false) {
  return (
    '<button id="' +
    id +
    '" class="choice">' +
    icon(i) +
    '<div><strong>' +
    label +
    '</strong><span>' +
    note +
    '</span></div>' +
    icon(active ? 'check' : 'right') +
    '</button>'
  );
}
function books() {
  if (refreshing || locked) return;
  pane(
    'books',
    titleBar('记忆册') +
      choice('mine', 'book', '我的手记', '记录想留下的时刻。', !practice) +
      choice('demo', 'book', '练习本', '独立的空白册，可以在这里试写或练习导入。', practice) +
      '<p class="note">两本分别保存在本机当前浏览器里。换浏览器前请先导出。</p>',
    $('#book'),
  );
  $('#mine').onclick = () => openBook(false);
  $('#demo').onclick = () => openBook(true);
}
function download(text, prefix) {
  const link = document.createElement('a');
  const url = URL.createObjectURL(new Blob([text], { type: 'application/json;charset=utf-8' }));
  link.href = url;
  link.download =
    'Palimpsest-' + bookName() + '-' + prefix + '-' + localTime(new Date()).slice(0, 10) + '.json';
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}
function manage() {
  if (!service || refreshing || locked) return;
  pane(
    'archive',
    titleBar('档案管理') +
      '<p class="note" style="margin-bottom:17px">' +
      bookName() +
      ' · ' +
      records.length +
      ' 篇 · 仅保存在当前浏览器</p>' +
      choice('savefile', 'export', '导出当前档案', '保存为 Palimpsest v1 · JSON') +
      choice('loadfile', 'import', '从文件导入', '先预览差异，确认后才会整本替换。') +
      choice('restore', 'undo', '查看导入前备份', '可预览、下载或恢复最近一次替换前的非空档案。') +
      '<p class="note">清除浏览器数据也会移除本地备份。重要内容请另存一份。<br>原版 Ken　反馈 Yuu　交互与存储 Mechanist</p>',
    $('#archive'),
  );
  $('#savefile').onclick = () =>
    busy(async () => {
      const r = await service.exportPortableArchive();
      if (!r.ok) return showError(fail(r.error.code));
      download(r.text, 'v1');
      closeDialog(true);
    });
  $('#loadfile').onclick = () => {
    $('#file').value = '';
    $('#file').click();
  };
  $('#restore').onclick = () =>
    busy(async () => {
      const r = await service.readImportBackup();
      if (!r.ok) return showError(fail(r.error.code));
      await previewImport(r.text, true);
    });
}
$('#file').onchange = (e) => {
  const f = e.target.files[0];
  if (f) busy(() => previewImport(f, false));
};
async function previewImport(source, recovery) {
  const result = await service.preflightImport(source);
  if (!result.ok) {
    const issue = result.error.details?.[0];
    return showError(fail(result.error.code) + (issue ? '　' + issue.path : ''));
  }
  const p = result.preview;
  const same = !p.added && !p.updated && !p.removed;
  pane(
    'preview',
    titleBar(recovery ? '恢复预览' : '导入预览') +
      '<p id="filelabel" class="note"></p><div class="stats">' +
      ['新增', '更新', '移除', '未变']
        .map(
          (label, i) =>
            '<div><strong>' +
            [p.added, p.updated, p.removed, p.unchanged][i] +
            '</strong>' +
            label +
            '</div>',
        )
        .join('') +
      '</div>' +
      '<p class="note">' +
      (same
        ? '两份内容相同，无需替换。'
        : '将整本替换' +
          bookName() +
          '，从 ' +
          p.currentCount +
          ' 篇变为 ' +
          p.incomingCount +
          ' 篇。' +
          (p.replacesBackup ? '当前内容将成为唯一的本地备份。' : '已有的本地备份会保留。')) +
      (p.attachmentReferences ? '含 ' + p.attachmentReferences + ' 个附件引用，不含附件原件。' : '') +
      '</p>' +
      (p.replacesBackup
        ? '<button class="quiet" id="saveCurrent">先导出当前档案 ' + icon('export') + '</button>'
        : '') +
      (p.clearsArchive
        ? '<label class="acknowledge"><input type="checkbox" id="clear">我确认清空这本手记中的全部记录</label>'
        : '') +
      '<div class="row-actions">' +
      (recovery ? '<button id="downloadcopy" class="quiet">下载备份</button>' : '') +
      '<button id="cancelPlan" class="quiet">取消</button>' +
      (same ? '' : '<button class="primary" id="confirmPlan">确认替换</button>') +
      '</div>',
  );
  $('#filelabel').textContent =
    (recovery ? '本机备份' : source.name) + '　' + new Date(p.exportedAt).toLocaleString();
  cleanup = () => service.cancelImport(p);
  if (p.replacesBackup)
    $('#saveCurrent').onclick = () =>
      busy(async () => {
        const file = await service.exportPortableArchive();
        if (!file.ok) return showError(fail(file.error.code));
        download(file.text, 'before');
      });
  if (recovery) $('#downloadcopy').onclick = () => download(source, 'backup');
  $('#cancelPlan').onclick = manage;
  if (same) return;
  const confirmButton = $('#confirmPlan');
  if (p.clearsArchive) {
    confirmButton.disabled = true;
    $('#clear').onchange = (e) => (confirmButton.disabled = !e.target.checked);
  }
  confirmButton.onclick = () =>
    busy(async () => {
      const saved = await service.replaceFromImport(p, {
        confirm: true,
        confirmEmpty: $('#clear')?.checked === true,
      });
      if (!saved.ok) {
        confirmButton.disabled = true;
        return showError(fail(saved.error.code));
      }
      await afterCommit('已载入 ' + p.incomingCount + ' 篇记忆');
    });
}
$('#write').onclick = () => editor();
$('#first').onclick = () => editor();
$('#book').onclick = books;
$('#archive').onclick = manage;
window.addEventListener('focus', async () => {
  if (modal.open || !service || refreshing) return;
  const s = service;
  try {
    const state = await s.snapshot();
    if (service === s && !modal.open && state.revision !== revision) setData(state, records[at]?.id);
  } catch {
    tell('请刷新以重新打开档案');
  }
});
remeasure();
requestAnimationFrame(loop);
openBook(practice);
