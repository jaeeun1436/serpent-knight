/* 별의 서약 — 세계관과 게임 데이터 */
'use strict';

const STAR_OATH = {
  title: '별의 서약',
  kingdom: '아스텔',
  hero: '네이븐',
  saveKey: 'star-oath-save-v1'
};

const SKILL_ORDER = ['strike', 'fang', 'scale', 'star'];

const SKILLS = {
  strike: {
    name: '강타', sigil: '⚔', mp: 3, cost: 0, type: 'damage', power: 1.9,
    desc: '검에 힘을 모아 내리칩니다. 공격력의 1.9배 피해를 줍니다.'
  },
  fang: {
    name: '뱀의 이빨', sigil: '☠', mp: 2, cost: 40, type: 'poison', power: 0.7, turns: 3,
    desc: '맹독을 주입합니다. 3턴 동안 적이 지속 피해를 받습니다.'
  },
  scale: {
    name: '비늘 방패', sigil: '◈', mp: 2, cost: 60, type: 'guard',
    desc: '뱀의 비늘을 세웁니다. 다음 적의 공격 동안 방어력이 2배가 됩니다.'
  },
  star: {
    name: '별빛 회복', sigil: '✦', mp: 4, cost: 80, type: 'heal',
    desc: '별빛을 불러 체력을 회복합니다. 레벨이 높을수록 많이 회복합니다.'
  }
};

const EQUIPMENT_SLOTS = [
  { id: 'weapon', name: '무기', sigil: '⚔' },
  { id: 'armor', name: '방어구', sigil: '◈' },
  { id: 'accessory', name: '장신구', sigil: '✧' }
];

const EQUIPMENT = {
  weapon: [
    { name: '없음', note: '맨손', atk: 0, price: 0 },
    { name: '낡은 검', note: '녹슨 기사의 검', atk: 3, price: 0 },
    { name: '단단한 검', note: '단단한 강철 검', atk: 9, price: 140 },
    { name: '별빛 검', note: '별빛을 담은 검', atk: 16, price: 320 }
  ],
  armor: [
    { name: '없음', note: '평복', price: 0 },
    { name: '낡은 갑옷', note: '가죽 덧댄 갑옷', def: 2, price: 30 },
    { name: '단단한 갑옷', note: '강철 판금 갑옷', def: 6, price: 120 },
    { name: '별빛 갑옷', note: '별빛 비늘 갑옷', def: 11, price: 280 }
  ],
  accessory: [
    { name: '없음', note: '빈 목걸이', price: 0 },
    { name: '낡은 부적', note: '마나가 깃든 부적', mp: 4, price: 25 },
    { name: '단단한 부적', note: '수호의 부적', hp: 14, def: 1, crit: 0.05, price: 110 },
    { name: '별빛 부적', note: '별의 파편 부적', hp: 20, mp: 8, atk: 3, crit: 0.08, price: 260 }
  ]
};

const ITEMS = {
  potion: { name: '회복 물약', sigil: '♥', price: 14, desc: '체력 40 회복', effect: 'heal', amount: 40 },
  mana: { name: '마나 물약', sigil: '◆', price: 14, desc: 'MP 14 회복', effect: 'mp', amount: 14 },
  herb: { name: '독초', sigil: '☘', price: 10, desc: '적 하나를 2턴 중독', effect: 'poison', turns: 2, amount: 9 }
};

const ITEM_ORDER = ['potion', 'mana', 'herb'];

const ENEMIES = {
  goblinSoldier: {
    name: '고블린 병사', hp: 24, atk: 6, def: 1, exp: 18, coins: [9, 14],
    art: 'goblin', tone: '#7fb069', pattern: 'soldier'
  },
  goblinArcher: {
    name: '고블린 궁수', hp: 20, atk: 7, def: 0, exp: 18, coins: [9, 14],
    art: 'archer', tone: '#9ac47a', pattern: 'archer'
  },
  swampSlime: {
    name: '늪 슬라임', hp: 28, atk: 5, def: 2, exp: 19, coins: [10, 15],
    art: 'slime', tone: '#78c6a3', pattern: 'slime'
  },
  goblinKing: {
    name: '고블린 왕', hp: 90, atk: 11, def: 3, exp: 80, coins: [60, 60],
    art: 'king', tone: '#8fbf5a', pattern: 'king', boss: true,
    intro: '고블린 왕이 뼈 왕좌에서 일어섭니다. “내 동굴에 발을 들인 벌레구나!”'
  },
  frostBat: {
    name: '얼음 박쥐', hp: 36, atk: 12, def: 1, exp: 28, coins: [16, 20],
    art: 'bat', tone: '#8fd3ff', pattern: 'bat'
  },
  frostSpirit: {
    name: '서리 정령', hp: 44, atk: 13, def: 3, exp: 30, coins: [17, 22],
    art: 'spirit', tone: '#b3e6ff', pattern: 'spirit'
  },
  iceWitch: {
    name: '얼음 마녀', hp: 180, atk: 16, def: 5, exp: 130, coins: [100, 100],
    art: 'witch', tone: '#a8ddff', pattern: 'witch', boss: true,
    intro: '얼음 마녀가 성가대 위에서 손끝을 들어 올립니다. “따뜻한 피 냄새가 나는구나.”'
  },
  shadowWraith: {
    name: '그림자 망령', hp: 56, atk: 19, def: 4, exp: 42, coins: [26, 32],
    art: 'wraith', tone: '#a99bff', pattern: 'wraith'
  },
  fallenKnight: {
    name: '타락한 기사', hp: 72, atk: 21, def: 8, exp: 46, coins: [30, 36],
    art: 'knight', tone: '#9aa6c9', pattern: 'knight'
  },
  shadowKnight: {
    name: '그림자 기사', hp: 260, atk: 28, def: 10, exp: 200, coins: [160, 160],
    art: 'shadowknight', tone: '#8b7bd8', pattern: 'shadowknight', boss: true,
    intro: '그림자 기사가 검을 뽑습니다. 갑옷 틈에서 별빛이 새어 나옵니다. “마지막 조각은 내가 지킨다.”'
  }
};

