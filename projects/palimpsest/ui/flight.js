function makeFlight(onPick) {
  const sky = $('#air'),
    ink = $('#bird'),
    target = $('#lead'),
    field = $('#flock'),
    targets = $('#birds');
  let a = sky.getContext('2d'),
    b = ink.getContext('2d'),
    W,
    H,
    small,
    sw,
    sh,
    x0,
    y0,
    dpr;
  let progress = 0,
    visibility = 0,
    mode = 'deck',
    items = [],
    total = 0,
    selected = 0,
    size = 0,
    hover = -1;
  let turn = 0,
    slide = 0,
    dragging = null,
    leadDrag = null,
    dx = 0,
    dy = 0,
    px = 0,
    py = 0,
    shine = 0;
  const TAU = Math.PI * 2;
  const dots = Array.from({ length: 100 }, (_, i) => ({
    x: (0.178 + i * 0.6180339) % 1,
    y: (0.618 + i * 0.3832145 + i * i * 0.127) % 1,
    r: 0.3 + ((i * 7.31) % 1),
    k: i * 0.127,
  }));
  function resize() {
    W = innerWidth;
    H = innerHeight;
    small = W <= 760;
    dpr = Math.min(2, devicePixelRatio || 1);
    for (const c of [sky, ink]) {
      c.width = Math.round(W * dpr);
      c.height = Math.round(H * dpr);
      c.getContext('2d').setTransform(dpr, 0, 0, dpr, 0, 0);
    }
    // Layout offsets are independent of the deck's animated scale, including during rotation.
    const pile = $('#stack');
    sw = pile.offsetWidth;
    sh = pile.offsetHeight;
    const offset = new DOMMatrixReadOnly(getComputedStyle(pile).transform);
    x0 = pile.offsetLeft + sw / 2 + offset.e;
    y0 = pile.offsetParent.offsetTop + pile.offsetTop + sh / 2 + offset.f;
    invalidate();
  }
  // A forked tail, two independently banked wings, a compact head and a pointed bill.
  // Local coordinates point east. The tip, wrist and trailing feathers follow different arcs.
  function swallow(ctx, x, y, span, angle, phase, opacity, bank = 0, detail = false) {
    if (span < 1 || opacity <= 0.005) return;
    const night = isNight(),
      color = night ? '#f8f8fa' : '#141416';
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle);
    ctx.scale(span / 105, span / 105);
    ctx.globalAlpha = opacity;
    function wing(side, offset, shade) {
      const flap = Math.sin(phase + offset),
        lag = Math.sin(phase + offset - 0.72);
      const near = side > 0,
        extension = (0.76 + 0.24 * flap) * (1 + bank * side * 0.16);
      const tipX = -31 - 12 * lag + (near ? -6 : 0),
        tipY = 62 * extension,
        elbowX = 14 + 3 * flap,
        elbowY = 25 * extension;
      ctx.save();
      ctx.scale(1, side);
      if (detail) {
        const g = ctx.createLinearGradient(3, 0, tipX, tipY);
        g.addColorStop(0, night ? '#c9cace' : '#23242a');
        g.addColorStop(0.53, night ? '#fdfdfd' : '#111114');
        g.addColorStop(1, night ? '#b4b4ba' : '#393940');
        ctx.fillStyle = g;
      } else ctx.fillStyle = color;
      ctx.globalAlpha *= shade;
      ctx.beginPath();
      ctx.moveTo(15, 0);
      ctx.bezierCurveTo(18, 7, elbowX + 3, elbowY - 4, elbowX, elbowY);
      ctx.bezierCurveTo(6, elbowY + 15 * (extension + 0.08), -16, tipY - 3, tipX, tipY);
      ctx.quadraticCurveTo(tipX + 9, tipY - 6, -14, elbowY + 6);
      ctx.lineTo(-17, elbowY + 8);
      ctx.quadraticCurveTo(-10, elbowY + 1, -9, elbowY - 3);
      ctx.lineTo(-11, elbowY - 2);
      ctx.quadraticCurveTo(-5, 12, -15, 3);
      ctx.lineTo(-11, 0);
      ctx.closePath();
      ctx.fill();
      if (detail) {
        ctx.strokeStyle = night ? '#6a6b763d' : '#a0a0b329';
        ctx.lineWidth = 0.42;
        for (let j = 0; j < 5; j++) {
          ctx.beginPath();
          ctx.moveTo(-5 + j * 3, elbowY - 2);
          ctx.quadraticCurveTo(0 + j * 2, elbowY + 10, tipX + 4 + j * 4, tipY - 3 - j * 1.6);
          ctx.stroke();
        }
      }
      ctx.restore();
    }
    wing(1, 0.4, detail ? 0.82 : 0.93);
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(36, -0.5);
    ctx.lineTo(29, 1.9);
    ctx.bezierCurveTo(21, 8, 7, 9, -6, 6);
    ctx.quadraticCurveTo(-17, 5, -23, 4.7);
    ctx.quadraticCurveTo(-38, 8, -55, 20 + bank * 6);
    ctx.quadraticCurveTo(-47, 11, -29, 0.2);
    ctx.quadraticCurveTo(-44, -10, -58, -15 - bank * 6);
    ctx.quadraticCurveTo(-36, -12, -22, -4.2);
    ctx.bezierCurveTo(-11, -3, 0, -10, 15, -6.8);
    ctx.quadraticCurveTo(24, -11, 29, -3.2);
    ctx.closePath();
    ctx.fill();
    wing(-1, 0, 1);
    if (detail) {
      ctx.beginPath();
      ctx.fillStyle = night ? '#33343a' : '#dfdfe4';
      ctx.arc(24, -3, 1.05, 0, TAU);
      ctx.fill();
      ctx.strokeStyle = night ? '#96969e' : '#44444a';
      ctx.lineWidth = 0.6;
      ctx.beginPath();
      ctx.moveTo(24, 3);
      ctx.quadraticCurveTo(17, 7, 7, 6);
      ctx.stroke();
    }
    ctx.restore();
  }
  function bind(list, index) {
    total = list.length;
    selected = total > 32 ? Math.floor(index / 32) * 32 : index;
    hover = -1;
    targets.replaceChildren();
    size = total > 32 ? Math.min(32, total - selected) : total;
    items = Array.from({ length: size }, (_, i) => {
      const row = list[(selected + i) % total],
        btn = document.createElement('button');
      btn.setAttribute('aria-label', row.title);
      btn.dataset.i = i;
      btn.onfocus = () => focusBird(i);
      btn.onblur = () => focusBird(-1);
      btn.onpointerenter = (e) => {
        if (e.pointerType === 'mouse' && !dragging) focusBird(i);
      };
      btn.onpointerleave = () => {
        if (!dragging) focusBird(-1);
      };
      btn.onclick = (e) => {
        if (e.detail === 0) onPick((selected + i) % total);
      };
      targets.append(btn);
      return { row, btn, s: 0, l: 0, x: 0, y: 0, theta: 0 };
    });
    focusBird(-1);
    $('.flockGuide').textContent =
      total > size ? '左右划动换一群，轻触燕子展开记忆' : '轻触一只燕子，读它带来的那一页';
  }
  function focusBird(i) {
    hover = i;
    invalidate();
    const info = $('#focusTitle'),
      r = items[i]?.row;
    $('#focusTitle i').textContent = r ? prettyDate(r, true) : 'Memories';
    $('#focusTitle span').textContent = r
      ? r.title
      : size < total
        ? selected + 1 + ' — ' + (((selected + size - 1) % total) + 1) + ' / ' + total
        : total + ' 篇记忆';
    if (!reduced() && mode === 'flock')
      info.animate(
        [
          { opacity: 0.15, transform: 'translate(-50%,-40%)' },
          { opacity: 1, transform: 'translate(-50%,-50%)' },
        ],
        { duration: 260, easing: 'ease-out' },
      );
  }
  target.onpointerdown = (e) => {
    if (e.button !== 0) return;
    leadDrag = { x: e.clientX, y: e.clientY };
    target.setPointerCapture(e.pointerId);
  };
  target.onpointermove = (e) => {
    if (leadDrag) {
      dx = e.clientX - leadDrag.x;
      dy = e.clientY - leadDrag.y;
    }
  };
  target.onpointerup = (e) => {
    if (leadDrag) {
      leadDrag = null;
      dx = dy = 0;
      switchView('flock');
    }
  };
  target.onpointercancel = () => {
    leadDrag = null;
    dx = dy = 0;
  };
  target.onclick = (e) => {
    if (!e.detail) switchView('flock');
  };
  field.onpointerdown = (e) => {
    if (e.button !== 0) return;
    dragging = { x: e.clientX, y: e.clientY, v: 0, initial: turn, i: e.target.dataset.i };
    field.setPointerCapture(e.pointerId);
  };
  field.onpointermove = (e) => {
    if (!dragging) return;
    const next = dragging.initial + (e.clientX - dragging.x) * 0.007;
    dragging.v = (next - turn) * 0.9;
    turn = next;
  };
  field.onpointerup = (e) => {
    if (!dragging) return;
    const p = dragging;
    dragging = null;
    slide = p.v;
    if (Math.hypot(e.clientX - p.x, e.clientY - p.y) < 10 && p.i != null)
      onPick((selected + Number(p.i)) % total);
    else if (total > size && Math.abs(e.clientX - p.x) > 62) shiftFlock(p.x - e.clientX);
    else focusBird(-1);
  };
  field.onpointercancel = () => (dragging = null);
  let dirty = true;
  function invalidate() {
    dirty = true;
  }
  function draw(t, dt) {
    const quiet = reduced();
    if (quiet) t = 0;
    if (!dirty && (quiet || ((mode === 'index' || !total) && visibility < 0.002))) return;
    dirty = false;
    const blend = (rate) => (quiet ? 1 : 1 - Math.exp(-dt * rate));
    progress += ((mode === 'flock' ? 1 : 0) - progress) * blend(4.6);
    visibility += ((mode === 'index' || !total ? 0 : 1) - visibility) * blend(7);
    const m = progress,
      night = isNight(),
      stroke = night ? '232,232,242' : '25,25,32';
    const C = W * 0.5,
      D = H * (small ? 0.49 : 0.485),
      radius = Math.min(W * (small ? 0.439 : 0.32), H * (small ? 0.298 : 0.35));
    const portrait = small && H >= W;
    const span = Math.min(sw * (portrait ? 0.25 : 0.287), W * 0.1 + (portrait ? 26 : 0));
    const tx = Math.min(W - span * 0.69, x0 + sw * (portrait ? 0.64 : 0.99));
    const ty = portrait
      ? Math.max((H <= 735 ? 95 : 116) + span * 0.56, y0 - sh * 0.713)
      : y0 - sh * 0.455;
    px += ((leadDrag ? dx : 0) - px) * blend(13);
    py += ((leadDrag ? dy : 0) - py) * blend(13);
    const bx = tx + px + Math.sin(t * 0.97) * span * 0.08,
      by = ty + py + Math.sin(t * 1.5) * span * 0.085;
    a.clearRect(0, 0, W, H);
    b.clearRect(0, 0, W, H);
    if (visibility < 0.002) return;
    const alpha = visibility * (1 - m);
    const pulse = quiet ? 1 : 1 + Math.sin(t * 0.66) * 0.035;
    if (!dragging && !quiet) {
      turn += slide;
      slide *= Math.exp(-dt * 6);
      if (hover < 0) turn += dt * 0.087;
    }
    shine += ((target.matches(':hover') ? 1 : 0) - shine) * blend(6);
    for (let i = 0; i < dots.length; i++) {
      const d = dots[i],
        x = d.x * W,
        y = d.y * H;
      const f = (1 - (Math.abs(x - C) / W) * 1.28) * (0.6 + 0.4 * Math.sin(t * 0.46 + i * 3));
      a.fillStyle = 'rgba(' + stroke + ',' + f * (0.22 + 0.24 * m) * visibility + ')';
      a.beginPath();
      a.arc(
        x + Math.sin(t * 0.14 + d.k) * 11,
        y + Math.cos(t * 0.28 + d.k) * 7,
        d.r * (small ? 0.51 : 0.74),
        0,
        TAU,
      );
      a.fill();
    }
    if (alpha > 0.008) {
      const theta = -0.31 + 0.075 * Math.sin(t * 0.85);
      // Curves stay attached to each moving corner, even during a drag.
      const birdSpan = span * (1 + 0.1 * shine) * (1 - m * 0.54);
      const endX = bx + birdSpan * 0.34 * Math.cos(theta),
        endY = by + birdSpan * 0.34 * Math.sin(theta);
      const pins = $$('#stack .pin');
      pins.forEach((pin, i) => {
        const r = pin.getBoundingClientRect();
        if (!r.width) return;
        const x = r.left + r.width / 2,
          y = r.top + r.height / 2,
          distance = Math.hypot(endX - x, endY - y);
        const sag =
          (small ? 24 : Math.min(90, Math.max(15, 84 - distance * 0.096))) * (0.45 + i * 0.29) +
          Math.sin(t * 1.5 + i) * 5;
        const line = i === 0 ? b : a;
        line.beginPath();
        line.moveTo(x, y);
        line.quadraticCurveTo((endX + x) * 0.5, (endY + y) * 0.5 + sag, endX, endY);
        line.lineWidth = 0.9;
        line.strokeStyle = 'rgba(' + stroke + ',' + alpha * (0.7 - i * 0.085) + ')';
        line.stroke();
      });
      // The bill and a short loose end sit above the tether.
      b.strokeStyle = 'rgba(' + stroke + ',' + alpha * 0.51 + ')';
      b.lineWidth = 0.78;
      b.beginPath();
      b.moveTo(endX, endY);
      b.bezierCurveTo(
        endX + span * 0.035,
        endY + span * 0.3,
        endX + span * 0.34,
        endY + span * 0.25,
        endX + span * 0.22,
        endY + span * 0.57 + 7 * Math.sin(t * 2),
      );
      b.stroke();
      swallow(b, bx, by, birdSpan, theta, t * 3.6 + 0.35 * Math.sin(t * 1.7), alpha, 0.77, true);
      target.style.transform = 'translate(' + (bx - span * 0.55) + 'px,' + (by - span * 0.57) + 'px)';
      target.style.width = target.style.height = span * 1.1 + 'px';
    }
    if (m < 0.003) return;
    for (let j = 0; j < 13; j++) {
      a.strokeStyle = 'rgba(' + stroke + ',' + (0.047 + 0.024 * (j % 4)) * m * visibility + ')';
      a.lineWidth = 0.62;
      a.beginPath();
      for (let k = 0; k < 58; k++) {
        const q = k / 57,
          theta = turn * 1.8 + j * 0.49 + q * 2.82,
          rad = radius * (0.2 + q * q * (0.51 + (j % 5) * 0.053));
        const x = C + Math.cos(theta) * rad,
          y = D + Math.sin(theta) * rad * 0.95;
        if (k === 0) a.moveTo(x, y);
        else a.lineTo(x, y);
      }
      a.stroke();
    }
    for (let i = 0; i < size; i++) {
      const o = items[i],
        f = (i * 0.618033989) % 1,
        u = (i + 0.5) / size;
      const delay = (i % 5) * 0.08,
        l = Math.max(0, Math.min(1, (m - delay) / (1 - delay)));
      const q = l * l * (3 - 2 * l),
        theta = turn + u * TAU + f * 0.28 + (1 - q) * 1.1;
      const r = radius * (size < 9 ? 0.73 : 0.43 + f * 0.52) * pulse;
      const x = C + Math.cos(theta) * r,
        y = D + Math.sin(theta) * r * 0.97;
      const xp = bx + (x - bx) * q + Math.sin(Math.PI * q) * radius * 0.34 * Math.cos(theta + 1),
        yp = by + (y - by) * q + Math.sin(Math.PI * q) * radius * 0.28 * Math.sin(theta + 1);
      const angle = theta + Math.PI * 0.5 + Math.sin(i * 21) * 0.21 - 0.18 + (1 - q) * 1.4;
      o.s += ((hover === i ? 1 : 0) - o.s) * blend(9);
      const sz =
        (small ? Math.min(36, radius * 0.185) : Math.min(55, radius * 0.18)) *
        (0.65 + 0.51 * f) *
        (1 + o.s * 0.66);
      const opacity = visibility * q * (hover < 0 ? 0.48 + f * 0.52 : 0.24 + 0.76 * o.s);
      const tail = sz * 0.3;
      a.beginPath();
      a.moveTo(xp - tail * Math.cos(angle), yp - tail * Math.sin(angle));
      a.quadraticCurveTo(
        xp + Math.sin(theta) * r * 0.5,
        yp - Math.cos(theta) * r * 0.5,
        C + Math.cos(theta - 1.13) * r * 0.43,
        D + Math.sin(theta - 1.13) * r * 0.43,
      );
      a.strokeStyle = 'rgba(' + stroke + ',' + opacity * (0.095 + 0.56 * o.s) + ')';
      a.lineWidth = 0.7;
      a.stroke();
      swallow(a, xp, yp, sz, angle, t * (3.1 + f * 1.9) + i * 4.6, opacity, 0.36);
      const touch = Math.max(30, sz * 1.16);
      o.btn.style.width = o.btn.style.height = touch + 'px';
      o.btn.style.transform = 'translate(' + (xp - touch / 2) + 'px,' + (yp - touch / 2) + 'px)';
    }
  }
  return {
    resize,
    draw,
    bind,
    invalidate,
    view(v) {
      invalidate();
      mode = v;
      hover = -1;
      target.hidden = v !== 'deck' || !total;
      dragging = null;
      leadDrag = null;
      dx = dy = 0;
    },
  };
}
