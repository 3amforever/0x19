const $ = (selector) => document.querySelector(selector),
  $$ = (selector) => Array.from(document.querySelectorAll(selector));
const icons = {
  search: '<circle cx="10" cy="10" r="7.1"/><path d="m15.5 15.5 5 5"/>',
  moon: '<path d="M20.8 14.2A9.1 9.1 0 0 1 9.8 3.1a9.1 9.1 0 1 0 11 11.1Z"/>',
  sun: '<circle cx="12" cy="12" r="4.6"/><path d="M12 1v2.3M12 20.7V23M1 12h2.3M20.7 12H23M4.2 4.2l1.6 1.6M18.2 18.2l1.6 1.6M4.2 19.8l1.6-1.6M18.2 5.8l1.6-1.6"/>',
  box: '<rect x="2" y="4" width="20" height="5" rx="1.4"/><path d="M4 9v9.6A1.4 1.4 0 0 0 5.4 20h13.2a1.4 1.4 0 0 0 1.4-1.4V9M10 13h4"/>',
  left: '<path d="M20 12H4m7 7-7-7 7-7"/>',
  right: '<path d="M4 12h16m-7-7 7 7-7 7"/>',
  up: '<path d="M5 19 18 6M7 6h11v11"/>',
  down: '<path d="m6 10 6 6 6-6"/>',
  drag: '<path d="M2 12h20M6 8l-4 4 4 4m12-8 4 4-4 4"/>',
  feather:
    '<path d="M3 21 16 8M5.5 18.5c.6-4.9 1.2-8.1 4.1-11C13 4 17.5 3.1 21.5 2.7c-.5 5-1.6 8.3-4.2 10.6l-4.3.8 2.6 1c-2.7 2-6.5 2.8-10.1 3.4Z"/>',
  close: '<path d="m6 6 12 12M6 18 18 6"/>',
  trash: '<path d="M3 6h18M8 6V3h8v3M5 6l1 14a1 1 0 0 0 1 1h10a1 1 0 0 0 1-1l1-14m-9 4v7m4-7v7"/>',
  book: '<rect x="4" y="3" width="16" height="18" rx="2.5"/><path d="M8 3v18M12 8h4"/>',
  check: '<path d="m4 12 5 5L20 6"/>',
  export: '<path d="M4 14v5q0 2 2 2h12q2 0 2-2v-5M12 15V3m-5 5 5-5 5 5"/>',
  import: '<path d="M4 14v5q0 2 2 2h12q2 0 2-2v-5M12 3v12m-5-5 5 5 5-5"/>',
  undo: '<path d="M3 11a9 9 0 1 1 2 7M3 5v6h6M12 7v5l3 2"/>',
};
function icon(i) {
  return '<svg viewBox="0 0 24 24" aria-hidden="true">' + icons[i] + '</svg>';
}
$$('[data-i]').forEach((e) => (e.innerHTML = icon(e.dataset.i)));
const motionPreference = matchMedia('(prefers-reduced-motion:reduce)');
const reduced = () => motionPreference.matches;
const isNight = () => document.documentElement.dataset.theme === 'night';
const bookName = () => (practice ? '练习本' : '我的手记');
const pref = (key, val) => {
  try {
    const k = 'palimpsest:swallows:' + key;
    if (val != null) localStorage.setItem(k, val);
    return localStorage.getItem(k);
  } catch {
    return null;
  }
};
function theme(value) {
  document.documentElement.dataset.theme = value;
  $('#theme').innerHTML = icon(isNight() ? 'sun' : 'moon');
  pref('theme', value);
}
theme(pref('theme') === 'day' ? 'day' : 'night');
$('#theme').onclick = () => {
  theme(isNight() ? 'day' : 'night');
  flight.invalidate();
};
const pad = (n) => String(n).padStart(2, '0');
const dateOf = (r) => new Date(r.occurredAt);
function prettyDate(r, short = false) {
  const d = dateOf(r);
  return d.toLocaleDateString('en-US', {
    month: short ? 'short' : 'long',
    day: 'numeric',
    ...(short ? {} : { year: 'numeric' }),
  });
}
function stamp(r) {
  const d = dateOf(r);
  return pad(d.getHours()) + ':' + pad(d.getMinutes());
}
function localTime(d) {
  return (
    String(d.getFullYear()).padStart(4, '0') +
    '-' +
    pad(d.getMonth() + 1) +
    '-' +
    pad(d.getDate()) +
    'T' +
    pad(d.getHours()) +
    ':' +
    pad(d.getMinutes())
  );
}
function txt(tag, c, text) {
  const e = document.createElement(tag);
  e.className = c;
  e.textContent = text;
  return e;
}
const stack = $('#stack'),
  deck = $('#deck'),
  main = $('#stage'),
  range = $('#range'),
  modal = $('#modal'),
  content = $('#content');
