    if (move.kind === 'heal') {
      enemy.hp = Math.min(enemy.maxHp, enemy.hp + move.amount);
      addLog(`${josa(enemy.name, 'i')} ${move.label}. 체력을 ${move.amount} 회복했다.`, 'enemy');
      return;
    }
    if (move.kind === 'buff') {
      enemy.atk += move.amount;
      if (enemy.id === 'goblinKing') enemy.enraged = true;
      if (enemy.id === 'shadowKnight') enemy.buffed = true;
      addLog(`${josa(enemy.name, 'i')} ${move.label}. 공격력이 ${move.amount} 올라갔다!`, 'enemy');
      return;
    }

    const s = getStats(p);
    let def = s.def;
    if (battle.guard) def *= 2;
    let dmg = Math.max(1, Math.round(enemy.atk * (move.power || 1) - def + randInt(-1, 1)));
    if (battle.defend) dmg = Math.max(1, Math.floor(dmg * 0.5));

    p.hp = Math.max(0, p.hp - dmg);
    addLog(`${enemy.name}의 ${move.label}! ${p.name}에게 ${dmg} 피해.`, 'enemy');

    if (move.mpDrain) {
      p.mp = Math.max(0, p.mp - move.mpDrain);
      addLog(`차가운 기운이 스며든다. MP ${move.mpDrain} 감소.`, 'system');
    }
    if (move.heal) {
      enemy.hp = Math.min(enemy.maxHp, enemy.hp + move.heal);
      addLog(`${josa(enemy.name, 'i')} 생명력을 빨아들여 ${move.heal} 회복했다.`, 'enemy');
    }

    if (p.hp <= 0) {
      playerDefeated();
    }
  }

  function endRound() {
    if (!battle || battle.over) return;
    battle.guard = false;
    battle.defend = false;
    battle.round += 1;
    battle.busy = false;
    battle.menu = 'main';
    const chip = $('#turn-chip');
    if (chip) chip.textContent = `${battle.round}턴`;
    renderBattleActions();
    renderLog();
    updateHUD();
  }

  function playerDefeated() {
    if (!battle || battle.over) return;
    battle.over = true;
    battle.busy = true;
    addLog(`${josa(state.player.name, 'i')} 바닥에 무릎을 꿇었다…`, 'enemy');
    renderLog();
    renderBattleActions();
    updateHUD();
    stopCanvasLoop();
    setTimeout(showGameOver, 950);
  }

  function endBattle() {
    stopCanvasLoop();
    battle = null;
    canvas = null;
    ctx = null;
  }

  function finishBattle() {
    if (!battle) return;
    stopCanvasLoop();
    const meta = battle.meta;
    const p = state.player;

    let exp = 0;
    let coins = 0;
    const drops = [];
    battle.enemies.forEach((enemy) => {
      exp += enemy.exp;
      coins += enemy.coins;
      let drop = null;
      if (enemy.boss) {
        drop = enemy.id === 'goblinKing' ? 'herb' : Math.random() < 0.5 ? 'mana' : 'potion';
      } else {
        const roll = Math.random();
        if (roll < 0.22) drop = 'potion';
        else if (roll < 0.36) drop = 'mana';
        else if (roll < 0.44) drop = 'herb';
      }
      if (drop) {
        p.items[drop] = (p.items[drop] || 0) + 1;
        drops.push(drop);
      }
    });

    p.exp += exp;
    p.coins += coins;

    let ups = 0;
    while (p.exp >= expNeeded(p.level)) {
      p.exp -= expNeeded(p.level);
      p.level += 1;
      ups += 1;
    }
    if (ups > 0) {
      const s = getStats(p);
      p.hp = s.maxHp;
      p.mp = s.maxMp;
    }

    let finalBoss = false;
    let fragmentLine = '';
    if (meta.isBoss) {
      const reward = BOSS_REWARDS[meta.room.boss];
      if (reward) {
        p.fragments = Math.min(3, p.fragments + reward.fragment);
        fragmentLine = reward.line;
        if (reward.final) finalBoss = true;
      }
      state.progress.stage += 1;
      state.progress.room = 0;
    } else {
      state.progress.room = Math.min(2, state.progress.room + 1);
    }

    clampVitals();
    scene = 'dungeon';
    state.scene = 'dungeon';
    saveGame();
    updateHUD();

    const dropCounts = {};
    drops.forEach((id) => { dropCounts[id] = (dropCounts[id] || 0) + 1; });
    const dropText = Object.keys(dropCounts)
      .map((id) => `${ITEMS[id].name} × ${dropCounts[id]}`)
      .join(', ');

    const body = `
      <div class="reward-grid">
        <div class="reward-cell"><span>경험치</span><b>+${exp}</b></div>
        <div class="reward-cell"><span>코인</span><b>+${coins}</b></div>
      </div>
      ${ups > 0 ? `<p class="levelup">레벨 업! <b>Lv.${p.level}</b> 달성 — 최대 HP, 최대 MP, 공격력, 방어력이 올랐습니다.<br>체력과 마나가 가득 찼습니다.</p>` : ''}
      ${fragmentLine ? `<p class="reward-text">${esc(fragmentLine)}</p>` : ''}
      ${dropText ? `<p class="reward-drops">획득 아이템: ${esc(dropText)}</p>` : ''}
    `;

    openModal({
      title: meta.isBoss ? '보스 격파' : '전투 승리',
      body,
      dismissible: false,
      actions: [{
        label: finalBoss ? '별의 조각을 쥔다' : '계속',
        primary: true,
        onClick: () => {
          endBattle();
          if (finalBoss) finishGame();
          else renderDungeon();
        }
      }]
    });
  }

  /* ---------------------------------------------------------
     Ending / game over
  --------------------------------------------------------- */

  function finishGame() {
    if (!state) return;
    endBattle();
    scene = 'ending';
    state.scene = 'ending';
    state.completed = true;
    state.player.fragments = 3;
    clampVitals();
    saveGame();
    updateHUD();
    renderEnding();
  }

  function renderEnding() {
    if (!state) return;
    endBattle();
    scene = 'ending';
    state.scene = 'ending';
    state.completed = true;
    const p = state.player;
    stageEl.innerHTML = `
      <section class="screen ending-screen">
        <div class="ending-star" aria-hidden="true">✦</div>
        <p class="eyebrow">아스텔 왕국 · 여정의 끝</p>
        <h2>별이 다시 빛난다</h2>
        <div class="ending-copy">
          ${STORIES.ending.map((line) => `<p>${esc(line)}</p>`).join('')}
        </div>
        <div class="ending-stats">
          <span class="ending-stat">이름 <b>${esc(p.name)}</b></span>
          <span class="ending-stat">레벨 <b>${p.level}</b></span>
          <span class="ending-stat">별의 파편 <b>${p.fragments}</b></span>
          <span class="ending-stat">코인 <b>${p.coins}</b></span>
        </div>
        <div class="ending-actions">
          <button class="btn btn-primary" type="button" data-act="home">마을로 돌아가기</button>
          <button class="btn btn-ghost" type="button" data-act="restart">처음부터</button>
        </div>
      </section>
    `;
    $('[data-act="home"]', stageEl).addEventListener('click', () => enterTown());
    $('[data-act="restart"]', stageEl).addEventListener('click', () => {
      state = null;
      renderStart();
    });
    updateHUD();
  }

  function showGameOver() {
    if (!state) {
      renderStart();
      return;
    }
    endBattle();
    scene = 'gameover';
    stageEl.innerHTML = `
      <section class="screen gameover-screen">
        <div class="gameover-mark" aria-hidden="true">✕</div>
        <p class="eyebrow">어둠이 내려앉는다</p>
        <h2>게임 오버</h2>
        <p class="lede">${esc(STORIES.gameover)}</p>
        <div class="ending-stats">
          <span class="ending-stat">${esc(state.player.name)} <b>Lv.${state.player.level}</b></span>
          <span class="ending-stat">별의 파편 <b>${state.player.fragments}/3</b></span>
        </div>
        <div class="ending-actions">
          <button class="btn btn-primary" type="button" data-act="retry">마지막 저장 지점에서</button>
          <button class="btn btn-ghost" type="button" data-act="restart">처음부터 시작</button>
        </div>
      </section>
    `;
    $('[data-act="retry"]', stageEl).addEventListener('click', retryFromSave);
    $('[data-act="restart"]', stageEl).addEventListener('click', () => {
      state = null;
      renderStart();
    });
    updateHUD();
  }

  function retryFromSave() {
    const saved = normalizeSave(readSave());
    if (!saved) {
      showToast('저장 기록이 없습니다. 처음부터 시작합니다.');
      renderStart();
      return;
    }
    state = saved;
    const s = getStats(state.player);
    state.player.hp = s.maxHp;
    state.player.mp = s.maxMp;

    if (state.scene === 'ending') {
      renderEnding();
      return;
    }
    if (state.scene === 'dungeon') {
      if (state.progress.stage >= 3) {
        finishGame();
        return;
      }
      scene = 'dungeon';
      state.scene = 'dungeon';
      saveGame();
      updateHUD();
      renderDungeon();
      showToast('저장 지점에서 다시 일어섰습니다. 체력이 회복되었습니다.');
      return;
    }
    enterTown({ save: true });
    showToast('저장 지점에서 다시 일어섰습니다. 체력이 회복되었습니다.');
  }

  /* ---------------------------------------------------------
     Canvas rendering
  --------------------------------------------------------- */

  const STARS = Array.from({ length: 92 }, () => ({
    x: Math.random(),
    y: Math.random(),
    r: 0.7 + Math.random() * 1.6,
    p: Math.random() * Math.PI * 2,
    warm: Math.random() < 0.22
  }));

  function setupCanvas() {
    canvas = $('#battle-canvas');
    if (!canvas) return;
    fitCanvas();
  }

  function fitCanvas() {
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    if (rect.width < 2 || rect.height < 2) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    cw = Math.round(rect.width);
    ch = Math.round(rect.height);
    canvas.width = Math.round(cw * dpr);
    canvas.height = Math.round(ch * dpr);
    ctx = canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    drawBattle(performance.now() / 1000);
  }

  function startCanvasLoop() {
    stopCanvasLoop();
    const loop = (time) => {
      if (!battle || !canvas || !ctx) return;
      drawBattle(time / 1000);
      canvasRAF = requestAnimationFrame(loop);
    };
    canvasRAF = requestAnimationFrame(loop);
  }

  function stopCanvasLoop() {
    if (canvasRAF) cancelAnimationFrame(canvasRAF);
    canvasRAF = 0;
  }

  function roundRect(x, y, w, h, r) {
    const radius = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + radius, y);
    ctx.arcTo(x + w, y, x + w, y + h, radius);
    ctx.arcTo(x + w, y + h, x, y + h, radius);
    ctx.arcTo(x, y + h, x, y, radius);
    ctx.arcTo(x, y, x + w, y, radius);
    ctx.closePath();
  }

  function drawBattle(t) {
    if (!ctx || !battle) return;
    const W = cw;
    const H = ch;
    const tint = (battle.meta && battle.meta.zone && battle.meta.zone.color) || '#9ad8ff';

    const sky = ctx.createLinearGradient(0, 0, 0, H);
    sky.addColorStop(0, '#070b18');
    sky.addColorStop(0.55, '#141a33');
    sky.addColorStop(1, '#090c17');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, W, H);

    const glow = ctx.createRadialGradient(W * 0.62, H * 0.36, 0, W * 0.62, H * 0.36, W * 0.55);
    glow.addColorStop(0, hexA(tint, 0.22));
    glow.addColorStop(1, hexA(tint, 0));
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, W, H);

    STARS.forEach((star) => {
      const alpha = 0.25 + 0.5 * Math.abs(Math.sin(t * 0.65 + star.p));
      ctx.globalAlpha = alpha;
      ctx.fillStyle = star.warm ? '#ffe7b0' : '#dfeaff';
      ctx.beginPath();
      ctx.arc(star.x * W, star.y * H * 0.62, star.r * (W / 900 + 0.55), 0, Math.PI * 2);
      ctx.fill();
    });
    ctx.globalAlpha = 1;

    const mx = W * 0.11;
    const my = H * 0.2;
    const mr = Math.min(W, H) * 0.065;
    const moonGlow = ctx.createRadialGradient(mx, my, 0, mx, my, mr * 3.4);
    moonGlow.addColorStop(0, 'rgba(255,245,210,0.44)');
    moonGlow.addColorStop(0.35, 'rgba(255,235,180,0.14)');
    moonGlow.addColorStop(1, 'rgba(255,235,180,0)');
    ctx.fillStyle = moonGlow;
    ctx.beginPath();
    ctx.arc(mx, my, mr * 3.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#f2e3b5';
    ctx.beginPath();
    ctx.arc(mx, my, mr, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(180,155,100,0.32)';
    ctx.beginPath();
    ctx.arc(mx - mr * 0.25, my - mr * 0.2, mr * 0.22, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(mx + mr * 0.3, my + mr * 0.24, mr * 0.14, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = 'rgba(14,20,40,0.92)';
    ctx.beginPath();
    ctx.moveTo(0, H * 0.7);
    ctx.lineTo(W * 0.1, H * 0.64);
    ctx.lineTo(W * 0.22, H * 0.69);
    ctx.lineTo(W * 0.34, H * 0.63);
    ctx.lineTo(W * 0.47, H * 0.68);
    ctx.lineTo(W * 0.6, H * 0.62);
    ctx.lineTo(W * 0.72, H * 0.68);
    ctx.lineTo(W * 0.86, H * 0.63);
    ctx.lineTo(W, H * 0.67);
    ctx.lineTo(W, H);
    ctx.lineTo(0, H);
    ctx.closePath();
    ctx.fill();

    const ground = ctx.createLinearGradient(0, H * 0.69, 0, H);
    ground.addColorStop(0, '#0c1122');
    ground.addColorStop(1, '#05070f');
    ctx.fillStyle = ground;
    ctx.fillRect(0, H * 0.69, W, H * 0.31);
    ctx.fillStyle = hexA(tint, 0.2);
    ctx.fillRect(0, H * 0.69, W, 1.4);

    const fog = ctx.createLinearGradient(0, H * 0.55, 0, H * 0.8);
    fog.addColorStop(0, hexA(tint, 0));
    fog.addColorStop(0.72, hexA(tint, 0.07));
    fog.addColorStop(1, hexA(tint, 0));
    ctx.fillStyle = fog;
    ctx.fillRect(0, H * 0.55, W, H * 0.25);

    drawPlayer(W * 0.15, H * 0.75, Math.min(W * 0.14, H * 0.33), t);

    const enemies = battle.enemies;
    const n = enemies.length;
    const positions = n === 1 ? [0.64] : n === 2 ? [0.53, 0.81] : [0.4, 0.62, 0.84];
    const baseSize = Math.min(W * 0.165, H * 0.33);
    const scaleFactor = n === 1 ? 1 : n === 2 ? 0.9 : 0.76;

    enemies.forEach((enemy, index) => {
      const x = W * positions[index];
      const y = H * 0.74;
      const size = baseSize * scaleFactor * (enemy.boss ? 1.22 : 1);
      const bob = Math.sin(t * 1.8 + index * 1.7) * size * 0.018;
      drawEnemy(enemy, x, y + bob, size, t);
    });
  }

  function drawEnemy(enemy, x, y, size, t) {
    ctx.save();
    ctx.globalAlpha = enemy.hp > 0 ? 1 : 0.18;
    ctx.translate(x, y);

    if (enemy.boss) {
      const aura = ctx.createRadialGradient(0, -size * 0.55, 0, 0, -size * 0.55, size * 1.25);
      aura.addColorStop(0, hexA(enemy.tone, 0.24));
      aura.addColorStop(1, hexA(enemy.tone, 0));
      ctx.fillStyle = aura;
      ctx.fillRect(-size * 1.4, -size * 2, size * 2.8, size * 2.1);
    }

    ctx.fillStyle = 'rgba(0,0,0,0.42)';
    ctx.beginPath();
    ctx.ellipse(0, 0, size * 0.6, size * 0.09, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.scale(size, size);
    switch (enemy.art) {
      case 'goblin': artGoblin(enemy.tone, false); break;
      case 'archer': artGoblin(enemy.tone, true); break;
      case 'slime': artSlime(enemy.tone, t); break;
      case 'king': artKing(enemy.tone, t); break;
      case 'bat': artBat(enemy.tone, t); break;
      case 'spirit': artSpirit(enemy.tone, t, false); break;
      case 'witch': artWitch(enemy.tone, t); break;
      case 'wraith': artSpirit(enemy.tone, t, true); break;
      case 'knight': artKnight(enemy.tone, false); break;
      case 'shadowknight': artKnight(enemy.tone, true); break;
      default: artSlime(enemy.tone, t);
    }
    ctx.restore();

    ctx.save();
    if (enemy.hp > 0) {
      drawEnemyBar(enemy, x, y - size * 1.52, Math.min(size * 1.8, cw * 0.24));
    } else {
      ctx.globalAlpha = 0.5;
      ctx.textAlign = 'center';
      ctx.fillStyle = '#8b95b8';
      ctx.font = `600 ${Math.max(9, Math.min(12, cw * 0.017))}px ${getComputedStyle(document.body).fontFamily}`;
      ctx.fillText('쓰러짐', x, y - size * 0.25);
    }
    ctx.restore();
  }

  function drawEnemyBar(enemy, x, y, w) {
    const h = Math.max(5, Math.min(8, ch * 0.022));
    const font = Math.max(9, Math.min(13, cw * 0.019));
    const barY = y + font * 0.35;

    ctx.textAlign = 'center';
    ctx.font = `600 ${font}px ${getComputedStyle(document.body).fontFamily}`;
    ctx.fillStyle = enemy.boss ? '#ffd7dc' : '#e6ecff';
    ctx.fillText(enemy.name, x, y);

    ctx.fillStyle = 'rgba(4,7,15,0.72)';
    roundRect(x - w / 2, barY, w, h, h / 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.16)';
    ctx.lineWidth = 1;
    ctx.stroke();

    const ratio = clamp(enemy.hp / enemy.maxHp, 0, 1);
    if (ratio > 0) {
      const grad = ctx.createLinearGradient(x - w / 2, 0, x + w / 2, 0);
      grad.addColorStop(0, '#8e2637');
      grad.addColorStop(1, '#e15a6d');
      ctx.fillStyle = grad;
      roundRect(x - w / 2 + 1, barY + 1, Math.max(2, (w - 2) * ratio), h - 2, (h - 2) / 2);
      ctx.fill();
    }

    if (enemy.poison) {
      ctx.fillStyle = '#a9d67f';
      ctx.beginPath();
      ctx.arc(x - w / 2 - 6, barY + h / 2, Math.max(2.5, h * 0.55), 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.textAlign = 'left';
    ctx.font = `500 ${Math.max(8, font - 3)}px ${getComputedStyle(document.body).fontFamily}`;
    ctx.fillStyle = 'rgba(220,228,250,0.72)';
    ctx.fillText(`${Math.max(0, Math.ceil(enemy.hp))}`, x + w / 2 - ctx.measureText(`${Math.max(0, Math.ceil(enemy.hp))}`).width, barY + h + font * 0.85);
  }

  function drawPlayer(x, y, size, t) {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(size, size);

    ctx.fillStyle = 'rgba(0,0,0,0.45)';
    ctx.beginPath();
    ctx.ellipse(0, 0, 0.6, 0.1, 0, 0, Math.PI * 2);
    ctx.fill();

    const sway = Math.sin(t * 1.6) * 0.02;

    // cape
    ctx.fillStyle = '#17213b';
    ctx.beginPath();
    ctx.moveTo(-0.06 + sway, -0.95);
    ctx.quadraticCurveTo(-0.56, -0.45, -0.42, -0.02);
    ctx.lineTo(0.16, -0.02);
    ctx.quadraticCurveTo(-0.08, -0.42, -0.06 + sway, -0.95);
    ctx.fill();

    // legs
    ctx.strokeStyle = '#26314d';
    ctx.lineWidth = 0.09;
    ctx.beginPath();
    ctx.moveTo(-0.12, -0.2);
    ctx.lineTo(-0.17, 0);
    ctx.moveTo(0.12, -0.2);
    ctx.lineTo(0.2, 0);
    ctx.stroke();

    // torso
    ctx.fillStyle = '#2d3a5c';
    ctx.beginPath();
    ctx.moveTo(-0.26, -0.7);
    ctx.quadraticCurveTo(0, -0.82, 0.28, -0.66);
    ctx.lineTo(0.2, -0.26);
    ctx.quadraticCurveTo(0, -0.16, -0.2, -0.27);
    ctx.closePath();
    ctx.fill();

    // scale trim
    ctx.fillStyle = 'rgba(127,192,158,0.55)';
    ctx.beginPath();
    ctx.moveTo(-0.22, -0.34);
    ctx.quadraticCurveTo(0, -0.24, 0.22, -0.34);
    ctx.lineTo(0.18, -0.28);
    ctx.quadraticCurveTo(0, -0.19, -0.18, -0.28);
    ctx.closePath();
    ctx.fill();

    // head + helmet
    ctx.fillStyle = '#445274';
    ctx.beginPath();
    ctx.arc(0, -0.86, 0.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#26314d';
    ctx.beginPath();
    ctx.moveTo(-0.21, -0.9);
    ctx.quadraticCurveTo(0, -1.14, 0.21, -0.9);
    ctx.lineTo(0.18, -0.98);
    ctx.quadraticCurveTo(0, -1.6, -0.18, -0.98);
    ctx.closePath();
    ctx.fill();

    // snake eyes
    ctx.fillStyle = '#f3cf72';
    ctx.beginPath();
    ctx.ellipse(-0.075, -0.86, 0.035, 0.022, -0.25, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(0.075, -0.86, 0.035, 0.022, 0.25, 0, Math.PI * 2);
    ctx.fill();

    // shield arm
    ctx.fillStyle = '#20304f';
    ctx.beginPath();
    ctx.ellipse(-0.3, -0.5, 0.1, 0.19, -0.2, 0, Math.PI * 2);
    ctx.fill();

    // sword
    ctx.strokeStyle = '#cfdcff';
    ctx.lineWidth = 0.045;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(0.24, -0.48);
    ctx.lineTo(0.66, -1.02);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(233,196,106,0.8)';
    ctx.lineWidth = 0.016;
    ctx.beginPath();
    ctx.moveTo(0.26, -0.5);
    ctx.lineTo(0.65, -1.01);
    ctx.stroke();
    ctx.strokeStyle = '#6f7fa6';
    ctx.lineWidth = 0.04;
    ctx.beginPath();
    ctx.moveTo(0.16, -0.44);
    ctx.lineTo(0.32, -0.52);
    ctx.stroke();

    if (battle && (battle.guard || battle.defend)) {
      ctx.strokeStyle = battle.guard ? 'rgba(154,216,255,0.8)' : 'rgba(233,196,106,0.65)';
      ctx.lineWidth = 0.035;
      ctx.beginPath();
      ctx.arc(0, -0.5, 0.72, 0, Math.PI * 2);
      ctx.stroke();
    }

    ctx.restore();
  }

  function artGoblin(tone, archer) {
    ctx.strokeStyle = '#40512f';
    ctx.lineWidth = 0.1;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-0.1, -0.17);
    ctx.lineTo(-0.16, 0);
    ctx.moveTo(0.12, -0.17);
    ctx.lineTo(0.18, 0);
    ctx.stroke();

    if (archer) {
      ctx.strokeStyle = '#c9a46a';
      ctx.lineWidth = 0.035;
      ctx.beginPath();
      ctx.arc(-0.42, -0.46, 0.27, -1.35, 1.35);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(-0.34, -0.69);
      ctx.lineTo(-0.34, -0.23);
      ctx.stroke();
    } else {
      ctx.strokeStyle = '#6d4b2f';
      ctx.lineWidth = 0.08;
      ctx.beginPath();
      ctx.moveTo(0.28, -0.3);
      ctx.lineTo(0.54, -0.84);
      ctx.stroke();
      ctx.fillStyle = '#8a6a43';
      ctx.beginPath();
      ctx.arc(0.56, -0.87, 0.1, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.fillStyle = '#4a5d38';
    ctx.beginPath();
    ctx.ellipse(0, -0.34, 0.26, 0.24, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = tone;
    ctx.beginPath();
    ctx.arc(0, -0.66, 0.21, 0, Math.PI * 2);
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(-0.17, -0.71);
    ctx.lineTo(-0.38, -0.9);
    ctx.lineTo(-0.1, -0.8);
    ctx.closePath();
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(0.17, -0.71);
    ctx.lineTo(0.38, -0.9);
    ctx.lineTo(0.1, -0.8);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#ffcf5c';
    ctx.beginPath();
    ctx.ellipse(-0.08, -0.68, 0.032, 0.04, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(0.08, -0.68, 0.032, 0.04, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = '#2b3321';
    ctx.lineWidth = 0.022;
    ctx.beginPath();
    ctx.moveTo(-0.07, -0.57);
    ctx.quadraticCurveTo(0, -0.52, 0.07, -0.57);
    ctx.stroke();

    if (archer) {
      ctx.fillStyle = '#5d7045';
      ctx.beginPath();
      ctx.ellipse(-0.24, -0.42, 0.12, 0.17, 0.3, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  function artSlime(tone, t) {
    const squash = 1 + Math.sin(t * 2.2) * 0.035;
    ctx.fillStyle = tone;
    ctx.beginPath();
    ctx.moveTo(-0.44, 0);
    ctx.bezierCurveTo(-0.56, -0.3 * squash, -0.26, -0.63 * squash, 0, -0.63 * squash);
    ctx.bezierCurveTo(0.28, -0.63 * squash, 0.56, -0.3 * squash, 0.44, 0);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = 'rgba(255,255,255,0.22)';
    ctx.beginPath();
    ctx.ellipse(-0.14, -0.42, 0.1, 0.06, -0.4, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#1c2a26';
    ctx.beginPath();
    ctx.ellipse(-0.12, -0.28, 0.05, 0.065, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(0.12, -0.28, 0.05, 0.065, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = 'rgba(28,42,38,0.75)';
    ctx.lineWidth = 0.02;
    ctx.beginPath();
    ctx.arc(0, -0.17, 0.08, 0.2, Math.PI - 0.2);
    ctx.stroke();

    ctx.fillStyle = 'rgba(127,214,164,0.5)';
    ctx.beginPath();
    ctx.arc(0.36, -0.08, 0.04, 0, Math.PI * 2);
    ctx.fill();
  }

  function artKing(tone, t) {
    // cape
    ctx.fillStyle = '#3c2545';
    ctx.beginPath();
    ctx.moveTo(-0.34, -0.7);
    ctx.quadraticCurveTo(-0.58, -0.2, -0.4, 0);
    ctx.lineTo(0.4, 0);
    ctx.quadraticCurveTo(0.58, -0.2, 0.34, -0.7);
    ctx.fill();

    // legs
    ctx.strokeStyle = '#43512f';
    ctx.lineWidth = 0.12;
    ctx.beginPath();
    ctx.moveTo(-0.14, -0.18);
    ctx.lineTo(-0.2, 0);
    ctx.moveTo(0.16, -0.18);
    ctx.lineTo(0.24, 0);
    ctx.stroke();

    // club
    ctx.strokeStyle = '#7a5534';
    ctx.lineWidth = 0.1;
    ctx.beginPath();
    ctx.moveTo(0.34, -0.3);
    ctx.lineTo(0.62, -0.84);
    ctx.stroke();
    ctx.fillStyle = '#8d6b43';
    ctx.beginPath();
    ctx.arc(0.65, -0.88, 0.13, 0, Math.PI * 2);
    ctx.fill();

    // body
    ctx.fillStyle = '#55663b';
    ctx.beginPath();
    ctx.ellipse(0, -0.36, 0.34, 0.3, 0, 0, Math.PI * 2);
    ctx.fill();

    // head
    ctx.fillStyle = tone;
    ctx.beginPath();
    ctx.arc(0, -0.74, 0.26, 0, Math.PI * 2);
    ctx.fill();

    // ears
    ctx.beginPath();
    ctx.moveTo(-0.22, -0.79);
    ctx.lineTo(-0.46, -1.02);
    ctx.lineTo(-0.12, -0.9);
    ctx.closePath();
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(0.22, -0.79);
    ctx.lineTo(0.46, -1.02);
    ctx.lineTo(0.12, -0.9);
    ctx.closePath();
    ctx.fill();

    // crown
    ctx.fillStyle = '#e9c46a';
    ctx.beginPath();
    ctx.moveTo(-0.24, -0.98);
    ctx.lineTo(-0.3, -1.2);
    ctx.lineTo(-0.1, -1.08);
    ctx.lineTo(0, -1.28);
    ctx.lineTo(0.1, -1.08);
    ctx.lineTo(0.3, -1.2);
    ctx.lineTo(0.24, -0.98);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#b3484f';
    ctx.beginPath();
    ctx.arc(0, -1.06, 0.035, 0, Math.PI * 2);
    ctx.fill();

    // eyes
    ctx.fillStyle = '#ff5c5c';
    ctx.beginPath();
    ctx.ellipse(-0.09, -0.76, 0.035, 0.045, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(0.09, -0.76, 0.035, 0.045, 0, 0, Math.PI * 2);
    ctx.fill();

    // mouth
    ctx.strokeStyle = '#2b3321';
    ctx.lineWidth = 0.025;
    ctx.beginPath();
    ctx.moveTo(-0.09, -0.63);
    ctx.quadraticCurveTo(0, -0.55, 0.09, -0.63);
    ctx.stroke();

    ctx.fillStyle = '#e9c46a';
    ctx.beginPath();
    ctx.arc(0, -0.42, 0.055, 0, Math.PI * 2);
    ctx.fill();
  }

  function artBat(tone, t) {
    const flap = Math.sin(t * 6) * 0.12;
    ctx.fillStyle = tone;
    ctx.beginPath();
    ctx.moveTo(-0.12, -0.5);
    ctx.quadraticCurveTo(-0.5, -0.78 - flap * 2, -0.62, -0.34);
    ctx.quadraticCurveTo(-0.4, -0.42, -0.28, -0.2);
    ctx.quadraticCurveTo(-0.2, -0.4, -0.12, -0.5);
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(0.12, -0.5);
    ctx.quadraticCurveTo(0.5, -0.78 - flap * 2, 0.62, -0.34);
    ctx.quadraticCurveTo(0.4, -0.42, 0.28, -0.2);
    ctx.quadraticCurveTo(0.2, -0.4, 0.12, -0.5);
    ctx.fill();

    ctx.fillStyle = '#33415e';
    ctx.beginPath();
    ctx.ellipse(0, -0.4, 0.15, 0.2, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = tone;
    ctx.beginPath();
    ctx.moveTo(-0.12, -0.55);
    ctx.lineTo(-0.14, -0.72);
    ctx.lineTo(-0.02, -0.58);
    ctx.closePath();
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(0.12, -0.55);
    ctx.lineTo(0.14, -0.72);
    ctx.lineTo(0.02, -0.58);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#ff7a8a';
    ctx.beginPath();
    ctx.arc(-0.055, -0.43, 0.027, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(0.055, -0.43, 0.027, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = 'rgba(143,211,255,0.28)';
    ctx.beginPath();
    ctx.arc(0, -0.4, 0.26, 0, Math.PI * 2);
    ctx.fill();
  }

  function artSpirit(tone, t, dark) {
    const float = Math.sin(t * 1.7) * 0.03;
    ctx.save();
    ctx.translate(0, float);

    ctx.globalAlpha *= 0.9;
    ctx.fillStyle = dark ? 'rgba(64,50,104,0.92)' : hexA(tone, 0.85);
    ctx.beginPath();
    ctx.moveTo(-0.28, 0);
    ctx.quadraticCurveTo(-0.4, -0.25, -0.3, -0.52);
    ctx.arc(0, -0.6, 0.31, Math.PI, 0);
    ctx.quadraticCurveTo(0.4, -0.25, 0.28, 0);
    ctx.quadraticCurveTo(0.18, -0.12, 0.08, 0);
    ctx.quadraticCurveTo(-0.02, -0.12, -0.12, 0);
    ctx.quadraticCurveTo(-0.2, -0.11, -0.28, 0);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = dark ? '#c7b6ff' : '#203249';
    ctx.beginPath();
    ctx.ellipse(-0.1, -0.63, 0.04, 0.055, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(0.1, -0.63, 0.04, 0.055, 0, 0, Math.PI * 2);
    ctx.fill();

    if (!dark) {
      ctx.strokeStyle = 'rgba(255,255,255,0.35)';
      ctx.lineWidth = 0.02;
      ctx.beginPath();
      ctx.arc(0, -0.6, 0.31, Math.PI * 0.2, Math.PI * 0.8);
      ctx.stroke();
    } else {
      ctx.fillStyle = 'rgba(179,155,255,0.55)';
      ctx.beginPath();
      ctx.moveTo(-0.26, -0.1);
      ctx.quadraticCurveTo(-0.52, -0.2, -0.4, -0.44);
      ctx.quadraticCurveTo(-0.3, -0.25, -0.16, -0.2);
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(0.26, -0.1);
      ctx.quadraticCurveTo(0.52, -0.2, 0.4, -0.44);
      ctx.quadraticCurveTo(0.3, -0.25, 0.16, -0.2);
      ctx.fill();
    }

    ctx.restore();
  }

  function artWitch(tone, t) {
    // staff
    ctx.strokeStyle = '#6e6045';
    ctx.lineWidth = 0.04;
    ctx.beginPath();
    ctx.moveTo(0.38, -0.95);
    ctx.lineTo(0.5, 0);
    ctx.stroke();
    const orbY = -1.02 + Math.sin(t * 2) * 0.02;
    const orb = ctx.createRadialGradient(0.38, orbY, 0, 0.38, orbY, 0.16);
    orb.addColorStop(0, 'rgba(220,246,255,0.95)');
    orb.addColorStop(0.4, hexA(tone, 0.8));
    orb.addColorStop(1, hexA(tone, 0));
    ctx.fillStyle = orb;
    ctx.beginPath();
    ctx.arc(0.38, orbY, 0.16, 0, Math.PI * 2);
    ctx.fill();

    // cloak
    ctx.fillStyle = '#2b2450';
    ctx.beginPath();
    ctx.moveTo(0, -0.9);
    ctx.quadraticCurveTo(-0.5, -0.5, -0.46, 0);
    ctx.lineTo(0.46, 0);
    ctx.quadraticCurveTo(0.5, -0.5, 0, -0.9);
    ctx.fill();

    // trim
    ctx.strokeStyle = hexA(tone, 0.5);
    ctx.lineWidth = 0.02;
    ctx.beginPath();
    ctx.moveTo(-0.44, -0.04);
    ctx.quadraticCurveTo(0, -0.18, 0.44, -0.04);
    ctx.stroke();

    // face
    ctx.fillStyle = '#e7dff2';
    ctx.beginPath();
    ctx.ellipse(0, -0.82, 0.14, 0.16, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#463a6b';
    ctx.beginPath();
    ctx.ellipse(-0.055, -0.83, 0.022, 0.032, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(0.055, -0.83, 0.022, 0.032, 0, 0, Math.PI * 2);
    ctx.fill();

    // hood / hat
    ctx.fillStyle = '#3a3163';
    ctx.beginPath();
    ctx.moveTo(-0.2, -0.9);
    ctx.quadraticCurveTo(0, -1.04, 0.2, -0.9);
    ctx.lineTo(0.16, -0.98);
    ctx.quadraticCurveTo(0, -1.18, -0.16, -0.98);
    ctx.closePath();
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(-0.3, -1.06);
    ctx.lineTo(0.3, -1.06);
    ctx.lineTo(0.02, -1.52);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = hexA(tone, 0.38);
    ctx.beginPath();
    ctx.arc(0, -1.1, 0.05, 0, Math.PI * 2);
    ctx.fill();

    // hands
    ctx.fillStyle = '#e7dff2';
    ctx.beginPath();
    ctx.arc(0.3, -0.62, 0.055, 0, Math.PI * 2);
    ctx.fill();
  }

  function artKnight(tone, dark) {
    if (dark) {
      const aura = ctx.createRadialGradient(0, -0.5, 0, 0, -0.5, 0.75);
      aura.addColorStop(0, hexA(tone, 0.22));
      aura.addColorStop(1, hexA(tone, 0));
      ctx.fillStyle = aura;
      ctx.beginPath();
      ctx.arc(0, -0.5, 0.75, 0, Math.PI * 2);
      ctx.fill();
    }

    // legs
    ctx.strokeStyle = dark ? '#2d2549' : '#3e4760';
    ctx.lineWidth = 0.12;
    ctx.beginPath();
    ctx.moveTo(-0.15, -0.3);
    ctx.lineTo(-0.22, 0);
    ctx.moveTo(0.15, -0.3);
    ctx.lineTo(0.22, 0);
    ctx.stroke();

    // cape
    ctx.fillStyle = dark ? '#221b3b' : '#323c57';
    ctx.beginPath();
    ctx.moveTo(-0.3, -0.78);
    ctx.quadraticCurveTo(-0.54, -0.35, -0.38, 0);
    ctx.lineTo(0, -0.12);
    ctx.lineTo(0.38, 0);
    ctx.quadraticCurveTo(0.54, -0.35, 0.3, -0.78);
    ctx.fill();

    // torso armor
    ctx.fillStyle = dark ? '#473a6e' : '#6d7a99';
    ctx.beginPath();
    ctx.moveTo(-0.32, -0.78);
    ctx.quadraticCurveTo(0, -0.9, 0.32, -0.78);
    ctx.lineTo(0.26, -0.24);
    ctx.lineTo(-0.26, -0.24);
    ctx.closePath();
    ctx.fill();

    // shoulders
    ctx.fillStyle = dark ? '#574684' : '#8491ae';
    ctx.beginPath();
    ctx.ellipse(-0.32, -0.7, 0.13, 0.1, -0.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(0.32, -0.7, 0.13, 0.1, 0.2, 0, Math.PI * 2);
    ctx.fill();

    // helmet
    ctx.fillStyle = dark ? '#3a3059' : '#59657f';
    ctx.beginPath();
    ctx.arc(0, -0.95, 0.19, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = dark ? '#0c0918' : '#1b2233';
    ctx.fillRect(-0.16, -0.99, 0.32, 0.055);

    contextEyes(dark);

    // horns for shadow knight
    if (dark) {
      ctx.fillStyle = tone;
      ctx.beginPath();
      ctx.moveTo(-0.17, -1.02);
      ctx.lineTo(-0.36, -1.3);
      ctx.lineTo(-0.12, -1.1);
      ctx.closePath();
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(0.17, -1.02);
      ctx.lineTo(0.36, -1.3);
      ctx.lineTo(0.12, -1.1);
      ctx.closePath();
      ctx.fill();
    }

    // shield
    ctx.fillStyle = dark ? '#2b2143' : '#4a5878';
    ctx.beginPath();
    ctx.moveTo(-0.38, -0.72);
    ctx.lineTo(-0.22, -0.66);
    ctx.lineTo(-0.26, -0.3);
    ctx.lineTo(-0.42, -0.36);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = dark ? hexA(tone, 0.7) : '#9aa6c2';
    ctx.lineWidth = 0.02;
    ctx.stroke();

    // sword
    ctx.strokeStyle = dark ? '#c6b8ff' : '#cfdcf5';
    ctx.lineWidth = 0.045;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(0.32, -0.55);
    ctx.lineTo(0.62, -1.18);
    ctx.stroke();
    ctx.strokeStyle = dark ? tone : '#b9a166';
    ctx.lineWidth = 0.02;
    ctx.beginPath();
    ctx.moveTo(0.33, -0.56);
    ctx.lineTo(0.62, -1.18);
    ctx.stroke();
    ctx.strokeStyle = '#7e8aa8';
    ctx.lineWidth = 0.035;
    ctx.beginPath();
    ctx.moveTo(0.22, -0.5);
    ctx.lineTo(0.38, -0.6);
    ctx.stroke();

    // shadow wisps
    if (dark) {
      ctx.strokeStyle = hexA(tone, 0.4);
      ctx.lineWidth = 0.018;
      for (let i = 0; i < 3; i += 1) {
        ctx.beginPath();
        ctx.moveTo(-0.45 + i * 0.12, 0);
        ctx.quadraticCurveTo(-0.5 + i * 0.12, -0.25, -0.36 + i * 0.12, -0.42);
        ctx.stroke();
      }
    }
  }

  function contextEyes(dark) {
    ctx.fillStyle = dark ? '#c7b6ff' : '#ff9a9a';
    ctx.beginPath();
    ctx.arc(-0.07, -0.962, 0.022, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(0.07, -0.962, 0.022, 0, Math.PI * 2);
    ctx.fill();
  }

  /* ---------------------------------------------------------
     Keyboard / init
  --------------------------------------------------------- */

  function onKeydown(event) {
    if (!modalRoot.hidden) {
      if (event.key === 'Escape' && currentModal && currentModal.dismissible) closeModal();
      return;
    }
    if (scene !== 'battle' || !battle || battle.busy || battle.over) return;

    if (event.key === 'Escape') {
      if (battle.menu !== 'main') {
        setBattleMenu('main');
        event.preventDefault();
      }
      return;
    }

    const num = Number(event.key);
    if (!Number.isInteger(num) || num < 1 || num > 5) return;

    if (battle.menu === 'main') {
      event.preventDefault();
      const actions = { 1: 'attack', 2: 'skill', 3: 'item', 4: 'guard', 5: 'flee' };
      doAction(actions[num]);
    } else if (battle.menu === 'skill') {
      const id = SKILL_ORDER[num - 1];
      if (id) {
        event.preventDefault();
        useSkill(id);
      }
    } else if (battle.menu === 'item') {
      const owned = ITEM_ORDER.filter((id) => (state.player.items[id] || 0) > 0);
      const id = owned[num - 1];
      if (id) {
        event.preventDefault();
        useItem(id);
      }
    }
  }

  function init() {
    updateHUD();
    renderStart();
    document.addEventListener('keydown', onKeydown);

    window.addEventListener('resize', () => {
      if (scene === 'battle' && battle) fitCanvas();
    });
    window.addEventListener('orientationchange', () => {
      if (scene === 'battle' && battle) setTimeout(fitCanvas, 120);
    });

    modalRoot.addEventListener('click', (event) => {
      const closer = event.target.closest('[data-modal-close]');
      if (!closer) return;
      if (currentModal && currentModal.dismissible) closeModal();
    });
  }

  init();
})();
