// 古いブラウザ(roundRect未対応)向けの代替実装
if (typeof CanvasRenderingContext2D !== 'undefined' && !CanvasRenderingContext2D.prototype.roundRect) {
  CanvasRenderingContext2D.prototype.roundRect = function (x, y, w, h, r = 0) {
    const rr = Math.max(0, Math.min(Array.isArray(r) ? r[0] : r, w / 2, h / 2));
    this.moveTo(x + rr, y);
    this.arcTo(x + w, y, x + w, y + h, rr);
    this.arcTo(x + w, y + h, x, y + h, rr);
    this.arcTo(x, y + h, x, y, rr);
    this.arcTo(x, y, x + w, y, rr);
    this.closePath();
  };
}
// ==========================================
// 1. 定数・難易度設定・ユーティリティ・背景・スコア保存
// ==========================================
const GAME_WIDTH = 800;
const GAME_HEIGHT = 600;
const GROUND_Y = 570; // 雪の地面ライン
const MAX_DT = 0.05;
const SCORE_STORAGE_KEY = 'santa_delivery_high_scores_v1';

const DIFFICULTY_CONFIG = {
  // 1個固定・往復4〜6個ペースを基準にしつつ、最高難度までの伸びしろを確保
  spawnCount: 1,
  baseSpawnInterval: 1.5,
  minSpawnInterval: 0.72,
  spawnIntervalStep: 0.055,

  // 落下スピードも段階的に上げていく
  baseFallSpeed: 72,
  maxFallSpeed: 125,
  fallSpeedStep: 4,

  // 家の制限時間と要望増加ボーナス
  baseSleepGauge: 22,
  minSleepGauge: 16,
  sleepGaugeStep: 0.4,
  sleepGaugePerRequestBonus: 3.0,

  baseTrashRate: 0.12,
  maxTrashRate: 0.22,
  trashRateStep: 0.01,

  baseTrashAimRate: 0.25,
  maxTrashAimRate: 0.45,
  trashAimRateStep: 0.02,

  // 特別アイテム出現率・クールタイム
  specialRate: 0.08,

  // 連続出現制限の設定
  maxConsecutiveTrash: 1,
  minItemsBetweenSpecial: 3,
};

const PRESENT_TYPES = [
  { kind: 'bear', label: 'クマ', color: '#e63946' },
  { kind: 'game', label: 'ゲーム', color: '#2a9d8f' },
  { kind: 'block', label: 'ツミキ', color: '#457b9d' },
  { kind: 'train', label: 'デンシャ', color: '#e76f51' },
];

const SPECIAL_TYPES = [
  { kind: 'clock', label: '時計', color: '#ffb703' },
  { kind: 'ice', label: '氷', color: '#48cae4' },
];

const NIGHT_STARS = [
  { x: 55, y: 68, r: 1.4, phase: 0.2 },
  { x: 120, y: 112, r: 1.1, phase: 1.5 },
  { x: 185, y: 62, r: 1.7, phase: 2.8 },
  { x: 245, y: 145, r: 1.2, phase: 0.9 },
  { x: 315, y: 78, r: 1.5, phase: 3.7 },
  { x: 390, y: 125, r: 1.1, phase: 2.1 },
  { x: 455, y: 64, r: 1.6, phase: 4.4 },
  { x: 520, y: 150, r: 1.2, phase: 1.1 },
  { x: 590, y: 84, r: 1.5, phase: 5.0 },
  { x: 655, y: 132, r: 1.1, phase: 2.6 },
  { x: 735, y: 72, r: 1.7, phase: 0.5 },
  { x: 90, y: 210, r: 1.1, phase: 3.2 },
  { x: 210, y: 235, r: 1.0, phase: 4.8 },
  { x: 560, y: 225, r: 1.1, phase: 1.9 },
  { x: 710, y: 195, r: 1.2, phase: 3.9 },
];

const CONIFER_TREES = [
  { x: 32, y: GROUND_Y, h: 64, w: 34, color: '#101c30' },
  { x: 74, y: GROUND_Y, h: 82, w: 42, color: '#15253f' },
  { x: 285, y: GROUND_Y, h: 58, w: 32, color: '#101c30' },
  { x: 315, y: GROUND_Y, h: 74, w: 38, color: '#15253f' },
  { x: 495, y: GROUND_Y, h: 68, w: 36, color: '#101c30' },
  { x: 528, y: GROUND_Y, h: 54, w: 30, color: '#15253f' },
  { x: 725, y: GROUND_Y, h: 78, w: 40, color: '#101c30' },
  { x: 768, y: GROUND_Y, h: 62, w: 34, color: '#15253f' },
];

function getCanvasPos(clientX, clientY, canvas) {
  const rect = canvas.getBoundingClientRect();
  if (rect.width <= 0 || rect.height <= 0) {
    return { x: 0, y: 0 };
  }
  const scaleX = GAME_WIDTH / rect.width;
  const scaleY = GAME_HEIGHT / rect.height;
  return {
    x: (clientX - rect.left) * scaleX,
    y: (clientY - rect.top) * scaleY,
  };
}

function checkCircleCollision(x1, y1, r1, x2, y2, r2) {
  const dx = x1 - x2;
  const dy = y1 - y2;
  const rSum = r1 + r2;
  return dx * dx + dy * dy <= rSum * rSum;
}

function isPointInRect(pos, rect) {
  return (
    pos.x >= rect.x &&
    pos.x <= rect.x + rect.width &&
    pos.y >= rect.y &&
    pos.y <= rect.y + rect.height
  );
}

