/* GEON STUDIO — 🎨 아트 캔버스 (Pro Draw)
   브러시 5종 + 페인트통 + 스포이드 · 좌우 대칭 · 레이어 4 · 되돌리기/다시하기
   두 손가락 핀치 줌·이동(0.6×~4×) · 이미지 붙여넣기 · 타임랩스 · 내 팔레트 · 내 보관함 */
(function () {
  'use strict';
  const U = GS.util;
  const W = 1024, H = 1024;
  // 되돌리기 한도: 기기 메모리에 맞춰 넉넉하게 (사실상 무제한에 가까운 60단계)
  const UNDO_MAX = (typeof navigator !== 'undefined' && navigator.deviceMemory && navigator.deviceMemory <= 4) || (typeof window !== 'undefined' && window.innerWidth < 700) ? 30 : 60;

  let inited = false;
  let layers = [];
  let activeId = null;
  let layerSeq = 0;
  const undoStack = [];
  const redoStack = [];
  let scratch, sctx;
  let stroke = null;
  let floating = null;
  let fDrag = null;
  /* 확대/이동(핀치 줌) 상태 */
  const ZOOM_MIN = 0.6, ZOOM_MAX = 4.0;
  const view = { zoom: 1, tx: 0, ty: 0 };
  const pointers = new Map(); // pointerId → { x, y } (화면 좌표)
  let pinch = null; // { a, b, lastDist, lastMid }
  const timelapse = { frames: [], max: 160 };
  const tlBuf = U.makeCanvas(512, 512);
  const state = {
    tool: 'pencil',
    color: '#a78bfa',
    size: 12,
    opacity: 1,
    smooth: 0.35,
    symmetry: false,
  };
  const el = {};
  let appRef = null;

  /* ---------------- 레이어 ---------------- */
  function createLayer(name) {
    layerSeq++;
    const canvas = U.makeCanvas(W, H);
    const ctx = canvas.getContext('2d');
    return {
      id: U.uid(),
      name: name || '레이어 ' + layerSeq,
      visible: true,
      opacity: 1,
      canvas,
      ctx,
      frozen: U.copyCanvas(canvas),
    };
  }
  function activeLayer() {
    return layers.find((l) => l.id === activeId) || layers[layers.length - 1];
  }
  function refreshFrozen(layer) {
    layer.frozen = U.copyCanvas(layer.canvas);
  }

  /* ---------------- 되돌리기 ---------------- */
  function captureState() {
    return {
      layers: layers.map((l) => ({ id: l.id, name: l.name, visible: l.visible, opacity: l.opacity, frozen: l.frozen })),
      activeId,
    };
  }
  function pushUndo() {
    undoStack.push(captureState());
    if (undoStack.length > UNDO_MAX) undoStack.shift();
    redoStack.length = 0;
    updateUndoUI();
  }
  function restoreState(s) {
    layers = s.layers.map((sl) => {
      const existing = layers.find((l) => l.id === sl.id);
      const canvas = existing ? existing.canvas : U.makeCanvas(W, H);
      const ctx = canvas.getContext('2d');
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = 'source-over';
      ctx.clearRect(0, 0, W, H);
      ctx.drawImage(sl.frozen, 0, 0);
      return { id: sl.id, name: sl.name, visible: sl.visible, opacity: sl.opacity, canvas, ctx, frozen: sl.frozen };
    });
    activeId = s.activeId && layers.some((l) => l.id === s.activeId) ? s.activeId : layers[layers.length - 1].id;
    if (floating) cancelFloating(true);
    renderLayerList();
    render();
    pushTimelapse();
  }
  function doUndo() {
    if (!undoStack.length) return false;
    redoStack.push(captureState());
    restoreState(undoStack.pop());
    updateUndoUI();
    return true;
  }
  function doRedo() {
    if (!redoStack.length) return false;
    undoStack.push(captureState());
    restoreState(redoStack.pop());
    updateUndoUI();
    return true;
  }
  function updateUndoUI() {
    if (el.undoBtn) el.undoBtn.disabled = undoStack.length === 0;
    if (el.redoBtn) el.redoBtn.disabled = redoStack.length === 0;
  }

  /* ---------------- 렌더 ---------------- */
  function strokeAlpha(tool, opacity) {
    if (tool === 'marker') return opacity * 0.5;
    return opacity;
  }
  function render() {
    const vctx = el.viewCtx;
    vctx.setTransform(1, 0, 0, 1, 0, 0);
    vctx.globalAlpha = 1;
    vctx.globalCompositeOperation = 'source-over';
    vctx.fillStyle = '#ffffff';
    vctx.fillRect(0, 0, W, H);
    for (const l of layers) {
      if (!l.visible || l.opacity <= 0) continue;
      vctx.globalAlpha = l.opacity;
      vctx.drawImage(l.canvas, 0, 0);
    }
    vctx.globalAlpha = 1;
    if (stroke && stroke.tool !== 'eraser') {
      vctx.globalAlpha = strokeAlpha(stroke.tool, stroke.opacity);
      vctx.drawImage(scratch, 0, 0);
      vctx.globalAlpha = 1;
    }
    if (floating) {
      vctx.save();
      vctx.translate(floating.x, floating.y);
      vctx.rotate(floating.rot);
      vctx.drawImage(floating.img, -floating.w / 2, -floating.h / 2, floating.w, floating.h);
      vctx.restore();
    }
    drawOverlay();
  }
  function drawOverlay() {
    const octx = el.overlayCtx;
    octx.setTransform(1, 0, 0, 1, 0, 0);
    octx.clearRect(0, 0, W, H);
    if (state.symmetry) {
      octx.save();
      octx.strokeStyle = 'rgba(139,109,250,.8)';
      octx.lineWidth = 3;
      octx.setLineDash([18, 14]);
      octx.shadowColor = 'rgba(167,139,250,.95)';
      octx.shadowBlur = 12;
      octx.beginPath();
      octx.moveTo(W / 2, 0);
      octx.lineTo(W / 2, H);
      octx.stroke();
      octx.restore();
      // 가이드 화살표 (좌우 거울 느낌)
      octx.save();
      octx.fillStyle = 'rgba(139,109,250,.75)';
      octx.font = 'bold 26px sans-serif';
      octx.textAlign = 'center';
      octx.fillText('◀  좌우 대칭  ▶', W / 2, 40);
      octx.restore();
    }
    if (floating) {
      octx.save();
      octx.translate(floating.x, floating.y);
      octx.rotate(floating.rot);
      const hw = floating.w / 2, hh = floating.h / 2;
      octx.strokeStyle = '#38bdf8';
      octx.lineWidth = 3.5;
      octx.setLineDash([14, 9]);
      octx.strokeRect(-hw, -hh, floating.w, floating.h);
      octx.setLineDash([]);
      octx.beginPath();
      octx.moveTo(0, -hh);
      octx.lineTo(0, -hh - 50);
      octx.stroke();
      const handles = [[-hw, -hh], [hw, -hh], [hw, hh], [-hw, hh], [0, -hh - 50]];
      for (const [hx, hy] of handles) {
        octx.beginPath();
        octx.arc(hx, hy, 17, 0, Math.PI * 2);
        octx.fillStyle = '#0f1118';
        octx.fill();
        octx.lineWidth = 4.5;
        octx.strokeStyle = '#38bdf8';
        octx.stroke();
        octx.beginPath();
        octx.arc(hx, hy, 5.5, 0, Math.PI * 2);
        octx.fillStyle = '#38bdf8';
        octx.fill();
      }
      octx.restore();
    }
  }

  /* ---------------- 좌표 ---------------- */
  function toCanvas(e) {
    // getBoundingClientRect 는 확대·이동(transform)된 화면 사각형을 그대로 반영하므로
    // 확대/이동 상태에서도 정확히 캔버스 내부 픽셀 좌표(0~1023)로 바뀐다.
    const r = el.view.getBoundingClientRect();
    return {
      x: ((e.clientX - r.left) / r.width) * W,
      y: ((e.clientY - r.top) / r.height) * H,
    };
  }

  /* ---------------- 확대/이동 (두 손가락 핀치 줌 · 이동, Ctrl+휠) ---------------- */
  function applyView() {
    if (el.zoomer) el.zoomer.style.transform = 'translate(' + view.tx.toFixed(2) + 'px,' + view.ty.toFixed(2) + 'px) scale(' + view.zoom.toFixed(4) + ')';
  }
  function clampView() {
    if (!el.wrap) return;
    const w = el.wrap.clientWidth, h = el.wrap.clientHeight;
    if (!w || !h) return;
    if (view.zoom <= 1) {
      // 축소했을 때는 가운데 정렬
      view.tx = (w - w * view.zoom) / 2;
      view.ty = (h - h * view.zoom) / 2;
    } else {
      // 확대했을 때는 빈 여백이 생기지 않게 이동 범위 제한
      view.tx = U.clamp(view.tx, w - w * view.zoom, 0);
      view.ty = U.clamp(view.ty, h - h * view.zoom, 0);
    }
  }
  function isDefaultView() {
    return Math.abs(view.zoom - 1) < 0.005 && Math.abs(view.tx) < 0.5 && Math.abs(view.ty) < 0.5;
  }
  function updateZoomUI() {
    if (el.zoomBadge) el.zoomBadge.textContent = Math.round(view.zoom * 100) + '%';
    if (el.zoomReset) el.zoomReset.disabled = isDefaultView();
    if (el.zoomHud) el.zoomHud.classList.toggle('is-zoomed', !isDefaultView());
  }
  function commitView() {
    clampView();
    applyView();
    updateZoomUI();
  }
  function zoomAround(localX, localY, nextZoom) {
    nextZoom = U.clamp(nextZoom, ZOOM_MIN, ZOOM_MAX);
    if (Math.abs(nextZoom - view.zoom) < 0.0001) return;
    const ratio = nextZoom / view.zoom;
    view.zoom = nextZoom;
    view.tx = localX - (localX - view.tx) * ratio;
    view.ty = localY - (localY - view.ty) * ratio;
    commitView();
  }
  function resetView() {
    view.zoom = 1;
    view.tx = 0;
    view.ty = 0;
    applyView();
    updateZoomUI();
  }
  function startPinch() {
    const ids = Array.from(pointers.keys());
    const pa = pointers.get(ids[0]), pb = pointers.get(ids[1]);
    if (!pa || !pb) { pinch = null; return; }
    pinch = {
      a: ids[0],
      b: ids[1],
      lastDist: Math.max(1, Math.hypot(pa.x - pb.x, pa.y - pb.y)),
      lastMid: { x: (pa.x + pb.x) / 2, y: (pa.y + pb.y) / 2 },
    };
  }
  function movePinch() {
    if (!pinch) return;
    const pa = pointers.get(pinch.a), pb = pointers.get(pinch.b);
    if (!pa || !pb) return;
    const r = el.wrap.getBoundingClientRect();
    const dist = Math.max(1, Math.hypot(pa.x - pb.x, pa.y - pb.y));
    const mid = { x: (pa.x + pb.x) / 2, y: (pa.y + pb.y) / 2 };
    const m0 = { x: pinch.lastMid.x - r.left, y: pinch.lastMid.y - r.top };
    const m1 = { x: mid.x - r.left, y: mid.y - r.top };
    const nextZoom = U.clamp(view.zoom * (dist / pinch.lastDist), ZOOM_MIN, ZOOM_MAX);
    // 직전 두 손가락 중심(m0) 아래에 있던 그림 좌표가 새 중심(m1)으로 따라오도록 배율·이동을 함께 계산
    const bx = (m0.x - view.tx) / view.zoom;
    const by = (m0.y - view.ty) / view.zoom;
    view.zoom = nextZoom;
    view.tx = m1.x - bx * nextZoom;
    view.ty = m1.y - by * nextZoom;
    pinch.lastDist = dist;
    pinch.lastMid = mid;
    commitView();
  }
  function onWheel(e) {
    if (!(e.ctrlKey || e.metaKey)) return;
    if (U.isModalOpen()) return;
    e.preventDefault();
    const r = el.wrap.getBoundingClientRect();
    const factor = e.deltaMode === 1 ? (e.deltaY < 0 ? 1.12 : 1 / 1.12) : Math.exp(-U.clamp(e.deltaY, -300, 300) * 0.002);
    zoomAround(e.clientX - r.left, e.clientY - r.top, view.zoom * factor);
  }

  /* ---------------- 브러시 ---------------- */
  function stampPencil(ctx, a, b, c, d, size, color) {
    const dist = Math.hypot(c - a, d - b);
    const step = Math.max(1.15, size * 0.22);
    const n = Math.max(1, Math.ceil(dist / step));
    const s = Math.max(1.3, size * 0.36);
    ctx.fillStyle = color;
    const spread = size * 0.6;
    for (let i = 0; i < n; i++) {
      const f = n === 1 ? 0.5 : i / (n - 1);
      const x = a + (c - a) * f, y = b + (d - b) * f;
      for (let k = 0; k < 3; k++) {
        const jx = x + (Math.random() - 0.5) * spread;
        const jy = y + (Math.random() - 0.5) * spread;
        ctx.globalAlpha = 0.2 + Math.random() * 0.3;
        ctx.fillRect(jx - s / 2, jy - s / 2, s, s);
      }
    }
  }
  function stampSpray(ctx, a, b, c, d, size, color) {
    const dist = Math.hypot(c - a, d - b);
    const r = Math.max(2, size / 2);
    const count = Math.min(900, Math.max(6, Math.round(dist * r * 0.55 + 4)));
    ctx.fillStyle = color;
    for (let i = 0; i < count; i++) {
      const f = Math.random();
      const cx = a + (c - a) * f, cy = b + (d - b) * f;
      const ang = Math.random() * Math.PI * 2;
      const rad = Math.pow(Math.random(), 0.62) * r * 1.05;
      ctx.globalAlpha = 0.06 + Math.random() * 0.16;
      const pr = 0.6 + Math.random() * 1.7;
      ctx.beginPath();
      ctx.arc(cx + Math.cos(ang) * rad, cy + Math.sin(ang) * rad, pr, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  function drawSegment(p0, p1) {
    const t = stroke.tool;
    const size = stroke.size, color = stroke.color;
    const pairs = stroke.sym
      ? [[p0.x, p0.y, p1.x, p1.y], [W - 1 - p0.x, p0.y, W - 1 - p1.x, p1.y]]
      : [[p0.x, p0.y, p1.x, p1.y]];
    if (t === 'eraser') {
      const ctx = activeLayer().ctx;
      ctx.save();
      ctx.globalCompositeOperation = 'destination-out';
      ctx.globalAlpha = 1;
      ctx.strokeStyle = '#000';
      ctx.fillStyle = '#000';
      ctx.lineWidth = size;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      for (const [a, b, c, d] of pairs) {
        ctx.beginPath();
        ctx.moveTo(a, b);
        ctx.lineTo(c, d);
        ctx.stroke();
      }
      ctx.restore();
      return;
    }
    const ctx = sctx;
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = color;
    ctx.lineWidth = size;
    for (const [a, b, c, d] of pairs) {
      if (t === 'ink' || t === 'marker') {
        ctx.globalAlpha = 1;
        ctx.beginPath();
        ctx.moveTo(a, b);
        ctx.lineTo(c, d);
        ctx.stroke();
      } else if (t === 'pencil') {
        stampPencil(ctx, a, b, c, d, size, color);
      } else if (t === 'spray') {
        stampSpray(ctx, a, b, c, d, size, color);
      }
    }
    ctx.restore();
  }
  function drawDot(p) {
    const t = stroke.tool;
    const size = stroke.size, color = stroke.color;
    const pts = stroke.sym ? [p, { x: W - 1 - p.x, y: p.y }] : [p];
    if (t === 'eraser') {
      const ctx = activeLayer().ctx;
      ctx.save();
      ctx.globalCompositeOperation = 'destination-out';
      ctx.fillStyle = '#000';
      for (const q of pts) {
        ctx.beginPath();
        ctx.arc(q.x, q.y, size / 2, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
      return;
    }
    const ctx = sctx;
    ctx.save();
    if (t === 'pencil') {
      for (const q of pts) stampPencil(ctx, q.x, q.y, q.x + 0.01, q.y, size, color);
    } else if (t === 'spray') {
      for (const q of pts) stampSpray(ctx, q.x, q.y, q.x + 0.01, q.y, size, color);
    } else {
      ctx.fillStyle = color;
      ctx.globalAlpha = 1;
      for (const q of pts) {
        ctx.beginPath();
        ctx.arc(q.x, q.y, size / 2, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();
  }

  /* ---------------- 포인터: 그리기 / 두 손가락 핀치 ---------------- */
  /* 한 손가락으로 그리던 획을 점 하나 남기지 않고 조용히 취소 (두 번째 손가락이 닿는 순간) */
  function cancelStroke() {
    if (!stroke) return;
    const layer = activeLayer();
    stroke = null;
    sctx.setTransform(1, 0, 0, 1, 0, 0);
    sctx.globalAlpha = 1;
    sctx.globalCompositeOperation = 'source-over';
    sctx.clearRect(0, 0, W, H);
    if (layer) {
      // 지우개는 레이어에 바로 그려지므로 획 시작 전 상태(frozen)로 되돌린다
      layer.ctx.save();
      layer.ctx.setTransform(1, 0, 0, 1, 0, 0);
      layer.ctx.globalAlpha = 1;
      layer.ctx.globalCompositeOperation = 'source-over';
      layer.ctx.clearRect(0, 0, W, H);
      layer.ctx.drawImage(layer.frozen, 0, 0);
      layer.ctx.restore();
    }
    if (undoStack.length) undoStack.pop(); // 획 시작 때 쌓인 되돌리기 한 단계 제거
    updateUndoUI();
    render();
  }

  function onPointerDown(e) {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    if (U.isModalOpen()) return;
    e.preventDefault();
    try { el.view.setPointerCapture(e.pointerId); } catch (err) {}
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (pointers.size >= 2) {
      // 두 손가락: 그리던 한 손가락 획은 취소하고 핀치 줌·이동 시작
      if (stroke) cancelStroke();
      if (fDrag) fDrag = null;
      if (pointers.size === 2) startPinch();
      return;
    }
    if (e.pointerType !== 'mouse' && !e.isPrimary) return;
    const pt = toCanvas(e);
    if (e.pointerType === 'pen' && e.pressure) { /* 압력은 참고만 */ }
    if (floating) {
      startFloatingDrag(e, pt);
      return;
    }
    if (state.tool === 'bucket') { doFloodFill(pt); return; }
    if (state.tool === 'picker') { doPickColor(pt); return; }
    pushUndo();
    sctx.setTransform(1, 0, 0, 1, 0, 0);
    sctx.globalAlpha = 1;
    sctx.globalCompositeOperation = 'source-over';
    sctx.clearRect(0, 0, W, H);
    stroke = {
      tool: state.tool,
      color: state.color,
      size: state.size,
      opacity: state.opacity,
      smooth: state.smooth,
      sym: state.symmetry,
      pointerId: e.pointerId,
      cur: { x: pt.x, y: pt.y },
      raw: { x: pt.x, y: pt.y },
      start: pt,
      moved: false,
    };
  }
  function processPoint(px, py) {
    const k = 1 - stroke.smooth * 0.86;
    const nx = stroke.cur.x + (px - stroke.cur.x) * k;
    const ny = stroke.cur.y + (py - stroke.cur.y) * k;
    const dx = nx - stroke.cur.x, dy = ny - stroke.cur.y;
    if (Math.hypot(dx, dy) < 0.4) return;
    drawSegment(stroke.cur, { x: nx, y: ny });
    stroke.cur.x = nx;
    stroke.cur.y = ny;
    stroke.raw.x = px;
    stroke.raw.y = py;
    stroke.moved = true;
    render();
  }
  function onPointerMove(e) {
    if (pointers.has(e.pointerId)) pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pinch) { e.preventDefault(); movePinch(); return; }
    if (fDrag && e.pointerId === fDrag.pointerId) { moveFloatingDrag(e); return; }
    if (stroke && e.pointerId === stroke.pointerId) {
      e.preventDefault();
      const evs = e.getCoalescedEvents ? e.getCoalescedEvents() : [];
      const list = evs.length ? evs : [e];
      for (const ev of list) {
        const r = el.view.getBoundingClientRect();
        processPoint(((ev.clientX - r.left) / r.width) * W, ((ev.clientY - r.top) / r.height) * H);
      }
    }
  }
  function onPointerUp(e) {
    pointers.delete(e.pointerId);
    if (pinch) {
      // 핀치가 끝나면 남은 손가락으로는 이어 그리지 않는다 (손을 떼고 다시 터치)
      if (pointers.size < 2) pinch = null;
      return;
    }
    if (fDrag && e.pointerId === fDrag.pointerId) { fDrag = null; return; }
    if (!stroke || e.pointerId !== stroke.pointerId) return;
    e.preventDefault();
    if (!stroke.moved) {
      drawDot(stroke.start);
    } else {
      drawSegment(stroke.cur, stroke.raw);
    }
    const layer = activeLayer();
    if (stroke.tool !== 'eraser') {
      layer.ctx.save();
      layer.ctx.setTransform(1, 0, 0, 1, 0, 0);
      layer.ctx.globalAlpha = strokeAlpha(stroke.tool, stroke.opacity);
      layer.ctx.globalCompositeOperation = 'source-over';
      layer.ctx.drawImage(scratch, 0, 0);
      layer.ctx.restore();
      sctx.clearRect(0, 0, W, H);
    }
    stroke = null;
    refreshFrozen(layer);
    render();
    pushTimelapse();
  }
  function onPointerCancel(e) {
    pointers.delete(e.pointerId);
    if (pinch) {
      if (pointers.size < 2) pinch = null;
      return;
    }
    if (fDrag && e.pointerId === fDrag.pointerId) { fDrag = null; return; }
    if (stroke && e.pointerId === stroke.pointerId) {
      // 그리던 획은 그대로 확정
      onPointerUp(e);
    }
  }

  /* ---------------- 페인트통 ---------------- */
  function compositeImageData() {
    const c = U.makeCanvas(W, H);
    const cx = c.getContext('2d');
    cx.fillStyle = '#ffffff';
    cx.fillRect(0, 0, W, H);
    for (const l of layers) {
      if (!l.visible || l.opacity <= 0) continue;
      cx.globalAlpha = l.opacity;
      cx.drawImage(l.canvas, 0, 0);
    }
    cx.globalAlpha = 1;
    return cx.getImageData(0, 0, W, H);
  }
  function computeFillMask(imgData, sx, sy, tol) {
    const data = imgData.data;
    const w = W, h = H;
    const mask = new Uint8Array(w * h);
    sx = Math.floor(sx); sy = Math.floor(sy);
    if (sx < 0 || sy < 0 || sx >= w || sy >= h) return mask;
    const i0 = (sy * w + sx) * 4;
    const tr = data[i0], tg = data[i0 + 1], tb = data[i0 + 2], ta = data[i0 + 3];
    const match = (x, y) => {
      const i = y * w + x;
      if (mask[i]) return false;
      const j = i * 4;
      return Math.abs(data[j] - tr) <= tol && Math.abs(data[j + 1] - tg) <= tol && Math.abs(data[j + 2] - tb) <= tol && Math.abs(data[j + 3] - ta) <= tol;
    };
    const stack = [sx, sy];
    while (stack.length) {
      const y = stack.pop();
      const x = stack.pop();
      if (!match(x, y)) continue;
      let x1 = x;
      while (x1 > 0 && match(x1 - 1, y)) x1--;
      let spanAbove = false, spanBelow = false;
      for (let cx = x1; cx < w && match(cx, y); cx++) {
        mask[y * w + cx] = 1;
        if (y > 0) {
          const m = match(cx, y - 1);
          if (m && !spanAbove) { stack.push(cx, y - 1); spanAbove = true; }
          else if (!m) spanAbove = false;
        }
        if (y < h - 1) {
          const m = match(cx, y + 1);
          if (m && !spanBelow) { stack.push(cx, y + 1); spanBelow = true; }
          else if (!m) spanBelow = false;
        }
      }
    }
    return mask;
  }
  function doFloodFill(pt) {
    pushUndo();
    const imgData = compositeImageData();
    const tol = 42;
    const mask = computeFillMask(imgData, pt.x, pt.y, tol);
    if (state.symmetry) {
      const mask2 = computeFillMask(imgData, W - 1 - Math.floor(pt.x), Math.floor(pt.y), tol);
      for (let i = 0; i < mask.length; i++) if (mask2[i]) mask[i] = 1;
    }
    const { r, g, b } = U.hexToRgb(state.color);
    const fc = U.makeCanvas(W, H);
    const fctx = fc.getContext('2d');
    const out = fctx.createImageData(W, H);
    const d = out.data;
    for (let i = 0; i < mask.length; i++) {
      if (mask[i]) {
        const j = i * 4;
        d[j] = r; d[j + 1] = g; d[j + 2] = b; d[j + 3] = 255;
      }
    }
    fctx.putImageData(out, 0, 0);
    const layer = activeLayer();
    layer.ctx.save();
    layer.ctx.setTransform(1, 0, 0, 1, 0, 0);
    layer.ctx.globalAlpha = state.opacity;
    layer.ctx.globalCompositeOperation = 'source-over';
    layer.ctx.drawImage(fc, 0, 0);
    layer.ctx.restore();
    refreshFrozen(layer);
    render();
    pushTimelapse();
  }
  function doPickColor(pt) {
    const x = Math.floor(pt.x), y = Math.floor(pt.y);
    if (x < 0 || y < 0 || x >= W || y >= H) return;
    const d = el.viewCtx.getImageData(x, y, 1, 1).data;
    const hex = U.rgbToHex(d[0], d[1], d[2]);
    setColor(hex);
    U.toast('색을 뽑았어요 ' + hex);
  }

  /* ---------------- 이미지 붙여넣기 (플로팅) ---------------- */
  function toLocal(f, x, y) {
    const dx = x - f.x, dy = y - f.y;
    const c = Math.cos(-f.rot), s = Math.sin(-f.rot);
    return { x: dx * c - dy * s, y: dx * s + dy * c };
  }
  function hitFloating(pt) {
    const f = floating;
    const l = toLocal(f, pt.x, pt.y);
    const hw = f.w / 2, hh = f.h / 2;
    const handles = { tl: [-hw, -hh], tr: [hw, -hh], br: [hw, hh], bl: [-hw, hh], rot: [0, -hh - 50] };
    for (const k in handles) {
      if (Math.hypot(l.x - handles[k][0], l.y - handles[k][1]) < 40) return { type: 'handle', name: k };
    }
    if (Math.abs(l.x) <= hw && Math.abs(l.y) <= hh) return { type: 'move' };
    return null;
  }
  function startFloatingDrag(e, pt) {
    const hit = hitFloating(pt);
    if (!hit) return;
    const f = floating;
    fDrag = {
      pointerId: e.pointerId,
      type: hit.type,
      name: hit.name,
      start: pt,
      orig: { x: f.x, y: f.y, w: f.w, h: f.h, rot: f.rot },
      local0: toLocal(f, pt.x, pt.y),
    };
  }
  function moveFloatingDrag(e) {
    if (!floating) { fDrag = null; return; }
    e.preventDefault();
    const pt = toCanvas(e);
    const o = fDrag.orig;
    const f = floating;
    if (fDrag.type === 'move') {
      f.x = o.x + (pt.x - fDrag.start.x);
      f.y = o.y + (pt.y - fDrag.start.y);
    } else {
      const l = toLocal(o, pt.x, pt.y);
      const a0 = Math.atan2(fDrag.local0.y, fDrag.local0.x);
      const a1 = Math.atan2(l.y, l.x);
      if (fDrag.name === 'rot') {
        f.rot = o.rot + (a1 - a0);
      } else {
        const d0 = Math.max(1, Math.hypot(fDrag.local0.x, fDrag.local0.y));
        const d1 = Math.max(1, Math.hypot(l.x, l.y));
        const sc = U.clamp(d1 / d0, 0.05, 12);
        f.w = Math.max(24, o.w * sc);
        f.h = Math.max(24, o.h * sc);
        f.rot = o.rot + (a1 - a0);
      }
    }
    render();
  }
  async function addFloatingImage(src, opts) {
    try {
      const img = await U.loadImage(src);
      if (!img.naturalWidth) throw new Error('이미지 없음');
      const scale = Math.min(1, (W * 0.62) / img.naturalWidth, (H * 0.62) / img.naturalHeight);
      floating = {
        img,
        x: W / 2,
        y: H / 2,
        w: Math.max(24, img.naturalWidth * scale),
        h: Math.max(24, img.naturalHeight * scale),
        rot: 0,
      };
      el.floatBar.hidden = false;
      el.wrap.classList.add('is-floating');
      render();
      if (!(opts && opts.silent)) U.toast('이미지를 손가락으로 옮기고, 모서리를 잡아 크기를 바꿔 보세요!');
    } catch (err) {
      U.toast('이미지를 불러오지 못했어요');
    }
  }
  function commitFloating() {
    if (!floating) return;
    pushUndo();
    const layer = activeLayer();
    const ctx = layer.ctx;
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
    ctx.translate(floating.x, floating.y);
    ctx.rotate(floating.rot);
    ctx.drawImage(floating.img, -floating.w / 2, -floating.h / 2, floating.w, floating.h);
    ctx.restore();
    floating = null;
    el.floatBar.hidden = true;
    el.wrap.classList.remove('is-floating');
    refreshFrozen(layer);
    render();
    pushTimelapse();
    U.toast('이미지를 레이어에 붙였어요! 🖼');
  }
  function cancelFloating(silent) {
    if (!floating) return;
    floating = null;
    el.floatBar.hidden = true;
    el.wrap.classList.remove('is-floating');
    render();
    if (!silent) U.toast('이미지 붙이기를 취소했어요');
  }

  /* ---------------- 타임랩스 ---------------- */
  function pushTimelapse() {
    const cx = tlBuf.getContext('2d');
    cx.setTransform(1, 0, 0, 1, 0, 0);
    cx.globalAlpha = 1;
    cx.fillStyle = '#ffffff';
    cx.fillRect(0, 0, 512, 512);
    for (const l of layers) {
      if (!l.visible || l.opacity <= 0) continue;
      cx.globalAlpha = l.opacity;
      cx.drawImage(l.canvas, 0, 0, 512, 512);
    }
    cx.globalAlpha = 1;
    const data = tlBuf.toDataURL('image/jpeg', 0.82);
    if (timelapse.frames.length >= timelapse.max) timelapse.frames.shift();
    timelapse.frames.push(data);
  }

  function openTimelapse() {
    const frames = timelapse.frames;
    let playIdx = 0, playing = false, speed = 1, timer = null, exporting = false, curToken = 0, exportTimer = null;
    const cache = new Map();
    let ui = {};
    U.openModal({
      title: '⏱ 타임랩스 — 처음부터 다시 보기',
      onClose() {
        playing = false;
        clearTimeout(timer);
        clearTimeout(exportTimer);
        curToken++;
      },
      build(body, modal) {
        body.innerHTML = `
          <div class="tl-layout">
            <div class="tl-canvas-wrap"><canvas id="tlCanvas" width="640" height="640"></canvas></div>
            <div class="tl-info" id="tlInfo"></div>
            <input type="range" class="range tl-progress" id="tlProgress" min="0" max="${Math.max(0, frames.length - 1)}" value="0" aria-label="타임랩스 진행바">
            <div class="tl-controls">
              <button class="btn btn-3d btn-sm" id="tlRestart" title="처음부터">⏮ 처음</button>
              <button class="btn btn-primary btn-sm" id="tlPlay">▶ 재생</button>
              <div class="speed-group" role="group" aria-label="재생 속도">
                <button class="speed-btn is-active" data-speed="1">1x</button>
                <button class="speed-btn" data-speed="2">2x</button>
                <button class="speed-btn" data-speed="4">4x</button>
              </div>
              <button class="btn btn-accent2 btn-sm" id="tlWebm">🎬 WebM 저장</button>
              <button class="btn btn-3d btn-sm" id="tlPng">⬇ 이 장면 PNG</button>
            </div>
            <div class="tl-info">그린 획마다 자동 기록된 <b>${frames.length}프레임</b>이에요. 속도를 바꿔 다시 볼 수 있어요.</div>
          </div>`;
        const cv = body.querySelector('#tlCanvas');
        const ctx = cv.getContext('2d');
        const info = body.querySelector('#tlInfo');
        const progress = body.querySelector('#tlProgress');
        const playBtn = body.querySelector('#tlPlay');
        const webmBtn = body.querySelector('#tlWebm');
        ui = { cv, ctx, info, progress, playBtn };

        function getImg(i) {
          return new Promise((res) => {
            let im = cache.get(i);
            if (im && im.complete && im.naturalWidth) return res(im);
            const img = new Image();
            img.onload = () => { cache.set(i, img); res(img); };
            img.onerror = () => res(null);
            img.src = frames[i];
            cache.set(i, img);
          });
        }
        async function showFrame(i, token) {
          i = U.clamp(i, 0, frames.length - 1);
          const img = await getImg(i);
          if (token != null && token !== curToken) return;
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, 0, cv.width, cv.height);
          if (img) ctx.drawImage(img, 0, 0, cv.width, cv.height);
          progress.value = i;
          info.textContent = '프레임 ' + (i + 1) + ' / ' + frames.length;
          playIdx = i;
        }
        function updatePlay() {
          playBtn.textContent = playing ? '⏸ 일시정지' : '▶ 재생';
          playBtn.classList.toggle('btn-primary', !playing);
        }
        function pause() {
          playing = false;
          clearTimeout(timer);
          updatePlay();
        }
        function tick() {
          if (!playing) return;
          if (playIdx >= frames.length - 1) { pause(); return; }
          playIdx++;
          const tok = ++curToken;
          showFrame(playIdx, tok);
          timer = setTimeout(tick, 70 / speed);
        }
        function play() {
          if (frames.length <= 1) { U.toast('아직 그린 획이 없어요. 캔버스에 그림을 그려 보세요!'); return; }
          if (playIdx >= frames.length - 1) { playIdx = 0; showFrame(0); }
          playing = true;
          updatePlay();
          clearTimeout(timer);
          timer = setTimeout(tick, 70 / speed);
        }
        playBtn.addEventListener('click', () => { if (playing) pause(); else play(); });
        body.querySelector('#tlRestart').addEventListener('click', () => { pause(); const tok = ++curToken; showFrame(0, tok); });
        body.querySelectorAll('.speed-btn').forEach((b) => {
          b.addEventListener('click', () => {
            speed = +b.dataset.speed;
            body.querySelectorAll('.speed-btn').forEach((x) => x.classList.toggle('is-active', x === b));
            if (playing) { clearTimeout(timer); timer = setTimeout(tick, 70 / speed); }
          });
        });
        progress.addEventListener('input', () => { pause(); const tok = ++curToken; showFrame(+progress.value, tok); });
        body.querySelector('#tlPng').addEventListener('click', async () => {
          await U.saveCanvasPng(cv, 'geon-timelapse-frame.png');
          U.toast('현재 장면을 PNG로 저장했어요 ⬇');
        });
        webmBtn.addEventListener('click', async () => {
          if (exporting) return;
          if (!U.supportsWebM()) {
            U.toast('이 브라우저는 WebM 영상 저장을 지원하지 않아요. "이 장면 PNG"로 저장해 주세요.', 3800);
            return;
          }
          exporting = true;
          pause();
          webmBtn.disabled = true;
          const orig = webmBtn.textContent;
          webmBtn.textContent = '🎬 저장 중...';
          try {
            const stream = cv.captureStream(30);
            const mime = U.pickWebMMime();
            const opts = { videoBitsPerSecond: 4000000 };
            if (mime) opts.mimeType = mime;
            const rec = new MediaRecorder(stream, opts);
            const chunks = [];
            rec.ondataavailable = (ev) => { if (ev.data && ev.data.size) chunks.push(ev.data); };
            const done = new Promise((res) => { rec.onstop = () => res(new Blob(chunks, { type: 'video/webm' })); });
            rec.start();
            const n = frames.length;
            const stride = Math.max(1, Math.ceil(n / 150));
            const list = [];
            for (let i = 0; i < n; i += stride) list.push(i);
            if (list[list.length - 1] !== n - 1) list.push(n - 1);
            for (const i of list) {
              const tok = ++curToken;
              await showFrame(i, tok);
              await U.sleep(60);
            }
            await U.sleep(400);
            rec.stop();
            const blob = await done;
            if (blob && blob.size) {
              U.downloadBlob(blob, 'geon-timelapse.webm');
              U.toast('타임랩스 영상(WebM)을 저장했어요! 🎬', 3000);
            } else {
              U.toast('영상 인코딩에 실패했어요. PNG 저장을 이용해 주세요.');
            }
          } catch (err) {
            U.toast('이 브라우저에서는 WebM 저장이 잘 안 돼요. PNG 저장을 이용해 주세요.', 3500);
          }
          exporting = false;
          webmBtn.disabled = false;
          webmBtn.textContent = orig;
        });
        const tok = ++curToken;
        showFrame(Math.max(0, frames.length - 1), tok);
      },
    });
  }

  /* ---------------- 저장 ---------------- */
  function compositeCanvas(includeFloating) {
    const c = U.makeCanvas(W, H);
    const cx = c.getContext('2d');
    cx.fillStyle = '#ffffff';
    cx.fillRect(0, 0, W, H);
    for (const l of layers) {
      if (!l.visible || l.opacity <= 0) continue;
      cx.globalAlpha = l.opacity;
      cx.drawImage(l.canvas, 0, 0);
    }
    cx.globalAlpha = 1;
    if (includeFloating !== false && floating) {
      cx.save();
      cx.translate(floating.x, floating.y);
      cx.rotate(floating.rot);
      cx.drawImage(floating.img, -floating.w / 2, -floating.h / 2, floating.w, floating.h);
      cx.restore();
    }
    return c;
  }
  async function savePng() {
    const canvas = compositeCanvas(true);
    const mobile = U.isMobileOrWebView();
    await U.saveCanvasPng(canvas, 'geon-drawing.png');
    if (!mobile) U.toast('PNG 파일로 저장했어요! ⬇');
    if (el.autoGallery.checked) {
      const item = U.gallery.saveCanvas(canvas, '내 그림');
      if (item) U.toast('내 보관함에도 자동 저장했어요 💾');
      else U.toast('보관함 저장 공간이 부족해요');
    }
  }
  function saveToGallery() {
    const canvas = compositeCanvas(true);
    const item = U.gallery.saveCanvas(canvas, '내 그림');
    if (item) U.toast('내 보관함에 저장했어요! 💾 (최대 8장)');
    else U.toast('보관함 저장 공간이 부족해요');
  }
  function clearAll() {
    pushUndo();
    for (const l of layers) {
      l.ctx.save();
      l.ctx.setTransform(1, 0, 0, 1, 0, 0);
      l.ctx.globalCompositeOperation = 'source-over';
      l.ctx.globalAlpha = 1;
      l.ctx.clearRect(0, 0, W, H);
      l.ctx.restore();
      refreshFrozen(l);
    }
    if (floating) cancelFloating(true);
    render();
    pushTimelapse();
    U.toast('캔버스를 깨끗이 지웠어요 (되돌리기 가능!)');
  }

  /* ---------------- UI: 색/붓/레이어 ---------------- */
  function setColor(hex, fromPalette) {
    state.color = String(hex).toLowerCase();
    el.colorInput.value = state.color;
    el.colorPickFace.style.background = state.color;
    el.colorLabel.textContent = state.color;
    el.sizeDot.style.background = state.color;
    document.querySelectorAll('#defaultPalette .swatch, #customPalette .swatch').forEach((s) => {
      if (!s.classList.contains('swatch')) return;
      s.classList.toggle('is-active', (s.dataset.color || '').toLowerCase() === state.color);
    });
  }
  function renderDefaultPalette() {
    el.defaultPalette.innerHTML = '';
    U.DEFAULT_COLORS.forEach((c) => {
      const b = document.createElement('button');
      b.className = 'swatch';
      b.type = 'button';
      b.dataset.color = c;
      b.style.background = c;
      b.title = c;
      b.addEventListener('click', () => setColor(c));
      el.defaultPalette.appendChild(b);
    });
  }
  function renderCustomPalette() {
    el.customPalette.innerHTML = '';
    const list = U.customPalette.list();
    list.forEach((c) => {
      const b = document.createElement('button');
      b.className = 'swatch';
      b.type = 'button';
      b.dataset.color = c;
      b.style.background = c;
      b.title = c;
      b.addEventListener('click', () => setColor(c));
      const del = document.createElement('button');
      del.className = 'swatch-del';
      del.type = 'button';
      del.textContent = '×';
      del.title = '팔레트에서 삭제';
      del.addEventListener('click', (e) => {
        e.stopPropagation();
        U.customPalette.remove(c);
        renderCustomPalette();
      });
      b.appendChild(del);
      el.customPalette.appendChild(b);
    });
    document.querySelectorAll('#defaultPalette .swatch, #customPalette .swatch').forEach((s) => {
      s.classList.toggle('is-active', (s.dataset.color || '').toLowerCase() === state.color);
    });
  }
  function updateSizeUI() {
    const v = state.size;
    el.sizeLabel.textContent = v + 'px';
    el.sizeDot.style.width = v + 'px';
    el.sizeDot.style.height = v + 'px';
  }
  function setTool(tool) {
    state.tool = tool;
    U.$$('#drawTools .tool-btn').forEach((b) => b.classList.toggle('is-active', b.dataset.tool === tool));
    el.view.style.cursor = tool === 'picker' ? 'copy' : tool === 'bucket' ? 'cell' : 'crosshair';
  }
  function setSymmetry(on) {
    state.symmetry = on;
    el.symToggle.setAttribute('aria-pressed', on ? 'true' : 'false');
    el.symState.textContent = on ? 'ON' : 'OFF';
    render();
  }

  function renderLayerList() {
    el.layerList.innerHTML = '';
    el.layerCountLabel.textContent = layers.length + ' / 4';
    const ordered = layers.slice().reverse(); // 위에 있는 레이어부터 표시
    ordered.forEach((l) => {
      const idx = layers.indexOf(l);
      const item = document.createElement('div');
      item.className = 'layer-item' + (l.id === activeId ? ' is-active' : '');
      item.dataset.id = l.id;
      const eye = document.createElement('button');
      eye.type = 'button';
      eye.className = 'layer-eye' + (l.visible ? '' : ' is-off');
      eye.textContent = l.visible ? '👁' : '🙈';
      eye.title = l.visible ? '레이어 숨기기' : '레이어 보이기';
      eye.addEventListener('click', (e) => {
        e.stopPropagation();
        pushUndo();
        l.visible = !l.visible;
        renderLayerList();
        render();
      });
      const info = document.createElement('div');
      info.className = 'layer-info';
      const name = document.createElement('div');
      name.className = 'layer-name';
      name.textContent = l.name;
      const op = document.createElement('input');
      op.type = 'range';
      op.className = 'range layer-op';
      op.min = '0';
      op.max = '100';
      op.value = Math.round(l.opacity * 100);
      op.title = '레이어 불투명도';
      op.addEventListener('input', (e) => {
        e.stopPropagation();
        l.opacity = +op.value / 100;
        render();
      });
      op.addEventListener('click', (e) => e.stopPropagation());
      info.appendChild(name);
      info.appendChild(op);
      const btns = document.createElement('div');
      btns.className = 'layer-btns';
      const up = document.createElement('button');
      up.type = 'button'; up.className = 'mini-ico'; up.textContent = '▲'; up.title = '위로';
      up.disabled = idx === layers.length - 1;
      up.addEventListener('click', (e) => { e.stopPropagation(); moveLayer(l, 1); });
      const down = document.createElement('button');
      down.type = 'button'; down.className = 'mini-ico'; down.textContent = '▼'; down.title = '아래로';
      down.disabled = idx === 0;
      down.addEventListener('click', (e) => { e.stopPropagation(); moveLayer(l, -1); });
      const del = document.createElement('button');
      del.type = 'button'; del.className = 'mini-ico'; del.textContent = '✕'; del.title = '레이어 삭제';
      del.disabled = layers.length <= 1;
      del.addEventListener('click', (e) => { e.stopPropagation(); deleteLayer(l.id); });
      btns.appendChild(up); btns.appendChild(down); btns.appendChild(del);
      item.appendChild(eye);
      item.appendChild(info);
      item.appendChild(btns);
      item.addEventListener('click', () => {
        if (activeId === l.id) return;
        activeId = l.id;
        renderLayerList();
      });
      el.layerList.appendChild(item);
    });
    el.layerAddBtn.disabled = layers.length >= 4;
  }
  function moveLayer(l, dir) {
    const i = layers.indexOf(l);
    const j = i + dir;
    if (j < 0 || j >= layers.length) return;
    pushUndo();
    layers[i] = layers[j];
    layers[j] = l;
    renderLayerList();
    render();
    pushTimelapse();
  }
  function deleteLayer(id) {
    if (layers.length <= 1) return;
    pushUndo();
    const i = layers.findIndex((l) => l.id === id);
    if (i < 0) return;
    layers.splice(i, 1);
    if (activeId === id) activeId = layers[Math.min(i, layers.length - 1)].id;
    renderLayerList();
    render();
    pushTimelapse();
  }
  function addLayer() {
    if (layers.length >= 4) { U.toast('레이어는 4개까지 만들 수 있어요'); return; }
    pushUndo();
    const l = createLayer();
    layers.push(l);
    activeId = l.id;
    renderLayerList();
    render();
    pushTimelapse();
  }

  /* ---------------- 초기화 ---------------- */
  function onKeyDown(e) {
    if (U.isModalOpen() || U.isTyping(e)) return;
    if (!GS.app || GS.app.getTab() !== 'draw') return;
    const ctrl = e.ctrlKey || e.metaKey;
    if (ctrl && !e.shiftKey && e.key.toLowerCase() === 'z') { e.preventDefault(); if (doUndo()) U.toast('되돌렸어요 ↶', 900); }
    else if (ctrl && (e.key.toLowerCase() === 'y' || (e.shiftKey && e.key.toLowerCase() === 'z'))) { e.preventDefault(); if (doRedo()) U.toast('다시 했어요 ↷', 900); }
    else if (e.key === 'Escape' && floating) cancelFloating();
    else if ((e.key === 'Delete' || e.key === 'Backspace') && floating) { e.preventDefault(); cancelFloating(); }
  }
  function onPaste(e) {
    if (!e.clipboardData) return;
    if (GS.app && GS.app.getTab() !== 'draw') return;
    const items = e.clipboardData.items || [];
    for (const it of items) {
      if (it.type && it.type.startsWith('image/')) {
        const f = it.getAsFile();
        if (!f) continue;
        e.preventDefault();
        U.readFileAsDataURL(f).then((url) => addFloatingImage(url));
        return;
      }
    }
  }

  function init(app) {
    if (inited) return;
    inited = true;
    appRef = app;
    el.view = U.$('#drawView');
    el.viewCtx = el.view.getContext('2d');
    el.overlay = U.$('#drawOverlay');
    el.overlayCtx = el.overlay.getContext('2d', { willReadFrequently: true });
    el.wrap = U.$('#drawWrap');
    el.floatBar = U.$('#floatBar');
    el.undoBtn = U.$('#undoBtn');
    el.redoBtn = U.$('#redoBtn');
    el.symToggle = U.$('#symToggle');
    el.symState = U.$('#symState');
    el.colorInput = U.$('#colorInput');
    el.colorPickFace = U.$('#colorPickFace');
    el.colorLabel = U.$('#colorLabel');
    el.defaultPalette = U.$('#defaultPalette');
    el.customPalette = U.$('#customPalette');
    el.sizeRange = U.$('#sizeRange');
    el.sizeLabel = U.$('#sizeLabel');
    el.sizeDot = U.$('#sizeDot');
    el.opacityRange = U.$('#opacityRange');
    el.opacityLabel = U.$('#opacityLabel');
    el.smoothRange = U.$('#smoothRange');
    el.smoothLabel = U.$('#smoothLabel');
    el.layerList = U.$('#layerList');
    el.layerCountLabel = U.$('#layerCountLabel');
    el.layerAddBtn = U.$('#layerAddBtn');
    el.autoGallery = U.$('#autoGalleryChk');
    el.timelapseBtn = U.$('#timelapseBtn');
    el.galleryBtn = U.$('#galleryBtn');
    el.drawSaveBtn = U.$('#drawSaveBtn');
    el.drawSaveGalleryBtn = U.$('#drawSaveGalleryBtn');
    el.drawClearBtn = U.$('#drawClearBtn');
    el.drawImageBtn = U.$('#drawImageBtn');
    el.drawImageFile = U.$('#drawImageFile');
    el.zoomer = U.$('#drawZoomer');
    el.zoomHud = U.$('#drawZoomHud');
    el.zoomBadge = U.$('#drawZoomBadge');
    el.zoomReset = U.$('#drawZoomReset');

    scratch = U.makeCanvas(W, H);
    sctx = scratch.getContext('2d');

    // 첫 레이어
    const first = createLayer('레이어 1');
    layers = [first];
    activeId = first.id;

    // 설정 복원
    const settings = U.store.get('geon.settings.v1', {});
    el.autoGallery.checked = settings.autoGallery !== false;
    el.autoGallery.addEventListener('change', () => {
      settings.autoGallery = el.autoGallery.checked;
      U.store.set('geon.settings.v1', settings);
    });

    renderDefaultPalette();
    renderCustomPalette();
    setColor(state.color);
    updateSizeUI();
    el.sizeRange.addEventListener('input', () => { state.size = +el.sizeRange.value; updateSizeUI(); });
    el.opacityRange.addEventListener('input', () => {
      state.opacity = +el.opacityRange.value / 100;
      el.opacityLabel.textContent = el.opacityRange.value + '%';
    });
    el.smoothRange.addEventListener('input', () => {
      state.smooth = +el.smoothRange.value / 100;
      el.smoothLabel.textContent = el.smoothRange.value + '%';
    });
    el.colorInput.addEventListener('input', () => setColor(el.colorInput.value));
    U.$('#addSwatchBtn').addEventListener('click', () => {
      U.customPalette.add(state.color);
      renderCustomPalette();
      U.toast('내 팔레트에 저장했어요 🎨');
    });
    U.$('#clearSwatchBtn').addEventListener('click', () => {
      U.customPalette.clear();
      renderCustomPalette();
    });
    U.$$('#drawTools .tool-btn').forEach((b) => b.addEventListener('click', () => setTool(b.dataset.tool)));
    el.symToggle.addEventListener('click', () => {
      setSymmetry(!state.symmetry);
      U.toast(state.symmetry ? '좌우 대칭 ON 🪞 — 한쪽만 그려도 거울처럼 같이 그려져요!' : '좌우 대칭 OFF');
    });
    el.undoBtn.addEventListener('click', () => { if (doUndo()) U.toast('되돌렸어요 ↶', 900); });
    el.redoBtn.addEventListener('click', () => { if (doRedo()) U.toast('다시 했어요 ↷', 900); });
    el.layerAddBtn.addEventListener('click', addLayer);
    el.timelapseBtn.addEventListener('click', openTimelapse);
    el.drawSaveBtn.addEventListener('click', savePng);
    el.drawSaveGalleryBtn.addEventListener('click', saveToGallery);
    el.drawClearBtn.addEventListener('click', clearAll);
    el.drawImageBtn.addEventListener('click', () => el.drawImageFile.click());
    el.drawImageFile.addEventListener('change', async () => {
      const f = el.drawImageFile.files && el.drawImageFile.files[0];
      if (f) {
        const url = await U.readFileAsDataURL(f);
        await addFloatingImage(url);
      }
      el.drawImageFile.value = '';
    });
    el.galleryBtn.addEventListener('click', () => {
      U.gallery.open({
        title: '🗃 내 보관함 — 불러올 그림 선택',
        pickLabel: '불러오기',
        onDelete: true,
        onPick: (dataURL) => addFloatingImage(dataURL),
      });
    });
    el.zoomReset.addEventListener('click', () => {
      resetView();
      U.toast('배율을 100%로 맞췄어요 🔍', 1200);
    });
    U.$('#floatOk').addEventListener('click', commitFloating);
    U.$('#floatCancel').addEventListener('click', () => cancelFloating());

    // 캔버스 포인터
    el.view.addEventListener('pointerdown', onPointerDown);
    el.view.addEventListener('pointermove', onPointerMove);
    el.view.addEventListener('pointerup', onPointerUp);
    el.view.addEventListener('pointercancel', onPointerCancel);
    el.view.addEventListener('contextmenu', (e) => e.preventDefault());
    el.wrap.addEventListener('wheel', onWheel, { passive: false });
    window.addEventListener('resize', () => {
      if (!GS.app || GS.app.getTab() !== 'draw') return;
      clampView();
      applyView();
      updateZoomUI();
    });
    // 드래그 & 드롭 이미지
    el.wrap.addEventListener('dragover', (e) => { e.preventDefault(); });
    el.wrap.addEventListener('drop', async (e) => {
      e.preventDefault();
      const f = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
      if (f && f.type.startsWith('image/')) {
        const url = await U.readFileAsDataURL(f);
        addFloatingImage(url);
      }
    });
    window.addEventListener('keydown', onKeyDown);
    document.addEventListener('paste', onPaste);

    renderLayerList();
    updateUndoUI();
    setTool('pencil');
    pushTimelapse(); // 첫 빈 프레임
    applyView();
    updateZoomUI();
    render();
  }

  GS.draw = {
    init,
    compositeCanvas,
    addFloatingImage,
    getSnapshotDataURL() {
      return compositeCanvas(true).toDataURL('image/jpeg', 0.9);
    },
    getFrameCount() { return timelapse.frames.length; },
    getFloating() { return floating ? { x: floating.x, y: floating.y, w: floating.w, h: floating.h, rot: floating.rot } : null; },
    getUndoCount() { return undoStack.length; },
    getView() { return { zoom: view.zoom, tx: view.tx, ty: view.ty }; },
  };
})();
