// ==========================================
// 1. 定数・難易度設定・ユーティリティ
// ==========================================
const GAME_WIDTH = 800;
const GAME_HEIGHT = 600;
const MAX_DT = 0.05;

const DIFFICULTY_CONFIG = {
  // 1個固定・進行とともに間隔を短縮して頻度を上げる
  spawnCount: 1,
  baseSpawnInterval: 1.65,
  minSpawnInterval: 0.6,
  spawnIntervalStep: 0.1,

  // 落下スピードは控えめにして操作時間を確保
  baseFallSpeed: 75,
  maxFallSpeed: 120,
  fallSpeedStep: 5,

  // 落下時間が延びる分、家の制限時間も余裕を持たせる
  baseSleepGauge: 22,
  minSleepGauge: 16,
  sleepGaugeStep: 0.5,
  sleepGaugePerRequestBonus: 3.0, // 要望が1つ増えるごとの猶予ボーナス（秒）

  baseTrashRate: 0.12,
  maxTrashRate: 0.22,
  trashRateStep: 0.015,

  baseTrashAimRate: 0.25,
  maxTrashAimRate: 0.5,
  trashAimRateStep: 0.03,

  // 特別アイテムは控えめに
  specialRate: 0.08,

  // 連続出現制限の設定
  maxConsecutiveTrash: 1,    // ゴミの連続許容数（1 = 連続なし / 2 = 2連まで）
  minItemsBetweenSpecial: 4, // スペシャルアイテムが出たあと、次に抽選解禁するまでの生成数
};

const PRESENT_TYPES = [
  { kind: 'bear', label: 'クマ', color: '#e63946' },
  { kind: 'book', label: 'ホン', color: '#2a9d8f' },
  { kind: 'block', label: 'ツミキ', color: '#457b9d' },
  { kind: 'doll', label: 'ニンギョウ', color: '#e76f51' },
];

const SPECIAL_TYPES = [
  { kind: 'clock', label: '時計', color: '#ffb703' },
  { kind: 'star', label: '流星', color: '#8ecae6' },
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

// ==========================================
// 2. 画像設定・ImageLoaderクラス
// ==========================================
const IMAGE_CONFIG = {
  santa_sleigh: {
    src: '',
    width: 110,
    height: 56,
    flipX: false,
    flipY: false,
  },
  house: {
    src: '',
    width: 140,
    height: 119,
    flipX: false,
    flipY: false,
  },
  item_bear: {
    src: '',
    width: 56,
    height: 56,
    flipX: false,
    flipY: false,
  },
  item_book: {
    src: '',
    width: 56,
    height: 56,
    flipX: false,
    flipY: false,
  },
  item_block: {
    src: '',
    width: 56,
    height: 56,
    flipX: false,
    flipY: false,
  },
  item_doll: {
    src: '',
    width: 56,
    height: 56,
    flipX: false,
    flipY: false,
  },
  item_trash: {
    src: '',
    width: 52,
    height: 52,
    flipX: false,
    flipY: false,
  },
  item_clock: {
    src: '',
    width: 52,
    height: 52,
    flipX: false,
    flipY: false,
  },
  item_star: {
    src: '',
    width: 52,
    height: 52,
    flipX: false,
    flipY: false,
  },
};

class ImageLoader {
  constructor(config = IMAGE_CONFIG) {
    this.config = config;
    this.images = new Map();
  }

  async loadAll(config = this.config) {
    this.config = config;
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

  draw(ctx, key, x, y, options = {}) {
    const img = this.get(key);
    const cfg = this.config[key];
    if (!img) return false;

    const width = options.width ?? cfg?.width ?? img.naturalWidth;
    const height = options.height ?? cfg?.height ?? img.naturalHeight;
    const baseFlipX = cfg?.flipX ? -1 : 1;
    const baseFlipY = cfg?.flipY ? -1 : 1;
    const extraFlipX = options.flipX ? -1 : 1;
    const extraFlipY = options.flipY ? -1 : 1;

    ctx.save();
    ctx.translate(x, y);
    ctx.scale(baseFlipX * extraFlipX, baseFlipY * extraFlipY);
    ctx.drawImage(img, -width / 2, -height / 2, width, height);
    ctx.restore();

    return true;
  }
}

// ==========================================
// 3. 演出エフェクト（パーティクル＆フローティング文字）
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

  draw(ctx) {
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
      ctx.font = 'bold 18px sans-serif';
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
    this.radius = radius;
    this.vy = vy;
    this.isDraggable = isDraggable;

    this.isDragging = false;
    this.isActive = true;
    this.rotation = 0;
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
    const maxY = GAME_HEIGHT - this.radius;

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

  isOutOfBottom(logicalHeight = GAME_HEIGHT) {
    return this.y - this.radius > logicalHeight;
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
      label: 'ゴミ',
      color: '#6c757d',
      isDraggable: true,
    });
    this.type = 'trash';
    this.targetsChimney = targetsChimney;
  }

  onReachBottom(scene) {
    this.isActive = false;
  }
}

