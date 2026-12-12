// Движение на сайте: появление блоков при прокрутке и «набегающие» числа.
// Правило видимости: скрытое состояние (класс rv) ставит только этот скрипт. Если он не загрузился, нет
// IntersectionObserver или включено «уменьшить движение» (prefers-reduced-motion), ничего не прячется
// и всё видно сразу. Сами стили движения — в css/motion.css.
(function () {
  'use strict';

  const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches || !('IntersectionObserver' in window);
  const MAX_DELAY = 600; // мс: самый последний блок в группе ждёт не дольше

  let io = null;
  if (!still) {
    io = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        io.unobserve(entry.target);
        entry.target.classList.add('in');
        scheduleCleanup(entry.target);
      }
    }, { threshold: 0.12, rootMargin: '0px 0px -6% 0px' });
    // перед печатью показываем всё
    window.addEventListener('beforeprint', () => document.querySelectorAll('.rv:not(.in)').forEach((el) => el.classList.add('in')));
  }

  // После появления класс rv снимается: у элемента не остаётся ни задержек, ни подмены переходов (наведение, фильтр, фокус)
  function scheduleCleanup(el) {
    const delay = parseFloat(el.style.getPropertyValue('--d')) || 0;
    setTimeout(() => {
      el.classList.remove('rv', 'in');
      el.style.removeProperty('--d');
    }, delay + 1700);
  }

  // Motion.reveal(цель, { stagger, variant }): цель — селектор, элемент или список. stagger — шаг задержки в мс между
  // соседями одного родителя; variant: 'line' (линейка вырастает), 'curtain' (фото открывается шторкой).
  function reveal(target, opts) {
    if (!io) return;
    const { stagger = 90, variant = '' } = opts || {};
    const list = typeof target === 'string' ? document.querySelectorAll(target) : target.nodeType ? [target] : target;
    const order = new Map();
    for (const el of list) {
      if (el.classList.contains('rv')) continue;
      const i = order.get(el.parentElement) || 0;
      order.set(el.parentElement, i + 1);
      el.classList.add('rv');
      if (variant) el.dataset.reveal = variant;
      el.style.setProperty('--d', `${Math.min(i * stagger, MAX_DELAY)}ms`);
      io.observe(el);
    }
  }

  // Motion.countUp(элемент, текст, { delay }): числа в тексте набегают от нуля; запятая, знаки после неё и всё остальное
  // («54–126 м²», «3,00 м») сохраняются. Без движения — сразу итоговый текст.
  function countUp(el, text, opts) {
    el.textContent = text;
    if (still) return;
    const { delay = 0, duration = 1400 } = opts || {};
    const parts = text.split(/(\d+(?:[.,]\d+)?)/); // числа стоят на нечётных местах
    if (parts.length < 3) return;
    const nums = [];
    for (let i = 1; i < parts.length; i += 2) {
      const sep = parts[i].includes(',') ? ',' : '.';
      const decimals = parts[i].includes(sep) ? parts[i].split(sep)[1].length : 0;
      nums.push({ index: i, value: parseFloat(parts[i].replace(',', '.')), decimals, sep });
    }
    const paint = (p) => {
      const eased = 1 - Math.pow(1 - p, 3);
      const out = parts.slice();
      for (const n of nums) out[n.index] = (n.value * eased).toFixed(n.decimals).replace('.', n.sep);
      el.textContent = out.join('');
    };
    const start = performance.now() + delay;
    const frame = (now) => {
      const p = Math.min(1, Math.max(0, (now - start) / duration));
      paint(p);
      if (p < 1) requestAnimationFrame(frame);
    };
    paint(0); // до начала — нули, без вспышки итогового числа
    requestAnimationFrame(frame);
  }

  window.Motion = { reveal, countUp, still };

  // ---------- Что появляется само ----------
  function auto() {
    // главная
    reveal('.rule', { variant: 'line' });
    reveal('.side > *', { stagger: 100 });
    reveal('.flatCard', { stagger: 120 });
    reveal('.aboutPhoto', { variant: 'curtain' });
    reveal('.aboutText > :not(.rule)', { stagger: 110 });
    reveal('.tile', { stagger: 120, variant: 'curtain' });
    reveal('.note');
    reveal('.visitForm > *', { stagger: 80 });
    // остальные страницы: панели слева по очереди, потом сцена или схема
    reveal('.panel > .card', { stagger: 110 });
    reveal('.layout .stage > .views, .layout .stage > .floorPlan, .layout .stage > .stageBar, .layout .stage > .lobbyCard', { stagger: 120 });
    reveal('.bookingsPage > .card');
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', auto);
  else auto();
})();
