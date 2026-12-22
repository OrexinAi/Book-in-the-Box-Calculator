(function () {
  'use strict';

  const Presets = window.BookBoxPresets;
  const Packer = window.BookBoxPacker;
  const Svg = window.BookBoxSvg;

  const { BOOK_PRESETS, BOX_PRESETS, ADSENSE, buildAffiliateLink } = Presets;
  const { r2, level, calculateSingle, estimateCourierTier, planMultiBox } = Packer;

  const $ = (id) => document.getElementById(id);
  const STORAGE_KEY = 'bookBoxCalc_v2_state';
  const THEME_KEY = 'bookBoxCalc_v2_theme';
  const MAX_BOOK_TYPES = 26;
  const MAX_BOOK_COUNT = 10000;
  const MAX_BOX_QTY = 200;
  const MAX_DIM_CM = 300;

  let adLoaded = false;
  let rowSeq = 0;
  let lastCalcA = null;
  let lastCalcB = null;
  let dirtyA = false;
  let dirtyB = false;

  const KN = { s: '縦置き（上辺が上）', u: '縦置き（背表紙が上）', f: '平積み', top: '上段の余白に平積み' };

  const CLR_DETAILS = `<details class="clr"><summary>クリアランス（余裕）とは？</summary>
<p>箱の有効寸法から、本が使う寸法を引いた「すき間」のことです。幅・奥行き・高さの方向ごとに計算します。すき間が小さいと本を入れにくく、箱が少し歪んだだけで入らなくなることがあります。</p>
<table><tr><th>余裕</th><th>判定</th></tr>
<tr><td>3.0cm以上</td><td>問題なし</td></tr>
<tr><td>1.5cm以上 ～ 3.0cm未満</td><td>注意</td></tr>
<tr><td>0.5cm以上 ～ 1.5cm未満</td><td>警告</td></tr>
<tr><td>0.5cm未満</td><td>非推奨</td></tr></table>
<p>余裕が0.5cm未満の配置しかない場合は1冊減らして提案します。判定は箱ごとの最小の余裕で決まります。</p></details>`;

  /* ---- Toast notification ---- */
  let toastTimer = null;
  function showToast(msg) {
    const el = $('toast');
    if (!el) return;
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('show'), 2400);
  }

  /* ---- Theme toggle ---- */
  function applyTheme(theme) {
    const root = document.documentElement;
    if (theme === 'dark' || theme === 'light') {
      root.setAttribute('data-theme', theme);
    } else {
      root.removeAttribute('data-theme');
    }
    const isDark =
      theme === 'dark' ||
      (!theme && window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches);
    const btn = $('themeToggle');
    if (btn) {
      btn.textContent = isDark ? '☀ ライト' : '☾ ダーク';
      btn.setAttribute('aria-label', isDark ? 'ライトモードに切替' : 'ダークモードに切替');
    }
  }

  function initTheme() {
    const saved = localStorage.getItem(THEME_KEY);
    applyTheme(saved);
    const btn = $('themeToggle');
    if (btn) {
      btn.onclick = () => {
        const cur = document.documentElement.getAttribute('data-theme');
        const prefersDark =
          window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
        const next = cur ? (cur === 'dark' ? 'light' : 'dark') : prefersDark ? 'light' : 'dark';
        localStorage.setItem(THEME_KEY, next);
        applyTheme(next);
      };
    }
  }

  /* ---- AdSense ---- */
  function fillAds() {
    if (!ADSENSE.client) return;
    if (!adLoaded) {
      adLoaded = true;
      const sc = document.createElement('script');
      sc.async = true;
      sc.crossOrigin = 'anonymous';
      sc.src =
        'https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=' +
        encodeURIComponent(ADSENSE.client);
      document.head.appendChild(sc);
      const n = $('adNote');
      if (n) {
        n.classList.remove('hide');
        n.innerHTML =
          '当サイトはGoogleアドセンスを利用して広告を配信しています。広告配信にCookie等が使用される場合があります。' +
          (ADSENSE.privacyUrl
            ? `詳しくは<a href="${ADSENSE.privacyUrl}">プライバシーポリシー</a>をご覧ください。`
            : '');
      }
    }
    document.querySelectorAll('.adslot').forEach((el) => {
      const id = ADSENSE.slots[el.dataset.slot];
      if (!id || el.dataset.done || el.offsetWidth === 0) return;
      el.dataset.done = '1';
      el.innerHTML = `<span class="adl">広告</span><ins class="adsbygoogle" style="display:block" data-ad-client="${ADSENSE.client}" data-ad-slot="${id}" data-ad-format="auto" data-full-width-responsive="true"></ins>`;
      try {
        (window.adsbygoogle = window.adsbygoogle || []).push({});
      } catch (e) {
        // ignore ad blocker errors
      }
    });
  }

  /* ---- View switcher helper for diagram cards ---- */
  function wireViewSwitchers(container) {
    container.querySelectorAll('.diagram-wrap').forEach((wrap) => {
      const buttons = wrap.querySelectorAll('.view-tabs button');
      const panes = wrap.querySelectorAll('.view-pane');
      buttons.forEach((btn) => {
        btn.onclick = () => {
          const target = btn.dataset.view;
          buttons.forEach((b) => {
            const on = b === btn;
            b.classList.toggle('active', on);
            b.setAttribute('aria-pressed', on ? 'true' : 'false');
          });
          if (target === 'all') {
            wrap.classList.add('view-all');
            panes.forEach((p) => p.classList.remove('hidden-pane'));
          } else {
            wrap.classList.remove('view-all');
            panes.forEach((p) => p.classList.toggle('hidden-pane', p.dataset.pane !== target));
          }
        };
      });
    });
  }

  /* ---- Dynamic packing note ---- */
  function updatePackingNote(chkId, inputId, noteId) {
    const use = $(chkId).checked;
    const raw = parseFloat($(inputId).value);
    const pt = isFinite(raw) && raw > 0 ? raw : 0;
    const note = $(noteId);
    if (!note) return;
    if (use && pt > 0) {
      note.textContent = `※上下・左右・前後の両側（各軸につき計 ${r2(pt * 2)}cm）を箱の内寸から差し引いて計算します。`;
    } else {
      note.textContent = '※梱包材を入れると、上下・左右・前後の両側分（厚さ×2）を箱の内寸から差し引いて計算します。';
    }
  }

  /* ---- Box courier preview (Page A) ---- */
  function updateBoxMetaA() {
    const w = parseFloat($('xw').value);
    const d = parseFloat($('xd').value);
    const h = parseFloat($('xh').value);
    const el = $('boxMetaA');
    if (!el) return;
    if ([w, d, h].every((v) => isFinite(v) && v > 0)) {
      const c = estimateCourierTier([w, d, h]);
      el.innerHTML = `内寸3辺計 <strong>${c.innerSum}cm</strong>（外寸目安 ${c.outerSumEst}cm → <strong>${c.label}</strong>）`;
      el.classList.remove('hide');
    } else {
      el.classList.add('hide');
    }
  }

  /* ---- Mark stale results when inputs change ---- */
  function markDirtyA() {
    saveState();
    updateBoxMetaA();
    updatePackingNote('pk', 'pt', 'ptNote');
    if (lastCalcA && !dirtyA) {
      dirtyA = true;
      const out = $('out');
      if (out && !out.classList.contains('hide') && !out.querySelector('.stale-banner')) {
        const div = document.createElement('div');
        div.className = 'stale-banner';
        div.innerHTML =
          '<span>入力が変更されました</span><button type="button" id="recalcA">再計算する</button>';
        out.prepend(div);
        $('recalcA').onclick = () => calcA(false);
      }
    }
  }

  function markDirtyB() {
    saveState();
    updatePackingNote('bpk', 'bpt', 'bptNote');
    if (lastCalcB && !dirtyB) {
      dirtyB = true;
      const out = $('outB');
      if (out && !out.classList.contains('hide') && !out.querySelector('.stale-banner')) {
        const div = document.createElement('div');
        div.className = 'stale-banner';
        div.innerHTML =
          '<span>入力が変更されました</span><button type="button" id="recalcB">再計算する</button>';
        out.prepend(div);
        $('recalcB').onclick = () => calcB(false);
      }
    }
  }

  /* ---- Build Page A book & box presets ---- */
  function initPageA() {
    const presetContainer = $('presets');
    presetContainer.innerHTML = Object.entries(BOOK_PRESETS)
      .map(
        ([k, p], idx) =>
          `<label><input type="radio" name="p" value="${k}"${idx === 0 ? ' checked' : ''}><span>${p.label}<span class="preset-sub">${p.sub}</span></span></label>`
      )
      .join('');

    const boxSel = $('boxPresetA');
    boxSel.innerHTML = Object.entries(BOX_PRESETS)
      .map(([k, b]) => `<option value="${k}">${b.label}</option>`)
      .join('');

    const applyBookPreset = (key) => {
      const p = BOOK_PRESETS[key];
      if (!p || key === 'custom') return;
      $('bh').value = p.H;
      $('bw').value = p.W;
      $('bt').value = p.T;
      $('bwg').value = p.weightG;
    };

    document.querySelectorAll('input[name="p"]').forEach((radio) => {
      radio.onchange = () => {
        applyBookPreset(radio.value);
        markDirtyA();
      };
    });

    // Editable inputs: editing any dimension switches preset radio to 'custom' without locking!
    ['bh', 'bw', 'bt', 'bwg'].forEach((id) => {
      $(id).addEventListener('input', () => {
        const cur = document.querySelector('input[name="p"]:checked');
        if (cur && cur.value !== 'custom') {
          const p = BOOK_PRESETS[cur.value];
          if (
            parseFloat($('bh').value) !== p.H ||
            parseFloat($('bw').value) !== p.W ||
            parseFloat($('bt').value) !== p.T ||
            parseFloat($('bwg').value) !== p.weightG
          ) {
            const customRadio = document.querySelector('input[name="p"][value="custom"]');
            if (customRadio) customRadio.checked = true;
          }
        }
        markDirtyA();
      });
    });

    boxSel.onchange = () => {
      const b = BOX_PRESETS[boxSel.value];
      if (b && b.W !== null) {
        $('xw').value = b.W;
        $('xd').value = b.D;
        $('xh').value = b.H;
      }
      markDirtyA();
    };

    ['xw', 'xd', 'xh'].forEach((id) => {
      $(id).addEventListener('input', () => {
        boxSel.value = 'custom';
        markDirtyA();
      });
    });

    $('pk').onchange = () => {
      $('pt').disabled = !$('pk').checked;
      markDirtyA();
    };
    $('pt').addEventListener('input', markDirtyA);

    document.querySelectorAll('input[name="m"]').forEach((r) => {
      r.onchange = markDirtyA;
    });

    applyBookPreset('std');
    updateBoxMetaA();
    updatePackingNote('pk', 'pt', 'ptNote');
  }

  /* ---- Page A calculation & render ---- */
  function buildShareUrlA() {
    const params = new URLSearchParams();
    const p = document.querySelector('input[name="p"]:checked');
    if (p) params.set('p', p.value);
    params.set('bh', $('bh').value.trim());
    params.set('bw', $('bw').value.trim());
    params.set('bt', $('bt').value.trim());
    params.set('wg', $('bwg').value.trim());
    params.set('xw', $('xw').value.trim());
    params.set('xd', $('xd').value.trim());
    params.set('xh', $('xh').value.trim());
    if ($('pk').checked) {
      params.set('pk', '1');
      params.set('pt', $('pt').value.trim());
    }
    const m = document.querySelector('input[name="m"]:checked');
    if (m) params.set('m', m.value);
    const base = window.location.origin + window.location.pathname;
    return base + '?' + params.toString();
  }

  function buildSummaryTextA(B, X, res) {
    const b = res.best;
    const lines = [
      '【本の箱詰め計算結果】',
      `本サイズ: ${B.H}×${B.W}×${B.T}cm（約${B.weightG}g/冊）`,
      `箱サイズ(内寸): ${X.join('×')}cm（${res.courier.label}）`,
      `収納可能数: ${b.n}冊`,
      `おすすめ配置: ${res.title}`,
      `合計重量目安: 約${res.weightInfo.kg}kg（${res.weightInfo.label}）`,
      `クリアランス: 幅${r2(b.cl.w)}cm / 奥行${r2(b.cl.d)}cm / 高さ${r2(b.cl.h)}cm`
    ];
    return lines.join('\n');
  }

  function calcA(shouldScroll = true) {
    const out = $('out');
    out.classList.remove('hide');
    const val = (id) => {
      const s = $(id).value.trim();
      return s === '' ? NaN : Number(s);
    };
    const B = { H: val('bh'), W: val('bw'), T: val('bt'), weightG: val('bwg') };
    const X = [val('xw'), val('xd'), val('xh')];
    const usePk = $('pk').checked;
    const pt = usePk ? val('pt') : 0;

    const dims = [B.H, B.W, B.T, ...X];
    if (usePk) dims.push(pt);
    if (
      dims.some((v) => !isFinite(v) || v <= 0 || v > MAX_DIM_CM) ||
      !isFinite(B.weightG) ||
      B.weightG < 0 ||
      B.weightG > 10000
    ) {
      out.innerHTML = `<section class="card"><p class="err">寸法は 0 より大きく ${MAX_DIM_CM}cm 以下、重さは 0〜10000g の数値で入力してください。</p></section>`;
      lastCalcA = null;
      return;
    }

    const mode = document.querySelector('input[name="m"]:checked').value;
    const res = calculateSingle(B, X, pt, mode);
    if (res.error) {
      out.innerHTML = `<section class="card"><p class="err">${res.error}</p></section>`;
      lastCalcA = null;
      return;
    }

    lastCalcA = { B, X, pt, usePk, mode, res };
    dirtyA = false;

    const { E3, best: b, alt, title, courier, weightInfo } = res;
    const [lw, lk] = level(b.min);
    const dirs = [
      ['幅方向', b.cl.w],
      ['奥行方向', b.cl.d],
      ['高さ方向', b.cl.h]
    ];
    const warns = dirs
      .filter((d) => d[1] < 1.5)
      .map((d) =>
        d[1] < 0.5
          ? `<p class="warnline" style="color:var(--ng)">${d[0]}の余裕が ${r2(d[1])}cm のため、きつく入らない恐れがあります。</p>`
          : `<p class="warnline" style="color:var(--warn)">${d[0]}の余裕が ${r2(d[1])}cm です。</p>`
      )
      .join('');

    const topSvg = Svg.renderTopSvg(b.rects, b.topRects, E3);
    const frontSvg = Svg.renderSideSvg(b.rects, b.topRects, E3, 'x', { book: B });
    const sideSvg = Svg.renderSideSvg(b.rects, b.topRects, E3, 'y', { book: B });

    const aff = buildAffiliateLink('段ボール ' + X.map(r2).join('x'), 'pageA');
    const affText = aff.isSearch
      ? `${X.map(r2).join('×')}cm に近い段ボールを探す`
      : '段ボール専門ショップで箱を探す';

    const weightWarningsHtml = [
      weightInfo.advice ? `<p class="warnline">${weightInfo.advice}</p>` : '',
      ...weightInfo.courierWarnings.map((w) => `<p class="warnline">・${w}</p>`)
    ]
      .filter(Boolean)
      .join('');

    out.innerHTML = `
<section class="card">
  <div class="kpi-grid">
    <div class="kpi-box">
      <p class="kpi-label">収納可能冊数</p>
      <p class="big">${b.n}<small>冊</small></p>
    </div>
    <div class="kpi-box">
      <p class="kpi-label">合計重量の目安</p>
      <p class="big">${weightInfo.kg}<small>kg</small></p>
      <span class="badge b-${weightInfo.key}" style="margin-top:4px">${weightInfo.label}</span>
    </div>
  </div>
  <p style="margin:6px 0 4px"><strong>おすすめ配置：${title}</strong></p>
  ${
    b.reduced
      ? `<p class="warnline" style="color:var(--warn)">余裕が0.5cm未満になるため1冊減らしています。${b.note}${
          b.min < 0.5 ? ' 全体のすき間を広げるには1列減らすか、ひと回り大きい箱をご検討ください。' : ''
        }</p>`
      : ''
  }
  ${alt ? `<p class="note">※余裕0.5cm以下を許容すれば最大 ${alt}冊（非推奨）</p>` : ''}
  ${
    weightWarningsHtml
      ? `<div class="warn-box ${weightInfo.key === 'ng' ? 'ng' : ''}">${weightWarningsHtml}</div>`
      : ''
  }
  <table style="margin-top:10px">
    ${b.s ? `<tr><th>縦置き・上辺が上</th><td>${b.s}冊${b.standLay > 1 ? `（最大${b.standLay}段）` : ''}</td></tr>` : ''}
    ${b.u ? `<tr><th>縦置き・背表紙が上</th><td>${b.u}冊${b.standLay > 1 ? `（最大${b.standLay}段）` : ''}</td></tr>` : ''}
    ${b.f ? `<tr><th>平積み</th><td>${b.f}冊${b.lay > 1 ? `（${b.lay}段）` : ''}</td></tr>` : ''}
    ${b.top ? `<tr><th>縦置きの上に平積み</th><td>${b.top}冊</td></tr>` : ''}
    <tr><th>合計</th><td><strong>${b.n}冊（約 ${weightInfo.kg}kg）</strong></td></tr>
  </table>
  <div class="result-actions">
    <button type="button" class="act-btn" id="copyA">結果をコピー</button>
    <button type="button" class="act-btn" id="shareA">URLで共有</button>
    <button type="button" class="act-btn" id="printA">印刷</button>
  </div>
</section>

<section class="card diagram-wrap">
  <h2>配置プレビュー</h2>
  <div class="view-tabs" role="group" aria-label="視点切替">
    <button type="button" class="active" data-view="top" aria-pressed="true">上から</button>
    <button type="button" data-view="front" aria-pressed="false">正面から</button>
    <button type="button" data-view="side" aria-pressed="false">側面から</button>
    <button type="button" data-view="all" aria-pressed="false">3面すべて</button>
  </div>
  <div class="view-pane" data-pane="top">
    <p class="note" style="margin:0 0 6px"><strong>上から見た図（幅×奥行き）</strong></p>
    ${topSvg}
  </div>
  <div class="view-pane hidden-pane" data-pane="front">
    <p class="note" style="margin:0 0 6px"><strong>正面から見た図（幅×高さ）</strong></p>
    ${frontSvg}
  </div>
  <div class="view-pane hidden-pane" data-pane="side">
    <p class="note" style="margin:0 0 6px"><strong>側面から見た図（奥行×高さ）</strong></p>
    ${sideSvg}
  </div>
  <div class="legend">
    <span><i style="background:var(--orient-s)"></i>縦置き・上辺が上</span>
    <span><i style="background:var(--orient-u)"></i>縦置き・背表紙が上</span>
    <span><i style="background:var(--orient-f)"></i>平積み${b.lay > 1 ? `（最大${b.lay}段）` : ''}</span>
    ${b.top ? '<span><i style="border:2px dashed var(--orient-f)"></i>縦置きの上に平積み</span>' : ''}
    ${b.reduced ? '<span><i style="border:2px dashed var(--ng)"></i>1冊空ける位置</span>' : ''}
  </div>
  <p class="note">※矢印は本の長辺の向きを示します。正面・側面図では奥行き方向に複数列重なるほど色が濃く表示されます。</p>
</section>

<section class="card">
  <h2>クリアランス <span class="badge b-${lk}">判定：${lw}</span></h2>
  <table>${dirs
    .map((d) => {
      const [t, k] = level(d[1]);
      return `<tr><th>${d[0]}</th><td>${r2(d[1])}cm</td><td><span class="badge b-${k}">${t}</span></td></tr>`;
    })
    .join('')}</table>
  ${warns}
  ${CLR_DETAILS}
</section>

<section class="card">
  <h2>箱情報・宅配サイズ目安</h2>
  <table>
    <tr><th>箱サイズ（内寸）</th><td>${X.join(' × ')} cm（3辺計 ${courier.innerSum}cm）</td></tr>
    <tr><th>宅配サイズ目安</th><td><strong>${courier.label}</strong>（外寸3辺計 約${courier.outerSumEst}cm）</td></tr>
    <tr><th>梱包材</th><td>${usePk ? `あり（片側 ${pt}cm／両側計 ${r2(pt * 2)}cm）` : 'なし'}</td></tr>
    <tr><th>計算上の有効寸法</th><td>${E3.map(r2).join(' × ')} cm</td></tr>
  </table>
</section>

<a class="aff" href="${aff.url}" target="_blank" rel="sponsored nofollow noopener">${affText}</a>
<p class="note" style="margin-top:10px">※計算は目安です。本の反り・厚さの個体差・箱の変形などは考慮していません。</p>`;

    wireViewSwitchers(out);

    $('copyA').onclick = async () => {
      try {
        await navigator.clipboard.writeText(buildSummaryTextA(B, X, res));
        showToast('計算結果をコピーしました');
      } catch (e) {
        showToast('コピーに失敗しました');
      }
    };
    $('shareA').onclick = async () => {
      const url = buildShareUrlA();
      try {
        await navigator.clipboard.writeText(url);
        showToast('共有URLをコピーしました');
      } catch (e) {
        window.history.replaceState(null, '', url);
        showToast('アドレスバーのURLを更新しました');
      }
    };
    $('printA').onclick = () => window.print();

    if (shouldScroll) {
      out.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }

  /* ---- Page B: Multi-book & multi-box management ---- */
  function updateAddBkState() {
    const count = document.querySelectorAll('.bk').length;
    const btn = $('addBk');
    const note = $('bkLimitNote');
    btn.disabled = count >= MAX_BOOK_TYPES;
    if (note) {
      note.classList.toggle('hide', count < MAX_BOOK_TYPES);
    }
    document.querySelectorAll('.bk .x').forEach((b) => {
      b.disabled = count <= 1;
    });
  }

  function updateBxDeleteState() {
    const count = document.querySelectorAll('.bxr').length;
    document.querySelectorAll('.bxr .x').forEach((b) => {
      b.disabled = count <= 1;
    });
  }

  function relabelBk() {
    [...document.querySelectorAll('.bk .lt')].forEach((e, i) => {
      e.textContent = 'サイズ ' + String.fromCharCode(65 + i);
    });
    updateAddBkState();
  }

  function addBk(data) {
    if (document.querySelectorAll('.bk').length >= MAX_BOOK_TYPES) return;
    const cfg = data || {};
    const presetKey = cfg.p || 'std';
    const p = BOOK_PRESETS[presetKey] || BOOK_PRESETS.std;
    const rid = ++rowSeq;

    const d = document.createElement('div');
    d.className = 'row bk';
    d.innerHTML = `<div class="rh">
      <b class="lt"></b>
      <select class="ps" aria-label="本のサイズプリセット">${Object.entries(BOOK_PRESETS)
        .map(([k, v]) => `<option value="${k}">${v.label}</option>`)
        .join('')}</select>
      <button type="button" class="x">削除</button>
    </div>
    <div class="fields f5">
      <div><label for="bkh_${rid}">高さ(cm)</label><input id="bkh_${rid}" class="h" type="number" inputmode="decimal" step="0.1" min="0.1" max="${MAX_DIM_CM}"></div>
      <div><label for="bkw_${rid}">幅(cm)</label><input id="bkw_${rid}" class="w" type="number" inputmode="decimal" step="0.1" min="0.1" max="${MAX_DIM_CM}"></div>
      <div><label for="bkt_${rid}">厚さ(cm)</label><input id="bkt_${rid}" class="t" type="number" inputmode="decimal" step="0.1" min="0.1" max="${MAX_DIM_CM}"></div>
      <div><label for="bkwg_${rid}">重さ(g)</label><input id="bkwg_${rid}" class="wg" type="number" inputmode="numeric" step="10" min="0" max="10000"></div>
      <div><label for="bkc_${rid}">冊数</label><input id="bkc_${rid}" class="c" type="number" inputmode="numeric" step="1" min="1" max="${MAX_BOOK_COUNT}" value="${cfg.c || 10}"></div>
    </div>`;

    const ps = d.querySelector('.ps');
    const inH = d.querySelector('.h');
    const inW = d.querySelector('.w');
    const inT = d.querySelector('.t');
    const inWg = d.querySelector('.wg');
    const inC = d.querySelector('.c');

    ps.value = presetKey;
    inH.value = cfg.H ?? p.H ?? 17.6;
    inW.value = cfg.W ?? p.W ?? 11.3;
    inT.value = cfg.T ?? p.T ?? 1.4;
    inWg.value = cfg.weightG ?? p.weightG ?? 170;

    ps.onchange = () => {
      const sel = BOOK_PRESETS[ps.value];
      if (sel && sel.H !== null) {
        inH.value = sel.H;
        inW.value = sel.W;
        inT.value = sel.T;
        inWg.value = sel.weightG;
      }
      markDirtyB();
    };

    [inH, inW, inT, inWg].forEach((inp) => {
      inp.addEventListener('input', () => {
        if (ps.value !== 'custom') ps.value = 'custom';
        markDirtyB();
      });
    });
    inC.addEventListener('input', markDirtyB);

    d.querySelector('.x').onclick = () => {
      if (document.querySelectorAll('.bk').length > 1) {
        d.remove();
        relabelBk();
        markDirtyB();
      }
    };

    $('bkList').appendChild(d);
    relabelBk();
  }

  function addBx(data) {
    const cfg = data || {};
    const presetKey = cfg.p || 'default';
    const b = BOX_PRESETS[presetKey] || BOX_PRESETS.default;
    const rid = ++rowSeq;

    const d = document.createElement('div');
    d.className = 'row bxr';
    d.innerHTML = `<div class="rh">
      <b>箱</b>
      <select class="bps" aria-label="段ボールサイズプリセット">${Object.entries(BOX_PRESETS)
        .map(([k, v]) => `<option value="${k}">${v.label}</option>`)
        .join('')}</select>
      <button type="button" class="x">削除</button>
    </div>
    <div class="fields f4">
      <div><label for="bxw_${rid}">幅(cm)</label><input id="bxw_${rid}" class="w" type="number" inputmode="decimal" step="0.1" min="0.1" max="${MAX_DIM_CM}" value="${cfg.W ?? b.W ?? 30}"></div>
      <div><label for="bxd_${rid}">奥行き(cm)</label><input id="bxd_${rid}" class="d" type="number" inputmode="decimal" step="0.1" min="0.1" max="${MAX_DIM_CM}" value="${cfg.D ?? b.D ?? 20}"></div>
      <div><label for="bxh_${rid}">高さ(cm)</label><input id="bxh_${rid}" class="h" type="number" inputmode="decimal" step="0.1" min="0.1" max="${MAX_DIM_CM}" value="${cfg.H ?? b.H ?? 20}"></div>
      <div><label for="bxq_${rid}">個数</label><input id="bxq_${rid}" class="q" type="number" inputmode="numeric" step="1" min="1" max="${MAX_BOX_QTY}" value="${cfg.q ?? 3}"></div>
    </div>`;

    const bps = d.querySelector('.bps');
    const inW = d.querySelector('.w');
    const inD = d.querySelector('.d');
    const inH = d.querySelector('.h');
    const inQ = d.querySelector('.q');

    bps.value = presetKey;
    bps.onchange = () => {
      const sel = BOX_PRESETS[bps.value];
      if (sel && sel.W !== null) {
        inW.value = sel.W;
        inD.value = sel.D;
        inH.value = sel.H;
      }
      markDirtyB();
    };

    [inW, inD, inH].forEach((inp) => {
      inp.addEventListener('input', () => {
        bps.value = 'custom';
        markDirtyB();
      });
    });
    inQ.addEventListener('input', markDirtyB);

    d.querySelector('.x').onclick = () => {
      if (document.querySelectorAll('.bxr').length > 1) {
        d.remove();
        updateBxDeleteState();
        markDirtyB();
      }
    };

    $('bxList').appendChild(d);
    updateBxDeleteState();
  }

  /* ---- Page B calculation & render ---- */
  function buildSummaryTextB(types, res) {
    const lines = [
      '【手持ち一括梱包プラン】',
      `使用箱数: ${res.plan.length}個 / ${res.done}冊梱包（全${res.total}冊）`,
      `総重量目安: 約${res.totalWeightKg}kg`,
      ''
    ];
    res.plan.forEach((p, idx) => {
      const breakdown = types
        .map((t, ti) => (p.r.used[ti] > 0 ? `${t.ch}:${p.r.used[ti]}冊` : null))
        .filter(Boolean)
        .join(' / ');
      lines.push(
        `箱${idx + 1}（${p.X.join('×')}cm・${p.courier.label}）: 計${p.r.n}冊（約${p.weightInfo.kg}kg） [${breakdown}]`
      );
    });
    if (res.left.length) {
      lines.push('');
      lines.push(`※未梱包: あと${res.total - res.done}冊分の箱が必要です。`);
    }
    return lines.join('\n');
  }

  function calcB(shouldScroll = true) {
    const out = $('outB');
    out.classList.remove('hide');

    const num = (el, sel) => {
      const t = el.querySelector(sel).value.trim();
      return t === '' ? NaN : Number(t);
    };

    const groups = [...document.querySelectorAll('.bk')].map((el) => ({
      H: num(el, '.h'),
      W: num(el, '.w'),
      T: num(el, '.t'),
      weightG: num(el, '.wg'),
      c: num(el, '.c')
    }));

    const boxDefs = [];
    let badBox = false;
    let totalBoxCount = 0;
    [...document.querySelectorAll('.bxr')].forEach((el) => {
      const X = [num(el, '.w'), num(el, '.d'), num(el, '.h')];
      const q = num(el, '.q');
      if (
        X.some((v) => !isFinite(v) || v <= 0 || v > MAX_DIM_CM) ||
        !Number.isInteger(q) ||
        q < 1 ||
        q > MAX_BOX_QTY
      ) {
        badBox = true;
      } else {
        totalBoxCount += q;
        boxDefs.push({ X, q });
      }
    });

    const usePk = $('bpk').checked;
    const pt = usePk ? Number($('bpt').value) : 0;

    if (groups.length > MAX_BOOK_TYPES) {
      out.innerHTML = `<section class="card"><p class="err">本のサイズは最大 ${MAX_BOOK_TYPES} 種類まで指定できます。</p></section>`;
      return;
    }

    const badGroup = groups.some(
      (g) =>
        [g.H, g.W, g.T].some((v) => !isFinite(v) || v <= 0 || v > MAX_DIM_CM) ||
        !isFinite(g.weightG) ||
        g.weightG < 0 ||
        g.weightG > 10000 ||
        !Number.isInteger(g.c) ||
        g.c < 1 ||
        g.c > MAX_BOOK_COUNT
    );

    if (
      badBox ||
      badGroup ||
      !boxDefs.length ||
      totalBoxCount > MAX_BOX_QTY ||
      !isFinite(pt) ||
      pt < 0 ||
      pt > 50 ||
      (usePk && pt <= 0)
    ) {
      out.innerHTML = `<section class="card"><p class="err">入力値を確認してください（寸法は 0〜${MAX_DIM_CM}cm、冊数は 1〜${MAX_BOOK_COUNT} の整数、箱の合計個数は ${MAX_BOX_QTY} 個以下）。</p></section>`;
      lastCalcB = null;
      return;
    }

    out.innerHTML = '<section class="card"><p>梱包プランを計算中…</p></section>';

    setTimeout(() => {
      const mode = document.querySelector('input[name="bm"]:checked').value;
      const types = groups.map((g, i) => ({
        H: g.H,
        W: g.W,
        T: g.T,
        weightG: g.weightG,
        c: g.c,
        ch: String.fromCharCode(65 + i)
      }));

      const res = planMultiBox(boxDefs, types, pt, mode);
      lastCalcB = { types, res };
      dirtyB = false;

      const dim = (t) => `${t.H}×${t.W}×${t.T}cm`;
      let h = `<section class="card">
        <div class="kpi-grid">
          <div class="kpi-box">
            <p class="kpi-label">使用箱数 / 梱包冊数</p>
            <p class="big">${res.plan.length}<small>箱（${res.done}/${res.total}冊）</small></p>
          </div>
          <div class="kpi-box">
            <p class="kpi-label">梱包分の総重量目安</p>
            <p class="big">${res.totalWeightKg}<small>kg</small></p>
          </div>
        </div>
        ${
          res.left.length
            ? `<p class="err">手持ちの箱では全部入りません。あと ${res.total - res.done}冊分の箱が必要です。</p>`
            : `<p style="color:var(--ok);font-weight:700;margin:4px 0">手持ちの箱で全冊を梱包できます。</p>`
        }
        <table style="margin-top:8px">${types
          .map(
            (t) =>
              `<tr><th>サイズ ${t.ch}</th><td>${dim(t)}</td><td>約${t.weightG}g</td><td>${t.c}冊</td></tr>`
          )
          .join('')}</table>
        <p class="note">異なるサイズも同じ箱に混載します。図の文字（A・B…）はサイズ記号です。</p>
        <div class="legend">
          <span><i style="background:var(--orient-s)"></i>上辺が上</span>
          <span><i style="background:var(--orient-u)"></i>背表紙が上</span>
          <span><i style="background:var(--orient-f)"></i>平積み</span>
          <span><i style="border:2px dashed var(--orient-f)"></i>縦置きの上に平積み</span>
        </div>
        <div class="result-actions">
          <button type="button" class="act-btn" id="copyB">プランをコピー</button>
          <button type="button" class="act-btn" id="printB">印刷</button>
        </div>
        ${CLR_DETAILS}
      </section>`;

      res.plan.forEach((p, i) => {
        const [lw, lk] = level(p.r.min);
        const agg = new Map();
        p.r.items.forEach((it) => {
          const c = it.rects.reduce((a, r) => a + (r.empty ? 0 : r.l), 0);
          const k = it.ti + '_' + it.k;
          if (!agg.has(k)) agg.set(k, { ti: it.ti, k: it.k, c: 0 });
          agg.get(k).c += c;
        });
        (p.r.topRects || []).forEach((r) => {
          if (r.empty || r.tl <= 0) return;
          const k = r.ti + '_top';
          if (!agg.has(k)) agg.set(k, { ti: r.ti, k: 'top', c: 0 });
          agg.get(k).c += r.tl;
        });

        const topSvg = Svg.renderTopSvg(p.r.rects, p.r.topRects, p.r.E3, { types });
        const frontSvg = Svg.renderSideSvg(p.r.rects, p.r.topRects, p.r.E3, 'x', { types });
        const sideSvg = Svg.renderSideSvg(p.r.rects, p.r.topRects, p.r.E3, 'y', { types });

        const wAlerts = [
          p.weightInfo.advice ? `<p class="warnline">${p.weightInfo.advice}</p>` : '',
          ...p.weightInfo.courierWarnings.map((w) => `<p class="warnline">・${w}</p>`)
        ]
          .filter(Boolean)
          .join('');

        h += `<section class="card diagram-wrap">
          <div class="card-head">
            <h2>箱${i + 1}：${p.X.join('×')}cm <span class="badge b-${lk}">${lw}</span></h2>
            <span class="badge b-${p.weightInfo.key}">約${p.weightInfo.kg}kg</span>
          </div>
          <p class="note" style="margin:0 0 8px">${p.courier.label}（外寸3辺計 約${p.courier.outerSumEst}cm）／ 合計 <strong>${p.r.n}冊</strong></p>
          ${
            wAlerts
              ? `<div class="warn-box ${p.weightInfo.key === 'ng' ? 'ng' : ''}" style="margin-bottom:10px">${wAlerts}</div>`
              : ''
          }
          <table style="margin-bottom:10px">${[...agg.values()]
            .filter((a) => a.c > 0)
            .map(
              (a) =>
                `<tr><th>${types[a.ti].ch}</th><td>${dim(types[a.ti])}</td><td>${a.c}冊</td><td>${KN[a.k]}</td></tr>`
            )
            .join('')}</table>
          <div class="view-tabs" role="group" aria-label="箱${i + 1}の視点切替">
            <button type="button" class="active" data-view="top" aria-pressed="true">上から</button>
            <button type="button" data-view="front" aria-pressed="false">正面から</button>
            <button type="button" data-view="side" aria-pressed="false">側面から</button>
            <button type="button" data-view="all" aria-pressed="false">3面すべて</button>
          </div>
          <div class="view-pane" data-pane="top">${topSvg}</div>
          <div class="view-pane hidden-pane" data-pane="front">${frontSvg}</div>
          <div class="view-pane hidden-pane" data-pane="side">${sideSvg}</div>
          <table style="margin-top:8px">${[
            ['幅方向', p.r.cl.w],
            ['奥行方向', p.r.cl.d],
            ['高さ方向', p.r.cl.h]
          ]
            .map((d) => {
              const [t, k] = level(d[1]);
              return `<tr><th>${d[0]}の余裕</th><td>${r2(d[1])}cm</td><td><span class="badge b-${k}">${t}</span></td></tr>`;
            })
            .join('')}</table>
          ${
            p.r.reduced
              ? `<p class="warnline" style="color:var(--warn)">余裕が0.5cm未満のため1冊減らしています。${p.r.note}</p>`
              : ''
          }
        </section>`;
      });

      if (res.combinedExtra) {
        const affC = buildAffiliateLink('段ボール ' + res.combinedExtra.X.map(r2).join('x'), '');
        h += `<section class="card">
          <h2>足りない分のまとめ目安（混載）</h2>
          <p>残り ${res.total - res.done}冊を混載する場合、<strong>${res.combinedExtra.X.join('×')}cm</strong> の箱が追加で <strong>${res.combinedExtra.count}個</strong> あると収まります。</p>
          <a class="aff" href="${affC.url}" target="_blank" rel="sponsored nofollow noopener">${
            affC.isSearch
              ? `${res.combinedExtra.X.join('×')}cm の段ボールを探す`
              : '段ボール専門ショップで追加の箱を探す'
          }</a>
        </section>`;
      }

      res.left.forEach((l) => {
        const t = types[l.ti];
        h += `<section class="card"><h2>未梱包：サイズ ${t.ch}（${dim(t)}）× ${l.rem}冊</h2>`;
        if (l.best) {
          const n = Math.ceil(l.rem / l.best.r.n);
          const affL = buildAffiliateLink('段ボール ' + l.best.X.map(r2).join('x'), '');
          h += `<p>単独で詰める場合、${l.best.X.join('×')}cm の箱ならあと <strong>${n}個</strong>（1個あたり ${l.best.r.n}冊）。</p>`;
          if (!res.combinedExtra) {
            h += `<a class="aff" href="${affL.url}" target="_blank" rel="sponsored nofollow noopener">${
              affL.isSearch
                ? `${l.best.X.join('×')}cm の段ボールを探す`
                : '段ボール専門ショップで箱を探す'
            }</a>`;
          }
        } else {
          h += `<p class="err">手持ちのどの箱にも入りません。より大きな段ボールが必要です。</p>`;
        }
        h += '</section>';
      });

      const affGen = buildAffiliateLink('段ボール 本 発送', 'general');
      h += `<a class="aff" href="${affGen.url}" target="_blank" rel="sponsored nofollow noopener">${
        affGen.isSearch ? '本の発送に使える段ボールを探す' : '段ボール専門ショップで発送用の箱を探す'
      }</a>`;

      out.innerHTML = h;
      wireViewSwitchers(out);

      $('copyB').onclick = async () => {
        try {
          await navigator.clipboard.writeText(buildSummaryTextB(types, res));
          showToast('梱包プランをコピーしました');
        } catch (e) {
          showToast('コピーに失敗しました');
        }
      };
      $('printB').onclick = () => window.print();

      if (shouldScroll) {
        out.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    }, 20);
  }

  /* ---- Accessible Tabs ---- */
  function showTab(t, focusTab = false) {
    const isA = t === 'A';
    $('pageA').classList.toggle('hide', !isA);
    $('pageB').classList.toggle('hide', isA);
    $('tabA').setAttribute('aria-selected', isA ? 'true' : 'false');
    $('tabB').setAttribute('aria-selected', !isA ? 'true' : 'false');
    $('tabA').tabIndex = isA ? 0 : -1;
    $('tabB').tabIndex = !isA ? 0 : -1;
    if (focusTab) (isA ? $('tabA') : $('tabB')).focus();
    saveState();
    fillAds();
  }

  function initTabs() {
    $('tabA').onclick = () => showTab('A');
    $('tabB').onclick = () => showTab('B');
    const tabList = $('tabList');
    if (tabList) {
      tabList.addEventListener('keydown', (e) => {
        if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
          e.preventDefault();
          const curA = $('tabA').getAttribute('aria-selected') === 'true';
          showTab(curA ? 'B' : 'A', true);
        }
      });
    }
  }

  /* ---- Persistence (localStorage + URL params) ---- */
  function collectState() {
    const tab = $('tabA').getAttribute('aria-selected') === 'true' ? 'A' : 'B';
    const pRadio = document.querySelector('input[name="p"]:checked');
    const mRadio = document.querySelector('input[name="m"]:checked');
    const bmRadio = document.querySelector('input[name="bm"]:checked');
    return {
      tab,
      a: {
        p: pRadio ? pRadio.value : 'std',
        bh: $('bh').value,
        bw: $('bw').value,
        bt: $('bt').value,
        bwg: $('bwg').value,
        boxPreset: $('boxPresetA').value,
        xw: $('xw').value,
        xd: $('xd').value,
        xh: $('xh').value,
        pk: $('pk').checked,
        pt: $('pt').value,
        m: mRadio ? mRadio.value : 'mix'
      },
      b: {
        books: [...document.querySelectorAll('.bk')].map((el) => ({
          p: el.querySelector('.ps').value,
          H: el.querySelector('.h').value,
          W: el.querySelector('.w').value,
          T: el.querySelector('.t').value,
          weightG: el.querySelector('.wg').value,
          c: el.querySelector('.c').value
        })),
        boxes: [...document.querySelectorAll('.bxr')].map((el) => ({
          p: el.querySelector('.bps').value,
          W: el.querySelector('.w').value,
          D: el.querySelector('.d').value,
          H: el.querySelector('.h').value,
          q: el.querySelector('.q').value
        })),
        bpk: $('bpk').checked,
        bpt: $('bpt').value,
        bm: bmRadio ? bmRadio.value : 'mix'
      }
    };
  }

  function saveState() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(collectState()));
    } catch (e) {
      // ignore storage quota/privacy errors
    }
  }

  function restoreFromUrl() {
    const params = new URLSearchParams(window.location.search);
    if (!params.has('bh') || !params.has('xw')) return false;
    const pVal = params.get('p') || 'custom';
    const pRadio = document.querySelector(`input[name="p"][value="${pVal}"]`);
    if (pRadio) pRadio.checked = true;
    $('bh').value = params.get('bh') || '';
    $('bw').value = params.get('bw') || '';
    $('bt').value = params.get('bt') || '';
    if (params.has('wg')) $('bwg').value = params.get('wg');
    $('xw').value = params.get('xw') || '';
    $('xd').value = params.get('xd') || '';
    $('xh').value = params.get('xh') || '';
    $('boxPresetA').value = 'custom';
    const pk = params.get('pk') === '1';
    $('pk').checked = pk;
    $('pt').disabled = !pk;
    if (params.has('pt')) $('pt').value = params.get('pt');
    const mVal = params.get('m') || 'mix';
    const mRadio = document.querySelector(`input[name="m"][value="${mVal}"]`);
    if (mRadio) mRadio.checked = true;
    updateBoxMetaA();
    updatePackingNote('pk', 'pt', 'ptNote');
    return true;
  }

  function restoreState() {
    let restoredB = false;
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const s = JSON.parse(raw);
        if (s.a) {
          const pRadio = document.querySelector(`input[name="p"][value="${s.a.p}"]`);
          if (pRadio) pRadio.checked = true;
          if (s.a.bh) $('bh').value = s.a.bh;
          if (s.a.bw) $('bw').value = s.a.bw;
          if (s.a.bt) $('bt').value = s.a.bt;
          if (s.a.bwg !== undefined) $('bwg').value = s.a.bwg;
          if (s.a.boxPreset && BOX_PRESETS[s.a.boxPreset]) $('boxPresetA').value = s.a.boxPreset;
          if (s.a.xw) $('xw').value = s.a.xw;
          if (s.a.xd) $('xd').value = s.a.xd;
          if (s.a.xh) $('xh').value = s.a.xh;
          $('pk').checked = Boolean(s.a.pk);
          $('pt').disabled = !$('pk').checked;
          if (s.a.pt) $('pt').value = s.a.pt;
          const mRadio = document.querySelector(`input[name="m"][value="${s.a.m}"]`);
          if (mRadio) mRadio.checked = true;
        }
        if (s.b && Array.isArray(s.b.books) && s.b.books.length && Array.isArray(s.b.boxes) && s.b.boxes.length) {
          $('bkList').innerHTML = '';
          $('bxList').innerHTML = '';
          s.b.books.slice(0, MAX_BOOK_TYPES).forEach((bk) => addBk(bk));
          s.b.boxes.forEach((bx) => addBx(bx));
          $('bpk').checked = Boolean(s.b.bpk);
          $('bpt').disabled = !$('bpk').checked;
          if (s.b.bpt) $('bpt').value = s.b.bpt;
          const bmRadio = document.querySelector(`input[name="bm"][value="${s.b.bm}"]`);
          if (bmRadio) bmRadio.checked = true;
          restoredB = true;
        }
        if (s.tab === 'B') showTab('B');
      }
    } catch (e) {
      // ignore corrupted storage
    }

    if (!restoredB) {
      addBk({ p: 'std', c: 10 });
      addBx({ p: 'default', q: 3 });
    }

    updateBoxMetaA();
    updatePackingNote('pk', 'pt', 'ptNote');
    updatePackingNote('bpk', 'bpt', 'bptNote');
  }

  function resetPageA() {
    const std = BOOK_PRESETS.std;
    const defBox = BOX_PRESETS.default;
    document.querySelector('input[name="p"][value="std"]').checked = true;
    $('bh').value = std.H;
    $('bw').value = std.W;
    $('bt').value = std.T;
    $('bwg').value = std.weightG;
    $('boxPresetA').value = 'default';
    $('xw').value = defBox.W;
    $('xd').value = defBox.D;
    $('xh').value = defBox.H;
    $('pk').checked = false;
    $('pt').value = 1;
    $('pt').disabled = true;
    document.querySelector('input[name="m"][value="mix"]').checked = true;
    $('out').classList.add('hide');
    $('out').innerHTML = '';
    lastCalcA = null;
    dirtyA = false;
    updateBoxMetaA();
    updatePackingNote('pk', 'pt', 'ptNote');
    saveState();
    showToast('入力を初期値に戻しました');
  }

  function resetPageB() {
    $('bkList').innerHTML = '';
    $('bxList').innerHTML = '';
    addBk({ p: 'std', c: 10 });
    addBx({ p: 'default', q: 3 });
    $('bpk').checked = false;
    $('bpt').value = 1;
    $('bpt').disabled = true;
    document.querySelector('input[name="bm"][value="mix"]').checked = true;
    $('outB').classList.add('hide');
    $('outB').innerHTML = '';
    lastCalcB = null;
    dirtyB = false;
    updatePackingNote('bpk', 'bpt', 'bptNote');
    saveState();
    showToast('入力を初期値に戻しました');
  }

  /* ---- Bootstrap ---- */
  function init() {
    initTheme();
    initTabs();
    initPageA();

    $('addBk').onclick = () => {
      addBk({ p: 'std', c: 10 });
      markDirtyB();
    };
    $('addBx').onclick = () => {
      addBx({ p: 'default', q: 1 });
      markDirtyB();
    };
    $('bpk').onchange = () => {
      $('bpt').disabled = !$('bpk').checked;
      markDirtyB();
    };
    $('bpt').addEventListener('input', markDirtyB);
    document.querySelectorAll('input[name="bm"]').forEach((r) => {
      r.onchange = markDirtyB;
    });

    $('go').onclick = () => calcA(true);
    $('goB').onclick = () => calcB(true);
    $('resetA').onclick = resetPageA;
    $('resetB').onclick = resetPageB;

    restoreState();

    // URL query parameters take priority for shared links
    if (restoreFromUrl()) {
      showTab('A');
      calcA(false);
    }

    fillAds();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
