(() => {
  const root = document.querySelector('.hero-fixed-content');
  const crackerL = root.querySelector('.craker-left');
  const BASE = 'images/top-images/main-visual/';

  // 用意したクラッカー効果音のファイルパス（実際の配置に合わせて変更してください）
  const POPPER_SOUND_SRC = 'audio/クラッカー2.mp3';

  // スマホ判定の基準幅（style.css のスマホ用メディアクエリと合わせる）
  const MOBILE_QUERY = '(max-width: 600px)';

  // クラッカー画像の中での「口」の位置(画像の幅・高さに対する割合 0〜1)。画像に合わせて調整
  const MOUTH_RATIO = { x: 0.8, y: 0.12 };

  // 紙吹雪を飛ばす角度(度)：水平を0°、真上を90°として、飛ばす向き(BURST_DIR)側に何度上げるか
  // 実際は ±27° の幅でばらつかせる。クラッカーの傾き(style.css の .craker-left の rotate)に合わせて調整
  const BURST_ANGLE = 52;

  // 紙吹雪・反動の向き：-1 = 左方向 / 1 = 右方向
  // （右側は雪エリアになったので、左クラッカーのみ・左方向に統一）
  const BURST_DIR = -1;

  // x, y = PC位置の中心(%) / w = PC幅(%) / r = PC傾き(deg)
  // mx, my, mw, mr = スマホ用の上書き値（省略時はPC値を使用）
  const ITEMS = [
    { file: 'hole-cake.png',               x: 20,   y: 13.5, w: 9.5, r: 8,   mx: 50, my: 15, mw: 10 },
    { file: 'snowman.png',                 x: 20,   y: 45,    w: 5,   r: 0,   mx: 54, my: 23, mw: 6 },
    //{ file: 'christmas-ornament-blue.png', x: 83.5, y: 12.7, w: 3.5, r: 0,   mx: 86, my: 14, mw: 7 },
    { file: 'sled.png',                    x: 18,   y: 30.5, w: 8,  r: -8,  mx: 16, my: 20, mw: 18 },
    { file: 'present-purple.png',          x: 10,   y: 32,   w: 6, r: -15, mx: 10, my: 34, mw: 10 },
    //{ file: 'santa-hat.png',               x: 72,   y: 32,   w: 8,   r: 0,   mx: 92, my: 33, mw: 13 },
    //{ file: 'present-yellow.png',          x: 87.5, y: 35.5, w: 9,   r: 12,  mx: 65, my: 43, mw: 14 },
    { file: 'present-yellow-2.png',        x: 12,   y: 62,   w: 5.5, r: -10, mx: 8, my: 68, mw: 10 },
    { file: 'christmas-bell-2.png',        x: 21.5, y: 63,   w: 5.5, r: -5,  mx: 22, my: 67, mw: 7 },
    //{ file: 'stick-candy.png',             x: 76,   y: 58,   w: 7.5, r: 20,  mx: 77, my: 64, mw: 12 },
    //{ file: 'mitten.png',                  x: 85,   y: 59,   w: 3,   r: 0,   mx: 93, my: 76, mw: 6 },
    { file: 'reindeer.png',                x: 18,   y: 82.5, w: 9,   r: 0,   mx: 34, my: 90, mw: 15 },
    { file: 'cookie.png',                  x: 34,   y: 72, w: 5.5, r: -8,  mx: 35, my: 76, mw: 10 },
    //{ file: 'present-green.png',           x: 49.7, y: 89,   w: 8,   r: -20, mx: 50, my: 85, mw: 13 },
    //{ file: 'christmas-ornament-red.png',  x: 62.5, y: 84,   w: 4.5, r: 0,   mx: 64, my: 81, mw: 8 },
    //{ file: 'christmas-wreath-small.png',  x: 74,   y: 82.5, w: 9.5, r: 0,   mx: 76, my: 77, mw: 15 },
    { file: 'chicken.png',                 x: 29,   y: 28,   w: 11,  r: 0,   mx: 35, my: 23, mw: 16 },
    { file: 'santa.png',                   x: 27,   y: 90,   w: 14,  r: 0,   mx: 15, my: 80, mw: 20 },
    { file: 'tololo-tololo.png',           x: 5,    y: 50,   w: 6,   r: 0,   mx: 5, my: 57, mw: 11 },
  ];

  const rand = (a, b) => a + Math.random() * (b - a);
  const isMobile = () => matchMedia(MOBILE_QUERY).matches;

  // 用意した効果音ファイルの再生
  const popperAudioTemplate = new Audio(POPPER_SOUND_SRC);
  popperAudioTemplate.preload = 'auto';
  popperAudioTemplate.volume = 0.05; // 必要に応じて 0.0〜1.0 で調整

  function playPopperSound() {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    if (!POPPER_SOUND_SRC) return;
    try {
      const se = popperAudioTemplate.cloneNode();
      se.volume = popperAudioTemplate.volume;
      se.play().catch(() => {
        // ブラウザの自動再生制限などでブロックされた場合は無視
      });
    } catch {
      // 再生不可環境では無視
    }
  }

  // 1つのアイテムに現在表示（PC / スマホ）用の変数を適用
  function applyItemVars(el, d, mobile) {
    const x = mobile ? (d.mx ?? d.x) : d.x;
    const y = mobile ? (d.my ?? d.y) : d.y;
    const w = mobile ? (d.mw ?? d.w) : d.w;
    const r = mobile ? (d.mr ?? d.r) : d.r;

    el.style.setProperty('--x', x);
    el.style.setProperty('--y', y);
    el.style.setProperty('--w', w);
    el.style.setProperty('--r', r);
    return { x, y, w, r };
  }

  // 飛び出し用レイヤー(なければ作る)
  let layer = root.querySelector('.burst-layer');
  if (!layer) {
    layer = document.createElement('div');
    layer.className = 'burst-layer';
    root.append(layer);
  }

  // クラッカーの口の座標(レイヤー内のpx)
  // CSS の rotate（傾き）を考慮する。回転の中心は style.css の transform-origin(50% 90%) と同じ
  function mouthPos(cracker, ratio) {
    const w = cracker.offsetWidth;
    const h = cracker.offsetHeight;
    const rot = ((parseFloat(getComputedStyle(cracker).rotate) || 0) * Math.PI) / 180;
    const px = (ratio.x - 0.5) * w;   // 回転の中心から口までの距離
    const py = (ratio.y - 0.9) * h;
    return {
      x: cracker.offsetLeft + w * 0.5 + px * Math.cos(rot) - py * Math.sin(rot),
      y: cracker.offsetTop + h * 0.9 + px * Math.sin(rot) + py * Math.cos(rot),
    };
  }

  // アイテム生成
  function build() {
    layer.querySelectorAll('.burst-item').forEach((e) => e.remove());
    const mobile = isMobile();

    return ITEMS.map((d) => {
      const el = document.createElement('div');
      el.className = 'burst-item';
      const active = applyItemVars(el, d, mobile);

      el.style.setProperty('--amp', `${rand(4, 9).toFixed(1)}px`);
      el.style.setProperty('--dur', `${rand(2.2, 3.6).toFixed(2)}s`);
      el.style.setProperty('--delay', `${(-rand(0, 3)).toFixed(2)}s`);
      el.innerHTML = `<div class="bob"><img src="${BASE + d.file}" alt=""></div>`;
      el.style.opacity = 0; // 発射まで見えないように
      layer.append(el);
      return { el, d, active };
    });
  }

  // 放物線のキーフレーム((dx0,dy0)=発射点−最終位置。t=1で(0,0)に着地)
  function arcFrames(dx0, dy0, peak, steps = 24) {
    const f = [];
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const ease = 1 - Math.pow(1 - t, 2.2); // 縦横で同じ減速
      f.push({
        offset: t,
        opacity: t < 0.05 ? 0 : 1,
        transform:
          `translate(${dx0 * (1 - ease)}px, ${dy0 * (1 - ease) - peak * 4 * t * (1 - t)}px) ` +
          `scale(${0.15 + 0.85 * Math.min(1, t * 2.2)})`,
      });
    }
    return f;
  }

  // クラッカー発火(反動・閃光・紙吹雪・効果音)
  function firePopper(cracker) {
    playPopperSound();

    const W = layer.clientWidth;
    const H = layer.clientHeight;
    const { x: mx, y: my } = mouthPos(cracker, MOUTH_RATIO);
    const dir = BURST_DIR; // 左方向

    // 反動(個別プロパティ+composite:'add' で、既存のCSSの傾き等を壊さない)
    cracker.style.transformOrigin = '50% 90%';
    cracker.animate(
      [
        { rotate: '0deg', scale: '1 1' },
        { rotate: `${-8 * dir}deg`, scale: '1.12 .9', offset: 0.15 },
        { rotate: `${4 * dir}deg`, scale: '.96 1.04', offset: 0.45 },
        { rotate: '0deg', scale: '1 1' },
      ],
      { duration: 450, easing: 'ease-out', composite: 'add' }
    );

    // 閃光
    const fl = document.createElement('div');
    fl.className = 'burst-flash';
    fl.style.left = mx + 'px';
    fl.style.top = my + 'px';
    layer.append(fl);
    fl
      .animate(
        [
          { transform: 'scale(.2)', opacity: 1 },
          { transform: 'scale(1.6)', opacity: 0 },
        ],
        { duration: 350, easing: 'ease-out' }
      )
      .finished.then(() => fl.remove());

    // 紙吹雪
    const colors = ['#ffd54a', '#4caf50', '#fff', '#ff6f91', '#4fc3f7'];
    for (let i = 0; i < 28; i++) {
      const c = document.createElement('div');
      c.className = 'burst-confetti';
      c.style.left = mx + 'px';
      c.style.top = my + 'px';
      c.style.background = colors[i % colors.length];
      layer.append(c);
      const ang = (rand(BURST_ANGLE - 27, BURST_ANGLE + 27) * Math.PI) / 180;
      const dist = rand(0.04, 0.2) * W;
      // 左端(レイヤー外)や右側の雪エリアにはみ出さないようにクランプ
      const ex = Math.max(Math.cos(ang) * dist * dir, -mx);
      const ey = -Math.sin(ang) * dist;
      c
        .animate(
          [
            { transform: 'translate(0,0) rotate(0)', opacity: 1 },
            {
              transform: `translate(${ex}px, ${ey}px) rotate(${rand(180, 540)}deg)`,
              opacity: 1,
              offset: 0.45,
            },
            {
              transform: `translate(${ex * 1.15}px, ${ey + H * rand(0.25, 0.5)}px) rotate(${rand(540, 900)}deg)`,
              opacity: 0,
            },
          ],
          { duration: rand(900, 1500), easing: 'cubic-bezier(.2,.7,.4,1)' }
        )
        .finished.then(() => c.remove());
    }
  }

  let builtItems = [];

  // 全体の再生
  async function play() {
    builtItems = build();

    // 画像の読み込み・デコード完了を待つ(失敗しても続行)
    await Promise.allSettled(
      [crackerL, ...layer.querySelectorAll('img')].map((img) => img.decode())
    );

    // 「動きを減らす」設定ならアニメーションなしで配置のみ
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
      builtItems.forEach((o) => {
        o.el.style.opacity = 1;
      });
      return;
    }

    const W = layer.clientWidth;
    const H = layer.clientHeight;
    const mouth = mouthPos(crackerL, MOUTH_RATIO);

    firePopper(crackerL);

    builtItems.forEach((o, i) => {
      const m = mouth;
      const dx0 = m.x - (W * o.active.x) / 100;
      const dy0 = m.y - (H * o.active.y) / 100;

      // 口と最終位置のうち高い方より、さらに R だけ上まで打ち上げる
      const R = rand(0.12, 0.25) * H;
      const peak = Math.abs(dy0) / 2 + R;

      o.el.style.opacity = '';
      const anim = o.el.animate(arcFrames(dx0, dy0, peak), {
        duration: rand(1000, 1400),
        delay: 150 + i * 45 + rand(0, 80),
        easing: 'linear',
        fill: 'both',
      });
      anim.finished.then(() => o.el.classList.add('floating')).catch(() => {});
    });
  }

  // 画面幅の境界をまたいだときに座標・サイズ変数を追従
  const mq = matchMedia(MOBILE_QUERY);
  const syncMobileVars = () => {
    const mobile = isMobile();
    builtItems.forEach((o) => {
      o.active = applyItemVars(o.el, o.d, mobile);
    });
  };
  mq.addEventListener('change', syncMobileVars);

  play();
})();

// BGM再生
const bgmBtn = document.getElementById('bgm-toggle');
const bgm = document.getElementById('bgm');
const BGM_VOLUME = 0.03; // 0.0 〜 1.0 で調整

if (bgm) {
  bgm.volume = BGM_VOLUME;
}

bgmBtn?.addEventListener('click', async () => {
  if (!bgm) return;

  if (bgm.paused) {
    try {
      bgm.volume = BGM_VOLUME;
      await bgm.play();
      bgmBtn.setAttribute('aria-pressed', 'true');
      bgmBtn.textContent = '♪ BGM ON';
    } catch (err) {
      console.error('BGMの再生に失敗しました:', err);
    }
  } else {
    bgm.pause();
    bgmBtn.setAttribute('aria-pressed', 'false');
    bgmBtn.textContent = '♪ BGM';
  }
});