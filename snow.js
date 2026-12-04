// メインビジュアル右側の雪アニメーション（canvas）
// ・遠い雪＝小さく・ゆっくり・くっきり / 近い雪＝大きく・速く・ぼんやり、で奥行きを出す
// ・動きを減らす設定の人には静止画のみ、非表示タブでは一時停止
(() => {
  const canvas = document.querySelector('.snow-canvas');
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  const reduceMq = matchMedia('(prefers-reduced-motion: reduce)');

  // ---- 調整用 ----
  const CONFIG = {
    density: 4200,    // 雪1粒あたりの面積(px²)。小さいほど雪が増える
    min: 70,          // 最少の粒数
    max: 240,         // 最大の粒数（スマホの負荷対策）
    leftLimit: 0.36,  // 雪を発生させる左端(幅に対する割合)。斜めの境界より少し左
    wind: 10,         // 基本の横風(px/秒)。プラス=右へ、マイナス=左へ
  };

  const rand = (a, b) => a + Math.random() * (b - a);
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

  // 雪の粒の画像を事前に作っておく（毎フレームのグラデーション生成を避ける）
  function makeSprite(stops) {
    const s = 64;
    const c = document.createElement('canvas');
    c.width = c.height = s;
    const g = c.getContext('2d');
    const grd = g.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
    stops.forEach(([p, a]) => grd.addColorStop(p, `rgba(255,255,255,${a})`));
    g.fillStyle = grd;
    g.fillRect(0, 0, s, s);
    return c;
  }
  const SPRITE_HARD = makeSprite([[0, 1], [0.55, 0.95], [0.8, 0.5], [1, 0]]);   // ピントが合った雪
  const SPRITE_SOFT = makeSprite([[0, 0.9], [0.35, 0.45], [1, 0]]);            // 手前のボケた雪

  let W = 0, H = 0, xmin = 0;
  let flakes = [];
  let t = 0, last = 0, raf = 0;

  function spawn(initial) {
    const z = Math.pow(Math.random(), 1.6);     // 0=遠い 〜 1=近い（遠い雪を多めに）
    const r = (0.8 + z * 5.5) * 2.2;            // スプライトの半径(px)
    return {
      z, r,
      x: rand(xmin, W + 30),
      y: initial ? rand(-r, H) : -r * 2,
      vy: 22 + z * 85,                          // 落下速度(px/秒)
      a: (0.3 + z * 0.6) * (z > 0.9 ? 0.75 : 1),
      sway: 6 + z * 16,                         // 横ゆれの強さ
      freq: rand(0.6, 1.6),
      phase: rand(0, Math.PI * 2),
      sprite: z > 0.72 ? SPRITE_SOFT : SPRITE_HARD,
    };
  }

  function resize() {
    const rect = canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    W = rect.width;
    H = rect.height;
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    xmin = W * CONFIG.leftLimit;

    const target = clamp(Math.round(((W - xmin) * H) / CONFIG.density), CONFIG.min, CONFIG.max);
    while (flakes.length < target) flakes.push(spawn(true));
    if (flakes.length > target) flakes.length = target;
    flakes.forEach((f) => {
      if (f.x < xmin - 40 || f.x > W + 40) f.x = rand(xmin, W + 30);
    });
    if (!raf) draw();   // 停止中でも大きさが変わったら描き直す
  }

  function draw() {
    ctx.clearRect(0, 0, W, H);
    for (const f of flakes) {
      ctx.globalAlpha = f.a;
      ctx.drawImage(f.sprite, f.x - f.r, f.y - f.r, f.r * 2, f.r * 2);
    }
    ctx.globalAlpha = 1;
  }

  function frame(now) {
    const dt = Math.min((now - last) / 1000, 0.05);   // タブ復帰時などの飛びを抑える
    last = now;
    t += dt;

    // ゆるやかに変化する風（ときどき強く吹く）
    const gust = CONFIG.wind + Math.sin(t * 0.35) * 8 + Math.sin(t * 0.9) * 4;

    for (let i = 0; i < flakes.length; i++) {
      const f = flakes[i];
      f.y += f.vy * dt;
      f.x += (gust * (0.3 + f.z) + Math.sin(t * f.freq + f.phase) * f.sway) * dt;

      if (f.y - f.r > H) {
        flakes[i] = spawn(false);
      } else if (f.x < xmin - 40) {
        f.x = W + 20;
      } else if (f.x > W + 40) {
        f.x = xmin - 20;
      }
    }
    draw();
    raf = requestAnimationFrame(frame);
  }

  function start() {
    if (raf || reduceMq.matches || document.hidden) return;
    last = performance.now();
    raf = requestAnimationFrame(frame);
  }
  function stop() {
    cancelAnimationFrame(raf);
    raf = 0;
  }

  new ResizeObserver(resize).observe(canvas);
  document.addEventListener('visibilitychange', () => (document.hidden ? stop() : start()));
  reduceMq.addEventListener('change', () => {
    if (reduceMq.matches) { stop(); draw(); } else { start(); }
  });

  resize();
  start();   // 「動きを減らす」設定の場合は resize() 内の draw() による静止画のみ
})();