const DUNGEONS = [
  {
    id: 'goblinCave',
    name: '고블린 동굴',
    tag: '구역 1',
    color: '#7fb069',
    desc: '이끼 냄새와 뼈 부스러기가 가득한 동굴. 고블린 왕이 첫 번째 별의 파편을 지킨다.',
    boss: 'goblinKing',
    rooms: [
      {
        name: '이끼 입구', desc: '발밑에서 물이 뚝뚝 떨어진다. 어둠 속에서 작은 눈들이 깜빡인다.',
        enemies: [['goblinSoldier'], ['goblinArcher'], ['goblinSoldier', 'goblinArcher']]
      },
      {
        name: '뼈의 통로', desc: '바닥을 덮은 뼈가 부서진다. 저 멀리 북소리가 울린다.',
        enemies: [['goblinSoldier', 'goblinSoldier'], ['goblinArcher', 'swampSlime'], ['swampSlime', 'swampSlime', 'goblinSoldier']]
      },
      {
        name: '왕의 둥지', desc: '뼈로 만든 왕좌가 빛난다. 그 위에 고블린 왕이 앉아 있다.',
        boss: 'goblinKing'
      }
    ]
  },
  {
    id: 'iceKeep',
    name: '얼음 성채',
    tag: '구역 2',
    color: '#8fd3ff',
    desc: '숨을 쉴 때마다 얼음 결정이 맺힌다. 얼음 마녀가 두 번째 파편을 얼려 두었다.',
    boss: 'iceWitch',
    rooms: [
      {
        name: '얼어붙은 문', desc: '문틈으로 서리가 흘러나온다. 날카로운 날갯짓 소리가 가까워진다.',
        enemies: [['frostBat'], ['frostSpirit'], ['frostBat', 'frostBat']]
      },
      {
        name: '서리 회랑', desc: '기둥마다 얼어붙은 기사들이 서 있다. 그들의 입김은 아직 차갑다.',
        enemies: [['frostSpirit', 'frostBat'], ['frostSpirit', 'frostSpirit'], ['frostBat', 'frostBat', 'frostSpirit']]
      },
      {
        name: '마녀의 탑', desc: '탑 꼭대기에 푸른 불꽃이 타오른다. 얼음 마녀가 노래를 부른다.',
        boss: 'iceWitch'
      }
    ]
  },
  {
    id: 'shadowChapel',
    name: '그림자 성당',
    tag: '구역 3',
    color: '#b39bff',
    desc: '빛이 닿지 않는 마지막 성소. 그림자 기사가 마지막 조각을 삼키고 있다.',
    boss: 'shadowKnight',
    rooms: [
      {
        name: '잊힌 성전', desc: '깨진 성상들이 길을 막는다. 그림자가 벽에서 떨어져 나온다.',
        enemies: [['shadowWraith'], ['fallenKnight'], ['shadowWraith', 'shadowWraith']]
      },
      {
        name: '그림자 성가대', desc: '들리지 않는 성가가 울린다. 검은 갑옷이 일제히 고개를 든다.',
        enemies: [['fallenKnight', 'shadowWraith'], ['fallenKnight', 'fallenKnight'], ['shadowWraith', 'fallenKnight']]
      },
      {
        name: '기사의 왕좌', desc: '제단 위에 마지막 별의 조각이 떠 있다. 그림자 기사가 그 앞을 지킨다.',
        boss: 'shadowKnight'
      }
    ]
  }
];

