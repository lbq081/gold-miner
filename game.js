/* ============================================================
   黄金矿工 · Gold Miner
   Canvas 2D 游戏主逻辑
   ============================================================ */
(function () {
  'use strict';

  // ---------------- 常量 ----------------
  const W = 960;
  const H = 600;

  const SURFACE_Y = 186;              // 地表线
  const PIVOT = { x: W / 2, y: 170 }; // 绳子的起点（绞盘）
  const REST_LEN = 56;                // 待机时绳子长度
  const SWING_AMP = 1.22;             // 摆动幅度（弧度）
  const SWING_SPEED = 1.9;            // 摆动角速度
  const SHOOT_SPEED = 790;            // 出钩速度
  const BASE_RETRACT = 990;           // 空钩收回速度
  const MAX_LEN = 700;                // 绳子最大长度
  const LEVEL_TIME = 60;              // 每关时间
  const TARGET_BASE = 650;            // 第一关目标

  const ITEM_DEFS = {
    goldS:   { kind: 'gold',    r: 17, value: 50,  weight: 1.0, label: '小金块' },
    goldM:   { kind: 'gold',    r: 23, value: 120, weight: 1.9, label: '金块' },
    goldL:   { kind: 'gold',    r: 31, value: 280, weight: 3.4, label: '大金块' },
    diamond: { kind: 'diamond', r: 18, value: 600, weight: 0.8, label: '钻石' },
    rockS:   { kind: 'rock',    r: 21, value: 11,  weight: 2.6, label: '小石头' },
    rockL:   { kind: 'rock',    r: 31, value: 20,  weight: 4.2, label: '大石头' },
    bag:     { kind: 'bag',     r: 18, value: 0,   weight: 0.9, label: '神秘布袋' },
    dyn:     { kind: 'dyn',     r: 16, value: 0,   weight: 0.7, label: '炸药' }
  };

  // ---------------- 工具函数 ----------------
  function mulberry32(a) {
    return function () {
      a |= 0;
      a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function makeBlob(r, rand, count, wobble) {
    const pts = [];
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2;
      const rr = r * (1 + (rand() * 2 - 1) * wobble);
      pts.push({ x: Math.cos(a) * rr, y: Math.sin(a) * rr * 0.92 });
    }
    return pts;
  }

  function circlePath(c, x, y, r) {
    c.beginPath();
    c.arc(x, y, r, 0, Math.PI * 2);
  }

  function roundRectPath(c, x, y, w, h, r) {
    const rr = Math.min(r, w / 2, h / 2);
    c.beginPath();
    c.moveTo(x + rr, y);
    c.lineTo(x + w - rr, y);
    c.quadraticCurveTo(x + w, y, x + w, y + rr);
    c.lineTo(x + w, y + h - rr);
    c.quadraticCurveTo(x + w, y + h, x + w - rr, y + h);
    c.lineTo(x + rr, y + h);
    c.quadraticCurveTo(x, y + h, x, y + h - rr);
    c.lineTo(x, y + rr);
    c.quadraticCurveTo(x, y, x + rr, y);
    c.closePath();
  }

  function formatMoney(n) {
    return '$' + Math.round(n).toLocaleString('en-US');
  }

  function setText(el, text) {
    if (el && el.textContent !== text) el.textContent = text;
  }

  function targetForLevel(level) {
    const n = level - 1;
    return TARGET_BASE + 1000 * n + 100 * n * n;
  }

  function loadBest() {
    try {
      return Number(localStorage.getItem('goldMinerBest') || 0) || 0;
    } catch (e) {
      return 0;
    }
  }

  function saveBest(v) {
    try {
      localStorage.setItem('goldMinerBest', String(Math.round(v)));
    } catch (e) { /* ignore */ }
  }

  const SCREEN_IDS = {
    start: 'screen-start',
    shop: 'screen-shop',
    pause: 'screen-pause',
    over: 'screen-gameover'
  };

  // ---------------- 游戏主体 ----------------
  class GoldMiner {
    constructor() {
      this.canvas = document.getElementById('game-canvas');
      if (!this.canvas) return;
      this.ctx = this.canvas.getContext('2d');

      // HiDPI
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      this.dpr = dpr;
      this.canvas.width = W * dpr;
      this.canvas.height = H * dpr;
      this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      this.el = this.cacheElements();

      this.state = 'start';
      this.level = 1;
      this.money = 0;
      this.target = targetForLevel(1);
      this.timeLeft = LEVEL_TIME;
      this.dynamite = 1;
      this.best = loadBest();
      this.buffs = { gloves: 0, clover: 0, goldBonus: 0 };
      this.pendingTimeBonus = 0;
      this.shopBought = new Set();

      this.items = [];
      this.particles = [];
      this.floaters = [];
      this.shake = 0;
      this.flash = 0;
      this.ambientHearts = [];
      this.ambientDust = [];
      const ambRnd = mulberry32(99173);
      for (let i = 0; i < 12; i++) {
        this.ambientHearts.push({
          x: 40 + ambRnd() * (W - 80),
          y0: ambRnd() * H,
          speed: 8 + ambRnd() * 16,
          size: 5 + ambRnd() * 7,
          alpha: 0.1 + ambRnd() * 0.16,
          phase: ambRnd() * Math.PI * 2,
          color: ambRnd() > 0.5 ? '#ff9ecb' : '#e2a6ff'
        });
      }
      for (let i = 0; i < 34; i++) {
        this.ambientDust.push({
          x: ambRnd() * W,
          y0: ambRnd() * H,
          speed: 14 + ambRnd() * 30,
          size: 0.8 + ambRnd() * 1.8,
          phase: ambRnd() * Math.PI * 2,
          color: ambRnd() > 0.5 ? '#ffd6ea' : '#c9b3ff'
        });
      }

      this.hook = {
        angle: 0,
        swingT: 0,
        dir: { x: 0, y: 1 },
        len: REST_LEN,
        mode: 'swing',
        item: null
      };

      this.time = 0;
      this.lastTs = 0;
      this.lastTickSecond = null;
      this.hintTimer = 0;

      this.bg = this.buildBackground();
      this.bindEvents();

      this.el.startBest.textContent = formatMoney(this.best);
      this.showScreen('start');
      this.updateHUD();
      this.renderBuffs();

      this.loop = this.loop.bind(this);
      requestAnimationFrame(this.loop);
    }

    cacheElements() {
      const g = (id) => document.getElementById(id);
      return {
        money: g('hud-money'),
        target: g('hud-target'),
        level: g('hud-level'),
        percent: g('hud-percent'),
        progress: g('hud-progress'),
        timer: g('hud-timer'),
        timerCard: g('timer-card'),
        dynBtn: g('btn-dynamite'),
        dynCount: g('hud-dynamite'),
        finishBtn: g('btn-finish'),
        soundBtn: g('btn-sound'),
        pauseBtn: g('btn-pause'),
        buffs: g('buffs-strip'),
        startBest: g('start-best'),
        btnStart: g('btn-start'),
        shopBadge: g('shop-cleared-badge'),
        shopMoney: g('shop-money'),
        shopItems: g('shop-items'),
        shopTip: g('shop-tip'),
        btnNext: g('btn-next-level'),
        btnResume: g('btn-resume'),
        btnRestartPause: g('btn-restart-pause'),
        goBadge: g('gameover-badge'),
        goTitle: g('gameover-title'),
        goLevel: g('go-level'),
        goMoney: g('go-money'),
        goBest: g('go-best'),
        btnRetry: g('btn-retry'),
        status: g('status-hint')
      };
    }

    // ---------------- 事件绑定 ----------------
    bindEvents() {
      const safe = (el, ev, fn) => { if (el) el.addEventListener(ev, fn); };

      safe(this.el.btnStart, 'click', () => this.startGame());
      safe(this.el.btnRetry, 'click', () => this.startGame());
      safe(this.el.btnNext, 'click', () => this.nextLevelStart());
      safe(this.el.btnResume, 'click', () => this.resume());
      safe(this.el.btnRestartPause, 'click', () => this.startGame());
      safe(this.el.dynBtn, 'click', () => this.useDynamite());
      safe(this.el.finishBtn, 'click', () => this.endLevel());
      safe(this.el.pauseBtn, 'click', () => this.togglePause());

      safe(this.el.soundBtn, 'click', () => {
        if (!window.soundFX) return;
        const muted = window.soundFX.toggleMute();
        if (window.musicBox) window.musicBox.setMuted(muted);
        this.el.soundBtn.textContent = muted ? '🔇' : '🔊';
        this.el.soundBtn.title = muted ? '音效已关闭' : '开关音效';
      });

      // 画布点击 / 触摸 → 出钩
      this.canvas.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        if (this.state === 'playing') this.launch();
        else if (this.state === 'start') this.startGame();
      }, { passive: false });

      window.addEventListener('keydown', (e) => {
        const key = e.key;
        if (key === ' ' || key === 'Spacebar' || key === 'ArrowDown' || key === 'Down') {
          if (this.state === 'playing') { e.preventDefault(); this.launch(); }
          else if (this.state === 'start') { e.preventDefault(); this.startGame(); }
          return;
        }
        if (key === 'ArrowUp' || key === 'Up' || key === 'w' || key === 'W') {
          if (this.state === 'playing') { e.preventDefault(); this.useDynamite(); }
          return;
        }
        if (key === 'p' || key === 'P') {
          e.preventDefault();
          this.togglePause();
          return;
        }
        if (key === 'Enter') {
          if (this.state === 'shop') { e.preventDefault(); this.nextLevelStart(); }
          else if (this.state === 'playing' && this.money >= this.target) {
            e.preventDefault();
            this.endLevel();
          }
        }
      });

      // 点完按钮后失焦，避免空格键重复触发按钮
      document.addEventListener('click', (e) => {
        const btn = e.target && e.target.closest ? e.target.closest('button') : null;
        if (btn) btn.blur();
      });

      window.addEventListener('blur', () => {
        if (this.state === 'playing') this.pause();
      });
    }

    showScreen(name) {
      Object.keys(SCREEN_IDS).forEach((key) => {
        const el = document.getElementById(SCREEN_IDS[key]);
        if (el) el.classList.toggle('hidden', key !== name);
      });
    }

    setHint(text) {
      setText(this.el.status, text);
    }

    // ---------------- 流程控制 ----------------
    startGame() {
      this.level = 1;
      this.money = 0;
      this.dynamite = 1;
      this.buffs = { gloves: 0, clover: 0, goldBonus: 0 };
      this.pendingTimeBonus = 0;
      this.shopBought.clear();
      this.startLevel();
    }

    startLevel() {
      this.target = targetForLevel(this.level);
      this.items = this.buildItems(this.level);
      this.hook = {
        angle: 0,
        swingT: 0,
        dir: { x: 0, y: 1 },
        len: REST_LEN,
        mode: 'swing',
        item: null
      };
      this.particles = [];
      this.floaters = [];
      this.shake = 0;
      this.flash = 0;
      this.timeLeft = LEVEL_TIME + this.pendingTimeBonus;
      this.pendingTimeBonus = 0;
      this.lastTickSecond = null;
      this.state = 'playing';

      this.showScreen(null);
      this.updateHUD();
      this.renderBuffs();
      this.setHint('把握摇摆节奏，瞄准金块与钻石！');

      if (window.musicBox) window.musicBox.start();
    }

    nextLevelStart() {
      if (this.state !== 'shop') return;
      this.level += 1;
      this.startLevel();
    }

    pause() {
      if (this.state !== 'playing') return;
      this.state = 'paused';
      if (window.musicBox) window.musicBox.stop(0.5);
      this.showScreen('pause');
      this.updateHUD();
    }

    resume() {
      if (this.state !== 'paused') return;
      this.state = 'playing';
      if (window.musicBox) window.musicBox.start(0.6);
      this.showScreen(null);
      this.updateHUD();
    }

    togglePause() {
      if (this.state === 'playing') this.pause();
      else if (this.state === 'paused') this.resume();
    }

    endLevel() {
      if (this.state !== 'playing') return;
      if (this.money >= this.target) this.levelCleared();
      else this.gameFailed();
    }

    levelCleared() {
      this.state = 'shop';
      if (window.soundFX) window.soundFX.playLevelClear();

      if (this.money > this.best) {
        this.best = this.money;
        saveBest(this.best);
      }
      this.el.startBest.textContent = formatMoney(this.best);

      this.shopBought.clear();
      this.el.shopBadge.textContent = `第 ${this.level} 关通过！`;
      this.el.shopMoney.textContent = formatMoney(this.money);
      this.el.shopTip.textContent = '提示：道具与炸药会带到下一关，余额不够也可以直接出发';
      this.el.btnNext.textContent = `进入第 ${this.level + 1} 关 →`;
      this.el.btnNext.disabled = false;

      this.renderShop();
      this.showScreen('shop');
      this.updateHUD();
      this.setHint('本关达标！买点装备再下矿吧。');
    }

    gameFailed() {
      this.state = 'over';
      if (window.soundFX) window.soundFX.playGameOver();

      if (this.money > this.best) {
        this.best = this.money;
        saveBest(this.best);
      }

      this.el.goBadge.textContent = '时间到！';
      this.el.goTitle.textContent = '未能达到目标金额';
      this.el.goLevel.textContent = String(this.level);
      this.el.goMoney.textContent = formatMoney(this.money);
      this.el.goBest.textContent = formatMoney(this.best);
      this.el.startBest.textContent = formatMoney(this.best);

      this.updateHUD();
      this.showScreen('over');
      this.setHint('差一点点……再来一局！');
    }

    // ---------------- 关卡生成 ----------------
    valueScale() {
      return 1 + 0.16 * (this.level - 1);
    }

    buildItems(level) {
      const rnd = Math.random;
      const spec = [];
      const push = (type, n) => { for (let i = 0; i < n; i++) spec.push(type); };

      push('goldS', 3 + Math.floor(rnd() * 3));
      push('goldM', 2 + Math.min(4, level));
      push('rockS', 1 + Math.min(4, level - 1) + Math.floor(rnd() * 2));
      push('bag', 1 + Math.floor(level / 2));
      push('dyn', 1 + (level % 3 === 0 ? 1 : 0));
      if (level >= 2) push('goldL', 1 + Math.floor((level - 2) / 2));
      if (level >= 2) push('diamond', 1 + Math.floor((level - 2) / 3));
      if (level >= 3) push('rockL', Math.min(4, level - 2));

      // 洗牌
      for (let i = spec.length - 1; i > 0; i--) {
        const j = Math.floor(rnd() * (i + 1));
        const t = spec[i]; spec[i] = spec[j]; spec[j] = t;
      }
      const types = spec.slice(0, 24);

      const items = [];
      const topY = SURFACE_Y + 56;
      const bottomY = H - 40;

      types.forEach((type, idx) => {
        const def = ITEM_DEFS[type];
        if (!def) return;
        let placed = null;
        for (let attempt = 0; attempt < 120; attempt++) {
          const x = 50 + rnd() * (W - 100);
          const y = topY + rnd() * (bottomY - topY);
          let ok = true;
          for (const other of items) {
            const dx = other.x - x;
            const dy = other.y - y;
            if (Math.hypot(dx, dy) < other.r + def.r + 16) { ok = false; break; }
          }
          if (ok) { placed = { x, y }; break; }
        }
        if (!placed) return;

        const seed = mulberry32(1000 + idx * 37 + level * 131);
        const pts = def.kind === 'rock'
          ? makeBlob(def.r, seed, 8, 0.2)
          : makeBlob(def.r, seed, 11, 0.16);

        items.push({
          def,
          kind: def.kind,
          x: placed.x,
          y: placed.y,
          r: def.r,
          poly: pts,
          phase: rnd() * Math.PI * 2,
          taken: false
        });
      });

      return items;
    }

    // ---------------- 钩子 ----------------
    hookTip() {
      const h = this.hook;
      if (h.mode === 'swing') {
        return {
          x: PIVOT.x + Math.sin(h.angle) * h.len,
          y: PIVOT.y + Math.cos(h.angle) * h.len
        };
      }
      return { x: PIVOT.x + h.dir.x * h.len, y: PIVOT.y + h.dir.y * h.len };
    }

    launch() {
      if (this.state !== 'playing') return;
      const h = this.hook;
      if (h.mode !== 'swing') return;

      h.dir = { x: Math.sin(h.angle), y: Math.cos(h.angle) };
      h.mode = 'shoot';
      h.len = REST_LEN;
      if (window.soundFX) window.soundFX.playLaunch();
    }

    updateHook(dt) {
      const h = this.hook;

      if (h.mode === 'swing') {
        h.swingT += dt * SWING_SPEED;
        h.angle = Math.sin(h.swingT) * SWING_AMP;
        h.len = REST_LEN;
        return;
      }

      if (h.mode === 'shoot') {
        h.len += SHOOT_SPEED * dt;
        const tip = this.hookTip();

        if (h.len > MAX_LEN || tip.x < 10 || tip.x > W - 10 || tip.y > H - 12) {
          h.mode = 'retract';
          return;
        }
        this.checkHit(tip);
        return;
      }

      if (h.mode === 'retract') {
        const weight = h.item ? h.item.def.weight : 0;
        const gloves = 1 + 0.25 * this.buffs.gloves;
        const speed = h.item
          ? (BASE_RETRACT / (1 + weight * 1.05)) * gloves
          : BASE_RETRACT;

        h.len -= speed * dt;

        if (h.item) {
          const tip = this.hookTip();
          h.item.x = tip.x + h.dir.x * h.item.r * 0.75;
          h.item.y = tip.y + h.dir.y * h.item.r * 0.75;
        }

        if (h.len <= REST_LEN * 0.7) {
          h.len = REST_LEN;
          const item = h.item;
          h.item = null;
          h.mode = 'swing';
          if (item) this.collect(item);
        }
      }
    }

    checkHit(tip) {
      const h = this.hook;
      for (const it of this.items) {
        if (it.taken) continue;
        if (Math.hypot(tip.x - it.x, tip.y - it.y) < it.r + 9) {
          h.item = it;
          it.taken = true;
          h.mode = 'retract';
          if (window.soundFX) window.soundFX.playGrab(it.kind);
          this.spawnSparkle(it.x, it.y, 6, '#ffe9a8');
          return;
        }
      }
    }

    collect(item) {
      const def = item.def;
      this.items = this.items.filter((x) => x !== item);

      if (def.kind === 'bag') {
        this.openBag(item);
        return;
      }

      if (def.kind === 'dyn') {
        this.dynamite += 1;
        this.addFloater(item.x, item.y, '+1 🧨', '#f87171', 24);
        if (window.soundFX) window.soundFX.playBuy();
        this.spawnSparkle(item.x, item.y, 8, '#fca5a5');
        this.updateHUD();
        return;
      }

      let value = Math.round(def.value * this.valueScale());
      if (def.kind === 'gold') value = Math.round(value * (1 + this.buffs.goldBonus));
      if (def.kind === 'diamond') value = Math.round(value / 10) * 10;

      this.money += value;

      const size = def.r >= 28 ? 30 : 24;
      const color = def.kind === 'rock' ? '#d6d3d1'
        : def.kind === 'diamond' ? '#a5f3fc'
          : '#ffd54f';
      this.addFloater(item.x, item.y, '+$' + value, color, size);

      if (window.soundFX) {
        window.soundFX.playScore(value);
        this.spawnSparkle(item.x, item.y, def.kind === 'rock' ? 5 : 10, color);
      }

      if (def.kind !== 'rock') {
        this.spawnHearts(item.x, item.y, Math.max(3, Math.min(14, Math.round(value / 90) + 3)));
        if (value >= 250) this.flash = 0.6;
      }

      this.updateHUD();

      if (this.money >= this.target && this.money - value < this.target) {
        this.setHint('目标达成！继续挖矿赚更多，或按 Enter 提前收工。');
        if (window.soundFX) window.soundFX.playLevelClear();
      }
    }

    openBag(item) {
      const luck = 1 + 0.25 * this.buffs.clover;
      const roll = Math.random();

      if (roll < 0.62) {
        const cash = Math.round((90 + Math.random() * 280) * luck * this.valueScale());
        this.money += cash;
        this.addFloater(item.x, item.y, '+$' + cash, '#ffd54f', 28);
        if (window.soundFX) window.soundFX.playScore(cash);
      } else if (roll < 0.82) {
        this.dynamite += 1;
        this.addFloater(item.x, item.y, '+1 🧨 炸药', '#f87171', 24);
        if (window.soundFX) window.soundFX.playBuy();
      } else {
        this.timeLeft += 6;
        this.addFloater(item.x, item.y, '+6 秒', '#7dd3fc', 24);
        if (window.soundFX) window.soundFX.playBuy();
      }
      this.spawnSparkle(item.x, item.y, 12, '#fcd34d');
      this.spawnHearts(item.x, item.y, 8);
      this.flash = 0.35;
      this.updateHUD();
    }

    useDynamite() {
      if (this.state !== 'playing') return;
      const h = this.hook;
      if (this.dynamite <= 0) return;
      if (!h.item) {
        this.setHint('钩子还没抓到东西——先钩住再炸。');
        return;
      }

      const item = h.item;
      h.item = null;
      this.items = this.items.filter((x) => x !== item);
      this.dynamite -= 1;

      this.blast(item.x, item.y);
      h.mode = 'retract';
      this.updateHUD();
    }

    blast(x, y) {
      if (window.soundFX) window.soundFX.playExplosion();
      this.shake = 14;
      for (let i = 0; i < 34; i++) {
        const a = Math.random() * Math.PI * 2;
        const sp = 60 + Math.random() * 320;
        this.particles.push({
          x, y,
          vx: Math.cos(a) * sp,
          vy: Math.sin(a) * sp - 60,
          life: 0.5 + Math.random() * 0.5,
          maxLife: 1,
          size: 2 + Math.random() * 6,
          color: ['#fb923c', '#f97316', '#fde047', '#fff7ed', '#ef4444'][Math.floor(Math.random() * 5)],
          gravity: 640
        });
      }
    }

    spawnSparkle(x, y, count, color) {
      for (let i = 0; i < count; i++) {
        const a = Math.random() * Math.PI * 2;
        const sp = 30 + Math.random() * 110;
        this.particles.push({
          x, y,
          vx: Math.cos(a) * sp,
          vy: Math.sin(a) * sp - 40,
          life: 0.35 + Math.random() * 0.35,
          maxLife: 0.7,
          size: 1.5 + Math.random() * 3,
          color,
          gravity: 260
        });
      }
    }

    addFloater(x, y, text, color, size) {
      this.floaters.push({
        x, y,
        text,
        color,
        size: size || 22,
        life: 1.1,
        maxLife: 1.1
      });
    }

    // ---------------- 商店 ----------------
    shopOffers() {
      return [
        {
          id: 'dyn', icon: '🧨', name: '炸药包', repeat: true, base: 120,
          desc: '立刻获得 2 根炸药，炸掉拉不动的巨石和碍事的东西'
        },
        {
          id: 'gloves', icon: '🧤', name: '强力绞盘', base: 220, max: 3, count: this.buffs.gloves,
          desc: '永久提升 25% 拉回速度，重物也能拉得动'
        },
        {
          id: 'clover', icon: '🍀', name: '幸运四叶草', base: 180, max: 4, count: this.buffs.clover,
          desc: '神秘布袋的现金奖励永久 +25%'
        },
        {
          id: 'hourglass', icon: '⏳', name: '时间沙漏', repeat: true, base: 150,
          desc: '下一关额外获得 12 秒挖掘时间'
        },
        {
          id: 'goggle', icon: '🔍', name: '淘金探测器', repeat: true, base: 200,
          desc: '下一关起所有金块价值 +20%（可叠加）'
        }
      ];
    }

    priceOf(offer) {
      const scale = 1 + 0.28 * (this.level - 1);
      return Math.round((offer.base * scale) / 10) * 10;
    }

    isSoldOut(offer) {
      if (offer.max && offer.count >= offer.max) return true;
      return this.shopBought.has(offer.id);
    }

    renderShop() {
      const wrap = this.el.shopItems;
      if (!wrap) return;
      wrap.innerHTML = '';

      this.shopOffers().forEach((offer) => {
        const soldOut = this.isSoldOut(offer);
        const price = this.priceOf(offer);
        const affordable = this.money >= price;

        const el = document.createElement('div');
        el.className = 'shop-item' + (soldOut ? ' sold' : '') + (!soldOut && !affordable ? ' unaffordable' : '');

        const top = document.createElement('div');
        top.className = 'shop-item-top';
        const icon = document.createElement('span');
        icon.className = 'shop-item-icon';
        icon.textContent = offer.icon;
        const name = document.createElement('span');
        name.className = 'shop-item-name';
        name.textContent = offer.name;
        top.appendChild(icon);
        top.appendChild(name);

        const desc = document.createElement('div');
        desc.className = 'shop-item-desc';
        desc.textContent = offer.desc;

        const priceEl = document.createElement('div');
        priceEl.className = 'shop-item-price';
        if (soldOut) {
          priceEl.textContent = offer.max && offer.count >= offer.max ? '已达上限' : '已购买';
        } else {
          priceEl.textContent = formatMoney(price);
        }

        el.appendChild(top);
        el.appendChild(desc);
        el.appendChild(priceEl);

        if (!soldOut) {
          el.addEventListener('click', () => this.buy(offer));
        }
        wrap.appendChild(el);
      });
    }

    buy(offer) {
      if (this.state !== 'shop') return;
      if (this.isSoldOut(offer)) return;

      const price = this.priceOf(offer);
      if (this.money < price) {
        this.setHint('金币不够，先去挖点金块吧。');
        return;
      }

      this.money -= price;
      this.shopBought.add(offer.id);

      switch (offer.id) {
        case 'dyn': this.dynamite += 2; break;
        case 'gloves': this.buffs.gloves += 1; break;
        case 'clover': this.buffs.clover += 1; break;
        case 'hourglass': this.pendingTimeBonus += 12; break;
        case 'goggle': this.buffs.goldBonus += 0.2; break;
        default: break;
      }

      if (window.soundFX) window.soundFX.playBuy();

      this.el.shopMoney.textContent = formatMoney(this.money);
      this.updateHUD();
      this.renderBuffs();
      this.renderShop();
    }

    renderBuffs() {
      const strip = this.el.buffs;
      if (!strip) return;
      strip.innerHTML = '';

      const tags = [];
      if (this.buffs.gloves > 0) tags.push(`🧤 绞盘 +${this.buffs.gloves * 25}%`);
      if (this.buffs.clover > 0) tags.push(`🍀 幸运 +${this.buffs.clover * 25}%`);
      if (this.buffs.goldBonus > 0) tags.push(`🔍 金块 +${Math.round(this.buffs.goldBonus * 100)}%`);
      if (this.pendingTimeBonus > 0) tags.push(`⏳ 下关 +${this.pendingTimeBonus}s`);

      tags.forEach((text) => {
        const span = document.createElement('span');
        span.className = 'buff-tag';
        span.textContent = text;
        strip.appendChild(span);
      });
    }

    // ---------------- HUD ----------------
    updateHUD() {
      const el = this.el;
      const money = this.money;
      const target = this.target;

      setText(el.money, formatMoney(money));
      setText(el.target, formatMoney(target));
      setText(el.level, String(this.level));

      const pct = target > 0 ? Math.max(0, Math.min(100, (money / target) * 100)) : 0;
      setText(el.percent, Math.round(pct) + '%');
      if (el.progress) {
        el.progress.style.width = pct.toFixed(1) + '%';
        el.progress.classList.toggle('goal-met', money >= target);
      }

      const secs = Math.max(0, Math.ceil(this.timeLeft));
      setText(el.timer, String(secs));
      if (el.timerCard) {
        el.timerCard.classList.toggle('warning', secs <= 10 && this.state === 'playing');
      }

      setText(el.dynCount, String(this.dynamite));
      if (el.dynBtn) {
        const usable = this.state === 'playing' && this.dynamite > 0 && !!this.hook.item;
        el.dynBtn.disabled = !usable;
        el.dynBtn.classList.toggle('ready', usable);
      }

      if (el.finishBtn) {
        const canFinish = this.state === 'playing' && this.money >= target;
        el.finishBtn.classList.toggle('hidden', !canFinish);
      }
    }

    // ---------------- 主循环 ----------------
    loop(ts) {
      if (!this.lastTs) this.lastTs = ts;
      let dt = (ts - this.lastTs) / 1000;
      this.lastTs = ts;
      if (!isFinite(dt) || dt < 0) dt = 0;
      dt = Math.min(dt, 0.05);

      this.time += dt;

      if (this.state === 'playing') this.update(dt);

      this.render();
      requestAnimationFrame(this.loop);
    }

    update(dt) {
      this.timeLeft -= dt;

      if (this.timeLeft <= 10) {
        const sec = Math.ceil(this.timeLeft);
        if (sec !== this.lastTickSecond && sec > 0) {
          this.lastTickSecond = sec;
          if (window.soundFX) window.soundFX.playTick();
        }
      }

      if (this.timeLeft <= 0) {
        this.timeLeft = 0;
        this.updateHUD();
        this.endLevel();
        return;
      }

      this.updateHook(dt);
      this.updateEffects(dt);
      this.updateHUD();
    }

    updateEffects(dt) {
      for (let i = this.particles.length - 1; i >= 0; i--) {
        const p = this.particles[i];
        p.life -= dt;
        if (p.life <= 0) { this.particles.splice(i, 1); continue; }
        p.vy += p.gravity * dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        if (p.spin) p.rot += p.spin * dt;
      }

      for (let i = this.floaters.length - 1; i >= 0; i--) {
        const f = this.floaters[i];
        f.life -= dt;
        f.y -= 34 * dt;
        if (f.life <= 0) this.floaters.splice(i, 1);
      }

      if (this.shake > 0) this.shake = Math.max(0, this.shake - dt * 46);
      if (this.flash > 0) this.flash = Math.max(0, this.flash - dt * 2.6);
    }

    // ---------------- 渲染 ----------------
    buildBackground() {
      const bg = document.createElement('canvas');
      bg.width = W;
      bg.height = H;
      const c = bg.getContext('2d');
      const rnd = mulberry32(20240607);

      // ---------- 梦幻夜空 ----------
      const sky = c.createLinearGradient(0, 0, 0, SURFACE_Y);
      sky.addColorStop(0, '#07020f');
      sky.addColorStop(0.32, '#230836');
      sky.addColorStop(0.66, '#571b52');
      sky.addColorStop(0.88, '#93356b');
      sky.addColorStop(1, '#bb5178');
      c.fillStyle = sky;
      c.fillRect(0, 0, W, SURFACE_Y);

      // 星星
      for (let i = 0; i < 160; i++) {
        const x = rnd() * W;
        const y = rnd() * (SURFACE_Y - 22);
        const r = rnd() * 1.7 + 0.3;
        c.globalAlpha = 0.18 + rnd() * 0.82;
        c.fillStyle = rnd() > 0.72 ? '#ffd6ec' : '#f3e8ff';
        c.beginPath();
        c.arc(x, y, r, 0, Math.PI * 2);
        c.fill();
      }
      // 几颗大亮星
      for (let i = 0; i < 8; i++) {
        const x = rnd() * W;
        const y = rnd() * (SURFACE_Y * 0.55);
        const r = 1.6 + rnd() * 1.2;
        const g = c.createRadialGradient(x, y, 0, x, y, r * 5);
        g.addColorStop(0, 'rgba(255, 226, 244, 0.95)');
        g.addColorStop(1, 'rgba(255, 226, 244, 0)');
        c.fillStyle = g;
        c.beginPath();
        c.arc(x, y, r * 5, 0, Math.PI * 2);
        c.fill();
      }
      c.globalAlpha = 1;

      // ---------- 月亮 ----------
      const mx = 806;
      const my = 76;
      const halo = c.createRadialGradient(mx, my, 8, mx, my, 140);
      halo.addColorStop(0, 'rgba(255, 232, 250, 0.38)');
      halo.addColorStop(0.4, 'rgba(206, 150, 255, 0.15)');
      halo.addColorStop(1, 'rgba(206, 150, 255, 0)');
      c.fillStyle = halo;
      c.beginPath();
      c.arc(mx, my, 140, 0, Math.PI * 2);
      c.fill();

      const moonG = c.createRadialGradient(mx - 12, my - 14, 4, mx, my, 44);
      moonG.addColorStop(0, '#ffffff');
      moonG.addColorStop(0.55, '#ffeffa');
      moonG.addColorStop(1, '#f7c9e6');
      c.fillStyle = moonG;
      c.beginPath();
      c.arc(mx, my, 40, 0, Math.PI * 2);
      c.fill();

      c.fillStyle = 'rgba(222, 162, 205, 0.35)';
      [[-13, -9, 9], [11, 7, 6], [-5, 17, 5], [17, -15, 4]].forEach(function (d) {
        c.beginPath();
        c.arc(mx + d[0], my + d[1], d[2], 0, Math.PI * 2);
        c.fill();
      });

      // ---------- 极光带 ----------
      for (let band = 0; band < 3; band++) {
        const g = c.createLinearGradient(0, 20 + band * 34, 0, 60 + band * 40);
        const colors = [
          ['rgba(255, 120, 190, 0.20)', 'rgba(255, 120, 190, 0)'],
          ['rgba(190, 120, 255, 0.17)', 'rgba(190, 120, 255, 0)'],
          ['rgba(120, 220, 255, 0.10)', 'rgba(120, 220, 255, 0)']
        ][band];
        g.addColorStop(0, colors[0]);
        g.addColorStop(1, colors[1]);
        c.fillStyle = g;
        c.beginPath();
        c.moveTo(0, 40 + band * 36);
        for (let x = 0; x <= W; x += 20) {
          const y = 40 + band * 36 + Math.sin(x * 0.005 + band * 1.7) * 22 + Math.sin(x * 0.013 + band) * 8;
          c.lineTo(x, y);
        }
        c.lineTo(W, 130 + band * 44);
        c.lineTo(0, 130 + band * 44);
        c.closePath();
        c.fill();
      }

      // ---------- 远山 ----------
      const ridge = function (baseY, amp, freq, phase, color, rim) {
        c.beginPath();
        c.moveTo(0, SURFACE_Y);
        for (let x = 0; x <= W; x += 12) {
          const y = baseY - Math.sin(x * freq + phase) * amp - Math.sin(x * freq * 2.7 + phase * 2) * amp * 0.32;
          c.lineTo(x, y);
        }
        c.lineTo(W, SURFACE_Y);
        c.closePath();
        c.fillStyle = color;
        c.fill();
        if (rim) {
          c.strokeStyle = rim;
          c.lineWidth = 1.6;
          c.stroke();
        }
      };

      ridge(SURFACE_Y - 30, 26, 0.009, 1, '#1d0a2e', 'rgba(255, 150, 210, 0.22)');
      ridge(SURFACE_Y - 6, 18, 0.014, 3.4, '#2a0f3d', 'rgba(255, 175, 225, 0.16)');

      // ---------- 矿洞土层（紫色晶土） ----------
      const dirt = c.createLinearGradient(0, SURFACE_Y, 0, H);
      dirt.addColorStop(0, '#4a1c4b');
      dirt.addColorStop(0.14, '#38143f');
      dirt.addColorStop(0.5, '#25102d');
      dirt.addColorStop(1, '#0e0616');
      c.fillStyle = dirt;
      c.fillRect(0, SURFACE_Y, W, H - SURFACE_Y);

      // 土层波纹
      for (let i = 0; i < 26; i++) {
        const y0 = SURFACE_Y + 10 + rnd() * (H - SURFACE_Y - 10);
        const amp = 3 + rnd() * 9;
        const freq = 0.004 + rnd() * 0.012;
        c.beginPath();
        c.moveTo(0, y0);
        for (let x = 0; x <= W; x += 16) c.lineTo(x, y0 + Math.sin(x * freq + i) * amp);
        c.strokeStyle = rnd() > 0.5 ? 'rgba(0, 0, 0, 0.16)' : 'rgba(255, 190, 235, 0.05)';
        c.lineWidth = 1 + rnd() * 2.4;
        c.stroke();
      }

      // 地底微光晶屑
      for (let i = 0; i < 260; i++) {
        const x = rnd() * W;
        const y = SURFACE_Y + 16 + rnd() * (H - SURFACE_Y - 22);
        const r = 0.8 + rnd() * 2.6;
        c.fillStyle = rnd() > 0.55
          ? 'rgba(255, 175, 225, ' + (0.18 + rnd() * 0.5).toFixed(2) + ')'
          : 'rgba(178, 150, 255, ' + (0.14 + rnd() * 0.4).toFixed(2) + ')';
        c.beginPath();
        c.ellipse(x, y, r, r * 0.8, rnd() * 3, 0, Math.PI * 2);
        c.fill();
      }

      // 大颗晶簇点缀
      for (let i = 0; i < 16; i++) {
        const x = 30 + rnd() * (W - 60);
        const y = SURFACE_Y + 40 + rnd() * (H - SURFACE_Y - 70);
        const s = 3 + rnd() * 6;
        c.save();
        c.translate(x, y);
        c.globalAlpha = 0.35 + rnd() * 0.35;
        c.fillStyle = 'rgba(255, 190, 240, 0.75)';
        c.beginPath();
        c.moveTo(0, -s);
        c.lineTo(s * 0.5, 0);
        c.lineTo(0, s);
        c.lineTo(-s * 0.5, 0);
        c.closePath();
        c.fill();
        c.restore();
      }

      // ---------- 地表 ----------
      const board = c.createLinearGradient(0, SURFACE_Y, 0, SURFACE_Y + 14);
      board.addColorStop(0, '#5c2358');
      board.addColorStop(1, '#2c0f30');
      c.fillStyle = board;
      c.fillRect(0, SURFACE_Y, W, 14);
      for (let x = 0; x < W; x += 26) {
        c.fillStyle = 'rgba(0, 0, 0, 0.22)';
        c.fillRect(x, SURFACE_Y, 2, 14);
      }
      c.fillStyle = 'rgba(255, 196, 232, 0.28)';
      c.fillRect(0, SURFACE_Y, W, 1.6);

      // 发光草丛
      for (let i = 0; i < 170; i++) {
        const x = rnd() * W;
        const h = 4 + rnd() * 11;
        const pinkish = rnd() > 0.45;
        c.strokeStyle = pinkish ? 'rgba(255, 150, 205, 0.45)' : 'rgba(140, 220, 220, 0.32)';
        c.lineWidth = 1.6;
        c.beginPath();
        c.moveTo(x, SURFACE_Y + 1);
        c.quadraticCurveTo(x + (rnd() - 0.5) * 9, SURFACE_Y - h * 0.6, x + (rnd() - 0.5) * 13, SURFACE_Y - h);
        c.stroke();
      }

      // ---------- 暗角 ----------
      const vign = c.createRadialGradient(W / 2, H * 0.45, H * 0.3, W / 2, H * 0.5, H * 1.0);
      vign.addColorStop(0, 'rgba(0, 0, 0, 0)');
      vign.addColorStop(1, 'rgba(10, 2, 18, 0.6)');
      c.fillStyle = vign;
      c.fillRect(0, 0, W, H);

      return bg;
    }

    // 会缓慢流动的极光（每帧绘制）
    drawAurora(ctx) {
      const t = this.time;
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const bands = [
        { y: 96, amp: 26, freq: 0.0055, speed: 0.11, color: 'rgba(255, 90, 175, 0.075)', w: 46 },
        { y: 122, amp: 34, freq: 0.0042, speed: -0.08, color: 'rgba(175, 110, 255, 0.07)', w: 58 },
        { y: 74, amp: 18, freq: 0.0071, speed: 0.17, color: 'rgba(120, 225, 255, 0.045)', w: 34 }
      ];
      for (const b of bands) {
        ctx.beginPath();
        for (let x = 0; x <= W; x += 18) {
          const y = b.y
            + Math.sin(x * b.freq + t * b.speed) * b.amp
            + Math.sin(x * b.freq * 2.3 + t * b.speed * 0.6) * b.amp * 0.35;
          if (x === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
        }
        ctx.strokeStyle = b.color;
        ctx.lineWidth = b.w;
        ctx.lineCap = 'round';
        ctx.stroke();
      }
      ctx.restore();
    }

    // 背景里漂浮的爱心与光点
    drawAmbient(ctx) {
      const t = this.time;
      ctx.save();
      for (const h of this.ambientHearts) {
        const y = H - ((h.y0 + t * h.speed) % (H + 120));
        const x = h.x + Math.sin(t * 0.6 + h.phase) * 18;
        ctx.globalAlpha = h.alpha * (0.55 + Math.sin(t * 0.9 + h.phase) * 0.45);
        ctx.fillStyle = h.color;
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(Math.sin(t * 0.5 + h.phase) * 0.18);
        this.heartPath(ctx, h.size);
        ctx.fill();
        ctx.restore();
      }
      for (const d of this.ambientDust) {
        const y = H - ((d.y0 + t * d.speed) % (H + 60));
        const x = d.x + Math.sin(t * 0.5 + d.phase) * 10;
        ctx.globalAlpha = 0.25 + Math.abs(Math.sin(t * 1.3 + d.phase)) * 0.45;
        ctx.fillStyle = d.color;
        ctx.beginPath();
        ctx.arc(x, y, d.size, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    heartPath(ctx, s) {
      ctx.beginPath();
      ctx.moveTo(0, s * 0.45);
      ctx.bezierCurveTo(-s * 1.15, -s * 0.2, -s * 0.55, -s, 0, -s * 0.36);
      ctx.bezierCurveTo(s * 0.55, -s, s * 1.15, -s * 0.2, 0, s * 0.45);
      ctx.closePath();
    }

    spawnHearts(x, y, count) {
      const palette = ['#ff9ecb', '#ffc9e3', '#ff7fb8', '#f7b3ff', '#ffd6ea'];
      for (let i = 0; i < count; i++) {
        const ang = -Math.PI / 2 + (Math.random() - 0.5) * 1.7;
        const sp = 50 + Math.random() * 150;
        this.particles.push({
          type: 'heart',
          x: x + (Math.random() - 0.5) * 16,
          y: y + (Math.random() - 0.5) * 12,
          vx: Math.cos(ang) * sp * 0.7,
          vy: Math.sin(ang) * sp,
          life: 0.9 + Math.random() * 0.8,
          maxLife: 1.7,
          size: 4 + Math.random() * 7,
          color: palette[Math.floor(Math.random() * palette.length)],
          gravity: 120,
          rot: Math.random() * Math.PI,
          spin: (Math.random() - 0.5) * 3
        });
      }
    }

    render() {
      const ctx = this.ctx;

      ctx.save();
      if (this.shake > 0.2) {
        ctx.translate((Math.random() - 0.5) * this.shake, (Math.random() - 0.5) * this.shake);
      }

      ctx.drawImage(this.bg, 0, 0);

      this.drawAurora(ctx);
      this.drawAmbient(ctx);
      this.drawItems(ctx);
      this.drawHook(ctx);
      this.drawMiner(ctx);
      this.drawParticles(ctx);
      this.drawFloaters(ctx);

      if (this.flash > 0.01) {
        ctx.fillStyle = 'rgba(255, 190, 230, ' + (this.flash * 0.32).toFixed(3) + ')';
        ctx.fillRect(0, 0, W, H);
      }

      ctx.restore();
    }

    drawItems(ctx) {
      const sorted = this.items.slice().sort((a, b) => a.y - b.y);
      for (const it of sorted) {
        if (it.taken && it !== this.hook.item) continue;
        ctx.save();
        ctx.translate(it.x, it.y);
        const bob = it.taken ? 0 : Math.sin(this.time * 1.7 + it.phase) * 1.5;
        ctx.translate(0, bob);

        switch (it.kind) {
          case 'gold': this.drawGold(ctx, it); break;
          case 'diamond': this.drawDiamond(ctx, it); break;
          case 'rock': this.drawRock(ctx, it); break;
          case 'bag': this.drawBag(ctx, it); break;
          case 'dyn': this.drawDynamite(ctx, it); break;
          default: break;
        }
        ctx.restore();
      }
    }

    drawGold(ctx, it) {
      const pts = it.poly;
      const r = it.r;

      ctx.save();
      ctx.shadowColor = 'rgba(255, 170, 120, 0.55)';
      ctx.shadowBlur = 14;

      const g = ctx.createRadialGradient(-r * 0.35, -r * 0.4, r * 0.15, 0, 0, r * 1.2);
      g.addColorStop(0, '#fffbe6');
      g.addColorStop(0.35, '#ffd76a');
      g.addColorStop(0.72, '#eda52a');
      g.addColorStop(1, '#a86a08');

      ctx.beginPath();
      ctx.moveTo(pts[0].x, pts[0].y);
      for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
      ctx.closePath();
      ctx.fillStyle = g;
      ctx.fill();
      ctx.shadowBlur = 0;
      ctx.strokeStyle = 'rgba(120, 62, 6, 0.9)';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.restore();

      // 高光
      ctx.save();
      ctx.globalAlpha = 0.5;
      ctx.fillStyle = '#fffbe0';
      ctx.beginPath();
      ctx.ellipse(-r * 0.3, -r * 0.38, r * 0.32, r * 0.18, -0.7, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      // 闪光
      const tw = (Math.sin(this.time * 3 + it.phase) + 1) / 2;
      if (tw > 0.55) this.drawSparkle(ctx, r * 0.42, -r * 0.5, r * 0.34 * tw, '#fffbe8');

      // 大金块标注价值感
      if (r >= 28) {
        ctx.fillStyle = 'rgba(92, 52, 2, 0.55)';
        ctx.font = `bold ${Math.round(r * 0.5)}px "Segoe UI", sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('$', 0, r * 0.18);
      }
    }

    drawSparkle(ctx, x, y, size, color) {
      ctx.save();
      ctx.translate(x, y);
      ctx.fillStyle = color;
      ctx.globalAlpha = 0.95;
      ctx.beginPath();
      ctx.moveTo(0, -size);
      ctx.quadraticCurveTo(size * 0.18, -size * 0.18, size, 0);
      ctx.quadraticCurveTo(size * 0.18, size * 0.18, 0, size);
      ctx.quadraticCurveTo(-size * 0.18, size * 0.18, -size, 0);
      ctx.quadraticCurveTo(-size * 0.18, -size * 0.18, 0, -size);
      ctx.fill();
      ctx.restore();
    }

    drawDiamond(ctx, it) {
      const r = it.r;
      ctx.save();
      ctx.shadowColor = 'rgba(255, 145, 225, 0.95)';
      ctx.shadowBlur = 16;

      const g = ctx.createLinearGradient(0, -r, 0, r * 1.05);
      g.addColorStop(0, '#ffffff');
      g.addColorStop(0.3, '#ffd9f5');
      g.addColorStop(0.62, '#f472d0');
      g.addColorStop(1, '#9d31b8');

      ctx.beginPath();
      ctx.moveTo(0, -r);
      ctx.lineTo(r * 0.86, -r * 0.14);
      ctx.lineTo(0, r * 1.05);
      ctx.lineTo(-r * 0.86, -r * 0.14);
      ctx.closePath();
      ctx.fillStyle = g;
      ctx.fill();
      ctx.shadowBlur = 0;

      ctx.strokeStyle = 'rgba(255,255,255,0.85)';
      ctx.lineWidth = 1.6;
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(-r * 0.86, -r * 0.14);
      ctx.lineTo(r * 0.86, -r * 0.14);
      ctx.moveTo(0, -r);
      ctx.lineTo(0, r * 1.05);
      ctx.moveTo(-r * 0.4, -r * 0.14);
      ctx.lineTo(0, r * 1.05);
      ctx.lineTo(r * 0.4, -r * 0.14);
      ctx.strokeStyle = 'rgba(255,255,255,0.45)';
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.restore();

      const tw = (Math.sin(this.time * 4 + it.phase) + 1) / 2;
      this.drawSparkle(ctx, r * 0.55, -r * 0.45, 5 + tw * 5, '#ffe6fb');
    }

    drawRock(ctx, it) {
      const pts = it.poly;
      const r = it.r;

      const g = ctx.createLinearGradient(-r, -r, r, r);
      g.addColorStop(0, '#a596b5');
      g.addColorStop(0.5, '#6d5a80');
      g.addColorStop(1, '#3a2b4a');

      ctx.beginPath();
      ctx.moveTo(pts[0].x, pts[0].y);
      for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
      ctx.closePath();
      ctx.fillStyle = g;
      ctx.fill();
      ctx.strokeStyle = 'rgba(28, 24, 20, 0.9)';
      ctx.lineWidth = 2;
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(-r * 0.5, -r * 0.35);
      ctx.lineTo(-r * 0.05, -r * 0.55);
      ctx.lineTo(r * 0.35, -r * 0.2);
      ctx.strokeStyle = 'rgba(255, 205, 240, 0.32)';
      ctx.lineWidth = 2;
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(r * 0.1, -r * 0.05);
      ctx.lineTo(-r * 0.15, r * 0.35);
      ctx.lineTo(r * 0.2, r * 0.62);
      ctx.strokeStyle = 'rgba(0,0,0,0.35)';
      ctx.lineWidth = 1.6;
      ctx.stroke();
    }

    drawBag(ctx, it) {
      const r = it.r;

      ctx.save();
      ctx.shadowColor = 'rgba(250, 204, 21, 0.45)';
      ctx.shadowBlur = 12;

      const g = ctx.createLinearGradient(0, -r, 0, r * 1.1);
      g.addColorStop(0, '#ffc2df');
      g.addColorStop(1, '#a93a72');

      ctx.beginPath();
      ctx.moveTo(-r * 0.52, -r * 0.34);
      ctx.bezierCurveTo(-r * 1.16, r * 0.34, -r * 0.62, r * 1.1, 0, r * 1.1);
      ctx.bezierCurveTo(r * 0.62, r * 1.1, r * 1.16, r * 0.34, r * 0.52, -r * 0.34);
      ctx.closePath();
      ctx.fillStyle = g;
      ctx.fill();
      ctx.shadowBlur = 0;
      ctx.strokeStyle = '#4a2c0f';
      ctx.lineWidth = 2;
      ctx.stroke();

      // 袋口
      roundRectPath(ctx, -r * 0.5, -r * 0.78, r, r * 0.4, r * 0.16);
      ctx.fillStyle = '#f08cbe';
      ctx.fill();
      ctx.strokeStyle = '#4a2c0f';
      ctx.lineWidth = 1.8;
      ctx.stroke();

      // 绳结
      ctx.strokeStyle = '#f5e6c8';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(-r * 0.5, -r * 0.42);
      ctx.quadraticCurveTo(-r * 0.72, -r * 0.5, -r * 0.6, -r * 0.66);
      ctx.moveTo(r * 0.5, -r * 0.42);
      ctx.quadraticCurveTo(r * 0.72, -r * 0.5, r * 0.6, -r * 0.66);
      ctx.stroke();

      // "?"
      ctx.fillStyle = '#fff0b8';
      ctx.font = `bold ${Math.round(r * 1.05)}px "Segoe UI", sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('?', 0, r * 0.28);
      ctx.restore();
    }

    drawDynamite(ctx, it) {
      const r = it.r;
      const w = r * 0.44;
      const h = r * 1.85;

      for (let k = -1; k <= 1; k++) {
        const x = k * (w * 0.85);
        const y = k === 0 ? -2 : 2;
        const g = ctx.createLinearGradient(x - w / 2, 0, x + w / 2, 0);
        g.addColorStop(0, '#b91c1c');
        g.addColorStop(0.45, '#ef4444');
        g.addColorStop(1, '#991b1b');

        roundRectPath(ctx, x - w / 2, -h / 2 + y, w, h, 3);
        ctx.fillStyle = g;
        ctx.fill();
        ctx.strokeStyle = 'rgba(60, 10, 10, 0.85)';
        ctx.lineWidth = 1.4;
        ctx.stroke();

        // 捆扎带
        ctx.strokeStyle = 'rgba(250, 240, 210, 0.8)';
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.moveTo(x - w / 2, -h * 0.12 + y);
        ctx.lineTo(x + w / 2, -h * 0.12 + y);
        ctx.moveTo(x - w / 2, h * 0.24 + y);
        ctx.lineTo(x + w / 2, h * 0.24 + y);
        ctx.stroke();
      }

      // 引线
      ctx.strokeStyle = '#d8c48c';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(0, -h / 2 - 2);
      ctx.quadraticCurveTo(r * 0.5, -h / 2 - r * 0.7, r * 0.18, -h / 2 - r * 0.95);
      ctx.stroke();

      // 火花
      const tw = 0.6 + Math.abs(Math.sin(this.time * 6 + it.phase)) * 0.6;
      ctx.save();
      ctx.globalAlpha = 0.85;
      ctx.shadowColor = '#fbbf24';
      ctx.shadowBlur = 10;
      ctx.fillStyle = '#fde68a';
      ctx.beginPath();
      ctx.arc(r * 0.18, -h / 2 - r * 0.95, 2.4 * tw, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    drawHook(ctx) {
      const h = this.hook;
      const tip = this.hookTip();

      // 绳
      ctx.save();
      ctx.lineCap = 'round';
      ctx.strokeStyle = 'rgba(0, 0, 0, 0.45)';
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.moveTo(PIVOT.x, PIVOT.y);
      ctx.lineTo(tip.x, tip.y);
      ctx.stroke();

      ctx.strokeStyle = '#e9d4a4';
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.moveTo(PIVOT.x, PIVOT.y);
      ctx.lineTo(tip.x, tip.y);
      ctx.stroke();

      // 绳结纹理
      const dist = Math.hypot(tip.x - PIVOT.x, tip.y - PIVOT.y);
      if (dist > 30) {
        ctx.strokeStyle = 'rgba(120, 92, 52, 0.55)';
        ctx.lineWidth = 2.6;
        const steps = Math.floor(dist / 16);
        const ux = (tip.x - PIVOT.x) / dist;
        const uy = (tip.y - PIVOT.y) / dist;
        for (let i = 1; i < steps; i++) {
          const px = PIVOT.x + ux * i * 16;
          const py = PIVOT.y + uy * i * 16;
          ctx.beginPath();
          ctx.moveTo(px - uy * 4, py + ux * 4);
          ctx.lineTo(px + uy * 4, py - ux * 4);
          ctx.stroke();
        }
      }
      ctx.restore();

      // 爪子（沿着绳子方向）
      const ang = h.mode === 'swing' ? h.angle : Math.atan2(h.dir.x, h.dir.y);

      ctx.save();
      ctx.translate(tip.x, tip.y);
      ctx.rotate(-ang);

      ctx.strokeStyle = '#c8a86c';
      ctx.fillStyle = '#b8955a';
      ctx.lineWidth = 3.4;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';

      ctx.beginPath();
      ctx.moveTo(0, -10);
      ctx.lineTo(0, 2);
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(-1, 2);
      ctx.quadraticCurveTo(-4, 10, -9, 17);
      ctx.moveTo(1, 2);
      ctx.quadraticCurveTo(4, 10, 9, 17);
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(0, -11, 3.4, 0, Math.PI * 2);
      ctx.fillStyle = '#d9bb82';
      ctx.fill();

      if (h.item) {
        ctx.globalAlpha = 0.5;
        ctx.strokeStyle = '#ffe9a8';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(0, 12, 12, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.restore();
    }

    drawMiner(ctx) {
      const t = this.time;
      const px = PIVOT.x;
      const py = PIVOT.y;
      const bob = Math.sin(t * 1.5) * 1.2;
      const bodyTop = py - 26 + bob;

      // 角色周围的柔光
      ctx.save();
      const aura = ctx.createRadialGradient(px, py - 30, 4, px, py - 30, 78);
      aura.addColorStop(0, 'rgba(255, 170, 220, 0.22)');
      aura.addColorStop(1, 'rgba(255, 170, 220, 0)');
      ctx.fillStyle = aura;
      ctx.beginPath();
      ctx.arc(px, py - 30, 78, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      // 地面阴影
      ctx.save();
      ctx.fillStyle = 'rgba(0, 0, 0, 0.32)';
      ctx.beginPath();
      ctx.ellipse(px, SURFACE_Y + 6, 42, 9, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      // 腿
      ctx.save();
      ctx.strokeStyle = '#28354d';
      ctx.lineWidth = 10;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(px - 8, bodyTop + 32);
      ctx.lineTo(px - 14, SURFACE_Y + 2);
      ctx.moveTo(px + 8, bodyTop + 32);
      ctx.lineTo(px + 14, SURFACE_Y + 2);
      ctx.stroke();

      // 靴子
      ctx.fillStyle = '#1f1a14';
      roundRectPath(ctx, px - 23, SURFACE_Y - 1, 20, 9, 3);
      ctx.fill();
      roundRectPath(ctx, px + 3, SURFACE_Y - 1, 20, 9, 3);
      ctx.fill();
      ctx.restore();

      // 身体（背带裤）
      ctx.save();
      const bodyGrad = ctx.createLinearGradient(px - 18, bodyTop, px + 18, bodyTop + 44);
      bodyGrad.addColorStop(0, '#4b6fa8');
      bodyGrad.addColorStop(1, '#2f4a76');
      roundRectPath(ctx, px - 17, bodyTop, 34, 40, 12);
      ctx.fillStyle = bodyGrad;
      ctx.fill();
      ctx.strokeStyle = 'rgba(10, 20, 36, 0.7)';
      ctx.lineWidth = 2;
      ctx.stroke();

      // 背带
      ctx.strokeStyle = '#3a5b8c';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(px - 11, bodyTop + 2);
      ctx.lineTo(px - 8, bodyTop + 16);
      ctx.moveTo(px + 11, bodyTop + 2);
      ctx.lineTo(px + 8, bodyTop + 16);
      ctx.stroke();

      // 纽扣
      ctx.fillStyle = '#e7c67a';
      circlePath(ctx, px - 8, bodyTop + 18, 1.8);
      ctx.fill();
      circlePath(ctx, px + 8, bodyTop + 18, 1.8);
      ctx.fill();

      // 手臂
      ctx.strokeStyle = '#d9a878';
      ctx.lineWidth = 7;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(px - 15, bodyTop + 8);
      ctx.lineTo(px - 20, py + 6);
      ctx.moveTo(px + 15, bodyTop + 8);
      ctx.lineTo(px + 20, py + 6);
      ctx.stroke();
      ctx.restore();

      // 头
      const headY = bodyTop - 12;
      ctx.save();
      ctx.fillStyle = '#f3c9a1';
      circlePath(ctx, px, headY, 13);
      ctx.fill();
      ctx.strokeStyle = 'rgba(90, 60, 40, 0.55)';
      ctx.lineWidth = 1.5;
      ctx.stroke();

      // 胡子
      ctx.fillStyle = '#f4f1ea';
      ctx.beginPath();
      ctx.moveTo(px - 10, headY + 4);
      ctx.quadraticCurveTo(px, headY + 20, px + 10, headY + 4);
      ctx.quadraticCurveTo(px, headY + 10, px - 10, headY + 4);
      ctx.fill();

      // 眼睛
      ctx.fillStyle = '#2b2118';
      circlePath(ctx, px - 4.5, headY - 2, 1.7);
      ctx.fill();
      circlePath(ctx, px + 4.5, headY - 2, 1.7);
      ctx.fill();

      // 安全帽
      const helmet = ctx.createLinearGradient(px - 16, headY - 16, px + 16, headY - 4);
      helmet.addColorStop(0, '#ffd15c');
      helmet.addColorStop(1, '#e08e0b');
      ctx.fillStyle = helmet;
      ctx.beginPath();
      ctx.arc(px, headY - 2, 14.5, Math.PI * 1.02, Math.PI * 1.98);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = 'rgba(120, 70, 0, 0.6)';
      ctx.lineWidth = 1.6;
      ctx.stroke();

      // 帽檐
      ctx.fillStyle = '#c9870a';
      roundRectPath(ctx, px - 20, headY - 4, 40, 4.5, 2);
      ctx.fill();

      // 头灯
      const lampGlow = 0.55 + Math.sin(t * 2.4) * 0.2;
      ctx.save();
      ctx.globalAlpha = lampGlow;
      ctx.shadowColor = '#fff2b0';
      ctx.shadowBlur = 14;
      ctx.fillStyle = '#fff7cf';
      circlePath(ctx, px, headY - 11, 3.2);
      ctx.fill();
      ctx.restore();
      ctx.restore();

      // 绞盘（在身前）
      ctx.save();
      ctx.translate(px, py);
      ctx.fillStyle = '#332412';
      circlePath(ctx, 0, 0, 13);
      ctx.fill();
      ctx.strokeStyle = '#a8823f';
      ctx.lineWidth = 2.4;
      circlePath(ctx, 0, 0, 13);
      ctx.stroke();

      const spokes = 6;
      const spin = this.hook.len * 0.05;
      ctx.strokeStyle = '#8a6a37';
      ctx.lineWidth = 2;
      for (let i = 0; i < spokes; i++) {
        const a = spin + (i / spokes) * Math.PI * 2;
        ctx.beginPath();
        ctx.moveTo(Math.cos(a) * 4, Math.sin(a) * 4);
        ctx.lineTo(Math.cos(a) * 11, Math.sin(a) * 11);
        ctx.stroke();
      }

      ctx.fillStyle = '#c8a86c';
      circlePath(ctx, 0, 0, 3.6);
      ctx.fill();
      ctx.restore();
    }

    drawParticles(ctx) {
      for (const p of this.particles) {
        const a = Math.max(0, Math.min(1, p.life / p.maxLife));
        ctx.globalAlpha = a;
        ctx.fillStyle = p.color;
        if (p.type === 'heart') {
          ctx.save();
          ctx.translate(p.x, p.y);
          ctx.rotate(p.rot || 0);
          this.heartPath(ctx, p.size * (0.6 + a * 0.5));
          ctx.fill();
          ctx.restore();
        } else {
          circlePath(ctx, p.x, p.y, p.size * (0.5 + a * 0.7));
          ctx.fill();
        }
      }
      ctx.globalAlpha = 1;
    }

    drawFloaters(ctx) {
      ctx.save();
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      for (const f of this.floaters) {
        const a = Math.max(0, Math.min(1, f.life / f.maxLife));
        ctx.globalAlpha = a;
        ctx.font = `bold ${f.size}px "Segoe UI", "PingFang SC", sans-serif`;
        ctx.lineWidth = 4;
        ctx.strokeStyle = 'rgba(0, 0, 0, 0.6)';
        ctx.strokeText(f.text, f.x, f.y);
        ctx.fillStyle = f.color;
        ctx.fillText(f.text, f.x, f.y);
      }
      ctx.restore();
    }
  }

  // ---------------- 启动 ----------------
  function boot() {
    try {
      window.goldMiner = new GoldMiner();
    } catch (err) {
      console.error('[GoldMiner] 初始化失败', err);
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})();