let practice = pref('empty-book') === 'practice',
  db,
  service,
  records = [],
  revision = 0,
  at = 0,
  view = 'deck',
  drag = null,
  turning = false,
  tilt = [0, 0],
  wanted = [0, 0],
  slots = [],
  flipToken = 0,
  toastTimer;
let filtered = [],
  shown = 0,
  tagFilter = '',
  refreshing = false;
const flight = makeFlight((i) => {
  at = i;
  renderDeck();
  switchView('deck');
});
function tell(s) {
  const el = $('#status');
  el.textContent = s;
  el.classList.add('visible');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('visible'), 3200);
}
function fail(code) {
  return (
    {
      INVALID_ENVELOPE: '档案缺少有效的记录列表。',
      INVALID_EXPORTED_AT: '导出时间无效。',
      INVALID_BACKUP: '备份校验未通过，不能恢复。',
      BACKUP_MISMATCH: '备份与现有记录不一致，替换已取消。',
      BACKUP_READ_FAILED: '无法读取备份。',
      VERIFY_FAILED: '替换后的内容校验未通过，已回滚。',
      FILE_READ_FAILED: '无法读取文件，请重新选择。',
      IMPORT_READ_FAILED: '无法读取现有档案，已停止导入。',
      EXPORT_READ_FAILED: '无法读取完整档案，已停止导出。',
      STALE_STATE: '另一页刚改过这本手记。请先保留草稿，刷新后再试。',
      VALIDATION_FAILED: '请检查标题、正文、时间或标签的长度。',
      QUOTA_EXCEEDED: '本地空间不足，修改没有保存。',
      NO_BACKUP: '这本手记还没有替换前的备份。',
      NO_CHANGES: '内容没有变化，上一份备份会保留。',
      INVALID_PREVIEW: '预览已过期，请重新选择文件。',
      INVALID_JSON: '无法解析这份 JSON 文件。',
      UNKNOWN_FIELD: '档案包含 v1 不认识的字段。',
      UNSUPPORTED_VERSION: '当前仅支持 Palimpsest v1。',
      UNSUPPORTED_FORMAT: '这不是 Palimpsest 档案。',
      ARCHIVE_TOO_LARGE: '档案超过 25 MiB。',
      TOO_MANY_RECORDS: '档案超过一万条记录。',
      INVALID_RECORD: '档案中有无效记录。',
      DUPLICATE_ID: '有记录使用了相同的编号。',
      BACKUP_FAILED: '当前档案无法备份，已停止替换。',
      INVALID_ENCODING: '请使用 UTF-8 文件。',
      CLOSED: '数据库连接已关闭，请刷新。',
    }[code] || '操作未完成，请检查本地存储和文件格式。'
  );
}
function setData(s, id) {
  records = s.records.sort(
    (x, y) => y.occurredAt.localeCompare(x.occurredAt) || x.id.localeCompare(y.id),
  );
  revision = s.revision;
  at = id
    ? Math.max(
        0,
        records.findIndex((r) => r.id === id),
      )
    : 0;
  $('#book span').textContent = bookName();
  tagFilter = '';
  $('#q').value = '';
  $('#types').value = '';
  renderDeck();
  switchView(view, false);
}
async function openBook(usePractice) {
  if (refreshing || locked) return;
  refreshing = true;
  document.body.inert = true;
  content.inert = true;
  let next;
  try {
    next = await createIndexedDbAdapter({
      databaseName: usePractice ? 'palimpsest-swallows-practice-v1' : 'palimpsest-swallows-personal-v1',
    });
    const svc = createArchiveService(next);
    const state = await svc.snapshot();
    db?.close();
    db = next;
    service = svc;
    practice = usePractice;
    view = 'deck';
    pref('empty-book', practice ? 'practice' : 'own');
    setData(state);
    if (modal.open) closeDialog(true);
  } catch (e) {
    if (next && next !== db) next.close();
    if (!db) {
      switchView('deck', false);
      $('#empty h1').textContent = '本地存储不可用';
      $('#empty p').textContent = '请在 Chrome 或 Edge 的普通窗口中重新打开。';
      $('#first').hidden = true;
      for (const e of $$('#book,#write,#archive')) e.disabled = true;
    } else showError('暂时无法切换，当前记忆册没有改变。');
  } finally {
    refreshing = false;
    document.body.inert = false;
    content.inert = modal.classList.contains('closing');
  }
}
function renderCard(r, depth) {
  const c = document.createElement('article');
  c.className = 'card' + (!depth ? ' front' : '');
  c.style.zIndex = 5 - depth;
  c.innerHTML =
    '<div class="cardtext"><div class="meta"><span></span><span class="clock"></span></div><h2></h2><p></p></div><div class="foot"><span class="tag"></span><span class="read">Read ' +
    icon('up') +
    '</span></div><div class="pin"></div>';
  c.querySelector('.meta span').textContent = prettyDate(r);
  c.querySelector('.clock').textContent = stamp(r);
  c.querySelector('h2').textContent = r.title;
  c.querySelector('p').textContent = r.body.slice(0, 440);
  c.querySelector('.tag').textContent = r.tags.length
    ? r.tags
        .slice(0, 3)
        .map((t) => '# ' + t)
        .join('　')
    : 'No. ' + pad(records.length - at);
  if (depth) c.setAttribute('aria-hidden', 'true');
  else {
    c.setAttribute('role', 'button');
    c.tabIndex = 0;
    c.setAttribute('aria-label', '阅读 ' + r.title);
    c.onkeydown = (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        reader(r, c);
      }
    };
  }
  return c;
}
function rest(i, progress = 0) {
  const mobile = innerWidth <= 760;
  const pos = [
    [0, 0, 0, 1],
    [mobile ? 5.6 : 10, -6.5, 8, 0.98],
    [mobile ? -4.4 : -9, 1, -8, 0.965],
    [mobile ? 3 : 5, 4.5, 3, 0.96],
  ][i];
  const [x, y, z, s] = pos;
  const f = i === 0 ? 1 : 1 - progress * 0.48;
  return (
    'translate3d(' +
    x * f +
    '%,' +
    y * f +
    '%,0) rotate(' +
    z * f +
    'deg) scale(' +
    (s + (1 - f) * 0.06) +
    ')'
  );
}
function renderDeck() {
  flight.invalidate();
  flipToken++;
  turning = false;
  drag = null;
  stack.replaceChildren();
  slots = [];
  for (let i = 0; i < Math.min(4, records.length); i++) {
    const c = renderCard(records[(at + i) % records.length], i);
    c.style.transform = rest(i);
    slots.push(c);
    stack.append(c);
  }
  $('#now').textContent = pad(at + 1);
  $('#total').textContent = pad(records.length);
  range.max = Math.max(1, records.length);
  range.value = at + 1;
  range.style.setProperty('--ratio', (100 * at) / Math.max(1, records.length - 1) + '%');
  $('#pager').hidden = view !== 'deck' || records.length < 2;
  if (view === 'flock' || !records.length) flight.bind(records, at);
}
const motion = (node, frames, duration, easing = 'cubic-bezier(.22,.84,.24,1)') =>
  node.animate(frames, { duration: reduced() ? 1 : duration, easing });
