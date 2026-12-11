/* 별의 서약 — game logic */
(() => {
  'use strict';

  const SAVE_KEY = STAR_OATH.saveKey;
  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

  const stageEl = $('#stage');
  const modalRoot = $('#modal-root');
  const modalTitle = $('#modal-title');
  const modalBody = $('#modal-body');
  const modalActions = $('#modal-actions');
  const modalCloseBtn = $('.modal-x');
  const toastEl = $('#toast');

  let state = null;
  let scene = 'start';
  let battle = null;
  let canvas = null;
  let ctx = null;
  let cw = 0;
  let ch = 0;
  let canvasRAF = 0;
  let currentModal = null;
  let toastTimer = 0;
  let storageWarned = false;

  const clamp = (v, min, max) => Math.max(min, Math.min(max, v));
  const randInt = (min, max) => Math.floor(Math.random() * (max - min + 1)) + min;

  function esc(value) {
    return String(value).replace(/[&<>"']/g, (ch2) => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    }[ch2]));
  }

  function josa(word, type) {
    const text = String(word);
    const code = text.charCodeAt(text.length - 1);
    const isHangul = code >= 0xac00 && code <= 0xd7a3;
    const hasBatchim = isHangul ? (code - 0xac00) % 28 !== 0 : false;
    const pairs = {
      i: hasBatchim ? '이' : '가',
      eun: hasBatchim ? '은' : '는',
      eul: hasBatchim ? '을' : '를',
      gwa: hasBatchim ? '과' : '와'
    };
    return text + (pairs[type] || '');
  }

  function hexA(hex, alpha) {
    const h = String(hex).replace('#', '');
    const r = parseInt(h.slice(0, 2), 16);
    const g = parseInt(h.slice(2, 4), 16);
    const b = parseInt(h.slice(4, 6), 16);
    return `rgba(${r}, ${g}, ${b}, ${alpha})`;
  }

  /* ---------------------------------------------------------
     Progress / stats
  --------------------------------------------------------- */

  function expNeeded(level) {
    return 30 + (level - 1) * 22;
  }

  function getStats(p) {
    const equipment = (p && p.equipment) || { weapon: 1, armor: 0, accessory: 0 };
    const w = EQUIPMENT.weapon[clamp(equipment.weapon, 0, 3)] || EQUIPMENT.weapon[0];
    const a = EQUIPMENT.armor[clamp(equipment.armor, 0, 3)] || EQUIPMENT.armor[0];
    const acc = EQUIPMENT.accessory[clamp(equipment.accessory, 0, 3)] || EQUIPMENT.accessory[0];
    const level = (p && p.level) || 1;
    return {
      maxHp: 58 + 13 * (level - 1) + (a.hp || 0) + (acc.hp || 0),
      maxMp: 18 + 4 * (level - 1) + (acc.mp || 0),
      atk: 9 + 2 * (level - 1) + (w.atk || 0) + (acc.atk || 0),
      def: 2 + (level - 1) + (a.def || 0) + (acc.def || 0),
      crit: 0.12 + (acc.crit || 0),
      weaponName: w.name,
      armorName: a.name,
      accessoryName: acc.name
    };
  }

  function clampVitals() {
    if (!state) return;
    const s = getStats(state.player);
    state.player.hp = clamp(state.player.hp, 0, s.maxHp);
    state.player.mp = clamp(state.player.mp, 0, s.maxMp);
  }

  function newPlayer(name) {
    return {
      name: name || STAR_OATH.hero,
      level: 1,
      exp: 0,
      hp: 58,
      mp: 18,
      coins: 30,
      equipment: { weapon: 1, armor: 0, accessory: 0 },
      skills: ['strike'],
      items: { potion: 2, mana: 1, herb: 1 },
      fragments: 0
    };
  }

  function newState(name) {
    return {
      version: 1,
      scene: 'town',
      player: newPlayer(name),
      progress: { stage: 0, room: 0 },
      innSeen: 0,
      completed: false,
      createdAt: Date.now(),
      savedAt: Date.now()
    };
  }

  function normalizeSave(data) {
    if (!data || typeof data !== 'object' || !data.player || typeof data.player.name !== 'string') return null;
    const p = data.player;

    p.level = Number.isFinite(p.level) && p.level > 0 ? Math.floor(p.level) : 1;
    p.exp = Number.isFinite(p.exp) && p.exp >= 0 ? Math.floor(p.exp) : 0;
    p.coins = Number.isFinite(p.coins) && p.coins >= 0 ? Math.floor(p.coins) : 0;
    p.fragments = Number.isFinite(p.fragments) ? clamp(Math.floor(p.fragments), 0, 3) : 0;

    const eq = p.equipment || {};
    p.equipment = {
      weapon: clamp(Number.isFinite(eq.weapon) ? Math.floor(eq.weapon) : 1, 0, 3),
      armor: clamp(Number.isFinite(eq.armor) ? Math.floor(eq.armor) : 0, 0, 3),
      accessory: clamp(Number.isFinite(eq.accessory) ? Math.floor(eq.accessory) : 0, 0, 3)
    };

    p.skills = Array.isArray(p.skills) ? p.skills.filter((id) => !!SKILLS[id]) : [];
    if (!p.skills.includes('strike')) p.skills.unshift('strike');
    p.skills = Array.from(new Set(p.skills));

    const items = p.items || {};
    p.items = {};
    ITEM_ORDER.forEach((id) => {
      const n = Number.isFinite(items[id]) ? Math.floor(items[id]) : 0;
      p.items[id] = clamp(n, 0, 99);
    });

    data.progress = data.progress || {};
    const stage = Number.isFinite(data.progress.stage) ? Math.floor(data.progress.stage) : 0;
    const room = Number.isFinite(data.progress.room) ? Math.floor(data.progress.room) : 0;
    data.progress = { stage: clamp(stage, 0, 3), room: clamp(room, 0, 2) };
    data.innSeen = Number.isFinite(data.innSeen) ? Math.max(0, Math.floor(data.innSeen)) : 0;
    data.scene = ['town', 'dungeon', 'ending'].includes(data.scene) ? data.scene : 'town';
    data.completed = !!data.completed;

    const s = getStats(p);
    p.hp = Number.isFinite(p.hp) ? clamp(p.hp, 1, s.maxHp) : s.maxHp;
    p.mp = Number.isFinite(p.mp) ? clamp(p.mp, 0, s.maxMp) : s.maxMp;

    if (data.completed) p.fragments = 3;
    return data;
  }

  /* ---------------------------------------------------------
     HUD / save
  --------------------------------------------------------- */

  function updateHUD() {
    const s = state ? getStats(state.player) : getStats(null);
    const p = state ? state.player : null;
    const hp = p ? clamp(p.hp, 0, s.maxHp) : s.maxHp;
    const mp = p ? clamp(p.mp, 0, s.maxMp) : s.maxMp;

    $('#hud-name').textContent = p ? p.name : '―';
    $('#hud-level').textContent = `Lv.${p ? p.level : 1}`;
    $('#hp-text').textContent = `${hp}/${s.maxHp}`;
    $('#mp-text').textContent = `${mp}/${s.maxMp}`;
    $('#hp-fill').style.width = `${(hp / s.maxHp) * 100}%`;
    $('#mp-fill').style.width = `${(mp / s.maxMp) * 100}%`;
    $('#coin-text').textContent = p ? p.coins : 0;
    $('#xp-text').textContent = p ? `EXP ${p.exp}/${expNeeded(p.level)}` : 'EXP 0';
  }

  function saveGame() {
    if (!state) return;
    try {
      state.savedAt = Date.now();
      localStorage.setItem(SAVE_KEY, JSON.stringify(state));
    } catch (err) {
      if (!storageWarned) {
        storageWarned = true;
        showToast('저장 공간을 사용할 수 없습니다. 자동 저장이 꺼졌습니다.');
      }
    }
  }

  function readSave() {
    try {
      const raw = localStorage.getItem(SAVE_KEY);
      if (!raw) return null;
      return JSON.parse(raw);
    } catch (err) {
      return null;
    }
  }

  function showToast(message) {
    if (!toastEl) return;
    toastEl.textContent = message;
    toastEl.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toastEl.classList.remove('show'), 2300);
  }

  /* ---------------------------------------------------------
     Modal
  --------------------------------------------------------- */

  function openModal({ title = '', body = '', actions = [], dismissible = true, wide = false }) {
    currentModal = { dismissible };
    modalTitle.textContent = title;
    modalBody.innerHTML = body;
    modalActions.innerHTML = '';

    actions.forEach((action) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `btn ${action.primary ? 'btn-primary' : 'btn-ghost'}`;
      btn.textContent = action.label;
      btn.addEventListener('click', () => {
        if (!action.keepOpen) closeModal();
        if (action.onClick) action.onClick();
      });
      modalActions.appendChild(btn);
    });

    modalRoot.hidden = false;
    modalRoot.querySelector('.modal').classList.toggle('wide', wide);
    modalCloseBtn.hidden = !dismissible;
    document.body.classList.add('modal-open');

    const first = modalActions.querySelector('button') || (dismissible ? modalCloseBtn : null);
    if (first) setTimeout(() => first.focus(), 30);
  }

  function closeModal() {
    modalRoot.hidden = true;
    currentModal = null;
    document.body.classList.remove('modal-open');
    modalTitle.textContent = '';
    modalBody.innerHTML = '';
    modalActions.innerHTML = '';
  }

  function showStory(pages, onDone) {
    let index = 0;
    const renderPage = () => {
      const page = pages[index];
      const last = index === pages.length - 1;
      const body = `
        ${page.quote ? `<p class="story-quote">${esc(page.quote)}</p>` : ''}
        <p class="story-text">${esc(page.text)}</p>
        <div class="story-progress">${index + 1} / ${pages.length}</div>
      `;
      openModal({
        title: page.title,
        body,
        dismissible: false,
        actions: [{
          label: last ? '모험 시작' : '다음',
          primary: true,
          keepOpen: true,
          onClick: () => {
            if (last) {
              closeModal();
              if (onDone) onDone();
            } else {
              index += 1;
              renderPage();
            }
          }
        }]
      });
    };
    renderPage();
  }

  /* ---------------------------------------------------------
     Start
  --------------------------------------------------------- */

  function renderStart() {
    stopCanvasLoop();
    battle = null;
    canvas = null;
    ctx = null;
    scene = 'start';
    const saved = readSave();
    stageEl.innerHTML = `
      <section class="screen start-screen">
        <div class="start-star" aria-hidden="true">✦</div>
        <p class="eyebrow">아스텔 왕국 · 어둠이 내린 밤</p>
        <h1>별의 서약</h1>
        <p class="start-sub">마왕의 저주로 별이 꺼져 간다.<br>마지막 뱀 기사, 네이븐이 검을 든다.</p>
        <form class="start-panel" id="start-form" autocomplete="off">
          <label for="name-input">기사의 이름</label>
          <input id="name-input" name="name" maxlength="8" value="네이븐" spellcheck="false" aria-label="기사 이름">
          <div class="start-buttons">
            <button class="btn btn-primary" type="submit">새 게임</button>
            <button class="btn btn-ghost" type="button" id="btn-continue" ${saved ? '' : 'disabled'}>이어하기</button>
          </div>
        </form>
        <p class="start-hint">숫자키 1~4로 전투 메뉴를 고를 수 있습니다. · 진행은 자동 저장됩니다.</p>
      </section>
    `;

    $('#start-form').addEventListener('submit', (e) => {
      e.preventDefault();
      startNewGame();
    });
    $('#btn-continue').addEventListener('click', continueGame);
    updateHUD();
  }

  function startNewGame() {
    const input = $('#name-input');
    const name = (input ? input.value : '').trim().slice(0, 8) || STAR_OATH.hero;
    state = newState(name);
    showStory(STORIES.intro, () => enterTown({ save: true }));
  }

  function continueGame() {
    const saved = normalizeSave(readSave());
    if (!saved) {
      showToast('이어할 저장 기록이 없습니다.');
      return;
    }
    state = saved;
    if (state.scene === 'ending') {
      renderEnding();
    } else if (state.scene === 'dungeon' && state.progress.stage >= 3) {
      finishGame();
    } else if (state.scene === 'dungeon') {
      scene = 'dungeon';
      renderDungeon();
    } else {
      scene = 'town';
      renderTown();
    }
    updateHUD();
  }

  /* ---------------------------------------------------------
     Town
  --------------------------------------------------------- */

  const ICONS = {
    house: '<path d="M3 11.5 12 4l9 7.5"/><path d="M5.5 10v9h13v-9"/><path d="M10 19v-5h4v5"/>',
    shop: '<path d="M4 9h16l-1 3H5L4 9Z"/><path d="M6 12v7h12v-7"/><path d="M4 9l1.5-5h13L20 9"/><path d="M9 19v-4h6v4"/>',
    inn: '<path d="M5 8h11v6a5 5 0 0 1-5 5H10a5 5 0 0 1-5-5V8Z"/><path d="M16 9h2a2 2 0 0 1 0 4h-2"/><path d="M4 21h14"/><path d="M8 5c0-1 1-1 1-2M12 5c0-1 1-1 1-2"/>',
    altar: '<path d="M12 3l2.2 4.4L19 8.2l-3.5 3.4.8 4.9L12 14.2l-4.3 2.3.8-4.9L5 8.2l4.8-.8L12 3Z"/><path d="M7 21h10M9 18h6"/>',
    gate: '<path d="M4 21V10a8 8 0 0 1 16 0v11"/><path d="M8 21v-9a4 4 0 0 1 8 0v9"/><path d="M2 21h20"/><path d="M12 8v2"/>'
  };

  function buildingHTML(b) {
    return `
      <button class="building ${b.gate ? 'gate' : ''}" type="button" data-place="${b.id}"
        style="left:${b.x}%;bottom:${b.y}%" aria-label="${esc(b.name)} — ${esc(b.note)}">
        <span class="building-icon" aria-hidden="true">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">${ICONS[b.icon] || ICONS.house}</svg>
        </span>
        <span class="building-name">${esc(b.name)}</span>
        <span class="building-note">${esc(b.note)}</span>
      </button>
    `;
  }

  function enterTown(options = {}) {
    if (!state) return;
    stopCanvasLoop();
    battle = null;
    canvas = null;
    ctx = null;
    scene = 'town';
    state.scene = 'town';
    renderTown();
    updateHUD();
    if (options.save !== false) saveGame();
  }

  function renderTown() {
    const p = state.player;
    const prog = state.progress;
    const zone = DUNGEONS[prog.stage];
    let goal;
    if (state.completed) goal = '별의 조각을 모두 모았습니다';
    else if (!zone) goal = '마지막 성소';
    else if (prog.room === 2) goal = `${josa(zone.rooms[2].boss ? ENEMIES[zone.rooms[2].boss].name : '보스', 'eul')} 물리치기`;
    else goal = `${zone.name} · 방 ${prog.room + 1}`;

    stageEl.innerHTML = `
      <section class="screen town-screen">
        <div class="screen-head">
          <div>
            <p class="eyebrow">아스텔 왕국 · 고요한 마을</p>
            <h2>${esc(p.name)}의 귀환</h2>
            <p class="lede">마왕의 저주가 별을 삼킨다. 꺼진 별을 되살릴 조각을 찾아야 한다.</p>
          </div>
          <div class="turn-chip">별의 파편 ${p.fragments}/3</div>
        </div>
        <div class="town-map" aria-label="마을 지도">
          <div class="map-sky-glow"></div>
          <div class="map-moon"></div>
          <div class="map-hills"></div>
          <div class="map-ground"></div>
          <div class="map-road"></div>
          ${TOWN_BUILDINGS.map(buildingHTML).join('')}
        </div>
        <div class="town-foot">
          <span class="goal">다음 목표: <b>${esc(goal)}</b></span>
          <span>집에서 쉬면 자동 저장됩니다.</span>
        </div>
      </section>
    `;

    $$('[data-place]', stageEl).forEach((btn) => {
      btn.addEventListener('click', () => {
        switch (btn.dataset.place) {
          case 'house': openHouse(); break;
          case 'shop': openShop(); break;
          case 'inn': openInn(); break;
          case 'altar': openAltar(); break;
          case 'dungeon': enterDungeon(); break;
        }
      });
    });
    updateHUD();
  }

  function openHouse() {
    const p = state.player;
    const s = getStats(p);
    openModal({
      title: '집 · 벽난로',
      body: `
        <p class="story-text">${esc(STORIES.house)}</p>
        <div class="reward-grid">
          <div class="reward-cell"><span>현재 체력</span><b>${p.hp} / ${s.maxHp}</b></div>
          <div class="reward-cell"><span>현재 마나</span><b>${p.mp} / ${s.maxMp}</b></div>
          <div class="reward-cell"><span>공격력</span><b>${s.atk}</b></div>
          <div class="reward-cell"><span>방어력</span><b>${s.def}</b></div>
        </div>
        <p class="reward-text">쉬면 체력과 마나가 모두 회복되고, 이곳에 저장됩니다.</p>
      `,
      actions: [
        {
          label: '쉬어가기 · 저장',
          primary: true,
          onClick: () => {
            const stats = getStats(p);
            p.hp = stats.maxHp;
            p.mp = stats.maxMp;
            updateHUD();
            saveGame();
            showToast('체력과 마나를 회복하고 저장했습니다.');
          }
        },
        { label: '나가기' }
      ]
    });
  }

  function openInn() {
    const story = STORIES.inn[state.innSeen % STORIES.inn.length];
    openModal({
      title: `여관 · ${story.title}`,
      body: `<p class="story-text">${esc(story.text)}</p><div class="story-progress">들은 이야기 ${state.innSeen + 1}</div>`,
      actions: [
        {
          label: '이야기를 기억한다',
          primary: true,
          onClick: () => {
            state.innSeen += 1;
            saveGame();
            showToast('여관의 이야기를 기억했습니다.');
          }
        },
        { label: '나가기' }
      ]
    });
  }

  function gearStatLine(item) {
    const parts = [];
    if (item.atk) parts.push(`공격 +${item.atk}`);
    if (item.def) parts.push(`방어 +${item.def}`);
    if (item.hp) parts.push(`최대 HP +${item.hp}`);
    if (item.mp) parts.push(`최대 MP +${item.mp}`);
    if (item.crit) parts.push(`치명 +${Math.round(item.crit * 100)}%`);
    return parts.join(' · ') || '추가 능력 없음';
  }

  function openShop() {
    const p = state.player;
    let body = `<p class="reward-text">별을 좇는 노인이 낡은 천 아래에서 물건을 꺼낸다. 코인 <b style="color:var(--gold-soft)">◉ ${p.coins}</b></p>`;

    body += `<div class="shop-section-title">장비</div>`;
    EQUIPMENT_SLOTS.forEach((slot) => {
      const current = p.equipment[slot.id];
      const items = EQUIPMENT[slot.id];
      let rows = '';
      for (let tier = 1; tier < items.length; tier += 1) {
        if (tier < current) continue;
        const item = items[tier];
        const owned = tier === current;
        const price = item.price;
        rows += `
          <div class="tier-row ${owned ? 'owned' : ''}">
            <div>
              <span class="tier-name">${esc(item.name)}</span>
              <div class="tier-meta">${esc(gearStatLine(item))}</div>
            </div>
            ${owned
              ? `<span class="tier-meta">${tier === 1 && slot.id === 'weapon' ? '보유' : '장착 중'}</span>`
              : `<button class="buy-btn" type="button" data-buy-slot="${slot.id}" data-buy-tier="${tier}" ${p.coins < price ? 'disabled' : ''}>◉ ${price}</button>`}
          </div>
        `;
      }
      body += `
        <div class="shop-slot">
          <div class="slot-head"><span>${esc(slot.sigil)} ${esc(slot.name)}</span><b>${esc(items[current].name)}</b></div>
          <div class="tier-list">${rows}</div>
        </div>
      `;
    });

    body += `<div class="shop-section-title">아이템</div><div class="shop-items">`;
    ITEM_ORDER.forEach((id) => {
      const item = ITEMS[id];
      body += `
        <div class="shop-item">
          <b>${esc(item.sigil)} ${esc(item.name)}</b>
          <span>${esc(item.desc)} · 보유 ${p.items[id] || 0}</span>
          <button class="buy-btn" type="button" data-buy-item="${id}" ${p.coins < item.price ? 'disabled' : ''}>◉ ${item.price}</button>
        </div>
      `;
    });
    body += `</div>`;

    openModal({
      title: '상점 · 별을 파는 노인',
      body,
      wide: true,
      actions: [{ label: '나가기' }]
    });

    $$('[data-buy-slot]', modalBody).forEach((btn) => {
      btn.addEventListener('click', () => buyEquipment(btn.dataset.buySlot, Number(btn.dataset.buyTier)));
    });
    $$('[data-buy-item]', modalBody).forEach((btn) => {
      btn.addEventListener('click', () => buyItem(btn.dataset.buyItem));
    });
  }

  function buyEquipment(slot, tier) {
    const p = state.player;
    const item = EQUIPMENT[slot] && EQUIPMENT[slot][tier];
    if (!item || tier <= p.equipment[slot]) return;
    if (p.coins < item.price) {
      showToast('코인이 부족합니다.');
      return;
    }
    p.coins -= item.price;
    p.equipment[slot] = tier;
    clampVitals();
    saveGame();
    updateHUD();
    showToast(`${josa(item.name, 'eul')} 장착했습니다.`);
    openShop();
  }

  function buyItem(id) {
    const p = state.player;
    const item = ITEMS[id];
    if (!item) return;
    if (p.coins < item.price) {
      showToast('코인이 부족합니다.');
      return;
    }
    p.coins -= item.price;
    p.items[id] = (p.items[id] || 0) + 1;
    saveGame();
    updateHUD();
    showToast(`${josa(item.name, 'eul')} 샀습니다.`);
    openShop();
  }

  function openAltar() {
    const p = state.player;
    let body = `
      <p class="story-text">${esc(STORIES.altar)}</p>
      <div class="fragment-line"><span>✦ 별의 파편</span><span>${p.fragments} / 3</span></div>
    `;
    SKILL_ORDER.forEach((id) => {
      const skill = SKILLS[id];
      const learned = p.skills.includes(id);
      body += `
        <div class="altar-skill ${learned ? 'learned' : ''}">
          <div>
            <h4>${esc(skill.sigil)} ${esc(skill.name)}</h4>
            <p>${esc(skill.desc)}</p>
            <div class="skill-cost">MP ${skill.mp}${learned ? ' · 습득 완료' : ` · 코인 ${skill.cost}`}</div>
          </div>
          ${learned
            ? ''
            : `<button class="buy-btn" type="button" data-learn="${id}" ${p.coins < skill.cost ? 'disabled' : ''}>배우기</button>`}
        </div>
      `;
    });
    openModal({
      title: '별의 제단',
      body,
      wide: true,
      actions: [{ label: '나가기' }]
    });
    $$('[data-learn]', modalBody).forEach((btn) => {
      btn.addEventListener('click', () => learnSkill(btn.dataset.learn));
    });
  }

  function learnSkill(id) {
    const skill = SKILLS[id];
    const p = state.player;
    if (!skill || p.skills.includes(id)) return;
    if (p.coins < skill.cost) {
      showToast('코인이 부족합니다.');
      return;
    }
    p.coins -= skill.cost;
    p.skills.push(id);
    saveGame();
    updateHUD();
    showToast(`${josa(skill.name, 'eul')} 익혔습니다.`);
    openAltar();
  }

  /* ---------------------------------------------------------
     Dungeon
  --------------------------------------------------------- */

  function enterDungeon() {
    scene = 'dungeon';
    state.scene = 'dungeon';
    saveGame();
    renderDungeon();
  }

  function renderDungeon() {
    if (!state) return;
    const prog = state.progress;
    const zone = DUNGEONS[prog.stage];
    if (!zone) {
      finishGame();
      return;
    }

    stopCanvasLoop();
    battle = null;
    canvas = null;
    ctx = null;
    scene = 'dungeon';
    state.scene = 'dungeon';
    updateHUD();

    const roomIndex = clamp(prog.room, 0, 2);
    const room = zone.rooms[roomIndex];
    const bossId = room.boss;
    const isBoss = !!bossId;

    const zoneCards = DUNGEONS.map((z, i) => {
      const cls = i < prog.stage ? 'cleared' : i === prog.stage ? 'active' : 'locked';
      const label = i < prog.stage ? '봉인 해제' : i === prog.stage ? '진행 중' : '잠김';
      return `
        <div class="zone-card ${cls}" style="--zone-color:${z.color}">
          <span class="zone-tag">${esc(z.tag)}</span>
          <span class="zone-name">${esc(z.name)}</span>
          <span class="zone-state">${label}</span>
        </div>
      `;
    }).join('');

    const roomCards = zone.rooms.map((r, i) => {
      const done = i < prog.room;
      const current = i === prog.room;
      const cls = done ? 'done' : current ? 'current' : '';
      const roomName = r.boss ? ENEMIES[r.boss].name : r.name;
      const stateLabel = done ? '정복함' : current ? (r.boss ? '보스 방' : '다음 방') : '잠김';
      return `
        <div class="room-node ${cls} ${r.boss ? 'boss' : ''}">
          <span class="room-no">방 ${i + 1}</span>
          <span class="room-name">${esc(roomName)}</span>
          <span class="room-state">${stateLabel}</span>
        </div>
      `;
    }).join('');

    stageEl.innerHTML = `
      <section class="screen dungeon-screen">
        <div class="screen-head">
          <div>
            <p class="eyebrow">던전 · ${esc(zone.tag)}</p>
            <h2>${esc(zone.name)}</h2>
            <p class="lede">${esc(zone.desc)}</p>
          </div>
          <div class="turn-chip">별의 파편 ${state.player.fragments}/3</div>
        </div>
        <div class="zone-row">${zoneCards}</div>
        <div class="room-panel">
          <div class="room-panel-head">
            <h3>${isBoss ? '보스의 방' : '어둠의 길'}</h3>
            <p>방 ${roomIndex + 1} / 3 · ${esc(zone.name)}</p>
          </div>
          <div class="room-track">${roomCards}</div>
          <p class="dungeon-note">${esc(room.desc)}</p>
          <div class="dungeon-actions" style="margin-top:16px">
            <button class="btn btn-primary" type="button" data-act="enter">
              ${isBoss ? `${esc(josa(ENEMIES[bossId].name, 'gwa'))} 맞선다` : '다음 방으로'}
            </button>
            <button class="btn btn-ghost" type="button" data-act="leave">마을로 돌아가기</button>
          </div>
        </div>
      </section>
    `;

    $('[data-act="enter"]', stageEl).addEventListener('click', enterRoom);
    $('[data-act="leave"]', stageEl).addEventListener('click', () => enterTown());
  }

  function enterRoom() {
    if (!state) return;
    const prog = state.progress;
    const zone = DUNGEONS[prog.stage];
    if (!zone) return;
    const room = zone.rooms[prog.room];
    if (!room) return;

    let ids;
    if (room.boss) ids = [room.boss];
    else ids = room.enemies[Math.floor(Math.random() * room.enemies.length)];

    startBattle(ids, { zone, room, roomIndex: prog.room, isBoss: !!room.boss });
  }

  /* ---------------------------------------------------------
     Battle
  --------------------------------------------------------- */

  function startBattle(ids, meta) {
    stopCanvasLoop();
    scene = 'battle';
    state.scene = 'dungeon';
    saveGame();

    const enemies = ids.map((id) => makeEnemy(id));
    const counts = {};
    enemies.forEach((e) => { counts[e.id] = (counts[e.id] || 0) + 1; });
    const used = {};
    enemies.forEach((e) => {
      if (counts[e.id] > 1) {
        const n = used[e.id] || 0;
        used[e.id] = n + 1;
        e.name = `${e.name} ${'ABCD'[n]}`;
      }
    });

    battle = {
      meta,
      enemies,
      round: 1,
      busy: false,
      over: false,
      log: [],
      menu: 'main',
      defend: false,
      guard: false
    };

    renderBattleScreen();
    setupCanvas();
    startCanvasLoop();

    const lastEnemy = enemies[enemies.length - 1];
    const enemyList = enemies.length === 1
      ? josa(lastEnemy.name, 'i')
      : `${enemies.slice(0, -1).map((e) => e.name).join(', ')}, ${josa(lastEnemy.name, 'i')}`;
    addLog(meta.isBoss ? `${josa(enemies[0].name, 'i')} 앞을 가로막는다.` : `${enemyList} 나타났다!`, 'system');
    if (meta.isBoss && ENEMIES[ids[0]].intro) addLog(ENEMIES[ids[0]].intro, 'enemy');
    renderLog();
    renderBattleActions();
    updateHUD();
  }

  function makeEnemy(id) {
    const base = ENEMIES[id];
    return {
      id,
      name: base.name,
      maxHp: base.hp,
      hp: base.hp,
      atk: base.atk,
      def: base.def,
      exp: base.exp,
      coins: randInt(base.coins[0], base.coins[1]),
      art: base.art,
      tone: base.tone,
      boss: !!base.boss,
      turn: 0,
      poison: null,
      enraged: false,
      dead: false
    };
  }

  function renderBattleScreen() {
    const meta = battle.meta;
    stageEl.innerHTML = `
      <section class="screen battle-screen">
        <div class="battle-head">
          <div>
            <p class="eyebrow">${esc(meta.zone.name)} · ${meta.isBoss ? '보스 전투' : '전투'}</p>
            <h2>${meta.isBoss ? esc(battle.enemies[0].name) : '어둠의 습격'}</h2>
          </div>
          <div class="turn-chip" id="turn-chip">${battle.round}턴</div>
        </div>
        <div class="battle-stage">
          <canvas id="battle-canvas" aria-label="전투 장면"></canvas>
          ${meta.isBoss ? '<span class="boss-tag">BOSS</span>' : ''}
        </div>
        <div class="battle-log" id="battle-log" aria-live="polite"></div>
        <div class="battle-actions" id="battle-actions"></div>
        <p class="key-hint">숫자키 1~4로 선택 · 5 도망 · Esc 뒤로</p>
      </section>
    `;
  }

  function addLog(text, cls = '') {
    if (!battle) return;
    battle.log.push({ text, cls });
    if (battle.log.length > 40) battle.log.shift();
  }

  function renderLog() {
    const el = $('#battle-log');
    if (!el || !battle) return;
    el.innerHTML = battle.log
      .map((line) => `<div class="log-line ${line.cls}">${esc(line.text)}</div>`)
      .join('');
    el.scrollTop = el.scrollHeight;
  }

  function aliveEnemies() {
    return battle ? battle.enemies.filter((e) => e.hp > 0) : [];
  }

  function renderBattleActions() {
    const el = $('#battle-actions');
    if (!el || !battle) return;
    if (battle.over) {
      el.innerHTML = '';
      return;
    }

    const dis = battle.busy ? 'disabled' : '';
    const p = state.player;

    if (battle.menu === 'skill') {
      el.innerHTML = `
        <div class="submenu-head">
          <span class="submenu-title">SKILL · 스킬</span>
          <button class="back-btn" type="button" data-menu="main">Esc · 뒤로</button>
        </div>
        <div class="submenu-grid">
          ${SKILL_ORDER.map((id, i) => {
            const skill = SKILLS[id];
            const learned = p.skills.includes(id);
            const affordable = p.mp >= skill.mp;
            const disabled = battle.busy || !learned || !affordable;
            const meta = !learned ? '미습득 · 제단에서 배우기' : !affordable ? 'MP 부족' : `${skill.desc}`;
            return `
              <button class="sub-btn ${learned ? '' : 'empty'}" type="button" data-skill="${id}" ${disabled ? 'disabled' : ''}>
                <span class="keycap">${i + 1}</span>
                <span class="sub-name">${esc(skill.sigil)} ${esc(skill.name)} <span style="color:var(--muted);font-weight:400">MP ${skill.mp}</span></span>
                <span class="sub-meta">${esc(meta)}</span>
              </button>
            `;
          }).join('')}
        </div>
        ${battle.busy ? '<p class="wait-note">적의 차례를 기다리는 중…</p>' : ''}
      `;
      bindBattleButtons(el);
      return;
    }

    if (battle.menu === 'item') {
      const owned = ITEM_ORDER.filter((id) => (p.items[id] || 0) > 0);
      el.innerHTML = `
        <div class="submenu-head">
          <span class="submenu-title">ITEM · 아이템</span>
          <button class="back-btn" type="button" data-menu="main">Esc · 뒤로</button>
        </div>
        ${owned.length
          ? `<div class="submenu-grid">
              ${owned.map((id, i) => {
                const item = ITEMS[id];
                return `
                  <button class="sub-btn" type="button" data-item="${id}" ${battle.busy ? 'disabled' : ''}>
                    <span class="keycap">${i + 1}</span>
                    <span class="sub-name">${esc(item.sigil)} ${esc(item.name)} <span style="color:var(--muted);font-weight:400">× ${p.items[id]}</span></span>
                    <span class="sub-meta">${esc(item.desc)}</span>
                  </button>
                `;
              }).join('')}
            </div>`
          : '<p class="wait-note">가방이 비어 있습니다. 상점에서 아이템을 살 수 있습니다.</p>'}
        ${battle.busy ? '<p class="wait-note">적의 차례를 기다리는 중…</p>' : ''}
      `;
      bindBattleButtons(el);
      return;
    }

    const first = aliveEnemies()[0];
    el.innerHTML = `
      <div class="action-grid">
        <button class="action-btn attack" type="button" data-battle-act="attack" ${dis}>
          <span class="keycap">1</span>
          <span class="action-name">공격</span>
          <span class="action-sub">검격</span>
        </button>
        <button class="action-btn skill" type="button" data-battle-act="skill" ${dis}>
          <span class="keycap">2</span>
          <span class="action-name">스킬</span>
          <span class="action-sub">MP ${p.mp} / ${getStats(p).maxMp}</span>
        </button>
        <button class="action-btn item" type="button" data-battle-act="item" ${dis}>
          <span class="keycap">3</span>
          <span class="action-name">아이템</span>
          <span class="action-sub">${ITEM_ORDER.reduce((sum, id) => sum + (p.items[id] || 0), 0)}개</span>
        </button>
        <button class="action-btn guard" type="button" data-battle-act="guard" ${dis}>
          <span class="keycap">4</span>
          <span class="action-name">방어</span>
          <span class="action-sub">피해 절반</span>
        </button>
      </div>
      <button class="flee-btn" type="button" data-battle-act="flee" ${battle.busy || battle.meta.isBoss ? 'disabled' : ''}>
        <span class="keycap">5</span>
        ${battle.meta.isBoss ? '보스전에서는 도망칠 수 없습니다' : '도망친다'}
      </button>
      ${battle.busy
        ? '<p class="wait-note">적의 차례를 기다리는 중…</p>'
        : `<p class="target-hint">공격 대상: ${esc(first ? first.name : '없음')} (가장 앞의 적)</p>`}
    `;
    bindBattleButtons(el);
  }

  function bindBattleButtons(root) {
    $$('[data-battle-act]', root).forEach((btn) => {
      btn.addEventListener('click', () => doAction(btn.dataset.battleAct));
    });
    $$('[data-skill]', root).forEach((btn) => {
      btn.addEventListener('click', () => useSkill(btn.dataset.skill));
    });
    $$('[data-item]', root).forEach((btn) => {
      btn.addEventListener('click', () => useItem(btn.dataset.item));
    });
    $$('[data-menu="main"]', root).forEach((btn) => {
      btn.addEventListener('click', () => setBattleMenu('main'));
    });
  }

  function setBattleMenu(menu) {
    if (!battle || battle.busy || battle.over) return;
    battle.menu = menu;
    renderBattleActions();
  }

  function doAction(kind) {
    if (!battle || battle.busy || battle.over) return;
    if (kind === 'attack') playerAttack();
    else if (kind === 'guard') playerGuard();
    else if (kind === 'flee') playerFlee();
    else if (kind === 'skill') setBattleMenu('skill');
    else if (kind === 'item') setBattleMenu('item');
  }

  function playerAttack() {
    const target = aliveEnemies()[0];
    if (!target) return;
    const p = state.player;
    const s = getStats(p);
    battle.busy = true;
    battle.menu = 'main';
    battle.defend = false;

    const crit = Math.random() < s.crit;
    let dmg = Math.max(1, Math.round(s.atk - target.def + randInt(-1, 2)));
    if (crit) dmg = Math.round(dmg * 1.7);

    target.hp = Math.max(0, target.hp - dmg);
    addLog(`${p.name}의 검격! ${target.name}에게 ${dmg} 피해${crit ? ' · 치명타!' : ''}`, crit ? 'crit' : 'player');
    if (target.hp <= 0) {
      target.dead = true;
      addLog(`${josa(target.name, 'i')} 쓰러졌다.`, 'good');
    }

    afterPlayerAction();
  }

  function playerGuard() {
    battle.busy = true;
    battle.menu = 'main';
    battle.defend = true;
    battle.guard = false;
    addLog(`${josa(state.player.name, 'i')} 방패를 세운다. 다음 공격의 피해가 절반이 된다.`, 'player');
    afterPlayerAction();
  }

  function playerFlee() {
    if (battle.meta.isBoss) return;
    battle.busy = true;
    battle.menu = 'main';
    if (Math.random() < 0.6) {
      addLog(`${josa(state.player.name, 'i')} 어둠 속으로 몸을 숨겼다. 도망에 성공했다!`, 'good');
      renderLog();
      renderBattleActions();
      setTimeout(() => {
        if (!battle) return;
        endBattle();
        state.scene = 'dungeon';
        saveGame();
        renderDungeon();
        showToast('전투에서 도망쳤습니다.');
      }, 700);
    } else {
      addLog('도망에 실패했다! 적이 길을 막는다.', 'enemy');
      afterPlayerAction();
    }
  }

  function afterPlayerAction() {
    updateHUD();
    renderLog();
    renderBattleActions();
    if (checkVictory()) return;
    setTimeout(enemyPhase, 520);
  }

  function useSkill(id) {
    if (!battle || battle.busy || battle.over) return;
    const p = state.player;
    const s = getStats(p);
    const skill = SKILLS[id];
    if (!skill) return;
    if (!p.skills.includes(id)) {
      showToast('아직 배우지 않은 스킬입니다.');
      return;
    }
    if (p.mp < skill.mp) {
      showToast('MP가 부족합니다.');
      return;
    }
    const target = aliveEnemies()[0];
    if (!target && skill.type !== 'heal') return;

    p.mp -= skill.mp;
    battle.busy = true;
    battle.menu = 'main';
    battle.defend = false;

    if (skill.type === 'damage') {
      const crit = Math.random() < s.crit;
      let dmg = Math.max(1, Math.round(s.atk * skill.power - target.def));
      if (crit) dmg = Math.round(dmg * 1.6);
      target.hp = Math.max(0, target.hp - dmg);
      addLog(`${p.name}의 ${skill.name}! ${target.name}에게 ${dmg} 피해${crit ? ' · 치명타!' : ''}`, crit ? 'crit' : 'player');
      if (target.hp <= 0) {
        target.dead = true;
        addLog(`${josa(target.name, 'i')} 쓰러졌다.`, 'good');
      }
    } else if (skill.type === 'poison') {
      const dmg = Math.max(1, Math.round(s.atk * skill.power - target.def));
      target.hp = Math.max(0, target.hp - dmg);
      target.poison = { turns: skill.turns, dmg: 5 + p.level };
      addLog(`${p.name}의 ${skill.name}! ${target.name}에게 맹독이 퍼진다. (${dmg} 피해, ${skill.turns}턴 중독)`, 'poison');
      if (target.hp <= 0) {
        target.dead = true;
        addLog(`${josa(target.name, 'i')} 쓰러졌다.`, 'good');
      }
    } else if (skill.type === 'guard') {
      battle.guard = true;
      addLog(`${p.name}의 ${skill.name}! 뱀의 비늘이 단단히 세워진다. 다음 공격 동안 방어력 2배.`, 'player');
    } else if (skill.type === 'heal') {
      const heal = 22 + p.level * 5;
      p.hp = Math.min(s.maxHp, p.hp + heal);
      addLog(`${p.name}의 ${skill.name}. 체력을 ${heal} 회복했다.`, 'good');
    }

    afterPlayerAction();
  }

  function useItem(id) {
    if (!battle || battle.busy || battle.over) return;
    const p = state.player;
    const s = getStats(p);
    const item = ITEMS[id];
    if (!item) return;
    if (!p.items[id] || p.items[id] <= 0) {
      showToast('아이템이 없습니다.');
      return;
    }

    if (id === 'potion' && p.hp >= s.maxHp) {
      showToast('이미 체력이 가득합니다.');
      return;
    }
    if (id === 'mana' && p.mp >= s.maxMp) {
      showToast('이미 MP가 가득합니다.');
      return;
    }

    const target = aliveEnemies()[0];
    if (id === 'herb' && !target) return;

    battle.busy = true;
    battle.menu = 'main';
    battle.defend = false;
    p.items[id] -= 1;

    if (id === 'potion') {
      p.hp = Math.min(s.maxHp, p.hp + item.amount);
      addLog(`${josa(p.name, 'i')} ${josa(item.name, 'eul')} 마신다. 체력을 ${item.amount} 회복했다.`, 'good');
    } else if (id === 'mana') {
      p.mp = Math.min(s.maxMp, p.mp + item.amount);
      addLog(`${josa(p.name, 'i')} ${josa(item.name, 'eul')} 마신다. MP를 ${item.amount} 회복했다.`, 'good');
    } else if (id === 'herb') {
      target.poison = { turns: item.turns, dmg: item.amount };
      addLog(`${target.name}에게 ${item.name}의 독을 먹였다. ${item.turns}턴 동안 중독.`, 'poison');
    }

    afterPlayerAction();
  }

  function checkVictory() {
    if (!battle || battle.over) return false;
    if (aliveEnemies().length > 0) return false;
    battle.over = true;
    battle.busy = true;
    addLog('모든 적이 쓰러졌다. 전투에서 승리했다!', 'good');
    renderLog();
    renderBattleActions();
    updateHUD();
    stopCanvasLoop();
    setTimeout(finishBattle, 650);
    return true;
  }

  function enemyPhase() {
    if (!battle || battle.over) return;

    const poisoned = aliveEnemies().filter((e) => e.poison);
    poisoned.forEach((enemy) => {
      const dmg = enemy.poison.dmg;
      enemy.hp = Math.max(0, enemy.hp - dmg);
      enemy.poison.turns -= 1;
      addLog(`${josa(enemy.name, 'i')} 독에 휘청인다. ${dmg} 피해.`, 'poison');
      if (enemy.hp <= 0) {
        enemy.dead = true;
        addLog(`${josa(enemy.name, 'i')} 쓰러졌다.`, 'good');
      }
      if (enemy.poison && enemy.poison.turns <= 0) enemy.poison = null;
    });

    renderLog();
    updateHUD();
    if (checkVictory()) return;

    const actors = aliveEnemies().slice();
    let index = 0;
    const step = () => {
      if (!battle || battle.over) return;
      if (index >= actors.length) {
        endRound();
        return;
      }
      const enemy = actors[index];
      index += 1;
      if (!enemy || enemy.hp <= 0) {
        step();
        return;
      }
      enemyAct(enemy);
      updateHUD();
      renderLog();
      if (!battle || battle.over) return;
      if (checkVictory()) return;
      setTimeout(step, 620);
    };
    setTimeout(step, 440);
  }

  function enemyMove(enemy) {
    const t = enemy.turn;
    switch (enemy.id) {
      case 'goblinSoldier':
        return t % 3 === 0 ? { label: '거친 휘두르기', power: 1.35 } : { label: '몽둥이 공격', power: 1 };
      case 'goblinArcher':
        return t % 3 === 0 ? { label: '조준 사격', power: 1.65 } : { label: '화살 쏘기', power: 0.95 };
      case 'swampSlime':
        return t % 3 === 0 ? { label: '독액 뱉기', power: 1.2, mpDrain: 2 } : { label: '몸통 박치기', power: 1 };
      case 'goblinKing':
        if (!enemy.enraged && enemy.hp <= enemy.maxHp * 0.4) {
          return { kind: 'buff', amount: 4, label: '분노에 휩싸인다' };
        }
        return t % 3 === 0 ? { label: '왕의 일격', power: 1.8 } : { label: '뼈 몽둥이', power: 1.05 };
      case 'frostBat':
        return t % 2 === 0 ? { label: '날카로운 날개', power: 1.35 } : { label: '얼음 이빨', power: 1 };
      case 'frostSpirit':
        return t % 3 === 0 ? { label: '서리 숨결', power: 1.5, mpDrain: 3 } : { label: '얼음 파편', power: 1 };
      case 'iceWitch':
        if (t % 3 === 0) return { kind: 'heal', amount: 20, label: '서리 방패를 두른다' };
        return t % 2 === 0 ? { label: '얼음 화살', power: 1.9 } : { label: '얼음 창', power: 1 };
      case 'shadowWraith':
        return t % 3 === 0 ? { label: '영혼 흡수', power: 1.25, heal: 7 } : { label: '그림자 손길', power: 1 };
      case 'fallenKnight':
        return t % 3 === 0 ? { label: '방패 강타', power: 1.6 } : { label: '대검 휘두르기', power: 1.05 };
      case 'shadowKnight':
        if (!enemy.buffed && enemy.hp <= enemy.maxHp * 0.55) {
          return { kind: 'buff', amount: 4, label: '어둠을 삼킨다' };
        }
        return t % 3 === 0 ? { label: '어둠의 일격', power: 1.9 } : { label: '그림자 검', power: 1.05 };
      default:
        return { label: '공격', power: 1 };
    }
  }

  function enemyAct(enemy) {
    enemy.turn += 1;
    const move = enemyMove(enemy);
    const p = state.player;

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