function drawUiButton(ctx, rect, label, bgColor, textColor, fontSize = 18, radius = 10) {
  ctx.save();
  ctx.fillStyle = bgColor;
  ctx.beginPath();
  ctx.roundRect(rect.x, rect.y, rect.width, rect.height, radius);
  ctx.fill();

  ctx.fillStyle = textColor;
  ctx.font = `bold ${fontSize}px sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, rect.x + rect.width / 2, rect.y + rect.height / 2);
  ctx.restore();
}

function drawWinterNightSky(ctx) {
  const skyGrad = ctx.createLinearGradient(0, 0, 0, GROUND_Y);
  skyGrad.addColorStop(0, '#040814');    // 天頂：深い冬の夜空
  skyGrad.addColorStop(0.45, '#0b132b'); // 中層：濃紺
  skyGrad.addColorStop(0.82, '#1c2541'); // 下層：澄んだ夜空のブルー
  skyGrad.addColorStop(1, '#3a506b');    // 地平線際：雪明かりの淡い青

  ctx.fillStyle = skyGrad;
  ctx.fillRect(0, 0, GAME_WIDTH, GROUND_Y);
}

function drawConiferTree(ctx, cx, baseY, height = 68, width = 36, color = '#122036') {
  ctx.save();
  ctx.fillStyle = color;

  const trunkW = Math.max(4, width * 0.14);
  const trunkH = height * 0.16;
  ctx.fillRect(cx - trunkW / 2, baseY - trunkH, trunkW, trunkH);

  const tiers = 3;
  const foliageTop = baseY - height;
  const foliageBottom = baseY - trunkH * 0.6;
  const totalFoliageH = foliageBottom - foliageTop;

  for (let i = 0; i < tiers; i++) {
    const t0 = i / tiers;
    const t1 = (i + 1.25) / tiers;
    const topY = foliageTop + totalFoliageH * t0 * 0.72;
    const botY = foliageTop + totalFoliageH * Math.min(1, t1);
    const halfW = (width * 0.5) * (0.45 + ((i + 1) / tiers) * 0.55);

    ctx.beginPath();
    ctx.moveTo(cx, topY);
    ctx.lineTo(cx + halfW, botY);
    ctx.lineTo(cx - halfW, botY);
    ctx.closePath();
    ctx.fill();
  }

  ctx.restore();
}

function drawWinterBackdropDetails(ctx) {
  const now = performance.now() * 0.001;

  // 1. 瞬く黄色い星
  ctx.save();
  for (const s of NIGHT_STARS) {
    const twinkle = 0.5 + 0.5 * Math.sin(now * 2.0 + s.phase);
    ctx.globalAlpha = 0.3 + twinkle * 0.55;
    ctx.fillStyle = '#ffd166';
    ctx.beginPath();
    ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  // 2. 右上の三日月（destination-out で綺麗にくり抜き、拡大時も滑らかになるよう2倍解像度で描画）
  ctx.save();
  const moonCanvas = document.createElement('canvas');
  moonCanvas.width = 96;
  moonCanvas.height = 96;
  const mctx = moonCanvas.getContext('2d');
  mctx.scale(2, 2);

  mctx.fillStyle = '#ffd166';
  mctx.beginPath();
  mctx.arc(22, 24, 15, 0, Math.PI * 2);
  mctx.fill();

  mctx.globalCompositeOperation = 'destination-out';
  mctx.beginPath();
  mctx.arc(29, 20, 13.5, 0, Math.PI * 2);
  mctx.fill();

  ctx.globalAlpha = 0.75;
  ctx.drawImage(moonCanvas, 716, 64, 48, 48);
  ctx.restore();

  // 3. 遠くの雪山・丘のシルエット（雪面 GROUND_Y 際）
  ctx.save();
  ctx.fillStyle = '#162238';
  ctx.beginPath();
  ctx.moveTo(0, GROUND_Y);
  ctx.lineTo(0, 515);
  ctx.quadraticCurveTo(130, 470, 265, 518);
  ctx.quadraticCurveTo(410, 482, 560, 520);
  ctx.quadraticCurveTo(690, 475, GAME_WIDTH, 512);
  ctx.lineTo(GAME_WIDTH, GROUND_Y);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  // 4. 雪原の針葉樹シルエット
  for (const tree of CONIFER_TREES) {
    drawConiferTree(ctx, tree.x, tree.y, tree.h, tree.w, tree.color);
  }
}

// ★ここにGASのウェブアプリURLを貼り付けてください（空文字の間はlocalStorageで動作します）
const RANKING_API_URL = 'https://script.google.com/macros/s/AKfycbx6mX7DbCPfV1T9XwCJV3dcksRUYLbIzhoyKvXJir2G1cXzacJfojI85c2sMlp-1wRIaA/exec';

class ScoreStorage {
  static loadLocal() {
    try {
      const raw = localStorage.getItem(SCORE_STORAGE_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      if (!Array.isArray(parsed)) return [];
      return parsed
        .filter((item) => typeof item?.score === 'number')
        .sort((a, b) => b.score - a.score || b.maxCombo - a.maxCombo)
        .slice(0, 5);
    } catch {
      return [];
    }
  }

  static saveLocal(entry) {
    const scores = this.loadLocal();
    const next = [...scores, entry]
      .sort((a, b) => b.score - a.score || b.maxCombo - a.maxCombo)
      .slice(0, 5);
    const rank = next.findIndex((item) => item.id === entry.id);
    try {
      localStorage.setItem(SCORE_STORAGE_KEY, JSON.stringify(next));
    } catch (e) {
      console.warn('ローカル保存に失敗しました:', e);
    }
    return {
      rank: rank === -1 ? null : rank + 1,
      topScores: next,
    };
  }

  static async load() {
    if (!RANKING_API_URL) {
      return this.loadLocal();
    }
    try {
      const res = await fetch(RANKING_API_URL);
      const data = await res.json();
      if (data?.ok && Array.isArray(data.topScores)) {
        return data.topScores;
      }
    } catch (e) {
      console.warn('スプレッドシートのランキング取得に失敗したためローカル表示へ切り替えます:', e);
    }
    return this.loadLocal();
  }

  static async save(name, score, maxCombo) {
    const cleanName = String(name ?? '').trim().slice(0, 12) || 'ゲスト';
    const now = new Date();
    const dateStr = `${now.getMonth() + 1}/${now.getDate()} ${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;

    const entry = {
      id: `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      name: cleanName,
      score,
      maxCombo,
      date: dateStr,
    };

    const localResult = this.saveLocal(entry);

    if (!RANKING_API_URL) {
      return localResult;
    }

    try {
      const res = await fetch(RANKING_API_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify(entry),
      });
      const data = await res.json();
      if (data?.ok) {
        const resolvedName = data.registeredName || cleanName;
        return {
          ok: true,
          rank: data.rank ?? null,
          registeredName: resolvedName,
          entryId: entry.id,
          topScores: Array.isArray(data.topScores) ? data.topScores : localResult.topScores,
        };
      }
      if (data?.code === 'DUPLICATE_NAME') {
        return {
          ok: false,
          code: 'DUPLICATE_NAME',
          error: data.error || 'その名前はすでに使われています。',
        };
      }
    } catch (e) {
      console.warn('スプレッドシートへのスコア送信に失敗しました:', e);
    }

    return {
      ok: true,
      ...localResult,
      registeredName: cleanName,
      entryId: entry.id,
    };
  }
}

// ==========================================
// 1.5 Web Audio API 効果音クラス（サイン波・三角波のみ）
// ==========================================
class SoundEffects {
  constructor() {
    this.ctx = null;
    this.masterGain = null;
    this.isMuted = false;
    this.lastPlayedAt = {
      catch: 0,
      error: 0,
      success: 0,
    };
  }

  unlock() {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = 0.28;
      this.masterGain.connect(this.ctx.destination);
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
  }

  suspend() {
    if (this.ctx && this.ctx.state === 'running') {
      this.ctx.suspend().catch(() => {});
    }
  }

  _canPlay() {
    return Boolean(this.ctx && this.masterGain && !this.isMuted && this.ctx.state === 'running');
  }

  _playTone({ type, freq, endFreq = null, startTime, duration, peakGain }) {
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();

    osc.type = type;
    osc.frequency.setValueAtTime(freq, startTime);
    if (endFreq !== null) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), startTime + duration);
    }

    const attack = Math.min(0.012, duration * 0.2);
    gain.gain.setValueAtTime(0.0001, startTime);
    gain.gain.linearRampToValueAtTime(peakGain, startTime + attack);
    gain.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);

    osc.connect(gain);
    gain.connect(this.masterGain);

    osc.start(startTime);
    osc.stop(startTime + duration + 0.02);
  }

  // ① 仕分け成功：ベル音（サイン波）＋木琴風の音（三角波）
  playSuccess() {
    this.unlock();
    if (!this._canPlay()) return;

    const nowMs = performance.now();
    if (nowMs - this.lastPlayedAt.success < 60) return;
    this.lastPlayedAt.success = nowMs;

    const t = this.ctx.currentTime;
    const notes = [
      { freq: 1046.5, offset: 0.0, dur: 0.22 },    // C6
      { freq: 1318.51, offset: 0.075, dur: 0.30 }, // E6
    ];

    for (const n of notes) {
      this._playTone({
        type: 'sine',
        freq: n.freq,
        startTime: t + n.offset,
        duration: n.dur,
        peakGain: 0.45,
      });
      this._playTone({
        type: 'triangle',
        freq: n.freq,
        startTime: t + n.offset,
        duration: n.dur * 0.65,
        peakGain: 0.35,
      });
    }
  }

  // ② 仕分けミス：低音の木琴風の音（三角波）＋低音ベル（サイン波）
  playError() {
    this.unlock();
    if (!this._canPlay()) return;

    const nowMs = performance.now();
    if (nowMs - this.lastPlayedAt.error < 140) return;
    this.lastPlayedAt.error = nowMs;

    const t = this.ctx.currentTime;
    const freq = 196.0;
    const endFreq = 155.56;
    const dur = 0.26;

    this._playTone({
      type: 'triangle',
      freq,
      endFreq,
      startTime: t,
      duration: dur,
      peakGain: 0.5,
    });
    this._playTone({
      type: 'sine',
      freq,
      endFreq,
      startTime: t,
      duration: dur * 1.1,
      peakGain: 0.35,
    });
  }

  // ③ 操作・キャッチ：短い木琴風の音（三角波）
  playCatch() {
    this.unlock();
    if (!this._canPlay()) return;

    const nowMs = performance.now();
    if (nowMs - this.lastPlayedAt.catch < 70) return;
    this.lastPlayedAt.catch = nowMs;

    const t = this.ctx.currentTime;
    this._playTone({
      type: 'triangle',
      freq: 783.99, // G5
      endFreq: 880.0, // A5
      startTime: t,
      duration: 0.065,
      peakGain: 0.3,
    });
  }

  // ④ ゲーム開始：3音の上昇するベル音（サイン波）
  playStart() {
    this.unlock();
    if (!this._canPlay()) return;

    const t = this.ctx.currentTime;
    const freqs = [523.25, 659.25, 783.99]; // C5 -> E5 -> G5
    const step = 0.11;

    freqs.forEach((freq, idx) => {
      this._playTone({
        type: 'sine',
        freq,
        startTime: t + idx * step,
        duration: idx === freqs.length - 1 ? 0.36 : 0.16,
        peakGain: 0.5,
      });
    });
  }

  // ⑤ ゲーム終了：3音の下降するベル音（サイン波＋三角波）
  playGameOver() {
    this.unlock();
    if (!this._canPlay()) return;

    const t = this.ctx.currentTime;
    const freqs = [783.99, 659.25, 523.25]; // G5 -> E5 -> C5
    const step = 0.16;

    freqs.forEach((freq, idx) => {
      const start = t + idx * step;
      const dur = idx === freqs.length - 1 ? 0.55 : 0.22;

      this._playTone({
        type: 'sine',
        freq,
        startTime: start,
        duration: dur,
        peakGain: 0.45,
      });
      this._playTone({
        type: 'triangle',
        freq,
        startTime: start,
        duration: dur * 0.7,
        peakGain: 0.25,
      });
    });
  }
}

// ==========================================
// 2. 画像設定・ImageLoaderクラス
// ==========================================
const IMAGE_CONFIG = {
  santa_sleigh: {
    src: 'images/game-images/santa-sleigh.svg',
    width: 210,
    height: 108,
    flipX: false,
    flipY: false,
  },
  house: {
    src: 'images/game-images/house.svg',
    width: 140,
    height: 119,
    flipX: false,
    flipY: false,
    chimneyOffsetX: 70,
    chimneyOffsetY: -16,
    assistRadiusScale: 1.0,
    chimneyMouthRadiusScale: 1.0,
  },
  item_bear: {
    src: 'images/game-images/bear.svg',
    width: 56,
    height: 56,
    flipX: false,
    flipY: false,
    hitRadiusScale: 0.5,
  },
  item_game: {
    src: 'images/game-images/game-device-white.svg',
    width: 64,
    height: 56,
    flipX: false,
    flipY: false,
    hitRadiusScale: 0.5,
  },
  item_block: {
    src: 'images/game-images/building-blocks.svg',
    width: 56,
    height: 56,
    flipX: false,
    flipY: false,
    hitRadiusScale: 0.5,
  },
  item_train: {
    src: 'images/game-images/train.svg',
    width: 56,
    height: 56,
    flipX: false,
    flipY: false,
    hitRadiusScale: 0.5,
  },
  item_trash: {
    src: 'images/game-images/trash.svg',
    width: 52,
    height: 52,
    flipX: false,
    flipY: false,
    hitRadiusScale: 0.5,
  },
  item_clock: {
    src: 'images/game-images/clock.svg',
    width: 52,
    height: 52,
    flipX: false,
    flipY: false,
    hitRadiusScale: 0.5,
  },
  item_ice: {
    src: 'images/game-images/ice-crystal.svg',
    width: 52,
    height: 52,
    flipX: false,
    flipY: false,
    hitRadiusScale: 0.5,
  },
};

class ImageLoader {
  constructor(config = IMAGE_CONFIG) {
    this.config = config;
    this.images = new Map();
  }

  async loadAll(config = this.config) {
    this.config = config;
    this.images.clear();
    const entries = Object.entries(config).filter(([, cfg]) => Boolean(cfg?.src));
    if (entries.length === 0) return;

    await Promise.all(
      entries.map(
        ([key, cfg]) =>
          new Promise((resolve) => {
            const img = new Image();
            img.onload = () => {
              this.images.set(key, img);
              resolve();
            };
            img.onerror = () => {
              console.warn('画像読み込み失敗:', key, cfg.src);
              resolve();
            };
            img.src = cfg.src;
          })
      )
    );
  }

  get(key) {
    return this.images.get(key) || null;
  }

  hasLoaded(key) {
    return this.images.has(key);
  }

  getItemHitRadius(key, fallbackRadius) {
    if (!this.hasLoaded(key)) return null;
    const img = this.get(key);
    const cfg = this.config[key] || {};
    const baseSize = Math.max(
      cfg.width ?? img.naturalWidth ?? fallbackRadius * 2,
      cfg.height ?? img.naturalHeight ?? fallbackRadius * 2
    );
    const scale = cfg.hitRadiusScale ?? 0.5;
    return Math.max(12, baseSize * scale);
  }

  getHouseHitbox(house) {
    const key = 'house';
    if (!this.hasLoaded(key)) return null;
    const cfg = this.config[key] || {};

    const offsetX = cfg.chimneyOffsetX ?? house.baseChimneyOffsetX;
    const offsetY = cfg.chimneyOffsetY ?? house.baseChimneyOffsetY;
    const assistScale = cfg.assistRadiusScale ?? 1.0;
    const mouthScale = cfg.chimneyMouthRadiusScale ?? 1.0;

    return {
      chimneyX: house.x + offsetX,
      chimneyY: house.y + offsetY,
      assistRadius: house.baseAssistRadius * assistScale,
      chimneyMouthRadius: house.baseChimneyMouthRadius * mouthScale,
    };
  }

  draw(ctx, key, x, y, options = {}) {
    const img = this.get(key);
    const cfg = this.config[key];
    if (!img) return false;

    const targetW = options.width ?? cfg?.width ?? img.naturalWidth;
    const targetH = options.height ?? cfg?.height ?? img.naturalHeight;

    const natW = img.naturalWidth || targetW;
    const natH = img.naturalHeight || targetH;
    const aspect = natW > 0 && natH > 0 ? natW / natH : 1;

    let drawW = targetW;
    let drawH = targetH;

    if (options.preserveAspect !== false) {
      if (targetW / targetH > aspect) {
        drawW = targetH * aspect;
        drawH = targetH;
      } else {
        drawW = targetW;
        drawH = targetW / aspect;
      }
    }

    const baseFlipX = cfg?.flipX ? -1 : 1;
    const baseFlipY = cfg?.flipY ? -1 : 1;
    const extraFlipX = options.flipX ? -1 : 1;
    const extraFlipY = options.flipY ? -1 : 1;

    ctx.save();
    ctx.translate(x, y);
    ctx.scale(baseFlipX * extraFlipX, baseFlipY * extraFlipY);
    ctx.drawImage(img, -drawW / 2, -drawH / 2, drawW, drawH);
    ctx.restore();

    return true;
  }
}

// ==========================================
// 3. 演出エフェクト（パーティクル・文字・雪粒）
// ==========================================
class EffectManager {
  constructor() {
    this.particles = [];
    this.texts = [];
  }

  spawnBurst(x, y, color = '#ffd166', count = 14) {
    for (let i = 0; i < count; i++) {
      const angle = (Math.PI * 2 * i) / count + Math.random() * 0.4;
      const speed = 60 + Math.random() * 140;
      this.particles.push({
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 40,
        radius: 3 + Math.random() * 4,
        color,
        life: 0.45 + Math.random() * 0.25,
        maxLife: 0.7,
      });
    }
  }

  spawnText(x, y, text, color = '#ffffff') {
    this.texts.push({
      x,
      y,
      vy: -45,
      text,
      color,
      life: 0.9,
      maxLife: 0.9,
    });
  }

  update(dt) {
    for (const p of this.particles) {
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vy += 260 * dt;
      p.life -= dt;
    }
    this.particles = this.particles.filter((p) => p.life > 0);

    for (const t of this.texts) {
      t.y += t.vy * dt;
      t.life -= dt;
    }
    this.texts = this.texts.filter((t) => t.life > 0);
  }

  draw(ctx, boost = 1) {
    for (const p of this.particles) {
      ctx.save();
      ctx.globalAlpha = Math.max(0, p.life / p.maxLife);
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    for (const t of this.texts) {
      ctx.save();
      ctx.globalAlpha = Math.max(0, t.life / t.maxLife);
      ctx.font = `bold ${Math.round(18 * boost)}px sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.strokeStyle = '#0b132b';
      ctx.lineWidth = 4;
      ctx.strokeText(t.text, t.x, t.y);
      ctx.fillStyle = t.color;
      ctx.fillText(t.text, t.x, t.y);
      ctx.restore();
    }
  }
}

