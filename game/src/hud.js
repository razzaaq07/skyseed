// The HUD and every screen around the game: the shard pips, tower height, seed count, frost clock
// and score at the top, the hotbar along the bottom, toasts, and the title, pause and end panels.
// All of it is DOM on top of the canvas, so the text stays crisp at any window size.
import { DAY_LENGTH, SHARDS, SLOTS } from './config.js';

function timeLeft(seconds) {
  const whole = Math.max(0, Math.ceil(seconds));
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, '0')}`;
}

export class Hud {
  constructor() {
    const byId = (id) => document.getElementById(id);
    this.el = {
      title: byId('title'),
      hud: byId('hud'),
      pause: byId('pause'),
      end: byId('end'),
      pips: byId('pips'),
      tower: byId('tower'),
      seeds: byId('seeds'),
      clock: byId('clock'),
      clockBar: byId('clockBar'),
      clockCard: byId('clockCard'),
      score: byId('score'),
      hotbar: byId('hotbar'),
      toast: byId('toast'),
      seedTag: byId('seedTag'),
      frost: byId('frost'),
      endEyebrow: byId('endEyebrow'),
      endTitle: byId('endTitle'),
      endWhy: byId('endWhy'),
      tally: byId('tally'),
    };
    this.toastTimer = 0;
    this.selected = 1;
    this.pips = [];
    this.slots = [];
    this.buildPips();
    this.buildHotbar();
  }

  buildPips() {
    for (let i = 0; i < SHARDS; i += 1) {
      const pip = document.createElement('span');
      pip.className = 'pip';
      this.el.pips.appendChild(pip);
      this.pips.push(pip);
    }
  }

  buildHotbar() {
    SLOTS.forEach((slot, index) => {
      const el = document.createElement('div');
      el.className = 'slot';
      const num = document.createElement('span');
      num.className = 'num';
      num.textContent = String(index + 1);
      const swatch = document.createElement('span');
      swatch.className = 'swatch';
      if (slot.kind === 'tool') {
        swatch.style.background = 'linear-gradient(135deg,#e6eef9,#8fa2bb)';
        swatch.style.position = 'relative';
        swatch.innerHTML = '<span style="position:absolute;inset:11px 3px;height:4px;border-radius:2px;background:#5a6b82;transform:rotate(-38deg)"></span>';
      } else if (slot.kind === 'seed') {
        swatch.style.background = 'linear-gradient(160deg,#cdf58a,#7cc44a)';
        swatch.style.borderRadius = '50% 50% 46% 46%';
      } else {
        swatch.style.background = slot.color;
      }
      const name = document.createElement('span');
      name.className = 'name';
      name.textContent = slot.kind === 'seed' ? 'Seed' : slot.name.split(' ')[0];
      el.append(num, swatch, name);
      this.el.hotbar.appendChild(el);
      this.slots.push(el);
    });
    this.select(1);
  }

  select(index) {
    this.selected = index;
    this.slots.forEach((el, i) => el.classList.toggle('sel', i === index));
  }

  setMode(mode) {
    this.el.title.hidden = mode !== 'title';
    this.el.hud.hidden = !(mode === 'play' || mode === 'paused');
    this.el.pause.hidden = mode !== 'paused';
    this.el.end.hidden = mode !== 'win' && mode !== 'lose';
    this.el.frost.style.opacity = mode === 'play' ? this.frostLevel ?? 0 : 0;
  }

  /** A short line of feedback above the hotbar. */
  toast(text) {
    this.el.toast.textContent = text;
    this.el.toast.classList.add('show');
    this.toastTimer = 2.6;
  }

  update(game) {
    if (this.toastTimer > 0) {
      this.toastTimer -= game.lastDt;
      if (this.toastTimer <= 0) this.el.toast.classList.remove('show');
    }
    const collected = game.shardsCollected();
    this.pips.forEach((pip, i) => pip.classList.toggle('on', i < collected));
    this.el.tower.textContent = String(game.growth.tallest());
    this.el.seeds.textContent = String(game.seeds);
    this.el.score.textContent = String(game.score());
    this.el.clock.textContent = timeLeft(game.timeLeft);
    this.el.clockBar.style.width = `${Math.max(0, Math.min(1, game.timeLeft / DAY_LENGTH)) * 100}%`;
    this.el.clockCard.classList.toggle('low', game.timeLeft < 30);
    this.frostLevel = game.frost;
    this.el.frost.style.opacity = game.mode === 'play' ? game.frost : 0;
    this.select(game.slot);
    this.el.seedTag.textContent = `SEED ${game.seed}`;
  }

  showTitle(seed) {
    this.el.seedTag.textContent = `SEED ${seed}`;
    this.setMode('title');
  }

  showEnd(kind, game, reason) {
    const win = kind === 'win';
    this.el.endEyebrow.textContent = win ? 'Sky Crystal reached' : 'Run over';
    this.el.endTitle.textContent = win ? 'You touched the sky' : kind === 'frost' ? 'Night frost' : 'Lost to the wind';
    this.el.endWhy.textContent = reason;
    const t = game.tally();
    this.el.tally.innerHTML = '';
    const rows = [
      ['Sky Shards', `${t.shards} / ${SHARDS}`, `${t.shardPoints}`],
      ['Tower height', `${t.tower} blocks`, `${t.towerPoints}`],
      ['Blocks grown', `${t.grown}`, `${t.grownPoints}`],
    ];
    for (const [name, detail, points] of rows) {
      const label = document.createElement('span');
      label.textContent = `${name} · ${detail}`;
      const value = document.createElement('b');
      value.textContent = points;
      this.el.tally.append(label, value);
    }
    const totalLabel = document.createElement('span');
    totalLabel.className = 'total';
    totalLabel.textContent = 'Final score';
    const totalValue = document.createElement('b');
    totalValue.className = 'total';
    totalValue.textContent = String(t.total);
    this.el.tally.append(totalLabel, totalValue);
    this.setMode(win ? 'win' : 'lose');
  }
}

export { timeLeft };
