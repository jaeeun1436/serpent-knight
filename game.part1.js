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