class SnowfallManager {
  constructor(count = 45) {
    this.flakes = Array.from({ length: count }, (_, i) => this.createFlake(i, true));
  }

  createFlake(seed = 0, randomY = false) {
    return {
      x: Math.random() * GAME_WIDTH,
      y: randomY ? Math.random() * GROUND_Y : -Math.random() * 40,
      radius: 1.2 + Math.random() * 1.2,
      vy: 18 + Math.random() * 22,
      swayAmp: 8 + Math.random() * 12,
      swaySpeed: 1.0 + Math.random() * 1.4,
      phase: seed * 0.7 + Math.random() * Math.PI * 2,
      alpha: 0.25 + Math.random() * 0.3,
    };
  }

  update(dt, timeScale = 1) {
    const scale = 0.4 + timeScale * 0.6;
    for (let i = 0; i < this.flakes.length; i++) {
      const f = this.flakes[i];
      f.phase += f.swaySpeed * scale * dt;
      f.y += f.vy * scale * dt;
      f.x += Math.cos(f.phase) * f.swayAmp * scale * dt;

      if (f.x < -10) f.x = GAME_WIDTH + 10;
      else if (f.x > GAME_WIDTH + 10) f.x = -10;

      if (f.y > GROUND_Y) {
        this.flakes[i] = this.createFlake(i, false);
      }
    }
  }