class SpecialItem extends FallingItem {
  constructor({ onActivate = null, ...rest }) {
    super({ ...rest, isDraggable: false });
    this.type = 'special';
    this.onActivate = onActivate;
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
    ctx.strokeStyle = '#fff3b0';
    ctx.stroke();

    ctx.fillStyle = '#0b132b';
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

    this.chimneyX = x + chimneyOffsetX;
    this.chimneyY = y - 16;
    this.chimneyMouthRadius = 22;
    this.assistRadius = 62;

    this.isHighlighted = false;
    this.requests = [];
    this.maxSleepGauge = DIFFICULTY_CONFIG.baseSleepGauge;
    this.sleepGauge = DIFFICULTY_CONFIG.baseSleepGauge;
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
    this.y = 66;
    this.vx = 165;
    this.spawnTimer = 0.6;
    this.timeScale = 1.0;

    // 偏り・連番防止用の履歴カウンタ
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

    // 煙突までの落下目安時間（y=86 付近から y=459 付近まで約373px）
    const fallDistance = 373;
    const fallSpeed = Math.max(30, difficulty.fallSpeed * (this.timeScale || 1));
    const estimatedFallTime = fallDistance / fallSpeed;

    // 1. 家ごとの要望を「緊急度」付きで収集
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

    // 2. すでに落下中のプレゼント数を種類ごとにカウント
    const fallingCounts = {};
    for (const item of activeItems) {
      if (item instanceof Present && item.isActive) {
        fallingCounts[item.kind] = (fallingCounts[item.kind] || 0) + 1;
      }
    }

    // 3. 落下中でカバーできていない不足要望を抽出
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

    // 4. スペシャルアイテム・ゴミの抽選（緊急要望なし＆履歴制限を満たす場合のみ）
    const hasUrgentNeed = neededUrgentKinds.length > 0;
    const roll = Math.random();

    const maxTrashStreak = difficulty.maxConsecutiveTrash ?? 1;
    const canSpawnTrash = !hasUrgentNeed && this.consecutiveTrash < maxTrashStreak;

    const minSpecialGap = difficulty.minItemsBetweenSpecial ?? 5;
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

    // 5. プレゼント抽選（緊急不足 ＞ 通常不足 ＞ フォールバック）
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
      flipX: this.vx < 0,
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
// 7. シーンクラス群（開始 / メイン / リザルト）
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
    this.startButton = { x: 290, y: 390, width: 220, height: 64 };
  }

  onPointerDown(pos) {
    const b = this.startButton;
    if (pos.x >= b.x && pos.x <= b.x + b.width && pos.y >= b.y && pos.y <= b.y + b.height) {
      this.app.changeScene(new PlayScene(this.app));
    }
  }

  draw(ctx) {
    ctx.fillStyle = '#0b132b';
    ctx.fillRect(0, 0, GAME_WIDTH, GAME_HEIGHT);

    ctx.fillStyle = '#ffd166';
    ctx.font = 'bold 40px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('サンタの要望デリバリー', GAME_WIDTH / 2, 165);

    ctx.fillStyle = '#e0fbfc';
    ctx.font = '16px sans-serif';
    ctx.fillText('プレゼントをドラッグして家の煙突へ届けよう！', GAME_WIDTH / 2, 235);
    ctx.fillText('ゴミは煙突に入れず下へスルー／時計・流星はタップで発動', GAME_WIDTH / 2, 265);

    const b = this.startButton;
    ctx.fillStyle = '#06d6a0';
    ctx.beginPath();
    ctx.roundRect(b.x, b.y, b.width, b.height, 12);
    ctx.fill();

    ctx.fillStyle = '#0b132b';
    ctx.font = 'bold 24px sans-serif';
    ctx.fillText('ゲームスタート', b.x + b.width / 2, b.y + b.height / 2);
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
    this.items = [];
    this.draggedItem = null;
    this.activePointerId = null;

    this.houses.forEach((h) => h.rollRequests(1, DIFFICULTY_CONFIG.baseSleepGauge));
  }

  exit() {
    this.releaseDrag(this.app.canvas);
  }

