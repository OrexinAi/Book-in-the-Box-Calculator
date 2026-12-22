(function (root) {
  'use strict';

  /* =====================================================================
     ★アフィリエイト設定（リンクの差し替えはここだけでOK）
     rakutenSearchBase : 楽天検索アフィリエイトURLテンプレート（{q} に検索語が入る）
     amazonTag         : AmazonアソシエイトのトラッキングID（例 'xxxxx-22'）
     fixed             : 固定URLに差し替えたい場合に入力
                           pageA   … 「同じサイズが何冊入る？」画面のボタン
                           general … 「手持ちを全部梱包する」画面の最後のボタン
     ===================================================================== */
  const AFFILIATE = {
    amazonTag: '',
    fixed: {
      pageA:
        'https://hb.afl.rakuten.co.jp/hgc/58ad85de.ee56ff55.58ad85df.200e5d68/_RTLink151495?pc=http%3A%2F%2Fwww.rakuten.co.jp%2Flogi-mart%2F&link_type=hybrid_url&ut=eyJwYWdlIjoic2hvcCIsInR5cGUiOiJoeWJyaWRfdXJsIiwiY29sIjoxLCJjYXQiOjEsImJhbiI6NjcyNTk0LCJhbXAiOmZhbHNlfQ%3D%3D',
      general: ''
    }
  };

  /* =====================================================================
     ★Googleアドセンス設定
     client     : パブリッシャーID（ads.txt の pub-6184657562823940 を使う場合は
                  'ca-pub-6184657562823940' を設定）
     slots      : 広告ユニットID（空の枠は表示されません）
     privacyUrl : プライバシーポリシーのURL
     ===================================================================== */
  const ADSENSE = {
    client: '',
    slots: { a: '', b: '', foot: '' },
    privacyUrl: 'privacy.html'
  };

  /* 本のサイズプリセット（高さ, 幅, 厚さ[cm], 1冊の目安重量[g]） */
  const BOOK_PRESETS = {
    std: {
      label: '一般的なコミック',
      sub: '新書判（少年・少女漫画）',
      H: 17.6,
      W: 11.3,
      T: 1.4,
      weightG: 170
    },
    b6: {
      label: 'B6判',
      sub: '青年コミック・ビジネス書',
      H: 18.2,
      W: 12.8,
      T: 1.5,
      weightG: 220
    },
    bunko: {
      label: '文庫本',
      sub: 'A6判（小説・文庫コミック）',
      H: 14.8,
      W: 10.5,
      T: 1.5,
      weightG: 150
    },
    shinsho: {
      label: '新書',
      sub: 'ビジネス新書・ノベルズ',
      H: 17.3,
      W: 10.5,
      T: 1.3,
      weightG: 160
    },
    shiroku: {
      label: '四六判（単行本）',
      sub: '文芸書・ハードカバー等',
      H: 18.8,
      W: 12.8,
      T: 2.0,
      weightG: 320
    },
    a5: {
      label: 'A5判',
      sub: '完全版コミック・教科書',
      H: 21.0,
      W: 14.8,
      T: 1.5,
      weightG: 300
    },
    b5: {
      label: 'B5判',
      sub: '週刊誌・同人誌・参考書',
      H: 25.7,
      W: 18.2,
      T: 1.0,
      weightG: 280
    },
    a4: {
      label: 'A4判',
      sub: '大型雑誌・図鑑・ムック',
      H: 29.7,
      W: 21.0,
      T: 1.0,
      weightG: 400
    },
    custom: {
      label: 'カスタム入力',
      sub: '自由にサイズを入力',
      H: null,
      W: null,
      T: null,
      weightG: 200
    }
  };

  /* 段ボールサイズプリセット（内寸 幅×奥行×高さ[cm]） */
  const BOX_PRESETS = {
    default: { label: '標準（30×20×20）', W: 30, D: 20, H: 20 },
    size60: { label: '宅配60サイズ目安（24×19×14）', W: 24, D: 19, H: 14 },
    size80: { label: '宅配80サイズ目安（32×23×21）', W: 32, D: 23, H: 21 },
    size100: { label: '宅配100 / 引っ越しS（38×27×29）', W: 38, D: 27, H: 29 },
    size120: { label: '宅配120 / 引っ越しM（44×32×36）', W: 44, D: 32, H: 36 },
    compact: { label: '宅急便コンパクト専用BOX（24.5×19.5×4.7）', W: 24.5, D: 19.5, H: 4.7 },
    yupacket_plus: { label: 'ゆうパケットプラス専用箱（23.5×16.5×6.5）', W: 23.5, D: 16.5, H: 6.5 },
    custom: { label: '自分で入力', W: null, D: null, H: null }
  };

  /* 宅配サイズ規格（外寸3辺合計の上限[cm]・ヤマト宅急便の重量上限[kg]） */
  const COURIER_TIERS = [
    { size: 60, maxSum: 60, yamatoKg: 2, yupackKg: 25 },
    { size: 80, maxSum: 80, yamatoKg: 5, yupackKg: 25 },
    { size: 100, maxSum: 100, yamatoKg: 10, yupackKg: 25 },
    { size: 120, maxSum: 120, yamatoKg: 15, yupackKg: 25 },
    { size: 140, maxSum: 140, yamatoKg: 20, yupackKg: 25 },
    { size: 160, maxSum: 160, yamatoKg: 25, yupackKg: 25 },
    { size: 170, maxSum: 170, yamatoKg: null, yupackKg: 25 },
    { size: 180, maxSum: 180, yamatoKg: 30, yupackKg: null },
    { size: 200, maxSum: 200, yamatoKg: 30, yupackKg: null }
  ];

  function buildAffiliateLink(keyword, slot) {
    if (slot && AFFILIATE.fixed && AFFILIATE.fixed[slot]) {
      return {
        url: AFFILIATE.fixed[slot],
        isSearch: false
      };
    }
    if (AFFILIATE.amazonTag) {
      return {
        url:
          'https://www.amazon.co.jp/s?k=' +
          encodeURIComponent(keyword) +
          '&tag=' +
          encodeURIComponent(AFFILIATE.amazonTag),
        isSearch: true
      };
    }
    if (AFFILIATE.fixed && AFFILIATE.fixed.pageA) {
      return {
        url: AFFILIATE.fixed.pageA,
        isSearch: false
      };
    }
    return {
      url: 'https://www.amazon.co.jp/s?k=' + encodeURIComponent(keyword),
      isSearch: true
    };
  }

  const exported = {
    AFFILIATE,
    ADSENSE,
    BOOK_PRESETS,
    BOX_PRESETS,
    COURIER_TIERS,
    buildAffiliateLink
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = exported;
  } else {
    root.BookBoxPresets = exported;
  }
})(typeof window !== 'undefined' ? window : globalThis);