  draw(ctx) {
    ctx.save();
    for (const f of this.flakes) {
      ctx.globalAlpha = f.alpha;
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(f.x, f.y, f.radius, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }
}

// ==========================================
// 4. 落下アイテムクラス群
// ==========================================
class FallingItem {
  constructor({ id, kind, label, color, x, y, radius = 26, vy = 120, isDraggable = true }) {
    this.id = id;
    this.kind = kind;
    this.label = label;
    this.color = color;
    this.x = x;
    this.y = y;
    this.baseRadius = radius;
    this.radius = radius;
    this.vy = vy;
    this.isDraggable = isDraggable;

    this.isDragging = false;
    this.isActive = true;
    this.rotation = 0;
  }

  applyImageHitbox(images) {
    const nextRadius = images?.getItemHitRadius(`item_${this.kind}`, this.baseRadius);
    this.radius = nextRadius ?? this.baseRadius;
  }

  update(dt, timeScale = 1) {
    if (!this.isActive) return;

    if (!this.isDragging) {
      this.y += this.vy * timeScale * dt;
      this.rotation += 1.5 * timeScale * dt;
    }
  }

  startDrag(logicalX, logicalY) {
    if (!this.isDraggable || !this.isActive) return;
    this.isDragging = true;
    this.dragTo(logicalX, logicalY);
  }

  dragTo(logicalX, logicalY) {
    if (!this.isDragging || !this.isActive) return;

    const minX = this.radius;
    const maxX = GAME_WIDTH - this.radius;
    const minY = this.radius;
    const maxY = GROUND_Y - this.radius;

    this.x = Math.min(Math.max(logicalX, minX), maxX);
    this.y = Math.min(Math.max(logicalY, minY), maxY);
  }

  endDrag() {
    this.isDragging = false;
  }

  containsPoint(logicalX, logicalY, padding = 10) {
    const dx = logicalX - this.x;
    const dy = logicalY - this.y;
    const hitRadius = this.radius + padding;
    return dx * dx + dy * dy <= hitRadius * hitRadius;
  }

  isOutOfBottom(groundY = GROUND_Y) {
    if (this.isDragging) return false;
    return this.y + this.radius >= groundY;
  }

  onReachBottom(scene) {
    this.isActive = false;
  }

  draw(ctx, images) {
    if (!this.isActive) return;

    ctx.save();
    ctx.translate(this.x, this.y);
    ctx.rotate(this.isDragging ? 0 : Math.sin(this.rotation) * 0.14);

    const scale = this.isDragging ? 1.18 : 1.0;
    ctx.scale(scale, scale);

    const drawn = images?.draw(ctx, `item_${this.kind}`, 0, 0);
    if (!drawn) {
      this.drawFallback(ctx);
    }

    ctx.restore();
  }

  drawFallback(ctx) {
    ctx.beginPath();
    ctx.arc(0, 0, this.radius, 0, Math.PI * 2);
    ctx.fillStyle = this.color;
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = '#ffffff';
    ctx.stroke();

    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 11px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(this.label, 0, 0);
  }
}

class Present extends FallingItem {
  constructor(options) {
    super({ ...options, isDraggable: true });
    this.type = 'present';
  }

  onReachBottom(scene) {
    this.isActive = false;
    scene.onPresentMissed(this);
  }

  drawFallback(ctx) {
    const size = this.radius * 1.75;
    ctx.fillStyle = this.color;
    ctx.fillRect(-size / 2, -size / 2, size, size);

    ctx.fillStyle = '#ffd166';
    ctx.fillRect(-4, -size / 2, 8, size);
    ctx.fillRect(-size / 2, -4, size, 8);

    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 2;
    ctx.strokeRect(-size / 2, -size / 2, size, size);

    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 11px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(this.label, 0, 0);
  }
}

class TrashItem extends FallingItem {
  constructor({ targetsChimney = false, ...rest }) {
    super({
      ...rest,
      kind: 'trash',
      label: '紙くず',
      color: '#ced4da',
      isDraggable: true,
    });
    this.type = 'trash';
    this.targetsChimney = targetsChimney;
  }

  onReachBottom(scene) {
    this.isActive = false;
  }

  drawFallback(ctx) {
    const r = this.radius * 0.85;
    ctx.fillStyle = '#e9ecef';
    ctx.strokeStyle = '#6c757d';
    ctx.lineWidth = 2;

    ctx.beginPath();
    const spikes = 7;
    for (let i = 0; i < spikes; i++) {
      const angle = (Math.PI * 2 * i) / spikes;
      const dist = i % 2 === 0 ? r : r * 0.72;
      const px = Math.cos(angle) * dist;
      const py = Math.sin(angle) * dist;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(-r * 0.35, -r * 0.2);
    ctx.lineTo(r * 0.15, r * 0.1);
    ctx.lineTo(r * 0.35, -r * 0.25);
    ctx.stroke();
  }
}

class SpecialItem extends FallingItem {
  constructor({ onActivate = null, ...rest }) {
    super({ ...rest, isDraggable: false });
    this.type = 'special';
    this.onActivate = onActivate;
  }

  getAuraColor() {
    if (this.kind === 'ice') {
      return { main: '#48cae4', glow: 'rgba(144, 224, 239, 0.45)', spark: '#caf0f8' };
    }
    return { main: '#ffb703', glow: 'rgba(255, 183, 3, 0.45)', spark: '#fff3b0' };
  }

  draw(ctx, images) {
    if (!this.isActive) return;

    const now = performance.now() * 0.001;
    const palette = this.getAuraColor();

    ctx.save();
    ctx.translate(this.x, this.y);

    const pulse = (now * 1.6) % 1;
    const ringRadius = this.radius * (1.05 + pulse * 0.45);
    ctx.save();
    ctx.beginPath();
    ctx.arc(0, 0, ringRadius, 0, Math.PI * 2);
    ctx.strokeStyle = palette.main;
    ctx.globalAlpha = (1 - pulse) * 0.75;
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.restore();

    ctx.save();
    const grad = ctx.createRadialGradient(0, 0, this.radius * 0.2, 0, 0, this.radius * 1.45);
    grad.addColorStop(0, palette.glow);
    grad.addColorStop(1, 'rgba(255, 255, 255, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(0, 0, this.radius * 1.45, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    const sparkCount = 4;
    const orbitRadius = this.radius * 1.22;
    for (let i = 0; i < sparkCount; i++) {
      const angle = now * 2.4 + (Math.PI * 2 * i) / sparkCount;
      const sx = Math.cos(angle) * orbitRadius;
      const sy = Math.sin(angle) * orbitRadius;
      const twinkle = 0.5 + 0.5 * Math.sin(now * 8 + i * 1.7);

      ctx.save();
      ctx.translate(sx, sy);
      ctx.rotate(angle);
      ctx.globalAlpha = 0.35 + twinkle * 0.65;
      ctx.fillStyle = palette.spark;

      const s = 3.5 + twinkle * 2.5;
      ctx.beginPath();
      ctx.moveTo(0, -s);
      ctx.lineTo(s * 0.7, 0);
      ctx.lineTo(0, s);
      ctx.lineTo(-s * 0.7, 0);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }

    ctx.save();
    ctx.rotate(Math.sin(this.rotation) * 0.14);
    const drawn = images?.draw(ctx, `item_${this.kind}`, 0, 0);
    if (!drawn) {
      this.drawFallback(ctx);
    }
    ctx.restore();

    ctx.restore();
  }

  activate(scene) {
    if (!this.isActive) return false;
    this.isActive = false;
    this.onActivate?.(this, scene);
    return true;
  }

  onReachBottom(scene) {
    this.isActive = false;
  }

  drawFallback(ctx) {
    ctx.beginPath();
    ctx.arc(0, 0, this.radius, 0, Math.PI * 2);
    ctx.fillStyle = this.color;
    ctx.fill();

    ctx.lineWidth = 3;
    ctx.strokeStyle = '#ffffff';
    ctx.stroke();

    ctx.fillStyle = this.kind === 'ice' ? '#03045e' : '#0b132b';
    ctx.font = 'bold 12px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(this.label, 0, 0);
  }
}

// ==========================================
// 5. 家・煙突クラス
// ==========================================
class House {
  constructor({ id, x, y, width = 130, height = 105, chimneyOffsetX = 65 }) {
    this.id = id;
    this.x = x;
    this.y = y;
    this.width = width;
    this.height = height;

    this.baseChimneyOffsetX = chimneyOffsetX;
    this.baseChimneyOffsetY = -16;
    this.baseChimneyMouthRadius = 22;
    this.baseAssistRadius = 62;

    this.chimneyX = x + this.baseChimneyOffsetX;
    this.chimneyY = y + this.baseChimneyOffsetY;
    this.chimneyMouthRadius = this.baseChimneyMouthRadius;
    this.assistRadius = this.baseAssistRadius;

    this.isHighlighted = false;
    this.requests = [];
    this.maxSleepGauge = DIFFICULTY_CONFIG.baseSleepGauge;
    this.sleepGauge = DIFFICULTY_CONFIG.baseSleepGauge;
  }

  applyImageHitbox(images) {
    const box = images?.getHouseHitbox(this);
    if (!box) {
      this.chimneyX = this.x + this.baseChimneyOffsetX;
      this.chimneyY = this.y + this.baseChimneyOffsetY;
      this.assistRadius = this.baseAssistRadius;
      this.chimneyMouthRadius = this.baseChimneyMouthRadius;
      return;
    }
    this.chimneyX = box.chimneyX;
    this.chimneyY = box.chimneyY;
    this.assistRadius = box.assistRadius;
    this.chimneyMouthRadius = box.chimneyMouthRadius;
  }

  rollRequests(setCount = 1, maxSleep = DIFFICULTY_CONFIG.baseSleepGauge) {
    this.requests = [];
    for (let i = 0; i < setCount; i++) {
      const picked = PRESENT_TYPES[Math.floor(Math.random() * PRESENT_TYPES.length)];
      this.requests.push(picked);
    }
    this.maxSleepGauge = maxSleep;
    this.sleepGauge = maxSleep;
  }

  update(dt, timeScale = 1) {
    this.sleepGauge -= dt * timeScale;
    if (this.sleepGauge <= 0) {
      this.sleepGauge = 0;
      return true;
    }
    return false;
  }

  checkAssist(item) {
    if (!item || !(item instanceof Present)) {
      this.isHighlighted = false;
      return false;
    }
    const dist = Math.hypot(item.x - this.chimneyX, item.y - this.chimneyY);
    this.isHighlighted = dist <= this.assistRadius;
    return this.isHighlighted;
  }

  isInsideAssist(item) {
    const dist = Math.hypot(item.x - this.chimneyX, item.y - this.chimneyY);
    return dist <= this.assistRadius;
  }

  isInsideChimneyMouth(item) {
    return checkCircleCollision(
      item.x,
      item.y,
      item.radius * 0.75,
      this.chimneyX,
      this.chimneyY,
      this.chimneyMouthRadius
    );
  }

  acceptPresent(present) {
    const idx = this.requests.findIndex((req) => req.kind === present.kind);
    if (idx === -1) {
      return { matched: false, completed: false };
    }
    this.requests.splice(idx, 1);
    const completed = this.requests.length === 0;
    return { matched: true, completed };
  }

  draw(ctx, images) {
    if (this.isHighlighted) {
      ctx.save();
      ctx.beginPath();
      ctx.arc(this.chimneyX, this.chimneyY, this.assistRadius, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(255, 209, 102, 0.28)';
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.setLineDash([6, 4]);
      ctx.strokeStyle = '#ffd166';
      ctx.stroke();
      ctx.restore();
    }

    const drawnHouse = images?.draw(
      ctx,
      'house',
      this.x + this.width / 2,
      this.y + this.height / 2 - 12,
      { width: this.width, height: this.height + 24 }
    );

    if (!drawnHouse) {
      ctx.fillStyle = '#5c677d';
      ctx.fillRect(this.chimneyX - 16, this.chimneyY, 32, 24);
      ctx.fillStyle = '#33415c';
      ctx.fillRect(this.chimneyX - 20, this.chimneyY - 4, 40, 8);

      ctx.fillStyle = '#9e2a2b';
      ctx.fillRect(this.x, this.y, this.width, this.height);

      ctx.beginPath();
      ctx.moveTo(this.x - 10, this.y);
      ctx.lineTo(this.x + this.width / 2, this.y - 34);
      ctx.lineTo(this.x + this.width + 10, this.y);
      ctx.closePath();
      ctx.fillStyle = '#e0fbfc';
      ctx.fill();

      ctx.fillStyle = '#ffd166';
      ctx.fillRect(this.x + 22, this.y + 32, 26, 26);
      ctx.fillRect(this.x + this.width - 48, this.y + 32, 26, 26);
    }

    const bubbleW = Math.max(54, this.requests.length * 36 + 16);
    const bubbleH = 38;
    const bubbleX = this.chimneyX - bubbleW / 2;
    const bubbleY = this.chimneyY - 62;

    ctx.fillStyle = 'rgba(255, 255, 255, 0.95)';
    ctx.beginPath();
    ctx.roundRect(bubbleX, bubbleY, bubbleW, bubbleH, 8);
    ctx.fill();
    ctx.strokeStyle = '#1d3557';
    ctx.lineWidth = 2;
    ctx.stroke();

    this.requests.forEach((req, i) => {
      const iconX = bubbleX + 24 + i * 34;
      const iconY = bubbleY + bubbleH / 2;
      const drawnReq = images?.draw(ctx, `item_${req.kind}`, iconX, iconY, {
        width: 26,
        height: 26,
      });

      if (!drawnReq) {
        ctx.fillStyle = req.color;
        ctx.fillRect(iconX - 13, iconY - 13, 26, 26);
        ctx.fillStyle = '#ffffff';
        ctx.font = 'bold 9px sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(req.label, iconX, iconY);
      }
    });

    const gaugeW = this.width - 20;
    const gaugeH = 8;
    const gaugeX = this.x + 10;
    const gaugeY = this.y + this.height - 16;
    const ratio = Math.max(0, this.sleepGauge / this.maxSleepGauge);

    ctx.fillStyle = '#1d3557';
    ctx.fillRect(gaugeX, gaugeY, gaugeW, gaugeH);

    ctx.fillStyle = ratio > 0.35 ? '#06d6a0' : '#ef476f';
    ctx.fillRect(gaugeX, gaugeY, gaugeW * ratio, gaugeH);
  }
}

// ==========================================
// 6. サンタのソリ
// ==========================================
class SantaSleigh {
  constructor() {
    this.x = GAME_WIDTH / 2;
    this.y = 80;
    this.vx = 165;
    this.spawnTimer = 0.6;
    this.timeScale = 1.0;

    this.consecutiveTrash = 0;
    this.itemsSinceSpecial = DIFFICULTY_CONFIG.minItemsBetweenSpecial;
  }

  update(dt, timeScale, difficulty, houses, activeItems, onSpawn) {
    this.timeScale = timeScale;
    this.x += this.vx * timeScale * dt;
    if (this.x < 85) {
      this.x = 85;
      this.vx = Math.abs(this.vx);
    } else if (this.x > GAME_WIDTH - 85) {
      this.x = GAME_WIDTH - 85;
      this.vx = -Math.abs(this.vx);
    }

    this.spawnTimer -= dt * timeScale;
    if (this.spawnTimer <= 0) {
      const item = this.createNextItem(difficulty, houses, activeItems);
      onSpawn(item);
      this.spawnTimer = difficulty.spawnInterval;
    }
  }

  createNextItem(difficulty, houses, activeItems = []) {
    const id = `item_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;

    const fallDistance = 373;
    const fallSpeed = Math.max(30, difficulty.fallSpeed * (this.timeScale || 1));
    const estimatedFallTime = fallDistance / fallSpeed;

    const urgentKinds = [];
    const normalKinds = [];

    for (const h of houses) {
      const isUrgent = h.sleepGauge <= estimatedFallTime + 2.5;
      for (const req of h.requests) {
        if (isUrgent) {
          urgentKinds.push(req.kind);
        } else {
          normalKinds.push(req.kind);
        }
      }
    }

    const fallingCounts = {};
    for (const item of activeItems) {
      if (item instanceof Present && item.isActive) {
        fallingCounts[item.kind] = (fallingCounts[item.kind] || 0) + 1;
      }
    }

    const neededUrgentKinds = [];
    for (const kind of urgentKinds) {
      if ((fallingCounts[kind] || 0) > 0) {
        fallingCounts[kind] -= 1;
      } else {
        neededUrgentKinds.push(kind);
      }
    }

    const neededNormalKinds = [];
    for (const kind of normalKinds) {
      if ((fallingCounts[kind] || 0) > 0) {
        fallingCounts[kind] -= 1;
      } else {
        neededNormalKinds.push(kind);
      }
    }

    const hasUrgentNeed = neededUrgentKinds.length > 0;
    const roll = Math.random();

    const maxTrashStreak = difficulty.maxConsecutiveTrash ?? 1;
    const canSpawnTrash = !hasUrgentNeed && this.consecutiveTrash < maxTrashStreak;

    const minSpecialGap = difficulty.minItemsBetweenSpecial ?? 3;
    const canSpawnSpecial = !hasUrgentNeed && this.itemsSinceSpecial >= minSpecialGap;

    const effectiveSpecialRate = canSpawnSpecial ? difficulty.specialRate : 0;
    const effectiveTrashRate = canSpawnTrash ? difficulty.trashRate : 0;

    if (roll < effectiveSpecialRate) {
      this.itemsSinceSpecial = 0;
      this.consecutiveTrash = 0;

      const spec = SPECIAL_TYPES[Math.floor(Math.random() * SPECIAL_TYPES.length)];
      return new SpecialItem({
        id,
        kind: spec.kind,
        label: spec.label,
        color: spec.color,
        x: this.x,
        y: this.y + 20,
        vy: difficulty.fallSpeed * 0.9,
        onActivate: (item, scene) => scene.activateSpecial(item),
      });
    }

    if (roll < effectiveSpecialRate + effectiveTrashRate) {
      this.consecutiveTrash += 1;
      this.itemsSinceSpecial += 1;

      const targetHouse =
        Math.random() < difficulty.trashAimRate
          ? houses[Math.floor(Math.random() * houses.length)]
          : null;
      const spawnX = targetHouse ? targetHouse.chimneyX : this.x;

      return new TrashItem({
        id,
        x: spawnX,
        y: this.y + 20,
        vy: difficulty.fallSpeed * 1.05,
        targetsChimney: Boolean(targetHouse),
      });
    }

    this.consecutiveTrash = 0;
    this.itemsSinceSpecial += 1;

    let chosenKind;
    if (neededUrgentKinds.length > 0) {
      chosenKind = neededUrgentKinds[Math.floor(Math.random() * neededUrgentKinds.length)];
    } else if (neededNormalKinds.length > 0) {
      chosenKind = neededNormalKinds[Math.floor(Math.random() * neededNormalKinds.length)];
    } else {
      const fallback = PRESENT_TYPES[Math.floor(Math.random() * PRESENT_TYPES.length)];
      chosenKind = fallback.kind;
    }

    const chosen = PRESENT_TYPES.find((p) => p.kind === chosenKind) || PRESENT_TYPES[0];

    return new Present({
      id,
      kind: chosen.kind,
      label: chosen.label,
      color: chosen.color,
      x: this.x,
      y: this.y + 20,
      vy: difficulty.fallSpeed,
    });
  }

  draw(ctx, images) {
    const drawn = images?.draw(ctx, 'santa_sleigh', this.x, this.y, {
      flipX: this.vx > 0,
    });
    if (drawn) return;

    ctx.save();
    ctx.translate(this.x, this.y);
    if (this.vx < 0) ctx.scale(-1, 1);

    ctx.fillStyle = '#d62828';
    ctx.beginPath();
    ctx.roundRect(-36, -10, 72, 22, 8);
    ctx.fill();

    ctx.strokeStyle = '#fcbf49';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(-42, 16);
    ctx.lineTo(44, 16);
    ctx.quadraticCurveTo(52, 16, 52, 8);
    ctx.stroke();

    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(0, -14, 10, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#d62828';
    ctx.beginPath();
    ctx.moveTo(-10, -14);
    ctx.lineTo(10, -14);
    ctx.lineTo(-4, -30);
    ctx.closePath();
    ctx.fill();

    ctx.restore();
  }
}

// ==========================================
// 7. シーンクラス群（開始 / メイン / リザルト / ランキング）
// ==========================================
class Scene {
  constructor(app) {
    this.app = app;
  }
  enter() {}
  exit() {}
  update(dt) {}
  draw(ctx, images) {}
  onPointerDown(pos, event) {}
  onPointerMove(pos, event) {}
  onPointerUp(pos, event) {}
}

class TitleScene extends Scene {
  constructor(app) {
    super(app);
    this.startButton = { x: 270, y: 345, width: 260, height: 64 };
    this.howToButton = { x: 185, y: 430, width: 200, height: 50 };
    this.rankingButton = { x: 415, y: 430, width: 200, height: 50 };

    this.isHowToOpen = false;
    this.slideIndex = 0;

    this.slides = [
      {
        title: '1 / 3  基本ルール',
        lines: [
          'サンタのソリから落ちてくるプレゼントを',
          'ドラッグして家の煙突へ届けよう！',
          '家の吹き出しと同じ種類のプレゼントを入れると',
          'スコア加算＆コンボが繋がります。',
        ],
        accent: '#06d6a0',
      },
      {
        title: '2 / 3  お邪魔アイテムと時間制限',
        lines: [
          '「紙くず」を煙突に入れると -3秒 のペナルティ！',
          '紙くずは触らず地面へそのまま落とそう。',
          'プレゼントを地面に落としたり、家のゲージが',
          '0になっても -3秒 なので要注意！',
        ],
        accent: '#ef476f',
      },
      {
        title: '3 / 3  特別アイテムと操作のコツ',
        lines: [
          '「時計」タップで残り時間 +5秒 回復！',
          '「氷」タップで5秒間スロー（フリーズ）発動！',
          'プレゼントをドラッグ中は地面に触れても',
          '消えないので落ち着いて煙突へ運ぼう。',
        ],
        accent: '#48cae4',
      },
    ];

    this.modalPrevBtn = { x: 165, y: 445, width: 130, height: 44 };
    this.modalNextBtn = { x: 505, y: 445, width: 130, height: 44 };
    this.modalCloseBtn = { x: 335, y: 445, width: 130, height: 44 };

    this.snowfall = new SnowfallManager(30);
  }

  enter() {
    this.isHowToOpen = false;
    this.slideIndex = 0;
    this.app.syncGuideLinkOverlay();
  }

  exit() {
    document.getElementById('guide-link-overlay')?.classList.add('hidden');
  }

  update(dt) {
    this.snowfall.update(dt, 1);
  }

  onPointerDown(pos) {
    if (this.isHowToOpen) {
      if (isPointInRect(pos, this.modalPrevBtn)) {
        this.slideIndex = (this.slideIndex - 1 + this.slides.length) % this.slides.length;
        return;
      }
      if (isPointInRect(pos, this.modalNextBtn)) {
        this.slideIndex = (this.slideIndex + 1) % this.slides.length;
        return;
      }
      if (isPointInRect(pos, this.modalCloseBtn)) {
        this.isHowToOpen = false;
        this.app.syncGuideLinkOverlay();
      }
      return;
    }

    if (isPointInRect(pos, this.startButton)) {
      this.app.changeScene(new PlayScene(this.app));
      return;
    }

    if (isPointInRect(pos, this.howToButton)) {
      this.slideIndex = 0;
      this.isHowToOpen = true;
      this.app.syncGuideLinkOverlay();
      return;
    }

    if (isPointInRect(pos, this.rankingButton)) {
      this.app.changeScene(
        new RankingScene(this.app, {
          returnLabel: 'タイトルへ戻る',
          onReturn: () => new TitleScene(this.app),
        })
      );
    }
  }

  draw(ctx) {
    drawWinterNightSky(ctx);
    drawWinterBackdropDetails(ctx);
    this.snowfall.draw(ctx);

    ctx.fillStyle = '#e0fbfc';
    ctx.fillRect(0, GROUND_Y, GAME_WIDTH, GAME_HEIGHT - GROUND_Y);

    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    ctx.fillStyle = '#ffd166';
    ctx.font = 'bold 42px sans-serif';
    ctx.fillText('クリスマス・デリバリーキング', GAME_WIDTH / 2, 165);

    ctx.fillStyle = '#e0fbfc';
    ctx.font = '16px sans-serif';
    ctx.fillText('落ちるプレゼントをドラッグして家の煙突へ届ける仕分けアクション！', GAME_WIDTH / 2, 225);

    drawUiButton(ctx, this.startButton, 'ゲームスタート', '#06d6a0', '#0b132b', 24, 12);
    drawUiButton(ctx, this.howToButton, 'あそびかた', '#ffd166', '#0b132b', 18, 10);
    drawUiButton(ctx, this.rankingButton, 'ランキング (TOP5)', '#48cae4', '#0b132b', 18, 10);

    ctx.restore();

    if (this.isHowToOpen) {
      this.drawHowToModal(ctx);
    }
  }

  drawHowToModal(ctx) {
    const slide = this.slides[this.slideIndex];

    ctx.save();
    ctx.fillStyle = 'rgba(4, 8, 20, 0.78)';
    ctx.fillRect(0, 0, GAME_WIDTH, GAME_HEIGHT);

    const panelX = 120;
    const panelY = 85;
    const panelW = 560;
    const panelH = 430;

    ctx.fillStyle = '#14213d';
    ctx.beginPath();
    ctx.roundRect(panelX, panelY, panelW, panelH, 16);
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = slide.accent;
    ctx.stroke();

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = slide.accent;
    ctx.font = 'bold 24px sans-serif';
    ctx.fillText(slide.title, GAME_WIDTH / 2, panelY + 46);

    ctx.strokeStyle = 'rgba(255, 255, 255, 0.16)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(panelX + 36, panelY + 78);
    ctx.lineTo(panelX + panelW - 36, panelY + 78);
    ctx.stroke();

    ctx.fillStyle = '#f8f9fa';
    ctx.font = `${Math.round(18 * Math.min(1.3, this.app.uiBoost || 1))}px sans-serif`;
    slide.lines.forEach((line, i) => {
      ctx.fillText(line, GAME_WIDTH / 2, panelY + 132 + i * 38);
    });

    for (let i = 0; i < this.slides.length; i++) {
      const dotX = GAME_WIDTH / 2 + (i - 1) * 24;
      const dotY = panelY + 322;
      ctx.beginPath();
      ctx.arc(dotX, dotY, i === this.slideIndex ? 6 : 4, 0, Math.PI * 2);
      ctx.fillStyle = i === this.slideIndex ? slide.accent : 'rgba(255, 255, 255, 0.35)';
      ctx.fill();
    }

    drawUiButton(ctx, this.modalPrevBtn, '◀ 前へ', '#e0fbfc', '#0b132b', 16, 8);
    drawUiButton(ctx, this.modalCloseBtn, 'とじる', '#ffd166', '#0b132b', 16, 8);
    drawUiButton(ctx, this.modalNextBtn, '次へ ▶', '#e0fbfc', '#0b132b', 16, 8);

    ctx.restore();
  }
}

class PlayScene extends Scene {
  constructor(app) {
    super(app);
    this.timeLeft = 60;
    this.elapsedTime = 0;
    this.score = 0;
    this.combo = 0;
    this.maxCombo = 0;
    this.multiplier = 1.0;

    this.slowTimer = 0;
    this.timeScale = 1.0;

    this.sleigh = new SantaSleigh();
    this.effects = new EffectManager();
    this.snowfall = new SnowfallManager(45);
    this.items = [];
    this.draggedItem = null;
    this.activePointerId = null;

    this.houses = [
      new House({ id: 'house_1', x: 110, y: 475, width: 140, height: 95, chimneyOffsetX: 70 }),
      new House({ id: 'house_2', x: 330, y: 475, width: 140, height: 95, chimneyOffsetX: 70 }),
      new House({ id: 'house_3', x: 550, y: 475, width: 140, height: 95, chimneyOffsetX: 70 }),
    ];
  }

  enter() {
    this.timeLeft = 60;
    this.elapsedTime = 0;
    this.score = 0;
    this.combo = 0;
    this.maxCombo = 0;
    this.multiplier = 1.0;
    this.slowTimer = 0;
    this.timeScale = 1.0;
    this.sleigh = new SantaSleigh();
    this.effects = new EffectManager();
    this.snowfall = new SnowfallManager(45);
    this.items = [];
    this.draggedItem = null;
    this.activePointerId = null;

    this.houses.forEach((h) => {
      h.applyImageHitbox(this.app.images);
      h.rollRequests(1, DIFFICULTY_CONFIG.baseSleepGauge);
    });

    // ④ ゲーム開始効果音
    this.app.sfx?.playStart();
  }

  exit() {
    this.releaseDrag(this.app.canvas);
  }

  getDifficultyParams() {
    const level = Math.floor(this.elapsedTime / 22) + Math.floor(this.score / 2500);
    const requestSetCount = level >= 10 ? 3 : level >= 6 ? 2 : 1;
    const extraGauge = (requestSetCount - 1) * DIFFICULTY_CONFIG.sleepGaugePerRequestBonus;

    const baseGauge = Math.max(
      DIFFICULTY_CONFIG.minSleepGauge,
      DIFFICULTY_CONFIG.baseSleepGauge - level * DIFFICULTY_CONFIG.sleepGaugeStep
    );

    const warmupBonus = this.elapsedTime < 5 ? 0.25 : 0;

    return {
      spawnInterval:
        Math.max(
          DIFFICULTY_CONFIG.minSpawnInterval,
          DIFFICULTY_CONFIG.baseSpawnInterval - level * DIFFICULTY_CONFIG.spawnIntervalStep
        ) + warmupBonus,
      spawnCount: DIFFICULTY_CONFIG.spawnCount,
      fallSpeed: Math.min(
        DIFFICULTY_CONFIG.maxFallSpeed,
        DIFFICULTY_CONFIG.baseFallSpeed + level * DIFFICULTY_CONFIG.fallSpeedStep
      ),
      requestSetCount,
      maxSleepGauge: baseGauge + extraGauge,
      trashRate: Math.min(
        DIFFICULTY_CONFIG.maxTrashRate,
        DIFFICULTY_CONFIG.baseTrashRate + level * DIFFICULTY_CONFIG.trashRateStep
      ),
      trashAimRate: Math.min(
        DIFFICULTY_CONFIG.maxTrashAimRate,
        DIFFICULTY_CONFIG.baseTrashAimRate + level * DIFFICULTY_CONFIG.trashAimRateStep
      ),
      specialRate: DIFFICULTY_CONFIG.specialRate,
      maxConsecutiveTrash: DIFFICULTY_CONFIG.maxConsecutiveTrash,
      minItemsBetweenSpecial: DIFFICULTY_CONFIG.minItemsBetweenSpecial,
    };
  }

  addComboAndScore(basePoints, x, y) {
    this.combo += 1;
    this.maxCombo = Math.max(this.maxCombo, this.combo);
    this.multiplier = Math.min(3.0, 1.0 + Math.floor(this.combo / 3) * 0.25);

    const gained = Math.round(basePoints * this.multiplier);
    this.score += gained;
    this.effects.spawnText(x, y - 20, `+${gained}`, '#ffd166');
  }

  applyPenalty(x, y, label = 'ミス! -3秒') {
    this.combo = 0;
    this.multiplier = 1.0;
    this.timeLeft = Math.max(0, this.timeLeft - 3);
    this.effects.spawnBurst(x, y, '#ef476f', 12);
    this.effects.spawnText(x, y - 20, label, '#ef476f');
    // ② 仕分けミス効果音
    this.app.sfx?.playError();
  }

  onPresentMissed(present) {
    this.applyPenalty(present.x, GROUND_Y - 12, '落下ミス! -3秒');
  }

  activateSpecial(item) {
    if (item.kind === 'clock') {
      this.timeLeft = Math.min(99, this.timeLeft + 5);
      this.effects.spawnBurst(item.x, item.y, '#ffb703', 16);
      this.effects.spawnText(item.x, item.y, '+5秒!', '#ffb703');
    } else if (item.kind === 'ice') {
      this.slowTimer = 5.0;
      this.timeScale = 0.45;
      this.effects.spawnBurst(item.x, item.y, '#48cae4', 18);
      this.effects.spawnText(item.x, item.y, 'フリーズ発動!', '#90e0ef');
    }
  }

  handleDelivery(present, house) {
    const result = house.acceptPresent(present);
    present.isActive = false;

    if (!result.matched) {
      this.applyPenalty(house.chimneyX, house.chimneyY, '誤配達! -3秒');
      return;
    }

    // ① 仕分け成功効果音
    this.app.sfx?.playSuccess();
    this.effects.spawnBurst(house.chimneyX, house.chimneyY, '#06d6a0', 14);
    this.addComboAndScore(100, house.chimneyX, house.chimneyY);

    if (result.completed) {
      const diff = this.getDifficultyParams();
      this.score += 200;
      this.timeLeft = Math.min(99, this.timeLeft + 2);
      this.effects.spawnText(house.chimneyX, house.chimneyY - 45, 'セット完了! +200 / +2秒', '#06d6a0');
      house.rollRequests(diff.requestSetCount, diff.maxSleepGauge);
    }
  }

  onPointerDown(pos, event) {
    this.app.sfx?.unlock();

    const rect = this.app.canvas.getBoundingClientRect();
    const logicalPerPx = rect.width > 0 ? GAME_WIDTH / rect.width : 1;
    const isTouch = event?.pointerType === 'touch';

    for (let i = this.items.length - 1; i >= 0; i--) {
      const item = this.items[i];
      if (!item.isActive) continue;

      const padding = isTouch
        ? Math.min(40, Math.max(10, 24 * logicalPerPx - item.radius))
        : 10;

      if (item.containsPoint(pos.x, pos.y, padding)) {
        if (item instanceof SpecialItem) {
          // ③ 操作・キャッチ効果音（特別アイテムタップ）
          this.app.sfx?.playCatch();
          item.activate(this);
        } else if (item.isDraggable) {
          // ③ 操作・キャッチ効果音（アイテム掴み）
          this.app.sfx?.playCatch();
          this.draggedItem = item;
          this.activePointerId = event.pointerId;
          item.startDrag(pos.x, pos.y);
          this.app.canvas.setPointerCapture?.(event.pointerId);
        }
        break;
      }
    }
  }

  onPointerMove(pos) {
    if (!this.draggedItem) return;
    this.draggedItem.dragTo(pos.x, pos.y);
    this.houses.forEach((h) => h.checkAssist(this.draggedItem));
  }

  onPointerUp(pos, event) {
    if (!this.draggedItem) return;

    const item = this.draggedItem;
    item.endDrag();

    const targetHouse = this.houses.find((h) => h.isInsideAssist(item));
    if (targetHouse) {
      if (item instanceof Present) {
        this.handleDelivery(item, targetHouse);
      } else if (item instanceof TrashItem) {
        item.isActive = false;
        this.applyPenalty(targetHouse.chimneyX, targetHouse.chimneyY, '紙くず投入! -3秒');
      }
    }

    this.houses.forEach((h) => (h.isHighlighted = false));
    this.releaseDrag(this.app.canvas, event?.pointerId);
  }

  releaseDrag(canvas, pointerId = this.activePointerId) {
    if (pointerId != null && canvas?.hasPointerCapture?.(pointerId)) {
      canvas.releasePointerCapture(pointerId);
    }
    this.draggedItem = null;
    this.activePointerId = null;
  }

  update(dt) {
    this.elapsedTime += dt;
    this.timeLeft -= dt;

    if (this.slowTimer > 0) {
      this.slowTimer -= dt;
      if (this.slowTimer <= 0) {
        this.slowTimer = 0;
        this.timeScale = 1.0;
      }
    }

    if (this.timeLeft <= 0) {
      this.timeLeft = 0;
      // ⑤ ゲーム終了効果音
      this.app.sfx?.playGameOver();
      this.app.changeScene(new ResultScene(this.app, this.score, this.maxCombo));
      return;
    }

    this.snowfall.update(dt, this.timeScale);

    const difficulty = this.getDifficultyParams();

    this.sleigh.update(dt, this.timeScale, difficulty, this.houses, this.items, (newItem) => {
      newItem.applyImageHitbox(this.app.images);
      this.items.push(newItem);
    });

    for (const house of this.houses) {
      const timedOut = house.update(dt, this.timeScale);
      if (timedOut) {
        this.applyPenalty(house.chimneyX, house.chimneyY, '時間切れ! -3秒');
        house.rollRequests(difficulty.requestSetCount, difficulty.maxSleepGauge);
      }
    }

    for (const item of this.items) {
      if (!item.isActive) continue;
      item.update(dt, this.timeScale);

      if (item.isDragging) continue;

      if (item instanceof TrashItem) {
        const hitHouse = this.houses.find((h) => h.isInsideChimneyMouth(item));
        if (hitHouse) {
          item.isActive = false;
          this.applyPenalty(hitHouse.chimneyX, hitHouse.chimneyY, '紙くず侵入! -3秒');
          continue;
        }
      }

      if (item.isOutOfBottom(GROUND_Y)) {
        item.onReachBottom(this);
      }
    }

    this.items = this.items.filter((item) => item.isActive);
    this.effects.update(dt);
  }

  draw(ctx, images) {
    drawWinterNightSky(ctx);
    drawWinterBackdropDetails(ctx);
    this.snowfall.draw(ctx);

    if (this.slowTimer > 0) {
      ctx.save();
      ctx.strokeStyle = 'rgba(72, 202, 228, 0.6)';
      ctx.lineWidth = 10;
      ctx.strokeRect(5, 5, GAME_WIDTH - 10, GAME_HEIGHT - 10);
      ctx.restore();
    }

    ctx.fillStyle = '#e0fbfc';
    ctx.fillRect(0, GROUND_Y, GAME_WIDTH, GAME_HEIGHT - GROUND_Y);

    this.houses.forEach((house) => house.draw(ctx, images));
    this.sleigh.draw(ctx, images);

    for (const item of this.items) {
      if (!item.isDragging) item.draw(ctx, images);
    }
    if (this.draggedItem && this.draggedItem.isActive) {
      this.draggedItem.draw(ctx, images);
    }

    this.effects.draw(ctx, this.app.uiBoost);
    this.drawHud(ctx);
  }

  drawHud(ctx) {
    const b = this.app.uiBoost || 1;
    const barH = Math.round(42 * b);
    const midY = barH / 2;

    ctx.save();
    ctx.fillStyle = 'rgba(11, 19, 43, 0.72)';
    ctx.fillRect(0, 0, GAME_WIDTH, barH);

    ctx.font = `bold ${Math.round(18 * b)}px sans-serif`;
    ctx.textBaseline = 'middle';

    ctx.textAlign = 'left';
    ctx.fillStyle = this.timeLeft <= 10 ? '#ef476f' : '#ffffff';
    ctx.fillText(`残り時間: ${Math.ceil(this.timeLeft)}秒`, 18, midY);

    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffd166';
    ctx.fillText(`SCORE: ${this.score}`, GAME_WIDTH / 2, midY);

    ctx.textAlign = 'right';
    ctx.fillStyle = '#06d6a0';
    ctx.fillText(`COMBO: ${this.combo} (x${this.multiplier.toFixed(2)})`, GAME_WIDTH - 18, midY);
    ctx.restore();
  }
}

class ResultScene extends Scene {
  constructor(app, score = 0, maxCombo = 0) {
    super(app);
    this.score = score;
    this.maxCombo = maxCombo;
    this.isSaving = false;

    this.handleRegister = this.handleRegister.bind(this);
    this.handleSkip = this.handleSkip.bind(this);
    this.handleKeyDown = this.handleKeyDown.bind(this);
  }

  enter() {
    const box = document.getElementById('nickname-overlay');
    const skipWrap = document.querySelector('.nickname-skip-wrap');
    const input = document.getElementById('nickname-input');
    const registerBtn = document.getElementById('register-score-btn');
    const skipBtn = document.getElementById('skip-score-btn');

    if (box && skipWrap && input && registerBtn && skipBtn) {
      box.classList.remove('hidden');
      skipWrap.classList.remove('hidden');
      input.value = '';
      input.disabled = false;
      registerBtn.disabled = false;
      registerBtn.textContent = '登録する';
      skipBtn.disabled = false;
      skipBtn.textContent = 'スキップ';

      registerBtn.removeEventListener('click', this.handleRegister);
      skipBtn.removeEventListener('click', this.handleSkip);
      input.removeEventListener('keydown', this.handleKeyDown);

      registerBtn.addEventListener('click', this.handleRegister);
      skipBtn.addEventListener('click', this.handleSkip);
      input.addEventListener('keydown', this.handleKeyDown);
    }
  }

  exit() {
    const box = document.getElementById('nickname-overlay');
    const skipWrap = document.querySelector('.nickname-skip-wrap');
    const input = document.getElementById('nickname-input');
    const registerBtn = document.getElementById('register-score-btn');
    const skipBtn = document.getElementById('skip-score-btn');

    box?.classList.add('hidden');
    skipWrap?.classList.add('hidden');
    registerBtn?.removeEventListener('click', this.handleRegister);
    skipBtn?.removeEventListener('click', this.handleSkip);
    input?.removeEventListener('keydown', this.handleKeyDown);
  }

  handleKeyDown(e) {
    if (e.key === 'Enter' && !e.isComposing) {
      e.preventDefault();
      this.handleRegister();
    }
  }

  async handleRegister() {
    const input = document.getElementById('nickname-input');
    const rawName = (input?.value ?? '').trim().slice(0, 12);
    const hasInput = Boolean(rawName);
    const finalName = rawName || 'ゲスト';
    await this.submitAndGoRanking(finalName, hasInput);
  }

  async handleSkip() {
    await this.submitAndGoRanking('ゲスト', false);
  }

  async submitAndGoRanking(finalName, isExplicitName = true) {
    if (this.isSaving) return;

    const input = document.getElementById('nickname-input');
    const registerBtn = document.getElementById('register-score-btn');
    const skipBtn = document.getElementById('skip-score-btn');

    this.isSaving = true;
    if (input) input.disabled = true;
    if (registerBtn) {
      registerBtn.disabled = true;
      registerBtn.textContent = '送信中...';
    }
    if (skipBtn) {
      skipBtn.disabled = true;
    }

    try {
      const saved = await ScoreStorage.save(finalName, this.score, this.maxCombo);

      if (isExplicitName && saved && saved.ok === false && saved.code === 'DUPLICATE_NAME') {
        alert(saved.error || 'その名前はすでに使われています。別の名前を入力してください。');
        if (input) {
          input.disabled = false;
          input.focus();
        }
        if (registerBtn) {
          registerBtn.disabled = false;
          registerBtn.textContent = '登録する';
        }
        if (skipBtn) {
          skipBtn.disabled = false;
        }
        this.isSaving = false;
        return;
      }

      const displayName = saved.registeredName || finalName;

      const currentEntry = {
        id: saved.entryId ?? `local_${Date.now()}`,
        name: displayName,
        score: this.score,
        maxCombo: this.maxCombo,
      };

      this.app.changeScene(
        new RankingScene(this.app, {
          highlightScore: this.score,
          highlightRank: saved.rank,
          currentEntry,
          showActionButtons: true,
        })
      );
    } catch (err) {
      console.error('スコア登録中にエラーが発生しました:', err);
      if (input) input.disabled = false;
      if (registerBtn) {
        registerBtn.disabled = false;
        registerBtn.textContent = '登録する';
      }
      if (skipBtn) {
        skipBtn.disabled = false;
      }
      this.isSaving = false;
    }
  }

  draw(ctx) {
    drawWinterNightSky(ctx);
    drawWinterBackdropDetails(ctx);

    ctx.fillStyle = '#e0fbfc';
    ctx.fillRect(0, GROUND_Y, GAME_WIDTH, GAME_HEIGHT - GROUND_Y);

    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    ctx.fillStyle = '#ffd166';
    ctx.font = 'bold 38px sans-serif';
    ctx.fillText('タイムアップ！', GAME_WIDTH / 2, 92);

    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 28px sans-serif';
    ctx.fillText(`最終スコア: ${this.score}`, GAME_WIDTH / 2, 150);

    ctx.fillStyle = '#06d6a0';
    ctx.font = '21px sans-serif';
    ctx.fillText(`最大コンボ: ${this.maxCombo}`, GAME_WIDTH / 2, 190);

    ctx.restore();
  }
}

class RankingScene extends Scene {
  constructor(app, options = {}) {
    super(app);
    this.returnLabel = options.returnLabel || '戻る';
    this.onReturn = options.onReturn || (() => new TitleScene(this.app));
    this.highlightRank = options.highlightRank ?? null;
    this.currentEntry = options.currentEntry ?? null;
    this.showActionButtons = Boolean(options.showActionButtons);

    this.retryButton = { x: 180, y: 500, width: 200, height: 50 };
    this.titleButton = { x: 420, y: 500, width: 200, height: 50 };
    this.singleBackButton = { x: 280, y: 500, width: 240, height: 50 };

    this.snowfall = new SnowfallManager(30);
    this.displayRows = [];
    this.isLoading = true;
  }

  async enter() {
    this.isLoading = true;
    const top5 = await ScoreStorage.load();
    this.displayRows = this.buildDisplayRows(top5);
    this.isLoading = false;
  }

  buildDisplayRows(top5) {
    if (!this.currentEntry) {
      return top5.slice(0, 5).map((entry, idx) => ({
        rankLabel: `${idx + 1}位`,
        name: entry.name || 'ゲスト',
        score: entry.score,
        isCurrent: false,
        isOutOfRank: false,
      }));
    }

    const baseTop5 = top5.slice(0, 5);
    const matchedIdx = baseTop5.findIndex(
      (item) =>
        (this.currentEntry.id && item.id === this.currentEntry.id) ||
        (item.name === this.currentEntry.name &&
          item.score === this.currentEntry.score &&
          item.maxCombo === this.currentEntry.maxCombo)
    );

    if (matchedIdx !== -1) {
      const rows = baseTop5.map((entry, idx) => ({
        rankLabel: `${idx + 1}位`,
        name: entry.name || 'ゲスト',
        score: entry.score,
        isCurrent: idx === matchedIdx,
        isOutOfRank: false,
      }));

      if (top5.length > 5) {
        const sixth = top5[5];
        rows.push({
          rankLabel: '6位',
          name: sixth.name || 'ゲスト',
          score: sixth.score,
          isCurrent: false,
          isOutOfRank: false,
        });
      }
      return rows.slice(0, 6);
    }

    const insertIdx = baseTop5.findIndex(
      (item) =>
        this.currentEntry.score > item.score ||
        (this.currentEntry.score === item.score &&
          (this.currentEntry.maxCombo || 0) > (item.maxCombo || 0))
    );

    if (insertIdx !== -1) {
      const combined = [...baseTop5];
      combined.splice(insertIdx, 0, {
        ...this.currentEntry,
        isCurrent: true,
      });
      return combined.slice(0, 6).map((entry, idx) => ({
        rankLabel: `${idx + 1}位`,
        name: entry.name || 'ゲスト',
        score: entry.score,
        isCurrent: Boolean(entry.isCurrent),
        isOutOfRank: false,
      }));
    }

    const topFiveRows = baseTop5.map((entry, idx) => ({
      rankLabel: `${idx + 1}位`,
      name: entry.name || 'ゲスト',
      score: entry.score,
      isCurrent: false,
      isOutOfRank: false,
    }));

    topFiveRows.push({
      rankLabel: 'ランク外',
      name: this.currentEntry.name || 'ゲスト',
      score: this.currentEntry.score,
      isCurrent: true,
      isOutOfRank: true,
    });

    return topFiveRows;
  }

  update(dt) {
    this.snowfall.update(dt, 1);
  }

  onPointerDown(pos) {
    if (this.showActionButtons) {
      if (isPointInRect(pos, this.retryButton)) {
        this.app.changeScene(new PlayScene(this.app));
        return;
      }
      if (isPointInRect(pos, this.titleButton)) {
        this.app.changeScene(new TitleScene(this.app));
        return;
      }
    } else if (isPointInRect(pos, this.singleBackButton)) {
      this.app.changeScene(this.onReturn());
    }
  }

  draw(ctx) {
    drawWinterNightSky(ctx);
    drawWinterBackdropDetails(ctx);
    this.snowfall.draw(ctx);

    ctx.fillStyle = '#e0fbfc';
    ctx.fillRect(0, GROUND_Y, GAME_WIDTH, GAME_HEIGHT - GROUND_Y);

    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    ctx.fillStyle = '#ffd166';
    ctx.font = 'bold 32px sans-serif';
    ctx.fillText('ハイスコアランキング (TOP 5)', GAME_WIDTH / 2, 62);

    const panelX = 110;
    const panelY = 96;
    const panelW = 580;
    const panelH = 386;

    ctx.fillStyle = 'rgba(20, 33, 61, 0.9)';
    ctx.beginPath();
    ctx.roundRect(panelX, panelY, panelW, panelH, 16);
    ctx.fill();
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = 'rgba(255, 209, 102, 0.65)';
    ctx.stroke();

    if (this.isLoading) {
      ctx.fillStyle = '#e0fbfc';
      ctx.font = '20px sans-serif';
      ctx.fillText('ランキングを読み込み中...', GAME_WIDTH / 2, panelY + panelH / 2);
    } else if (this.displayRows.length === 0) {
      ctx.fillStyle = '#ced4da';
      ctx.font = '20px sans-serif';
      ctx.fillText('まだスコア記録がありません', GAME_WIDTH / 2, panelY + panelH / 2);
    } else {
      const rankColors = ['#ffd166', '#e0fbfc', '#f4a261', '#adb5bd', '#adb5bd'];

      this.displayRows.forEach((row, idx) => {
        const rowY = panelY + 34 + idx * 58;

        let bgColor = 'rgba(255, 255, 255, 0.07)';
        let borderColor = null;
        let rankTextColor = rankColors[idx] || '#adb5bd';
        let nameTextColor = '#ffd166';
        let scoreTextColor = '#ffffff';

        if (row.isCurrent && !row.isOutOfRank) {
          bgColor = 'rgba(6, 214, 160, 0.24)';
          borderColor = '#06d6a0';
          rankTextColor = '#06d6a0';
          nameTextColor = '#ffffff';
          scoreTextColor = '#06d6a0';
        } else if (row.isOutOfRank) {
          bgColor = 'rgba(239, 71, 111, 0.18)';
          borderColor = '#ef476f';
          rankTextColor = '#ff758f';
          nameTextColor = '#f8f9fa';
          scoreTextColor = '#ff758f';
        }

        ctx.fillStyle = bgColor;
        ctx.beginPath();
        ctx.roundRect(panelX + 22, rowY - 21, panelW - 44, 44, 10);
        ctx.fill();

        if (borderColor) {
          ctx.lineWidth = 2;
          ctx.strokeStyle = borderColor;
          ctx.stroke();
        }

        ctx.textAlign = 'left';
        ctx.fillStyle = rankTextColor;
        ctx.font = row.isOutOfRank ? 'bold 17px sans-serif' : 'bold 20px sans-serif';
        ctx.fillText(row.rankLabel, panelX + 36, rowY);

        ctx.fillStyle = nameTextColor;
        ctx.font = 'bold 19px sans-serif';
        ctx.fillText(row.name, panelX + 125, rowY, 240);

        ctx.textAlign = 'right';
        ctx.fillStyle = scoreTextColor;
        ctx.font = 'bold 20px sans-serif';
        ctx.fillText(`${row.score} pt`, panelX + panelW - 36, rowY);
      });
    }

    if (this.showActionButtons) {
      drawUiButton(ctx, this.retryButton, 'もう一度遊ぶ', '#06d6a0', '#0b132b', 19, 10);
      drawUiButton(ctx, this.titleButton, 'タイトルへ', '#e0fbfc', '#0b132b', 19, 10);
    } else {
      drawUiButton(ctx, this.singleBackButton, this.returnLabel, '#ffd166', '#0b132b', 19, 12);
    }

    ctx.restore();
  }
}

// ==========================================
// 8. アプリ全体管理・DOMイベント接続
// ==========================================
class GameApp {
  constructor(canvas, imageConfig = IMAGE_CONFIG) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.logicalWidth = GAME_WIDTH;
    this.logicalHeight = GAME_HEIGHT;
    this.canvas.width = this.logicalWidth;
    this.canvas.height = this.logicalHeight;

    this.imageConfig = imageConfig;
    this.images = new ImageLoader(this.imageConfig);
    this.sfx = new SoundEffects();

    this.isRunning = false;
    this.lastTime = 0;
    this.currentScene = null;

    this.uiBoost = 1;
    this.loop = this.loop.bind(this);
    this.syncCanvasResolution = this.syncCanvasResolution.bind(this);
    this.syncGuideLinkOverlay = this.syncGuideLinkOverlay.bind(this);
    this.bindPointerEvents();
    this.bindResizeEvents();
  }

  syncGuideLinkOverlay() {
    const link = document.getElementById('guide-link-overlay');
    if (!link) return;

    const overlayEl = document.getElementById('game-overlay');
    const isOverlayOpen = overlayEl ? !overlayEl.classList.contains('hidden') : true;
    const isTitle = this.currentScene instanceof TitleScene && !this.currentScene.isHowToOpen;

    if (!this.isRunning || !isOverlayOpen || !isTitle) {
      link.classList.add('hidden');
      return;
    }

    const canvasRect = this.canvas.getBoundingClientRect();
    const wrapper = document.getElementById('canvas-wrapper');
    const wrapperRect = wrapper?.getBoundingClientRect();
    if (!canvasRect.width || !canvasRect.height || !wrapperRect) return;

    const scale = canvasRect.width / this.logicalWidth;
    const centerX = (canvasRect.left - wrapperRect.left) + canvasRect.width * 0.5;
    const centerY = (canvasRect.top - wrapperRect.top) + 528 * scale;

    link.classList.remove('hidden');
    link.style.left = `${centerX}px`;
    link.style.top = `${centerY}px`;
    link.style.fontSize = `${Math.max(10, 17 * scale)}px`;
    link.style.padding = `${Math.max(3, 8 * scale)}px ${Math.max(10, 22 * scale)}px`;
    link.style.borderRadius = `${Math.max(6, 10 * scale)}px`;
  }

  syncCanvasResolution() {
    const rect = this.canvas.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 3);

    const displayW = rect.width > 0 ? rect.width : this.logicalWidth;
    const displayH = rect.height > 0 ? rect.height : this.logicalHeight;

    const displayScale = displayW / this.logicalWidth;
    this.uiBoost = Math.min(1.4, Math.max(1, 0.66 / displayScale));

    const targetW = Math.max(this.logicalWidth, Math.round(displayW * dpr));
    const targetH = Math.max(this.logicalHeight, Math.round(displayH * dpr));

    if (this.canvas.width !== targetW || this.canvas.height !== targetH) {
      this.canvas.width = targetW;
      this.canvas.height = targetH;
    }

    const scaleX = this.canvas.width / this.logicalWidth;
    const scaleY = this.canvas.height / this.logicalHeight;
    this.ctx.setTransform(scaleX, 0, 0, scaleY, 0, 0);

    this.syncGuideLinkOverlay();
  }

  bindResizeEvents() {
    window.addEventListener('resize', this.syncCanvasResolution);
    document.addEventListener('fullscreenchange', () => {
      requestAnimationFrame(() => {
        requestAnimationFrame(this.syncCanvasResolution);
      });
    });
  }

  async init() {
    await this.images.loadAll();
    this.applyHitboxesToCurrentScene();
    this.changeScene(new TitleScene(this));
  }

  applyHitboxesToCurrentScene() {
    const scene = this.currentScene;
    if (!scene) return;
    scene.houses?.forEach((h) => h.applyImageHitbox(this.images));
    scene.items?.forEach((item) => item.applyImageHitbox(this.images));
  }

  changeScene(nextScene) {
    this.currentScene?.exit?.();
    this.currentScene = nextScene;
    this.currentScene?.enter?.();
    this.applyHitboxesToCurrentScene();
    this.syncGuideLinkOverlay();
  }

  start() {
    this.sfx.unlock();
    if (this.isRunning) {
      this.syncCanvasResolution();
      return;
    }
    if (!this.currentScene) {
      this.changeScene(new TitleScene(this));
    }
    this.syncCanvasResolution();
    this.isRunning = true;
    this.lastTime = performance.now();
    requestAnimationFrame(this.loop);
  }

  stop() {
    this.isRunning = false;
    this.syncGuideLinkOverlay();
  }

  resetToTitle() {
    this.stop();
    this.sfx.suspend();
    this.changeScene(new TitleScene(this));
  }

  loop(timestamp) {
    if (!this.isRunning) return;
    const rawDt = (timestamp - this.lastTime) / 1000;
    const dt = Math.min(Math.max(rawDt, 0), MAX_DT);
    this.lastTime = timestamp;

    this.syncCanvasResolution();
    this.currentScene?.update(dt);
    this.currentScene?.draw(this.ctx, this.images);

    requestAnimationFrame(this.loop);
  }

  bindPointerEvents() {
    this.canvas.addEventListener('pointerdown', (e) => {
      if (!this.isRunning) return;
      this.sfx.unlock();
      const pos = getCanvasPos(e.clientX, e.clientY, this.canvas);
      this.currentScene?.onPointerDown?.(pos, e);
    });

    this.canvas.addEventListener('pointermove', (e) => {
      if (!this.isRunning) return;
      const pos = getCanvasPos(e.clientX, e.clientY, this.canvas);
      this.currentScene?.onPointerMove?.(pos, e);
    });

    const handleUp = (e) => {
      if (!this.isRunning) return;
      const pos = getCanvasPos(e.clientX, e.clientY, this.canvas);
      this.currentScene?.onPointerUp?.(pos, e);
    };

    this.canvas.addEventListener('pointerup', handleUp);
    this.canvas.addEventListener('pointercancel', handleUp);

    document.addEventListener('fullscreenchange', () => {
      if (this.currentScene instanceof PlayScene) {
        this.currentScene.releaseDrag(this.canvas);
        this.currentScene.houses?.forEach((h) => (h.isHighlighted = false));
      }
    });
  }
}

// ==========================================
// 9. 起動処理
// ==========================================
const openBtn = document.getElementById('open-game-btn');
const closeBtn = document.getElementById('close-btn') || document.getElementById('close-game-btn');
const fullscreenBtn = document.getElementById('fullscreen-btn');
const overlay = document.getElementById('game-overlay');
const gameContainer = document.getElementById('game-container');
const canvas = document.getElementById('game-canvas');

function updateFullscreenButtonIcon() {
  if (!fullscreenBtn) return;
  const isFs = Boolean(document.fullscreenElement);
  fullscreenBtn.textContent = isFs ? '🗗' : '⛶';
  fullscreenBtn.title = isFs ? 'フルスクリーン解除' : 'フルスクリーン';
  fullscreenBtn.setAttribute('aria-label', isFs ? 'フルスクリーン解除' : 'フルスクリーン');
}

if (closeBtn) {
  closeBtn.textContent = '✕';
  closeBtn.title = '閉じる';
  closeBtn.setAttribute('aria-label', '閉じる');
}
updateFullscreenButtonIcon();

const gameApp = new GameApp(canvas, IMAGE_CONFIG);
gameApp.init();

openBtn?.addEventListener('click', () => {
  overlay?.classList.remove('hidden');
  gameApp.start();
  gameApp.syncGuideLinkOverlay();
});

closeBtn?.addEventListener('click', () => {
  gameApp.resetToTitle();
  if (document.fullscreenElement) {
    document.exitFullscreen().catch((err) => console.error(err));
  }
  overlay?.classList.add('hidden');
  document.getElementById('guide-link-overlay')?.classList.add('hidden');
});

if (fullscreenBtn && !(document.fullscreenEnabled && gameContainer?.requestFullscreen)) {
  fullscreenBtn.hidden = true;
}

fullscreenBtn?.addEventListener('click', async () => {
  try {
    if (!document.fullscreenElement) {
      await gameContainer?.requestFullscreen?.();
    } else {
      await document.exitFullscreen?.();
    }
  } catch (err) {
    console.error(err);
  }
});

document.addEventListener('fullscreenchange', updateFullscreenButtonIcon);
