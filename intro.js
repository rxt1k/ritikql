(function () {
  const el = document.getElementById("intro");
  if (!el || matchMedia("(prefers-reduced-motion: reduce)").matches) { el && el.remove(); return; }
  const cv = document.getElementById("introCv"), c = cv.getContext("2d");
  const W = cv.width = innerWidth, H = cv.height = innerHeight;
  const cell = Math.max(8, Math.round(Math.min(W, H) / 62));
  const S = Math.min(W, H) * 0.6, ox = (W - S) / 2, oy = (H - S) / 2 - S * 0.04;

  // ---- sample the cloud shape into LCD-style cells ----
  const off = document.createElement("canvas"); off.width = W; off.height = H;
  const o = off.getContext("2d");
  o.translate(ox, oy); o.scale(S / 64, S / 64);
  o.fill(new Path2D("M20 50a14 14 0 0 1-2-27.9A16 16 0 0 1 48.6 24 13 13 0 0 1 46 50z"));
  const img = o.getImageData(0, 0, W, H).data;
  const cells = [], cx = W / 2, cy = oy + S * 0.78;
  let maxD = 1;
  for (let y = 0; y < H; y += cell) for (let x = 0; x < W; x += cell) {
    const i = (Math.min(H - 1, y + (cell >> 1)) * W + Math.min(W - 1, x + (cell >> 1))) * 4 + 3;
    if (img[i] > 128) {
      const d = Math.hypot(x - cx, (y - cy) * 1.6);
      maxD = Math.max(maxD, d);
      cells.push({ x, y, d, a: Math.random() * 1.1 });
    }
  }
  cells.forEach(k => k.b = 2.6 + (k.d / maxD) * 1.8 + Math.random() * 0.5);

  // ---- text layout (single line, tucked under the cloud) ----
  const titleSize = Math.min(S * 0.14, W * 0.16);
  const titleY    = Math.min(oy + S + titleSize * 0.55, H - titleSize * 1.2);

  // ---- sample glyphs into the same cell grid as the cloud ----
  function sampleGlyphs(str, centerX, topY, size, grid) {
    const m = document.createElement("canvas").getContext("2d");
    const font = `900 ${size}px system-ui, -apple-system, Segoe UI, Roboto, sans-serif`;
    m.font = font;
    const tw = Math.ceil(m.measureText(str).width) + 8;
    const th = Math.ceil(size * 1.35);
    const tc = document.createElement("canvas");
    tc.width = tw; tc.height = th;
    const tx = tc.getContext("2d");
    tx.font = font;
    tx.textAlign = "center";
    tx.textBaseline = "middle";
    tx.fillStyle = "#fff";
    tx.fillText(str, tw / 2, th / 2);
    const data = tx.getImageData(0, 0, tw, th).data;
    const originX = Math.round(centerX - tw / 2);
    const originY = Math.round(topY);
    const out = [];
    for (let yy = 0; yy < th; yy += grid)
      for (let xx = 0; xx < tw; xx += grid) {
        const idx = (Math.min(th - 1, yy + (grid >> 1)) * tw + Math.min(tw - 1, xx + (grid >> 1))) * 4 + 3;
        if (data[idx] > 128) out.push({ x: originX + xx, y: originY + yy });
      }
    return out;
  }

  const tGrid = Math.max(5, Math.round(cell * 0.62));
  const titleCells = sampleGlyphs("RITIKQL", W / 2, titleY - titleSize * 0.65, titleSize, tGrid);

  // same scheduling as cloud cells
  titleCells.forEach(k => {
    const d = Math.hypot(k.x - cx, (k.y - cy) * 1.6);
    k.a = Math.random() * 1.1;
    k.b = 2.6 + (d / maxD) * 1.8 + Math.random() * 0.5;
  });

  // ---- dim background pixel grid ----
  const bg = document.createElement("canvas"); bg.width = W; bg.height = H;
  const g = bg.getContext("2d");
  g.fillStyle = "#05070a"; g.fillRect(0, 0, W, H);
  g.fillStyle = "rgba(255,255,255,.035)";
  for (let y = 0; y < H; y += cell) for (let x = 0; x < W; x += cell) g.fillRect(x, y, cell - 1, cell - 1);

  const sp = [], cw = cell / 3, bars = ["255,40,80", "40,255,120", "50,120,255"];
  let t0 = null, done = false;
  function finish() {
    if (done) return; done = true;
    el.classList.add("out");
    setTimeout(() => el.remove(), 1100);
  }
  el.addEventListener("click", finish);
  document.addEventListener("keydown", finish, { once: true });

  function drawCell(k, size, t) {
    const ap = Math.min(1, Math.max(0, (t - k.a) / 0.6));
    if (!ap) return;
    const b = Math.min(1, Math.max(0, (t - k.b) / 1.0));
    if (b >= 1) return;
    const alpha = ap * (1 - b * b);
    if (b > 0 && Math.random() < 0.02)
      sp.push({ x: k.x + size / 2, y: k.y, vx: (Math.random() - .5) * 30, vy: -40 - Math.random() * 90, l: 1 });
    if (b === 0) {
      for (let i = 0; i < 3; i++) {
        c.fillStyle = `rgba(${bars[i]},${alpha})`;
        c.fillRect(k.x + i * (size / 3), k.y, (size / 3) - 0.6, size - 1);
      }
    } else {
      const col = b < 0.4 ? `255,${110 + Math.random() * 50 | 0},30` : "90,25,8";
      c.fillStyle = `rgba(${col},${alpha})`;
      c.fillRect(k.x, k.y, size - 1, size - 1);
    }
  }

  function frame(ts) {
    if (done) return;
    if (t0 === null) t0 = ts;
    const t = (ts - t0) / 1000;
    c.drawImage(bg, 0, 0);

    for (const k of cells)      drawCell(k, cell,  t);
    for (const k of titleCells) drawCell(k, tGrid, t);

    for (let i = sp.length - 1; i >= 0; i--) {
      const p = sp[i]; p.x += p.vx / 60; p.y += p.vy / 60; p.l -= 0.014;
      if (p.l <= 0) { sp.splice(i, 1); continue; }
      c.fillStyle = `rgba(255,${120 + p.l * 100 | 0},40,${p.l})`;
      c.fillRect(p.x, p.y, 2, 2);
    }

    if (t > 5.2) return finish();
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
})();