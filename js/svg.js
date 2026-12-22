(function (root) {
  'use strict';

  const r2 = (x) => Math.round(x * 100) / 100;
  let markerSeq = 0;

  const ORIENT_COLOR = {
    s: 'var(--orient-s)',
    u: 'var(--orient-u)',
    f: 'var(--orient-f)'
  };

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  /* Compute responsive stroke & font scale from box dimensions */
  function getScale(w, h) {
    const maxDim = Math.max(w, h, 10);
    const u = maxDim / 100;
    return {
      padTop: r2(u * 7.5),
      padSide: r2(u * 3.5),
      padRight: r2(u * 11),
      padBottom: r2(u * 3.5),
      boxStroke: r2(u * 0.65),
      bookStroke: r2(u * 0.32),
      dashStroke: r2(u * 0.6),
      dashPattern: `${r2(u * 1.8)} ${r2(u * 1.1)}`,
      dimFont: r2(u * 3.8),
      arrowStroke: r2(u * 0.52)
    };
  }

  function renderDimLabels(W, H, sc, labelW, labelH) {
    return (
      `<text x="${r2(W / 2)}" y="${r2(-sc.padTop * 0.36)}" font-size="${sc.dimFont}" fill="var(--sub)" text-anchor="middle" font-weight="600">${escapeHtml(labelW)}</text>` +
      `<text x="${r2(W + sc.padRight * 0.45)}" y="${r2(H / 2)}" font-size="${sc.dimFont}" fill="var(--sub)" text-anchor="middle" dominant-baseline="central" font-weight="600" transform="rotate(90 ${r2(W + sc.padRight * 0.45)} ${r2(H / 2)})">${escapeHtml(labelH)}</text>`
    );
  }

  /* ---- Top-down view (Width × Depth) ---- */
  function renderTopSvg(rects, topRects, E3, options) {
    const opts = options || {};
    const types = opts.types || null;
    const EW = E3[0];
    const ED = E3[1];
    const sc = getScale(EW, ED);
    const id = 'ah_' + ++markerSeq;

    const vx = -sc.padSide;
    const vy = -sc.padTop;
    const vw = r2(EW + sc.padSide + sc.padRight);
    const vh = r2(ED + sc.padTop + sc.padBottom);

    let body = `<rect x="0" y="0" width="${r2(EW)}" height="${r2(ED)}" fill="var(--svg-inner)" stroke="var(--fg)" stroke-width="${sc.boxStroke}"/>`;
    body += renderDimLabels(EW, ED, sc, `幅 ${r2(EW)}cm`, `奥行 ${r2(ED)}cm`);

    for (const r of rects) {
      const g = `x="${r2(r.x)}" y="${r2(r.y)}" width="${r2(r.w)}" height="${r2(r.h)}"`;
      if (r.empty) {
        body += `<rect ${g} fill="none" stroke="var(--ng)" stroke-width="${sc.dashStroke}" stroke-dasharray="${sc.dashPattern}"/>`;
        continue;
      }

      const col = ORIENT_COLOR[r.k] || ORIENT_COLOR.s;
      body += `<rect ${g} fill="${col}" stroke="var(--card)" stroke-width="${sc.bookStroke}"/>`;

      if (r.reducedLayer) {
        body += `<rect ${g} fill="none" stroke="var(--ng)" stroke-width="${sc.dashStroke}" stroke-dasharray="${sc.dashPattern}"/>`;
      }

      const hor = r.w >= r.h;
      const longSide = Math.max(r.w, r.h);
      const shortSide = Math.min(r.w, r.h);
      const cx = r.x + r.w / 2;
      const cy = r.y + r.h / 2;
      const aStroke = r2(Math.min(sc.arrowStroke, shortSide * 0.16));

      if (types && typeof r.ti === 'number') {
        const hl = longSide / 2;
        const fs = r2(Math.min(shortSide * 0.72, longSide * 0.28, sc.dimFont * 1.15));
        const tx = hor ? cx - hl * 0.48 : cx;
        const ty = hor ? cy : cy + hl * 0.48;
        if (fs >= 0.35) {
          body += `<text x="${r2(tx)}" y="${r2(ty)}" font-size="${fs}" fill="#fff" font-weight="700" text-anchor="middle" dominant-baseline="central">${escapeHtml(types[r.ti].ch)}</text>`;
        }
        const d = hor
          ? `M${r2(cx - hl * 0.12)},${r2(cy)} H${r2(cx + hl * 0.65)}`
          : `M${r2(cx)},${r2(cy + hl * 0.12)} V${r2(cy - hl * 0.65)}`;
        body += `<path d="${d}" stroke="#fff" stroke-width="${aStroke}" marker-end="url(#${id})"/>`;
      } else {
        const len = longSide * 0.28;
        const d = hor
          ? `M${r2(cx - len)},${r2(cy)} H${r2(cx + len)}`
          : `M${r2(cx)},${r2(cy + len)} V${r2(cy - len)}`;
        body += `<path d="${d}" stroke="#fff" stroke-width="${aStroke}" marker-end="url(#${id})"/>`;
      }
    }

    for (const r of topRects || []) {
      const g = `x="${r2(r.x)}" y="${r2(r.y)}" width="${r2(r.w)}" height="${r2(r.h)}"`;
      const stroke = r.empty || r.reducedLayer ? 'var(--ng)' : 'var(--orient-f)';
      const fillOp = r.empty ? 0 : 0.16;
      body += `<rect ${g} fill="var(--orient-f)" fill-opacity="${fillOp}" stroke="${stroke}" stroke-width="${sc.dashStroke}" stroke-dasharray="${sc.dashPattern}"/>`;
      if (types && typeof r.ti === 'number' && !r.empty) {
        const fs = r2(Math.min(Math.min(r.w, r.h) * 0.55, sc.dimFont * 1.1));
        if (fs >= 0.4) {
          body += `<text x="${r2(r.x + r.w / 2)}" y="${r2(r.y + r.h / 2)}" font-size="${fs}" fill="var(--fg)" font-weight="700" text-anchor="middle" dominant-baseline="central">${escapeHtml(types[r.ti].ch)}</text>`;
        }
      }
    }

    return `<svg class="pv" viewBox="${vx} ${vy} ${vw} ${vh}" role="img" aria-label="上から見た配置図（幅${r2(EW)}cm×奥行${r2(ED)}cm）"><title>上から見た配置図（幅${r2(EW)}cm×奥行${r2(ED)}cm）</title><defs><marker id="${id}" markerWidth="4" markerHeight="4" refX="3" refY="2" orient="auto"><path d="M0,0 L4,2 L0,4 z" fill="#fff"/></marker></defs>${body}</svg>`;
  }

  /* ---- Front / Side projection view (Width or Depth × Height) ---- */
  function renderSideSvg(rects, topRects, E3, axis, options) {
    const opts = options || {};
    const B = opts.book || null;
    const types = opts.types || null;
    const Lw = axis === 'x' ? E3[0] : E3[1];
    const Hh = E3[2];
    const sc = getScale(Lw, Hh);

    const vx = -sc.padSide;
    const vy = -sc.padTop;
    const vw = r2(Lw + sc.padSide + sc.padRight);
    const vh = r2(Hh + sc.padTop + sc.padBottom);

    const slots = new Map();
    const addSlot = (a, w, yb, h, col, isTop, label) => {
      const key = `${isTop ? 't' : 'b'}_${col}_${r2(a)}_${r2(w)}_${r2(yb)}_${r2(h)}`;
      if (!slots.has(key)) {
        slots.set(key, { a, w, yb, h, col, isTop, label, count: 1 });
      } else {
        const entry = slots.get(key);
        entry.count++;
        if (label && entry.label !== label) entry.label = '';
      }
    };

    for (const r of rects) {
      if (r.empty || r.l <= 0) continue;
      const a = axis === 'x' ? r.x : r.y;
      const w = axis === 'x' ? r.w : r.h;
      const t = types ? types[r.ti] : B;
      const unitH = r.k === 's' ? t.H : r.k === 'u' ? t.W : t.T;
      const col = ORIENT_COLOR[r.k] || ORIENT_COLOR.s;
      const label = types ? types[r.ti].ch : '';
      for (let i = 0; i < r.l; i++) {
        addSlot(a, w, i * unitH, unitH, col, false, label);
      }
    }

    for (const r of topRects || []) {
      if (r.empty || r.tl <= 0) continue;
      const a = axis === 'x' ? r.x : r.y;
      const w = axis === 'x' ? r.w : r.h;
      const t = types ? types[r.ti] : B;
      const label = types ? types[r.ti].ch : '';
      for (let j = 0; j < r.tl; j++) {
        addSlot(a, w, r.base + j * t.T, t.T, ORIENT_COLOR.f, true, label);
      }
    }

    let g = `<rect x="0" y="0" width="${r2(Lw)}" height="${r2(Hh)}" fill="var(--svg-inner)" stroke="var(--fg)" stroke-width="${sc.boxStroke}"/>`;
    const axisLabel = axis === 'x' ? `幅 ${r2(Lw)}cm` : `奥行 ${r2(Lw)}cm`;
    g += renderDimLabels(Lw, Hh, sc, axisLabel, `高さ ${r2(Hh)}cm`);

    const placedLabels = [];
    let labelsSvg = '';

    for (const s of slots.values()) {
      const y = r2(Hh - s.yb - s.h);
      // Darker fill as more books align along the depth axis
      const opacity = r2(Math.min(0.88, 0.36 + (s.count - 1) * 0.14));
      if (s.isTop) {
        g += `<rect x="${r2(s.a)}" y="${y}" width="${r2(s.w)}" height="${r2(s.h)}" fill="${s.col}" fill-opacity="${r2(Math.min(0.45, 0.16 + (s.count - 1) * 0.08))}" stroke="${s.col}" stroke-width="${sc.dashStroke}" stroke-dasharray="${sc.dashPattern}"/>`;
      } else {
        g += `<rect x="${r2(s.a)}" y="${y}" width="${r2(s.w)}" height="${r2(s.h)}" fill="${s.col}" fill-opacity="${opacity}" stroke="var(--card)" stroke-width="${sc.bookStroke}"/>`;
      }
      if (s.label) {
        const fs = r2(Math.min(s.w * 0.65, s.h * 0.45, sc.dimFont * 1.1));
        if (fs >= 0.45) {
          const cx = s.a + s.w / 2;
          const cy = y + s.h / 2;
          const collides = placedLabels.some((p) => {
            const minDist = Math.max(fs, p.fs) * 0.95;
            return Math.abs(cx - p.cx) < minDist && Math.abs(cy - p.cy) < minDist;
          });
          if (!collides) {
            placedLabels.push({ cx, cy, fs });
            labelsSvg += `<text x="${r2(cx)}" y="${r2(cy)}" font-size="${fs}" fill="var(--fg)" font-weight="700" text-anchor="middle" dominant-baseline="central">${escapeHtml(s.label)}</text>`;
          }
        }
      }
    }

    g += labelsSvg;

    const titleText =
      axis === 'x'
        ? `正面から見た配置図（幅${r2(Lw)}cm×高さ${r2(Hh)}cm）`
        : `側面から見た配置図（奥行${r2(Lw)}cm×高さ${r2(Hh)}cm）`;
    return `<svg class="pv" viewBox="${vx} ${vy} ${vw} ${vh}" role="img" aria-label="${titleText}"><title>${titleText}</title>${g}</svg>`;
  }

  const exported = {
    renderTopSvg,
    renderSideSvg
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = exported;
  } else {
    root.BookBoxSvg = exported;
  }
})(typeof window !== 'undefined' ? window : globalThis);
