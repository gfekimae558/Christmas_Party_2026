// スマホ用ヘッダーメニューの開閉
(() => {
  const btn = document.getElementById('nav-toggle');
  const nav = document.getElementById('header-nav');
  if (!btn || !nav) return;

  const mq = matchMedia('(max-width: 600px)');   // CSSの @media と同じ幅

  function setOpen(open) {
    nav.classList.toggle('is-open', open);
    btn.setAttribute('aria-expanded', String(open));
    btn.setAttribute('aria-label', open ? 'メニューを閉じる' : 'メニューを開く');
  }
  const isOpen = () => btn.getAttribute('aria-expanded') === 'true';

  // ボタンで開閉
  btn.addEventListener('click', () => setOpen(!isOpen()));

  // メニュー内のリンクを押したら閉じる（ページ内移動のため）
  nav.addEventListener('click', e => {
    if (e.target.closest('a')) setOpen(false);
  });

  // メニューの外を押したら閉じる
  document.addEventListener('click', e => {
    if (isOpen() && !nav.contains(e.target) && !btn.contains(e.target)) setOpen(false);
  });

  // Escキーで閉じて、フォーカスをボタンへ戻す
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape' && isOpen()) {
      setOpen(false);
      btn.focus();
    }
  });

  // 画面幅がPC側に戻ったら状態をリセット
  mq.addEventListener('change', () => setOpen(false));
})();
