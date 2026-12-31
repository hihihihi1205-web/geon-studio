/* GEON STUDIO — ✨ 포토 랩 (Photo Edit)
   사진 불러오기 · 실시간 슬라이더(밝기·대비·채도·블러) · 원클릭 필터 6종 · 텍스트/스티커 · PNG 저장 */
(function () {
  'use strict';
  const U = GS.util;
  const FONT_TEXT = '"Malgun Gothic","Apple SD Gothic Neo","Noto Sans KR",sans-serif';
  const FONT_EMOJI = '"Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji","Malgun Gothic",sans-serif';
  const STICKERS = ['✨', '🔥', '💖', '😎', '🌈', '⭐', '⚡', '🎀', '👑', '😜', '🚀', '🐱'];
  const TEXT_COLORS = ['#ffffff', '#ffe066', '#ff86c2', '#7ee9ff', '#a3e635', '#111318'];

  const FILTERS = {
    orig: { name: '원본', css: (a) => `brightness(${1 + a.b}) contrast(${1 + a.c}) saturate(${Math.max(0, 1 + a.s)}) blur(${a.blur}px)` },
    film: {
      name: '필름',
      css: (a) => `sepia(0.28) contrast(${1.1 * (1 + a.c)}) saturate(${0.9 * Math.max(0, 1 + a.s)}) brightness(${1.03 * (1 + a.b)}) hue-rotate(-6deg) blur(${a.blur}px)`,
      extra: 'vignette',
    },
    cyber: {
      name: '사이버',
      css: (a) => `saturate(${1.32 * Math.max(0, 1 + a.s)}) contrast(${1.12 * (1 + a.c)}) hue-rotate(4deg) brightness(${1 + a.b}) blur(${a.blur}px)`,
      extra: 'neon',
    },
    bw: { name: '흑백', css: (a) => `grayscale(1) contrast(${1.16 * (1 + a.c)}) brightness(${1.02 * (1 + a.b)}) blur(${a.blur}px)` },
    dream: {
      name: '드림',
      css: (a) => `brightness(${1.1 * (1 + a.b)}) saturate(${1.25 * Math.max(0, 1 + a.s)}) contrast(${0.92 * (1 + a.c)}) blur(${a.blur}px)`,
      extra: 'glow',
    },
    warm: {
      name: '웜',
      css: (a) => `sepia(0.26) saturate(${1.25 * Math.max(0, 1 + a.s)}) hue-rotate(-12deg) brightness(${1.05 * (1 + a.b)}) contrast(${1.04 * (1 + a.c)}) blur(${a.blur}px)`,
      extra: 'warm',
    },
  };

  let inited = false;
  let el = {};
  let img = null;
  let filterKey = 'orig';
  const adj = { b: 0, c: 0, s: 0, blur: 0 };
  let objects = [];
  let sel = null;
  let drag = null;
  let objSeq = 0;
  const measure = U.makeCanvas(8, 8);
  const mctx = measure.getContext('2d');

  function adjNorm() {
    return { b: (adj.b / 100) * 0.55, c: (adj.c / 100) * 0.55, s: adj.s / 100, blur: adj.blur };
  }
  function drawCover(ctx, w, h, filter) {
    const s = Math.max(w / img.naturalWidth, h / img.naturalHeight);
    const dw = img.naturalWidth * s, dh = img.naturalHeight * s;
    if (filter) ctx.filter = filter;
    ctx.drawImage(img, (w - dw) / 2, (h - dh) / 2, dw, dh);
    if (filter) ctx.filter = 'none';
  }
  function fontFor(o) {
    return o.type === 'sticker' ? o.size + 'px ' + FONT_EMOJI : '900 ' + o.size + 'px ' + FONT_TEXT;
  }
  function objBox(o) {
    mctx.font = fontFor(o);
    const t = String(o.text || ' ');
    const w = Math.max(o.size * 0.8, mctx.measureText(t).width);
    const h = o.type === 'sticker' ? o.size * 1.05 : o.size * 1.2;
    return { w, h };
  }
  function drawObj(ctx, o) {
    ctx.save();
    ctx.translate(o.x, o.y);
    ctx.rotate(o.rot || 0);
    ctx.font = fontFor(o);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    if (o.type === 'sticker') {
      ctx.fillText(o.text, 0, 0);
    } else {
      ctx.lineJoin = 'round';
      ctx.lineWidth = Math.max(4, o.size * 0.16);
      ctx.strokeStyle = 'rgba(0,0,0,.72)';
      ctx.strokeText(o.text, 0, 0);
      ctx.fillStyle = o.color || '#ffffff';
      ctx.fillText(o.text, 0, 0);
    }
    ctx.restore();
  }
  function drawSel(ctx, o) {
    const b = objBox(o);
    ctx.save();
    ctx.translate(o.x, o.y);
    ctx.rotate(o.rot || 0);
    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = Math.max(2, Math.min(ctx.canvas.width, ctx.canvas.height) * 0.004);
    ctx.setLineDash([12, 8]);
    ctx.strokeRect(-b.w / 2 - 10, -b.h / 2 - 10, b.w + 20, b.h + 20);
    ctx.setLineDash([]);
    ctx.restore();
  }
  function drawScene(ctx, withSelection) {
    const w = el.view.width, h = el.view.height;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
    ctx.filter = 'none';
    ctx.clearRect(0, 0, w, h);
    if (!img) {
      ctx.fillStyle = '#0d1019';
      ctx.fillRect(0, 0, w, h);
      return;
    }
    const p = FILTERS[filterKey];
    const a = adjNorm();
    ctx.save();
    drawCover(ctx, w, h, p.css(a));
    ctx.restore();
    ctx.filter = 'none';
    if (p.extra === 'vignette') {
      const g = ctx.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.28, w / 2, h / 2, Math.max(w, h) * 0.74);
      g.addColorStop(0, 'rgba(0,0,0,0)');
      g.addColorStop(1, 'rgba(18,10,2,0.58)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
    } else if (p.extra === 'neon') {
      ctx.save();
      ctx.globalCompositeOperation = 'overlay';
      const g = ctx.createLinearGradient(0, 0, w, h);
      g.addColorStop(0, 'rgba(56,189,248,0.3)');
      g.addColorStop(0.5, 'rgba(167,139,250,0.04)');
      g.addColorStop(1, 'rgba(244,114,182,0.32)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
      ctx.restore();
    } else if (p.extra === 'glow') {
      ctx.save();
      ctx.globalCompositeOperation = 'screen';
      ctx.globalAlpha = 0.34;
      drawCover(ctx, w, h, 'blur(' + Math.max(8, Math.round(Math.min(w, h) * 0.02)) + 'px) brightness(1.18) saturate(1.2)');
      ctx.restore();
      ctx.filter = 'none';
    } else if (p.extra === 'warm') {
      ctx.save();
      ctx.globalCompositeOperation = 'soft-light';
      const g = ctx.createLinearGradient(0, 0, 0, h);
      g.addColorStop(0, 'rgba(255,196,128,0.4)');
      g.addColorStop(1, 'rgba(255,120,60,0.22)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
      ctx.restore();
    }
    for (const o of objects) drawObj(ctx, o);
    if (withSelection && sel) {
      const o = objects.find((x) => x.id === sel);
      if (o) drawSel(ctx, o);
    }
  }
  function render() {
    drawScene(el.ctx, true);
  }

  /* ---------------- 사진 불러오기 ---------------- */
  async function loadPhoto(src) {
    try {
      const im = await U.loadImage(src);
      img = im;
      const maxSide = 1400;
      const scale = Math.min(1, maxSide / Math.max(im.naturalWidth, im.naturalHeight));
      el.view.width = Math.max(1, Math.round(im.naturalWidth * scale));
      el.view.height = Math.max(1, Math.round(im.naturalHeight * scale));
      el.wrap.classList.add('has-photo');
      objects = [];
      sel = null;
      drag = null;
      objSeq = 0;
      filterKey = 'orig';
      resetAdj();
      syncFilterUI();
      syncPanel();
      render();
      U.toast('사진을 불러왔어요! 🎛 슬라이더와 필터를 눌러 봐요 ✨');
    } catch (err) {
      U.toast('사진을 불러오지 못했어요');
    }
  }
  function makeSampleImage() {
    // 오프라인에서도 바로 체험할 수 있는 예시 그림 (석양 바다 + 등대)
    const c = U.makeCanvas(1200, 900);
    const x = c.getContext('2d');
    const sky = x.createLinearGradient(0, 0, 0, 620);
    sky.addColorStop(0, '#2b1d5e');
    sky.addColorStop(0.45, '#b0468a');
    sky.addColorStop(0.8, '#ff8f5e');
    sky.addColorStop(1, '#ffd28a');
    x.fillStyle = sky;
    x.fillRect(0, 0, 1200, 620);
    // 해
    const sun = x.createRadialGradient(820, 520, 10, 820, 520, 220);
    sun.addColorStop(0, 'rgba(255,246,200,1)');
    sun.addColorStop(0.25, 'rgba(255,210,120,.95)');
    sun.addColorStop(1, 'rgba(255,160,90,0)');
    x.fillStyle = sun;
    x.beginPath(); x.arc(820, 520, 220, 0, Math.PI * 2); x.fill();
    x.fillStyle = '#fff3c4';
    x.beginPath(); x.arc(820, 520, 78, 0, Math.PI * 2); x.fill();
    // 구름
    x.fillStyle = 'rgba(255,220,230,.55)';
    [[220, 180, 140, 34], [300, 150, 100, 30], [980, 200, 150, 30], [1080, 180, 90, 24]].forEach(([cx, cy, rw, rh]) => {
      x.beginPath(); x.ellipse(cx, cy, rw, rh, 0, 0, Math.PI * 2); x.fill();
    });
    // 바다
    const sea = x.createLinearGradient(0, 620, 0, 900);
    sea.addColorStop(0, '#5a3d8f');
    sea.addColorStop(0.4, '#2f3b86');
    sea.addColorStop(1, '#151d4a');
    x.fillStyle = sea;
    x.fillRect(0, 620, 1200, 280);
    // 해 반짝임
    for (let i = 0; i < 16; i++) {
      const y = 640 + i * 16;
      const w = 180 - i * 8 + Math.sin(i * 1.7) * 30;
      x.fillStyle = 'rgba(255,214,140,' + (0.5 - i * 0.026) + ')';
      x.beginPath(); x.ellipse(820 + Math.sin(i * 2.3) * 26, y, w / 2, 4, 0, 0, Math.PI * 2); x.fill();
    }
    // 바위 언덕 + 등대
    x.fillStyle = '#1a1436';
    x.beginPath();
    x.moveTo(0, 900); x.lineTo(0, 700); x.quadraticCurveTo(180, 620, 360, 760); x.lineTo(360, 900); x.closePath(); x.fill();
    x.fillStyle = '#f6f1ff';
    x.beginPath(); x.moveTo(210, 700); x.lineTo(232, 470); x.lineTo(292, 470); x.lineTo(314, 700); x.closePath(); x.fill();
    x.fillStyle = '#ff5f7a';
    x.fillRect(232, 560, 60, 34);
    x.fillStyle = '#2a2350';
    x.fillRect(222, 446, 80, 26);
    x.fillStyle = '#ffe27a';
    x.fillRect(242, 404, 40, 42);
    x.fillStyle = '#2a2350';
    x.beginPath(); x.moveTo(234, 404); x.lineTo(262, 380); x.lineTo(290, 404); x.closePath(); x.fill();
    const beam = x.createLinearGradient(282, 420, 620, 330);
    beam.addColorStop(0, 'rgba(255,240,170,.55)');
    beam.addColorStop(1, 'rgba(255,240,170,0)');
    x.fillStyle = beam;
    x.beginPath(); x.moveTo(282, 410); x.lineTo(680, 280); x.lineTo(680, 420); x.closePath(); x.fill();
    // 별
    x.fillStyle = 'rgba(255,255,255,.9)';
    for (let i = 0; i < 40; i++) {
      const sx = (i * 197) % 1180 + 10, sy = (i * 89) % 300 + 10, r = (i % 3) * 0.8 + 1;
      x.beginPath(); x.arc(sx, sy, r, 0, Math.PI * 2); x.fill();
    }
    return c.toDataURL('image/jpeg', 0.9);
  }

  /* ---------------- 오브젝트 ---------------- */
  function addText() {
    if (!img) { U.toast('먼저 사진을 불러와 주세요 📷'); return; }
    const w = el.view.width, h = el.view.height;
    objSeq++;
    const o = {
      id: U.uid(), type: 'text', text: '여기에 문구', x: w / 2, y: h * 0.82,
      size: Math.round(Math.min(w, h) * 0.09), color: '#ffffff', rot: 0,
    };
    objects.push(o);
    sel = o.id;
    syncPanel();
    render();
    if (el.objText) { try { el.objText.focus(); el.objText.select(); } catch (err) {} }
  }
  function addSticker(emoji) {
    if (!img) { U.toast('먼저 사진을 불러와 주세요 📷'); return; }
    const w = el.view.width, h = el.view.height;
    objSeq++;
    const o = {
      id: U.uid(), type: 'sticker', text: emoji,
      x: w / 2 + ((objSeq % 5) - 2) * w * 0.06, y: h / 2 + ((objSeq % 3) - 1) * h * 0.06,
      size: Math.round(Math.min(w, h) * 0.22), color: '#ffffff', rot: 0,
    };
    objects.push(o);
    sel = o.id;
    syncPanel();
    render();
  }
  function objSize(o) {
    return objBox(o);
  }
  function toCanvas(e) {
    const r = el.view.getBoundingClientRect();
    return { x: ((e.clientX - r.left) / r.width) * el.view.width, y: ((e.clientY - r.top) / r.height) * el.view.height };
  }
  function hitObj(o, pt) {
    const b = objSize(o);
    return Math.abs(pt.x - o.x) <= b.w / 2 + 14 && Math.abs(pt.y - o.y) <= b.h / 2 + 14;
  }
  function onDown(e) {
    if (!img) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    if (!e.isPrimary) return;
    if (U.isModalOpen()) return;
    e.preventDefault();
    try { el.view.setPointerCapture(e.pointerId); } catch (err) {}
    const pt = toCanvas(e);
    let picked = null;
    for (let i = objects.length - 1; i >= 0; i--) {
      if (hitObj(objects[i], pt)) { picked = objects[i]; break; }
    }
    if (picked) {
      sel = picked.id;
      drag = { id: picked.id, pointerId: e.pointerId, start: pt, ox: picked.x, oy: picked.y };
    } else {
      sel = null;
      drag = null;
    }
    syncPanel();
    render();
  }
  function onMove(e) {
    if (!drag || e.pointerId !== drag.pointerId) return;
    e.preventDefault();
    const pt = toCanvas(e);
    const o = objects.find((x) => x.id === drag.id);
    if (!o) return;
    o.x = drag.ox + (pt.x - drag.start.x);
    o.y = drag.oy + (pt.y - drag.start.y);
    render();
  }
  function onUp(e) {
    if (!drag || (e && e.pointerId !== drag.pointerId)) return;
    drag = null;
  }
  function deleteSelected() {
    if (!sel) return;
    objects = objects.filter((o) => o.id !== sel);
    sel = null;
    syncPanel();
    render();
  }

  /* ---------------- 패널/필터 UI ---------------- */
  function syncFilterUI() {
    U.$$('#photoFilters .filter-btn').forEach((b) => b.classList.toggle('is-active', b.dataset.filter === filterKey));
  }
  function syncPanel() {
    const o = sel ? objects.find((x) => x.id === sel) : null;
    el.empty.hidden = !!o;
    el.objPanel.hidden = !o;
    if (o) {
      if (el.objText.value !== o.text) el.objText.value = o.text;
      el.objSizeLabel.textContent = o.size;
      el.objSize.value = U.clamp(o.size, 16, 240);
      el.colorWrap.hidden = o.type !== 'text';
      U.$$('#photoObjColors .color-chip').forEach((c) => c.classList.toggle('is-active', c.dataset.color === (o.color || '').toLowerCase()));
    }
  }
  function resetAdj() {
    adj.b = 0; adj.c = 0; adj.s = 0; adj.blur = 0;
    if (el.bright) { el.bright.value = 0; el.contrast.value = 0; el.sat.value = 0; el.blur.value = 0; }
    if (el.brightLabel) {
      el.brightLabel.textContent = '0'; el.contrastLabel.textContent = '0'; el.satLabel.textContent = '0'; el.blurLabel.textContent = '0';
    }
  }

  /* ---------------- 저장 ---------------- */
  async function savePng() {
    if (!img) { U.toast('먼저 사진을 불러와 주세요 📷'); return; }
    const c = U.makeCanvas(el.view.width, el.view.height);
    drawScene(c.getContext('2d'), false);
    await U.saveCanvasPng(c, 'geon-photo.png');
    U.toast('포토 랩 결과를 PNG로 저장했어요! ⬇');
  }

  /* ---------------- 초기화 ---------------- */
  function init() {
    if (inited) return;
    inited = true;
    el.view = U.$('#photoView');
    el.ctx = el.view.getContext('2d');
    el.wrap = U.$('#photoWrap');
    el.fileInput = U.$('#photoFileInput');
    el.bright = U.$('#photoBright');
    el.contrast = U.$('#photoContrast');
    el.sat = U.$('#photoSat');
    el.blur = U.$('#photoBlur');
    el.brightLabel = U.$('#photoBrightLabel');
    el.contrastLabel = U.$('#photoContrastLabel');
    el.satLabel = U.$('#photoSatLabel');
    el.blurLabel = U.$('#photoBlurLabel');
    el.empty = U.$('#photoEmpty');
    el.objPanel = U.$('#photoObjPanel');
    el.objText = U.$('#photoObjText');
    el.objSize = U.$('#photoObjSize');
    el.objSizeLabel = U.$('#photoObjSizeLabel');
    el.colorWrap = U.$('#photoObjColors');

    // 필터 버튼
    const row = U.$('#photoFilters');
    Object.keys(FILTERS).forEach((k) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'filter-btn' + (k === filterKey ? ' is-active' : '');
      b.dataset.filter = k;
      b.textContent = FILTERS[k].name;
      b.addEventListener('click', () => {
        filterKey = k;
        syncFilterUI();
        render();
      });
      row.appendChild(b);
    });
    // 스티커 버튼
    const srow = U.$('#photoStickers');
    STICKERS.forEach((s) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'sticker-btn';
      b.textContent = s;
      b.title = '스티커 ' + s;
      b.addEventListener('click', () => addSticker(s));
      srow.appendChild(b);
    });
    // 색 칩
    TEXT_COLORS.forEach((c) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'color-chip';
      b.dataset.color = c;
      b.style.background = c;
      b.addEventListener('click', () => {
        const o = sel ? objects.find((x) => x.id === sel) : null;
        if (!o) return;
        o.color = c;
        U.$$('#photoObjColors .color-chip').forEach((x) => x.classList.toggle('is-active', x === b));
        render();
      });
      el.colorWrap.appendChild(b);
    });

    // 사진 불러오기
    U.$('#photoLoadBtn').addEventListener('click', () => el.fileInput.click());
    el.fileInput.addEventListener('change', async () => {
      const f = el.fileInput.files && el.fileInput.files[0];
      if (f) {
        const url = await U.readFileAsDataURL(f);
        await loadPhoto(url);
      }
      el.fileInput.value = '';
    });
    U.$('#photoSampleBtn').addEventListener('click', () => loadPhoto(makeSampleImage()));
    el.wrap.addEventListener('dragover', (e) => e.preventDefault());
    el.wrap.addEventListener('drop', async (e) => {
      e.preventDefault();
      const f = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
      if (f && f.type.startsWith('image/')) {
        const url = await U.readFileAsDataURL(f);
        loadPhoto(url);
      }
    });

    // 슬라이더
    el.bright.addEventListener('input', () => { adj.b = +el.bright.value; el.brightLabel.textContent = el.bright.value; render(); });
    el.contrast.addEventListener('input', () => { adj.c = +el.contrast.value; el.contrastLabel.textContent = el.contrast.value; render(); });
    el.sat.addEventListener('input', () => { adj.s = +el.sat.value; el.satLabel.textContent = el.sat.value; render(); });
    el.blur.addEventListener('input', () => { adj.blur = +el.blur.value; el.blurLabel.textContent = el.blur.value; render(); });
    U.$('#photoResetAdj').addEventListener('click', () => { resetAdj(); render(); U.toast('조절을 초기화했어요'); });

    // 얹은 것
    U.$('#photoAddText').addEventListener('click', addText);
    el.objText.addEventListener('input', () => {
      const o = sel ? objects.find((x) => x.id === sel) : null;
      if (!o) return;
      o.text = el.objText.value;
      render();
    });
    el.objSize.addEventListener('input', () => {
      const o = sel ? objects.find((x) => x.id === sel) : null;
      if (!o) return;
      o.size = +el.objSize.value;
      el.objSizeLabel.textContent = o.size;
      render();
    });
    U.$('#photoObjDelete').addEventListener('click', deleteSelected);
    U.$('#photoSaveBtn').addEventListener('click', savePng);

    // 포인터
    el.view.addEventListener('pointerdown', onDown);
    el.view.addEventListener('pointermove', onMove);
    el.view.addEventListener('pointerup', onUp);
    el.view.addEventListener('pointercancel', onUp);
    el.view.addEventListener('contextmenu', (e) => e.preventDefault());

    window.addEventListener('keydown', (e) => {
      if (U.isModalOpen() || U.isTyping(e)) return;
      if (!GS.app || GS.app.getTab() !== 'photo') return;
      if ((e.key === 'Delete' || e.key === 'Backspace') && sel) {
        e.preventDefault();
        deleteSelected();
      }
    });

    syncPanel();
  }

  GS.photo = { init };
})();
