/* GEON STUDIO — 공통 유틸 (토스트 · 모달 · 저장 · 내 보관함 · 팔레트) */
window.GS = window.GS || {};
(function () {
  'use strict';
  const U = (GS.util = {});

  U.$ = (sel, root) => (root || document).querySelector(sel);
  U.$$ = (sel, root) => Array.from((root || document).querySelectorAll(sel));
  U.clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  U.uid = () => Math.random().toString(36).slice(2, 9) + Date.now().toString(36).slice(-4);
  U.escapeHtml = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  /* ---------- 토스트 ---------- */
  U.toast = function (msg, ms) {
    const wrap = U.$('#toastWrap');
    if (!wrap) return;
    const el = document.createElement('div');
    el.className = 'toast';
    el.textContent = msg;
    wrap.appendChild(el);
    while (wrap.children.length > 3) wrap.removeChild(wrap.firstChild);
    setTimeout(() => {
      el.classList.add('is-out');
      setTimeout(() => el.remove(), 300);
    }, ms || 2300);
  };

  /* ---------- 저장/다운로드 ---------- */
  U.isMobileOrWebView = function () {
    const ua = navigator.userAgent || '';
    return /Android|iPhone|iPad|iPod|wv\)|KAKAOTALK|NAVER|Instagram|FBAN|FBAV|Line/i.test(ua);
  };

  U.canvasToBlob = (canvas, type, q) =>
    new Promise((resolve) => {
      if (canvas.toBlob) canvas.toBlob(resolve, type || 'image/png', q);
      else resolve(null);
    });

  U.downloadBlob = function (blob, filename) {
    const a = document.createElement('a');
    const url = URL.createObjectURL(blob);
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
  };

  U.downloadDataURL = function (dataURL, filename) {
    const a = document.createElement('a');
    a.href = dataURL;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
  };

  U.openImageSaveModal = function (dataURL, blob, filename) {
    U.openModal({
      title: '🖼 핸드폰 사진앱에 저장하기',
      build(body) {
        const hint = document.createElement('p');
        hint.style.cssText = 'margin:0 0 8px;font-size:13.5px;line-height:1.55;color:#e2e8f7;text-align:center;font-weight:700;word-break:keep-all;';
        hint.innerHTML = '그림을 꾹 길게 눌러 <b>"이미지 저장"</b>을 누르면 <b>핸드폰 사진앱에 저장돼요!</b>';
        const tip = document.createElement('p');
        tip.style.cssText = 'margin:0 0 12px;font-size:12px;line-height:1.5;color:#9fb0d8;text-align:center;word-break:keep-all;';
        tip.innerHTML = '💡 앱 안 브라우저 대신 <b>크롬 같은 외부 브라우저</b>로 열면 저장이 더 깔끔해요.';
        const frame = document.createElement('div');
        frame.style.cssText = 'background:#fff;border-radius:14px;padding:10px;display:flex;justify-content:center;align-items:center;margin-bottom:12px;box-shadow:0 8px 24px rgba(0,0,0,.35);';
        const img = document.createElement('img');
        img.src = dataURL;
        img.alt = filename || '내 그림';
        img.style.cssText = 'max-width:100%;max-height:52vh;border-radius:8px;display:block;-webkit-touch-callout:default;user-select:auto;';
        frame.appendChild(img);

        const row = document.createElement('div');
        row.style.cssText = 'display:flex;gap:8px;justify-content:center;flex-wrap:wrap;';

        const file = blob && typeof File !== 'undefined' ? new File([blob], filename || 'geon-art.png', { type: 'image/png' }) : null;
        if (file && navigator.share && (!navigator.canShare || navigator.canShare({ files: [file] }))) {
          const shareBtn = document.createElement('button');
          shareBtn.className = 'btn btn-accent';
          shareBtn.textContent = '📤 핸드폰에 저장 / 공유';
          shareBtn.addEventListener('click', async () => {
            try {
              await navigator.share({ files: [file], title: filename || 'GEON STUDIO' });
            } catch (e) {
              if (!e || e.name !== 'AbortError') U.toast('그림을 꾹 길게 눌러 저장해 주세요!');
            }
          });
          row.appendChild(shareBtn);
        }

        const dlBtn = document.createElement('button');
        dlBtn.className = 'btn';
        dlBtn.textContent = '⬇ 파일로 내려받기';
        dlBtn.addEventListener('click', () => {
          if (blob) U.downloadBlob(blob, filename || 'geon-art.png');
          else U.downloadDataURL(dataURL, filename || 'geon-art.png');
        });
        row.appendChild(dlBtn);

        body.appendChild(hint);
        body.appendChild(tip);
        body.appendChild(frame);
        body.appendChild(row);
      },
    });
  };

  U.saveCanvasPng = async function (canvas, filename) {
    const safeName = filename || 'geon-art.png';
    const blob = await U.canvasToBlob(canvas, 'image/png');
    const dataURL = canvas.toDataURL('image/png');

    if (U.isMobileOrWebView()) {
      // 모바일/앱 내 WebView에서는 blob: 다운로드가 '지원하지 않는 형식'으로 막히기 쉬움 →
      // 1) 핸드폰 공유/저장 시트 시도  2) 실패·미지원 시 길게 눌러 사진앱에 저장 모달 표시
      const file = blob && typeof File !== 'undefined' ? new File([blob], safeName, { type: 'image/png' }) : null;
      if (file && navigator.share && navigator.canShare && navigator.canShare({ files: [file] })) {
        try {
          U.toast('📤 핸드폰에 저장 / 공유 창에서 저장할 곳을 골라 주세요!', 3200);
          await navigator.share({ files: [file], title: safeName });
          return;
        } catch (e) {
          if (e && e.name === 'AbortError') return;
        }
      }
      U.openImageSaveModal(dataURL, blob, safeName);
      return;
    }

    if (blob) U.downloadBlob(blob, safeName);
    else U.downloadDataURL(dataURL, safeName);
  };

  U.makeCanvas = function (w, h) {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    return c;
  };

  U.copyCanvas = function (src) {
    const c = U.makeCanvas(src.width, src.height);
    c.getContext('2d').drawImage(src, 0, 0);
    return c;
  };

  U.loadImage = function (src) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error('이미지를 불러오지 못했어요'));
      img.src = src;
    });
  };

  U.readFileAsDataURL = function (file) {
    return new Promise((resolve, reject) => {
      const fr = new FileReader();
      fr.onload = () => resolve(fr.result);
      fr.onerror = () => reject(new Error('파일을 읽지 못했어요'));
      fr.readAsDataURL(file);
    });
  };

  /* 캔버스를 축소해서 JPEG dataURL로 (localStorage 용량 절약) */
  U.shrinkCanvasToDataURL = function (canvas, maxSize, type, q) {
    maxSize = maxSize || 900;
    const scale = Math.min(1, maxSize / Math.max(canvas.width, canvas.height));
    const c = U.makeCanvas(Math.round(canvas.width * scale), Math.round(canvas.height * scale));
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, c.width, c.height);
    ctx.drawImage(canvas, 0, 0, c.width, c.height);
    return c.toDataURL(type || 'image/jpeg', q == null ? 0.86 : q);
  };

  /* ---------- 로컬 저장 ---------- */
  U.store = {
    get(key, def) {
      try {
        const raw = localStorage.getItem(key);
        return raw == null ? def : JSON.parse(raw);
      } catch (e) {
        return def;
      }
    },
    set(key, val) {
      try {
        localStorage.setItem(key, JSON.stringify(val));
        return true;
      } catch (e) {
        return false;
      }
    },
    remove(key) {
      try {
        localStorage.removeItem(key);
      } catch (e) {}
    },
  };

  /* ---------- 색 ---------- */
  U.DEFAULT_COLORS = [
    '#a78bfa', '#38bdf8', '#f472b6', '#fb7185', '#fb923c', '#facc15', '#a3e635', '#34d399',
    '#2dd4bf', '#60a5fa', '#818cf8', '#c084fc', '#ff5fa2', '#f9a8d4', '#fde68a', '#86efac',
    '#ffffff', '#cbd5e1', '#64748b', '#1f2937', '#111318', '#92400e', '#f5c9a4', '#0ea5e9',
  ];

  U.hexToRgb = function (hex) {
    let h = String(hex || '').replace('#', '').trim();
    if (h.length === 3) h = h.split('').map((c) => c + c).join('');
    const n = parseInt(h, 16);
    if (isNaN(n)) return { r: 0, g: 0, b: 0 };
    return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
  };

  U.rgbToHex = function (r, g, b) {
    return '#' + [r, g, b].map((v) => U.clamp(Math.round(v), 0, 255).toString(16).padStart(2, '0')).join('');
  };

  U.isTyping = function (e) {
    const t = e.target;
    return t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable);
  };

  /* ---------- 모달 ---------- */
  let modalState = null;
  U.openModal = function (opts) {
    const root = U.$('#modalRoot');
    const title = U.$('#modalTitle');
    const body = U.$('#modalBody');
    title.textContent = opts.title || '';
    body.innerHTML = '';
    root.hidden = false;
    document.body.classList.add('modal-open');
    const api = {
      body,
      root,
      close() {
        if (opts.onClose) {
          try { opts.onClose(); } catch (e) {}
        }
        root.hidden = true;
        body.innerHTML = '';
        modalState = null;
      },
      setTitle(t) { title.textContent = t; },
    };
    modalState = api;
    if (opts.build) opts.build(body, api);
    return api;
  };
  U.closeModal = function () {
    const root = U.$('#modalRoot');
    if (root.hidden) return;
    if (modalState) modalState.close();
    else root.hidden = true;
  };
  U.isModalOpen = function () {
    return !U.$('#modalRoot').hidden;
  };

  /* ---------- 내 보관함 (localStorage) ---------- */
  const GAL_KEY = 'geon.gallery.v1';
  const GAL_MAX = 8;
  U.gallery = {
    list() {
      const arr = U.store.get(GAL_KEY, []);
      return Array.isArray(arr) ? arr : [];
    },
    saveDataURL(dataURL, name) {
      const item = { id: U.uid(), name: name || '내 그림', data: dataURL, date: Date.now() };
      let arr = U.gallery.list();
      arr.unshift(item);
      arr = arr.slice(0, GAL_MAX);
      let ok = U.store.set(GAL_KEY, arr);
      while (!ok && arr.length > 1) {
        arr.pop();
        ok = U.store.set(GAL_KEY, arr);
      }
      if (!ok) {
        // 한 장도 저장 못 하면 기존 것 비우고 재시도
        arr = [item];
        ok = U.store.set(GAL_KEY, arr);
      }
      return ok ? item : null;
    },
    saveCanvas(canvas, name) {
      let dataURL;
      try {
        dataURL = U.shrinkCanvasToDataURL(canvas, 900, 'image/jpeg', 0.86);
      } catch (e) {
        return null;
      }
      return U.gallery.saveDataURL(dataURL, name);
    },
    remove(id) {
      const arr = U.gallery.list().filter((it) => it.id !== id);
      U.store.set(GAL_KEY, arr);
    },
    /* 내 보관함 모달 — onPick(dataURL, item) */
    open(opts) {
      opts = opts || {};
      U.openModal({
        title: opts.title || '🗃 내 보관함',
        build(body) {
          const grid = document.createElement('div');
          grid.className = 'gal-grid';
          const items = U.gallery.list();
          if (!items.length) {
            const empty = document.createElement('div');
            empty.className = 'gal-empty';
            empty.style.gridColumn = '1 / -1';
            empty.innerHTML = '아직 보관함이 비어 있어요.<br>아트 캔버스에서 <b>💾 보관함 저장</b>을 눌러 그림을 모아 보세요!';
            body.appendChild(empty);
            return;
          }
          items.forEach((it) => {
            const card = document.createElement('div');
            card.className = 'gal-item';
            const img = document.createElement('img');
            img.className = 'gal-thumb';
            img.src = it.data;
            img.alt = it.name || '내 그림';
            img.addEventListener('click', () => {
              U.closeModal();
              if (opts.onPick) opts.onPick(it.data, it);
            });
            const meta = document.createElement('div');
            meta.className = 'gal-meta';
            const d = new Date(it.date || Date.now());
            meta.innerHTML = '<span>' + U.escapeHtml(it.name || '내 그림') + '</span><span>' + (d.getMonth() + 1) + '/' + d.getDate() + '</span>';
            const acts = document.createElement('div');
            acts.className = 'gal-actions';
            const pickBtn = document.createElement('button');
            pickBtn.className = 'mini-btn';
            pickBtn.textContent = opts.pickLabel || '선택';
            pickBtn.addEventListener('click', () => {
              U.closeModal();
              if (opts.onPick) opts.onPick(it.data, it);
            });
            acts.appendChild(pickBtn);
            if (opts.onDelete) {
              const del = document.createElement('button');
              del.className = 'mini-btn';
              del.textContent = '삭제';
              del.addEventListener('click', () => {
                U.gallery.remove(it.id);
                card.remove();
                if (opts.onDelete) opts.onDelete(it);
                U.toast('보관함에서 지웠어요');
              });
              acts.appendChild(del);
            }
            card.appendChild(img);
            card.appendChild(meta);
            card.appendChild(acts);
            grid.appendChild(card);
          });
          body.appendChild(grid);
        },
      });
    },
  };

  /* ---------- 내 팔레트 (localStorage) ---------- */
  const PAL_KEY = 'geon.palette.v1';
  U.customPalette = {
    list() {
      const arr = U.store.get(PAL_KEY, []);
      return Array.isArray(arr) ? arr : [];
    },
    add(color) {
      const arr = U.customPalette.list();
      const c = String(color).toLowerCase();
      const idx = arr.indexOf(c);
      if (idx >= 0) arr.splice(idx, 1);
      arr.unshift(c);
      const out = arr.slice(0, 20);
      U.store.set(PAL_KEY, out);
      return out;
    },
    remove(color) {
      const out = U.customPalette.list().filter((c) => c !== color);
      U.store.set(PAL_KEY, out);
      return out;
    },
    clear() {
      U.store.set(PAL_KEY, []);
    },
  };

  /* MediaRecorder / captureStream 지원 여부 */
  U.supportsWebM = function () {
    if (typeof window.MediaRecorder === 'undefined') return false;
    if (!HTMLCanvasElement.prototype.captureStream) return false;
    try {
      return MediaRecorder.isTypeSupported('video/webm;codecs=vp8') || MediaRecorder.isTypeSupported('video/webm;codecs=vp9') || MediaRecorder.isTypeSupported('video/webm');
    } catch (e) {
      return false;
    }
  };
  U.pickWebMMime = function () {
    const types = ['video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm'];
    for (const t of types) {
      try { if (MediaRecorder.isTypeSupported(t)) return t; } catch (e) {}
    }
    return '';
  };
  U.sleep = (ms) => new Promise((r) => setTimeout(r, ms));
})();
