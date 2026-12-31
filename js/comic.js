/* GEON STUDIO — 💬 만화 컷 메이커 (Comic Maker)
   1컷 / 2컷 / 4컷 / 웹툰 프리셋 · 컷에 내 그림·보관함·사진 넣기
   말풍선(일반/외침/생각) · 효과음 스티커 · 텍스트 추가·드래그·수정 · PNG 저장 */
(function () {
  'use strict';
  const U = GS.util;

  const PRESETS = {
    '1': { w: 900, h: 900, cuts: [{ x: 24, y: 24, w: 852, h: 852 }] },
    '2': { w: 900, h: 900, cuts: [{ x: 24, y: 24, w: 852, h: 414 }, { x: 24, y: 462, w: 852, h: 414 }] },
    '4': {
      w: 900, h: 900,
      cuts: [
        { x: 24, y: 24, w: 414, h: 414 }, { x: 462, y: 24, w: 414, h: 414 },
        { x: 24, y: 462, w: 414, h: 414 }, { x: 462, y: 462, w: 414, h: 414 },
      ],
    },
    'webtoon': {
      w: 720, h: 2160,
      cuts: [{ x: 30, y: 30, w: 660, h: 670 }, { x: 30, y: 745, w: 660, h: 670 }, { x: 30, y: 1460, w: 660, h: 670 }],
    },
  };
  const SFX_LIST = ['쾅!', '펑!', '짜잔!', '두근두근', '하하하', '휙—', '번쩍!', '쿵!', '와아!', '두둥!', '꺄악!', '붕—'];
  const SFX_COLORS = ['#ffd166', '#ff5fa2', '#38bdf8', '#a3e635', '#c084fc', '#fb923c'];
  const BUBBLE_COLORS = ['#111111', '#7c3aed', '#e11d48', '#0369a1'];
  const TEXT_COLORS = ['#ffffff', '#ffe066', '#ff86c2', '#7ee9ff', '#111111', '#a3e635'];
  const FONT = '"Malgun Gothic","Apple SD Gothic Neo","Noto Sans KR",sans-serif';

  let inited = false;
  let el = {};
  let presetKey = '1';
  const doc = { w: 900, h: 900, cuts: [], objects: [] };
  let sel = null; // {kind:'object', id} | {kind:'cut', index}
  let drag = null;
  let sfxCounter = 0;
  const measureCanvas = U.makeCanvas(8, 8);
  const mctx = measureCanvas.getContext('2d');

  /* ---------------- 유틸 ---------------- */
  function copyCuts(key) {
    return PRESETS[key].cuts.map((c) => ({ x: c.x, y: c.y, w: c.w, h: c.h, img: null, scale: 1, ox: 0, oy: 0 }));
  }
  function rrect(ctx, x, y, w, h, r) {
    r = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }
  function fontFor(o) {
    if (o.type === 'sfx') return '900 ' + o.fontSize + 'px "Arial Black","Malgun Gothic",' + FONT;
    return '800 ' + o.fontSize + 'px ' + FONT;
  }
  function objSize(o) {
    if (o.type === 'bubble' || o.type === 'thought' || o.type === 'shout') return { w: o.w, h: o.h };
    mctx.font = fontFor(o);
    const lines = String(o.text || '').split('\n');
    let w = 10;
    for (const line of lines) w = Math.max(w, mctx.measureText(line || ' ').width);
    const lh = o.fontSize * (o.type === 'sfx' ? 1.08 : 1.22);
    return { w: w + o.fontSize * 0.4, h: lines.length * lh + o.fontSize * 0.3 };
  }
  function toLocal(obj, x, y) {
    const dx = x - obj.x, dy = y - obj.y;
    const c = Math.cos(-(obj.rot || 0)), s = Math.sin(-(obj.rot || 0));
    return { x: dx * c - dy * s, y: dx * s + dy * c };
  }
  function wrapText(ctx, text, maxWidth) {
    const out = [];
    const paras = String(text == null ? '' : text).split('\n');
    for (const para of paras) {
      if (!para) { out.push(''); continue; }
      let line = '';
      for (const ch of para) {
        const test = line + ch;
        if (ctx.measureText(test).width > maxWidth && line.length) {
          out.push(line);
          line = ch === ' ' ? '' : ch;
        } else line = test;
      }
      out.push(line);
    }
    return out;
  }

  /* ---------------- 말풍선/글자 그리기 ---------------- */
  function drawWrappedInBox(ctx, o, maxW, maxH) {
    ctx.font = fontFor(o);
    const lines = wrapText(ctx, o.text, maxW);
    let lh = o.fontSize * 1.22;
    // 너무 많으면 글자를 살짝 줄여서 상자에 맞춤
    if (lines.length * lh > maxH && lines.length > 0) {
      lh = Math.max(o.fontSize * 0.9, maxH / lines.length);
    }
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = o.color || '#111111';
    const total = lines.length * lh;
    lines.forEach((line, i) => {
      ctx.fillText(line, 0, -total / 2 + lh * (i + 0.5));
    });
  }
  function drawNormalBubble(ctx, o) {
    const w = o.w, h = o.h;
    const r = Math.min(w, h) * 0.46;
    const b1 = { x: -w * 0.2, y: h / 2 - 4 }, b2 = { x: w * 0.07, y: h / 2 - 4 }, tip = { x: -w * 0.31, y: h / 2 + h * 0.36 };
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.lineWidth = 5;
    ctx.strokeStyle = '#111318';
    ctx.fillStyle = '#ffffff';
    // 꼬리
    ctx.beginPath();
    ctx.moveTo(b1.x, b1.y); ctx.lineTo(tip.x, tip.y); ctx.lineTo(b2.x, b2.y); ctx.closePath();
    ctx.fill(); ctx.stroke();
    // 몸통
    rrect(ctx, -w / 2, -h / 2, w, h, r);
    ctx.fill(); ctx.stroke();
    // 꼬리 연결부 자연스럽게
    ctx.beginPath();
    ctx.moveTo(b1.x, b1.y); ctx.lineTo(tip.x, tip.y); ctx.lineTo(b2.x, b2.y); ctx.closePath();
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(b1.x, b1.y); ctx.lineTo(tip.x, tip.y); ctx.lineTo(b2.x, b2.y);
    ctx.stroke();
    drawWrappedInBox(ctx, o, w * 0.72, h * 0.68);
  }
  function starBurstPoints(w, h, spikes) {
    const pts = [];
    const n = spikes * 2;
    for (let i = 0; i < n; i++) {
      const a = (Math.PI * 2 * i) / n - Math.PI / 2;
      const k = i % 2 === 0 ? 1 : 0.7;
      // 외곽은 살짝 흔들어서 손그림 느낌
      const jitter = i % 2 === 0 ? 1 + (Math.sin(i * 2.7) * 0.06) : 0.7;
      pts.push({ x: Math.cos(a) * (w / 2) * k * jitter, y: Math.sin(a) * (h / 2) * k * jitter });
    }
    return pts;
  }
  function drawShoutBubble(ctx, o) {
    const w = o.w, h = o.h;
    const pts = starBurstPoints(w, h, 13);
    ctx.lineJoin = 'miter';
    ctx.lineWidth = 5;
    ctx.strokeStyle = '#111318';
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    pts.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    drawWrappedInBox(ctx, o, w * 0.56, h * 0.52);
  }
  function drawThoughtBubble(ctx, o) {
    const w = o.w, h = o.h;
    const shapes = [];
    const rx = w * 0.38, ry = h * 0.34;
    shapes.push({ x: 0, y: 0, rx, ry });
    const bumpR = Math.min(w, h) * 0.17;
    for (let i = 0; i < 8; i++) {
      const a = (Math.PI * 2 * i) / 8 + 0.3;
      shapes.push({ x: Math.cos(a) * rx * 0.8, y: Math.sin(a) * ry * 0.8, r: bumpR * (0.85 + 0.25 * Math.sin(i * 2.1)) });
    }
    // 꼬리 구름 방울
    const drops = [
      { x: -w * 0.36, y: h * 0.42, r: h * 0.11 },
      { x: -w * 0.5, y: h * 0.62, r: h * 0.065 },
    ];
    // 1단계: 검정 외곽 (굵게 그리고 나중에 흰색으로 덮는 기법)
    ctx.save();
    ctx.strokeStyle = '#111318';
    ctx.fillStyle = '#111318';
    ctx.lineWidth = 11;
    ctx.lineJoin = 'round';
    for (const s of shapes) {
      ctx.beginPath();
      if (s.rx) ctx.ellipse(s.x, s.y, s.rx, s.ry, 0, 0, Math.PI * 2);
      else ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
      ctx.fill(); ctx.stroke();
    }
    for (const s of drops) { ctx.beginPath(); ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2); ctx.fill(); ctx.stroke(); }
    // 2단계: 흰색으로 덮기
    ctx.fillStyle = '#ffffff';
    for (const s of shapes) {
      ctx.beginPath();
      if (s.rx) ctx.ellipse(s.x, s.y, s.rx, s.ry, 0, 0, Math.PI * 2);
      else ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
      ctx.fill();
    }
    for (const s of drops) { ctx.beginPath(); ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2); ctx.fill(); }
    ctx.restore();
    drawWrappedInBox(ctx, o, w * 0.58, h * 0.48);
  }
  function mixWithWhite(hex, amt) {
    const { r, g, b } = U.hexToRgb(hex);
    return U.rgbToHex(r + (255 - r) * amt, g + (255 - g) * amt, b + (255 - b) * amt);
  }
  function drawOutlinedText(ctx, o, strokeW) {
    ctx.font = fontFor(o);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    ctx.miterLimit = 2;
    const lines = String(o.text || '').split('\n');
    const lh = o.fontSize * (o.type === 'sfx' ? 1.08 : 1.22);
    const grad = ctx.createLinearGradient(0, -o.fontSize * 0.6, 0, o.fontSize * 0.6);
    grad.addColorStop(0, mixWithWhite(o.color, 0.5));
    grad.addColorStop(0.5, o.color);
    grad.addColorStop(1, o.color);
    lines.forEach((line, i) => {
      const y = (i - (lines.length - 1) / 2) * lh;
      // 그림자
      ctx.fillStyle = 'rgba(0,0,0,.28)';
      ctx.strokeStyle = 'rgba(0,0,0,.28)';
      ctx.lineWidth = strokeW * 1.5;
      ctx.strokeText(line, 0, y + strokeW * 0.5);
      // 외곽선
      ctx.strokeStyle = '#111318';
      ctx.lineWidth = strokeW;
      ctx.strokeText(line, 0, y);
      // 채우기
      ctx.fillStyle = grad;
      ctx.fillText(line, 0, y);
    });
  }
  function drawObject(ctx, o) {
    ctx.save();
    ctx.translate(o.x, o.y);
    ctx.rotate(o.rot || 0);
    if (o.type === 'bubble') drawNormalBubble(ctx, o);
    else if (o.type === 'shout') drawShoutBubble(ctx, o);
    else if (o.type === 'thought') drawThoughtBubble(ctx, o);
    else if (o.type === 'sfx') drawOutlinedText(ctx, o, Math.max(6, o.fontSize * 0.14));
    else drawOutlinedText(ctx, o, Math.max(4, o.fontSize * 0.1));
    ctx.restore();
  }

  /* ---------------- 장면 그리기 ---------------- */
  function drawScene(ctx, forExport) {
    const w = doc.w, h = doc.h;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, w, h);
    doc.cuts.forEach((c, i) => {
      const selected = !forExport && sel && sel.kind === 'cut' && sel.index === i;
      // 컷 배경
      rrect(ctx, c.x, c.y, c.w, c.h, 12);
      ctx.fillStyle = '#eef1f8';
      ctx.fill();
      ctx.save();
      rrect(ctx, c.x, c.y, c.w, c.h, 12);
      ctx.clip();
      if (c.img) {
        const base = Math.max(c.w / c.img.naturalWidth, c.h / c.img.naturalHeight);
        const s = base * (c.scale || 1);
        const dw = c.img.naturalWidth * s, dh = c.img.naturalHeight * s;
        ctx.drawImage(c.img, c.x + c.w / 2 + (c.ox || 0) - dw / 2, c.y + c.h / 2 + (c.oy || 0) - dh / 2, dw, dh);
      } else if (!forExport) {
        ctx.fillStyle = '#c9d1e4';
        ctx.font = '800 ' + Math.max(16, Math.min(34, c.w * 0.055)) + 'px ' + FONT;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        const plusSize = Math.min(70, c.w * 0.14);
        ctx.globalAlpha = 0.6;
        ctx.strokeStyle = '#aab4cd';
        ctx.lineWidth = Math.max(4, plusSize * 0.12);
        ctx.lineCap = 'round';
        const cx = c.x + c.w / 2, cy = c.y + c.h / 2 - plusSize * 0.25;
        ctx.beginPath();
        ctx.moveTo(cx - plusSize / 2, cy); ctx.lineTo(cx + plusSize / 2, cy);
        ctx.moveTo(cx, cy - plusSize / 2); ctx.lineTo(cx, cy + plusSize / 2);
        ctx.stroke();
        ctx.globalAlpha = 1;
        ctx.fillText('컷 ' + (i + 1) + ' · 눌러서 그림 넣기', c.x + c.w / 2, c.y + c.h / 2 + plusSize * 0.62);
      }
      ctx.restore();
      // 컷 테두리
      rrect(ctx, c.x, c.y, c.w, c.h, 12);
      ctx.lineWidth = forExport ? 6 : 5;
      ctx.strokeStyle = forExport ? '#111318' : (selected ? '#7c5cf0' : '#1b2032');
      if (!forExport && selected) {
        ctx.setLineDash([14, 8]);
        ctx.lineWidth = 6;
      }
      ctx.stroke();
      ctx.setLineDash([]);
    });
    for (const o of doc.objects) drawObject(ctx, o);
    if (!forExport && sel && sel.kind === 'object') {
      const o = doc.objects.find((x) => x.id === sel.id);
      if (o) drawSelection(ctx, o);
    }
  }
  function drawSelection(ctx, o) {
    const sz = objSize(o);
    const hw = Math.max(sz.w, 60) / 2, hh = Math.max(sz.h, 44) / 2;
    ctx.save();
    ctx.translate(o.x, o.y);
    ctx.rotate(o.rot || 0);
    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 3.5;
    ctx.setLineDash([12, 8]);
    ctx.strokeRect(-hw - 4, -hh - 4, hw * 2 + 8, hh * 2 + 8);
    ctx.setLineDash([]);
    ctx.beginPath();
    ctx.moveTo(0, -hh - 4);
    ctx.lineTo(0, -hh - 44);
    ctx.stroke();
    const handles = [[hw + 4, hh + 4], [0, -hh - 44]];
    for (const [hx, hy] of handles) {
      ctx.beginPath();
      ctx.arc(hx, hy, 15, 0, Math.PI * 2);
      ctx.fillStyle = '#0f1118';
      ctx.fill();
      ctx.lineWidth = 4;
      ctx.strokeStyle = '#38bdf8';
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(hx, hy, 5, 0, Math.PI * 2);
      ctx.fillStyle = '#38bdf8';
      ctx.fill();
    }
    ctx.restore();
  }
  function render() {
    drawScene(el.ctx, false);
  }

  /* ---------------- 상호작용 ---------------- */
  function toCanvas(e) {
    const r = el.view.getBoundingClientRect();
    return { x: ((e.clientX - r.left) / r.width) * doc.w, y: ((e.clientY - r.top) / r.height) * doc.h };
  }
  function hitObject(o, pt) {
    const sz = objSize(o);
    const l = toLocal(o, pt.x, pt.y);
    return Math.abs(l.x) <= sz.w / 2 + 8 && Math.abs(l.y) <= sz.h / 2 + 8;
  }
  function hitObjectHandle(o, pt) {
    const sz = objSize(o);
    const hw = Math.max(sz.w, 60) / 2, hh = Math.max(sz.h, 44) / 2;
    const l = toLocal(o, pt.x, pt.y);
    if (Math.hypot(l.x - (hw + 4), l.y - (hh + 4)) < 42) return 'scale';
    if (Math.hypot(l.x - 0, l.y - (-hh - 44)) < 42) return 'rotate';
    return null;
  }
  function onDown(e) {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    if (!e.isPrimary) return;
    if (U.isModalOpen()) return;
    e.preventDefault();
    try { el.view.setPointerCapture(e.pointerId); } catch (err) {}
    const pt = toCanvas(e);
    drag = null;
    if (sel && sel.kind === 'object') {
      const o = doc.objects.find((x) => x.id === sel.id);
      if (o) {
        const h = hitObjectHandle(o, pt);
        if (h) {
          drag = {
            mode: h, obj: o, start: pt, pointerId: e.pointerId,
            orig: { x: o.x, y: o.y, w: o.w, h: o.h, rot: o.rot || 0, fontSize: o.fontSize },
            dist0: Math.max(1, Math.hypot(toLocal(o, pt.x, pt.y).x, toLocal(o, pt.x, pt.y).y)),
            ang0: Math.atan2(pt.y - o.y, pt.x - o.x),
          };
          return;
        }
      }
    }
    // 위에 있는 오브젝트부터
    let picked = null;
    for (let i = doc.objects.length - 1; i >= 0; i--) {
      if (hitObject(doc.objects[i], pt)) { picked = doc.objects[i]; break; }
    }
    if (picked) {
      sel = { kind: 'object', id: picked.id };
      drag = { mode: 'move', obj: picked, start: pt, pointerId: e.pointerId, orig: { x: picked.x, y: picked.y } };
      syncPanel();
      render();
      return;
    }
    const ci = doc.cuts.findIndex((c) => pt.x >= c.x && pt.x <= c.x + c.w && pt.y >= c.y && pt.y <= c.y + c.h);
    if (ci >= 0) {
      sel = { kind: 'cut', index: ci };
      const c = doc.cuts[ci];
      if (c.img) drag = { mode: 'pan', cut: c, start: pt, pointerId: e.pointerId, orig: { ox: c.ox || 0, oy: c.oy || 0 } };
      syncPanel();
      render();
    } else {
      sel = null;
      syncPanel();
      render();
    }
  }
  function onMove(e) {
    if (!drag || e.pointerId !== drag.pointerId) return;
    e.preventDefault();
    const pt = toCanvas(e);
    if (drag.mode === 'move') {
      drag.obj.x = drag.orig.x + (pt.x - drag.start.x);
      drag.obj.y = drag.orig.y + (pt.y - drag.start.y);
    } else if (drag.mode === 'scale') {
      const o = drag.obj;
      const l = toLocal({ x: o.x, y: o.y, rot: drag.orig.rot }, pt.x, pt.y);
      const d1 = Math.max(1, Math.hypot(l.x, l.y));
      const sc = U.clamp(d1 / drag.dist0, 0.15, 8);
      if (o.type === 'bubble' || o.type === 'thought' || o.type === 'shout') {
        o.w = Math.max(80, drag.orig.w * sc);
        o.h = Math.max(70, drag.orig.h * sc);
      } else {
        o.fontSize = U.clamp(Math.round(drag.orig.fontSize * sc), 12, 220);
      }
      syncSizeUI();
    } else if (drag.mode === 'rotate') {
      const o = drag.obj;
      const a1 = Math.atan2(pt.y - o.y, pt.x - o.x);
      o.rot = drag.orig.rot + (a1 - drag.ang0);
    } else if (drag.mode === 'pan') {
      const c = drag.cut, img = c.img;
      const base = Math.max(c.w / img.naturalWidth, c.h / img.naturalHeight) * (c.scale || 1);
      const dw = img.naturalWidth * base, dh = img.naturalHeight * base;
      const maxX = Math.max(0, (dw - c.w) / 2), maxY = Math.max(0, (dh - c.h) / 2);
      c.ox = U.clamp(drag.orig.ox + (pt.x - drag.start.x), -maxX, maxX);
      c.oy = U.clamp(drag.orig.oy + (pt.y - drag.start.y), -maxY, maxY);
    }
    render();
  }
  function onUp(e) {
    if (!drag) return;
    if (e && e.pointerId !== drag.pointerId) return;
    drag = null;
  }

  /* ---------------- 오브젝트 추가 ---------------- */
  function activeCut() {
    if (sel && sel.kind === 'cut' && doc.cuts[sel.index]) return doc.cuts[sel.index];
    return doc.cuts[0];
  }
  function addObject(type, text) {
    const c = activeCut();
    const cx = c.x + c.w * 0.5;
    let o;
    if (type === 'bubble') {
      const w = U.clamp(c.w * 0.58, 170, 340);
      o = { id: U.uid(), type: 'bubble', x: cx, y: c.y + c.h * 0.3, w, h: w * 0.56, rot: 0, text: '여기에 대사를 써요!', fontSize: Math.round(w * 0.095), color: '#111111' };
    } else if (type === 'shout') {
      const w = U.clamp(c.w * 0.52, 170, 330);
      o = { id: U.uid(), type: 'shout', x: cx, y: c.y + c.h * 0.3, w, h: w * 0.82, rot: 0, text: '꺄아악!', fontSize: Math.round(w * 0.1), color: '#111111' };
    } else if (type === 'thought') {
      const w = U.clamp(c.w * 0.6, 180, 350);
      o = { id: U.uid(), type: 'thought', x: cx, y: c.y + c.h * 0.3, w, h: w * 0.56, rot: 0, text: '음… 뭘까?', fontSize: Math.round(w * 0.09), color: '#111111' };
    } else if (type === 'sfx') {
      const fs = Math.round(U.clamp(Math.min(c.w, c.h) * 0.24, 40, 100));
      o = { id: U.uid(), type: 'sfx', x: cx, y: c.y + c.h * 0.62, w: 0, h: 0, rot: -0.12, text: text || '쾅!', fontSize: fs, color: SFX_COLORS[sfxCounter % SFX_COLORS.length] };
      sfxCounter++;
    } else {
      const fs = Math.round(U.clamp(Math.min(c.w, c.h) * 0.13, 26, 56));
      o = { id: U.uid(), type: 'text', x: cx, y: c.y + c.h * 0.84, w: 0, h: 0, rot: 0, text: '여기에 글자', fontSize: fs, color: '#ffffff' };
    }
    // 같은 자리 겹침을 살짝 비켜 줌
    const n = doc.objects.length;
    o.x += ((n % 5) - 2) * 14;
    o.y += ((n % 4) - 1.5) * 12;
    doc.objects.push(o);
    sel = { kind: 'object', id: o.id };
    syncPanel();
    render();
    const ta = el.objText;
    if (ta) { try { ta.focus(); ta.select(); } catch (err) {} }
  }
  function deleteSelected() {
    if (!sel || sel.kind !== 'object') return;
    doc.objects = doc.objects.filter((o) => o.id !== sel.id);
    sel = null;
    syncPanel();
    render();
  }
  function bringFront() {
    if (!sel || sel.kind !== 'object') return;
    const i = doc.objects.findIndex((o) => o.id === sel.id);
    if (i < 0 || i === doc.objects.length - 1) return;
    const [o] = doc.objects.splice(i, 1);
    doc.objects.push(o);
    render();
  }

  /* ---------------- 컷 그림 ---------------- */
  async function setCutImageFromURL(dataURL) {
    if (!sel || sel.kind !== 'cut') { U.toast('먼저 그림을 넣을 컷을 눌러 주세요'); return; }
    try {
      const img = await U.loadImage(dataURL);
      const c = doc.cuts[sel.index];
      c.img = img;
      c.scale = 1;
      c.ox = 0;
      c.oy = 0;
      syncPanel();
      render();
      U.toast('컷 ' + (sel.index + 1) + '에 그림을 넣었어요! 🖼');
    } catch (err) {
      U.toast('그림을 불러오지 못했어요');
    }
  }
  function setCutFromCurrentCanvas() {
    if (!GS.draw || !GS.draw.getSnapshotDataURL) return;
    setCutImageFromURL(GS.draw.getSnapshotDataURL());
  }
  function clearCutImage() {
    if (!sel || sel.kind !== 'cut') return;
    const c = doc.cuts[sel.index];
    c.img = null; c.scale = 1; c.ox = 0; c.oy = 0;
    syncPanel();
    render();
    U.toast('컷 ' + (sel.index + 1) + '의 그림을 뺐어요');
  }

  /* ---------------- 패널 동기화 ---------------- */
  function sizeUIFor(o) {
    el.objSizeLabel.textContent = o.fontSize;
    el.objSize.value = U.clamp(o.fontSize, 12, 90);
  }
  function syncSizeUI() {
    if (sel && sel.kind === 'object') {
      const o = doc.objects.find((x) => x.id === sel.id);
      if (o) sizeUIFor(o);
    }
  }
  function renderColorChips(o) {
    const list = o.type === 'bubble' || o.type === 'shout' || o.type === 'thought' ? BUBBLE_COLORS : o.type === 'sfx' ? SFX_COLORS : TEXT_COLORS;
    el.objColors.innerHTML = '';
    list.forEach((c) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'color-chip' + (String(o.color).toLowerCase() === c.toLowerCase() ? ' is-active' : '');
      b.style.background = c;
      b.title = c;
      b.addEventListener('click', () => {
        o.color = c;
        renderColorChips(o);
        render();
      });
      el.objColors.appendChild(b);
    });
  }
  function syncPanel() {
    const isObj = sel && sel.kind === 'object' && doc.objects.some((o) => o.id === sel.id);
    const isCut = sel && sel.kind === 'cut';
    el.empty.hidden = !!(isObj || isCut);
    el.objPanel.hidden = !isObj;
    el.cutPanel.hidden = !isCut;
    if (isObj) {
      const o = doc.objects.find((x) => x.id === sel.id);
      if (el.objText.value !== o.text) el.objText.value = o.text;
      sizeUIFor(o);
      renderColorChips(o);
    } else if (isCut) {
      const c = doc.cuts[sel.index];
      el.cutTitle.textContent = '컷 ' + (sel.index + 1) + (c.img ? ' — 그림 들어있음' : ' — 그림 없음');
      el.cutZoom.value = Math.round((c.scale || 1) * 100);
      el.cutZoomLabel.textContent = Math.round((c.scale || 1) * 100) + '%';
      el.cutZoom.disabled = !c.img;
    }
  }

  /* ---------------- 프리셋 ---------------- */
  function setPreset(key) {
    if (!PRESETS[key]) return;
    presetKey = key;
    const p = PRESETS[key];
    doc.w = p.w; doc.h = p.h;
    doc.cuts = copyCuts(key);
    doc.objects = [];
    sel = null;
    el.view.width = doc.w;
    el.view.height = doc.h;
    U.$$('#comicPresets .preset-btn').forEach((b) => b.classList.toggle('is-active', b.dataset.preset === key));
    syncPanel();
    render();
  }

  /* ---------------- PNG 저장 ---------------- */
  async function savePng() {
    const savedSel = sel;
    sel = null;
    drawScene(el.ctx, true);
    const blob = await U.canvasToBlob(el.view, 'image/png');
    sel = savedSel;
    render();
    if (blob) U.downloadBlob(blob, 'geon-comic.png');
    else U.downloadDataURL(el.view.toDataURL('image/png'), 'geon-comic.png');
    U.toast('만화 완성본을 PNG로 저장했어요! ⬇');
  }
  function resetObjects() {
    doc.objects = [];
    sel = null;
    syncPanel();
    render();
    U.toast('말풍선·효과음을 모두 지웠어요');
  }

  /* ---------------- 초기화 ---------------- */
  function init() {
    if (inited) return;
    inited = true;
    el.view = U.$('#comicView');
    el.ctx = el.view.getContext('2d');
    el.empty = U.$('#comicEmpty');
    el.objPanel = U.$('#comicObjPanel');
    el.cutPanel = U.$('#comicCutPanel');
    el.objText = U.$('#comicObjText');
    el.objSize = U.$('#comicObjSize');
    el.objSizeLabel = U.$('#comicObjSizeLabel');
    el.objColors = U.$('#comicObjColors');
    el.cutTitle = U.$('#comicCutTitle');
    el.cutZoom = U.$('#comicCutZoom');
    el.cutZoomLabel = U.$('#comicCutZoomLabel');
    el.fileInput = U.$('#comicFileInput');

    // 프리셋 버튼
    U.$$('#comicPresets .preset-btn').forEach((b) => b.addEventListener('click', () => setPreset(b.dataset.preset)));
    // 추가 버튼
    U.$$('#panel-comic [data-add]').forEach((b) => b.addEventListener('click', () => addObject(b.dataset.add)));
    // 효과음 버튼
    const sfxGrid = U.$('#comicSfx');
    SFX_LIST.forEach((t, i) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'sfx-btn';
      b.textContent = t;
      b.style.color = SFX_COLORS[i % SFX_COLORS.length];
      b.addEventListener('click', () => addObject('sfx', t));
      sfxGrid.appendChild(b);
    });

    // 속성 패널
    el.objText.addEventListener('input', () => {
      if (!sel || sel.kind !== 'object') return;
      const o = doc.objects.find((x) => x.id === sel.id);
      if (!o) return;
      o.text = el.objText.value;
      render();
    });
    el.objSize.addEventListener('input', () => {
      if (!sel || sel.kind !== 'object') return;
      const o = doc.objects.find((x) => x.id === sel.id);
      if (!o) return;
      o.fontSize = +el.objSize.value;
      el.objSizeLabel.textContent = o.fontSize;
      render();
    });
    U.$('#comicObjFront').addEventListener('click', bringFront);
    U.$('#comicObjDelete').addEventListener('click', deleteSelected);

    // 컷 패널
    U.$('#comicCutCurrent').addEventListener('click', setCutFromCurrentCanvas);
    U.$('#comicCutGallery').addEventListener('click', () => {
      if (!sel || sel.kind !== 'cut') return;
      U.gallery.open({ title: '🗃 내 보관함 — 컷에 넣을 그림 선택', pickLabel: '넣기', onDelete: true, onPick: (dataURL) => setCutImageFromURL(dataURL) });
    });
    U.$('#comicCutFile').addEventListener('click', () => el.fileInput.click());
    el.fileInput.addEventListener('change', async () => {
      const f = el.fileInput.files && el.fileInput.files[0];
      if (f) {
        const url = await U.readFileAsDataURL(f);
        await setCutImageFromURL(url);
      }
      el.fileInput.value = '';
    });
    el.cutZoom.addEventListener('input', () => {
      if (!sel || sel.kind !== 'cut') return;
      const c = doc.cuts[sel.index];
      c.scale = +el.cutZoom.value / 100;
      el.cutZoomLabel.textContent = el.cutZoom.value + '%';
      if (c.img) {
        const base = Math.max(c.w / c.img.naturalWidth, c.h / c.img.naturalHeight) * c.scale;
        const maxX = Math.max(0, (c.img.naturalWidth * base - c.w) / 2);
        const maxY = Math.max(0, (c.img.naturalHeight * base - c.h) / 2);
        c.ox = U.clamp(c.ox, -maxX, maxX);
        c.oy = U.clamp(c.oy, -maxY, maxY);
      }
      render();
    });
    U.$('#comicCutClear').addEventListener('click', clearCutImage);

    U.$('#comicSaveBtn').addEventListener('click', savePng);
    U.$('#comicResetBtn').addEventListener('click', resetObjects);

    // 포인터
    el.view.addEventListener('pointerdown', onDown);
    el.view.addEventListener('pointermove', onMove);
    el.view.addEventListener('pointerup', onUp);
    el.view.addEventListener('pointercancel', onUp);
    el.view.addEventListener('contextmenu', (e) => e.preventDefault());

    // 키보드 삭제
    window.addEventListener('keydown', (e) => {
      if (U.isModalOpen() || U.isTyping(e)) return;
      if (!GS.app || GS.app.getTab() !== 'comic') return;
      if ((e.key === 'Delete' || e.key === 'Backspace') && sel && sel.kind === 'object') {
        e.preventDefault();
        deleteSelected();
      }
    });

    setPreset('1');
  }

  GS.comic = { init };
})();
