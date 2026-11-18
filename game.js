const openBtn = document.getElementById('open-game-btn');
const closeBtn = document.getElementById('close-game-btn');
const fullscreenBtn = document.getElementById('fullscreen-btn');
const overlay = document.getElementById('game-overlay');
const gameContainer = document.getElementById('game-container');
const canvas = document.getElementById('game-canvas');
const ctx = canvas.getContext('2d');

// 論理解像度（固定）
const GAME_WIDTH = 800;
const GAME_HEIGHT = 600;

let isRunning = false;
let lastTime = 0;

// 仮のテスト用データ（家3軒）
const houses = [
  { x: 150, y: 480, width: 120, height: 100, chimneyX: 210, chimneyY: 460 },
  { x: 340, y: 480, width: 120, height: 100, chimneyX: 400, chimneyY: 460 },
  { x: 530, y: 480, width: 120, height: 100, chimneyX: 590, chimneyY: 460 },
];

// 1. モーダル開閉と最大化処理
openBtn.addEventListener('click', () => {
  overlay.classList.remove('hidden');
  startGame();
});

closeBtn.addEventListener('click', () => {
  stopGame();
  if (document.fullscreenElement) {
    document.exitFullscreen();
  }
  overlay.classList.add('hidden');
});

fullscreenBtn.addEventListener('click', () => {
  if (!document.fullscreenElement) {
    gameContainer.requestFullscreen().catch(err => console.error(err));
  } else {
    document.exitFullscreen();
  }
});

// 2. マウス・タッチ座標を800x600のCanvas座標へ変換する関数（重要）
function getCanvasPos(clientX, clientY) {
  const rect = canvas.getBoundingClientRect();
  const scaleX = GAME_WIDTH / rect.width;
  const scaleY = GAME_HEIGHT / rect.height;
  return {
    x: (clientX - rect.left) * scaleX,
    y: (clientY - rect.top) * scaleY
  };
}

// 3. ゲームループ制御
function startGame() {
  if (isRunning) return;
  isRunning = true;
  lastTime = performance.now();
  requestAnimationFrame(gameLoop);
}

function stopGame() {
  isRunning = false;
}

function gameLoop(timestamp) {
  if (!isRunning) return;
  const dt = (timestamp - lastTime) / 1000; // 経過時間（秒）
  lastTime = timestamp;

  update(dt);
  draw();

  requestAnimationFrame(gameLoop);
}

// 更新処理（ここに落下やタイマー処理を書いていく）
function update(dt) {
  // テスト用ロジックを今後追加
}

// 描画処理
function draw() {
  // 背景（夜空）
  ctx.fillStyle = '#0b132b';
  ctx.fillRect(0, 0, GAME_WIDTH, GAME_HEIGHT);

  // 地面
  ctx.fillStyle = '#e0fbfc';
  ctx.fillRect(0, 570, GAME_WIDTH, 30);

  // 仮の家と煙突を描画
  houses.forEach(house => {
    // 家本体
    ctx.fillStyle = '#c0392b';
    ctx.fillRect(house.x, house.y, house.width, house.height);
    // 煙突（判定の中心）
    ctx.fillStyle = '#7f8c8d';
    ctx.fillRect(house.chimneyX - 15, house.chimneyY, 30, 20);
  });
}

//プレゼント
class Present{

}