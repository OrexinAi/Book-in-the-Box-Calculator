(function (root) {
  'use strict';

  const Presets =
    typeof module !== 'undefined' && module.exports
      ? require('./presets.js')
      : root.BookBoxPresets;

  const E = 1e-9;
  const MAX_CUTS_2D = 14;
  const MAX_CUTS_REGION = 12;

  const fl = (x) => Math.floor(x + E);
  const r2 = (x) => Math.round(x * 100) / 100;

  function sampleSorted(arr, maxLen) {
    if (arr.length <= maxLen) return arr;
    const out = [];
    const step = (arr.length - 1) / (maxLen - 1);
    for (let i = 0; i < maxLen; i++) {
      out.push(arr[Math.round(i * step)]);
    }
    return [...new Set(out)];
  }

  /* ---- 2D guillotine packing of a×b rectangles (rotation allowed) ---- */
  function makePacker(a, b) {
    const memo = new Map();
    const cutMemo = new Map();
    const minSide = Math.min(a, b);
    const areaUnit = a * b;

    function cuts(L) {
      const ck = Math.round(L * 100);
      if (cutMemo.has(ck)) return cutMemo.get(ck);
      const s = new Set();
      for (const u of [a, b]) {
        if (u <= E) continue;
        const limit = Math.min(fl((L - E) / u), 200);
        for (let i = 1; i <= limit; i++) {
          const v = r2(i * u);
          if (v > E && v < L - E) s.add(v);
        }
      }
      const sorted = [...s].sort((x, y) => x - y);
      const res = sampleSorted(sorted, MAX_CUTS_2D);
      cutMemo.set(ck, res);
      return res;
    }

    function solve(L, W, d) {
      if (L < minSide - E || W < minSide - E) return { n: 0 };
      const k = Math.round(L * 100) + '_' + Math.round(W * 100) + '_' + d;
      if (memo.has(k)) return memo.get(k);

      const n1 = fl(L / a) * fl(W / b);
      const n2 = fl(L / b) * fl(W / a);
      let best = n1 >= n2 ? { n: n1, t: 'h', o: 0 } : { n: n2, t: 'h', o: 1 };
      const upperBound = fl((L * W) / areaUnit);

      if (d > 0 && best.n < upperBound) {
        for (const c of cuts(L)) {
          const n = solve(c, W, d - 1).n + solve(L - c, W, d - 1).n;
          if (n > best.n) {
            best = { n, t: 'x', c, d };
            if (best.n >= upperBound) break;
          }
        }
        if (best.n < upperBound) {
          for (const c of cuts(W)) {
            const n = solve(L, c, d - 1).n + solve(L, W - c, d - 1).n;
            if (n > best.n) {
              best = { n, t: 'y', c, d };
              if (best.n >= upperBound) break;
            }
          }
        }
      }
      memo.set(k, best);
      return best;
    }

    function build(L, W, ox, oy, d, out, kind) {
      const s = solve(L, W, d);
      if (!s.n) return;
      if (s.t === 'h') {
        const [w, h] = s.o ? [b, a] : [a, b];
        const nx = fl(L / w);
        const ny = fl(W / h);
        for (let i = 0; i < nx; i++) {
          for (let j = 0; j < ny; j++) {
            out.push({ x: ox + i * w, y: oy + j * h, w, h, k: kind });
          }
        }
      } else if (s.t === 'x') {
        build(s.c, W, ox, oy, d - 1, out, kind);
        build(L - s.c, W, ox + s.c, oy, d - 1, out, kind);
      } else {
        build(L, s.c, ox, oy, d - 1, out, kind);
        build(L, W - s.c, ox, oy + s.c, d - 1, out, kind);
      }
    }

    return {
      count: (L, W) => solve(L, W, 2).n,
      rects: (L, W, ox, oy, kind) => {
        const o = [];
        build(L, W, ox, oy, 2, o, kind);
        return o;
      }
    };
  }

  /* ---- Clearance & level helpers ---- */
  function level(c) {
    return c >= 3
      ? ['問題なし', 'ok']
      : c >= 1.5
      ? ['注意', 'caution']
      : c >= 0.5
      ? ['警告', 'warn']
      : ['非推奨', 'ng'];
  }

  function computeSingleClearance(rects, topRects, E3, B) {
    const [EW, ED, EH] = E3;
    let mx = 0;
    let my = 0;
    let mh = 0;
    for (const r of rects) {
      if (r.empty || r.l <= 0) continue;
      mx = Math.max(mx, r.x + r.w);
      my = Math.max(my, r.y + r.h);
      const unitH = r.k === 's' ? B.H : r.k === 'u' ? B.W : B.T;
      mh = Math.max(mh, r.l * unitH);
    }
    for (const r of topRects || []) {
      if (r.empty || r.tl <= 0) continue;
      mx = Math.max(mx, r.x + r.w);
      my = Math.max(my, r.y + r.h);
      mh = Math.max(mh, r.base + r.tl * B.T);
    }
    const cl = {
      w: Math.max(0, EW - mx),
      d: Math.max(0, ED - my),
      h: Math.max(0, EH - mh)
    };
    return {
      cl,
      min: Math.min(cl.w, cl.d, cl.h),
      tot: cl.w + cl.d + cl.h
    };
  }

  function computeMultiClearance(rects, topRects, E3, types) {
    const [EW, ED, EH] = E3;
    let mx = 0;
    let my = 0;
    let mh = 0;
    for (const r of rects) {
      if (r.empty || r.l <= 0) continue;
      const t = types[r.ti];
      mx = Math.max(mx, r.x + r.w);
      my = Math.max(my, r.y + r.h);
      const unitH = r.k === 's' ? t.H : r.k === 'u' ? t.W : t.T;
      mh = Math.max(mh, r.l * unitH);
    }
    for (const r of topRects || []) {
      if (r.empty || r.tl <= 0) continue;
      const t = types[r.ti];
      mx = Math.max(mx, r.x + r.w);
      my = Math.max(my, r.y + r.h);
      mh = Math.max(mh, r.base + r.tl * t.T);
    }
    const cl = {
      w: Math.max(0, EW - mx),
      d: Math.max(0, ED - my),
      h: Math.max(0, EH - mh)
    };
    return {
      cl,
      min: Math.min(cl.w, cl.d, cl.h),
      tot: cl.w + cl.d + cl.h
    };
  }

  /* ---- Page A: Single book size candidate search ----
     Orientations:
       s: 高さが縦（上辺が上） - supports multi-tier stacking (lay >= 1)
       u: 幅が縦（背表紙が上） - supports multi-tier stacking (lay >= 1)
       f: 厚さが縦（平積み）
     In 'mix' mode, also evaluates flat stacking on top of standing tiers.
  */
  function searchSingle(B, E3, mode, margin) {
    const { H, W, T } = B;
    const [EW, ED, EH] = E3;
    const uW = EW - margin;
    const uD = ED - margin;
    const uH = EH - margin;
    if (uW <= 0 || uD <= 0 || uH <= 0) return null;

    const P = {
      s: { v: H, d: [W, T], pk: makePacker(W, T) },
      u: { v: W, d: [H, T], pk: makePacker(H, T) },
      f: { v: T, d: [H, W], pk: makePacker(H, W) }
    };
    const fpk = P.f.pk;

    const maxLay = (k) => Math.max(0, fl(uH / P[k].v));

    /* Lightweight region count (no rect allocation) */
    function regionSpec(k, L, Wd, ox, oy, withTop) {
      const mL = maxLay(k);
      if (!mL || L <= 0 || Wd <= 0) return null;
      const baseCnt = P[k].pk.count(L, Wd);
      if (!baseCnt) return null;

      if (k === 'f' || !withTop) {
        return { k, L, Wd, ox, oy, l: mL, tl: 0, base: mL * P[k].v, totalN: baseCnt * mL };
      }

      const topCnt = fpk.count(L, Wd);
      let bestSpec = null;
      for (let l = mL; l >= 1; l--) {
        const baseH = l * P[k].v;
        const tl = topCnt > 0 ? Math.max(0, fl((uH - baseH) / T)) : 0;
        const totalN = baseCnt * l + topCnt * tl;
        if (
          !bestSpec ||
          totalN > bestSpec.totalN ||
          (totalN === bestSpec.totalN && l > bestSpec.l)
        ) {
          bestSpec = { k, L, Wd, ox, oy, l, tl, base: baseH, totalN };
        }
      }
      return bestSpec;
    }

    function materializeRegion(sp) {
      const r = P[sp.k].pk.rects(sp.L, sp.Wd, sp.ox, sp.oy, sp.k);
      r.forEach((x) => {
        x.l = sp.l;
      });
      let tr = [];
      if (sp.tl > 0) {
        tr = fpk.rects(sp.L, sp.Wd, sp.ox, sp.oy, 't');
        tr.forEach((x) => {
          x.base = sp.base;
          x.tl = sp.tl;
        });
      }
      return { k: sp.k, r, l: sp.l, tr, tl: sp.tl, base: sp.base };
    }

    let bestN = 0;
    let topSpecs = [];
    const consider = (specs) => {
      specs = specs.filter(Boolean);
      if (!specs.length) return;
      const n = specs.reduce((a, s) => a + s.totalN, 0);
      if (n < bestN) return;
      if (n > bestN) {
        bestN = n;
        topSpecs = [specs];
      } else {
        topSpecs.push(specs);
      }
    };

    const ks = mode === 'flat' ? ['f'] : mode === 'stand' ? ['s', 'u'] : ['s', 'u', 'f'];
    const withTop = mode === 'mix';

    ks.forEach((k) => consider([regionSpec(k, uW, uD, 0, 0, withTop)]));

    const cutSet = (L, dims) => {
      const q = new Set();
      dims.forEach((u) => {
        if (u <= E) return;
        const limit = Math.min(fl((L - E) / u), 200);
        for (let i = 1; i <= limit; i++) {
          q.add(r2(i * u));
          q.add(r2(L - i * u));
        }
      });
      const valid = [...q].filter((c) => c > 0.2 && c < L - 0.2).sort((a, b) => a - b);
      return sampleSorted(valid, MAX_CUTS_REGION);
    };

    for (const k1 of ks) {
      for (const k2 of ks) {
        if (k1 === k2) continue;
        const dims = P[k1].d.concat(P[k2].d);
        for (const axis of ['x', 'y']) {
          const L = axis === 'x' ? uW : uD;
          for (const c of cutSet(L, dims)) {
            if (axis === 'x') {
              consider([
                regionSpec(k1, c, uD, 0, 0, withTop),
                regionSpec(k2, L - c, uD, c, 0, withTop)
              ]);
            } else {
              consider([
                regionSpec(k1, uW, c, 0, 0, withTop),
                regionSpec(k2, uW, L - c, 0, c, withTop)
              ]);
            }
          }
        }
      }
    }

    if (!topSpecs.length) return null;

    const cands = topSpecs.map((specs) => {
      const regs = specs.map(materializeRegion);
      const rects = [].concat(...regs.map((g) => g.r));
      const topRects = [];
      const c = { s: 0, u: 0, f: 0, top: 0 };
      let flatLay = 0;
      let standLay = 0;

      for (const g of regs) {
        c[g.k] += g.r.length * g.l;
        if (g.k === 'f') {
          flatLay = Math.max(flatLay, g.l);
        } else {
          standLay = Math.max(standLay, g.l);
          if (g.tl > 0 && g.tr.length) {
            c.top += g.tr.length * g.tl;
            g.tr.forEach((t) => topRects.push(t));
          }
        }
      }

      const { cl, min, tot } = computeSingleClearance(rects, topRects, E3, B);
      const cov = rects.reduce((a, r) => a + r.w * r.h, 0) / (EW * ED);
      return {
        cov,
        rects,
        topRects,
        s: c.s,
        u: c.u,
        f: c.f,
        top: c.top,
        lay: flatLay,
        standLay,
        cl,
        n: c.s + c.u + c.f + c.top,
        min,
        tot
      };
    });

    const dc = (p, q) =>
      mode === 'mix' && Math.abs(q.cov - p.cov) > 1e-6 ? q.cov - p.cov : 0;
    cands.sort((p, q) => q.n - p.n || dc(p, q) || q.min - p.min || q.tot - p.tot);
    return cands[0] || null;
  }

  /* ---- Reduce 1 book cleanly and recalculate clearance ---- */
  function reduceOneSingle(b, E3, B) {
    const c = Object.assign({}, b, {
      rects: b.rects.map((r) => Object.assign({}, r)),
      topRects: (b.topRects || []).map((r) => Object.assign({}, r))
    });

    if (c.top > 0) {
      c.top--;
      const lastTop = c.topRects[c.topRects.length - 1];
      if (lastTop.tl > 1) {
        lastTop.tl--;
        lastTop.reducedLayer = true;
        c.note = '縦置きの上に積む平積み（最上段の点線枠）を1冊分空けてください。';
      } else {
        lastTop.tl = 0;
        lastTop.empty = true;
        c.note = '縦置きの上に積む平積み（点線位置）を1冊分空けてください。';
      }
    } else {
      const k = c.f > 0 ? 'f' : c.u > 0 ? 'u' : 's';
      c[k]--;
      for (let i = c.rects.length - 1; i >= 0; i--) {
        if (c.rects[i].k === k && !c.rects[i].empty) {
          if (c.rects[i].l > 1) {
            c.rects[i].l--;
            c.rects[i].reducedLayer = true;
            c.note = '点線枠の山（最上段）を1冊分空けてください。';
          } else {
            c.rects[i].l = 0;
            c.rects[i].empty = true;
            c.note = '点線の位置（1冊分）を空けてください。';
          }
          break;
        }
      }
    }

    c.n--;
    c.reduced = true;
    const upd = computeSingleClearance(c.rects, c.topRects, E3, B);
    c.cl = upd.cl;
    c.min = upd.min;
    c.tot = upd.tot;
    return c;
  }

  function failReason(B, E3, mode) {
    const { H, W, T } = B;
    const [, , EH] = E3;
    const vs = mode === 'flat' ? [T] : mode === 'stand' ? [H, W] : [H, W, T];
    if (Math.min(...vs) > EH + E) return '高さが不足しています。';
    return '幅・奥行きが不足しています。';
  }

  function getPlacementTitle(b) {
    const hasStand = b.s > 0 || b.u > 0;
    const hasFlat = b.f > 0 || b.top > 0;
    if (hasStand && hasFlat) return '混合配置（縦置き＋平積み）';
    if (b.s > 0 && b.u > 0) return '縦置き（上辺が上＋背表紙が上）';
    if (b.s > 0) return '縦置き（上辺が上）' + (b.standLay > 1 ? `・${b.standLay}段` : '');
    if (b.u > 0) return '縦置き（背表紙が上）' + (b.standLay > 1 ? `・${b.standLay}段` : '');
    const active = b.rects.filter((r) => !r.empty);
    const mixedRot = new Set(active.map((r) => r.w > r.h)).size > 1;
    return '平積み' + (mixedRot ? '（向き混在）' : '');
  }

  /* ---- Page A high-level calculation ---- */
  function calculateSingle(B, X, pt, mode) {
    const E3 = X.map((v) => v - 2 * pt);
    if (E3.some((v) => v <= 0)) {
      return { error: '梱包材が厚すぎるため、箱内の有効寸法がありません。' };
    }
    let best = searchSingle(B, E3, mode, 0.501);
    const loose = searchSingle(B, E3, mode, 0);
    let alt = null;

    if (!best && loose) {
      if (loose.n <= 1) {
        return { error: 'この箱には余裕を持って収納できません。' };
      }
      best = reduceOneSingle(loose, E3, B);
      alt = loose.n;
    } else if (best && loose && loose.n > best.n) {
      alt = loose.n;
    }

    if (!best) {
      const why = failReason(B, E3, mode);
      return { error: 'この箱には指定された本を収納できません。' + (why ? ' ' + why : '') };
    }

    const totalWeightG = best.n * (B.weightG || 0);
    const courier = estimateCourierTier(X);
    const weightInfo = evaluateWeight(totalWeightG, courier);

    return {
      E3,
      best,
      alt,
      title: getPlacementTitle(best),
      courier,
      weightInfo
    };
  }

  /* ---- Page B: Multi-size packing inside one box ----
     Now supports:
       1. Multi-tier standing (lay = fl(uH / v))
       2. Flat stacking on top of standing regions in 'mix' mode (parity with Page A!)
       3. Scoped packer cache (no unbounded global leak)
  */
  function mixFill(E3, types, rem0, mode, margin, packerCache, priorityWeights) {
    const [EW, ED, EH] = E3;
    const uW = EW - margin;
    const uD = ED - margin;
    const uH = EH - margin;
    if (uW <= 0 || uD <= 0 || uH <= 0) return null;

    const pks = packerCache || new Map();
    const getPk = (a, b) => {
      const key = r2(a) + '_' + r2(b);
      if (!pks.has(key)) pks.set(key, makePacker(a, b));
      return pks.get(key);
    };

    const weights = priorityWeights || types.map(() => 1);
    const scoreOf = (c) => c.used.reduce((acc, cnt, idx) => acc + cnt * weights[idx], 0);

    const ks = mode === 'flat' ? ['f'] : mode === 'stand' ? ['s', 'u'] : ['s', 'u', 'f'];
    const opts = [];
    types.forEach((t, ti) =>
      ks.forEach((k) => {
        const v = k === 's' ? t.H : k === 'u' ? t.W : t.T;
        const d = k === 's' ? [t.W, t.T] : k === 'u' ? [t.H, t.T] : [t.H, t.W];
        const lay = fl(uH / v);
        if (lay > 0) {
          opts.push({ ti, k, lay, v, d, pk: getPk(d[0], d[1]), cuts: {} });
        }
      })
    );
    if (!opts.length) return null;

    const cutList = (o, full) => {
      const key = r2(full);
      if (o.cuts[key]) return o.cuts[key];
      const q = new Set();
      o.d.forEach((u) => {
        if (u <= E) return;
        const limit = Math.min(fl((full - E) / u), 200);
        for (let i = 1; i <= limit; i++) q.add(r2(i * u));
      });
      q.add(r2(full));
      return (o.cuts[key] = [...q].sort((a, b) => a - b));
    };

    const mkItem = (o, L, Wd, ox, oy, n) => {
      let r = o.pk.rects(L, Wd, ox, oy, o.k);
      const nr = Math.ceil(n / o.lay);
      r = r.slice(0, nr);
      r.forEach((x, i) => {
        x.l = i < nr - 1 ? o.lay : n - (nr - 1) * o.lay;
        x.ti = o.ti;
      });
      const used = rem0.map(() => 0);
      used[o.ti] = n;
      return {
        n,
        items: [{ ti: o.ti, k: o.k, rects: r, v: o.v, box: { ox, oy, L, Wd } }],
        used
      };
    };

    const merge = (a, b) => ({
      n: a.n + b.n,
      items: a.items.concat(b.items),
      used: a.used.map((u, i) => u + b.used[i])
    });

    const rec = (L, Wd, ox, oy, rem, dp) => {
      let best = { n: 0, items: [], used: rem.map(() => 0) };
      let bestScore = 0;
      const area = (c) =>
        c.items.reduce((a, it) => a + it.rects.reduce((b, r) => b + r.w * r.h, 0), 0);
      const bt = (c) => {
        const sc = scoreOf(c);
        if (
          sc > bestScore ||
          (sc === bestScore && c.n > best.n) ||
          (mode === 'mix' && sc === bestScore && c.n === best.n && c.n > 0 && area(c) > area(best) + 1e-6)
        ) {
          best = c;
          bestScore = sc;
        }
      };

      for (const o of opts) {
        const need = rem[o.ti];
        if (need <= 0) continue;
        const cap = o.pk.count(L, Wd) * o.lay;
        if (!cap) continue;
        if (cap <= need) {
          bt(mkItem(o, L, Wd, ox, oy, cap));
          continue;
        }
        for (const ax of ['x', 'y']) {
          const full = ax === 'x' ? L : Wd;
          const cl = cutList(o, full);
          const cnt = (c) => (ax === 'x' ? o.pk.count(c, Wd) : o.pk.count(L, c)) * o.lay;
          let lo = 0;
          let hi = cl.length - 1;
          if (cnt(cl[hi]) < need) continue;
          while (lo < hi) {
            const mid = (lo + hi) >> 1;
            if (cnt(cl[mid]) >= need) hi = mid;
            else lo = mid + 1;
          }
          const c = cl[lo];
          let res = mkItem(o, ax === 'x' ? c : L, ax === 'x' ? Wd : c, ox, oy, need);
          if (dp > 0 && c < full - 0.2) {
            const rm = rem.slice();
            rm[o.ti] -= need;
            res = merge(
              res,
              ax === 'x'
                ? rec(L - c, Wd, ox + c, oy, rm, dp - 1)
                : rec(L, Wd - c, ox, oy + c, rm, dp - 1)
            );
          }
          bt(res);
        }
      }

      if (dp >= 2) {
        for (const ax of ['x', 'y']) {
          const full = ax === 'x' ? L : Wd;
          const q = new Set();
          opts.forEach((o) =>
            o.d.forEach((u) => {
              if (u <= E) return;
              const limit = Math.min(fl((full - 0.3) / u), 200);
              for (let i = 1; i <= limit; i++) q.add(r2(i * u));
            })
          );
          const cs = sampleSorted([...q].sort((a, b) => a - b), 8);
          for (const c of cs) {
            const a = ax === 'x' ? rec(c, Wd, ox, oy, rem, dp - 1) : rec(L, c, ox, oy, rem, dp - 1);
            if (!a.n) continue;
            const rm = rem.map((v, i) => v - a.used[i]);
            const b =
              ax === 'x'
                ? rec(L - c, Wd, ox + c, oy, rm, dp - 1)
                : rec(L, Wd - c, ox, oy + c, rm, dp - 1);
            bt(merge(a, b));
          }
        }
      }
      return best;
    };

    const res = rec(uW, uD, 0, 0, rem0.slice(), 2);
    if (!res.n) return null;

    /* In 'mix' mode, pack remaining books flat on top of existing regions (standing or partial flat stacks) */
    res.topRects = [];
    if (mode === 'mix') {
      const remAfter = rem0.map((v, i) => v - res.used[i]);
      if (remAfter.some((v) => v > 0)) {
        for (const it of res.items) {
          if (!it.rects.length) continue;
          const maxL = Math.max(...it.rects.map((r) => r.l));
          const baseH = maxL * it.v;
          const remH = uH - baseH;
          if (remH <= E) continue;

          const { ox, oy, L, Wd } = it.box;
          let bestTop = null;
          types.forEach((t, ti) => {
            if (remAfter[ti] <= 0) return;
            if (it.k === 'f' && ti === it.ti) return;
            const tlMax = fl(remH / t.T);
            if (tlMax <= 0) return;
            const fpk = getPk(t.H, t.W);
            const cap = fpk.count(L, Wd) * tlMax;
            if (cap <= 0) return;
            const take = Math.min(cap, remAfter[ti]);
            const sc = take * weights[ti];
            if (!bestTop || sc > bestTop.sc || (sc === bestTop.sc && take > bestTop.take)) {
              bestTop = { ti, t, fpk, tlMax, take, sc };
            }
          });

          if (bestTop) {
            const { ti, tlMax, take, fpk } = bestTop;
            let tr = fpk.rects(L, Wd, ox, oy, 't');
            const nr = Math.ceil(take / tlMax);
            tr = tr.slice(0, nr);
            tr.forEach((x, idx) => {
              x.tl = idx < nr - 1 ? tlMax : take - (nr - 1) * tlMax;
              x.base = baseH;
              x.ti = ti;
            });
            res.topRects.push(...tr);
            res.used[ti] += take;
            res.n += take;
            remAfter[ti] -= take;
          }
        }
      }
    }

    res.rects = [].concat(...res.items.map((i) => i.rects));
    const upd = computeMultiClearance(res.rects, res.topRects, E3, types);
    res.cl = upd.cl;
    res.min = upd.min;
    res.tot = upd.tot;
    return res;
  }

  function fillBox(X, types, rem, pt, mode, packerCache, priorityWeights) {
    const E3 = X.map((v) => v - 2 * pt);
    if (E3.some((v) => v <= 0)) return null;

    let r = mixFill(E3, types, rem, mode, 0.501, packerCache, priorityWeights);
    if (r) {
      r.E3 = E3;
      return r;
    }

    r = mixFill(E3, types, rem, mode, 0, packerCache, priorityWeights);
    if (r && r.n > 1) {
      if (r.topRects && r.topRects.length > 0) {
        const lastTop = r.topRects[r.topRects.length - 1];
        if (lastTop.tl > 1) {
          lastTop.tl--;
          lastTop.reducedLayer = true;
          r.note = '縦置きの上に積む平積み（最上段）を1冊分空けてください。';
        } else {
          lastTop.tl = 0;
          lastTop.empty = true;
          r.note = '縦置きの上に積む平積み（点線位置）を1冊分空けてください。';
        }
        r.used[lastTop.ti]--;
      } else {
        const it = r.items[r.items.length - 1];
        const x = it.rects[it.rects.length - 1];
        if (x.l > 1) {
          x.l--;
          x.reducedLayer = true;
          r.note = '点線枠の山（最上段）を1冊分空けてください。';
        } else {
          x.l = 0;
          x.empty = true;
          r.note = '点線の位置（1冊分）を空けてください。';
        }
        r.used[it.ti]--;
      }
      r.n--;
      r.reduced = true;
      r.E3 = E3;
      const upd = computeMultiClearance(r.rects, r.topRects, E3, types);
      r.cl = upd.cl;
      r.min = upd.min;
      r.tot = upd.tot;
      return r;
    }
    return null;
  }

  /* ---- Courier size & weight helpers ---- */
  function estimateCourierTier(innerDims) {
    const innerSum = r2(innerDims[0] + innerDims[1] + innerDims[2]);
    // Standard 3–5mm corrugated wall adds ~1.5cm total across W+D+H
    const outerSumEst = r2(innerSum + 1.5);
    const tier = Presets.COURIER_TIERS.find((t) => outerSumEst <= t.maxSum);
    if (!tier) {
      return {
        innerSum,
        outerSumEst,
        label: '200サイズ超（規格外）',
        size: null,
        yamatoKg: null,
        yupackKg: null
      };
    }
    return {
      innerSum,
      outerSumEst,
      label: `宅配${tier.size}サイズ目安`,
      size: tier.size,
      yamatoKg: tier.yamatoKg,
      yupackKg: tier.yupackKg
    };
  }

  function evaluateWeight(totalGrams, courier) {
    const kg = r2(totalGrams / 1000);
    let label = '扱いやすい重さ';
    let key = 'ok';
    let advice = '';

    if (kg > 25) {
      label = '25kg超（非常に危険）';
      key = 'ng';
      advice = '25kgを超えると一般的な宅配便（ゆうパック・宅急便160）の上限を超え、底抜けや腰を痛める危険が高いです。箱を分けることを強くおすすめします。';
    } else if (kg >= 20) {
      label = '非常に重い（20kg以上）';
      key = 'warn';
      advice = '20kg以上の本は持ち運びの負担が大きく、段ボール底面のH貼り補強が必須です。引っ越し時は小さめの箱に分けると安全です。';
    } else if (kg >= 15) {
      label = 'やや重め（15kg以上）';
      key = 'caution';
      advice = '本が詰まって重くなります。底面をガムテープで十字・H貼り補強すると安心です。';
    }

    const courierWarnings = [];
    if (courier && courier.yamatoKg && kg > courier.yamatoKg) {
      courierWarnings.push(
        `ヤマト宅急便（${courier.size}サイズ上限${courier.yamatoKg}kg）を超過する目安です（超過時は上のサイズ料金になります）。`
      );
    }
    if (courier && courier.yupackKg && kg > courier.yupackKg) {
      courierWarnings.push(`ゆうパック上限（${courier.yupackKg}kg）を超過する目安です。`);
    }

    return { grams: Math.round(totalGrams), kg, label, key, advice, courierWarnings };
  }

  /* ---- Page B: Multi-box planning ----
     Prioritizes book types that fit in fewer remaining box sizes
     so large books are packed into large boxes before small books take that space.
  */
  function canFitSingleBook(X, t, pt, mode) {
    const E3 = X.map((v) => v - 2 * pt);
    if (E3.some((v) => v <= 0)) return false;
    const [EW, ED, EH] = E3;
    const ks = mode === 'flat' ? ['f'] : mode === 'stand' ? ['s', 'u'] : ['s', 'u', 'f'];
    return ks.some((k) => {
      const v = k === 's' ? t.H : k === 'u' ? t.W : t.T;
      const [d1, d2] = k === 's' ? [t.W, t.T] : k === 'u' ? [t.H, t.T] : [t.H, t.W];
      return v <= EH + E && ((d1 <= EW + E && d2 <= ED + E) || (d2 <= EW + E && d1 <= ED + E));
    });
  }

  function planMultiBox(boxDefs, types, pt, mode) {
    const packerCache = new Map();
    const boxes = [];
    boxDefs.forEach((b) => {
      for (let i = 0; i < b.q; i++) {
        boxes.push({ X: b.X.slice(), used: false });
      }
    });

    let rem = types.map((t) => t.c);
    const total = rem.reduce((a, b) => a + b, 0);
    const plan = [];
    const vol = (X) => X[0] * X[1] * X[2];

    while (rem.some((v) => v > 0)) {
      const sum = rem.reduce((a, b) => a + b, 0);
      const unused = boxes.filter((x) => !x.used);
      if (!unused.length) break;

      const uniqueUnusedDims = [];
      const seenU = new Set();
      unused.forEach((x) => {
        const k = x.X.join('x');
        if (!seenU.has(k)) {
          seenU.add(k);
          uniqueUnusedDims.push(x.X);
        }
      });

      // Compute scarcity weight: books that fit in fewer distinct remaining box sizes get higher priority
      const weights = types.map((t, ti) => {
        if (rem[ti] <= 0) return 1;
        if (uniqueUnusedDims.length <= 1) return 1;
        let fitCount = 0;
        for (const X of uniqueUnusedDims) {
          if (canFitSingleBook(X, t, pt, mode)) fitCount++;
        }
        return fitCount > 0 && fitCount < uniqueUnusedDims.length
          ? Math.round(10000 / fitCount)
          : 1;
      });

      const seen = new Map();
      const av = unused
        .map((x) => {
          const k = x.X.join('x');
          if (!seen.has(k)) {
            seen.set(k, fillBox(x.X, types, rem, pt, mode, packerCache, weights));
          }
          return { x, r: seen.get(k) };
        })
        .filter((o) => o.r);

      if (!av.length) break;

      const fitsAll = av.filter((o) => o.r.n >= sum).sort((a, b) => vol(a.x.X) - vol(b.x.X));
      let pick;
      if (fitsAll.length) {
        pick = fitsAll[0];
      } else {
        const weightedScore = (o) =>
          o.r.used.reduce((acc, cnt, idx) => acc + cnt * weights[idx], 0);
        av.sort(
          (a, b) =>
            weightedScore(b) - weightedScore(a) || b.r.n - a.r.n || vol(a.x.X) - vol(b.x.X)
        );
        pick = av[0];
      }

      pick.x.used = true;
      rem = rem.map((v, i) => v - pick.r.used[i]);
      const boxWeightG = pick.r.used.reduce(
        (acc, cnt, idx) => acc + cnt * (types[idx].weightG || 0),
        0
      );
      const courier = estimateCourierTier(pick.x.X);
      const weightInfo = evaluateWeight(boxWeightG, courier);
      plan.push({ X: pick.x.X, r: pick.r, courier, weightInfo });
    }

    // Leftover analysis (per type + combined extra boxes estimate)
    const left = [];
    const uniqueBoxDims = [];
    const seenDim = new Set();
    boxes.forEach((x) => {
      const k = x.X.join('x');
      if (!seenDim.has(k)) {
        seenDim.add(k);
        uniqueBoxDims.push(x.X);
      }
    });

    rem.forEach((v, ti) => {
      if (v <= 0) return;
      let best = null;
      uniqueBoxDims.forEach((X) => {
        const rm = rem.map(() => 0);
        rm[ti] = 99999;
        const r = fillBox(X, types, rm, pt, mode, packerCache);
        if (r && (!best || r.n > best.r.n)) best = { X, r };
      });
      left.push({ ti, rem: v, best });
    });

    // Combined extra-box estimate for all leftover books mixed together
    let combinedExtra = null;
    if (left.length > 1 && uniqueBoxDims.length) {
      let bestCombined = null;
      for (const X of uniqueBoxDims) {
        let simRem = rem.slice();
        let count = 0;
        let ok = true;
        while (simRem.some((v) => v > 0) && count < 100) {
          const r = fillBox(X, types, simRem, pt, mode, packerCache);
          if (!r || r.n <= 0) {
            ok = false;
            break;
          }
          simRem = simRem.map((v, i) => v - r.used[i]);
          count++;
        }
        if (ok && simRem.every((v) => v === 0)) {
          if (!bestCombined || count < bestCombined.count) {
            bestCombined = { X, count };
          }
        }
      }
      combinedExtra = bestCombined;
    }

    const done = total - rem.reduce((a, b) => a + b, 0);
    const totalWeightG = plan.reduce((acc, p) => acc + p.weightInfo.grams, 0);

    return {
      plan,
      left,
      combinedExtra,
      done,
      total,
      totalWeightKg: r2(totalWeightG / 1000)
    };
  }

  const exported = {
    E,
    fl,
    r2,
    makePacker,
    level,
    computeSingleClearance,
    computeMultiClearance,
    searchSingle,
    reduceOneSingle,
    failReason,
    getPlacementTitle,
    calculateSingle,
    mixFill,
    fillBox,
    estimateCourierTier,
    evaluateWeight,
    planMultiBox
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = exported;
  } else {
    root.BookBoxPacker = exported;
  }
})(typeof window !== 'undefined' ? window : globalThis);