const STORIES = {
  intro: [
    {
      title: '꺼져 가는 별',
      text: '아스텔 왕국의 밤하늘에서 별이 하나씩 사라지고 있다. 마왕 모르반의 저주가 별의 빛을 삼키고, 왕국의 길에는 어둠이 내려앉았다. 사람들은 마지막 별을 보며 기도한다.'
    },
    {
      title: '뱀의 기사',
      quote: '“이 비늘은 저주다. 그러나 검은 아직 내 것이다.”',
      text: '네이븐은 4개월 전 마을을 지키다 저주를 받았다. 사람의 모습을 잃고 뱀의 모습이 된 그는, 사람들이 피하는 마을의 가장자리에 홀로 살아왔다. 검을 쥔 손만은 여전히 사람의 것이었다.'
    },
    {
      title: '별의 조각',
      text: '폐허가 된 성소의 벽에는 오래된 예언이 남아 있다. “세 봉인을 깨고 별의 조각을 모으는 자, 꺼진 별을 다시 밝히리라.” 네이븐은 낡은 검을 고쳐 매고 왕국의 세 던전으로 향한다.'
    }
  ],
  inn: [
    {
      title: '고블린 왕의 왕관',
      text: '여관 주인이 낮은 목소리로 말한다. “고블린 왕은 남의 뼈로 왕관을 만들었대. 그 왕관에는 첫 번째 별의 파편이 박혀 있다더군.” 잔에 담긴 물이 별빛처럼 흔들린다.'
    },
    {
      title: '얼음 마녀의 노래',
      text: '벽난로 앞 노인이 이야기를 꺼낸다. “얼음 마녀는 사랑하는 기사를 얼려 두었어. 성채에서 들리는 노래는 그 기사를 깨우는 노래래. 하지만 아무도 돌아오지 못했지.”'
    },
    {
      title: '그림자 기사의 맹세',
      text: '한 순례자가 조용히 말한다. “그림자 기사도 한때 아스텔을 지키던 기사였어. 마왕에게 검을 바친 대가로 자기 그림자에 갇혔지. 그를 베는 것이 구원일까, 저주일까.”'
    },
    {
      title: '별을 잇는 자들',
      text: '여관 아가씨가 네이븐의 잔을 채우며 말한다. “뱀의 모습이어도 괜찮아요. 별은 빛을 잃은 자의 손에서 다시 피어난다고 들었어요.” 네이븐은 대답 대신 검을 고쳐 잡았다.'
    }
  ],
  altar: '제단의 문양이 낮게 울린다. 별의 파편이 가까울수록 제단의 빛이 강해진다. 검에 깃든 기억을 더듬어 새로운 기술을 익힐 수 있다.',
  house: '벽난로의불이 작게 타오른다. 네이븐은 검을 벽에 세워 두고 잠시 눈을 감는다. 이곳에서만 뱀의 비늘 아래 피로가 풀린다.',
  gameover: '시야가 검게 물든다. 비늘 끝에서 별빛이 한 점 흩어지고, 왕국의 밤은 더 짙어진다.',
  ending: [
    '마지막 조각이 네이븐의 손에서 빛났다. 아스텔의 밤하늘에 꺼졌던 별이 하나, 둘, 다시 켜진다.',
    '저주는 사라지지 않았다. 그러나 별빛이 비늘을 감싸자, 저주는 더 이상 그를 쫓는 것이 아니라 그가 지켜 온 서약의 흔적이 되었다.',
    '사람들은 다시 마을로 돌아왔고, 아이들은 밤마다 뱀 기사의 노래를 부른다. 별의 서약은 아직 끝나지 않았다.'
  ]
};

const BOSS_REWARDS = {
  goblinKing: {
    fragment: 1,
    line: '고블린 왕이 쓰러지자 왕관에서 첫 번째 별의 파편이 떨어졌다. 파편은 네이븐의 검에 스며들었다.'
  },
  iceWitch: {
    fragment: 1,
    line: '얼음 마녀의 노래가 멎고 성채의 얼음이 녹는다. 두 번째 별의 파편이 푸른 빛을 내며 떠올랐다.'
  },
  shadowKnight: {
    fragment: 1,
    final: true,
    line: '그림자 기사가 무릎을 꿇자 검은 갑옷이 산산이 부서졌다. 마지막 별의 조각이 하늘로 떠올랐다.'
  }
};

const TOWN_BUILDINGS = [
  { id: 'house', name: '집', note: '회복 · 저장', icon: 'house', x: 12, y: 26 },
  { id: 'shop', name: '상점', note: '장비 구매', icon: 'shop', x: 32, y: 12 },
  { id: 'inn', name: '여관', note: '이야기', icon: 'inn', x: 50, y: 29 },
  { id: 'altar', name: '별의 제단', note: '스킬 배우기', icon: 'altar', x: 68, y: 9 },
  { id: 'dungeon', name: '던전 입구', note: '별의 조각을 찾아', icon: 'gate', x: 86, y: 25, gate: true }
];

const ZONE_HINTS = [
  '고블린 동굴 · 첫 번째 파편',
  '얼음 성채 · 두 번째 파편',
  '그림자 성당 · 마지막 조각'
];