function flip(amount, dx = 0, dy = 0) {
  if (turning || records.length < 2 || view !== 'deck' || !amount) return;
  const old = slots[0],
    initial = old.style.transform;
  const next = (at + amount + records.length) % records.length;
  if (reduced()) {
    at = next;
    renderDeck();
    return;
  }
  const side = amount > 0 ? -1 : 1,
    w = stack.offsetWidth;
  let prior = slots.map((c) => c.style.transform);
  if (amount !== 1) {
    const fresh = renderCard(records[next], 0);
    slots[1]?.remove();
    slots[1] = fresh;
    fresh.style.zIndex = 4;
    fresh.style.transform = 'translateX(' + -side * 11 + '%) rotate(' + -side * 7 + 'deg) scale(.95)';
    stack.append(fresh);
  }
  const newCard = slots[1];
  newCard.classList.add('front');
  turning = true;
  const tk = ++flipToken;
  motion(
    newCard,
    [
      { transform: newCard.style.transform },
      {
        transform: 'translateX(' + -side * 2 + '%) rotate(' + -side * 1.9 + 'deg) scale(1.015)',
        offset: 0.72,
      },
      { transform: rest(0) },
    ],
    530,
  ).onfinish = () => {
    if (tk === flipToken) {
      at = next;
      renderDeck();
    }
  };
  newCard.style.transform = rest(0);
  for (let i = 2; i < slots.length; i++) {
    slots[i].style.transform = rest(i - 1);
    motion(slots[i], [{ transform: prior[i] }, { transform: rest(i - 1) }], 510);
  }
  const travel = side * Math.max(w * 0.86, Math.abs(dx) + w * 0.34);
  const span =
    'translate3d(' + travel + 'px,' + (dy - 28) + 'px,0) rotate(' + side * 19 + 'deg) scale(.9)';
  const out = motion(
    old,
    [
      { transform: initial, opacity: 1 },
      { transform: span, opacity: 0.85, offset: 0.57 },
      {
        transform:
          'translate3d(' +
          travel * 1.25 +
          'px,' +
          (dy - 53) +
          'px,0) rotate(' +
          side * 26 +
          'deg) scale(.77)',
        opacity: 0,
      },
    ],
    355,
    'cubic-bezier(.25,.58,.32,1)',
  );
  out.onfinish = () => old.remove();
}
stack.onpointerdown = (e) => {
  if (e.button !== 0 || turning || !records.length || drag) return;
  const c = e.target.closest('.front');
  if (!c) return;
  stack.setPointerCapture(e.pointerId);
  drag = {
    x: e.clientX,
    y: e.clientY,
    dx: 0,
    dy: 0,
    last: e.clientX,
    time: e.timeStamp,
    velocity: 0,
    id: e.pointerId,
  };
  c.getAnimations().forEach((a) => a.cancel());
};
stack.onpointermove = (e) => {
  if (!drag || e.pointerId !== drag.id) return;
  const p = drag;
  p.dx = e.clientX - p.x;
  p.dy = (e.clientY - p.y) * 0.45;
  const dt = e.timeStamp - p.time;
  if (dt > 0) {
    p.velocity = 0.35 * p.velocity + (0.65 * (e.clientX - p.last)) / dt;
    p.time = e.timeStamp;
    p.last = e.clientX;
  }
  const w = stack.offsetWidth;
  slots[0].style.transform =
    'translate3d(' + p.dx + 'px,' + p.dy + 'px,0) rotate(' + (p.dx / w) * 16 + 'deg) scale(1.016)';
  slots.forEach((c, i) => {
    if (i) c.style.transform = rest(i, Math.min(1, (Math.abs(p.dx) / w) * 2));
  });
};
function release(e, cancel = false) {
  if (!drag || e.pointerId !== drag.id) return;
  const p = drag;
  drag = null;
  if (
    !cancel &&
    records.length > 1 &&
    (Math.abs(p.dx) > stack.offsetWidth * 0.2 ||
      (Math.abs(p.dx) > 22 && Math.abs(p.velocity) > 0.57 && e.timeStamp - p.time < 90))
  ) {
    flip(p.dx < 0 ? 1 : -1, p.dx, p.dy);
    return;
  }
  slots.forEach((c, i) => {
    const initial = c.style.transform;
    c.style.transform = rest(i);
    motion(c, [{ transform: initial }, { transform: rest(i) }], 510, 'cubic-bezier(.18,.88,.19,1.17)');
  });
  if (!cancel && Math.hypot(p.dx, p.dy) < 7) reader(records[at], slots[0]);
}
stack.onpointerup = (e) => release(e);
stack.onpointercancel = (e) => release(e, true);
stack.onlostpointercapture = (e) => release(e, true);
$('#prev').onclick = () => flip(-1);
$('#next').onclick = () => flip(1);
range.oninput = () => {
  at = Number(range.value) - 1;
  renderDeck();
};
function shiftFlock(delta) {
  if (records.length <= 32) return;
  const pages = Math.ceil(records.length / 32);
  at = ((Math.floor(at / 32) + Math.sign(delta) + pages) % pages) * 32;
  renderDeck();
}
function positionNav() {
  const t = $('nav [aria-pressed=true]');
  $('#underline').style.left = t.offsetLeft + t.offsetWidth * 0.5 - 3 + 'px';
}
function switchView(next, animate = true) {
  const old = view;
  if (!records.length) next = 'deck';
  if (turning || drag) renderDeck();
  view = next;
  main.dataset.view = view;
  $$('[data-go]').forEach((e) => {
    e.setAttribute('aria-pressed', e.dataset.go === next);
    e.disabled = !records.length && e.dataset.go !== 'deck';
  });
  positionNav();
  const active = records.length > 0;
  $('#empty').hidden = active;
  $('#pager').hidden = next !== 'deck' || records.length < 2;
  $('#flock').hidden = next !== 'flock';
  $('#index').hidden = next !== 'index';
  $('#search').disabled = !active;
  $('#guide').style.visibility = !active ? 'hidden' : 'visible';
  $('#guide span').textContent =
    next === 'flock' ? '拖动旋转燕群' : records.length > 1 ? '左右拖动翻页' : '轻触卡片展开';
  if (next === 'index') {
    renderIndex();
    if (animate)
      motion(
        $('#index'),
        [
          { opacity: 0, transform: 'translateY(21px)' },
          { opacity: 1, transform: 'none' },
        ],
        455,
      );
  }
  deck.inert = next !== 'deck';
  deck.style.pointerEvents = next === 'deck' ? '' : 'none';
  deck.getAnimations().forEach((a) => a.cancel());
  const end = next === 'deck' ? 'none' : 'scale(.8) translate(12%,-8%)';
  const start = old === 'deck' ? 'scale(1)' : 'scale(.84) translate(11%,-9%)';
  deck.style.transform = end;
  deck.style.opacity = next === 'deck' ? 1 : 0;
  if (animate && old !== next && (old === 'deck' || next === 'deck')) {
    motion(
      deck,
      [
        { opacity: old === 'deck' ? 1 : 0, transform: start },
        { opacity: next === 'deck' ? 1 : 0, transform: end },
      ],
      next === 'deck' ? 615 : 340,
    );
  }
  if (next === 'flock' || !animate) flight.bind(records, at);
  flight.view(next);
}
$$('nav button').forEach((e) => (e.onclick = () => switchView(e.dataset.go)));
$('#search').onclick = () => {
  if (records.length) {
    switchView('index');
    $('#q').focus();
  }
};
let wheelAt = 0;
main.addEventListener(
  'wheel',
  (e) => {
    if (modal.open || view === 'index' || drag || e.ctrlKey) return;
    const j = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
    if (performance.now() - wheelAt < 580 || Math.abs(j) < 8) return;
    wheelAt = performance.now();
    if (view === 'deck') flip(Math.sign(j));
    else if (records.length > 32) shiftFlock(Math.sign(j) * 32);
  },
  { passive: true },
);
function aboutPoint(e) {
  if (e.pointerType !== 'mouse' || view !== 'deck' || modal.open || reduced()) return;
  wanted = [(e.clientX / innerWidth - 0.5) * 2, (e.clientY / innerHeight - 0.5) * 2];
  if (slots[0]) {
    slots[0].style.setProperty('--light-x', 50 + wanted[0] * 61 + '%');
    slots[0].style.setProperty('--light-y', 15 + wanted[1] * 58 + '%');
  }
}
document.addEventListener('pointermove', aboutPoint, { passive: true });
document.addEventListener('pointerleave', () => (wanted = [0, 0]));
window.addEventListener('keydown', (e) => {
  if (modal.open || refreshing || e.ctrlKey || e.metaKey || e.altKey) return;
  if (e.key === 'Escape' && view !== 'deck') {
    switchView('deck');
    return;
  }
  if (e.target.matches('input,textarea')) return;
  if (e.key === '/') {
    e.preventDefault();
    $('#search').click();
  }
  if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
    const n = e.key === 'ArrowRight' ? 1 : -1;
    if (view === 'deck') flip(n);
    else if (view === 'flock') shiftFlock(n * 32);
  }
  if (e.key === 'n') $('#write').click();
});
let last = performance.now(),
  clock = 0;
function loop(timestamp) {
  const dt = Math.min(0.044, (timestamp - last) / 1000);
  last = timestamp;
  if (!document.hidden && !modal.open) {
    clock += dt;
    if (!reduced() && view === 'deck' && slots.length) {
      tilt[0] += (wanted[0] - tilt[0]) * (1 - Math.exp(-dt * 6));
      tilt[1] += (wanted[1] - tilt[1]) * (1 - Math.exp(-dt * 6));
      stack.style.translate = Math.round(tilt[0] * 4) + 'px ' + Math.round(tilt[1] * 4) + 'px';
    }
    flight.draw(clock, dt);
  }
  requestAnimationFrame(loop);
}
function remeasure() {
  positionNav();
  flight.resize();
}
window.addEventListener('resize', remeasure);
motionPreference.addEventListener('change', () => {
  stack.style.translate = '';
  flight.invalidate();
});
for (const type of ['pointermove', 'pointerup', 'pointercancel', 'pointerdown']) {
  main.addEventListener(
    type,
    () => {
      if (reduced()) flight.invalidate();
    },
    { passive: true },
  );
}
