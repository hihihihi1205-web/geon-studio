/* GEON STUDIO — 🎬 애니(플립북) 스튜디오 (Frame Animation)
   프레임 추가·복제·삭제 · 어니언 스킨 · 재생/일시정지 · FPS 조절 · WebM 내보내기 */
(function () {
  'use strict';
  const U = GS.util;
  const AW = 640, AH = 640;

  let inited = false;
  let el = {};
  let frames = [];
  let thumbs = [];
  let cur = 0;
  let playing = false;
  let playIdx = 0;
  let playTimer = null;
  let fps = 8;
  let onion = true;
  let exporting = false;
  let aStroke = null;
  const state = { tool: 'pen', color: '#a78bfa', size: 8 };
  const PALETTE = ['#a78bfa', '#38bdf8', '#f472b6', '#facc15', '#a3e635', '#fb923c', '#ffffff', '#111318'];

  function frameCtx(i) {
    return frames[i == null ? cur : i].getContext('2d');
  }
  function newFrame() {
    return U.makeCanvas(AW, AH);
  }

  /* ---------------- 렌더 ---------------- */
  function render() {
    const ctx = el.ctx;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, AW, AH);
    if (playing) {
      const f = frames[playIdx] || frames[0];
      if (f) ctx.drawImage(f, 0, 0);
      return;
    }
    if (onion && cur > 0) {
      ctx.globalAlpha = 0.24;
      ctx.drawImage(frames[cur - 1], 0, 0);
      ctx.globalAlpha = 1;
    }
    if (frames[cur]) ctx.drawImage(frames[cur], 0, 0);
  }
  function drawThumb(canvas, frame) {
    const c = canvas.getContext('2d');
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.globalAlpha = 1;
    c.fillStyle = '#ffffff';
    c.fillRect(0, 0, canvas.width, canvas.height);
    c.drawImage(frame, 0, 0, canvas.width, canvas.height);
  }
  function buildStrip() {
    el.strip.innerHTML = '';
    thumbs = [];
    frames.forEach((f, i) => {
      const d = document.createElement('div');
      d.className = 'frame-thumb' + (i === cur ? ' is-active' : '');
      d.title = '프레임 ' + (i + 1);
      const c = U.makeCanvas(92, 92);
      drawThumb(c, f);
      const n = document.createElement('span');
      n.className = 'frame-num';
      n.textContent = i + 1;
      d.appendChild(c);
      d.appendChild(n);
      d.addEventListener('click', () => {
        if (playing) pause();
        if (cur === i) return;
        cur = i;
        buildStrip();
        render();
      });
      el.strip.appendChild(d);
      thumbs.push(c);
    });
    el.frameLabel.textContent = (cur + 1) + ' / ' + frames.length;
  }
  function updateThumb(i) {
    if (thumbs[i]) drawThumb(thumbs[i], frames[i]);
  }
  function updatePlayUI() {
    el.playBtn.textContent = playing ? '⏸ 일시정지' : '▶ 재생';
    el.playBtn.classList.toggle('btn-primary', !playing);
    el.frameLabel.textContent = (cur + 1) + ' / ' + frames.length;
  }

  /* ---------------- 재생 ---------------- */
  function startTimer() {
    clearInterval(playTimer);
    playTimer = setInterval(() => {
      playIdx = (playIdx + 1) % frames.length;
      render();
    }, 1000 / fps);
  }
  function play() {
    if (frames.length <= 1) {
      U.toast('프레임을 ＋ 로 더 추가하면 움직여요!');
      return;
    }
    playing = true;
    playIdx = cur;
    startTimer();
    updatePlayUI();
    render();
  }
  function pause() {
    playing = false;
    clearInterval(playTimer);
    playTimer = null;
    updatePlayUI();
    render();
  }
  function togglePlay() {
    if (playing) pause();
    else play();
  }

  /* ---------------- 프레임 관리 ---------------- */
  function addFrame() {
    if (playing) pause();
    if (frames.length >= 48) { U.toast('프레임은 48개까지 만들 수 있어요'); return; }
    frames.splice(cur + 1, 0, newFrame());
    cur++;
    buildStrip();
    render();
    const active = el.strip.children[cur];
    if (active && active.scrollIntoView) active.scrollIntoView({ inline: 'nearest', block: 'nearest' });
  }
  function dupFrame() {
    if (playing) pause();
    if (frames.length >= 48) { U.toast('프레임은 48개까지 만들 수 있어요'); return; }
    const copy = U.copyCanvas(frames[cur]);
    frames.splice(cur + 1, 0, copy);
    cur++;
    buildStrip();
    render();
    U.toast('프레임을 복제했어요 ⧉');
  }
  function delFrame() {
    if (playing) pause();
    if (frames.length <= 1) { U.toast('프레임이 하나뿐이면 지울 수 없어요'); return; }
    frames.splice(cur, 1);
    cur = U.clamp(cur, 0, frames.length - 1);
    buildStrip();
    render();
  }
  function clearFrame() {
    if (playing) pause();
    const ctx = frameCtx();
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 1;
    ctx.clearRect(0, 0, AW, AH);
    ctx.restore();
    updateThumb(cur);
    render();
    U.toast('이번 프레임을 비웠어요');
  }

  /* ---------------- 그리기 ---------------- */
  function toCanvas(e) {
    const r = el.view.getBoundingClientRect();
    return { x: ((e.clientX - r.left) / r.width) * AW, y: ((e.clientY - r.top) / r.height) * AH };
  }
  function paintSeg(a, b, isDot) {
    const ctx = frameCtx();
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    if (aStroke.tool === 'eraser') {
      ctx.globalCompositeOperation = 'destination-out';
      ctx.strokeStyle = '#000';
      ctx.fillStyle = '#000';
      ctx.globalAlpha = 1;
    } else if (aStroke.tool === 'marker') {
      ctx.globalCompositeOperation = 'source-over';
      ctx.strokeStyle = aStroke.color;
      ctx.fillStyle = aStroke.color;
      ctx.globalAlpha = 0.45;
    } else {
      ctx.globalCompositeOperation = 'source-over';
      ctx.strokeStyle = aStroke.color;
      ctx.fillStyle = aStroke.color;
      ctx.globalAlpha = 1;
    }
    ctx.lineWidth = aStroke.size;
    if (isDot) {
      ctx.beginPath();
      ctx.arc(b.x, b.y, aStroke.size / 2, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
    }
    ctx.restore();
  }
  function onDown(e) {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    if (!e.isPrimary) return;
    if (U.isModalOpen()) return;
    e.preventDefault();
    if (playing) pause();
    try { el.view.setPointerCapture(e.pointerId); } catch (err) {}
    const pt = toCanvas(e);
    aStroke = { pointerId: e.pointerId, last: pt, start: pt, moved: false, tool: state.tool, color: state.color, size: state.size };
  }
  function onMove(e) {
    if (!aStroke || e.pointerId !== aStroke.pointerId) return;
    e.preventDefault();
    const pt = toCanvas(e);
    const dx = pt.x - aStroke.last.x, dy = pt.y - aStroke.last.y;
    if (Math.hypot(dx, dy) < 0.8) return;
    paintSeg(aStroke.last, pt, false);
    aStroke.last = pt;
    aStroke.moved = true;
    render();
  }
  function onUp(e) {
    if (!aStroke || (e && e.pointerId !== aStroke.pointerId)) return;
    if (!aStroke.moved) paintSeg(aStroke.start, aStroke.start, true);
    aStroke = null;
    updateThumb(cur);
    render();
  }

  /* ---------------- 저장 ---------------- */
  function frameToCanvas(i) {
    const c = U.makeCanvas(AW, AH);
    const cx = c.getContext('2d');
    cx.fillStyle = '#ffffff';
    cx.fillRect(0, 0, AW, AH);
    cx.drawImage(frames[i == null ? cur : i], 0, 0);
    return c;
  }
  async function saveFramePng() {
    const c = frameToCanvas(cur);
    await U.saveCanvasPng(c, 'geon-anim-frame-' + (cur + 1) + '.png');
    U.toast('현재 프레임을 PNG로 저장했어요 ⬇');
  }
  async function exportWebM() {
    if (exporting) return;
    if (!U.supportsWebM()) {
      U.toast('이 브라우저는 WebM 영상 저장을 지원하지 않아요. "현재 프레임 PNG"로 저장해 주세요.', 4200);
      return;
    }
    if (playing) pause();
    exporting = true;
    el.exportBtn.disabled = true;
    const orig = el.exportBtn.textContent;
    el.exportBtn.textContent = '🎬 저장 중...';
    try {
      const stream = el.view.captureStream(30);
      const mime = U.pickWebMMime();
      const opts = { videoBitsPerSecond: 4000000 };
      if (mime) opts.mimeType = mime;
      const rec = new MediaRecorder(stream, opts);
      const chunks = [];
      rec.ondataavailable = (ev) => { if (ev.data && ev.data.size) chunks.push(ev.data); };
      const done = new Promise((res) => { rec.onstop = () => res(new Blob(chunks, { type: 'video/webm' })); });
      rec.start();
      const frameDur = Math.max(25, Math.round(1000 / fps));
      const loops = frames.length * frameDur * 2 > 12000 ? 1 : 2;
      playing = true; // playing 상태로 그리면 어니언 없이 해당 프레임만 그려요
      for (let loop = 0; loop < loops; loop++) {
        for (let i = 0; i < frames.length; i++) {
          playIdx = i;
          render();
          await U.sleep(frameDur);
        }
      }
      await U.sleep(350);
      rec.stop();
      const blob = await done;
      if (blob && blob.size) {
        U.downloadBlob(blob, 'geon-animation.webm');
        U.toast('애니 영상을 WebM으로 저장했어요! 🎬', 3000);
      } else {
        U.toast('영상 인코딩에 실패했어요. PNG 저장을 이용해 주세요.');
      }
    } catch (err) {
      U.toast('이 브라우저에서는 WebM 저장이 잘 안 돼요. PNG 저장을 이용해 주세요.', 3800);
    }
    playing = false;
    exporting = false;
    el.exportBtn.disabled = false;
    el.exportBtn.textContent = orig;
    updatePlayUI();
    render();
  }

  /* ---------------- 초기화 ---------------- */
  function init() {
    if (inited) return;
    inited = true;
    el.view = U.$('#animView');
    el.ctx = el.view.getContext('2d');
    el.strip = U.$('#frameStrip');
    el.frameLabel = U.$('#animFrameLabel');
    el.playBtn = U.$('#animPlayBtn');
    el.onionBtn = U.$('#animOnionBtn');
    el.onionState = U.$('#animOnionState');
    el.fps = U.$('#animFps');
    el.fpsLabel = U.$('#animFpsLabel');
    el.exportBtn = U.$('#animExportBtn');
    el.colorInput = U.$('#animColor');
    el.colorFace = U.$('#animColorFace');
    el.sizeRange = U.$('#animSize');
    el.sizeLabel = U.$('#animSizeLabel');

    frames = [newFrame()];
    cur = 0;

    // 도구
    U.$$('#animTools .tool-btn').forEach((b) => {
      b.addEventListener('click', () => {
        state.tool = b.dataset.atool;
        U.$$('#animTools .tool-btn').forEach((x) => x.classList.toggle('is-active', x === b));
      });
    });
    // 색
    function setColor(hex) {
      state.color = String(hex).toLowerCase();
      el.colorInput.value = state.color;
      el.colorFace.style.background = state.color;
      U.$$('#animPalette .anim-swatch').forEach((s) => s.classList.toggle('is-active', s.dataset.color === state.color));
    }
    const pal = U.$('#animPalette');
    PALETTE.forEach((c) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'anim-swatch';
      b.dataset.color = c;
      b.style.background = c;
      b.title = c;
      b.addEventListener('click', () => setColor(c));
      pal.appendChild(b);
    });
    el.colorInput.addEventListener('input', () => setColor(el.colorInput.value));
    setColor(state.color);
    el.sizeRange.addEventListener('input', () => {
      state.size = +el.sizeRange.value;
      el.sizeLabel.textContent = state.size;
    });

    // 이동 버튼
    el.playBtn.addEventListener('click', togglePlay);
    U.$('#animAddFrame').addEventListener('click', addFrame);
    U.$('#animDupFrame').addEventListener('click', dupFrame);
    U.$('#animDelFrame').addEventListener('click', delFrame);
    U.$('#animClearFrame').addEventListener('click', clearFrame);
    el.onionBtn.addEventListener('click', () => {
      onion = !onion;
      el.onionBtn.setAttribute('aria-pressed', onion ? 'true' : 'false');
      el.onionState.textContent = onion ? 'ON' : 'OFF';
      render();
      U.toast(onion ? '어니언 스킨 ON 🧅 — 이전 프레임이 흐리게 비쳐요' : '어니언 스킨 OFF');
    });
    el.fps.addEventListener('input', () => {
      fps = +el.fps.value;
      el.fpsLabel.textContent = fps;
      if (playing) startTimer();
    });
    U.$('#animSavePng').addEventListener('click', saveFramePng);
    el.exportBtn.addEventListener('click', exportWebM);

    // 포인터
    el.view.addEventListener('pointerdown', onDown);
    el.view.addEventListener('pointermove', onMove);
    el.view.addEventListener('pointerup', onUp);
    el.view.addEventListener('pointercancel', onUp);
    el.view.addEventListener('contextmenu', (e) => e.preventDefault());

    buildStrip();
    render();
  }

  GS.anim = { init };
})();