  getDifficultyParams() {
    const level = Math.floor(this.elapsedTime / 15) + Math.floor(this.score / 1500);
    const requestSetCount = level >= 8 ? 3 : level >= 5 ? 2 : 1;
    const extraGauge = (requestSetCount - 1) * DIFFICULTY_CONFIG.sleepGaugePerRequestBonus;

    const baseGauge = Math.max(
      DIFFICULTY_CONFIG.minSleepGauge,
      DIFFICULTY_CONFIG.baseSleepGauge - level * DIFFICULTY_CONFIG.sleepGaugeStep
    );

    return {
      spawnInterval: Math.max(
        DIFFICULTY_CONFIG.minSpawnInterval,
        DIFFICULTY_CONFIG.baseSpawnInterval - level * DIFFICULTY_CONFIG.spawnIntervalStep
      ),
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
  }

  onPresentMissed(present) {
    this.applyPenalty(present.x, GAME_HEIGHT - 40, '落下ミス! -3秒');
  }

  activateSpecial(item) {
    if (item.kind === 'clock') {
      this.timeLeft = Math.min(99, this.timeLeft + 5);
      this.effects.spawnBurst(item.x, item.y, '#ffb703', 16);
      this.effects.spawnText(item.x, item.y, '+5秒!', '#ffb703');
    } else if (item.kind === 'star') {
      this.slowTimer = 5.0;
      this.timeScale = 0.45;
      this.effects.spawnBurst(item.x, item.y, '#8ecae6', 18);
      this.effects.spawnText(item.x, item.y, 'スロー発動!', '#8ecae6');
    }
  }

  handleDelivery(present, house) {
    const result = house.acceptPresent(present);
    present.isActive = false;

    if (!result.matched) {
      this.applyPenalty(house.chimneyX, house.chimneyY, '誤配達! -3秒');
      return;
    }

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
    for (let i = this.items.length - 1; i >= 0; i--) {
      const item = this.items[i];
      if (!item.isActive) continue;

      if (item.containsPoint(pos.x, pos.y)) {
        if (item instanceof SpecialItem) {
          item.activate(this);
        } else if (item.isDraggable) {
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
        this.applyPenalty(targetHouse.chimneyX, targetHouse.chimneyY, 'ゴミ投入! -3秒');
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
      this.app.changeScene(new ResultScene(this.app, this.score, this.maxCombo));
      return;
    }

    const difficulty = this.getDifficultyParams();

    this.sleigh.update(dt, this.timeScale, difficulty, this.houses, this.items, (newItem) => {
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

      if (item instanceof TrashItem && !item.isDragging) {
        const hitHouse = this.houses.find((h) => h.isInsideChimneyMouth(item));
        if (hitHouse) {
          item.isActive = false;
          this.applyPenalty(hitHouse.chimneyX, hitHouse.chimneyY, 'ゴミ侵入! -3秒');
          continue;
        }
      }

      if (item.isOutOfBottom(GAME_HEIGHT)) {
        item.onReachBottom(this);
      }
    }

    this.items = this.items.filter((item) => item.isActive);
    this.effects.update(dt);
  }

  draw(ctx, images) {
    ctx.fillStyle = '#0b132b';
    ctx.fillRect(0, 0, GAME_WIDTH, GAME_HEIGHT);

    if (this.slowTimer > 0) {
      ctx.save();
      ctx.strokeStyle = 'rgba(142, 202, 230, 0.55)';
      ctx.lineWidth = 10;
      ctx.strokeRect(5, 5, GAME_WIDTH - 10, GAME_HEIGHT - 10);
      ctx.restore();
    }

    ctx.fillStyle = '#e0fbfc';
    ctx.fillRect(0, 570, GAME_WIDTH, 30);

    this.houses.forEach((house) => house.draw(ctx, images));
    this.sleigh.draw(ctx, images);

    for (const item of this.items) {
      if (!item.isDragging) item.draw(ctx, images);
    }
    if (this.draggedItem && this.draggedItem.isActive) {
      this.draggedItem.draw(ctx, images);
    }

    this.effects.draw(ctx);
    this.drawHud(ctx);
  }

  drawHud(ctx) {
    ctx.save();
    ctx.fillStyle = 'rgba(11, 19, 43, 0.72)';
    ctx.fillRect(0, 0, GAME_WIDTH, 42);

    ctx.font = 'bold 18px sans-serif';
    ctx.textBaseline = 'middle';

    ctx.textAlign = 'left';
    ctx.fillStyle = this.timeLeft <= 10 ? '#ef476f' : '#ffffff';
    ctx.fillText(`残り時間: ${Math.ceil(this.timeLeft)}秒`, 18, 21);

    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffd166';
    ctx.fillText(`SCORE: ${this.score}`, GAME_WIDTH / 2, 21);

    ctx.textAlign = 'right';
    ctx.fillStyle = '#06d6a0';
    ctx.fillText(`COMBO: ${this.combo} (x${this.multiplier.toFixed(2)})`, GAME_WIDTH - 18, 21);
    ctx.restore();
  }
}

class ResultScene extends Scene {
  constructor(app, score = 0, maxCombo = 0) {
    super(app);
    this.score = score;
    this.maxCombo = maxCombo;
    this.retryButton = { x: 170, y: 390, width: 200, height: 60 };
    this.titleButton = { x: 430, y: 390, width: 200, height: 60 };
  }

  onPointerDown(pos) {
    const r = this.retryButton;
    if (pos.x >= r.x && pos.x <= r.x + r.width && pos.y >= r.y && pos.y <= r.y + r.height) {
      this.app.changeScene(new PlayScene(this.app));
      return;
    }

    const t = this.titleButton;
    if (pos.x >= t.x && pos.x <= t.x + t.width && pos.y >= t.y && pos.y <= t.y + t.height) {
      this.app.changeScene(new TitleScene(this.app));
    }
  }

  draw(ctx) {
    ctx.fillStyle = '#1d3557';
    ctx.fillRect(0, 0, GAME_WIDTH, GAME_HEIGHT);

    ctx.fillStyle = '#ffd166';
    ctx.font = 'bold 38px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('タイムアップ！', GAME_WIDTH / 2, 145);

    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 28px sans-serif';
    ctx.fillText(`最終スコア: ${this.score}`, GAME_WIDTH / 2, 235);

    ctx.fillStyle = '#06d6a0';
    ctx.font = '22px sans-serif';
    ctx.fillText(`最大コンボ: ${this.maxCombo}`, GAME_WIDTH / 2, 285);

    const r = this.retryButton;
    ctx.fillStyle = '#06d6a0';
    ctx.beginPath();
    ctx.roundRect(r.x, r.y, r.width, r.height, 10);
    ctx.fill();
    ctx.fillStyle = '#0b132b';
    ctx.font = 'bold 20px sans-serif';
    ctx.fillText('もう一度遊ぶ', r.x + r.width / 2, r.y + r.height / 2);

    const t = this.titleButton;
    ctx.fillStyle = '#e0fbfc';
    ctx.beginPath();
    ctx.roundRect(t.x, t.y, t.width, t.height, 10);
    ctx.fill();
    ctx.fillStyle = '#0b132b';
    ctx.fillText('タイトルへ', t.x + t.width / 2, t.y + t.height / 2);
  }
}

// ==========================================
// 8. アプリ全体管理・DOMイベント接続
// ==========================================
class GameApp {
  constructor(canvas, imageConfig = IMAGE_CONFIG) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.canvas.width = GAME_WIDTH;
    this.canvas.height = GAME_HEIGHT;

    this.imageConfig = imageConfig;
    this.images = new ImageLoader(this.imageConfig);

    this.isRunning = false;
    this.lastTime = 0;
    this.currentScene = null;

    this.loop = this.loop.bind(this);
    this.bindPointerEvents();
  }

  async init() {
    await this.images.loadAll();
    this.changeScene(new TitleScene(this));
  }

  changeScene(nextScene) {
    this.currentScene?.exit?.();
    this.currentScene = nextScene;
    this.currentScene?.enter?.();
  }

  start() {
    if (this.isRunning) return;
    if (!this.currentScene) {
      this.changeScene(new TitleScene(this));
    }
    this.isRunning = true;
    this.lastTime = performance.now();
    requestAnimationFrame(this.loop);
  }

  stop() {
    this.isRunning = false;
  }

  resetToTitle() {
    this.stop();
    this.changeScene(new TitleScene(this));
  }

  loop(timestamp) {
    if (!this.isRunning) return;
    const rawDt = (timestamp - this.lastTime) / 1000;
    const dt = Math.min(Math.max(rawDt, 0), MAX_DT);
    this.lastTime = timestamp;

    this.currentScene?.update(dt);
    this.currentScene?.draw(this.ctx, this.images);

    requestAnimationFrame(this.loop);
  }

  bindPointerEvents() {
    this.canvas.addEventListener('pointerdown', (e) => {
      if (!this.isRunning) return;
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
const closeBtn = document.getElementById('close-game-btn');
const fullscreenBtn = document.getElementById('fullscreen-btn');
const overlay = document.getElementById('game-overlay');
const gameContainer = document.getElementById('game-container');
const canvas = document.getElementById('game-canvas');

const gameApp = new GameApp(canvas, IMAGE_CONFIG);
gameApp.init();

openBtn.addEventListener('click', () => {
  overlay.classList.remove('hidden');
  gameApp.start();
});

closeBtn.addEventListener('click', () => {
  gameApp.resetToTitle();
  if (document.fullscreenElement) {
    document.exitFullscreen();
  }
  overlay.classList.add('hidden');
});

fullscreenBtn.addEventListener('click', () => {
  if (!document.fullscreenElement) {
    gameContainer.requestFullscreen().catch((err) => console.error(err));
  } else {
    document.exitFullscreen();
  }
});