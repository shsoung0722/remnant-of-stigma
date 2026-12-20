/*
 * 성흔의 잔영 — 흑성 대요새 회전 (v8 — 방진 틈새 차단 · 고저차 사거리/2단 절벽 · CTB 근접 스왑/선공 · 6각형 방사형 UX · 물약/도구 분리)
 * Core Architecture:
 * - 32x32 (1,024 tiles) 4-elevation fortress battlefield with strategic 2-tier cliffs & smooth ramps
 * - Symmetric 1-tile straight formation gap wall (opponents cannot stop OR pass; allies pass/stand freely)
 * - Elevation-aware 4-way hostile exclusion (same elevation only) & elevation-modified melee/ranged/magic range
 * - Individual CTB Turn Timeline (CT 0->100) + Near-tie Ally CTB Swap (<=12 CT) & Enemy Initiative Intercept (<=8 CT)
 * - 4 distinct composite resources: CT (turn), MV (move), AP (action), SP (ultimate) with split-move backtrack refund
 * - Separated Potions (instant heal, HoT regen, stamina, clarity) & Tactical Tools (smoke pouch, fire flask, ward talisman)
 */

const GRID_SIZE = 32;

function buildElevationMap() {
  const m = Array.from({ length: GRID_SIZE }, () => Array(GRID_SIZE).fill(0));
  for (let y = 0; y <= 20; y++) {
    for (let x = 2; x <= 29; x++) {
      if (y <= 10) m[y][x] = 1;
      else if (y <= 18 && x <= 9) m[y][x] = 1;
      else if (y <= 19 && x >= 21) m[y][x] = 1;
      else if (y <= 20 && x >= 10 && x <= 21) m[y][x] = 1;
    }
  }
  for (let y = 0; y <= 7; y++) {
    for (let x = 8; x <= 23; x++) m[y][x] = 2;
  }
  for (let y = 8; y <= 12; y++) {
    for (let x = 11; x <= 20; x++) m[y][x] = 2;
  }
  for (let y = 12; y <= 17; y++) {
    for (let x = 23; x <= 28; x++) m[y][x] = 2;
  }
  for (let y = 0; y <= 5; y++) {
    for (let x = 12; x <= 19; x++) m[y][x] = 3;
  }

  // ---- v8 Strategic 2-Tier Cliffs (|dElev| === 2; normal ramps stay 100% connected!) ----
  // 1) East Watchtower South Sheer Cliff: y=17 (elev 2) drops 2 tiers to y=18..19 (elev 0) along x=24..28
  //    Normal units still climb smoothly via west ramp (x=22->23) & north ramp (y=11->12)!
  for (let y = 18; y <= 19; y++) {
    for (let x = 24; x <= 28; x++) m[y][x] = 0;
  }
  // 2) West Canyon High Parapet: x=3..6, y=11..13 raised to elev 2 overlooking outer canyon floor x=1..2 (elev 0)
  //    Normal units still climb smoothly via south slope (y=14, elev 1) & east flank (x=7, elev 1)!
  for (let y = 11; y <= 13; y++) {
    for (let x = 3; x <= 6; x++) m[y][x] = 2;
  }
  for (let y = 11; y <= 13; y++) {
    m[y][2] = 0;
  }
  // 3) Citadel Inner Buttress Recesses: elev 3 walls drop 2 tiers into elev 1 flank alcoves (x=10..11 & x=20..21, y=2..4)
  //    Grand southern stair (y=6, elev 2) & northern wings remain smooth 1-tier climbs!
  for (let y = 2; y <= 4; y++) {
    m[y][10] = 1; m[y][11] = 1;
    m[y][20] = 1; m[y][21] = 1;
  }

  return m;
}

const ELEV = buildElevationMap();

const PILLARS = [
  { gx: 11, gy: 22 }, { gx: 20, gy: 22 },
  { gx: 3, gy: 18 },  { gx: 9, gy: 18 },  { gx: 3, gy: 12 },
  { gx: 22, gy: 18 }, { gx: 28, gy: 18 }, { gx: 28, gy: 12 },
  { gx: 12, gy: 12 }, { gx: 19, gy: 12 }, { gx: 12, gy: 8 }, { gx: 19, gy: 8 },
];

const BRAZIERS = [
  { gx: 12, gy: 0 },
  { gx: 19, gy: 0 },
  { gx: 23, gy: 12 },
  { gx: 28, gy: 12 },
];

const SQUAD_DEFS = [
  { id: "g1", name: "1. 남문 선봉대", sector: "남문 외곽", color: "#ef4444", cx: 15, cy: 19, alertRange: 8 },
  { id: "g2", name: "2. 서측 기습대", sector: "서벽 협곡", color: "#f97316", cx: 5,  cy: 14, alertRange: 8 },
  { id: "g3", name: "3. 동측 저격진", sector: "동망루 고지", color: "#a855f7", cx: 25, cy: 15, alertRange: 8 },
  { id: "g4", name: "4. 중앙 방진대", sector: "대계단 관문", color: "#eab308", cx: 15, cy: 10, alertRange: 8 },
  { id: "g5", name: "5. 흑갑 친위대", sector: "흑성 본진", color: "#f43f5e", cx: 15, cy: 3,  alertRange: 8 },
];

const DIR_ORDER = ["NW", "NE", "SE", "SW"];
const DIR_VEC = { SW: [0, 1], SE: [1, 0], NE: [0, -1], NW: [-1, 0] };
const MIRROR_MAP = {
  SW: { src: "SW", flipX: false },
  SE: { src: "SW", flipX: true },
  NE: { src: "NE", flipX: false },
  NW: { src: "NE", flipX: true },
};
const DIR_LABEL = { SW: "남서(SW)", SE: "남동(SE)", NE: "북동(NE)", NW: "북서(NW)" };

// ---- 3 Domains x 9 Affinities Taxonomy ----
const AFFINITY_DEFS = {
  blunt:    { key: "blunt",    domain: "physical", domainLabel: "물리", label: "타격", color: "#f59e0b" },
  slash:    { key: "slash",    domain: "physical", domainLabel: "물리", label: "참격", color: "#fb7185" },
  pierce:   { key: "pierce",   domain: "physical", domainLabel: "물리", label: "관통", color: "#f97316" },
  arcane:   { key: "arcane",   domain: "magic",    domainLabel: "마법", label: "마술", color: "#38bdf8" },
  hex:      { key: "hex",      domain: "magic",    domainLabel: "마법", label: "주술", color: "#a855f7" },
  stigma:   { key: "stigma",   domain: "magic",    domainLabel: "마법", label: "성흔", color: "#f2c94c" },
  illusion: { key: "illusion", domain: "mental",   domainLabel: "정신", label: "환각", color: "#e879f9" },
  dominion: { key: "dominion", domain: "mental",   domainLabel: "정신", label: "지배", color: "#fb923c" },
  emotion:  { key: "emotion",  domain: "mental",   domainLabel: "정신", label: "정서", color: "#c084fc" },
};

// ---- 4 Armor Materials (Coherent Physical/Magic/Mental Affinity + Weight/Mobility Trade-offs) ----
const ARMOR_DEFS = {
  plate: {
    key: "plate", label: "중갑", color: "#94a3b8",
    mvMult: 0.82, ctMult: 0.86, evadeMod: -8, critMod: -2, apRegenMult: 0.96, spRegenMult: 1.02, uphillExtra: 1,
    resist: { blunt: 0.88, slash: 0.68, pierce: 0.74, arcane: 1.22, hex: 1.18, stigma: 1.12, illusion: 1.05, dominion: 1.00, emotion: 1.00 },
  },
  leather: {
    key: "leather", label: "가죽", color: "#d97706",
    mvMult: 1.08, ctMult: 1.06, evadeMod: 7, critMod: 5, apRegenMult: 1.04, spRegenMult: 1.00, uphillExtra: 0,
    resist: { blunt: 0.92, slash: 0.96, pierce: 1.08, arcane: 1.00, hex: 1.04, stigma: 1.00, illusion: 1.00, dominion: 1.00, emotion: 1.00 },
  },
  cloth: {
    key: "cloth", label: "천갑", color: "#34d399",
    mvMult: 1.16, ctMult: 1.12, evadeMod: 11, critMod: 3, apRegenMult: 1.10, spRegenMult: 1.04, uphillExtra: -1,
    resist: { blunt: 0.95, slash: 1.22, pierce: 1.15, arcane: 0.92, hex: 0.94, stigma: 0.98, illusion: 0.96, dominion: 0.98, emotion: 0.96 },
  },
  robe: {
    key: "robe", label: "로브", color: "#818cf8",
    mvMult: 1.02, ctMult: 1.03, evadeMod: 4, critMod: 2, apRegenMult: 1.12, spRegenMult: 1.16, uphillExtra: 0,
    resist: { blunt: 1.15, slash: 1.28, pierce: 1.22, arcane: 0.68, hex: 0.72, stigma: 0.88, illusion: 0.82, dominion: 0.84, emotion: 0.85 },
  },
};

// ---- Class & Trait Composite Coefficient Tables ----
const CLASS_DEFS = {
  vanguard:        { label: "방패검사", ctMult: 0.94, mvMult: 0.96, mvRegenMult: 0.95, apMult: 0.98, apRegenMult: 0.96, spRegenMult: 1.08 },
  stigma_blade:    { label: "성흔검사", ctMult: 1.04, mvMult: 1.02, mvRegenMult: 1.02, apMult: 1.04, apRegenMult: 1.04, spRegenMult: 1.14 },
  lancer:          { label: "창병",     ctMult: 1.03, mvMult: 1.06, mvRegenMult: 1.04, apMult: 1.02, apRegenMult: 1.02, spRegenMult: 1.02 },
  mystic:          { label: "청화술사", ctMult: 0.98, mvMult: 0.96, mvRegenMult: 0.98, apMult: 1.10, apRegenMult: 1.10, spRegenMult: 1.15 },
  ranger:          { label: "궁수",     ctMult: 1.09, mvMult: 1.08, mvRegenMult: 1.08, apMult: 1.05, apRegenMult: 1.08, spRegenMult: 1.04 },
  heavy_guard:     { label: "제국방패", ctMult: 0.90, mvMult: 0.92, mvRegenMult: 0.92, apMult: 0.95, apRegenMult: 0.92, spRegenMult: 0.90 },
  imperial_lancer: { label: "제국창병", ctMult: 1.00, mvMult: 1.00, mvRegenMult: 1.00, apMult: 1.00, apRegenMult: 0.98, spRegenMult: 0.95 },
  raider:          { label: "돌격병",   ctMult: 1.10, mvMult: 1.08, mvRegenMult: 1.06, apMult: 1.04, apRegenMult: 1.06, spRegenMult: 1.00 },
  crossbow:        { label: "강노병",   ctMult: 1.02, mvMult: 0.98, mvRegenMult: 0.98, apMult: 1.00, apRegenMult: 1.00, spRegenMult: 0.95 },
  hexer:           { label: "제국주술사", ctMult: 0.98, mvMult: 0.96, mvRegenMult: 0.96, apMult: 1.08, apRegenMult: 1.08, spRegenMult: 1.10 },
  warlord:         { label: "흑갑장군", ctMult: 1.06, mvMult: 1.04, mvRegenMult: 1.05, apMult: 1.15, apRegenMult: 1.12, spRegenMult: 1.18 },
};

const TRAIT_DEFS = {
  iron_wall:     { label: "철벽 방진", fatigueResist: 0.82, mentalRes: 0.08 },
  steadfast:     { label: "부동심",    fatigueResist: 0.85, mentalRes: 0.12, ctRefund: 0.06 },
  stigma_blood:  { label: "성흔 공명", spRegenMult: 1.14, critMult: 0.08 },
  duelist:       { label: "결투자",    crit: 7, evade: 4, ctMult: 1.03 },
  skirmisher:    { label: "기동전",    mvMult: 1.06, uphillDiscount: 2, ctRefund: 0.08, cliffLeap: true },
  spear_mastery: { label: "장병기",    crit: 5, apRegenMult: 1.04 },
  mana_conduit:  { label: "마력 감응", apMult: 1.06, apRegenMult: 1.08, spRegenMult: 1.10 },
  clear_mind:    { label: "명경지수",  mentalRes: 0.16, fatigueResist: 0.88 },
  wind_step:     { label: "질풍보",    mvMult: 1.08, ctMult: 1.05, evade: 6, uphillDiscount: 2, cliffLeap: true },
  eagle_eye:     { label: "매의 눈",   crit: 9, critMult: 0.10, acc: 7 },
  phalanx_drill: { label: "제국 방진", fatigueResist: 0.90 },
  bloodlust:     { label: "호전성",    crit: 6, ctMult: 1.04, evade: -3, cliffLeap: true },
  dark_chant:    { label: "암흑 영창", apRegenMult: 1.06, mentalRes: 0.10 },
  iron_will:     { label: "패왕의 의지", mentalRes: 0.20, fatigueResist: 0.78, ctRefund: 0.08 },
  dread_aura:    { label: "공포의 위압", crit: 6, critMult: 0.10 },
};

// ---- Separated Party Consumables: Potions (물약) & Tactical Tools (도구) ----
const POTION_ITEMS = [
  { id: "heal_elixir",     name: "치유 영약", shortName: "치유약", apCost: 24, minRange: 0, maxRange: 2, targetTeam: "ally", aoe: "heal", type: "item", itemCategory: "potion", affinity: "stigma",  healHp: 175, condGain: 12, tag: "회복", initQty: 4 },
  { id: "regen_elixir",    name: "재생 비약", shortName: "재생약", apCost: 22, minRange: 0, maxRange: 2, targetTeam: "ally", aoe: "heal", type: "item", itemCategory: "potion", affinity: "stigma",  applyRegen: 3, condGain: 8, tag: "재생", initQty: 3 },
  { id: "stamina_tonic",   name: "활력 탕약", shortName: "활력약", apCost: 20, minRange: 0, maxRange: 2, targetTeam: "ally", aoe: "heal", type: "item", itemCategory: "potion", affinity: "emotion", mvGain: 26, condGain: 26, clearSlow: true, clearGloom: true, tag: "활력", initQty: 3 },
  { id: "clarity_incense", name: "청심 영약", shortName: "청심약", apCost: 24, minRange: 0, maxRange: 3, targetTeam: "ally", aoe: "heal", type: "item", itemCategory: "potion", affinity: "emotion", spGainTarget: 26, condGain: 12, clearMental: true, applyCalm: 2, tag: "청심", initQty: 3 },
];

const TOOL_ITEMS = [
  { id: "smoke_pouch",   name: "연막 주머니", shortName: "연막",   apCost: 26, minRange: 1, maxRange: 4, targetTeam: "any",   aoe: "box3",   type: "tool", itemCategory: "tool", affinity: "illusion", power: 0,    defPen: 0,    createSmoke: 2, hits: 1, tag: "연막", initQty: 3, noCounter: true },
  { id: "fire_flask",    name: "화염병",      shortName: "화염병", apCost: 30, minRange: 2, maxRange: 4, targetTeam: "enemy", aoe: "box3",   type: "tool", itemCategory: "tool", affinity: "blunt",    power: 0.92, defPen: 0.25, applyArmorBreak: 2, applyBurn: 2, hits: 1, tag: "화상", initQty: 3, noCounter: true },
  { id: "ward_talisman", name: "파마 부적",   shortName: "파마부", apCost: 24, minRange: 2, maxRange: 4, targetTeam: "enemy", aoe: "single", type: "tool", itemCategory: "tool", affinity: "hex",      power: 0.85, defPen: 0.20, applyIllusion: 2, applyGloom: 2, ctDelay: 16, hits: 1, tag: "주박", initQty: 3, noCounter: true },
];

const PARTY_ITEMS = [...POTION_ITEMS, ...TOOL_ITEMS];

// ---- Skills (3 Domains x 9 Affinities, AP + Separate SP for Ultimates!) ----
const SKILLS = {
  shield: [
    { id: "shield_bash",   key: "1", name: "방패 타격",   apCost: 40, spCost: 0,   minRange: 2, maxRange: 2, power: 0.98, defPen: 0.05, aoe: "single",  type: "phys",   affinity: "blunt",    targetTeam: "enemy", spGain: 18, hits: 1, knockback: 1, accMod: 4 },
    { id: "iron_phalanx",  key: "2", name: "철벽 진형",   apCost: 46, spCost: 0,   minRange: 0, maxRange: 0, power: 0,    defPen: 0,    aoe: "cross",   type: "buff",   affinity: "dominion", targetTeam: "ally",  spGain: 22, hits: 1, applyGuard: 2, applyCalm: 1, condGainAlly: 8, noCounter: true },
    { id: "taunt_roar",    key: "3", name: "도발의 포효", apCost: 44, spCost: 0,   minRange: 0, maxRange: 0, power: 0.48, defPen: 0.15, aoe: "radius3", type: "mental", affinity: "dominion", targetTeam: "enemy", spGain: 20, hits: 1, applyWeaken: 2, applyGloom: 2, ctDelay: 16, forceFaceCaster: true, noCounter: true },
    { id: "citadel_aegis", key: "4", name: "성채의 수호", apCost: 55, spCost: 100, minRange: 0, maxRange: 0, power: 145,  defPen: 0,    aoe: "radius2", type: "aegis",  affinity: "stigma",   targetTeam: "ally",  spGain: 0,  hits: 1, applyGuard: 2, applyCalm: 2, condGainAlly: 16, applyArmorBreak: 2, applySlow: 1, ctDelay: 18, isUltimate: true, noCounter: true, cutinLine: "내 방패가 부서지지 않는 한, 이 진형은 무너지지 않는다!" },
  ],
  hero: [
    { id: "ilseom",  key: "1", name: "일섬",            apCost: 38, spCost: 0,   minRange: 2, maxRange: 2, power: 1.06, defPen: 0,    aoe: "single", type: "phys", affinity: "slash",  targetTeam: "enemy", spGain: 18, hits: 1, critMod: 6 },
    { id: "gale",    key: "2", name: "질풍 연참",        apCost: 52, spCost: 0,   minRange: 2, maxRange: 2, power: 1.38, defPen: 0.2,  aoe: "single", type: "phys", affinity: "slash",  targetTeam: "enemy", spGain: 24, hits: 2, critMod: 8, applyArmorBreak: 2 },
    { id: "wave",    key: "3", name: "검기 파동",        apCost: 54, spCost: 0,   minRange: 2, maxRange: 4, power: 1.02, defPen: 0.15, aoe: "line4",  type: "mag",  affinity: "stigma", targetTeam: "enemy", spGain: 20, hits: 1, knockback: 1, noCounter: true },
    { id: "pacheon", key: "4", name: "성흔 · 열검 파천무", apCost: 55, spCost: 100, minRange: 2, maxRange: 3, power: 2.50, defPen: 0.30, aoe: "cross",  type: "phys", affinity: "stigma", targetTeam: "enemy", spGain: 0,  hits: 5, critMod: 12, applyFervorSelf: 2, isUltimate: true, noCounter: true, cutinLine: "이 검에 새겨진 맹세로, 너의 철벽을 가르겠다!" },
  ],
  lancer: [
    { id: "long_thrust",     key: "1", name: "장창 찌르기", apCost: 38, spCost: 0,   minRange: 2, maxRange: 3, power: 1.03, defPen: 0.10, aoe: "single", type: "phys", affinity: "pierce", targetTeam: "enemy", spGain: 18, hits: 1, critMod: 4 },
    { id: "pierce_line",     key: "2", name: "관통 돌격",   apCost: 52, spCost: 0,   minRange: 2, maxRange: 4, power: 1.20, defPen: 0.25, aoe: "line4",  type: "phys", affinity: "pierce", targetTeam: "enemy", spGain: 22, hits: 1, critMod: 6, noCounter: true },
    { id: "phalanx_breaker", key: "3", name: "진형 붕괴",   apCost: 50, spCost: 0,   minRange: 2, maxRange: 3, power: 1.14, defPen: 0.15, aoe: "single", type: "phys", affinity: "blunt",  targetTeam: "enemy", spGain: 20, hits: 2, applyArmorBreak: 2, knockback: 1 },
    { id: "dragon_lance",    key: "4", name: "비룡 일섬",   apCost: 55, spCost: 100, minRange: 2, maxRange: 4, power: 2.20, defPen: 0.35, aoe: "line4",  type: "phys", affinity: "pierce", targetTeam: "enemy", spGain: 0,  hits: 3, critMod: 14, isUltimate: true, noCounter: true, cutinLine: "창끝 하나로 제국의 방진을 꿰뚫어주마!" },
  ],
  ally: [
    { id: "ice_bolt",     key: "1", name: "빙결 화살",     apCost: 38, spCost: 0,   minRange: 2, maxRange: 4, power: 0.98, defPen: 0.10, aoe: "single", type: "mag",    affinity: "arcane",   targetTeam: "enemy", spGain: 18, hits: 1, noCounter: true },
    { id: "frost_storm",  key: "2", name: "창빙의 폭풍",   apCost: 54, spCost: 0,   minRange: 2, maxRange: 4, power: 1.14, defPen: 0.10, aoe: "cross",  type: "mag",    affinity: "arcane",   targetTeam: "enemy", spGain: 22, hits: 2, applySlow: 1, noCounter: true },
    { id: "mirage_hex",   key: "3", name: "환몽의 주박",   apCost: 48, spCost: 0,   minRange: 2, maxRange: 4, power: 0.78, defPen: 0.15, aoe: "cross",  type: "mental", affinity: "illusion", targetTeam: "enemy", spGain: 20, hits: 1, applyIllusion: 2, applyGloom: 1, ctDelay: 12, noCounter: true },
    { id: "azure_heal",   key: "4", name: "청화의 숨결",   apCost: 44, spCost: 0,   minRange: 0, maxRange: 4, power: 165,  defPen: 0,    aoe: "heal",   type: "heal",   affinity: "stigma",   targetTeam: "ally",  spGain: 18, hits: 1, applyAtkBuff: 2, applyCalm: 2, condGainAlly: 16, clearMental: true, noCounter: true },
    { id: "moon_meteor",  key: "5", name: "월영 · 천빙낙성", apCost: 55, spCost: 100, minRange: 2, maxRange: 5, power: 1.95, defPen: 0.25, aoe: "box3",   type: "mag",    affinity: "arcane",   targetTeam: "enemy", spGain: 0,  hits: 3, applySlow: 1, applyArmorBreak: 1, isUltimate: true, noCounter: true, cutinLine: "차디찬 달빛이여, 흑성의 갑주를 꿰뚫어라!" },
  ],
  archer: [
    { id: "quick_shot",      key: "1", name: "속사",        apCost: 36, spCost: 0,   minRange: 2, maxRange: 5, power: 0.96, defPen: 0.05, aoe: "single", type: "ranged", affinity: "pierce", targetTeam: "enemy", spGain: 18, hits: 1, critMod: 8,  noCounter: true, sweetSpotMin: 3 },
    { id: "pierce_arrow",    key: "2", name: "관통 화살",   apCost: 50, spCost: 0,   minRange: 3, maxRange: 5, power: 1.32, defPen: 0.30, aoe: "single", type: "ranged", affinity: "pierce", targetTeam: "enemy", spGain: 22, hits: 1, critMod: 10, applyArmorBreak: 1, noCounter: true },
    { id: "arrow_rain",      key: "3", name: "화살비",      apCost: 54, spCost: 0,   minRange: 3, maxRange: 5, power: 0.92, defPen: 0.10, aoe: "box3",   type: "ranged", affinity: "pierce", targetTeam: "enemy", spGain: 20, hits: 2, applySlow: 1, noCounter: true },
    { id: "starlight_snipe", key: "4", name: "성광 관통시", apCost: 55, spCost: 100, minRange: 3, maxRange: 6, power: 2.65, defPen: 0.40, aoe: "single", type: "ranged", affinity: "stigma", targetTeam: "enemy", spGain: 0,  hits: 1, critMod: 18, isUltimate: true, noCounter: true, cutinLine: "바람이 멎은 이 순간, 심장을 꿰뚫어주지!" },
  ],
  boss: [
    { id: "boss_slash", key: "1", name: "흑철 대검",   apCost: 42, spCost: 0, minRange: 2, maxRange: 2, power: 1.04, defPen: 0.12, aoe: "single",  type: "phys",   affinity: "slash",    targetTeam: "enemy", spGain: 18, hits: 1, critMod: 6 },
    { id: "boss_crush", key: "2", name: "파쇄 일격",   apCost: 52, spCost: 0, minRange: 2, maxRange: 2, power: 1.18, defPen: 0.18, aoe: "single",  type: "phys",   affinity: "blunt",    targetTeam: "enemy", spGain: 22, hits: 1, knockback: 1, applyArmorBreak: 2 },
    { id: "boss_dread", key: "3", name: "패왕의 위압", apCost: 48, spCost: 0, minRange: 0, maxRange: 0, power: 0.56, defPen: 0.20, aoe: "radius3", type: "mental", affinity: "dominion", targetTeam: "enemy", spGain: 20, hits: 1, applyFear: 1, applyGloom: 1, ctDelay: 18, noCounter: true },
  ],
  e_shield: [
    { id: "e_shield_strike", key: "1", name: "철벽 강타", apCost: 42, spCost: 0, minRange: 2, maxRange: 2, power: 0.96, defPen: 0.05, aoe: "single", type: "phys",   affinity: "blunt",    targetTeam: "enemy", spGain: 14, hits: 1 },
    { id: "e_press",         key: "2", name: "방진 압박", apCost: 48, spCost: 0, minRange: 2, maxRange: 2, power: 0.72, defPen: 0.10, aoe: "single", type: "mental", affinity: "dominion", targetTeam: "enemy", spGain: 16, hits: 1, applyGloom: 1, ctDelay: 12, forceFaceCaster: true },
  ],
  e_spear: [
    { id: "spear_thrust", key: "1", name: "제국 장창",   apCost: 40, spCost: 0, minRange: 2, maxRange: 3, power: 1.00, defPen: 0.10, aoe: "single", type: "phys", affinity: "pierce", targetTeam: "enemy", spGain: 14, hits: 1, critMod: 4 },
    { id: "spear_rend",   key: "2", name: "갑옷 꿰뚫기", apCost: 54, spCost: 0, minRange: 2, maxRange: 3, power: 1.18, defPen: 0.25, aoe: "single", type: "phys", affinity: "pierce", targetTeam: "enemy", spGain: 18, hits: 1, applyArmorBreak: 1 },
  ],
  e_sword: [
    { id: "soldier_slash", key: "1", name: "기습 참격",   apCost: 36, spCost: 0, minRange: 2, maxRange: 2, power: 1.00, defPen: 0.05, aoe: "single", type: "phys", affinity: "slash", targetTeam: "enemy", spGain: 14, hits: 1, critMod: 8 },
    { id: "raider_frenzy", key: "2", name: "광란의 베기", apCost: 50, spCost: 0, minRange: 2, maxRange: 2, power: 1.16, defPen: 0.10, aoe: "single", type: "phys", affinity: "slash", targetTeam: "enemy", spGain: 18, hits: 2, critMod: 10, applyFervorSelf: 2 },
  ],
  e_archer: [
    { id: "heavy_bolt",  key: "1", name: "강노 사격", apCost: 40, spCost: 0, minRange: 2, maxRange: 5, power: 0.95, defPen: 0.15, aoe: "single", type: "ranged", affinity: "pierce", targetTeam: "enemy", spGain: 14, hits: 1, critMod: 6, noCounter: true },
    { id: "hex_bolt",    key: "2", name: "부식 독시", apCost: 52, spCost: 0, minRange: 2, maxRange: 5, power: 0.92, defPen: 0.15, aoe: "single", type: "mag",    affinity: "hex",    targetTeam: "enemy", spGain: 18, hits: 1, applyArmorBreak: 1, applyGloom: 1, noCounter: true },
  ],
  e_hexer: [
    { id: "dark_hex",    key: "1", name: "암흑 주살",   apCost: 40, spCost: 0, minRange: 2, maxRange: 4, power: 0.95, defPen: 0.12, aoe: "single", type: "mag",    affinity: "hex",      targetTeam: "enemy", spGain: 16, hits: 1, applyArmorBreak: 1, noCounter: true },
    { id: "mirage_mist", key: "2", name: "환각의 안개", apCost: 48, spCost: 0, minRange: 2, maxRange: 4, power: 0.72, defPen: 0.10, aoe: "cross",  type: "mental", affinity: "illusion", targetTeam: "enemy", spGain: 18, hits: 1, applyIllusion: 2, noCounter: true },
    { id: "dread_whisp", key: "3", name: "절망의 속삭임", apCost: 46, spCost: 0, minRange: 2, maxRange: 4, power: 0.78, defPen: 0.10, aoe: "single", type: "mental", affinity: "emotion",  targetTeam: "enemy", spGain: 18, hits: 1, applyGloom: 2, ctDelay: 14, noCounter: true },
  ],
};

const DIALOGUES = {
  opening: [
    { left: "shield", right: "boss", active: "left", speaker: "철벽의 가렌", text: "흑성 대요새의 다섯 방어진이 길을 막고 있다. 각개격파로 진형을 부순다." },
    { left: "hero", right: "boss", active: "right", speaker: "흑갑장군 바르카스", text: "어디로 기어들어 오든 소용없다. 흑성 친위대의 철벽 앞에서 흩어져라!" },
  ],
  bossPhase2: [
    { left: "hero", right: "boss", active: "right", speaker: "흑갑장군 바르카스", text: "여기까지 뚫고 오다니… 흑성의 패왕파로 직접 끝장을 내주마!" },
    { left: "ally", right: "boss", active: "left", speaker: "서린", text: "패왕파가 모이고 있어—방어막이 열리기 전에 깨뜨려야 해!" },
  ],
  victory: [
    { left: "hero", right: "boss", active: "right", speaker: "흑갑장군 바르카스", text: "다섯 방어진이 모두 무너지다니… 훌륭한 용병술이로군…" },
    { left: "shield", right: "hero", active: "right", speaker: "한설", text: "흑성 대요새가 함락되었다." },
  ],
  defeat: [
    { left: "hero", right: "boss", active: "right", speaker: "흑갑장군 바르카스", text: "무리한 진격의 대가다. 전열부터 다시 세우고 와라." },
  ],
};

// ---- Pure Utility, Spatial & Trait Helpers ----
function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }
function isPillarTile(gx, gy) { return PILLARS.some((p) => p.gx === gx && p.gy === gy); }
function inBounds(gx, gy) { return gx >= 0 && gy >= 0 && gx < GRID_SIZE && gy < GRID_SIZE; }
function manhattan(ax, ay, bx, by) { return Math.abs(ax - bx) + Math.abs(ay - by); }

function getTraitProduct(unit, field, base = 1.0) {
  let v = base;
  for (const tk of (unit.traits || [])) {
    const td = TRAIT_DEFS[tk];
    if (td && typeof td[field] === "number") v *= td[field];
  }
  return v;
}

function getTraitSum(unit, field, base = 0) {
  let v = base;
  for (const tk of (unit.traits || [])) {
    const td = TRAIT_DEFS[tk];
    if (td && typeof td[field] === "number") v += td[field];
  }
  return v;
}

function hasCliffLeap(unit) {
  if (!unit) return false;
  for (const tk of (unit.traits || [])) {
    if (TRAIT_DEFS[tk]?.cliffLeap) return true;
  }
  return false;
}

function getUnitMaxClimb(unit) {
  return hasCliffLeap(unit) ? 2 : 1;
}

function getFacingFromDelta(dx, dy) {
  if (dx === 0 && dy === 0) return "NE";
  if (Math.abs(dx) >= Math.abs(dy)) return dx > 0 ? "SE" : "NW";
  return dy > 0 ? "SW" : "NE";
}

function rotateFacing(dir, delta) {
  return DIR_ORDER[(DIR_ORDER.indexOf(dir) + delta + DIR_ORDER.length) % DIR_ORDER.length];
}

function getRelativePosition(attackerPos, targetPos, targetFacing) {
  const vx = attackerPos.gx - targetPos.gx, vy = attackerPos.gy - targetPos.gy;
  const fv = DIR_VEC[targetFacing] || [0, 1];
  const mag = Math.hypot(vx, vy) * Math.hypot(fv[0], fv[1]);
  if (mag === 0) return "front";
  const cos = (vx * fv[0] + vy * fv[1]) / mag;
  if (cos >= 0.45) return "front";
  if (cos <= -0.45) return "rear";
  return "side";
}

function getLivingUnits(state, team = null) {
  return state.units.filter((u) => u.hp > 0 && u.placed !== false && (team === null || u.team === team));
}

function getAllAllies(state) {
  return state.units.filter((u) => u.team === "ally");
}

function getUnitAt(state, gx, gy) {
  return state.units.find((u) => u.hp > 0 && u.placed !== false && u.gx === gx && u.gy === gy) || null;
}

function getUnitById(state, id) {
  return state.units.find((u) => u.id === id) || null;
}

// v8 Elevation-Aware 4-Way Hostile Exclusion: ONLY blocks tiles on the SAME elevation!
// Across an elevation step (|dElev| >= 1), units can stand right at the cliff foot/edge (Manhattan 1).
function isHostileOrthogonalTile(gx, gy, myTeam, state) {
  if (!inBounds(gx, gy)) return false;
  const tileElev = ELEV[gy][gx];
  for (const u of state.units) {
    if (u.hp <= 0 || u.placed === false || u.team === myTeam) continue;
    if (Math.abs(u.gx - gx) + Math.abs(u.gy - gy) === 1 && ELEV[u.gy][u.gx] === tileElev) return true;
  }
  return false;
}

function getExclusionZoneTiles(sourceTeam, state) {
  const seen = new Set();
  const out = [];
  for (const u of state.units) {
    if (u.hp <= 0 || u.placed === false || u.team !== sourceTeam) continue;
    const uElev = ELEV[u.gy][u.gx];
    for (const [dx, dy] of [[0, 1], [0, -1], [1, 0], [-1, 0]]) {
      const nx = u.gx + dx, ny = u.gy + dy;
      if (!inBounds(nx, ny) || isPillarTile(nx, ny)) continue;
      if (ELEV[ny][nx] !== uElev) continue;
      const occ = getUnitAt(state, nx, ny);
      if (occ && occ.team === sourceTeam) continue;
      const k = `${nx},${ny}`;
      if (!seen.has(k)) { seen.add(k); out.push({ gx: nx, gy: ny }); }
    }
  }
  return out;
}

// v8 Symmetric 1-Tile Straight Formation Gap Wall:
// If two living opposing units stand straight across a 1-tile gap (horizontal or vertical),
// opposing units CANNOT stop on OR pass through that gap tile; same-team units pass & stand freely!
function isSealedFormationGap(gx, gy, myTeam, state) {
  if (!inBounds(gx, gy) || isPillarTile(gx, gy)) return false;
  const oppTeam = myTeam === "ally" ? "enemy" : "ally";
  const tileElev = ELEV[gy][gx];
  const checkAxis = (ax, ay, bx, by) => {
    if (!inBounds(ax, ay) || !inBounds(bx, by)) return false;
    const uA = getUnitAt(state, ax, ay);
    const uB = getUnitAt(state, bx, by);
    if (!uA || !uB || uA.team !== oppTeam || uB.team !== oppTeam) return false;
    return Math.abs(ELEV[ay][ax] - tileElev) <= 1 && Math.abs(ELEV[by][bx] - tileElev) <= 1;
  };
  return checkAxis(gx - 1, gy, gx + 1, gy) || checkAxis(gx, gy - 1, gx, gy + 1);
}

function getSealedGapLinks(team, state) {
  const units = getLivingUnits(state, team);
  const out = [];
  for (let i = 0; i < units.length; i++) {
    for (let j = i + 1; j < units.length; j++) {
      const u1 = units[i], u2 = units[j];
      const sameRow = u1.gy === u2.gy && Math.abs(u1.gx - u2.gx) === 2;
      const sameCol = u1.gx === u2.gx && Math.abs(u1.gy - u2.gy) === 2;
      if (!sameRow && !sameCol) continue;
      const mx = (u1.gx + u2.gx) >> 1;
      const my = (u1.gy + u2.gy) >> 1;
      if (!inBounds(mx, my) || isPillarTile(mx, my)) continue;
      const tileElev = ELEV[my][mx];
      if (Math.abs(ELEV[u1.gy][u1.gx] - tileElev) <= 1 && Math.abs(ELEV[u2.gy][u2.gx] - tileElev) <= 1) {
        out.push({ gx: mx, gy: my, u1, u2, team });
      }
    }
  }
  return out;
}

// v8 Tactical Smoke Zone Helpers (Smoke Pouch tool)
function isTileInSmoke(gx, gy, state) {
  if (!state || !Array.isArray(state.smokeZones) || state.smokeZones.length === 0) return false;
  return state.smokeZones.some((z) => z.turns > 0 && z.gx === gx && z.gy === gy);
}

function addSmokeZone(state, tiles, duration = 2, ownerId = null) {
  if (!state) return;
  if (!Array.isArray(state.smokeZones)) state.smokeZones = [];
  for (const t of tiles) {
    if (!inBounds(t.gx, t.gy) || isPillarTile(t.gx, t.gy)) continue;
    const existing = state.smokeZones.find((z) => z.gx === t.gx && z.gy === t.gy);
    if (existing) {
      existing.turns = Math.max(existing.turns, duration);
      existing.ownerId = ownerId || existing.ownerId;
    } else {
      state.smokeZones.push({ gx: t.gx, gy: t.gy, turns: duration, ownerId });
    }
  }
}

function tickSmokeZonesForActor(state, actorId) {
  if (!state || !Array.isArray(state.smokeZones) || state.smokeZones.length === 0) return;
  for (const z of state.smokeZones) {
    const ownerAlive = z.ownerId ? Boolean(getLivingUnits(state).find((u) => u.id === z.ownerId)) : false;
    if (z.ownerId === actorId || (!ownerAlive && state.turnCount % Math.max(4, getCTBParticipants(state).length) === 0)) {
      z.turns--;
    }
  }
  state.smokeZones = state.smokeZones.filter((z) => z.turns > 0);
}

// ---- Fuzzy Dynamic Condition / Fatigue System ----
function getConditionBand(unit) {
  const wil = unit.stats ? unit.stats.wil : 12;
  let spread = Math.max(4, Math.round(11 - wil * 0.35));
  let shift = 0;
  if (unit.fervorTurns > 0) shift += 8;
  if (unit.calmTurns > 0) { shift += 6; spread = Math.max(3, Math.round(spread * 0.55)); }
  if (unit.gloomTurns > 0) shift -= 18;
  if (unit.fearTurns > 0) shift -= 22;
  if (unit.illusionTurns > 0) shift -= 6;
  const center = clamp(Math.round((unit.condBase ?? 72) + shift), 0, 100);
  const min = clamp(center - spread, 0, 100);
  const max = clamp(center + spread, 0, 100);

  let tierKey = "normal", tierLabel = "보통", color = "#94a3b8";
  if (center >= 82) { tierKey = "peak"; tierLabel = "최상"; color = "#f2c94c"; }
  else if (center >= 62) { tierKey = "good"; tierLabel = "양호"; color = "#10b981"; }
  else if (center >= 42) { tierKey = "normal"; tierLabel = "보통"; color = "#38bdf8"; }
  else if (center >= 22) { tierKey = "tired"; tierLabel = "피로"; color = "#f97316"; }
  else { tierKey = "exhausted"; tierLabel = "탈진"; color = "#f43f5e"; }

  return { base: unit.condBase ?? 72, center, min, max, spread, tierKey, tierLabel, color };
}

function sampleCondition(unit, rng = Math.random) {
  const band = getConditionBand(unit);
  // Triangular sample inside [min, max] so values fluctuate organically around the band center
  const tri = (rng() + rng()) * 0.5;
  return clamp(Math.round(band.min + (band.max - band.min) * tri), 0, 100);
}

function adjustCondition(unit, delta) {
  if (!unit || unit.hp <= 0) return 0;
  let effDelta = delta;
  if (delta < 0) {
    const res = getTraitProduct(unit, "fatigueResist", 1.0) * (1 - ((unit.stats?.wil || 12) - 10) * 0.015);
    effDelta = Math.round(delta * clamp(res, 0.58, 1.15));
  }
  const prev = unit.condBase ?? 72;
  unit.condBase = clamp(prev + effDelta, 0, 100);
  return unit.condBase - prev;
}

function applyNearbyMoraleRally(actor, state, reason) {
  // Allies & Enemies symmetrically rally nearby comrades (Manhattan <= 3) on Crits & Kills!
  const affected = [];
  if (!actor || !state) return affected;
  const selfGain = reason === "kill" ? 14 : 7;
  const comradeGain = reason === "kill" ? 10 : 5;
  const foeShock = reason === "kill" ? -5 : 0;

  const sd = adjustCondition(actor, selfGain);
  if (sd !== 0) affected.push({ unit: actor, delta: sd, kind: "self" });

  for (const u of getLivingUnits(state)) {
    if (u.id === actor.id) continue;
    const d = manhattan(actor.gx, actor.gy, u.gx, u.gy);
    if (d > 3) continue;
    if (u.team === actor.team) {
      const cd = adjustCondition(u, comradeGain);
      if (cd !== 0) affected.push({ unit: u, delta: cd, kind: "rally" });
    } else if (foeShock !== 0) {
      const fd = adjustCondition(u, foeShock);
      if (fd !== 0) affected.push({ unit: u, delta: fd, kind: "shock" });
    }
  }
  return affected;
}

// ---- 4-Resource Composite Equations (CT, MV, AP, SP) ----
function computeUnitResourceCaps(unit) {
  const s = unit.stats || { str: 12, dex: 12, agi: 12, int: 12, wil: 12, luk: 12 };
  const cls = CLASS_DEFS[unit.classKey] || CLASS_DEFS.imperial_lancer;
  const arm = ARMOR_DEFS[unit.armor] || ARMOR_DEFS.leather;

  const maxMv = Math.max(26, Math.round((34 + s.agi * 1.45 + s.str * 0.45) * cls.mvMult * arm.mvMult * getTraitProduct(unit, "mvMult", 1.0)));
  const maxAp = Math.max(75, Math.round((84 + s.dex * 1.40 + s.int * 0.70) * cls.apMult * getTraitProduct(unit, "apMult", 1.0)));
  const maxSp = 100;
  return { maxMv, maxAp, maxSp };
}

function computeUnitRegenRates(unit, effCond = null, state = null) {
  const s = unit.stats || { str: 12, dex: 12, agi: 12, int: 12, wil: 12, luk: 12 };
  const cls = CLASS_DEFS[unit.classKey] || CLASS_DEFS.imperial_lancer;
  const arm = ARMOR_DEFS[unit.armor] || ARMOR_DEFS.leather;
  const caps = computeUnitResourceCaps(unit);
  const cVal = effCond !== null ? effCond : getConditionBand(unit).center;
  const condFactor = 0.84 + (cVal / 100) * 0.28; // 0.84 at 0 -> 1.12 at 100

  let statusCt = 1.0;
  if (unit.slowTurns > 0) statusCt *= 0.72;
  if (unit.fervorTurns > 0) statusCt *= 1.15;
  if (unit.calmTurns > 0) statusCt *= 1.04;
  if (unit.gloomTurns > 0) statusCt *= 0.90;
  if (unit.fearTurns > 0) statusCt *= 0.80;
  if (unit.brokenTurns > 0) statusCt *= 0.55;

  const ctRate = Number(((9.5 + s.agi * 0.48 + s.dex * 0.14 + s.wil * 0.06)
    * cls.ctMult * arm.ctMult * getTraitProduct(unit, "ctMult", 1.0) * statusCt
    * (0.88 + (cVal / 100) * 0.22)).toFixed(2));

  let mvRegen = Math.round(caps.maxMv * (0.64 + s.agi * 0.012) * cls.mvRegenMult * getTraitProduct(unit, "mvRegenMult", 1.0) * condFactor * (unit.slowTurns > 0 ? 0.75 : 1.0));
  if (state && unit.team === "ally" && !isAnySquadAlerted(state)) {
    mvRegen += 22; // Non-combat march momentum across 32x32 fortress
  }
  const apRegen = Math.round((42 + s.dex * 1.15 + s.int * 0.55) * cls.apRegenMult * arm.apRegenMult * getTraitProduct(unit, "apRegenMult", 1.0) * condFactor * (unit.gloomTurns > 0 ? 0.88 : 1.0));
  const spRegen = Math.round((8 + s.wil * 0.55 + s.luk * 0.25) * cls.spRegenMult * arm.spRegenMult * getTraitProduct(unit, "spRegenMult", 1.0) * (0.86 + (cVal / 100) * 0.24));

  return { ctRate, mvRegen, apRegen, spRegen };
}

function computeTurnEndCTRefund(unit) {
  const maxMv = Math.max(1, unit.maxMv || 40);
  const maxAp = Math.max(1, unit.maxAp || 100);
  const mvFrac = clamp((unit.mv || 0) / maxMv, 0, 1);
  const apFrac = clamp((unit.ap || 0) / maxAp, 0, 1);
  const s = unit.stats || { agi: 12, wil: 12 };
  const arm = ARMOR_DEFS[unit.armor] || ARMOR_DEFS.leather;

  const refundMult = (0.85 + s.agi * 0.012 + getTraitSum(unit, "ctRefund", 0)) * (0.94 + (arm.ctMult - 0.86) * 0.35);
  const ctBonus = Math.min(46, Math.round((mvFrac * 18 + apFrac * 26) * refundMult));

  // Fatigue check based on how hard the unit pushed MV + AP this turn!
  const mvSpentFrac = clamp((unit.turnMvSpent || 0) / maxMv, 0, 1.2);
  const apSpentFrac = clamp((unit.turnApSpent || 0) / maxAp, 0, 1.2);
  const effort = mvSpentFrac * 0.45 + apSpentFrac * 0.55;
  let fatigueDelta = 0;
  if (effort >= 0.78) {
    fatigueDelta = -Math.round((effort - 0.64) * 28);
  } else if (effort <= 0.35) {
    fatigueDelta = Math.round(5 + (s.wil || 12) * 0.22);
  }
  return { ctBonus, mvFrac, apFrac, effort, fatigueDelta };
}

function beginUnitTurn(unit, state, rng = Math.random) {
  const caps = computeUnitResourceCaps(unit);
  unit.maxMv = caps.maxMv;
  unit.maxAp = caps.maxAp;
  unit.maxSp = caps.maxSp;

  const effCond = sampleCondition(unit, rng);
  const regen = computeUnitRegenRates(unit, effCond, state);

  // Non-combat march allows exceeding base cap temporarily for crisp 32x32 traversal
  const mvCapEff = (state && unit.team === "ally" && !isAnySquadAlerted(state)) ? caps.maxMv + 22 : caps.maxMv;
  unit.mv = Math.min(mvCapEff, (unit.mv || 0) + regen.mvRegen);
  unit.ap = Math.min(caps.maxAp, (unit.ap || 0) + regen.apRegen);
  unit.sp = Math.min(caps.maxSp, (unit.sp || 0) + regen.spRegen);

  // v8 Turn-Start HoT Regen & Alchemical Burn Ticks
  let regenHeal = 0;
  let burnDmg = 0;
  if (unit.hp > 0 && unit.regenTurns > 0) {
    regenHeal = Math.max(12, Math.round(unit.maxHp * 0.12));
    unit.hp = Math.min(unit.maxHp, unit.hp + regenHeal);
  }
  if (unit.hp > 0 && unit.burnTurns > 0) {
    burnDmg = Math.max(10, Math.round(unit.maxHp * 0.08));
    unit.hp = Math.max(1, unit.hp - burnDmg);
  }
  if (state) tickSmokeZonesForActor(state, unit.id);

  if (unit.hp / unit.maxHp <= 0.30) adjustCondition(unit, -4);

  unit.moveAnchor = { gx: unit.gx, gy: unit.gy, mvAtAnchor: unit.mv, spentFromAnchor: 0 };
  unit.turnMvSpent = 0;
  unit.turnApSpent = 0;
  unit.usedSkillsThisTurn = [];
  unit.actionsTakenThisTurn = 0;
  unit.moved = false;
  unit.acted = false;

  return { effCond, regen, regenHeal, burnDmg };
}

function tickUnitStatusesOnTurnEnd(unit) {
  const fields = [
    "slowTurns", "atkBuffTurns", "armorBreakTurns", "guardTurns", "weakenTurns", "brokenTurns",
    "illusionTurns", "fervorTurns", "calmTurns", "gloomTurns", "fearTurns", "regenTurns", "burnTurns",
  ];
  for (const f of fields) {
    if (unit[f] > 0) unit[f]--;
  }
}

function clearSwapWindow(state) {
  if (!state) return;
  state.swapPool = null;
  state.turnStartSnapshot = null;
}

function finishUnitTurn(unit, state, facing = null) {
  if (!unit) return { ctBonus: 0, fatigueDelta: 0 };
  if (facing && facing !== "center") unit.facing = facing;
  const res = computeTurnEndCTRefund(unit);
  unit.ct = Math.min(82, Math.max(0, (unit.ct || 0) + res.ctBonus));
  if (res.fatigueDelta !== 0) adjustCondition(unit, res.fatigueDelta);
  tickUnitStatusesOnTurnEnd(unit);
  unit.moveAnchor = null;
  unit.usedSkillsThisTurn = [];
  unit.acted = true;
  clearSwapWindow(state);
  if (state && state.activeUnitId === unit.id) state.activeUnitId = null;
  return res;
}

function getCTBParticipants(state) {
  return getLivingUnits(state).filter((u) => u.team === "ally" || (u.squadId && state.squads[u.squadId] && state.squads[u.squadId].alerted));
}

function captureUnitPreTurnSnapshot(unit, preCt) {
  return {
    actorId: unit.id,
    preCt,
    hp: unit.hp,
    mv: unit.mv,
    ap: unit.ap,
    sp: unit.sp,
    condBase: unit.condBase,
    gx: unit.gx,
    gy: unit.gy,
    facing: unit.facing,
  };
}

function advanceCTBToNextActor(state, rng = Math.random) {
  const participants = getCTBParticipants(state);
  if (participants.length === 0) return null;

  const pickReady = () => {
    const ready = participants.filter((u) => u.ct >= 100);
    if (ready.length === 0) return null;
    ready.sort((a, b) => {
      if (b.ct !== a.ct) return b.ct - a.ct;
      const agiDiff = (b.stats?.agi || 10) - (a.stats?.agi || 10);
      if (agiDiff !== 0) return agiDiff;
      if (a.team !== b.team) return a.team === "ally" ? -1 : 1;
      return a.id.localeCompare(b.id);
    });
    return ready[0];
  };

  let winner = pickReady();
  let guard = 0;
  while (!winner && guard < 200) {
    guard++;
    for (const u of participants) {
      const cSample = sampleCondition(u, rng);
      const { ctRate } = computeUnitRegenRates(u, cSample, state);
      u.ct = Number((u.ct + ctRate).toFixed(2));
    }
    winner = pickReady();
  }
  if (!winner) return null;

  const preCt = winner.ct;
  state.turnStartPreCt = preCt;
  if (winner.team === "ally") {
    const pool = {};
    for (const a of getLivingUnits(state, "ally")) {
      if (a.brokenTurns <= 0) pool[a.id] = a.ct;
    }
    state.swapPool = pool;
    state.turnStartSnapshot = captureUnitPreTurnSnapshot(winner, preCt);
  } else {
    clearSwapWindow(state);
  }

  winner.ct = Math.max(0, Number((winner.ct - 100).toFixed(2)));
  state.activeUnitId = winner.id;
  state.turnCount = (state.turnCount || 0) + 1;
  state.turn = Math.max(1, Math.ceil(state.turnCount / Math.max(1, getLivingUnits(state, "ally").length)));
  state.phase = winner.team === "ally" ? "player" : "enemy";
  return winner;
}

// v8 Near-Tie Ally CTB Swap (<= 12 CT difference at start of ally turn, before spending MV/AP)
function getNearTieSwappableAllies(actor, state, threshold = 12) {
  if (!actor || !state || actor.team !== "ally") return [];
  if ((actor.turnMvSpent || 0) > 0 || (actor.actionsTakenThisTurn || 0) > 0) return [];
  if (!state.swapPool || !state.turnStartSnapshot || state.turnStartSnapshot.actorId !== actor.id) return [];
  const leaderCt = Math.max(...Object.values(state.swapPool));
  return getLivingUnits(state, "ally").filter((a) => {
    if (a.id === actor.id || a.brokenTurns > 0) return false;
    const origCt = state.swapPool[a.id];
    if (typeof origCt !== "number") return false;
    return (leaderCt - origCt) <= threshold;
  });
}

function performAllyCTBSwap(state, targetAllyId, rng = Math.random) {
  const cur = getUnitById(state, state.activeUnitId);
  if (!cur || cur.team !== "ally") return null;
  const swappable = getNearTieSwappableAllies(cur, state);
  const target = swappable.find((a) => a.id === targetAllyId);
  if (!target || !state.turnStartSnapshot || !state.swapPool) return null;

  // Restore current ally cleanly to exact pre-turn state & original CT (zero CT inflation!)
  const snap = state.turnStartSnapshot;
  cur.hp = snap.hp;
  cur.mv = snap.mv;
  cur.ap = snap.ap;
  cur.sp = snap.sp;
  cur.condBase = snap.condBase;
  cur.gx = snap.gx;
  cur.gy = snap.gy;
  cur.facing = snap.facing;
  cur.ct = state.swapPool[cur.id];
  cur.moveAnchor = null;
  cur.turnMvSpent = 0;
  cur.turnApSpent = 0;
  cur.usedSkillsThisTurn = [];
  cur.actionsTakenThisTurn = 0;
  cur.moved = false;
  cur.acted = false;

  // Promote target ally as active actor & snapshot its pre-turn state
  const targetPreCt = state.swapPool[target.id];
  state.turnStartSnapshot = captureUnitPreTurnSnapshot(target, targetPreCt);
  target.ct = Math.max(0, Number((targetPreCt - 100).toFixed(2)));
  state.activeUnitId = target.id;
  state.phase = "player";
  const turnInfo = beginUnitTurn(target, state, rng);
  return { prevActor: cur, nextActor: target, turnInfo };
}

// v8 Enemy Initiative Intercept (<= 8 CT difference when enemy wins CTB tick)
function getInterceptableAlliesForEnemy(enemy, state, enemyPreCt, threshold = 8) {
  if (!enemy || !state || enemy.team !== "enemy" || enemy.brokenTurns > 0) return [];
  return getLivingUnits(state, "ally")
    .filter((a) => a.brokenTurns <= 0 && a.fearTurns <= 0 && (enemyPreCt - (a.ct || 0)) <= threshold)
    .sort((a, b) => (b.ct || 0) - (a.ct || 0));
}

function performEnemyIntercept(state, enemy, ally, enemyPreCt, rng = Math.random) {
  if (!state || !enemy || !ally || ally.team !== "ally" || ally.hp <= 0) return null;
  // Enemy stays at >= 100 CT so it acts immediately after the intercepting ally finishes!
  enemy.ct = Math.max(100, Number(enemyPreCt.toFixed(2)));
  // Ally pays fatigue (-10 base condition) to jump the line!
  const fatigueDelta = adjustCondition(ally, -10);
  ally.ct = 0;
  clearSwapWindow(state);
  state.activeUnitId = ally.id;
  state.phase = "player";
  const turnInfo = beginUnitTurn(ally, state, rng);
  return { ally, enemy, fatigueDelta, turnInfo };
}

function predictTurnOrder(state, count = 16, previewActiveEnd = false) {
  const participants = getCTBParticipants(state);
  if (participants.length === 0) return [];

  const clones = participants.map((u) => {
    const isAct = u.id === state.activeUnitId;
    let startCt = u.ct || 0;
    if (isAct && previewActiveEnd) {
      const { ctBonus } = computeTurnEndCTRefund(u);
      startCt = Math.min(82, startCt + ctBonus);
    }
    const rate = computeUnitRegenRates(u, getConditionBand(u).center, state).ctRate;
    return {
      id: u.id,
      name: u.name,
      team: u.team,
      portraitKey: u.portraitKey,
      squadId: u.squadId || null,
      agi: u.stats?.agi || 10,
      ct: startCt,
      rate: Math.max(1, rate),
      maxMv: u.maxMv,
      maxAp: u.maxAp,
      isActive: isAct,
    };
  });

  const out = [];
  if (state.activeUnitId && !previewActiveEnd) {
    const cur = clones.find((c) => c.id === state.activeUnitId);
    if (cur) {
      out.push({ unitId: cur.id, name: cur.name, team: cur.team, portraitKey: cur.portraitKey, squadId: cur.squadId, isCurrent: true, ctPct: 100 });
    }
  }

  let guard = 0;
  while (out.length < count && guard < 300) {
    guard++;
    let minTicks = Infinity;
    for (const c of clones) {
      const rem = Math.max(0, 100 - c.ct);
      const t = rem / c.rate;
      if (t < minTicks) minTicks = t;
    }
    if (!Number.isFinite(minTicks)) break;
    if (minTicks > 0) {
      for (const c of clones) c.ct += c.rate * minTicks;
    }
    const ready = clones.filter((c) => c.ct >= 99.999);
    ready.sort((a, b) => {
      if (Math.abs(b.ct - a.ct) > 0.001) return b.ct - a.ct;
      if (b.agi !== a.agi) return b.agi - a.agi;
      if (a.team !== b.team) return a.team === "ally" ? -1 : 1;
      return a.id.localeCompare(b.id);
    });
    const next = ready[0];
    if (!next) break;
    next.ct = Math.max(0, next.ct - 100);
    // Simulate moderate resource conservation (+12 CT) for future predicted turns beyond the current one
    next.ct = Math.min(82, next.ct + 10);
    out.push({
      unitId: next.id,
      name: next.name,
      team: next.team,
      portraitKey: next.portraitKey,
      squadId: next.squadId,
      isCurrent: false,
      isPreviewActive: previewActiveEnd && next.isActive,
      ctPct: Math.min(100, Math.round(next.ct)),
    });
  }
  return out;
}

// ---- Deployment & Initial Roster ----
function buildZonePreset(presetKey) {
  const bounds = {
    south: { minX: 10, maxX: 21, minY: 25, maxY: 30 },
    west:  { minX: 1,  maxX: 8,  minY: 21, maxY: 29 },
    east:  { minX: 23, maxX: 30, minY: 21, maxY: 29 },
  }[presetKey] || { minX: 10, maxX: 21, minY: 25, maxY: 30 };
  const set = new Set();
  for (let y = bounds.minY; y <= bounds.maxY; y++) {
    for (let x = bounds.minX; x <= bounds.maxX; x++) {
      if (inBounds(x, y) && !isPillarTile(x, y)) set.add(`${x},${y}`);
    }
  }
  return set;
}

function isValidCustomDeployPaintTile(gx, gy, state) {
  if (!inBounds(gx, gy) || isPillarTile(gx, gy)) return false;
  for (const e of state.units) {
    if (e.team === "enemy" && e.hp > 0 && manhattan(gx, gy, e.gx, e.gy) <= 3) return false;
  }
  return true;
}

function toggleCustomDeployTile(state, gx, gy, forceValue = null) {
  if (!isValidCustomDeployPaintTile(gx, gy, state)) return false;
  const k = `${gx},${gy}`;
  const add = forceValue !== null ? forceValue : !state.deployZone.has(k);
  if (add) {
    state.deployZone.add(k);
  } else {
    state.deployZone.delete(k);
    const u = getUnitAt(state, gx, gy);
    if (u && u.team === "ally") {
      u.placed = false; u.gx = -1; u.gy = -1;
    }
  }
  return true;
}

function placeAllyUnit(state, unitId, gx, gy) {
  const u = getUnitById(state, unitId);
  if (!u || u.team !== "ally") return false;
  const k = `${gx},${gy}`;
  if (!state.deployZone.has(k) || isPillarTile(gx, gy)) return false;
  if (isHostileOrthogonalTile(gx, gy, "ally", state)) return false;
  const occ = getUnitAt(state, gx, gy);
  if (occ && occ.id !== u.id) {
    if (occ.team !== "ally") return false;
    if (u.placed) {
      const ox = u.gx, oy = u.gy;
      u.gx = occ.gx; u.gy = occ.gy;
      occ.gx = ox; occ.gy = oy;
      return true;
    }
    return false;
  }
  u.gx = gx; u.gy = gy; u.placed = true;
  const enemies = getLivingUnits(state, "enemy");
  if (enemies.length > 0) {
    let best = enemies[0], minD = Infinity;
    for (const e of enemies) {
      const d = manhattan(gx, gy, e.gx, e.gy);
      if (d < minD) { minD = d; best = e; }
    }
    u.facing = getFacingFromDelta(best.gx - gx, best.gy - gy);
  }
  return true;
}

function unplaceAllyUnit(state, unitId) {
  const u = getUnitById(state, unitId);
  if (!u || u.team !== "ally") return false;
  u.placed = false; u.gx = -1; u.gy = -1;
  return true;
}

function autoFillDeployment(state) {
  const tiles = [...state.deployZone].map((k) => {
    const [gx, gy] = k.split(",").map(Number);
    return { gx, gy };
  }).filter((t) => !isPillarTile(t.gx, t.gy) && !isHostileOrthogonalTile(t.gx, t.gy, "ally", state));

  if (tiles.length === 0) return false;
  const cx = tiles.reduce((s, t) => s + t.gx, 0) / tiles.length;
  const cy = tiles.reduce((s, t) => s + t.gy, 0) / tiles.length;
  const anchors = [
    { id: "shield", ox: 0,  oy: -1 },
    { id: "hero",   ox: -1, oy: -1 },
    { id: "lancer", ox: 1,  oy: -1 },
    { id: "ally",   ox: 0,  oy: 0 },
    { id: "archer", ox: 1,  oy: 0 },
  ];
  for (const a of anchors) {
    const u = getUnitById(state, a.id);
    if (!u || u.placed) continue;
    const tx = Math.round(cx + a.ox), ty = Math.round(cy + a.oy);
    const sorted = tiles
      .filter((t) => !getUnitAt(state, t.gx, t.gy))
      .sort((p, q) => manhattan(p.gx, p.gy, tx, ty) - manhattan(q.gx, q.gy, tx, ty));
    if (sorted.length > 0) {
      placeAllyUnit(state, u.id, sorted[0].gx, sorted[0].gy);
    }
  }
  return true;
}

function createInitialState(difficulty = "standard", zonePreset = "south") {
  const isHard = difficulty === "tactical";
  const hpMult = isHard ? 1.18 : 1.0;
  const atkMult = isHard ? 1.10 : 1.0;

  const mk = (cfg) => {
    const u = {
      placed: true,
      ct: cfg.team === "ally" ? (cfg.initCt ?? 45) : (cfg.initCt ?? 25),
      sp: cfg.sp ?? 40,
      maxSp: 100,
      condBase: cfg.condBase ?? 72,
      moved: false, acted: false,
      moveAnchor: null, turnMvSpent: 0, turnApSpent: 0, usedSkillsThisTurn: [], actionsTakenThisTurn: 0,
      slowTurns: 0, atkBuffTurns: 0, armorBreakTurns: 0, guardTurns: 0, weakenTurns: 0, brokenTurns: 0,
      illusionTurns: 0, fervorTurns: 0, calmTurns: 0, gloomTurns: 0, fearTurns: 0,
      regenTurns: 0, burnTurns: 0,
      ...cfg,
      maxHp: cfg.hp,
    };
    const caps = computeUnitResourceCaps(u);
    u.maxMv = caps.maxMv;
    u.maxAp = caps.maxAp;
    u.mv = Math.round(caps.maxMv * 0.5);
    u.ap = Math.round(caps.maxAp * 0.35);
    return u;
  };

  const squads = {};
  for (const s of SQUAD_DEFS) squads[s.id] = { ...s, alerted: false, cleared: false };

  const items = {};
  for (const it of PARTY_ITEMS) items[it.id] = it.initQty;

  return {
    turn: 1,
    turnCount: 0,
    activeUnitId: null,
    turnStartPreCt: 0,
    turnStartSnapshot: null,
    swapPool: null,
    smokeZones: [],
    difficulty,
    phase: "deploy",
    zonePreset,
    deployZone: buildZonePreset(zonePreset),
    squads,
    items,
    stats: { maxDamage: 0, assists: 0, breaks: 0, squadsCleared: 0, crits: 0, evades: 0 },
    bossAwakened: false,
    bossTurnCounter: 0,
    telegraph: null,
    units: [
      // ---- 5 ALLIES (Distinct Classes, Armor Materials, Traits & 6 Stats!) ----
      mk({ id: "shield", name: "가렌", role: "방패검사 · 중갑", team: "ally", classKey: "vanguard", armor: "plate", traits: ["iron_wall", "steadfast"], isShield: true, spriteKey: "shield", portraitKey: "shield", placed: false, gx: -1, gy: -1, facing: "NE", hp: 470, sp: 50, initCt: 46, move: 4, atk: 70, mag: 16, def: 38, stats: { str: 19, dex: 13, agi: 10, int: 9, wil: 18, luk: 11 }, basicRange: [2, 2], skills: SKILLS.shield }),
      mk({ id: "hero",   name: "한설", role: "성흔검사 · 가죽", team: "ally", classKey: "stigma_blade", armor: "leather", traits: ["stigma_blood", "duelist"], spriteKey: "hero", portraitKey: "hero", placed: false, gx: -1, gy: -1, facing: "NE", hp: 365, sp: 60, initCt: 64, move: 5, atk: 82, mag: 42, def: 24, stats: { str: 17, dex: 17, agi: 16, int: 13, wil: 15, luk: 15 }, basicRange: [2, 2], skills: SKILLS.hero }),
      mk({ id: "lancer", name: "유진", role: "창병 · 가죽",     team: "ally", classKey: "lancer", armor: "leather", traits: ["skirmisher", "spear_mastery"], isSpear: true, spriteKey: "lancer", portraitKey: "lancer", placed: false, gx: -1, gy: -1, facing: "NE", hp: 355, sp: 50, initCt: 62, move: 5, atk: 78, mag: 14, def: 24, stats: { str: 16, dex: 16, agi: 17, int: 10, wil: 13, luk: 13 }, basicRange: [2, 3], skills: SKILLS.lancer }),
      mk({ id: "ally",   name: "서린", role: "청화술사 · 로브", team: "ally", classKey: "mystic", armor: "robe", traits: ["mana_conduit", "clear_mind"], isMage: true, spriteKey: "ally", portraitKey: "ally", placed: false, gx: -1, gy: -1, facing: "NE", hp: 265, sp: 45, initCt: 54, move: 4, atk: 38, mag: 78, def: 16, stats: { str: 8, dex: 14, agi: 13, int: 20, wil: 18, luk: 14 }, basicRange: [2, 4], skills: SKILLS.ally }),
      mk({ id: "archer", name: "리아", role: "궁수 · 천갑",     team: "ally", classKey: "ranger", armor: "cloth", traits: ["wind_step", "eagle_eye"], isArcher: true, spriteKey: "archer", portraitKey: "archer", placed: false, gx: -1, gy: -1, facing: "NE", hp: 250, sp: 45, initCt: 62, move: 5, atk: 82, mag: 16, def: 14, stats: { str: 13, dex: 20, agi: 19, int: 11, wil: 12, luk: 18 }, basicRange: [2, 5], skills: SKILLS.archer }),

      // ---- GROUP 1: 남문 선봉대 (4기 — Sealed 1-Tile Shield Wall at 14,20 - [15,20] - 16,20!) ----
      mk({ id: "g1_shA", squadId: "g1", name: "남문 방패병 A", role: "1부대 · 중갑", team: "enemy", classKey: "heavy_guard", armor: "plate", traits: ["phalanx_drill"], isShield: true, spriteKey: "soldier", portraitKey: "boss", gx: 14, gy: 20, facing: "SW", hp: Math.round(215 * hpMult), atk: Math.round(56 * atkMult), mag: 12, def: 28, stats: { str: 15, dex: 11, agi: 9, int: 8, wil: 14, luk: 9 }, move: 4, basicRange: [2, 2], skills: SKILLS.e_shield }),
      mk({ id: "g1_shB", squadId: "g1", name: "남문 방패병 B", role: "1부대 · 중갑", team: "enemy", classKey: "heavy_guard", armor: "plate", traits: ["phalanx_drill"], isShield: true, spriteKey: "soldier", portraitKey: "boss", gx: 16, gy: 20, facing: "SW", hp: Math.round(215 * hpMult), atk: Math.round(56 * atkMult), mag: 12, def: 28, stats: { str: 15, dex: 11, agi: 9, int: 8, wil: 14, luk: 9 }, move: 4, basicRange: [2, 2], skills: SKILLS.e_shield }),
      mk({ id: "g1_sp",  squadId: "g1", name: "남문 창병",     role: "1부대 · 가죽", team: "enemy", classKey: "imperial_lancer", armor: "leather", traits: ["spear_mastery"], isSpear: true, spriteKey: "soldier", portraitKey: "boss", gx: 15, gy: 19, facing: "SW", hp: Math.round(190 * hpMult), atk: Math.round(62 * atkMult), mag: 12, def: 19, stats: { str: 14, dex: 14, agi: 13, int: 9, wil: 11, luk: 11 }, move: 4, basicRange: [2, 3], skills: SKILLS.e_spear }),
      mk({ id: "g1_ar",  squadId: "g1", name: "남문 강노병",   role: "1부대 · 천갑", team: "enemy", classKey: "crossbow", armor: "cloth", traits: ["eagle_eye"], isArcher: true, spriteKey: "enemy_archer", portraitKey: "boss", gx: 16, gy: 18, facing: "SW", hp: Math.round(150 * hpMult), atk: Math.round(60 * atkMult), mag: 18, def: 14, stats: { str: 11, dex: 16, agi: 15, int: 10, wil: 10, luk: 13 }, move: 4, basicRange: [2, 5], skills: SKILLS.e_archer }),

      // ---- GROUP 2: 서측 기습대 (4기 — Cloth Raiders + Robe Hexer!) ----
      mk({ id: "g2_swA", squadId: "g2", name: "서측 돌격병 A", role: "2부대 · 천갑", team: "enemy", classKey: "raider", armor: "cloth", traits: ["bloodlust"], spriteKey: "soldier", portraitKey: "boss", gx: 4, gy: 15, facing: "SW", hp: Math.round(180 * hpMult), atk: Math.round(62 * atkMult), mag: 12, def: 16, stats: { str: 14, dex: 15, agi: 17, int: 9, wil: 10, luk: 13 }, move: 5, basicRange: [2, 2], skills: SKILLS.e_sword }),
      mk({ id: "g2_swB", squadId: "g2", name: "서측 돌격병 B", role: "2부대 · 가죽", team: "enemy", classKey: "raider", armor: "leather", traits: ["bloodlust"], spriteKey: "soldier", portraitKey: "boss", gx: 7, gy: 15, facing: "SW", hp: Math.round(185 * hpMult), atk: Math.round(62 * atkMult), mag: 12, def: 18, stats: { str: 15, dex: 14, agi: 16, int: 9, wil: 10, luk: 12 }, move: 5, basicRange: [2, 2], skills: SKILLS.e_sword }),
      mk({ id: "g2_sp",  squadId: "g2", name: "서측 창병",     role: "2부대 · 가죽", team: "enemy", classKey: "imperial_lancer", armor: "leather", traits: ["spear_mastery"], isSpear: true, spriteKey: "soldier", portraitKey: "boss", gx: 5, gy: 14, facing: "SW", hp: Math.round(195 * hpMult), atk: Math.round(63 * atkMult), mag: 12, def: 19, stats: { str: 14, dex: 14, agi: 14, int: 9, wil: 11, luk: 11 }, move: 4, basicRange: [2, 3], skills: SKILLS.e_spear }),
      mk({ id: "g2_hx",  squadId: "g2", name: "서측 주술사",   role: "2부대 · 로브", team: "enemy", classKey: "hexer", armor: "robe", traits: ["dark_chant"], isMage: true, isHexer: true, spriteKey: "ally", portraitKey: "boss", gx: 6, gy: 13, facing: "SW", hp: Math.round(155 * hpMult), atk: 34, mag: Math.round(66 * atkMult), def: 14, stats: { str: 8, dex: 13, agi: 12, int: 17, wil: 16, luk: 12 }, move: 4, basicRange: [2, 4], skills: SKILLS.e_hexer }),

      // ---- GROUP 3: 동측 저격진 (4기 — Plate + Leather + Cloth Snipers + Hexer!) ----
      mk({ id: "g3_sh",  squadId: "g3", name: "동망루 방패병", role: "3부대 · 중갑", team: "enemy", classKey: "heavy_guard", armor: "plate", traits: ["phalanx_drill"], isShield: true, spriteKey: "soldier", portraitKey: "boss", gx: 24, gy: 16, facing: "SW", hp: Math.round(225 * hpMult), atk: Math.round(58 * atkMult), mag: 12, def: 29, stats: { str: 16, dex: 11, agi: 9, int: 8, wil: 14, luk: 9 }, move: 4, basicRange: [2, 2], skills: SKILLS.e_shield }),
      mk({ id: "g3_sp",  squadId: "g3", name: "동망루 창병",   role: "3부대 · 가죽", team: "enemy", classKey: "imperial_lancer", armor: "leather", traits: ["spear_mastery"], isSpear: true, spriteKey: "soldier", portraitKey: "boss", gx: 25, gy: 15, facing: "SW", hp: Math.round(200 * hpMult), atk: Math.round(63 * atkMult), mag: 12, def: 20, stats: { str: 15, dex: 14, agi: 14, int: 9, wil: 11, luk: 11 }, move: 4, basicRange: [2, 3], skills: SKILLS.e_spear }),
      mk({ id: "g3_arA", squadId: "g3", name: "동망루 저격병", role: "3부대 · 천갑", team: "enemy", classKey: "crossbow", armor: "cloth", traits: ["eagle_eye"], isArcher: true, spriteKey: "enemy_archer", portraitKey: "boss", gx: 24, gy: 14, facing: "SW", hp: Math.round(155 * hpMult), atk: Math.round(64 * atkMult), mag: 20, def: 14, stats: { str: 11, dex: 17, agi: 16, int: 10, wil: 11, luk: 14 }, move: 4, basicRange: [2, 5], skills: SKILLS.e_archer }),
      mk({ id: "g3_hx",  squadId: "g3", name: "동망루 환술사", role: "3부대 · 로브", team: "enemy", classKey: "hexer", armor: "robe", traits: ["dark_chant"], isMage: true, isHexer: true, spriteKey: "ally", portraitKey: "boss", gx: 26, gy: 14, facing: "SW", hp: Math.round(160 * hpMult), atk: 34, mag: Math.round(68 * atkMult), def: 14, stats: { str: 8, dex: 13, agi: 13, int: 18, wil: 16, luk: 12 }, move: 4, basicRange: [2, 4], skills: SKILLS.e_hexer }),

      // ---- GROUP 4: 중앙 내곽 방진대 (4기) ----
      mk({ id: "g4_shA", squadId: "g4", name: "내곽 방패근위 A", role: "4부대 · 중갑", team: "enemy", classKey: "heavy_guard", armor: "plate", traits: ["phalanx_drill", "steadfast"], isShield: true, spriteKey: "soldier", portraitKey: "boss", gx: 14, gy: 11, facing: "SW", hp: Math.round(240 * hpMult), atk: Math.round(60 * atkMult), mag: 14, def: 30, stats: { str: 16, dex: 12, agi: 9, int: 9, wil: 15, luk: 10 }, move: 4, basicRange: [2, 2], skills: SKILLS.e_shield }),
      mk({ id: "g4_shB", squadId: "g4", name: "내곽 방패근위 B", role: "4부대 · 중갑", team: "enemy", classKey: "heavy_guard", armor: "plate", traits: ["phalanx_drill", "steadfast"], isShield: true, spriteKey: "soldier", portraitKey: "boss", gx: 17, gy: 11, facing: "SW", hp: Math.round(240 * hpMult), atk: Math.round(60 * atkMult), mag: 14, def: 30, stats: { str: 16, dex: 12, agi: 9, int: 9, wil: 15, luk: 10 }, move: 4, basicRange: [2, 2], skills: SKILLS.e_shield }),
      mk({ id: "g4_spA", squadId: "g4", name: "내곽 근위창병",   role: "4부대 · 가죽", team: "enemy", classKey: "imperial_lancer", armor: "leather", traits: ["spear_mastery"], isSpear: true, spriteKey: "soldier", portraitKey: "boss", gx: 14, gy: 10, facing: "SW", hp: Math.round(210 * hpMult), atk: Math.round(65 * atkMult), mag: 12, def: 21, stats: { str: 15, dex: 15, agi: 14, int: 9, wil: 12, luk: 12 }, move: 4, basicRange: [2, 3], skills: SKILLS.e_spear }),
      mk({ id: "g4_hx",  squadId: "g4", name: "내곽 주술근위",   role: "4부대 · 로브", team: "enemy", classKey: "hexer", armor: "robe", traits: ["dark_chant"], isMage: true, isHexer: true, spriteKey: "ally", portraitKey: "boss", gx: 17, gy: 10, facing: "SW", hp: Math.round(175 * hpMult), atk: 36, mag: Math.round(70 * atkMult), def: 15, stats: { str: 8, dex: 14, agi: 13, int: 18, wil: 17, luk: 13 }, move: 4, basicRange: [2, 4], skills: SKILLS.e_hexer }),

      // ---- GROUP 5: 흑갑장군 친위대 (4기, Boss Varkas) ----
      mk({ id: "boss",   squadId: "g5", name: "흑갑장군 바르카스", role: "5부대 · 흑철중갑", team: "enemy", classKey: "warlord", armor: "plate", traits: ["iron_will", "dread_aura"], isBoss: true, spriteKey: "boss", portraitKey: "boss", gx: 15, gy: 3, facing: "SW", hp: Math.round(720 * hpMult), atk: Math.round(86 * atkMult), mag: 54, def: 30, stats: { str: 21, dex: 16, agi: 13, int: 15, wil: 20, luk: 14 }, move: 4, basicRange: [2, 2], skills: SKILLS.boss }),
      mk({ id: "g5_sh",  squadId: "g5", name: "친위 방패병",       role: "5부대 · 중갑", team: "enemy", classKey: "heavy_guard", armor: "plate", traits: ["phalanx_drill", "steadfast"], isShield: true, spriteKey: "soldier", portraitKey: "boss", gx: 16, gy: 4, facing: "SW", hp: Math.round(255 * hpMult), atk: Math.round(62 * atkMult), mag: 14, def: 32, stats: { str: 17, dex: 12, agi: 10, int: 9, wil: 15, luk: 10 }, move: 4, basicRange: [2, 2], skills: SKILLS.e_shield }),
      mk({ id: "g5_sp",  squadId: "g5", name: "친위 근위창병",     role: "5부대 · 가죽", team: "enemy", classKey: "imperial_lancer", armor: "leather", traits: ["spear_mastery"], isSpear: true, spriteKey: "soldier", portraitKey: "boss", gx: 14, gy: 4, facing: "SW", hp: Math.round(220 * hpMult), atk: Math.round(66 * atkMult), mag: 14, def: 22, stats: { str: 16, dex: 16, agi: 15, int: 10, wil: 13, luk: 12 }, move: 4, basicRange: [2, 3], skills: SKILLS.e_spear }),
      mk({ id: "g5_hx",  squadId: "g5", name: "친위 대주술사",     role: "5부대 · 로브", team: "enemy", classKey: "hexer", armor: "robe", traits: ["dark_chant", "clear_mind"], isMage: true, isHexer: true, spriteKey: "ally", portraitKey: "boss", gx: 16, gy: 2, facing: "SW", hp: Math.round(190 * hpMult), atk: 38, mag: Math.round(74 * atkMult), def: 16, stats: { str: 9, dex: 14, agi: 14, int: 19, wil: 18, luk: 14 }, move: 4, basicRange: [2, 4], skills: SKILLS.e_hexer }),
    ],
  };
}

function getSquadLivingUnits(state, squadId) {
  return state.units.filter((u) => u.team === "enemy" && u.hp > 0 && u.squadId === squadId);
}

function isAnySquadAlerted(state) {
  return Object.values(state.squads).some((sq) => sq.alerted && !sq.cleared && getSquadLivingUnits(state, sq.id).length > 0);
}

function checkSquadAlerts(state) {
  const newlyAlerted = [];
  const allies = getLivingUnits(state, "ally");
  if (allies.length === 0) return newlyAlerted;

  for (const sq of Object.values(state.squads)) {
    if (sq.alerted || sq.cleared) continue;
    const members = getSquadLivingUnits(state, sq.id);
    if (members.length === 0) continue;
    let triggered = false;
    for (const m of members) {
      if (m.hp < m.maxHp) { triggered = true; break; }
      for (const a of allies) {
        if (manhattan(a.gx, a.gy, m.gx, m.gy) <= sq.alertRange) { triggered = true; break; }
      }
      if (triggered) break;
    }
    if (triggered) {
      sq.alerted = true;
      for (const m of members) m.ct = Math.max(m.ct || 0, 38);
      newlyAlerted.push(sq);
    }
  }
  return newlyAlerted;
}

function checkSquadClears(state) {
  const newlyCleared = [];
  for (const sq of Object.values(state.squads)) {
    if (sq.cleared) continue;
    if (getSquadLivingUnits(state, sq.id).length === 0) {
      sq.cleared = true;
      state.stats.squadsCleared++;
      newlyCleared.push(sq);
      for (const a of getLivingUnits(state, "ally")) {
        a.hp = Math.min(a.maxHp, a.hp + Math.round(a.maxHp * 0.25));
        a.ap = Math.min(a.maxAp, (a.ap || 0) + 30);
        adjustCondition(a, 18);
      }
    }
  }
  return newlyCleared;
}

// ---- Elevation-Weighted Split Movement, Sealed Gap Wall & Path-Backtrack MV Refund ----
function isBlockedForTraversal(gx, gy, state, unit) {
  if (!inBounds(gx, gy) || isPillarTile(gx, gy)) return true;
  if (unit && isSealedFormationGap(gx, gy, unit.team, state)) return true;
  const occ = getUnitAt(state, gx, gy);
  if (!occ || occ.id === unit.id) return false;
  return occ.team !== unit.team;
}

function canStopOnTile(gx, gy, unit, state) {
  if (!inBounds(gx, gy) || isPillarTile(gx, gy)) return false;
  const occ = getUnitAt(state, gx, gy);
  if (occ && occ.id !== unit.id) return false;
  if (isSealedFormationGap(gx, gy, unit.team, state)) return false;
  if (isHostileOrthogonalTile(gx, gy, unit.team, state)) return false;
  return true;
}

function getStepMoveCost(fromGx, fromGy, toGx, toGy, unit) {
  const dElev = ELEV[toGy][toGx] - ELEV[fromGy][fromGx];
  if (Math.abs(dElev) > getUnitMaxClimb(unit)) return Infinity;
  const arm = ARMOR_DEFS[unit?.armor] || ARMOR_DEFS.leather;
  const discount = getTraitSum(unit || {}, "uphillDiscount", 0);
  if (dElev >= 2) return Math.max(18, 22 + (arm.uphillExtra || 0) - discount); // 2-tier cliff leap up!
  if (dElev === 1) return Math.max(11, 15 + (arm.uphillExtra || 0) - discount); // 1-tier uphill
  if (dElev <= -2) return 10; // 2-tier controlled cliff drop
  if (dElev === -1) return 7; // 1-tier downhill
  return 10; // Flat step
}

function runWeightedDijkstra(startGx, startGy, maxBudget, unit, state) {
  const key = (x, y) => `${x},${y}`;
  const dist = new Map([[key(startGx, startGy), 0]]);
  const queue = [{ gx: startGx, gy: startGy, cost: 0 }];
  const maxClimb = getUnitMaxClimb(unit);

  while (queue.length > 0) {
    queue.sort((a, b) => a.cost - b.cost);
    const cur = queue.shift();
    const ck = key(cur.gx, cur.gy);
    if (cur.cost > (dist.get(ck) ?? Infinity)) continue;
    const curElev = ELEV[cur.gy][cur.gx];

    for (const [dx, dy] of [[0, 1], [0, -1], [1, 0], [-1, 0]]) {
      const nx = cur.gx + dx, ny = cur.gy + dy;
      if (isBlockedForTraversal(nx, ny, state, unit)) continue;
      if (Math.abs(ELEV[ny][nx] - curElev) > maxClimb) continue;
      const stepC = getStepMoveCost(cur.gx, cur.gy, nx, ny, unit);
      const nextCost = cur.cost + stepC;
      if (nextCost > maxBudget) continue;
      const nk = key(nx, ny);
      if (nextCost < (dist.get(nk) ?? Infinity)) {
        dist.set(nk, nextCost);
        queue.push({ gx: nx, gy: ny, cost: nextCost });
      }
    }
  }
  return dist;
}

function getReachableTiles(unit, state) {
  // Supports both split-movement forward expansion AND path-backtrack MV refund toward moveAnchor!
  const anchor = unit.moveAnchor || { gx: unit.gx, gy: unit.gy, mvAtAnchor: unit.mv ?? 40, spentFromAnchor: 0 };
  const budget = Math.max(0, anchor.mvAtAnchor);
  const anchorDist = runWeightedDijkstra(anchor.gx, anchor.gy, budget, unit, state);
  const out = [];

  for (const [k, anchorCost] of anchorDist.entries()) {
    const [gx, gy] = k.split(",").map(Number);
    if (gx === unit.gx && gy === unit.gy) continue;
    if (!canStopOnTile(gx, gy, unit, state)) continue;
    const deltaMv = anchorCost - anchor.spentFromAnchor; // Negative = backtrack refund!
    out.push({
      gx, gy,
      cost: anchorCost,
      anchorCost,
      deltaMv,
      isBacktrack: deltaMv < 0,
      isOrigin: gx === anchor.gx && gy === anchor.gy,
    });
  }
  return out;
}

function findPath(sx, sy, tx, ty, unit, state) {
  if (sx === tx && sy === ty) return [];
  if (!canStopOnTile(tx, ty, unit, state)) return [];
  const key = (x, y) => `${x},${y}`;
  const open = [{ x: sx, y: sy, g: 0, f: manhattan(sx, sy, tx, ty) * 7 }];
  const cameFrom = new Map();
  const gScore = new Map([[key(sx, sy), 0]]);
  const closed = new Set();
  const maxClimb = getUnitMaxClimb(unit);

  while (open.length > 0) {
    open.sort((a, b) => a.f - b.f);
    const cur = open.shift();
    const ck = key(cur.x, cur.y);
    if (cur.x === tx && cur.y === ty) {
      const path = [];
      let n = ck;
      while (cameFrom.has(n)) {
        const [px, py] = n.split(",").map(Number);
        path.unshift({ gx: px, gy: py });
        n = cameFrom.get(n);
      }
      return path;
    }
    closed.add(ck);
    const curElev = ELEV[cur.y][cur.x];
    for (const [dx, dy] of [[0, 1], [0, -1], [1, 0], [-1, 0]]) {
      const nx = cur.x + dx, ny = cur.y + dy;
      if (isBlockedForTraversal(nx, ny, state, unit)) continue;
      if (Math.abs(ELEV[ny][nx] - curElev) > maxClimb) continue;
      const nk = key(nx, ny);
      if (closed.has(nk)) continue;
      const tg = cur.g + getStepMoveCost(cur.x, cur.y, nx, ny, unit);
      if (tg < (gScore.get(nk) ?? Infinity)) {
        cameFrom.set(nk, ck);
        gScore.set(nk, tg);
        open.push({ x: nx, y: ny, g: tg, f: tg + manhattan(nx, ny, tx, ty) * 7 });
      }
    }
  }
  return [];
}

function applyMoveOutcome(unit, destGx, destGy, anchorCost) {
  if (!unit.moveAnchor) {
    unit.moveAnchor = { gx: unit.gx, gy: unit.gy, mvAtAnchor: unit.mv, spentFromAnchor: 0 };
  }
  const prevSpent = unit.moveAnchor.spentFromAnchor || 0;
  const deltaMv = anchorCost - prevSpent; // negative means refund!
  unit.gx = destGx;
  unit.gy = destGy;
  unit.moveAnchor.spentFromAnchor = anchorCost;
  unit.mv = Math.max(0, unit.moveAnchor.mvAtAnchor - anchorCost);
  unit.turnMvSpent = Math.max(0, (unit.turnMvSpent || 0) + deltaMv);
  unit.moved = anchorCost > 0 || unit.actionsTakenThisTurn > 0;
  return { deltaMv, refunded: deltaMv < 0 ? -deltaMv : 0 };
}

function lockPreActionMoveAnchor(unit) {
  if (!unit) return;
  unit.moveAnchor = { gx: unit.gx, gy: unit.gy, mvAtAnchor: unit.mv, spentFromAnchor: 0 };
}

function getEffectiveMove(unit, state = null) {
  // Helper returning approximate flat-tile range from current MV
  return Math.max(0, Math.floor((unit.mv || 0) / 10));
}

// ---- Skill Targeting, Elevation Range Modifiers, AoE & Phalanx Helpers ----
function isCardinalPillarBlocked(ox, oy, gx, gy) {
  const dx = gx - ox, dy = gy - oy;
  if (dx === 0 && Math.abs(dy) >= 2 && Math.abs(dy) <= 3) {
    const sy = Math.sign(dy);
    for (let s = 1; s < Math.abs(dy); s++) if (isPillarTile(ox, oy + sy * s)) return true;
  } else if (dy === 0 && Math.abs(dx) >= 2 && Math.abs(dx) <= 3) {
    const sx = Math.sign(dx);
    for (let s = 1; s < Math.abs(dx); s++) if (isPillarTile(ox + sx * s, oy)) return true;
  }
  return false;
}

function canUseSkill(unit, skill) {
  if (!unit || !skill) return false;
  if ((unit.ap || 0) < (skill.apCost || 0)) return false;
  if ((unit.sp || 0) < (skill.spCost || 0)) return false;
  // Basic attack (skills[0]) is repeatable as long as AP allows; active skills/ultimates max 1x per turn
  const isBasic = unit.skills && unit.skills[0] && unit.skills[0].id === skill.id;
  if (!isBasic && skill.type !== "item" && skill.type !== "tool" && (unit.usedSkillsThisTurn || []).includes(skill.id)) return false;
  return true;
}

// v8 Elevation Range Modifiers:
// - Melee (phys): uphill = -1 range per +1 tier; downhill = unchanged.
// - Ranged / Magic / Mental / Tool: uphill = -1 range per +2 tiers; downhill = +1 range per -2 tiers.
// - Across any elevation step (dElev !== 0), minRange=2 attacks can strike Manhattan 1 (since ledge exclusion is lifted!).
function getEffectiveRangeBounds(caster, skill, fromPos, targetPos) {
  if (!skill || (skill.minRange === 0 && skill.maxRange === 0)) {
    return { minRange: 0, maxRange: 0, dElev: 0, rangeDelta: 0 };
  }
  const ox = fromPos ? fromPos.gx : caster.gx;
  const oy = fromPos ? fromPos.gy : caster.gy;
  const tx = targetPos.gx, ty = targetPos.gy;
  if (!inBounds(ox, oy) || !inBounds(tx, ty)) {
    return { minRange: skill.minRange, maxRange: 0, dElev: 0, rangeDelta: 0 };
  }
  const dElev = ELEV[ty][tx] - ELEV[oy][ox];
  let rangeDelta = 0;
  let maxRange = skill.maxRange;

  if (skill.type === "phys") {
    if (dElev > 0) rangeDelta = -dElev; // Every +1 tier uphill = -1 range
    maxRange = skill.maxRange + rangeDelta; // Can drop to 0 on +2 cliff for range-2 swords!
  } else if (["ranged", "mag", "mental", "tool"].includes(skill.type)) {
    if (dElev > 0) rangeDelta = -Math.floor(dElev / 2) || 0; // Every +2 tiers uphill = -1 range
    else if (dElev < 0) rangeDelta = Math.floor(Math.abs(dElev) / 2); // Every -2 tiers downhill = +1 range
    maxRange = Math.max(1, skill.maxRange + rangeDelta);
  }

  const minRange = (dElev !== 0 && skill.minRange === 2 && maxRange >= 1) ? 1 : skill.minRange;
  return { minRange, maxRange, dElev, rangeDelta };
}

function getSkillTargetTiles(caster, skill, overridePos = null) {
  const ox = overridePos ? overridePos.gx : caster.gx;
  const oy = overridePos ? overridePos.gy : caster.gy;
  if (skill.minRange === 0 && skill.maxRange === 0) return [{ gx: ox, gy: oy }];
  const tiles = [];
  const searchMax = skill.maxRange + (["ranged", "mag", "mental", "tool"].includes(skill.type) ? 2 : 0);
  const minX = Math.max(0, ox - searchMax), maxX = Math.min(GRID_SIZE - 1, ox + searchMax);
  const minY = Math.max(0, oy - searchMax), maxY = Math.min(GRID_SIZE - 1, oy + searchMax);
  for (let gy = minY; gy <= maxY; gy++) {
    for (let gx = minX; gx <= maxX; gx++) {
      if (isPillarTile(gx, gy)) continue;
      const d = manhattan(ox, oy, gx, gy);
      const b = getEffectiveRangeBounds(caster, skill, { gx: ox, gy: oy }, { gx, gy });
      if (b.maxRange < 1 || d < b.minRange || d > b.maxRange) continue;
      if (skill.type === "phys" && b.maxRange <= 3 && isCardinalPillarBlocked(ox, oy, gx, gy)) continue;
      tiles.push({ gx, gy });
    }
  }
  return tiles;
}

function getAoETiles(caster, skill, tx, ty, overridePos = null) {
  const ox = overridePos ? overridePos.gx : caster.gx;
  const oy = overridePos ? overridePos.gy : caster.gy;
  if (skill.aoe === "single" || skill.aoe === "heal") return inBounds(tx, ty) ? [{ gx: tx, gy: ty }] : [];
  if (skill.aoe === "cross") {
    return [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]]
      .map(([dx, dy]) => ({ gx: tx + dx, gy: ty + dy }))
      .filter((t) => inBounds(t.gx, t.gy) && !isPillarTile(t.gx, t.gy));
  }
  if (skill.aoe === "box3") {
    const out = [];
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      if (inBounds(tx + dx, ty + dy) && !isPillarTile(tx + dx, ty + dy)) out.push({ gx: tx + dx, gy: ty + dy });
    }
    return out;
  }
  if (skill.aoe === "radius2" || skill.aoe === "radius3") {
    const rad = skill.aoe === "radius3" ? 3 : 2, out = [];
    for (let gy = Math.max(0, oy - rad); gy <= Math.min(GRID_SIZE - 1, oy + rad); gy++) {
      for (let gx = Math.max(0, ox - rad); gx <= Math.min(GRID_SIZE - 1, ox + rad); gx++) {
        if (manhattan(ox, oy, gx, gy) <= rad && !isPillarTile(gx, gy)) out.push({ gx, gy });
      }
    }
    return out;
  }
  if (skill.aoe === "line4") {
    const [dx, dy] = DIR_VEC[getFacingFromDelta(tx - ox, ty - oy)], out = [];
    for (let step = 1; step <= 4; step++) {
      const gx = ox + dx * step, gy = oy + dy * step;
      if (!inBounds(gx, gy) || isPillarTile(gx, gy)) break;
      out.push({ gx, gy });
    }
    return out;
  }
  return [{ gx: tx, gy: ty }];
}

function hasAdjacentSameTeam(unit, state, overridePos = null, filterFn = null) {
  const ux = overridePos ? overridePos.gx : unit.gx;
  const uy = overridePos ? overridePos.gy : unit.gy;
  return state.units.some((o) => {
    if (o.hp <= 0 || o.placed === false || o.team !== unit.team || o.id === unit.id) return false;
    if (filterFn && !filterFn(o)) return false;
    return manhattan(ux, uy, o.gx, o.gy) === 1;
  });
}

function isHeroPassiveActive(hero, state, overridePos = null) {
  return Boolean(hero && hero.id === "hero" && (hero.hp / hero.maxHp <= 0.6 || hasAdjacentSameTeam(hero, state, overridePos)));
}

function isPhalanxShielded(unit, state, overridePos = null) {
  return Boolean(unit && unit.team === "ally" && unit.id !== "shield" && hasAdjacentSameTeam(unit, state, overridePos, (o) => o.id === "shield"));
}

function findLinkAssistAlly(attacker, defender, skill, state) {
  if (!attacker || !defender || attacker.team !== "ally" || skill.aoe !== "single") return null;
  if (["heal", "buff", "aegis", "item", "tool"].includes(skill.type) || defender.hp <= 0) return null;
  let best = null, bestW = -1;
  for (const ally of state.units) {
    if (ally.hp <= 0 || ally.placed === false || ally.team !== "ally" || ally.id === attacker.id || ally.brokenTurns > 0 || ally.fearTurns > 0) continue;
    const basic = ally.skills?.[0] || { type: ally.isArcher ? "ranged" : ally.isMage ? "mag" : "phys", minRange: ally.basicRange[0], maxRange: ally.basicRange[1] };
    const b = getEffectiveRangeBounds(ally, basic, { gx: ally.gx, gy: ally.gy }, { gx: defender.gx, gy: defender.gy });
    const d = manhattan(ally.gx, ally.gy, defender.gx, defender.gy);
    if (b.maxRange >= 1 && d >= b.minRange && d <= b.maxRange) {
      if (basic.type === "phys" && b.maxRange <= 3 && isCardinalPillarBlocked(ally.gx, ally.gy, defender.gx, defender.gy)) continue;
      const w = (ally.id === "ally" ? 1.5 : 1.0) * Math.max(ally.atk, ally.mag);
      if (w > bestW) { bestW = w; best = ally; }
    }
  }
  return best;
}

function canCounterattack(attacker, defender, skill, state, overrideAttackerPos = null) {
  if (!defender || !attacker || skill.noCounter || skill.isUltimate || skill.aoe !== "single") return false;
  if (["heal", "buff", "aegis", "ranged", "mag", "mental", "item", "tool"].includes(skill.type)) return false;
  if (defender.slowTurns > 0 || defender.brokenTurns > 0 || defender.fearTurns > 0) return false;
  if (defender.isBoss && state.telegraph && state.telegraph.casterId === defender.id) return false;
  const aPos = overrideAttackerPos || { gx: attacker.gx, gy: attacker.gy };
  if (getRelativePosition(aPos, { gx: defender.gx, gy: defender.gy }, defender.facing) === "rear") return false;
  const basic = defender.skills?.[0] || { type: defender.isArcher ? "ranged" : defender.isMage ? "mag" : "phys", minRange: defender.basicRange[0], maxRange: defender.basicRange[1] };
  const b = getEffectiveRangeBounds(defender, basic, { gx: defender.gx, gy: defender.gy }, aPos);
  const d = manhattan(aPos.gx, aPos.gy, defender.gx, defender.gy);
  if (b.maxRange < 1 || d < b.minRange || d > b.maxRange) return false;
  if (basic.type === "phys" && b.maxRange <= 3 && isCardinalPillarBlocked(defender.gx, defender.gy, aPos.gx, aPos.gy)) return false;
  return true;
}

function computeKnockbackOutcome(attackerPos, defender, dir, state) {
  const [dx, dy] = DIR_VEC[dir];
  const nx = defender.gx + dx, ny = defender.gy + dy;
  if (!inBounds(nx, ny)) return { pushed: false, collided: true, reason: "벽 충돌", bonusDmg: 35 };
  if (isPillarTile(nx, ny)) return { pushed: false, collided: true, reason: "기둥 충돌", bonusDmg: 35 };
  if (getUnitAt(state, nx, ny)) return { pushed: false, collided: true, reason: "유닛 충돌", bonusDmg: 35 };
  if (Math.abs(ELEV[ny][nx] - ELEV[defender.gy][defender.gx]) > 1) return { pushed: false, collided: true, reason: "단차 충돌", bonusDmg: 35 };
  if (isSealedFormationGap(nx, ny, defender.team, state)) return { pushed: false, collided: true, reason: "방진벽 충돌", bonusDmg: 35 };
  if (isHostileOrthogonalTile(nx, ny, defender.team, state)) return { pushed: false, collided: true, reason: "배제선 충돌", bonusDmg: 35 };
  return { pushed: true, destGx: nx, destGy: ny, collided: false, bonusDmg: 0 };
}

// ---- Affinity, Hit/Evasion, Crit Rate & Multiplier, Skewed Variance Equations ----
function computeAffinityMultiplier(attacker, defender, skill) {
  const affKey = skill.affinity || (skill.type === "mag" ? "arcane" : skill.type === "ranged" ? "pierce" : "slash");
  const affDef = AFFINITY_DEFS[affKey] || AFFINITY_DEFS.slash;
  const defArmor = ARMOR_DEFS[defender.armor] || ARMOR_DEFS.leather;
  let mult = defArmor.resist[affKey] ?? 1.0;

  if (affDef.domain === "mental") {
    const defWil = defender.stats?.wil || 12;
    const defInt = defender.stats?.int || 12;
    const mentalRes = clamp(
      1.18 - (defWil * 0.015 + defInt * 0.008) - getTraitSum(defender, "mentalRes", 0)
      - (defender.calmTurns > 0 ? 0.18 : 0) + (defender.gloomTurns > 0 ? 0.12 : 0),
      0.60, 1.25
    );
    mult *= mentalRes;
  } else if (affKey === "stigma" && (defender.isBoss || defender.isHexer)) {
    mult *= 1.14;
  }
  return { mult: Number(mult.toFixed(2)), affKey, affDef };
}

function computeHitAndCrit(attacker, defender, skill, state, aPos = { gx: attacker.gx, gy: attacker.gy }, effAttCond = attacker.condBase ?? 70, effDefCond = defender.condBase ?? 70) {
  const aStats = attacker.stats || { str: 12, dex: 12, agi: 12, int: 12, wil: 12, luk: 12 };
  const dStats = defender.stats || { str: 12, dex: 12, agi: 12, int: 12, wil: 12, luk: 12 };
  const aArm = ARMOR_DEFS[attacker.armor] || ARMOR_DEFS.leather;
  const dArm = ARMOR_DEFS[defender.armor] || ARMOR_DEFS.leather;
  const affDef = AFFINITY_DEFS[skill.affinity || "slash"] || AFFINITY_DEFS.slash;

  const rel = getRelativePosition(aPos, { gx: defender.gx, gy: defender.gy }, defender.facing);
  const aElev = ELEV[aPos.gy][aPos.gx], dElev = ELEV[defender.gy][defender.gx];
  const inSmoke = Boolean(state && (isTileInSmoke(aPos.gx, aPos.gy, state) || isTileInSmoke(defender.gx, defender.gy, state)));

  let hitChance = 100;
  if (!skill.isUltimate && !["heal", "buff", "aegis", "item"].includes(skill.type) && !skill.createSmoke) {
    const elevAcc = aElev > dElev ? 6 : (aElev < dElev && affDef.domain === "physical" ? -5 : 0);
    const facingAcc = rel === "rear" ? 20 : rel === "side" ? 8 : 0;
    const smokePen = inSmoke ? (skill.type === "phys" ? -14 : -32) : 0;
    const statusAcc = (attacker.calmTurns > 0 ? 10 : 0) - (attacker.illusionTurns > 0 ? 22 : 0) - (attacker.fearTurns > 0 ? 12 : 0) + (attacker.fervorTurns > 0 ? -4 : 0) + smokePen;

    let acc, eva;
    if (affDef.domain === "mental") {
      acc = 80 + aStats.int * 0.95 + aStats.wil * 0.65 + aStats.luk * 0.25 + (skill.accMod || 0) + statusAcc + (effAttCond - 55) * 0.14;
      eva = 6 + dStats.wil * 0.95 + dStats.int * 0.45 + getTraitSum(defender, "mentalRes", 0) * 50 + (defender.calmTurns > 0 ? 12 : 0) - (defender.gloomTurns > 0 ? 10 : 0) + (effDefCond - 55) * 0.10;
    } else {
      acc = 84 + aStats.dex * 1.10 + aStats.luk * 0.35 + getTraitSum(attacker, "acc", 0) + (skill.accMod || 0) + elevAcc + facingAcc + statusAcc + (effAttCond - 55) * 0.14;
      let rawEva = 6 + dStats.agi * 1.05 + dStats.luk * 0.35 + dArm.evadeMod + getTraitSum(defender, "evade", 0) + (effDefCond - 55) * 0.12;
      if (defender.fervorTurns > 0) rawEva -= 6;
      if (defender.illusionTurns > 0) rawEva -= 10;
      if (defender.slowTurns > 0) rawEva -= 12;
      if (defender.brokenTurns > 0) rawEva -= 25;
      if (rel === "rear") rawEva *= 0.45;
      eva = Math.max(0, rawEva);
    }
    hitChance = clamp(Math.round(acc - eva), 20, 100);
  }

  const facingCrit = rel === "rear" ? 18 : rel === "side" ? 6 : 0;
  const statusCrit = (attacker.fervorTurns > 0 ? 12 : 0) + (attacker.calmTurns > 0 ? 8 : 0) - (attacker.gloomTurns > 0 ? 8 : 0);
  const critChance = (["heal", "buff", "aegis", "item"].includes(skill.type) || skill.createSmoke) ? 0 : clamp(
    Math.round(
      6 + aStats.dex * 0.65 + aStats.luk * 0.85 + aStats.agi * 0.20
      + aArm.critMod + getTraitSum(attacker, "crit", 0) + (skill.critMod || 0)
      + facingCrit + statusCrit + (effAttCond - 55) * 0.16 - dStats.luk * 0.30
    ),
    2, 85
  );

  const critMult = Number(clamp(
    1.42 + aStats.str * 0.006 + aStats.dex * 0.008 + aStats.luk * 0.012
    + getTraitSum(attacker, "critMult", 0)
    + (effAttCond >= 80 ? 0.10 : effAttCond <= 25 ? -0.10 : 0),
    1.35, 2.25
  ).toFixed(2));

  return { hitChance, critChance, critMult, rel, inSmoke };
}

function rollSkewedDamage(minDmg, maxDmg, effCond, luk = 12, rng = Math.random) {
  if (maxDmg <= minDmg) return minDmg;
  const norm = clamp((effCond - 50) / 50 + (luk - 12) * 0.008, -1, 1);
  let t;
  if (norm >= 0) {
    // Peak/good condition shifts density cleanly toward upper bound!
    t = 1 - Math.pow(rng(), 1 + norm * 1.45);
  } else {
    // Tired/exhausted condition shifts density cleanly toward lower bound!
    t = Math.pow(rng(), 1 + Math.abs(norm) * 1.45);
  }
  return clamp(Math.round(minDmg + (maxDmg - minDmg) * t), minDmg, maxDmg);
}

function computeCounterDamage(defender, attacker, state, overrideAttackerPos = null) {
  const aPos = overrideAttackerPos || { gx: attacker.gx, gy: attacker.gy };
  const basic = defender.skills?.[0] || { type: "phys", affinity: "slash", power: 1.0, defPen: 0 };
  const statBase = defender.isMage ? defender.mag : defender.atk;
  const atkMod = (defender.atkBuffTurns > 0 ? 1.2 : 1.0) * (defender.weakenTurns > 0 ? 0.8 : 1.0) * (defender.fervorTurns > 0 ? 1.12 : 1.0);
  const effDef = attacker.def * (attacker.armorBreakTurns > 0 ? 0.65 : 1.0);
  const { mult: affMult } = computeAffinityMultiplier(defender, attacker, basic);
  const elevMult = ELEV[defender.gy][defender.gx] > ELEV[aPos.gy][aPos.gx] ? 1.15 : (ELEV[defender.gy][defender.gx] < ELEV[aPos.gy][aPos.gx] && !defender.isMage ? 0.9 : 1.0);
  const guardMult = (attacker.guardTurns > 0 ? 0.7 : 1.0) * (isPhalanxShielded(attacker, state, aPos) ? 0.8 : 1.0);
  return Math.round(Math.max(12, (statBase * atkMod - effDef * 0.52) * 0.55) * affMult * elevMult * guardMult);
}

function computeDamagePreview(attacker, defender, skill, state, overrideAttackerPos = null, overrideAttCond = null, overrideDefCond = null) {
  const aPos = overrideAttackerPos || { gx: attacker.gx, gy: attacker.gy };
  const effAttCond = overrideAttCond !== null ? overrideAttCond : getConditionBand(attacker).center;
  const effDefCond = overrideDefCond !== null ? overrideDefCond : getConditionBand(defender).center;
  const mods = [];

  if (skill.type === "item") {
    const healAmt = skill.healHp || 0;
    if (skill.applyRegen) mods.push({ label: "지속 재생", kind: "good" });
    if (skill.mvGain) mods.push({ label: "기동 회복", kind: "good" });
    if (skill.spGainTarget) mods.push({ label: "성흔 충전", kind: "crit" });
    if (skill.condGain) mods.push({ label: "활력", kind: "good" });
    if (skill.applyCalm) mods.push({ label: "냉정", kind: "buff" });
    if (skill.clearMental) mods.push({ label: "정신 정화", kind: "buff" });
    return {
      damage: healAmt, minDamage: healAmt, maxDamage: healAmt, baseDamage: healAmt,
      hitChance: 100, critChance: 0, critMult: 1.0, skewBias: 0,
      affinityMult: 1.0, affinityKey: skill.affinity || "stigma", affinityLabel: AFFINITY_DEFS[skill.affinity || "stigma"].label,
      isHeal: true, assistDamage: 0, assistAlly: null, collisionDmg: 0, counterDmg: 0, canCounter: false,
      mods, willKill: false, willBreak: false, afterHp: Math.min(defender.maxHp, defender.hp + healAmt),
    };
  }

  if (skill.createSmoke) {
    mods.push({ label: "연막 전개", kind: "buff" });
    mods.push({ label: "원거리 시야 차단", kind: "info" });
    return {
      damage: 0, minDamage: 0, maxDamage: 0, baseDamage: 0,
      hitChance: 100, critChance: 0, critMult: 1.0, skewBias: 0,
      affinityMult: 1.0, affinityKey: skill.affinity || "illusion", affinityLabel: AFFINITY_DEFS[skill.affinity || "illusion"].label,
      isHeal: true, isSmoke: true, assistDamage: 0, assistAlly: null, collisionDmg: 0, counterDmg: 0, canCounter: false,
      mods, willKill: false, willBreak: false, afterHp: defender ? defender.hp : 0,
    };
  }

  if (skill.type === "heal" || skill.type === "buff" || skill.type === "aegis") {
    const healAmt = skill.power > 0 ? Math.round(skill.power * (attacker.atkBuffTurns > 0 ? 1.15 : 1.0)) : 0;
    if (skill.applyAtkBuff) mods.push({ label: "강화", kind: "buff" });
    if (skill.applyGuard) mods.push({ label: "철벽", kind: "buff" });
    if (skill.applyCalm) mods.push({ label: "냉정", kind: "buff" });
    if (skill.condGainAlly) mods.push({ label: "활력", kind: "good" });
    return {
      damage: healAmt, minDamage: healAmt, maxDamage: healAmt, baseDamage: healAmt,
      hitChance: 100, critChance: 0, critMult: 1.0, skewBias: 0,
      affinityMult: 1.0, affinityKey: skill.affinity || "stigma", affinityLabel: AFFINITY_DEFS[skill.affinity || "stigma"].label,
      isHeal: true, assistDamage: 0, assistAlly: null, collisionDmg: 0, counterDmg: 0, canCounter: false,
      mods, willKill: false, willBreak: false, afterHp: Math.min(defender.maxHp, defender.hp + healAmt),
    };
  }

  const { mult: affinityMult, affKey, affDef } = computeAffinityMultiplier(attacker, defender, skill);
  const { hitChance, critChance, critMult, rel, inSmoke } = computeHitAndCrit(attacker, defender, skill, state, aPos, effAttCond, effDefCond);

  const statBase = skill.type === "tool"
    ? Math.max(attacker.atk, attacker.mag, 68)
    : affDef.domain === "magic" ? Math.max(attacker.mag, attacker.atk * 0.72)
    : affDef.domain === "mental" ? Math.max(attacker.mag, (attacker.stats?.int || 12) * 3.2 + (attacker.stats?.wil || 12) * 1.6)
    : attacker.atk;

  const atkMod = (attacker.atkBuffTurns > 0 ? 1.2 : 1.0)
    * (attacker.weakenTurns > 0 ? 0.8 : 1.0)
    * (attacker.fervorTurns > 0 ? 1.12 : 1.0)
    * (attacker.gloomTurns > 0 ? 0.90 : 1.0);
  if (attacker.atkBuffTurns > 0) mods.push({ label: "강화", kind: "buff" });
  if (attacker.fervorTurns > 0) mods.push({ label: "고양", kind: "crit" });
  if (attacker.weakenTurns > 0) mods.push({ label: "위축", kind: "bad" });
  if (attacker.gloomTurns > 0) mods.push({ label: "우울", kind: "bad" });

  let passiveMult = 1.0;
  if (isHeroPassiveActive(attacker, state, aPos)) { passiveMult *= 1.1; mods.push({ label: "성흔", kind: "good" }); }
  if (attacker.isArcher && attacker.team === "ally" && hasAdjacentSameTeam(attacker, state, aPos)) { passiveMult *= 1.1; mods.push({ label: "진형사격", kind: "good" }); }
  const dist = manhattan(aPos.gx, aPos.gy, defender.gx, defender.gy);
  if (skill.sweetSpotMin && dist >= skill.sweetSpotMin) { passiveMult *= 1.15; mods.push({ label: "적정사거리", kind: "good" }); }

  const breakMult = defender.armorBreakTurns > 0 ? 0.65 : 1.0;
  if (defender.armorBreakTurns > 0) mods.push({ label: "파갑", kind: "crit" });
  const defScale = affDef.domain === "mental" ? 0.25 : affDef.domain === "magic" ? 0.36 : 0.52;
  const effDef = defender.def * breakMult * (1 - (skill.defPen || 0));

  const base = Math.max(16, (statBase * atkMod - effDef * defScale) * skill.power * passiveMult);
  const aElev = ELEV[aPos.gy][aPos.gx], dElev = ELEV[defender.gy][defender.gx];
  let elevMult = 1.0;
  if (aElev > dElev) { elevMult = attacker.isArcher ? 1.25 : 1.15; mods.push({ label: "고지", kind: "good" }); }
  else if (aElev < dElev && affDef.domain === "physical") { elevMult = 0.9; mods.push({ label: "저지", kind: "bad" }); }
  if (inSmoke) mods.push({ label: "연막", kind: "bad" });

  let relMult = 1.0;
  if (rel === "rear") { relMult = 1.3; mods.push({ label: "배면", kind: "crit" }); }
  else if (rel === "side") { relMult = 1.15; mods.push({ label: "측면", kind: "good" }); }

  let defMit = 1.0;
  if (defender.guardTurns > 0) { defMit *= 0.7; mods.push({ label: "철벽", kind: "bad" }); }
  if (isPhalanxShielded(defender, state)) { defMit *= 0.8; mods.push({ label: "방진", kind: "bad" }); }
  if (defender.fervorTurns > 0) { defMit *= 1.08; }

  let chargeMult = 1.0;
  const isChargingBoss = Boolean(defender.isBoss && state.telegraph && state.telegraph.casterId === defender.id);
  if (isChargingBoss) { chargeMult = 1.25; mods.push({ label: "약점", kind: "crit" }); }

  if (affinityMult >= 1.12) mods.push({ label: `${affDef.label} ▲`, kind: "crit" });
  else if (affinityMult <= 0.82) mods.push({ label: `${affDef.label} ▼`, kind: "bad" });

  const meanMain = Math.max(10, Math.round(base * affinityMult * elevMult * relMult * defMit * chargeMult));
  const spreadPct = attacker.calmTurns > 0 ? 0.07 : (attacker.fervorTurns > 0 || attacker.illusionTurns > 0) ? 0.20 : 0.14;
  const minMain = Math.max(8, Math.round(meanMain * (1 - spreadPct)));
  const maxMain = Math.max(minMain + 1, Math.round(meanMain * (1 + spreadPct)));
  const skewBias = clamp((effAttCond - 50) / 50 + ((attacker.stats?.luk || 12) - 12) * 0.008, -1, 1);

  const assistAlly = findLinkAssistAlly(attacker, defender, skill, state);
  let assistDamage = 0;
  if (assistAlly) {
    const aStat = assistAlly.isMage ? assistAlly.mag : assistAlly.atk;
    const ab = (assistAlly.atkBuffTurns > 0 ? 1.2 : 1.0) * (assistAlly.weakenTurns > 0 ? 0.8 : 1.0);
    assistDamage = Math.round(Math.max(14, aStat * ab - defender.def * breakMult * 0.45) * (assistAlly.id === "ally" ? 0.5 : 0.35));
    mods.push({ label: `${assistAlly.name} 협공`, kind: "crit" });
  }

  let collisionDmg = 0;
  if (skill.knockback) {
    const kb = computeKnockbackOutcome(aPos, defender, getFacingFromDelta(defender.gx - aPos.gx, defender.gy - aPos.gy), state);
    if (kb.collided) { collisionDmg = kb.bonusDmg; mods.push({ label: "충돌", kind: "crit" }); }
    else mods.push({ label: "넉백", kind: "info" });
  }

  if (skill.applyArmorBreak) mods.push({ label: "파갑", kind: "info" });
  if (skill.applyBurn) mods.push({ label: "화상", kind: "crit" });
  if (skill.applySlow) mods.push({ label: "둔화", kind: "info" });
  if (skill.applyIllusion) mods.push({ label: "환각", kind: "info" });
  if (skill.applyGloom) mods.push({ label: "우울", kind: "info" });
  if (skill.applyFear) mods.push({ label: "공포", kind: "crit" });
  if (skill.ctDelay) mods.push({ label: "행동 지연", kind: "info" });

  const minTotal = minMain + assistDamage + collisionDmg;
  const maxTotal = maxMain + assistDamage + collisionDmg;
  const expectedTotal = Math.round(minTotal + (maxTotal - minTotal) * clamp(0.5 + skewBias * 0.22, 0.2, 0.8));
  const afterHp = Math.max(0, defender.hp - expectedTotal);
  const afterHpMin = Math.max(0, defender.hp - maxTotal);
  const afterHpMax = Math.max(0, defender.hp - minTotal);
  const willKill = afterHp === 0;
  const willBreak = isChargingBoss && !willKill && expectedTotal >= state.telegraph.chargeHp;
  if (willBreak) mods.push({ label: "BREAK", kind: "crit" });

  const counterAllowed = !willKill && canCounterattack(attacker, defender, skill, state, aPos);
  const counterDmg = counterAllowed ? computeCounterDamage(defender, attacker, state, aPos) : 0;
  if (counterAllowed) mods.push({ label: "반격 주의", kind: "bad" });

  return {
    damage: expectedTotal,
    minDamage: minTotal,
    maxDamage: maxTotal,
    baseDamage: meanMain,
    minMain,
    maxMain,
    hitChance,
    critChance,
    critMult,
    skewBias,
    affinityMult,
    affinityKey: affKey,
    affinityLabel: affDef.label,
    domain: affDef.domain,
    isHeal: false,
    assistDamage,
    assistAlly,
    collisionDmg,
    canCounter: counterAllowed,
    counterDmg,
    mods,
    willKill,
    willBreak,
    afterHp,
    afterHpMin,
    afterHpMax,
    rel,
    inSmoke,
  };
}

function rollCombatHitOutcome(attacker, defender, skill, state, rng = Math.random) {
  // Samples fuzzy condition band dynamically on every strike!
  const effAttCond = sampleCondition(attacker, rng);
  const effDefCond = sampleCondition(defender, rng);
  const prev = computeDamagePreview(attacker, defender, skill, state, null, effAttCond, effDefCond);
  if (prev.isHeal) return { ...prev, evaded: false, isCrit: false, rolledMain: prev.damage, effAttCond, effDefCond };

  const evaded = prev.hitChance < 100 && (rng() * 100 >= prev.hitChance);
  if (evaded) {
    return { ...prev, evaded: true, isCrit: false, rolledMain: 0, effAttCond, effDefCond };
  }

  let rolledMain = rollSkewedDamage(prev.minMain, prev.maxMain, effAttCond, attacker.stats?.luk || 12, rng);
  const isCrit = prev.critChance > 0 && (rng() * 100 < prev.critChance);
  if (isCrit) {
    rolledMain = Math.round(rolledMain * prev.critMult);
  }
  return { ...prev, evaded: false, isCrit, rolledMain, effAttCond, effDefCond };
}

function getBossTelegraphTiles(boss, targetPos) {
  const dir = getFacingFromDelta(targetPos.gx - boss.gx, targetPos.gy - boss.gy);
  const [fx, fy] = DIR_VEC[dir], px = -fy, py = fx, tiles = [];
  for (let depth = 1; depth <= 3; depth++) {
    for (let lat = -1; lat <= 1; lat++) {
      const gx = boss.gx + fx * depth + px * lat, gy = boss.gy + fy * depth + py * lat;
      if (inBounds(gx, gy) && !isPillarTile(gx, gy)) tiles.push({ gx, gy });
    }
  }
  return { tiles, facing: dir, chargeHp: 200, maxChargeHp: 200 };
}

function shouldAwakenBoss(state) {
  if (state.bossAwakened) return false;
  const boss = getUnitById(state, "boss");
  if (!boss || boss.hp <= 0) return false;
  return state.squads.g5.alerted && (boss.hp / boss.maxHp <= 0.65 || state.bossTurnCounter >= 1);
}

function checkBattleOutcome(state) {
  if (getLivingUnits(state, "ally").length === 0) return "defeat";
  if (getLivingUnits(state, "enemy").length === 0) return "victory";
  return "ongoing";
}

function chooseBestEnemyAction(enemy, state) {
  if (enemy.brokenTurns > 0) return { type: "end" };
  const sq = state.squads[enemy.squadId];
  if (sq && !sq.alerted) return { type: "standby" };

  const allies = getLivingUnits(state, "ally");
  if (allies.length === 0) return null;

  const usableSkills = (enemy.skills || []).filter((sk) => canUseSkill(enemy, sk));
  const reachable = getReachableTiles(enemy, state);
  const candidates = [{ gx: enemy.gx, gy: enemy.gy, cost: 0, anchorCost: enemy.moveAnchor?.spentFromAnchor || 0 }, ...reachable];

  let best = null, bestScore = -1e9;

  for (const pos of candidates) {
    if (usableSkills.length > 0) {
      for (const sk of usableSkills) {
        if (sk.minRange === 0 && sk.maxRange === 0) {
          // Self-centered AoE (e.g. Boss dread roar)
          const aoe = getAoETiles(enemy, sk, pos.gx, pos.gy, pos);
          const hits = aoe.map((t) => getUnitAt(state, t.gx, t.gy)).filter((u) => u && u.team === "ally");
          if (hits.length >= 2) {
            const sum = hits.reduce((acc, tg) => acc + computeDamagePreview(enemy, tg, sk, state, pos).damage, 0);
            const score = sum * 1.9 + hits.length * 48 - pos.cost * 0.35 - sk.apCost * 0.25;
            if (score > bestScore) { bestScore = score; best = { type: "attack", moveTo: { gx: pos.gx, gy: pos.gy, anchorCost: pos.anchorCost }, tx: pos.gx, ty: pos.gy, targetId: hits[0].id, skill: sk }; }
          }
          continue;
        }
        for (const target of allies) {
          const d = manhattan(pos.gx, pos.gy, target.gx, target.gy);
          const bounds = getEffectiveRangeBounds(enemy, sk, pos, target);
          if (bounds.maxRange < 1 || d < bounds.minRange || d > bounds.maxRange) continue;
          if (sk.type === "phys" && bounds.maxRange <= 3 && isCardinalPillarBlocked(pos.gx, pos.gy, target.gx, target.gy)) continue;
          const prev = computeDamagePreview(enemy, target, sk, state, pos);
          const expDmg = prev.damage * (prev.hitChance / 100) * (1 + (prev.critChance / 100) * (prev.critMult - 1));
          const killB = prev.willKill ? 280 : 0;
          const elevB = ELEV[pos.gy][pos.gx] * 9;
          const flankB = prev.rel === "rear" ? 28 : (prev.rel === "side" ? 12 : 0);
          const prioB = (target.isMage || target.isArcher) ? 28 : 0;
          const debuffB = (sk.applyIllusion ? 32 : 0) + (sk.applyGloom ? 26 : 0) + (sk.applyFear ? 38 : 0) + (sk.applyArmorBreak ? 22 : 0) + (sk.ctDelay ? sk.ctDelay * 1.2 : 0);
          const kiteB = ((enemy.isArcher || enemy.isHexer) && d >= 3) ? 38 : (enemy.isSpear && d === 3 && !prev.canCounter ? 44 : 0);
          const cPen = prev.canCounter ? prev.counterDmg * 0.68 : 0;
          const score = expDmg * 2.1 + killB + elevB + flankB + prioB + debuffB + kiteB - cPen - pos.cost * 0.35 - sk.apCost * 0.15;
          if (score > bestScore) { bestScore = score; best = { type: "attack", moveTo: { gx: pos.gx, gy: pos.gy, anchorCost: pos.anchorCost }, tx: target.gx, ty: target.gy, targetId: target.id, skill: sk }; }
        }
      }
    }
  }

  // If already acted this turn and no attack is worth taking, conserve remaining AP/MV for CT refund!
  if (best) return best;
  if (enemy.actionsTakenThisTurn > 0) return { type: "end" };

  // Otherwise advance toward nearest ally
  for (const pos of candidates) {
    let minD = Infinity, nearest = allies[0];
    for (const a of allies) {
      const d = manhattan(pos.gx, pos.gy, a.gx, a.gy);
      if (d < minD) { minD = d; nearest = a; }
    }
    const ideal = (enemy.isArcher || enemy.isHexer) ? 4 : (enemy.isSpear ? 3 : 2);
    const elevB = ELEV[pos.gy][pos.gx] * (enemy.isArcher ? 8 : 3);
    const cohesion = (enemy.isShield || enemy.isSpear) && hasAdjacentSameTeam(enemy, state, pos) ? 6 : 0;
    const score = -Math.abs(minD - ideal) * 10 + elevB + cohesion - pos.cost * 0.25;
    if (score > bestScore) { bestScore = score; best = { type: "move", moveTo: { gx: pos.gx, gy: pos.gy, anchorCost: pos.anchorCost }, faceTarget: nearest }; }
  }
  return best || { type: "end" };
}

function computeAoEForecastSummary(attacker, skill, tx, ty, state) {
  const aoeTiles = getAoETiles(attacker, skill, tx, ty);
  const validTeam = skill.targetTeam === "ally" ? attacker.team : (attacker.team === "ally" ? "enemy" : "ally");
  const allyTargets = [];
  const enemyTargets = [];
  for (const t of aoeTiles) {
    const u = getUnitAt(state, t.gx, t.gy);
    if (!u) continue;
    if (u.team === attacker.team) allyTargets.push(u);
    else enemyTargets.push(u);
  }

  if (skill.createSmoke) {
    return {
      kind: "aoe",
      isSmoke: true,
      aoeTiles,
      allyTargets,
      enemyTargets,
      previews: [],
      totalDamage: 0,
      totalMinDamage: 0,
      totalMaxDamage: 0,
      killCount: 0,
      primaryTarget: null,
      primaryPreview: computeDamagePreview(attacker, attacker, skill, state),
    };
  }

  if (skill.aoe === "single" || skill.aoe === "heal") {
    const direct = getUnitAt(state, tx, ty);
    if (!direct || direct.team !== validTeam) return null;
    const preview = computeDamagePreview(attacker, direct, skill, state);
    return {
      kind: "single",
      target: direct,
      preview,
      aoeTiles,
      allyTargets,
      enemyTargets,
      totalDamage: preview.damage,
      totalMinDamage: preview.minDamage,
      totalMaxDamage: preview.maxDamage,
      killCount: preview.willKill ? 1 : 0,
    };
  }

  const relevant = validTeam === attacker.team ? allyTargets : enemyTargets;
  const previews = relevant.map((tg) => ({ unit: tg, preview: computeDamagePreview(attacker, tg, skill, state) }));
  const totalDamage = previews.reduce((sum, item) => sum + item.preview.damage, 0);
  const totalMinDamage = previews.reduce((sum, item) => sum + item.preview.minDamage, 0);
  const totalMaxDamage = previews.reduce((sum, item) => sum + item.preview.maxDamage, 0);
  const killCount = previews.filter((item) => item.preview.willKill).length;
  const primary = previews.length > 0 ? previews[0] : null;
  return {
    kind: "aoe",
    aoeTiles,
    allyTargets,
    enemyTargets,
    previews,
    totalDamage,
    totalMinDamage,
    totalMaxDamage,
    killCount,
    primaryTarget: primary ? primary.unit : null,
    primaryPreview: primary ? primary.preview : null,
  };
}

function computePinchCameraState(startZoom, worldAnchorX, worldAnchorY, startDist, curDist, midX, midY, viewW, viewH, minZoom = 0.38, maxZoom = 1.65) {
  const safeStart = Math.max(8, startDist || 8);
  const safeCur = Math.max(8, curDist || safeStart);
  const zoom = Math.max(minZoom, Math.min(maxZoom, startZoom * (safeCur / safeStart)));
  const x = worldAnchorX - (midX - viewW / 2) / zoom;
  const y = worldAnchorY - (midY - viewH / 2) / zoom;
  return { zoom, x, y };
}

function clampFloatingMenuPos(anchorX, anchorY, menuW, menuH, viewW, viewH, pad = 12, topSafe = 60, bottomSafe = 86) {
  const offsetX = 44;
  let flipped = false;
  let x = anchorX + offsetX;
  if (x + menuW + pad > viewW) {
    x = anchorX - menuW - offsetX;
    flipped = true;
  }
  x = Math.max(pad, Math.min(viewW - menuW - pad, x));
  const y = Math.max(topSafe, Math.min(viewH - menuH - bottomSafe, anchorY - menuH * 0.45));
  return { x: Math.round(x), y: Math.round(y), flipped };
}

function clampRadialMenuCenter(anchorX, anchorY, halfW, halfH, viewW, viewH, pad = 10, topSafe = 96, bottomSafe = 74) {
  const minX = pad + halfW;
  const maxX = Math.max(minX, viewW - pad - halfW);
  const minY = topSafe + halfH;
  const maxY = Math.max(minY, viewH - bottomSafe - halfH);
  return {
    x: Math.round(clamp(anchorX, minX, maxX)),
    y: Math.round(clamp(anchorY, minY, maxY)),
  };
}

function pickFacingDirectionFromOffset(dx, dy, centerRadius = 18) {
  if (Math.hypot(dx, dy) <= centerRadius) return "center";
  if (dx >= 0 && dy < 0) return "NE";
  if (dx >= 0 && dy >= 0) return "SE";
  if (dx < 0 && dy >= 0) return "SW";
  return "NW";
}

if (typeof module !== "undefined" && module.exports) {
  module.exports = {
    GRID_SIZE, ELEV, PILLARS, BRAZIERS, SQUAD_DEFS,
    DIR_ORDER, DIR_VEC, MIRROR_MAP, AFFINITY_DEFS, ARMOR_DEFS, CLASS_DEFS, TRAIT_DEFS,
    POTION_ITEMS, TOOL_ITEMS, PARTY_ITEMS, SKILLS, DIALOGUES,
    createInitialState, buildZonePreset, isValidCustomDeployPaintTile, toggleCustomDeployTile,
    placeAllyUnit, unplaceAllyUnit, autoFillDeployment,
    hasCliffLeap, getUnitMaxClimb, isPillarTile, isHostileOrthogonalTile, getExclusionZoneTiles,
    isSealedFormationGap, getSealedGapLinks, isTileInSmoke, addSmokeZone, tickSmokeZonesForActor,
    canStopOnTile, isBlockedForTraversal,
    getSquadLivingUnits, isAnySquadAlerted, checkSquadAlerts, checkSquadClears,
    isCardinalPillarBlocked, isPhalanxShielded, hasAdjacentSameTeam,
    getConditionBand, sampleCondition, adjustCondition, applyNearbyMoraleRally,
    computeUnitResourceCaps, computeUnitRegenRates, computeTurnEndCTRefund,
    beginUnitTurn, finishUnitTurn, tickUnitStatusesOnTurnEnd, clearSwapWindow, getCTBParticipants, advanceCTBToNextActor, predictTurnOrder,
    getNearTieSwappableAllies, performAllyCTBSwap, getInterceptableAlliesForEnemy, performEnemyIntercept,
    getStepMoveCost, getEffectiveMove, getReachableTiles, findPath, applyMoveOutcome, lockPreActionMoveAnchor,
    canUseSkill, getEffectiveRangeBounds, getSkillTargetTiles, getAoETiles,
    getFacingFromDelta, rotateFacing, getRelativePosition,
    findLinkAssistAlly, canCounterattack, computeCounterDamage, computeKnockbackOutcome,
    computeAffinityMultiplier, computeHitAndCrit, rollSkewedDamage, computeDamagePreview, rollCombatHitOutcome, computeAoEForecastSummary,
    computePinchCameraState, clampFloatingMenuPos, clampRadialMenuCenter, pickFacingDirectionFromOffset,
    getBossTelegraphTiles, shouldAwakenBoss, checkBattleOutcome, chooseBestEnemyAction,
    getUnitAt, getUnitById, getLivingUnits, getAllAllies,
  };
}


// ============================================================
// BROWSER RUNTIME (v7 CTB 4-Resource Economy, Split-Move Backtrack, 1/5 Character Sheet)
// ============================================================
if (typeof window !== "undefined" && typeof document !== "undefined") {
  (function bootstrapGame() {
    const ASSETS = window.__ASSET_PAYLOAD__;
    if (!ASSETS || !ASSETS.units) { console.error("Missing window.__ASSET_PAYLOAD__"); return; }

    class SoundEngine {
      constructor() {
        this.ctx = null; this.sfxMuted = false; this.bgmMuted = false;
        this.bgmGain = null; this.bgmTimer = null; this.bgmStep = 0;
        this.intense = false; this.unlocked = false; this.pageHidden = false;
      }
      unlock() {
        if (!this.ctx) {
          const AC = window.AudioContext || window.webkitAudioContext;
          if (!AC) return;
          this.ctx = new AC();
          this.bgmGain = this.ctx.createGain();
          this.bgmGain.gain.value = this.bgmMuted ? 0 : 0.14;
          const lp = this.ctx.createBiquadFilter(); lp.type = "lowpass"; lp.frequency.value = 1850;
          this.bgmGain.connect(lp).connect(this.ctx.destination);
        }
        if (this.ctx.state === "suspended") this.ctx.resume().catch(() => {});
        this.unlocked = true; this.syncBgmLoop();
      }
      setIntense(f) { this.intense = Boolean(f); if (this.bgmTimer) { this.stopBgmLoop(); this.syncBgmLoop(); } }
      toggleSfx() { this.sfxMuted = !this.sfxMuted; return this.sfxMuted; }
      toggleBgm() {
        this.bgmMuted = !this.bgmMuted;
        if (this.bgmGain && this.ctx) this.bgmGain.gain.setTargetAtTime(this.bgmMuted ? 0 : 0.14, this.ctx.currentTime, 0.08);
        return this.bgmMuted;
      }
      setHidden(h) { this.pageHidden = Boolean(h); if (this.pageHidden) this.stopBgmLoop(); else this.syncBgmLoop(); }
      stopBgmLoop() { if (this.bgmTimer) { clearInterval(this.bgmTimer); this.bgmTimer = null; } }
      syncBgmLoop() {
        if (!this.unlocked || this.pageHidden || this.bgmTimer || !this.ctx) return;
        const bpm = this.intense ? 124 : 112, stepMs = (60 / bpm / 2) * 1000;
        const melN = [293.66, 0, 349.23, 0, 440, 0, 392, 349.23, 329.63, 0, 293.66, 0, 261.63, 0, 293.66, 0];
        const melI = [293.66, 349.23, 440, 466.16, 440, 392, 349.23, 329.63, 293.66, 0, 440, 523.25, 466.16, 440, 392, 349.23];
        const bassL = [73.42, 73.42, 73.42, 73.42, 58.27, 58.27, 65.41, 65.41];
        this.bgmTimer = setInterval(() => {
          if (!this.ctx || this.bgmMuted || this.pageHidden || this.ctx.state !== "running") return;
          const now = this.ctx.currentTime, s = this.bgmStep % 16, bar = Math.floor(this.bgmStep / 8) % 2;
          if (s % 4 === 0 || (this.intense && s % 2 === 0)) {
            const k = this.ctx.createOscillator(), kg = this.ctx.createGain();
            k.type = "sine"; k.frequency.setValueAtTime(s % 4 === 0 ? 110 : 88, now); k.frequency.exponentialRampToValueAtTime(42, now + 0.16);
            kg.gain.setValueAtTime(s % 4 === 0 ? 0.34 : 0.14, now); kg.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
            k.connect(kg).connect(this.bgmGain); k.start(now); k.stop(now + 0.2);
          }
          if (s % 8 === 0) {
            for (const f of (bar === 0 ? [146.83, 174.61, 220] : [116.54, 146.83, 196])) {
              const p = this.ctx.createOscillator(), pg = this.ctx.createGain();
              p.type = "sawtooth"; p.frequency.setValueAtTime(f, now);
              pg.gain.setValueAtTime(0.001, now); pg.gain.linearRampToValueAtTime(0.07, now + 0.18); pg.gain.exponentialRampToValueAtTime(0.001, now + (stepMs * 8) / 1000);
              p.connect(pg).connect(this.bgmGain); p.start(now); p.stop(now + (stepMs * 8) / 1000 + 0.05);
            }
          }
          if (this.intense || s % 2 === 0) {
            const b = this.ctx.createOscillator(), bg = this.ctx.createGain();
            b.type = "triangle"; b.frequency.setValueAtTime(bassL[Math.floor(s / 2) % bassL.length], now);
            bg.gain.setValueAtTime(0.22, now); bg.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
            b.connect(bg).connect(this.bgmGain); b.start(now); b.stop(now + 0.24);
          }
          const mf = (this.intense ? melI : melN)[s];
          if (mf > 0) {
            const l = this.ctx.createOscillator(), lg = this.ctx.createGain();
            l.type = this.intense ? "sawtooth" : "triangle"; l.frequency.setValueAtTime(mf, now);
            lg.gain.setValueAtTime(0.001, now); lg.gain.linearRampToValueAtTime(this.intense ? 0.09 : 0.1, now + 0.03); lg.gain.exponentialRampToValueAtTime(0.001, now + (stepMs / 1000) * 1.9);
            l.connect(lg).connect(this.bgmGain); l.start(now); l.stop(now + (stepMs / 1000) * 2.0);
          }
          this.bgmStep++;
        }, stepMs);
      }
      playTick(freq = 620, dur = 0.045, vol = 0.05) {
        if (this.sfxMuted || !this.ctx) return;
        const now = this.ctx.currentTime, o = this.ctx.createOscillator(), g = this.ctx.createGain();
        o.type = "triangle"; o.frequency.setValueAtTime(freq, now); o.frequency.exponentialRampToValueAtTime(freq * 0.72, now + dur);
        g.gain.setValueAtTime(vol, now); g.gain.exponentialRampToValueAtTime(0.001, now + dur);
        o.connect(g).connect(this.ctx.destination); o.start(now); o.stop(now + dur);
      }
      playStep() {
        if (this.sfxMuted || !this.ctx) return;
        const now = this.ctx.currentTime, o = this.ctx.createOscillator(), g = this.ctx.createGain();
        o.type = "sine"; o.frequency.setValueAtTime(145 + Math.random() * 25, now); o.frequency.exponentialRampToValueAtTime(52, now + 0.06);
        g.gain.setValueAtTime(0.07, now); g.gain.exponentialRampToValueAtTime(0.001, now + 0.065);
        o.connect(g).connect(this.ctx.destination); o.start(now); o.stop(now + 0.07);
      }
      playBow() {
        if (this.sfxMuted || !this.ctx) return;
        const now = this.ctx.currentTime, o = this.ctx.createOscillator(), g = this.ctx.createGain();
        o.type = "triangle"; o.frequency.setValueAtTime(380, now); o.frequency.exponentialRampToValueAtTime(1250, now + 0.06); o.frequency.exponentialRampToValueAtTime(240, now + 0.16);
        g.gain.setValueAtTime(0.14, now); g.gain.exponentialRampToValueAtTime(0.001, now + 0.17);
        o.connect(g).connect(this.ctx.destination); o.start(now); o.stop(now + 0.18);
      }
      playSlash(heavy = false) {
        if (this.sfxMuted || !this.ctx) return;
        const now = this.ctx.currentTime, dur = heavy ? 0.24 : 0.14;
        const bufSize = Math.floor(this.ctx.sampleRate * dur), buf = this.ctx.createBuffer(1, bufSize, this.ctx.sampleRate);
        const data = buf.getChannelData(0);
        for (let i = 0; i < bufSize; i++) data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (bufSize * 0.3));
        const src = this.ctx.createBufferSource(); src.buffer = buf;
        const f = this.ctx.createBiquadFilter(); f.type = "bandpass"; f.frequency.setValueAtTime(heavy ? 1800 : 2800, now); f.frequency.exponentialRampToValueAtTime(heavy ? 360 : 620, now + dur); f.Q.value = 1.6;
        const g = this.ctx.createGain(); g.gain.setValueAtTime(heavy ? 0.25 : 0.17, now); g.gain.exponentialRampToValueAtTime(0.001, now + dur);
        src.connect(f).connect(g).connect(this.ctx.destination); src.start(now);
      }
      playEvade() {
        if (this.sfxMuted || !this.ctx) return;
        const now = this.ctx.currentTime, o = this.ctx.createOscillator(), g = this.ctx.createGain();
        o.type = "sine"; o.frequency.setValueAtTime(520, now); o.frequency.exponentialRampToValueAtTime(210, now + 0.11);
        g.gain.setValueAtTime(0.08, now); g.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
        o.connect(g).connect(this.ctx.destination); o.start(now); o.stop(now + 0.13);
      }
      playCrit() {
        if (this.sfxMuted || !this.ctx) return;
        const now = this.ctx.currentTime;
        [1174, 1760].forEach((f, i) => {
          const o = this.ctx.createOscillator(), g = this.ctx.createGain();
          o.type = "triangle"; o.frequency.setValueAtTime(f, now + i * 0.03); o.frequency.exponentialRampToValueAtTime(f * 0.65, now + i * 0.03 + 0.22);
          g.gain.setValueAtTime(0.11, now + i * 0.03); g.gain.exponentialRampToValueAtTime(0.001, now + i * 0.03 + 0.23);
          o.connect(g).connect(this.ctx.destination); o.start(now + i * 0.03); o.stop(now + i * 0.03 + 0.24);
        });
      }
      playMental() {
        if (this.sfxMuted || !this.ctx) return;
        const now = this.ctx.currentTime;
        [660, 495, 740].forEach((f, i) => {
          const o = this.ctx.createOscillator(), g = this.ctx.createGain();
          o.type = "sine"; o.frequency.setValueAtTime(f, now + i * 0.045); o.frequency.exponentialRampToValueAtTime(f * 0.82, now + i * 0.045 + 0.22);
          g.gain.setValueAtTime(0.07, now + i * 0.045); g.gain.exponentialRampToValueAtTime(0.001, now + i * 0.045 + 0.23);
          o.connect(g).connect(this.ctx.destination); o.start(now + i * 0.045); o.stop(now + i * 0.045 + 0.24);
        });
      }
      playBreak() {
        if (this.sfxMuted || !this.ctx) return;
        const now = this.ctx.currentTime;
        [880, 1320, 1760, 440].forEach((freq, i) => {
          const o = this.ctx.createOscillator(), g = this.ctx.createGain();
          o.type = "triangle"; o.frequency.setValueAtTime(freq, now + i * 0.04); o.frequency.exponentialRampToValueAtTime(freq * 0.45, now + i * 0.04 + 0.25);
          g.gain.setValueAtTime(0.11, now + i * 0.04); g.gain.exponentialRampToValueAtTime(0.001, now + i * 0.04 + 0.26);
          o.connect(g).connect(this.ctx.destination); o.start(now + i * 0.04); o.stop(now + i * 0.04 + 0.28);
        });
      }
      playIce() {
        if (this.sfxMuted || !this.ctx) return;
        const now = this.ctx.currentTime;
        [1046, 1396, 1760].forEach((f, i) => {
          const o = this.ctx.createOscillator(), g = this.ctx.createGain();
          o.type = "sine"; o.frequency.setValueAtTime(f, now + i * 0.028); o.frequency.exponentialRampToValueAtTime(f * 0.55, now + i * 0.028 + 0.18);
          g.gain.setValueAtTime(0.065, now + i * 0.028); g.gain.exponentialRampToValueAtTime(0.001, now + i * 0.028 + 0.18);
          o.connect(g).connect(this.ctx.destination); o.start(now + i * 0.028); o.stop(now + i * 0.028 + 0.19);
        });
      }
      playHeal() {
        if (this.sfxMuted || !this.ctx) return;
        const now = this.ctx.currentTime;
        [523, 659, 784, 1046].forEach((f, i) => {
          const o = this.ctx.createOscillator(), g = this.ctx.createGain();
          o.type = "sine"; o.frequency.setValueAtTime(f, now + i * 0.06);
          g.gain.setValueAtTime(0.06, now + i * 0.06); g.gain.exponentialRampToValueAtTime(0.001, now + i * 0.06 + 0.24);
          o.connect(g).connect(this.ctx.destination); o.start(now + i * 0.06); o.stop(now + i * 0.06 + 0.25);
        });
      }
      playAlertHorn() {
        if (this.sfxMuted || !this.ctx) return;
        const now = this.ctx.currentTime;
        [220, 293.66].forEach((f, i) => {
          const o = this.ctx.createOscillator(), g = this.ctx.createGain();
          o.type = "sawtooth"; o.frequency.setValueAtTime(f, now + i * 0.11);
          const lp = this.ctx.createBiquadFilter(); lp.type = "lowpass"; lp.frequency.value = 900;
          g.gain.setValueAtTime(0.11, now + i * 0.11); g.gain.exponentialRampToValueAtTime(0.001, now + i * 0.11 + 0.34);
          o.connect(lp).connect(g).connect(this.ctx.destination); o.start(now + i * 0.11); o.stop(now + i * 0.11 + 0.36);
        });
      }
      playUltimateDrop() {
        if (this.sfxMuted || !this.ctx) return;
        const now = this.ctx.currentTime, o = this.ctx.createOscillator(), g = this.ctx.createGain();
        o.type = "sawtooth"; o.frequency.setValueAtTime(190, now); o.frequency.exponentialRampToValueAtTime(38, now + 0.48);
        const lp = this.ctx.createBiquadFilter(); lp.type = "lowpass"; lp.frequency.setValueAtTime(600, now);
        g.gain.setValueAtTime(0.22, now); g.gain.exponentialRampToValueAtTime(0.001, now + 0.52);
        o.connect(lp).connect(g).connect(this.ctx.destination); o.start(now); o.stop(now + 0.55);
      }
    }
    const sfx = new SoundEngine();

    const IMAGES = {};
    for (const uk of Object.keys(ASSETS.units)) {
      IMAGES[uk] = {};
      for (const pk of Object.keys(ASSETS.units[uk])) {
        const img = new Image(); img.src = ASSETS.units[uk][pk].dataUri;
        IMAGES[uk][pk] = img;
      }
    }

    // Cached stone textures for elevations 0..3
    const TILE_TEX = {};
    (function initTileTextures() {
      const pals = {
        0: { base: "#212832", alt: "#27303c", speck: "rgba(14,18,24,0.45)", hi: "rgba(180,196,218,0.08)" },
        1: { base: "#2c3543", alt: "#333d4d", speck: "rgba(20,25,34,0.42)", hi: "rgba(210,224,242,0.10)" },
        2: { base: "#384150", alt: "#414b5c", speck: "rgba(26,31,40,0.42)", hi: "rgba(245,228,186,0.11)" },
        3: { base: "#454c5d", alt: "#50576b", speck: "rgba(30,34,44,0.42)", hi: "rgba(255,230,165,0.15)" },
      };
      for (const e of [0, 1, 2, 3]) {
        const c = document.createElement("canvas"); c.width = 128; c.height = 128;
        const g = c.getContext("2d"), p = pals[e];
        g.fillStyle = p.base; g.fillRect(0, 0, 128, 128);
        for (let i = 0; i < 40; i++) {
          g.fillStyle = i % 3 === 0 ? p.alt : p.speck; g.globalAlpha = 0.28;
          g.fillRect((i * 73) % 128, (i * 41) % 128, 8 + (i % 5) * 6, 6 + (i % 4) * 5);
        }
        g.globalAlpha = 1; g.strokeStyle = "rgba(10,14,20,0.34)"; g.lineWidth = 1.4;
        g.beginPath(); g.moveTo(0, 42); g.lineTo(128, 42); g.moveTo(0, 86); g.lineTo(128, 86);
        g.moveTo(46, 0); g.lineTo(46, 42); g.moveTo(88, 42); g.lineTo(88, 86); g.moveTo(32, 86); g.lineTo(32, 128); g.stroke();
        g.strokeStyle = p.hi; g.lineWidth = 1;
        g.beginPath(); g.moveTo(0, 44); g.lineTo(128, 44); g.moveTo(0, 88); g.lineTo(128, 88); g.stroke();
        TILE_TEX[e] = c;
      }
    })();

    // ---- External 50-Asset Pack Registry (Cut-ins 5 · Props 15 · Icons 20 · Terrain/Backdrops 10) ----
    const PACK_BASE = "./assets/webp";
    const PACK_CUTINS = {
      shield: `${PACK_BASE}/cutins/cutin_shield_citadel.webp`,
      lancer: `${PACK_BASE}/cutins/cutin_lancer_dragon.webp`,
      ally:   `${PACK_BASE}/cutins/cutin_ally_moon.webp`,
      archer: `${PACK_BASE}/cutins/cutin_archer_starlight.webp`,
      boss:   `${PACK_BASE}/cutins/cutin_boss_overlord.webp`,
    };
    const PACK_SKILL_ICONS = {
      ilseom:          `${PACK_BASE}/icons/icon_skill_ilseom.webp`,
      gale:            `${PACK_BASE}/icons/icon_skill_gale.webp`,
      wave:            `${PACK_BASE}/icons/icon_skill_wave.webp`,
      pacheon:         `${PACK_BASE}/icons/icon_skill_pacheon.webp`,
      shield_bash:     `${PACK_BASE}/icons/icon_skill_shield_bash.webp`,
      iron_phalanx:    `${PACK_BASE}/icons/icon_skill_iron_phalanx.webp`,
      taunt_roar:      `${PACK_BASE}/icons/icon_skill_taunt_roar.webp`,
      citadel_aegis:   `${PACK_BASE}/icons/icon_skill_citadel_aegis.webp`,
      long_thrust:     `${PACK_BASE}/icons/icon_skill_long_thrust.webp`,
      pierce_line:     `${PACK_BASE}/icons/icon_skill_pierce_line.webp`,
      dragon_lance:    `${PACK_BASE}/icons/icon_skill_dragon_lance.webp`,
      ice_bolt:        `${PACK_BASE}/icons/icon_skill_ice_bolt.webp`,
      frost_storm:     `${PACK_BASE}/icons/icon_skill_frost_storm.webp`,
      azure_heal:      `${PACK_BASE}/icons/icon_skill_azure_heal.webp`,
      moon_meteor:     `${PACK_BASE}/icons/icon_skill_moon_meteor.webp`,
      arrow_rain:      `${PACK_BASE}/icons/icon_skill_arrow_rain.webp`,
      starlight_snipe: `${PACK_BASE}/icons/icon_skill_starlight_snipe.webp`,
    };
    const PACK_STATUS_ICONS = {
      armorBreak: `${PACK_BASE}/icons/icon_status_armor_break.webp`,
      weaken:     `${PACK_BASE}/icons/icon_status_weaken.webp`,
      guard:      `${PACK_BASE}/icons/icon_status_guard.webp`,
    };
    const PACK_BACKDROPS = {
      fortress: `${PACK_BASE}/terrain/bg_title_fortress.webp`,
      throne:   `${PACK_BASE}/terrain/bg_boss_throne.webp`,
    };

    const PACK_PROP_KEYS = [
      "pillar_stone", "pillar_broken", "brazier_lit", "brazier_blue",
      "banner_blackstar", "banner_ally", "barricade_wood", "gate_iron",
      "statue_knight", "supply_crates", "weapon_rack", "watchtower_mini",
      "obsidian_core", "sandbag_wall", "camp_tent",
    ];
    const PACK_PROP_IMGS = {};
    for (const key of PACK_PROP_KEYS) {
      const img = new Image();
      img.decoding = "async";
      img.src = `${PACK_BASE}/props/prop_${key}.webp`;
      PACK_PROP_IMGS[key] = img;
    }

    // Pre-bake 8 isometric diamond floor tile textures into 132x66 canvases per elevation for 60fps rendering
    const PACK_TILE_DEFS = {
      stone_dark:      { src: `${PACK_BASE}/terrain/tile_stone_dark.webp`,      sx: 16, sy: 14, sw: 480, sh: 268 },
      stone_cracked:   { src: `${PACK_BASE}/terrain/tile_stone_cracked.webp`,   sx: 16, sy: 14, sw: 480, sh: 274 },
      stone_gold_inlay:{ src: `${PACK_BASE}/terrain/tile_stone_gold_inlay.webp`,sx: 16, sy: 14, sw: 480, sh: 282 },
      moss_cobble:     { src: `${PACK_BASE}/terrain/tile_moss_cobble.webp`,     sx: 16, sy: 14, sw: 480, sh: 264 },
      stairs_stone:    { src: `${PACK_BASE}/terrain/tile_stairs_stone.webp`,    sx: 48, sy: 42, sw: 416, sh: 344 },
      grass_highland:  { src: `${PACK_BASE}/terrain/tile_grass_highland.webp`,  sx: 16, sy: 14, sw: 480, sh: 264 },
      ember_crack:     { src: `${PACK_BASE}/terrain/tile_ember_crack.webp`,     sx: 16, sy: 14, sw: 480, sh: 280 },
      deploy_sigil:    { src: `${PACK_BASE}/terrain/tile_deploy_sigil.webp`,    sx: 16, sy: 14, sw: 480, sh: 274 },
    };
    const BAKED_TILE_TEX = {};
    (function initPackTileTextures() {
      const elevShade = {
        0: "rgba(6, 10, 18, 0.28)",
        1: "rgba(8, 13, 22, 0.14)",
        2: null,
        3: "rgba(242, 201, 76, 0.08)",
      };
      for (const [key, def] of Object.entries(PACK_TILE_DEFS)) {
        const img = new Image();
        img.decoding = "async";
        img.onload = () => {
          const perElev = {};
          for (const e of [0, 1, 2, 3]) {
            const c = document.createElement("canvas");
            c.width = 132; c.height = 66;
            const g = c.getContext("2d");
            g.beginPath();
            g.moveTo(66, 0); g.lineTo(132, 33); g.lineTo(66, 66); g.lineTo(0, 33);
            g.closePath();
            g.clip();
            g.drawImage(img, def.sx, def.sy, def.sw, def.sh, 0, 0, 132, 66);
            const shade = key === "grass_highland" ? "rgba(6, 10, 16, 0.18)"
              : (key === "ember_crack" || key === "deploy_sigil") ? null
              : elevShade[e];
            if (shade) {
              g.fillStyle = shade;
              g.fillRect(0, 0, 132, 66);
            }
            perElev[e] = c;
          }
          BAKED_TILE_TEX[key] = perElev;
        };
        img.src = def.src;
      }
    })();

    function pickTerrainTileKey(gx, gy) {
      const elev = ELEV[gy][gx];
      // Boss sanctum ember accent tiles & grand stairs
      if ((gy === 0 && (gx === 13 || gx === 18)) || (gy === 1 && (gx === 12 || gx === 19)) || (gy === 5 && (gx === 13 || gx === 18))) {
        return "ember_crack";
      }
      if ((gy === 20 && gx >= 13 && gx <= 18) || (gy === 12 && gx >= 13 && gx <= 18) || (gy === 5 && gx >= 14 && gx <= 17) ||
          (gx === 23 && gy >= 13 && gy <= 16) || (gy === 13 && gx >= 3 && gx <= 5)) {
        return "stairs_stone";
      }
      if (elev === 3 || (elev === 2 && gx >= 14 && gx <= 17 && gy >= 6 && gy <= 11)) {
        return "stone_gold_inlay";
      }
      if (elev === 0) {
        if ((gy >= 21 && (gx <= 11 || gx >= 20 || gy >= 26)) || ((gx <= 1 || gx >= 30) && gy >= 14)) {
          return "grass_highland";
        }
        return "moss_cobble";
      }
      if (elev === 1 && (gx <= 4 || gx >= 27 || gy >= 19)) {
        return "moss_cobble";
      }
      if (((gx * 17 + gy * 31) % 5) === 0) {
        return "stone_cracked";
      }
      return "stone_dark";
    }

    // Perimeter & landmark isometric battlefield props (placed off walkable interior tiles so combat paths stay 100% clear)
    const BATTLEFIELD_DECOR = [
      // North Citadel Rim (behind Boss Barkas sanctum)
      { key: "gate_iron",        gx: 15.5, gy: -1.45, elev: 3, scale: 3.15, yOff: 0.35, shadow: false },
      { key: "obsidian_core",    gx: 15.5, gy: -0.35, elev: 3, scale: 1.42, yOff: 0.25, glow: "rgba(244, 63, 94, 0.34)" },
      { key: "banner_blackstar", gx: 12.6, gy: -0.60, elev: 3, scale: 1.55, yOff: 0.22 },
      { key: "banner_blackstar", gx: 18.4, gy: -0.60, elev: 3, scale: 1.55, yOff: 0.22 },
      { key: "statue_knight",    gx: 10.1, gy: -0.60, elev: 2, scale: 1.65, yOff: 0.28 },
      { key: "statue_knight",    gx: 20.9, gy: -0.60, elev: 2, scale: 1.65, yOff: 0.28 },
      { key: "sandbag_wall",     gx: 4.2,  gy: -0.65, elev: 1, scale: 1.75, yOff: 0.30, shadow: false },
      { key: "sandbag_wall",     gx: 8.1,  gy: -0.65, elev: 2, scale: 1.75, yOff: 0.30, shadow: false },
      { key: "sandbag_wall",     gx: 22.9, gy: -0.65, elev: 2, scale: 1.75, yOff: 0.30, shadow: false },
      { key: "sandbag_wall",     gx: 26.8, gy: -0.65, elev: 1, scale: 1.75, yOff: 0.30, shadow: false },
      { key: "banner_blackstar", gx: 6.1,  gy: -0.60, elev: 1, scale: 1.45, yOff: 0.22 },
      { key: "banner_blackstar", gx: 24.9, gy: -0.60, elev: 1, scale: 1.45, yOff: 0.22 },

      // West Canyon & East Watchtower Outer Rims
      { key: "watchtower_mini",  gx: 31.6, gy: 14.5,  elev: 0, scale: 2.35, yOff: 0.32 },
      { key: "watchtower_mini",  gx: -0.7, gy: 12.4,  elev: 0, scale: 2.25, yOff: 0.32 },
      { key: "barricade_wood",   gx: 0.4,  gy: 19.6,  elev: 0, scale: 1.38, yOff: 0.24 },
      { key: "barricade_wood",   gx: 30.8, gy: 19.6,  elev: 0, scale: 1.38, yOff: 0.24 },
      { key: "supply_crates",    gx: 30.2, gy: 20.6,  elev: 0, scale: 1.22, yOff: 0.24 },

      // South Allied Staging Camp (visible right behind south deployment zone)
      { key: "camp_tent",        gx: 15.5, gy: 32.35, elev: 0, scale: 1.92, yOff: 0.32 },
      { key: "banner_ally",      gx: 11.7, gy: 31.55, elev: 0, scale: 1.55, yOff: 0.22 },
      { key: "banner_ally",      gx: 19.3, gy: 31.55, elev: 0, scale: 1.55, yOff: 0.22 },
      { key: "brazier_blue",     gx: 13.1, gy: 31.45, elev: 0, scale: 1.18, yOff: 0.22, glow: "rgba(56, 189, 248, 0.36)" },
      { key: "brazier_blue",     gx: 17.9, gy: 31.45, elev: 0, scale: 1.18, yOff: 0.22, glow: "rgba(56, 189, 248, 0.36)" },
      { key: "supply_crates",    gx: 10.1, gy: 31.85, elev: 0, scale: 1.25, yOff: 0.24 },
      { key: "weapon_rack",      gx: 20.9, gy: 31.85, elev: 0, scale: 1.28, yOff: 0.24 },
    ];

    function getSkillIconHtml(skill, fallbackSvg) {
      if (skill && PACK_SKILL_ICONS[skill.id]) {
        return `<img class="skill-icon-img" src="${PACK_SKILL_ICONS[skill.id]}" alt="" fetchpriority="low" decoding="async" />`;
      }
      return fallbackSvg;
    }

    const tintCanvas = document.createElement("canvas");
    const tintCtx = tintCanvas.getContext("2d");

    // Progressive enhancement for Popover API & popover="hint" Safari fallback (Modern Web Guidance)
    if (!Object.hasOwn(HTMLElement.prototype, "popover")) {
      const s = document.createElement("script");
      s.src = "https://unpkg.com/@oddbird/popover-polyfill@latest/dist/popover.min.js";
      s.defer = true;
      document.head.appendChild(s);
    } else {
      const probe = document.createElement("div");
      probe.popover = "hint";
      if (probe.popover !== "hint") {
        document.addEventListener("beforetoggle", ({ target, newState }) => {
          if (newState === "open" && target.getAttribute("popover") === "hint") {
            target.popover = "auto";
          }
        }, true);
      }
    }

    // DOM Refs (v7 Full-Bleed CTB Minimal Tactics + On-Demand 1/5 Character Sheet)
    const stageWrapper = document.getElementById("stage-wrapper");
    const canvas = document.getElementById("battle-canvas");
    const ctx = canvas.getContext("2d");
    const miniCanvas = document.getElementById("minimap-canvas");
    const mctx = miniCanvas.getContext("2d");
    const minimapShell = document.getElementById("minimap-shell");
    const bottomRightHud = document.getElementById("bottom-right-hud");
    const minimapSquadPips = document.getElementById("minimap-squad-pips");
    const btnMinimapClose = document.getElementById("btn-minimap-close");
    const btnMinimapToggle = document.getElementById("btn-minimap-toggle");
    const minimapAlertCount = document.getElementById("minimap-alert-count");

    const hudTurn = document.getElementById("hud-turn");
    const hudPhaseDot = document.getElementById("hud-phase-dot");
    const hudCounts = document.getElementById("hud-counts");
    const hudMarchPip = document.getElementById("hud-march-pip");
    const ctbTimelineShell = document.getElementById("ctb-timeline-shell");
    const ctbStrip = document.getElementById("ctb-strip");

    const btnZoc = document.getElementById("btn-zoc");
    const btnSpeed = document.getElementById("btn-speed");
    const btnSettings = document.getElementById("btn-settings");
    const settingsPopover = document.getElementById("settings-popover");
    const btnDiffStd = document.getElementById("btn-diff-std");
    const btnDiffTac = document.getElementById("btn-diff-tac");
    const btnBgm = document.getElementById("btn-bgm");
    const btnAudio = document.getElementById("btn-audio");
    const btnRestart = document.getElementById("btn-restart");
    const btnEndTurn = document.getElementById("btn-end-turn");

    const activeActorChip = document.getElementById("active-actor-chip");
    const actorChipPortrait = document.getElementById("actor-chip-portrait");
    const actorChipName = document.getElementById("actor-chip-name");
    const actorChipCondDot = document.getElementById("actor-chip-cond-dot");
    const actorChipMv = document.getElementById("actor-chip-mv");
    const actorChipAp = document.getElementById("actor-chip-ap");
    const actorChipSp = document.getElementById("actor-chip-sp");

    const charInfoSheet = document.getElementById("char-info-sheet");
    const sheetTeamBar = document.getElementById("sheet-team-bar");
    const sheetName = document.getElementById("sheet-name");
    const sheetClass = document.getElementById("sheet-class");
    const sheetArmorBadge = document.getElementById("sheet-armor-badge");
    const sheetTraits = document.getElementById("sheet-traits");
    const sheetStatuses = document.getElementById("sheet-statuses");
    const sheetResourceRow = document.getElementById("sheet-resource-row");
    const sheetStatsGrid = document.getElementById("sheet-stats-grid");
    const sheetAffinityGrid = document.getElementById("sheet-affinity-grid");
    const sheetPortrait = document.getElementById("sheet-portrait");
    const sheetSquadTag = document.getElementById("sheet-squad-tag");
    const btnSheetClose = document.getElementById("btn-sheet-close");

    const sheetMetricTip = document.getElementById("sheet-metric-tip");
    const tipTitle = document.getElementById("tip-title");
    const tipValue = document.getElementById("tip-value");
    const tipSub = document.getElementById("tip-sub");

    const interceptBar = document.getElementById("intercept-bar");
    const interceptEnemyLabel = document.getElementById("intercept-enemy-label");
    const interceptActions = document.getElementById("intercept-actions");
    const btnInterceptPass = document.getElementById("btn-intercept-pass");

    const hexRadialMenu = document.getElementById("hex-radial-menu");
    const hexWheelRotor = document.getElementById("hex-wheel-rotor");
    const hexPetalsLayer = document.getElementById("hex-petals-layer");
    const hexCenterHub = document.getElementById("hex-center-hub");
    const hexHubIcon = document.getElementById("hex-hub-icon");
    const hexHubLabel = document.getElementById("hex-hub-label");

    const targetCancelBar = document.getElementById("target-cancel-bar");
    const btnCancelAction = document.getElementById("btn-cancel-action");
    const cancelActionLabel = document.getElementById("cancel-action-label");

    const deployUnitTools = document.getElementById("deploy-unit-tools");
    const btnDeployRot = document.getElementById("btn-deploy-rot");
    const btnDeployUnplace = document.getElementById("btn-deploy-unplace");
    const deployTray = document.getElementById("deploy-tray");
    const zoneBrushStrip = document.getElementById("zone-brush-strip");
    const btnBrushAdd = document.getElementById("btn-brush-add");
    const btnBrushErase = document.getElementById("btn-brush-erase");
    const btnBrushPan = document.getElementById("btn-brush-pan");
    const btnClearPlace = document.getElementById("btn-clear-place");
    const deployRosterEl = document.getElementById("deploy-roster");
    const btnQuickPlace = document.getElementById("btn-quick-place");
    const btnToggleBrush = document.getElementById("btn-toggle-brush");
    const btnStartBattle = document.getElementById("btn-start-battle");
    const startBattleLabel = document.getElementById("start-battle-label");

    const forecastCard = document.getElementById("forecast-card");
    const fcTargetName = document.getElementById("fc-target-name");
    const fcTargetArmor = document.getElementById("fc-target-armor");
    const fcSkillIcon = document.getElementById("fc-skill-icon");
    const fcSkillName = document.getElementById("fc-skill-name");
    const fcAffinityBadge = document.getElementById("fc-affinity-badge");
    const fcKillBadge = document.getElementById("fc-kill-badge");
    const fcHpWrap = document.getElementById("fc-hp-wrap");
    const fcHpCurrent = document.getElementById("fc-hp-current");
    const fcHpAfter = document.getElementById("fc-hp-after");
    const fcMods = document.getElementById("fc-mods");
    const fcConfirmRow = document.getElementById("fc-confirm-row");
    const btnFcCancel = document.getElementById("btn-fc-cancel");
    const btnFcConfirm = document.getElementById("btn-fc-confirm");

    const btnZoomOut = document.getElementById("btn-zoom-out");
    const btnZoomIn = document.getElementById("btn-zoom-in");
    const btnCamAllies = document.getElementById("btn-cam-allies");

    const phaseBanner = document.getElementById("phase-banner");
    const phaseBannerText = document.getElementById("phase-banner-text");
    const phaseBannerSub = document.getElementById("phase-banner-sub");
    const cutinOverlay = document.getElementById("cutin-overlay");
    const cutinBanner = document.getElementById("cutin-banner");
    const cutinImg = document.getElementById("cutin-img");
    const cutinSpeaker = document.getElementById("cutin-speaker");
    const cutinSkill = document.getElementById("cutin-skill");
    const cutinLine = document.getElementById("cutin-line");
    const dialogueOverlay = document.getElementById("dialogue-overlay");
    const dlgBackdrop = document.getElementById("dlg-backdrop");
    const dlgLeft = document.getElementById("dlg-portrait-left");
    const dlgRight = document.getElementById("dlg-portrait-right");
    const dlgSpeaker = document.getElementById("dlg-speaker");
    const dlgText = document.getElementById("dlg-text");
    const btnDlgSkip = document.getElementById("btn-dlg-skip");
    const resultModal = document.getElementById("result-modal");
    const resultBackdrop = document.getElementById("result-backdrop");
    const resultTitle = document.getElementById("result-title");
    const statTurns = document.getElementById("stat-turns");
    const statMaxDmg = document.getElementById("stat-maxdmg");
    const statSquads = document.getElementById("stat-squads");
    const statBreaks = document.getElementById("stat-breaks");
    const btnRetry = document.getElementById("btn-retry");

    if (!CSS.supports("position-area: bottom")) {
      settingsPopover.addEventListener("beforetoggle", (ev) => {
        if (ev.newState === "open") {
          const r = btnSettings.getBoundingClientRect();
          settingsPopover.style.position = "fixed";
          settingsPopover.style.top = `${Math.round(r.bottom + 8)}px`;
          settingsPopover.style.right = `${Math.max(10, Math.round(window.innerWidth - r.right))}px`;
          settingsPopover.style.left = "auto";
        }
      });
    }

    // ---- v8 Dynamic Inline SVG Tactical Cursors (Walking Boots / Backtrack / Crosshair / Heal / Swap) ----
    const makeSvgCursor = (svg, hx, hy, fallback = "pointer") =>
      `url("data:image/svg+xml,${encodeURIComponent(svg.trim())}") ${hx} ${hy}, ${fallback}`;

    const SVG_CURSORS = {
      walk: makeSvgCursor(
        `<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 32 32">
          <g fill="#10b981" stroke="#04120c" stroke-width="1.6" stroke-linejoin="round">
            <ellipse cx="10.5" cy="11.5" rx="3.4" ry="5.5" transform="rotate(-14 10.5 11.5)"/>
            <ellipse cx="11.8" cy="19.5" rx="2.7" ry="3.1" transform="rotate(-10 11.8 19.5)"/>
            <ellipse cx="21" cy="15.5" rx="3.4" ry="5.5" transform="rotate(14 21 15.5)"/>
            <ellipse cx="19.6" cy="23.5" rx="2.7" ry="3.1" transform="rotate(10 19.6 23.5)"/>
          </g>
          <path d="M15.5 3.5l3 3.5h-2v3h-2V7h-2l3-3.5z" fill="#fde047" stroke="#070b12" stroke-width="1"/>
        </svg>`,
        16, 16, "pointer"
      ),
      backtrack: makeSvgCursor(
        `<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 32 32">
          <g fill="#38bdf8" stroke="#07121e" stroke-width="1.6" stroke-linejoin="round">
            <ellipse cx="10.5" cy="13.5" rx="3.2" ry="5.1" transform="rotate(-12 10.5 13.5)"/>
            <ellipse cx="21" cy="17.5" rx="3.2" ry="5.1" transform="rotate(12 21 17.5)"/>
          </g>
          <path d="M9 7h8a5 5 0 0 1 0 10h-2" fill="none" stroke="#fde047" stroke-width="2.2" stroke-linecap="round"/>
          <path d="M12.5 3.5L8 7l4.5 3.5" fill="none" stroke="#fde047" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>
        </svg>`,
        16, 16, "pointer"
      ),
      attack: makeSvgCursor(
        `<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 32 32">
          <circle cx="16" cy="16" r="9.5" fill="none" stroke="#070b12" stroke-width="4"/>
          <circle cx="16" cy="16" r="9.5" fill="none" stroke="#f43f5e" stroke-width="2"/>
          <path d="M16 3v6M16 23v6M3 16h6M23 16h6" stroke="#fde047" stroke-width="2.2" stroke-linecap="round"/>
          <circle cx="16" cy="16" r="2.2" fill="#fde047"/>
        </svg>`,
        16, 16, "crosshair"
      ),
      heal: makeSvgCursor(
        `<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 32 32">
          <circle cx="16" cy="16" r="11" fill="rgba(7,11,18,0.75)" stroke="#34d399" stroke-width="1.8"/>
          <path d="M16 9v14M9 16h14" stroke="#6ee7b7" stroke-width="3.2" stroke-linecap="round"/>
        </svg>`,
        16, 16, "pointer"
      ),
      swap: makeSvgCursor(
        `<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 32 32">
          <circle cx="16" cy="16" r="11.5" fill="rgba(7,11,18,0.82)" stroke="#34d399" stroke-width="1.8"/>
          <path d="M10 13h12l-3-3M22 19H10l3 3" fill="none" stroke="#fde047" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>
        </svg>`,
        16, 16, "pointer"
      ),
      grab: "grab",
      grabbing: "grabbing",
    };

    // ---- Camera & Runtime State ----
    const BASE_TILE_W = 66;
    const BASE_TILE_H = 33;
    const BASE_ELEV_H = 12;
    const MIN_ZOOM = 0.38;
    const MAX_ZOOM = 1.65;

    let difficulty = "standard";
    let battle = createInitialState(difficulty, "south");
    let flow = "dialogue"; // "dialogue" | "deploy" | "player" | "intercept" | "anim" | "enemy" | "result"
    let uiMode = "move";   // "move" | "menu" | "target" | "facing"
    let previewWaitCT = false;
    let deployEditMode = "place"; // "place" | "zone"
    let zoneBrushAction = "add";  // "add" | "erase" | "pan"
    let showExclusionZones = true;
    let speedMult = 1;
    let selectedUnitId = "shield";
    let inspectedUnitId = null;   // Explicit Bottom 1/5 Character Info Sheet target (null = hidden!)
    let selectedSkillId = null;
    let selectedItemId = null;
    let reachableTiles = [];
    let directAttackTargets = [];
    let skillTargetTiles = [];
    let hoverTile = null;
    let pendingTarget = null;
    let pendingIntercept = null;  // { enemy, enemyPreCt, enemyPostSubCt, allies }
    let facingHoverDir = null;
    let isWalkingAnim = false;
    let lastCursorMode = "";
    const hexMenu = { open: false, pinned: false, ring: "root", openTimer: null, closeTimer: null, overMenu: false };
    let unitVis = {};
    let popups = [];
    let vfx = [];
    let tileFlashes = [];
    let animQueue = [];
    let bannerTimer = 0, shakeTimer = 0, shakeMag = 0, dimLevel = 0, animTime = 0, hitStopTimer = 0;
    let reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const coarseMql = window.matchMedia("(pointer: coarse)");
    let pausedByVisibility = false, rafId = null, lastTs = 0;
    let mobileMinimapOpen = false;
    let lastCmdPosKey = "";
    let lastDeployToolPosKey = "";
    let ctbScrollObserver = null;
    let tipHideTimer = null;
    let activeTipTrigger = null;

    let dlgScript = [], dlgIdx = 0, dlgCharCount = 0, dlgCharTimer = 0, dlgOnComplete = null;

    const view = { w: 1280, h: 800, dpr: 1 };
    const cam = { x: 0, y: 310, targetX: 0, targetY: 310, zoom: 0.96, targetZoom: 0.96, panLerp: false };
    const heldPanKeys = new Set();

    // Multi-touch pointer & pinch state
    const activePointers = new Map();
    let primaryPointerId = null;
    let isDraggingCam = false, dragStartX = 0, dragStartY = 0, camStartX = 0, camStartY = 0;
    let paintDragVal = null;
    let isPinching = false, pinchSuppressedTap = false;
    let pinchStartDist = 1, pinchStartZoom = 1, pinchWorldX = 0, pinchWorldY = 0;
    let miniDragging = false, miniPointerId = null;

    function isTouchConfirmMode(pointerType = "") {
      return pointerType === "touch" || pointerType === "pen" || coarseMql.matches;
    }

    function haptic(ms = 10) {
      if (!reducedMotion && typeof navigator !== "undefined" && typeof navigator.vibrate === "function") {
        try { navigator.vibrate(ms); } catch (_) {}
      }
    }

    function flashInvalidTile(gx, gy, color = "#f43f5e") {
      tileFlashes.push({ gx, gy, color, age: 0, life: 0.36 });
    }

    function syncMinimapDrawer() {
      minimapShell.classList.toggle("mobile-closed", !mobileMinimapOpen);
    }

    // ---- Native popover="hint" Tooltip Positioning & WCAG 1.4.13 Hoverable Controller ----
    function hideMetricTip(immediate = false) {
      if (tipHideTimer) { clearTimeout(tipHideTimer); tipHideTimer = null; }
      const doHide = () => {
        activeTipTrigger = null;
        try {
          if (sheetMetricTip.matches(":popover-open")) sheetMetricTip.hidePopover();
        } catch (_) {
          sheetMetricTip.classList.remove(":popover-open");
        }
      };
      if (immediate) doHide();
      else tipHideTimer = setTimeout(doHide, 110);
    }

    function showMetricTipFor(trigger) {
      if (!trigger || !trigger.dataset.tipValue) return;
      if (tipHideTimer) { clearTimeout(tipHideTimer); tipHideTimer = null; }
      activeTipTrigger = trigger;
      tipTitle.textContent = trigger.dataset.tipTitle || "";
      tipValue.textContent = trigger.dataset.tipValue || "";
      if (trigger.dataset.tipSub) {
        tipSub.textContent = trigger.dataset.tipSub;
        tipSub.classList.remove("hidden");
      } else {
        tipSub.classList.add("hidden");
      }

      try {
        if (!sheetMetricTip.matches(":popover-open")) sheetMetricTip.showPopover();
      } catch (_) {
        sheetMetricTip.classList.add(":popover-open");
      }

      // Always position explicitly above the trigger and clamp cleanly inside viewport bounds
      const tr = trigger.getBoundingClientRect();
      const tw = sheetMetricTip.offsetWidth || 160;
      const th = sheetMetricTip.offsetHeight || 48;
      let left = tr.left + tr.width / 2 - tw / 2;
      left = Math.max(8, Math.min(window.innerWidth - tw - 8, left));
      let top = tr.top - th - 8;
      if (top < 8) top = tr.bottom + 8;
      sheetMetricTip.style.position = "fixed";
      sheetMetricTip.style.inset = "auto";
      sheetMetricTip.style.left = `${Math.round(left)}px`;
      sheetMetricTip.style.top = `${Math.round(top)}px`;
    }

    charInfoSheet.addEventListener("pointerover", (e) => {
      if (e.pointerType !== "mouse") return;
      const trig = e.target.closest(".sheet-tip-trigger");
      if (trig) showMetricTipFor(trig);
    });
    charInfoSheet.addEventListener("pointerout", (e) => {
      if (e.pointerType !== "mouse") return;
      const trig = e.target.closest(".sheet-tip-trigger");
      if (trig && (!e.relatedTarget || (!trig.contains(e.relatedTarget) && !sheetMetricTip.contains(e.relatedTarget)))) {
        hideMetricTip(false);
      }
    });
    charInfoSheet.addEventListener("focusin", (e) => {
      const trig = e.target.closest(".sheet-tip-trigger");
      if (trig) showMetricTipFor(trig);
    });
    charInfoSheet.addEventListener("focusout", (e) => {
      if (!e.relatedTarget || !charInfoSheet.contains(e.relatedTarget)) hideMetricTip(false);
    });
    charInfoSheet.addEventListener("click", (e) => {
      const trig = e.target.closest(".sheet-tip-trigger");
      if (!trig) return;
      e.stopPropagation();
      sfx.unlock(); sfx.playTick(660, 0.03, 0.03);
      if (activeTipTrigger === trig && sheetMetricTip.matches(":popover-open")) hideMetricTip(true);
      else showMetricTipFor(trig);
    });
    sheetMetricTip.addEventListener("pointerenter", () => {
      if (tipHideTimer) { clearTimeout(tipHideTimer); tipHideTimer = null; }
    });
    sheetMetricTip.addEventListener("pointerleave", () => hideMetricTip(false));

    // ---- Isometric Camera & Projection ----
    function worldIso(gx, gy, elev = 0) {
      return {
        x: (gx - gy) * (BASE_TILE_W / 2),
        y: (gx + gy - (GRID_SIZE - 1)) * (BASE_TILE_H / 2) - elev * BASE_ELEV_H,
      };
    }

    function isoToScreen(gx, gy, elev = 0) {
      const w = worldIso(gx, gy, elev);
      return {
        x: view.w / 2 + (w.x - cam.x) * cam.zoom,
        y: view.h / 2 + (w.y - cam.y) * cam.zoom,
      };
    }

    function clampCamera(x, y) {
      const maxX = GRID_SIZE * BASE_TILE_W * 0.46;
      const maxY = GRID_SIZE * BASE_TILE_H * 0.56;
      return {
        x: Math.max(-maxX, Math.min(maxX, x)),
        y: Math.max(-maxY - 60, Math.min(maxY + 40, y)),
      };
    }

    function focusCameraOnTile(gx, gy, instant = false) {
      const elev = inBounds(Math.round(gx), Math.round(gy)) ? ELEV[Math.round(gy)][Math.round(gx)] : 0;
      const w = worldIso(gx, gy, elev);
      const cl = clampCamera(w.x, w.y);
      cam.targetX = cl.x; cam.targetY = cl.y;
      if (instant) { cam.x = cl.x; cam.y = cl.y; cam.panLerp = false; }
      else cam.panLerp = true;
    }

    function focusCameraOnZone(preset) {
      const centers = { south: [15.5, 25], west: [5.5, 23], east: [25.5, 23] };
      const c = centers[preset] || [15.5, 25];
      focusCameraOnTile(c[0], c[1], false);
    }

    function setZoom(z) {
      cam.targetZoom = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, z));
    }

    function pickTile(px, py, forgiving = false) {
      const hw = (BASE_TILE_W / 2) * cam.zoom;
      const hh = (BASE_TILE_H / 2) * cam.zoom;
      const wx = (px - view.w / 2) / cam.zoom + cam.x;
      const wy = (py - view.h / 2) / cam.zoom + cam.y;
      const approxSum = Math.round(wy / (BASE_TILE_H / 2) + (GRID_SIZE - 1));
      const approxDiff = Math.round(wx / (BASE_TILE_W / 2));
      const minSum = Math.max(0, approxSum - 5), maxSum = Math.min((GRID_SIZE - 1) * 2, approxSum + 5);

      let nearest = null, nearestNorm = forgiving ? 1.24 : 0;
      for (let sum = maxSum; sum >= minSum; sum--) {
        const minGx = Math.max(0, Math.floor((sum + approxDiff) / 2) - 4);
        const maxGx = Math.min(GRID_SIZE - 1, Math.ceil((sum + approxDiff) / 2) + 4);
        for (let gx = minGx; gx <= maxGx; gx++) {
          const gy = sum - gx;
          if (gy < 0 || gy >= GRID_SIZE) continue;
          const c = isoToScreen(gx, gy, ELEV[gy][gx]);
          const norm = Math.abs(px - c.x) / hw + Math.abs(py - c.y) / hh;
          if (norm <= 1.03) return { gx, gy };
          if (forgiving && norm < nearestNorm) {
            nearestNorm = norm;
            nearest = { gx, gy };
          }
        }
      }
      return nearest;
    }

    function ensureUnitVis(u) {
      if (!unitVis[u.id]) {
        unitVis[u.id] = { rgx: u.gx, rgy: u.gy, offsetY: 0, scaleX: 1, scaleY: 1, flashTimer: 0, lungeX: 0, lungeY: 0, pose: "idle", poseTimer: 0 };
      }
      return unitVis[u.id];
    }

    function syncAllVisPositions() {
      for (const u of battle.units) {
        const v = ensureUnitVis(u);
        v.rgx = u.gx; v.rgy = u.gy;
      }
    }

    function clearHexTimers() {
      if (hexMenu.openTimer) { clearTimeout(hexMenu.openTimer); hexMenu.openTimer = null; }
      if (hexMenu.closeTimer) { clearTimeout(hexMenu.closeTimer); hexMenu.closeTimer = null; }
    }

    function setCanvasCursorMode(mode) {
      if (lastCursorMode === mode) return;
      lastCursorMode = mode;
      canvas.dataset.cursorMode = mode;
      canvas.style.cursor = SVG_CURSORS[mode] || "grab";
    }

    function updateCanvasCursor() {
      if (isDraggingCam) { setCanvasCursorMode("grabbing"); return; }
      if (isWalkingAnim) { setCanvasCursorMode("walk"); return; }
      const u = getActiveUnit();
      if (flow === "intercept" && hoverTile && pendingIntercept) {
        const occ = getUnitAt(battle, hoverTile.gx, hoverTile.gy);
        if (occ && pendingIntercept.allies.some((a) => a.id === occ.id)) {
          setCanvasCursorMode("swap");
          return;
        }
      }
      if (flow === "player" && u && u.team === "ally" && hoverTile) {
        if (uiMode === "target") {
          const act = getSelectedAction();
          if (act && isValidActionTarget(u, act, hoverTile.gx, hoverTile.gy)) {
            const isFriendly = act.type === "heal" || act.type === "buff" || act.type === "aegis" || act.type === "item";
            setCanvasCursorMode(isFriendly ? "heal" : "attack");
            return;
          }
        } else if (uiMode === "move" || uiMode === "menu") {
          if (directAttackTargets.some((e) => e.gx === hoverTile.gx && e.gy === hoverTile.gy)) {
            setCanvasCursorMode("attack");
            return;
          }
          const occ = getUnitAt(battle, hoverTile.gx, hoverTile.gy);
          if (occ && occ.team === "ally" && occ.id !== u.id) {
            const swappable = getNearTieSwappableAllies(u, battle, 12);
            if (swappable.some((a) => a.id === occ.id)) {
              setCanvasCursorMode("swap");
              return;
            }
          }
          const reach = reachableTiles.find((t) => t.gx === hoverTile.gx && t.gy === hoverTile.gy);
          if (reach) {
            setCanvasCursorMode(reach.isBacktrack ? "backtrack" : "walk");
            return;
          }
        }
      }
      setCanvasCursorMode("grab");
    }

    function initVisuals() {
      unitVis = {};
      for (const u of battle.units) ensureUnitVis(u);
      popups = []; vfx = []; tileFlashes = []; animQueue = [];
      selectedSkillId = null; selectedItemId = null; inspectedUnitId = null;
      reachableTiles = []; directAttackTargets = []; skillTargetTiles = [];
      hoverTile = null; pendingTarget = null; pendingIntercept = null; facingHoverDir = null;
      uiMode = "move"; previewWaitCT = false; isWalkingAnim = false;
      clearHexTimers();
      hexMenu.open = false; hexMenu.pinned = false; hexMenu.ring = "root"; hexMenu.overMenu = false;
      bannerTimer = 0; shakeTimer = 0; dimLevel = 0; hitStopTimer = 0;
      hideMetricTip(true);
      setCanvasCursorMode("grab");
      sfx.setIntense(false);
    }

    function resizeCanvas() {
      const rect = canvas.getBoundingClientRect();
      if (rect.width < 10 || rect.height < 10) return;
      view.dpr = Math.min(window.devicePixelRatio || 1, 2);
      view.w = rect.width; view.h = rect.height;
      canvas.width = Math.round(rect.width * view.dpr);
      canvas.height = Math.round(rect.height * view.dpr);
      lastCmdPosKey = "";
      lastDeployToolPosKey = "";
      positionFloatingOverlays();
      draw();
    }

    function bilinearElev(gx, gy) {
      const x0 = Math.max(0, Math.min(GRID_SIZE - 1, Math.floor(gx)));
      const y0 = Math.max(0, Math.min(GRID_SIZE - 1, Math.floor(gy)));
      const x1 = Math.min(GRID_SIZE - 1, x0 + 1), y1 = Math.min(GRID_SIZE - 1, y0 + 1);
      const tx = gx - x0, ty = gy - y0;
      return (ELEV[y0][x0] * (1 - tx) + ELEV[y0][x1] * tx) * (1 - ty) + (ELEV[y1][x0] * (1 - tx) + ELEV[y1][x1] * tx) * ty;
    }

    function showBanner(text, sub = "", dur = 0.95) {
      phaseBannerText.textContent = text;
      phaseBannerSub.textContent = sub;
      phaseBannerSub.classList.toggle("hidden", !sub);
      phaseBanner.classList.remove("phase-banner-hidden");
      bannerTimer = dur;
    }

    function addPopup(gx, gy, text, color = "#ffffff", big = false, ox = 0, oy = -58) {
      if (!inBounds(Math.round(gx), Math.round(gy))) return;
      const w = worldIso(gx, gy, ELEV[Math.round(gy)][Math.round(gx)]);
      popups.push({ wx: w.x + ox, wy: w.y + oy, text, color, age: 0, life: big ? 1.25 : 0.92, big });
    }

    function triggerShake(mag, dur = 0.15) {
      if (reducedMotion) return;
      shakeMag = Math.max(shakeMag, mag); shakeTimer = Math.max(shakeTimer, dur);
    }

    function setUnitPose(unitId, pose, dur = 0.28) {
      const u = getUnitById(battle, unitId); if (!u) return;
      const v = ensureUnitVis(u); v.pose = pose; v.poseTimer = dur;
    }

    // ---- Active Actor & Explicit Inspect Sheet Helpers ----
    function getActiveUnit() {
      if (flow === "deploy" || flow === "dialogue") return getUnitById(battle, selectedUnitId);
      const u = getUnitById(battle, battle.activeUnitId || selectedUnitId);
      return (u && u.hp > 0 && u.placed) ? u : null;
    }

    function getSelectedAction() {
      const u = getActiveUnit();
      if (!u) return null;
      if (selectedItemId) return PARTY_ITEMS.find((it) => it.id === selectedItemId) || null;
      if (selectedSkillId) return u.skills.find((s) => s.id === selectedSkillId) || null;
      return null;
    }

    function canAffordAnyAction(u) {
      if (!u || u.hp <= 0) return false;
      if (u.skills && u.skills.some((sk) => canUseSkill(u, sk))) return true;
      if (u.team === "ally" && PARTY_ITEMS.some((it) => (battle.items[it.id] || 0) > 0 && (u.ap || 0) >= it.apCost)) return true;
      return false;
    }

    function openInspectSheet(unitId, panTo = false) {
      const u = getUnitById(battle, unitId);
      if (!u || (flow !== "deploy" && (u.hp <= 0 || !u.placed))) return;
      inspectedUnitId = unitId;
      if (view.w < 768) {
        mobileMinimapOpen = false;
        syncMinimapDrawer();
      }
      if (panTo && u.placed) focusCameraOnTile(u.gx, u.gy, false);
      hideMetricTip(true);
      updateHUD();
    }

    function closeInspectSheet() {
      if (!inspectedUnitId) return;
      inspectedUnitId = null;
      hideMetricTip(true);
      updateHUD();
    }

    function selectDeployUnit(id, panTo = false) {
      const u = getUnitById(battle, id);
      if (!u) return;
      selectedUnitId = id;
      if (panTo && u.placed) focusCameraOnTile(u.gx, u.gy, false);
      updateHUD();
    }

    // ---- Dialogue ----
    function startDialogue(script, onComplete) {
      dlgScript = script; dlgIdx = 0; dlgCharCount = 0; dlgCharTimer = 0; dlgOnComplete = onComplete;
      flow = "dialogue"; uiMode = "move"; pendingTarget = null; pendingIntercept = null;
      clearHexTimers(); hexMenu.open = false; hexMenu.pinned = false; hexMenu.ring = "root";
      inspectedUnitId = null; hideMetricTip(true);
      deployTray.classList.add("hidden");
      if (dlgBackdrop) {
        const useThrone = script === DIALOGUES.bossPhase2 || script === DIALOGUES.victory;
        dlgBackdrop.src = useThrone ? PACK_BACKDROPS.throne : PACK_BACKDROPS.fortress;
        dlgBackdrop.classList.remove("hidden");
      }
      dialogueOverlay.classList.remove("dialogue-hidden", "pointer-events-none");
      dialogueOverlay.classList.add("pointer-events-auto");
      renderDialogueLine(); updateHUD();
    }

    function renderDialogueLine() {
      const line = dlgScript[dlgIdx]; if (!line) return;
      dlgLeft.src = ASSETS.portraits[line.left] || "";
      dlgRight.src = ASSETS.portraits[line.right] || "";
      dlgLeft.className = `w-24 sm:w-40 h-auto max-h-[155px] sm:max-h-[240px] object-contain object-bottom tac-chamfer shadow-2xl border border-[#f2c94c]/35 bg-[#0e1522] ${line.active === "left" ? "portrait-active" : "portrait-inactive"}`;
      dlgRight.className = `w-24 sm:w-40 h-auto max-h-[155px] sm:max-h-[240px] object-contain object-bottom tac-chamfer shadow-2xl border border-[#f2c94c]/35 bg-[#0e1522] ${line.active === "right" ? "portrait-active" : "portrait-inactive"}`;
      dlgSpeaker.textContent = line.speaker;
      dlgText.textContent = line.text.slice(0, dlgCharCount);
    }

    function advanceDialogue() {
      if (flow !== "dialogue") return;
      sfx.unlock();
      const line = dlgScript[dlgIdx];
      if (line && dlgCharCount < line.text.length) { dlgCharCount = line.text.length; dlgText.textContent = line.text; return; }
      sfx.playTick(540, 0.04, 0.04);
      dlgIdx++;
      if (dlgIdx >= dlgScript.length) finishDialogue();
      else { dlgCharCount = 0; dlgCharTimer = 0; renderDialogueLine(); }
    }

    function finishDialogue() {
      dialogueOverlay.classList.add("dialogue-hidden", "pointer-events-none");
      dialogueOverlay.classList.remove("pointer-events-auto");
      const cb = dlgOnComplete; dlgOnComplete = null;
      if (cb) cb();
    }

    // ---- Deploy -> CTB Battle Start ----
    function enterDeployPhase() {
      flow = "deploy"; battle.phase = "deploy"; deployEditMode = "place"; zoneBrushAction = "add";
      uiMode = "move"; pendingTarget = null; pendingIntercept = null; inspectedUnitId = null;
      clearHexTimers(); hexMenu.open = false; hexMenu.pinned = false; hexMenu.ring = "root";
      mobileMinimapOpen = false; syncMinimapDrawer();
      deployTray.classList.remove("hidden");
      selectedUnitId = "shield"; selectedSkillId = null; selectedItemId = null;
      reachableTiles = []; directAttackTargets = []; skillTargetTiles = [];
      focusCameraOnZone(battle.zonePreset);
      updateHUD();
    }

    function startBattleFromDeploy() {
      const placedAllies = getLivingUnits(battle, "ally");
      if (placedAllies.length < 5) {
        sfx.playTick(240, 0.08, 0.06);
        return;
      }
      sfx.unlock(); sfx.playTick(760, 0.06, 0.07); haptic(18);
      deployTray.classList.add("hidden");
      deployEditMode = "place";
      pendingTarget = null; pendingIntercept = null; uiMode = "move"; inspectedUnitId = null;
      clearHexTimers(); hexMenu.open = false; hexMenu.pinned = false; hexMenu.ring = "root";
      mobileMinimapOpen = false; syncMinimapDrawer();

      const alerted = checkSquadAlerts(battle);
      if (alerted.length > 0) {
        sfx.playAlertHorn();
        showBanner("전투 개시", alerted[0].name, 0.95);
      } else {
        showBanner("전투 개시", "행군 개시", 0.85);
      }
      startNextCTBTurn();
    }

    // ---- Individual CTB Turn Engine (with Near-Tie Ally Swap & Enemy Initiative Intercept) ----
    function startNextCTBTurn() {
      const outcome = checkBattleOutcome(battle);
      if (outcome !== "ongoing") { triggerOutcome(outcome); return; }

      const actor = advanceCTBToNextActor(battle);
      if (!actor) { triggerOutcome("defeat"); return; }

      selectedUnitId = actor.id;
      selectedSkillId = null;
      selectedItemId = null;
      pendingTarget = null;
      pendingIntercept = null;
      clearHexTimers();
      hexMenu.open = false; hexMenu.pinned = false; hexMenu.ring = "root";
      previewWaitCT = false;
      facingHoverDir = null;

      // v8 Enemy Initiative Intercept Check (<= 8 CT gap -> let player jump in with fatigue!)
      if (actor.team === "enemy" && actor.brokenTurns <= 0) {
        const interceptors = getInterceptableAlliesForEnemy(actor, battle, battle.turnStartPreCt, 8);
        if (interceptors.length > 0) {
          const postSubCt = actor.ct;
          actor.ct = battle.turnStartPreCt; // Keep enemy at pre-turn CT until player decides
          pendingIntercept = { enemy: actor, enemyPreCt: battle.turnStartPreCt, enemyPostSubCt: postSubCt, allies: interceptors };
          flow = "intercept";
          reachableTiles = []; directAttackTargets = []; skillTargetTiles = [];
          focusCameraOnTile(actor.gx, actor.gy, false);
          sfx.playTick(760, 0.05, 0.05);
          updateHUD();
          return;
        }
      }

      const turnInfo = beginUnitTurn(actor, battle);

      if (shouldAwakenBoss(battle)) {
        battle.bossAwakened = true; sfx.setIntense(true);
        const boss = getUnitById(battle, "boss");
        if (boss) focusCameraOnTile(boss.gx, boss.gy, false);
        startDialogue(DIALOGUES.bossPhase2, () => enterActorTurn(actor, turnInfo));
        return;
      }

      enterActorTurn(actor, turnInfo);
    }

    function resolveEnemyIntercept(chosenAllyId = null) {
      if (flow !== "intercept" || !pendingIntercept) return;
      const { enemy, enemyPreCt, enemyPostSubCt, allies } = pendingIntercept;
      pendingIntercept = null;

      if (chosenAllyId) {
        const ally = allies.find((a) => a.id === chosenAllyId);
        if (ally) {
          const res = performEnemyIntercept(battle, enemy, ally, enemyPreCt);
          if (res) {
            selectedUnitId = ally.id;
            sfx.playTick(840, 0.055, 0.06); haptic(14);
            addPopup(ally.gx, ally.gy, "⚡ 선공! (피로)", "#f59e0b", true, 0, -84);
            enterActorTurn(ally, res.turnInfo);
            return;
          }
        }
      }

      // Pass -> let enemy take its turn normally
      enemy.ct = enemyPostSubCt;
      battle.activeUnitId = enemy.id;
      battle.phase = "enemy";
      const turnInfo = beginUnitTurn(enemy, battle);
      enterActorTurn(enemy, turnInfo);
    }

    function handleAllyCTBSwapUI(targetAllyId) {
      if (flow !== "player") return false;
      const res = performAllyCTBSwap(battle, targetAllyId);
      if (!res) return false;
      selectedUnitId = res.nextActor.id;
      selectedSkillId = null; selectedItemId = null; pendingTarget = null;
      clearHexTimers(); hexMenu.open = false; hexMenu.pinned = false; hexMenu.ring = "root";
      uiMode = "move"; previewWaitCT = false; facingHoverDir = null;
      sfx.playTick(780, 0.05, 0.05); haptic(10);
      addPopup(res.nextActor.gx, res.nextActor.gy, "⇄ 순서 교대", "#34d399", false, 0, -78);
      enterActorTurn(res.nextActor, res.turnInfo);
      return true;
    }

    function enterActorTurn(actor, turnInfo = null) {
      if (!actor || actor.hp <= 0) { startNextCTBTurn(); return; }
      ctbStrip.scrollLeft = 0;
      focusCameraOnTile(actor.gx, actor.gy, false);

      if (turnInfo && turnInfo.regenHeal > 0) {
        sfx.playHeal();
        spawnHealVFX(actor.gx, actor.gy, "#34d399");
        addPopup(actor.gx, actor.gy, `+${turnInfo.regenHeal} 재생`, "#34d399", false, 0, -86);
      }
      if (turnInfo && turnInfo.burnDmg > 0) {
        setUnitPose(actor.id, "hit", 0.22);
        addPopup(actor.gx, actor.gy, `-${turnInfo.burnDmg} 화상`, "#fb923c", false, 0, -98);
      }

      if (actor.brokenTurns > 0) {
        flow = "anim"; reachableTiles = []; directAttackTargets = []; skillTargetTiles = [];
        addPopup(actor.gx, actor.gy, "경직!", "#38bdf8", true, 0, -72);
        finishUnitTurn(actor, battle);
        updateHUD();
        enqueue({
          dur: 0.36, elapsed: 0,
          step(dt, t, task) {
            if (task.elapsed >= task.dur && !task._done) {
              task._done = true;
              startNextCTBTurn();
            }
          },
        });
        return;
      }

      if (actor.team === "ally") {
        flow = "player"; battle.phase = "player"; uiMode = "move";
        recomputeHighlights();
        updateHUD();
      } else {
        flow = "enemy"; battle.phase = "enemy"; uiMode = "move";
        reachableTiles = []; directAttackTargets = []; skillTargetTiles = [];
        updateHUD();
        runEnemyCTBTurn(actor);
      }
    }

    function resumeActiveAllyTurn(actor) {
      const outcome = checkBattleOutcome(battle);
      if (outcome !== "ongoing") { triggerOutcome(outcome); return; }
      if (!actor || actor.hp <= 0) { startNextCTBTurn(); return; }

      flow = "player"; battle.phase = "player";
      selectedSkillId = null; selectedItemId = null; pendingTarget = null;
      clearHexTimers(); hexMenu.open = false; hexMenu.pinned = false; hexMenu.ring = "root";
      facingHoverDir = null; previewWaitCT = false;

      if (actor.mv >= 7 || canAffordAnyAction(actor)) {
        uiMode = "move";
        recomputeHighlights();
        updateHUD();
      } else {
        enterFacingSelection();
      }
    }

    function dismissPhaseBanner() {
      if (bannerTimer > 0) {
        bannerTimer = 0;
        phaseBanner.classList.add("phase-banner-hidden");
      }
    }

    function triggerHexWhirl(direction = "in") {
      hexWheelRotor.classList.remove("hex-whirl-in", "hex-whirl-back");
      void hexWheelRotor.offsetWidth;
      hexWheelRotor.classList.add(direction === "back" ? "hex-whirl-back" : "hex-whirl-in");
    }

    function openHexMenu(ring = "root", pinned = true) {
      const u = getActiveUnit();
      if (flow !== "player" || !u || u.team !== "ally" || !u.placed) return;
      clearHexTimers();
      dismissPhaseBanner();
      const wasOpen = hexMenu.open;
      const prevRing = hexMenu.ring;
      hexMenu.open = true;
      hexMenu.pinned = pinned || ring !== "root";
      hexMenu.ring = ring;
      uiMode = "menu";
      selectedSkillId = null;
      selectedItemId = null;
      pendingTarget = null;
      facingHoverDir = null;
      recomputeHighlights();
      updateHUD();
      if (wasOpen && prevRing !== ring) {
        triggerHexWhirl(ring === "root" ? "back" : "in");
      }
    }

    function closeHexMenu() {
      clearHexTimers();
      if (!hexMenu.open && uiMode !== "menu") return;
      hexMenu.open = false;
      hexMenu.pinned = false;
      hexMenu.ring = "root";
      hexMenu.overMenu = false;
      previewWaitCT = false;
      if (uiMode === "menu") uiMode = "move";
      recomputeHighlights();
      updateHUD();
    }

    function switchHexRing(nextRing) {
      if (flow !== "player") return;
      const prev = hexMenu.ring;
      if (prev === nextRing) return;
      hexMenu.ring = nextRing;
      hexMenu.pinned = true;
      hexMenu.open = true;
      uiMode = "menu";
      previewWaitCT = false;
      renderHexRadialMenu();
      triggerHexWhirl(nextRing === "root" ? "back" : "in");
    }

    function scheduleHexOpen() {
      if (hexMenu.open || hexMenu.openTimer || flow !== "player" || uiMode !== "move") return;
      hexMenu.openTimer = setTimeout(() => {
        hexMenu.openTimer = null;
        if (flow === "player" && uiMode === "move" && !isDraggingCam) {
          openHexMenu("root", false);
        }
      }, 210);
    }

    function scheduleHexClose() {
      if (!hexMenu.open || hexMenu.pinned || hexMenu.ring !== "root" || hexMenu.closeTimer) return;
      hexMenu.closeTimer = setTimeout(() => {
        hexMenu.closeTimer = null;
        if (hexMenu.open && !hexMenu.pinned && !hexMenu.overMenu && hexMenu.ring === "root") {
          closeHexMenu();
        }
      }, 220);
    }

    function enterActionTargeting(action) {
      const u = getActiveUnit();
      if (flow !== "player" || !u || !action) return;
      clearHexTimers();
      dismissPhaseBanner();
      hexMenu.open = false;
      hexMenu.pinned = false;
      hexMenu.ring = "root";
      if (action.type === "item" || action.type === "tool") {
        selectedItemId = action.id;
        selectedSkillId = null;
      } else {
        selectedSkillId = action.id;
        selectedItemId = null;
      }
      uiMode = "target";
      pendingTarget = null;
      facingHoverDir = null;
      previewWaitCT = false;
      recomputeHighlights();
      if (action.minRange === 0 && action.maxRange === 0) {
        pendingTarget = { gx: u.gx, gy: u.gy };
        hoverTile = { gx: u.gx, gy: u.gy };
      }
      updateHUD();
    }

    let facingBeforeWait = "NE";

    function enterFacingSelection() {
      const u = getActiveUnit();
      if (flow !== "player" || !u || u.team !== "ally" || !u.placed) return;
      clearHexTimers();
      dismissPhaseBanner();
      hexMenu.open = false; hexMenu.pinned = false; hexMenu.ring = "root";
      facingBeforeWait = u.facing;
      uiMode = "facing";
      selectedSkillId = null;
      selectedItemId = null;
      pendingTarget = null;
      previewWaitCT = true;
      facingHoverDir = u.facing;
      recomputeHighlights();
      updateHUD();
    }

    function cancelFacingSelection() {
      const u = getActiveUnit();
      if (u && facingBeforeWait) u.facing = facingBeforeWait;
      facingHoverDir = null;
      previewWaitCT = false;
      openHexMenu("root", true);
    }

    function commitWaitWithFacing(dir) {
      const u = getActiveUnit();
      if (flow !== "player" || !u || u.team !== "ally") return;
      const res = finishUnitTurn(u, battle, dir);
      selectedSkillId = null; selectedItemId = null; pendingTarget = null;
      clearHexTimers(); hexMenu.open = false; hexMenu.pinned = false; hexMenu.ring = "root";
      uiMode = "move"; facingHoverDir = null; previewWaitCT = false;
      sfx.playTick(520, 0.05, 0.05); haptic(10);

      if (res.ctBonus > 0) addPopup(u.gx, u.gy, `+${res.ctBonus} CT ⏩`, "#38bdf8", false, 0, -76);
      if (res.fatigueDelta <= -5) addPopup(u.gx, u.gy, "피로", "#f97316", false, 0, -96);
      else if (res.fatigueDelta >= 5) addPopup(u.gx, u.gy, `활력 +${res.fatigueDelta}`, "#34d399", false, 0, -96);

      flow = "anim"; reachableTiles = []; directAttackTargets = []; skillTargetTiles = [];
      updateHUD();
      enqueue({
        dur: 0.16, elapsed: 0,
        step(dt, t, task) {
          if (task.elapsed >= task.dur && !task._done) {
            task._done = true;
            startNextCTBTurn();
          }
        },
      });
    }

    function recomputeHighlights() {
      reachableTiles = [];
      directAttackTargets = [];
      skillTargetTiles = [];
      const u = getActiveUnit();
      if (flow !== "player" || !u || u.team !== "ally" || !u.placed) return;
      if (uiMode === "target") {
        const act = getSelectedAction();
        if (act) skillTargetTiles = getSkillTargetTiles(u, act);
      } else if (uiMode === "move" || uiMode === "menu") {
        // Keep reachable tiles highlighted even while hover-bloom hex menu is open so moving takes 1 click!
        reachableTiles = getReachableTiles(u, battle);
        const basic = u.skills[0];
        if (basic && canUseSkill(u, basic)) {
          for (const t of getSkillTargetTiles(u, basic)) {
            const enemy = getUnitAt(battle, t.gx, t.gy);
            if (enemy && enemy.team === "enemy") directAttackTargets.push(enemy);
          }
        }
      }
    }

    // ---- UI Helpers & Renderers ----
    function getSkillShapeSvg(sk) {
      if (sk.aoe === "line4") return `<svg class="w-4 h-4 shrink-0" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true"><rect x="1" y="6.5" width="3" height="3"/><rect x="5" y="6.5" width="3" height="3"/><rect x="9" y="6.5" width="3" height="3"/><rect x="13" y="6.5" width="2.5" height="3"/></svg>`;
      if (sk.aoe === "cross") return `<svg class="w-4 h-4 shrink-0" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true"><rect x="6.5" y="1.5" width="3" height="3"/><rect x="6.5" y="6.5" width="3" height="3"/><rect x="6.5" y="11.5" width="3" height="3"/><rect x="1.5" y="6.5" width="3" height="3"/><rect x="11.5" y="6.5" width="3" height="3"/></svg>`;
      if (sk.aoe === "box3") return `<svg class="w-4 h-4 shrink-0" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true"><rect x="2" y="2" width="3.3" height="3.3"/><rect x="6.3" y="2" width="3.3" height="3.3"/><rect x="10.6" y="2" width="3.3" height="3.3"/><rect x="2" y="6.3" width="3.3" height="3.3"/><rect x="6.3" y="6.3" width="3.3" height="3.3"/><rect x="10.6" y="6.3" width="3.3" height="3.3"/><rect x="2" y="10.6" width="3.3" height="3.3"/><rect x="6.3" y="10.6" width="3.3" height="3.3"/><rect x="10.6" y="10.6" width="3.3" height="3.3"/></svg>`;
      if (sk.aoe === "radius2" || sk.aoe === "radius3") return `<svg class="w-4 h-4 shrink-0" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><circle cx="8" cy="8" r="5.5"/><circle cx="8" cy="8" r="2" fill="currentColor"/></svg>`;
      if (sk.type === "heal" || sk.type === "item") return `<svg class="w-4 h-4 shrink-0" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true"><rect x="6.5" y="2.5" width="3" height="11"/><rect x="2.5" y="6.5" width="11" height="3"/></svg>`;
      return `<svg class="w-4 h-4 shrink-0" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true"><polygon points="8,2.5 13.5,8 8,13.5 2.5,8"/></svg>`;
    }

    function getSkillShortTag(sk) {
      if (sk.type === "heal") return "회복";
      if (sk.type === "buff") return "철벽";
      if (sk.applyIllusion) return "환각";
      if (sk.applyFear) return "공포";
      if (sk.knockback) return "넉백";
      if (sk.applyArmorBreak) return "파갑";
      if (sk.applyWeaken) return "도발";
      if (sk.applySlow) return "둔화";
      if (sk.aoe === "line4") return "관통";
      return `${sk.minRange}~${sk.maxRange}`;
    }

    function renderMinimapSquadPips() {
      minimapSquadPips.innerHTML = "";
      let remaining = 0;
      for (const sq of Object.values(battle.squads)) {
        const alive = getSquadLivingUnits(battle, sq.id);
        if (!sq.cleared) remaining++;
        const pip = document.createElement("button");
        pip.type = "button";
        pip.setAttribute("aria-label", sq.name);
        pip.title = sq.name;
        pip.className = `w-6 h-5 flex items-center justify-center font-mono text-[10px] font-bold tac-chamfer border cursor-pointer transition-transform active:scale-95 ${
          sq.cleared ? "bg-slate-900/60 border-slate-800 text-slate-600 line-through"
            : sq.alerted ? "bg-rose-950/90 border-rose-400 text-rose-200"
            : "bg-slate-900/90 border-slate-700 text-slate-300"
        }`;
        pip.innerHTML = `<span class="w-1.5 h-1.5 rounded-full mr-1" style="background:${sq.cleared ? "#334155" : sq.color}"></span>${alive.length}`;
        pip.addEventListener("click", (e) => {
          e.stopPropagation(); sfx.unlock(); sfx.playTick(620, 0.04, 0.04); haptic(8);
          if (alive.length > 0) focusCameraOnTile(alive[0].gx, alive[0].gy, false);
          else focusCameraOnTile(sq.cx, sq.cy, false);
        });
        minimapSquadPips.appendChild(pip);
      }
      if (minimapAlertCount) minimapAlertCount.textContent = `${remaining}`;
    }

    // ---- Top-Left 8-Visible Scrollable CTB Turn Ribbon ----
    function setupCTBFallbackObserver() {
      if (CSS.supports("animation-timeline", "scroll()")) return;
      if (ctbScrollObserver) { ctbScrollObserver.disconnect(); ctbScrollObserver = null; }
      const first = ctbStrip.firstElementChild;
      const last = ctbStrip.lastElementChild;
      if (!first || !last || first === last) {
        ctbStrip.classList.remove("more-start", "more-end");
        return;
      }
      ctbScrollObserver = new IntersectionObserver((entries) => {
        for (const { target, intersectionRatio } of entries) {
          ctbStrip.classList.toggle(target === first ? "more-start" : "more-end", intersectionRatio < 1);
        }
      }, { root: ctbStrip, threshold: 1, rootMargin: "1px" });
      ctbScrollObserver.observe(first);
      ctbScrollObserver.observe(last);
    }

    function renderInterceptBar() {
      const show = flow === "intercept" && Boolean(pendingIntercept);
      interceptBar.classList.toggle("intercept-hidden", !show);
      if (!show) return;

      interceptEnemyLabel.textContent = `${pendingIntercept.enemy.name} 선공`;
      interceptActions.innerHTML = "";
      for (const ally of pendingIntercept.allies) {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "tac-btn tac-chamfer px-2.5 py-1 bg-amber-500/20 border border-amber-400/80 text-xs font-extrabold text-amber-200 cursor-pointer whitespace-nowrap shrink-0";
        btn.textContent = `⚡ ${ally.name} 끼어들기 (피로)`;
        btn.addEventListener("click", (e) => {
          e.stopPropagation(); sfx.unlock();
          resolveEnemyIntercept(ally.id);
        });
        interceptActions.appendChild(btn);
      }
    }

    function renderCTBRibbon() {
      const showRibbon = flow === "player" || flow === "intercept" || flow === "anim" || flow === "enemy";
      ctbTimelineShell.classList.toggle("hidden", !showRibbon);
      if (!showRibbon) return;

      const savedScroll = ctbStrip.scrollLeft;
      const timeline = predictTurnOrder(battle, 18, previewWaitCT);
      const activeActor = getActiveUnit();
      const swappableIds = new Set(
        (flow === "player" && activeActor && activeActor.team === "ally")
          ? getNearTieSwappableAllies(activeActor, battle, 12).map((a) => a.id)
          : []
      );
      const interceptIds = new Set(
        (flow === "intercept" && pendingIntercept)
          ? pendingIntercept.allies.map((a) => a.id)
          : []
      );
      const seenSwapBadge = new Set();
      const seenIntBadge = new Set();

      ctbStrip.innerHTML = "";

      timeline.forEach((item, idx) => {
        const u = getUnitById(battle, item.unitId);
        if (!u) return;
        const isEnemy = item.team === "enemy";
        const sqColor = isEnemy ? (battle.squads[item.squadId]?.color || "#f43f5e") : "#38bdf8";
        const isInspected = inspectedUnitId === u.id;
        const canSwapHere = !item.isCurrent && swappableIds.has(u.id) && !seenSwapBadge.has(u.id);
        if (canSwapHere) seenSwapBadge.add(u.id);
        const canInterceptHere = !item.isCurrent && interceptIds.has(u.id) && !seenIntBadge.has(u.id);
        if (canInterceptHere) seenIntBadge.add(u.id);

        const btn = document.createElement("button");
        btn.type = "button";
        btn.setAttribute("role", "listitem");
        btn.dataset.unitId = u.id;
        if (canSwapHere) btn.dataset.ctbSwap = "true";
        if (canInterceptHere) btn.dataset.ctbIntercept = "true";
        btn.setAttribute("aria-label", canSwapHere ? `${u.name} 순서 교대` : canInterceptHere ? `${u.name} 선공 끼어들기` : `${idx + 1}순위 ${u.name}`);
        btn.className = `ctb-slot tac-chamfer relative p-0.5 border overflow-hidden cursor-pointer bg-[#0a0f18] ${
          item.isCurrent ? "ctb-slot-active bg-[#f2c94c]/25"
            : canInterceptHere ? "ctb-slot-intercept bg-amber-500/20"
            : canSwapHere ? "ctb-slot-swap bg-emerald-500/20"
            : item.isPreviewActive ? "ctb-slot-preview bg-[#38bdf8]/25"
            : isInspected ? "border-white bg-slate-800/90"
            : "border-slate-700/90"
        }`;
        if (!item.isCurrent && !item.isPreviewActive && !isInspected && !canSwapHere && !canInterceptHere) {
          btn.style.borderBottomColor = sqColor;
          btn.style.borderBottomWidth = "2px";
        }
        const imgFilter = (isEnemy && u.isHexer) ? "filter: hue-rotate(112deg) saturate(1.25) brightness(0.84);" : "";
        const rankText = item.isCurrent ? "▶" : item.isPreviewActive ? "⏩" : `${idx + 1}`;
        const rankBg = item.isCurrent ? "bg-[#f2c94c] text-[#070b12]" : item.isPreviewActive ? "bg-[#38bdf8] text-[#070b12]" : (isEnemy ? "bg-rose-950/90 text-rose-200" : "bg-slate-900/90 text-slate-200");

        const cornerBadge = canInterceptHere
          ? `<span class="absolute top-0 right-0 px-1 py-[1px] bg-amber-400 text-[#070b12] text-[9px] font-black leading-none">⚡</span>`
          : canSwapHere
          ? `<span class="absolute top-0 right-0 px-1 py-[1px] bg-[#10b981] text-[#04120c] text-[9px] font-black leading-none">⇄</span>`
          : (isEnemy && item.squadId ? `<span class="absolute top-0 right-0 w-2 h-2 rounded-bl" style="background:${sqColor}"></span>` : "");

        btn.innerHTML = `
          <img src="${ASSETS.portraits[item.portraitKey] || ""}" alt="" style="${imgFilter}" class="w-full h-full object-cover object-top" />
          <span class="absolute top-0 left-0 px-1 py-[1px] text-[9px] font-mono font-black leading-none ${rankBg}">${rankText}</span>
          ${cornerBadge}
          <div class="absolute inset-x-0 bottom-0 h-[3px] bg-black/85">
            <div class="h-full ${isEnemy ? "bg-[#f43f5e]" : "bg-[#10b981]"}" style="width:${Math.max(0, (u.hp / u.maxHp) * 100)}%"></div>
          </div>
        `;
        btn.addEventListener("click", (e) => {
          e.stopPropagation();
          sfx.unlock();
          if (canInterceptHere) {
            resolveEnemyIntercept(u.id);
            return;
          }
          if (canSwapHere) {
            handleAllyCTBSwapUI(u.id);
            return;
          }
          sfx.playTick(660, 0.04, 0.04); haptic(8);
          openInspectSheet(u.id, true);
        });
        ctbStrip.appendChild(btn);
      });

      ctbStrip.scrollLeft = savedScroll;
      setupCTBFallbackObserver();
    }

    ctbStrip.addEventListener("wheel", (e) => {
      if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
        e.preventDefault();
        e.stopPropagation();
        ctbStrip.scrollLeft += e.deltaY * 0.9;
      }
    }, { passive: false });

    // ---- Bottom-Left Compact Active Actor Chip & On-Demand 1/5 Character Info Sheet ----
    function collectUnitStatusBadges(u) {
      const out = [];
      if (u.placed && isPhalanxShielded(u, battle)) out.push({ t: "방진", c: "text-[#38bdf8] border-[#38bdf8]/50", icon: PACK_STATUS_ICONS.guard });
      if (u.regenTurns > 0) out.push({ t: `재생${u.regenTurns}`, c: "text-[#34d399] border-[#34d399]/60" });
      if (u.burnTurns > 0) out.push({ t: `화상${u.burnTurns}`, c: "text-[#fb923c] border-[#fb923c]/60" });
      if (u.guardTurns > 0) out.push({ t: `철벽${u.guardTurns}`, c: "text-[#38bdf8] border-[#38bdf8]/50", icon: PACK_STATUS_ICONS.guard });
      if (u.atkBuffTurns > 0) out.push({ t: `강화${u.atkBuffTurns}`, c: "text-[#34d399] border-[#34d399]/50" });
      if (u.fervorTurns > 0) out.push({ t: `고양${u.fervorTurns}`, c: "text-[#fde047] border-[#fde047]/60" });
      if (u.calmTurns > 0) out.push({ t: `냉정${u.calmTurns}`, c: "text-[#7dd3fc] border-[#7dd3fc]/60" });
      if (u.gloomTurns > 0) out.push({ t: `우울${u.gloomTurns}`, c: "text-[#c084fc] border-[#c084fc]/60" });
      if (u.fearTurns > 0) out.push({ t: `공포${u.fearTurns}`, c: "text-[#fb7185] border-[#fb7185]/70" });
      if (u.illusionTurns > 0) out.push({ t: `환각${u.illusionTurns}`, c: "text-[#e879f9] border-[#e879f9]/60" });
      if (u.armorBreakTurns > 0) out.push({ t: `파갑${u.armorBreakTurns}`, c: "text-[#fbbf24] border-[#fbbf24]/50", icon: PACK_STATUS_ICONS.armorBreak });
      if (u.weakenTurns > 0) out.push({ t: `위축${u.weakenTurns}`, c: "text-[#fb7185] border-[#fb7185]/50", icon: PACK_STATUS_ICONS.weaken });
      if (u.slowTurns > 0) out.push({ t: `둔화${u.slowTurns}`, c: "text-[#67e8f9] border-[#67e8f9]/50" });
      if (u.brokenTurns > 0) out.push({ t: "경직", c: "text-[#38bdf8] border-[#38bdf8]/80" });
      return out;
    }

    function getUnitAffinityVisualTier(u, affKey) {
      const aff = AFFINITY_DEFS[affKey];
      const arm = ARMOR_DEFS[u.armor] || ARMOR_DEFS.leather;
      let mult = arm.resist[affKey] ?? 1.0;
      if (aff.domain === "mental") {
        const wil = u.stats?.wil || 12;
        const intel = u.stats?.int || 12;
        mult *= clamp(1.18 - (wil * 0.015 + intel * 0.008) - getTraitSum(u, "mentalRes", 0), 0.60, 1.25);
      }
      if (mult <= 0.78) return { glyph: "▲", label: "강한 내성", cls: "text-[#34d399] border-[#10b981]/60 bg-[#064e3b]/40" };
      if (mult <= 0.90) return { glyph: "▲", label: "내성", cls: "text-[#6ee7b7] border-[#10b981]/40 bg-[#064e3b]/25" };
      if (mult >= 1.16) return { glyph: "▼", label: "취약", cls: "text-[#fb7185] border-[#f43f5e]/60 bg-[#4c0519]/45" };
      if (mult >= 1.08) return { glyph: "▼", label: "약간 취약", cls: "text-[#fda4af] border-[#f43f5e]/40 bg-[#4c0519]/25" };
      return { glyph: "●", label: "보통", cls: "text-slate-400 border-slate-700/80 bg-slate-900/70" };
    }

    function renderActiveActorChip() {
      const actor = getActiveUnit();
      const showChip = (flow === "player" || flow === "anim" || flow === "enemy") && actor && !inspectedUnitId;
      activeActorChip.classList.toggle("hidden", !showChip);
      if (!showChip) return;

      const band = getConditionBand(actor);
      actorChipPortrait.src = ASSETS.portraits[actor.portraitKey] || "";
      actorChipPortrait.style.filter = (actor.team === "enemy" && actor.isHexer) ? "hue-rotate(112deg) saturate(1.25) brightness(0.84)" : "";
      actorChipName.textContent = actor.name;
      actorChipCondDot.style.backgroundColor = band.color;
      actorChipMv.style.width = `${clamp((actor.mv / Math.max(1, actor.maxMv)) * 100, 0, 100)}%`;
      actorChipAp.style.width = `${clamp((actor.ap / Math.max(1, actor.maxAp)) * 100, 0, 100)}%`;
      actorChipSp.style.width = `${clamp((actor.sp / Math.max(1, actor.maxSp)) * 100, 0, 100)}%`;
      activeActorChip.style.borderLeftColor = actor.team === "ally" ? "#f2c94c" : (battle.squads[actor.squadId]?.color || "#f43f5e");
    }

    function renderCharInfoSheet() {
      const u = inspectedUnitId ? getUnitById(battle, inspectedUnitId) : null;
      const valid = Boolean(u && (flow === "deploy" || (u.hp > 0 && u.placed)) && flow !== "dialogue" && flow !== "result");
      charInfoSheet.classList.toggle("sheet-hidden", !valid);
      bottomRightHud.classList.toggle("sheet-mobile-lift", valid && flow !== "deploy");
      if (!valid) {
        hideMetricTip(true);
        return;
      }

      const cls = CLASS_DEFS[u.classKey] || { label: u.role || "" };
      const arm = ARMOR_DEFS[u.armor] || ARMOR_DEFS.leather;
      const band = getConditionBand(u);
      const teamColor = u.team === "ally" ? "#38bdf8" : (battle.squads[u.squadId]?.color || "#f43f5e");

      sheetTeamBar.style.backgroundColor = teamColor;
      sheetName.textContent = u.name;
      sheetClass.textContent = cls.label;
      sheetArmorBadge.textContent = arm.label;
      sheetArmorBadge.style.borderColor = `${arm.color}99`;
      sheetArmorBadge.style.color = arm.color;

      sheetTraits.innerHTML = (u.traits || []).slice(0, 2).map((tk) => {
        const td = TRAIT_DEFS[tk];
        return td ? `<span class="px-1.5 py-0.5 text-[10px] font-semibold bg-slate-900/90 border border-slate-700/90 text-slate-300 leading-none truncate">${td.label}</span>` : "";
      }).join("");

      const badges = collectUnitStatusBadges(u);
      sheetStatuses.innerHTML = badges.slice(0, 4).map((b) => {
        const iconHtml = b.icon ? `<img class="status-icon-img" src="${b.icon}" alt="" fetchpriority="low" decoding="async" />` : "";
        return `<span class="inline-flex items-center gap-1 px-1 py-0.5 text-[10px] font-bold border bg-black/70 leading-none ${b.c}">${iconHtml}<span>${b.t}</span></span>`;
      }).join("");

      // Right 1/8 Portrait Illustration
      sheetPortrait.src = ASSETS.portraits[u.portraitKey] || "";
      sheetPortrait.style.filter = (u.team === "enemy" && u.isHexer) ? "hue-rotate(112deg) saturate(1.25) brightness(0.84)" : "";
      if (u.team === "enemy" && u.squadId && battle.squads[u.squadId]) {
        sheetSquadTag.classList.remove("hidden");
        sheetSquadTag.textContent = u.squadId.toUpperCase();
        sheetSquadTag.style.borderColor = battle.squads[u.squadId].color;
        sheetSquadTag.style.color = battle.squads[u.squadId].color;
      } else {
        sheetSquadTag.classList.add("hidden");
      }

      // Row 2: 5 Visualized Bars (HP, MV, AP, SP, Fuzzy Condition Range) — Hover/Tap reveals 현재/전체 via popover="hint"
      const resBars = [
        { key: "HP", title: "체력 (HP)", cur: u.hp, max: u.maxHp, color: u.team === "ally" ? "#10b981" : "#f43f5e", pct: clamp((u.hp / Math.max(1, u.maxHp)) * 100, 0, 100) },
        { key: "MV", title: "기동력 (MV)", cur: u.mv, max: u.maxMv, color: "#14b8a6", pct: clamp((u.mv / Math.max(1, u.maxMv)) * 100, 0, 100) },
        { key: "AP", title: "행동력 (AP)", cur: u.ap, max: u.maxAp, color: "#38bdf8", pct: clamp((u.ap / Math.max(1, u.maxAp)) * 100, 0, 100) },
        { key: "SP", title: "성흔 (SP)", cur: u.sp, max: u.maxSp, color: "#f2c94c", pct: clamp((u.sp / Math.max(1, u.maxSp)) * 100, 0, 100) },
      ];

      sheetResourceRow.innerHTML = resBars.map((r) => `
        <button type="button"
          class="sheet-tip-trigger text-left px-1.5 py-1 bg-[#0a101b]/90 border border-slate-800/90 tac-chamfer flex flex-col gap-1 min-w-0"
          interestfor="sheet-metric-tip" popovertarget="sheet-metric-tip" popovertargetaction="show"
          aria-label="${r.title} ${r.cur}/${r.max}"
          data-tip-title="${r.title}"
          data-tip-value="${r.cur} / ${r.max}">
          <div class="flex items-center justify-between gap-1 leading-none">
            <span class="font-mono text-[10px] font-extrabold tracking-tight" style="color:${r.color}">${r.key}</span>
            <span class="w-1.5 h-1.5 rounded-full opacity-75" style="background:${r.color}"></span>
          </div>
          <div class="bar-track w-full h-2 overflow-hidden">
            <div class="h-full transition-[width] duration-200" style="width:${r.pct.toFixed(1)}%; background:${r.color};"></div>
          </div>
        </button>
      `).join("") + `
        <button type="button"
          class="sheet-tip-trigger text-left px-1.5 py-1 bg-[#0a101b]/90 border border-slate-800/90 tac-chamfer flex flex-col gap-1 min-w-0"
          interestfor="sheet-metric-tip" popovertarget="sheet-metric-tip" popovertargetaction="show"
          aria-label="컨디션 ${band.tierLabel} ${band.min}~${band.max}"
          data-tip-title="컨디션 · ${band.tierLabel}"
          data-tip-value="${band.min}~${band.max} / 100"
          data-tip-sub="구간 내 유동 반영">
          <div class="flex items-center justify-between gap-1 leading-none">
            <span class="text-[10px] font-extrabold truncate" style="color:${band.color}">${band.tierLabel}</span>
            <span class="w-1.5 h-1.5 rounded-full shrink-0" style="background:${band.color}"></span>
          </div>
          <div class="bar-track w-full h-2 relative overflow-hidden">
            <div class="absolute top-0 bottom-0 opacity-90" style="left:${band.min}%; width:${Math.max(8, band.max - band.min)}%; background:${band.color}; box-shadow: 0 0 8px ${band.color}99;"></div>
          </div>
        </button>
      `;

      // Row 3 Left: 6 Visual Stat Bars (STR / DEX / AGI / INT / WIL / LUK)
      const statDefs = [
        { k: "str", code: "STR", ko: "근력", color: "#fb7185" },
        { k: "dex", code: "DEX", ko: "기교", color: "#f59e0b" },
        { k: "agi", code: "AGI", ko: "민첩", color: "#34d399" },
        { k: "int", code: "INT", ko: "지력", color: "#38bdf8" },
        { k: "wil", code: "WIL", ko: "의지", color: "#a855f7" },
        { k: "luk", code: "LUK", ko: "행운", color: "#f2c94c" },
      ];
      sheetStatsGrid.innerHTML = statDefs.map((st) => {
        const val = u.stats ? (u.stats[st.k] || 10) : 10;
        const pct = clamp((val / 25) * 100, 12, 100);
        return `
          <button type="button"
            class="sheet-tip-trigger px-1 py-1 bg-[#0a101b]/85 border border-slate-800/80 flex flex-col gap-1 items-center min-w-0"
            interestfor="sheet-metric-tip" popovertarget="sheet-metric-tip" popovertargetaction="show"
            aria-label="${st.ko} ${val}"
            data-tip-title="${st.ko} (${st.code})"
            data-tip-value="${val} / 25">
            <span class="font-mono text-[9px] font-bold text-slate-400 leading-none">${st.code}</span>
            <div class="bar-track w-full h-1.5 overflow-hidden">
              <div class="h-full" style="width:${pct.toFixed(0)}%; background:${st.color};"></div>
            </div>
          </button>
        `;
      }).join("");

      // Row 3 Right: 3-Domain × 9-Affinity Compact Visual Resistance Matrix (ZERO raw numbers!)
      const domainGroups = [
        { label: "물리", keys: [["blunt", "타"], ["slash", "참"], ["pierce", "관"]] },
        { label: "마법", keys: [["arcane", "마"], ["hex", "주"], ["stigma", "성"]] },
        { label: "정신", keys: [["illusion", "환"], ["dominion", "지"], ["emotion", "정"]] },
      ];
      sheetAffinityGrid.innerHTML = domainGroups.map((grp) => `
        <div class="flex items-center gap-0.5 bg-[#080d16]/90 border border-slate-800/90 px-1 py-0.5 min-w-0">
          <span class="hidden sm:inline text-[9px] font-bold text-slate-500 mr-0.5 shrink-0">${grp.label}</span>
          <div class="grid grid-cols-3 gap-0.5 flex-1 min-w-0">
            ${grp.keys.map(([akey, short]) => {
              const aff = AFFINITY_DEFS[akey];
              const tier = getUnitAffinityVisualTier(u, akey);
              return `
                <button type="button"
                  class="sheet-tip-trigger border px-0.5 py-0.5 flex flex-col items-center justify-center leading-none min-w-0 ${tier.cls}"
                  interestfor="sheet-metric-tip" popovertarget="sheet-metric-tip" popovertargetaction="show"
                  aria-label="${aff.label} ${tier.label}"
                  data-tip-title="${aff.domainLabel} · ${aff.label}"
                  data-tip-value="${tier.label}"
                  data-tip-sub="${arm.label} 상성">
                  <span class="text-[9px] font-bold">${short}</span>
                  <span class="text-[8px] leading-none mt-0.5">${tier.glyph}</span>
                </button>
              `;
            }).join("")}
          </div>
        </div>
      `).join("");
    }

    function renderDeployRoster() {
      if (flow !== "deploy") return;
      deployRosterEl.innerHTML = "";
      for (const u of getAllAllies(battle)) {
        const isSel = u.id === selectedUnitId;
        const btn = document.createElement("button");
        btn.type = "button";
        btn.setAttribute("aria-label", `${u.name} ${u.placed ? "배치됨" : "미배치"}`);
        btn.className = `tac-btn tac-chamfer relative w-[38px] h-11 sm:w-12 sm:h-[52px] p-0.5 border overflow-hidden cursor-pointer shrink-0 ${
          isSel ? "border-[#f2c94c] bg-[#f2c94c]/25 shadow-[0_0_12px_rgba(242,201,76,0.45)]"
            : u.placed ? "border-[#10b981]/70 bg-[#0d1d1a]"
            : "border-amber-400/60 bg-[#1e1810]"
        }`;
        btn.innerHTML = `
          <img src="${ASSETS.portraits[u.portraitKey]}" alt="" class="w-full h-full object-cover object-top" />
          <span class="absolute inset-x-0 bottom-0 bg-black/75 text-[9px] sm:text-[10px] font-bold text-center text-white leading-tight py-0.5 truncate">${u.name}</span>
          ${u.placed ? `<span class="absolute top-0.5 right-0.5 w-3.5 h-3.5 sm:w-4 sm:h-4 flex items-center justify-center bg-[#10b981] text-[#04120c] text-[9px] sm:text-[10px] font-black tac-chamfer">✓</span>` : `<span class="absolute top-0.5 right-0.5 w-2 h-2 rounded-full bg-amber-400"></span>`}
        `;
        btn.addEventListener("click", () => {
          sfx.unlock(); haptic(8);
          deployEditMode = "place";
          sfx.playTick(680, 0.04, 0.04);
          selectDeployUnit(u.id, u.placed);
        });
        deployRosterEl.appendChild(btn);
      }
    }

    // ---- v8 Character-Centered 6-Petal Hexagonal Radial Menu (Hover-Bloom + Spin-Morph Sub-Rings) ----
    function getRootPetalIconSvg(kind) {
      if (kind === "attack") return `<svg class="w-3.5 h-3.5 shrink-0" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M15 3l2 2-9.5 9.5L4 16l1.5-3.5L15 3z"/></svg>`;
      if (kind === "skills") return `<svg class="w-3.5 h-3.5 shrink-0" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M10 2l2.2 5.8L18 10l-5.8 2.2L10 18l-2.2-5.8L2 10l5.8-2.2z"/></svg>`;
      if (kind === "tools") return `<svg class="w-3.5 h-3.5 shrink-0" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.9" aria-hidden="true"><circle cx="10" cy="11.5" r="5"/><path d="M10 6.5V3.5M10 3.5l2.5-1.5"/></svg>`;
      if (kind === "wait") return `<svg class="w-3.5 h-3.5 shrink-0" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.9" aria-hidden="true"><path d="M10 3l3 3-3 3M10 17l-3-3 3-3M3 10l3-3v6zM17 10l-3-3v6z"/></svg>`;
      if (kind === "potions") return `<svg class="w-3.5 h-3.5 shrink-0" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.9" aria-hidden="true"><path d="M8 3h4v3l3 4.5a4 4 0 0 1-3.3 6.2H8.3A4 4 0 0 1 5 10.5L8 6V3z"/></svg>`;
      return `<svg class="w-3.5 h-3.5 shrink-0" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.9" aria-hidden="true"><circle cx="10" cy="7" r="3"/><path d="M4.5 16.5c1-3 3-4.5 5.5-4.5s4.5 1.5 5.5 4.5"/></svg>`;
    }

    function getToolIconSvg(tool) {
      if (tool.createSmoke) return `<svg class="w-3.5 h-3.5 shrink-0" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M5.5 14a3.5 3.5 0 0 1 .4-7 4.5 4.5 0 0 1 8.4 1.2A3 3 0 0 1 15 14H5.5z"/></svg>`;
      if (tool.applyBurn) return `<svg class="w-3.5 h-3.5 shrink-0" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.9" aria-hidden="true"><path d="M10.5 2.5c2 2.5 4.5 4.5 4.5 8a5 5 0 1 1-10 0c0-2.1 1.1-3.9 2.3-5.2.3 1.5 1.2 2.2 1.8 2.2.2-2.2 1-3.8 1.4-5z"/></svg>`;
      return `<svg class="w-3.5 h-3.5 shrink-0" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><rect x="6" y="2.5" width="8" height="15" rx="1"/><path d="M10 5.5v9M7.5 9h5"/></svg>`;
    }

    function renderHexRadialMenu() {
      const u = getActiveUnit();
      const visible = flow === "player" && hexMenu.open && u && u.team === "ally" && u.placed;
      hexRadialMenu.classList.toggle("hex-hidden", !visible);
      if (!visible) return;

      hexRadialMenu.dataset.ring = hexMenu.ring;
      hexPetalsLayer.innerHTML = "";

      const isCompact = view.w <= 520 || view.h <= 500;
      const boxSize = isCompact ? 196 : 224;
      const center = boxSize / 2;
      const rootRadius = isCompact ? 71 : 82;
      const subRadius = isCompact ? 72 : 84;

      if (hexMenu.ring === "root") {
        hexHubIcon.textContent = "✦";
        hexHubLabel.textContent = "닫기";
        hexCenterHub.setAttribute("aria-label", "메뉴 닫기");

        const basic = u.skills[0];
        const canBasic = Boolean(basic && canUseSkill(u, basic) && directAttackTargets.length > 0);
        const ult = u.skills[u.skills.length - 1];
        const ultReady = Boolean(ult && canUseSkill(u, ult));
        const hasAnyPotion = POTION_ITEMS.some((it) => (battle.items[it.id] || 0) > 0 && (u.ap || 0) >= it.apCost);
        const hasAnyTool = TOOL_ITEMS.some((it) => (battle.items[it.id] || 0) > 0 && (u.ap || 0) >= it.apCost);
        const { ctBonus } = computeTurnEndCTRefund(u);

        const slots = [
          {
            id: "hex-btn-attack", angle: -90, label: "공격", sub: basic ? `${basic.apCost}AP` : "",
            accent: "#f43f5e", icon: getSkillIconHtml(basic, getRootPetalIconSvg("attack")), disabled: !canBasic,
            onClick: () => { if (canBasic) { sfx.playTick(720, 0.04, 0.05); haptic(10); enterActionTargeting(basic); } },
          },
          {
            id: "hex-btn-skills", angle: -30, label: ultReady ? "★기술" : "기술", sub: ultReady ? "초필살!" : `${u.sp}%`,
            accent: ultReady ? "#f2c94c" : "#38bdf8", icon: getSkillIconHtml(ultReady ? ult : null, getRootPetalIconSvg("skills")), disabled: false, glow: ultReady,
            onClick: () => { sfx.playTick(680, 0.04, 0.05); haptic(8); switchHexRing("skills"); },
          },
          {
            id: "hex-btn-tools", angle: 30, label: "도구", sub: hasAnyTool ? "전술" : "없음",
            accent: "#f59e0b", icon: getRootPetalIconSvg("tools"), disabled: false,
            onClick: () => { sfx.playTick(660, 0.04, 0.045); haptic(8); switchHexRing("tools"); },
          },
          {
            id: "hex-btn-wait", angle: 90, label: "대기", sub: `+${ctBonus}CT`,
            accent: "#94a3b8", icon: getRootPetalIconSvg("wait"), disabled: false,
            onEnter: () => { if (flow === "player") { previewWaitCT = true; renderCTBRibbon(); } },
            onLeave: () => { if (uiMode !== "facing") { previewWaitCT = false; renderCTBRibbon(); } },
            onClick: () => { sfx.playTick(560, 0.04, 0.045); haptic(8); enterFacingSelection(); },
          },
          {
            id: "hex-btn-potions", angle: 150, label: "물약", sub: hasAnyPotion ? "회복" : "없음",
            accent: "#10b981", icon: getRootPetalIconSvg("potions"), disabled: false,
            onClick: () => { sfx.playTick(660, 0.04, 0.045); haptic(8); switchHexRing("potions"); },
          },
          {
            id: "hex-btn-info", angle: -150, label: "정보", sub: inspectedUnitId === u.id ? "열림" : "상세",
            accent: "#a5b4fc", icon: getRootPetalIconSvg("info"), disabled: false,
            onClick: () => {
              sfx.playTick(620, 0.04, 0.04); haptic(8);
              if (inspectedUnitId === u.id) closeInspectSheet();
              else openInspectSheet(u.id, false);
            },
          },
        ];

        for (const s of slots) {
          const rad = (s.angle * Math.PI) / 180;
          const x = center + Math.cos(rad) * rootRadius;
          const y = center + Math.sin(rad) * rootRadius;
          const btn = document.createElement("button");
          btn.type = "button";
          btn.id = s.id;
          btn.setAttribute("role", "menuitem");
          btn.disabled = Boolean(s.disabled);
          btn.className = `hex-petal${s.glow ? " hex-petal-glow" : ""}`;
          btn.style.left = `${x.toFixed(1)}px`;
          btn.style.top = `${y.toFixed(1)}px`;
          btn.style.setProperty("--petal-accent", s.accent);
          btn.innerHTML = `
            <span class="flex items-center gap-1 text-[11px] font-extrabold leading-none whitespace-nowrap" style="color:${s.glow ? "#fde047" : "#f8fafc"}">
              <span style="color:${s.accent}">${s.icon}</span>
              <span>${s.label}</span>
            </span>
            <span class="font-mono text-[9px] font-bold leading-none tabular-nums" style="color:${s.glow ? "#fde047" : "#94a3b8"}">${s.sub}</span>
          `;
          if (s.onEnter) btn.addEventListener("pointerenter", s.onEnter);
          if (s.onLeave) btn.addEventListener("pointerleave", s.onLeave);
          btn.addEventListener("click", (e) => {
            e.stopPropagation(); sfx.unlock();
            if (!btn.disabled) s.onClick();
          });
          hexPetalsLayer.appendChild(btn);
        }
      } else {
        hexHubIcon.textContent = "↩";
        hexHubLabel.textContent = "상위";
        hexCenterHub.setAttribute("aria-label", "상위 6각 메뉴로 돌아가기");

        let entries = [];
        if (hexMenu.ring === "skills") {
          // Includes ALL tactical skills AND the character's ★Ultimate!
          entries = u.skills.slice(1).map((sk) => {
            const usable = canUseSkill(u, sk);
            const alreadyUsed = (u.usedSkillsThisTurn || []).includes(sk.id);
            const aff = AFFINITY_DEFS[sk.affinity || "slash"] || AFFINITY_DEFS.slash;
            const shortLabel = sk.isUltimate ? `★${sk.name.replace(/^[^·]+·\s*/, "").slice(0, 5)}` : sk.name.slice(0, 6);
            const subText = sk.isUltimate
              ? (u.sp >= (sk.spCost || 100) ? `${sk.apCost}AP` : `SP ${u.sp}%`)
              : (alreadyUsed ? "완료" : `${sk.apCost}AP`);
            return {
              id: `hex-skill-${sk.id}`,
              label: shortLabel,
              sub: subText,
              accent: sk.isUltimate ? "#f2c94c" : aff.color,
              icon: getSkillIconHtml(sk, getSkillShapeSvg(sk)),
              disabled: !usable,
              isUlt: Boolean(sk.isUltimate),
              ultFillPct: sk.isUltimate ? Math.min(100, u.sp) : 0,
              onClick: () => { sfx.playTick(sk.isUltimate ? 820 : 720, 0.045, 0.055); haptic(sk.isUltimate ? 14 : 10); enterActionTargeting(sk); },
            };
          });
        } else if (hexMenu.ring === "potions") {
          entries = POTION_ITEMS.map((it) => {
            const qty = battle.items[it.id] || 0;
            const usable = qty > 0 && (u.ap || 0) >= it.apCost;
            return {
              id: `hex-potion-${it.id}`,
              label: it.shortName || it.name,
              sub: `×${qty} · ${it.apCost}AP`,
              accent: "#10b981",
              icon: getRootPetalIconSvg("potions"),
              disabled: !usable,
              onClick: () => { sfx.playTick(700, 0.045, 0.05); haptic(10); enterActionTargeting(it); },
            };
          });
        } else if (hexMenu.ring === "tools") {
          entries = TOOL_ITEMS.map((it) => {
            const qty = battle.items[it.id] || 0;
            const usable = qty > 0 && (u.ap || 0) >= it.apCost;
            const accent = it.createSmoke ? "#94a3b8" : it.applyBurn ? "#f97316" : "#a855f7";
            return {
              id: `hex-tool-${it.id}`,
              label: it.shortName || it.name,
              sub: `×${qty} · ${it.apCost}AP`,
              accent,
              icon: getToolIconSvg(it),
              disabled: !usable,
              onClick: () => { sfx.playTick(700, 0.045, 0.05); haptic(10); enterActionTargeting(it); },
            };
          });
        }

        const angles = entries.length === 4 ? [-135, -45, 45, 135]
          : entries.length === 3 ? [-90, 30, 150]
          : entries.map((_, i) => -90 + (360 / Math.max(1, entries.length)) * i);

        entries.forEach((entry, i) => {
          const rad = (angles[i] * Math.PI) / 180;
          const x = center + Math.cos(rad) * subRadius;
          const y = center + Math.sin(rad) * subRadius;
          const btn = document.createElement("button");
          btn.type = "button";
          btn.id = entry.id;
          btn.setAttribute("role", "menuitem");
          btn.disabled = Boolean(entry.disabled);
          btn.className = `hex-petal hex-petal-wide${entry.isUlt ? " hex-petal-ult" : ""}`;
          btn.style.left = `${x.toFixed(1)}px`;
          btn.style.top = `${y.toFixed(1)}px`;
          btn.style.setProperty("--petal-accent", entry.accent);
          const fillBar = entry.isUlt
            ? `<span class="absolute inset-y-0 left-0 bg-[#f2c94c]/25 pointer-events-none" style="width:${entry.ultFillPct}%"></span>`
            : "";
          btn.innerHTML = `
            ${fillBar}
            <span class="relative flex items-center gap-1 text-[11px] font-extrabold leading-none whitespace-nowrap" style="color:${entry.isUlt ? "#fde047" : "#f8fafc"}">
              <span class="shrink-0" style="color:${entry.accent}">${entry.icon}</span>
              <span>${entry.label}</span>
            </span>
            <span class="relative font-mono text-[9px] font-bold leading-none tabular-nums mt-0.5" style="color:${entry.isUlt ? "#fde047" : "#7dd3fc"}">${entry.sub}</span>
          `;
          btn.addEventListener("click", (e) => {
            e.stopPropagation(); sfx.unlock();
            if (!btn.disabled) entry.onClick();
          });
          hexPetalsLayer.appendChild(btn);
        });
      }

      lastCmdPosKey = "";
      positionFloatingOverlays();
    }

    function positionFloatingOverlays() {
      const u = getActiveUnit();
      if (flow === "player" && hexMenu.open && u && u.placed && !hexRadialMenu.classList.contains("hex-hidden")) {
        const sc = isoToScreen(u.gx, u.gy, ELEV[u.gy][u.gx]);
        const isCompact = view.w <= 520 || view.h <= 500;
        const half = isCompact ? 104 : 118;
        const topSafe = isCompact ? 56 : 98;
        const bottomSafe = inspectedUnitId ? Math.max(166, Math.round(view.h * 0.22)) : (isCompact ? 46 : 74);
        const pos = clampRadialMenuCenter(sc.x, sc.y - 26 * cam.zoom, half, half, view.w, view.h, 8, topSafe, bottomSafe);
        const key = `${pos.x},${pos.y},${isCompact ? 1 : 0}`;
        if (key !== lastCmdPosKey) {
          lastCmdPosKey = key;
          hexRadialMenu.style.left = `${pos.x}px`;
          hexRadialMenu.style.top = `${pos.y}px`;
        }
      }

      if (flow === "deploy" && deployEditMode === "place" && u && u.team === "ally" && u.placed) {
        deployUnitTools.classList.remove("cmd-hidden");
        const sc = isoToScreen(u.gx, u.gy, ELEV[u.gy][u.gx]);
        const pos = clampFloatingMenuPos(sc.x, sc.y - 26, 92, 44, view.w, view.h, 10, 52, 98);
        const key = `${pos.x},${pos.y}`;
        if (key !== lastDeployToolPosKey) {
          lastDeployToolPosKey = key;
          deployUnitTools.style.left = `${pos.x}px`;
          deployUnitTools.style.top = `${pos.y}px`;
        }
      } else {
        deployUnitTools.classList.add("cmd-hidden");
      }
    }

    // ---- v8 Ultra-Minimal Non-Numeric Clash Forecast Card (Visual HP Bar + Tactical Context Tags ONLY!) ----
    function appendForecastChips(modsList) {
      const seen = new Set();
      const cmap = {
        good: "border-emerald-500/55 text-emerald-300",
        bad: "border-rose-500/55 text-rose-300",
        crit: "border-amber-400/75 text-amber-200 font-bold",
        buff: "border-cyan-500/55 text-cyan-200",
        info: "border-slate-600 text-slate-300",
      };
      for (const m of modsList) {
        // Strip any stray numeric digits defensively so forecast card stays 100% pure non-numeric tactical context!
        const clean = String(m.label || "").replace(/\s*\([^)]*\)/g, "").replace(/[0-9%+\-]+/g, "").replace(/\s+/g, " ").trim();
        if (!clean || seen.has(clean)) continue;
        seen.add(clean);
        if (seen.size > 6) break;
        const chip = document.createElement("span");
        chip.className = `px-1.5 py-0.5 bg-black/55 border text-[10px] leading-none ${cmap[m.kind] || cmap.info}`;
        chip.textContent = clean;
        fcMods.appendChild(chip);
      }
    }

    function updateForecast() {
      const u = getActiveUnit();
      const previewTile = pendingTarget || hoverTile;
      let action = null;
      if (flow === "player" && u && u.team === "ally" && previewTile) {
        if (uiMode === "target") {
          const act = getSelectedAction();
          if (act && skillTargetTiles.some((t) => t.gx === previewTile.gx && t.gy === previewTile.gy)) action = act;
        } else if ((uiMode === "move" || uiMode === "menu") && directAttackTargets.some((e) => e.gx === previewTile.gx && e.gy === previewTile.gy)) {
          action = u.skills[0];
        }
      }

      if (!action) {
        forecastCard.classList.add("clash-hidden", "pointer-events-none");
        forecastCard.classList.remove("pointer-events-auto");
        fcConfirmRow.classList.add("hidden");
        return;
      }

      const summary = computeAoEForecastSummary(u, action, previewTile.gx, previewTile.gy, battle);
      if (!summary) {
        forecastCard.classList.add("clash-hidden", "pointer-events-none");
        forecastCard.classList.remove("pointer-events-auto");
        fcConfirmRow.classList.add("hidden");
        return;
      }

      const isLocked = Boolean(pendingTarget);
      forecastCard.classList.remove("clash-hidden");
      forecastCard.classList.toggle("pointer-events-auto", isLocked);
      forecastCard.classList.toggle("pointer-events-none", !isLocked);
      fcConfirmRow.classList.toggle("hidden", !isLocked);
      if (isLocked) {
        btnFcConfirm.textContent = action.isUltimate ? "★ 발동" : (["heal", "buff", "aegis", "item"].includes(action.type) || action.createSmoke) ? "사용" : "공격";
      }

      if (fcSkillIcon) {
        const skIcon = PACK_SKILL_ICONS[action.id];
        if (skIcon) {
          fcSkillIcon.src = skIcon;
          fcSkillIcon.classList.remove("hidden");
        } else {
          fcSkillIcon.classList.add("hidden");
        }
      }
      fcSkillName.textContent = action.name;
      const aff = AFFINITY_DEFS[action.affinity || "slash"];
      if (aff) {
        fcAffinityBadge.classList.remove("hidden");
        fcAffinityBadge.textContent = aff.label;
        fcAffinityBadge.style.borderColor = `${aff.color}99`;
        fcAffinityBadge.style.color = aff.color;
      } else {
        fcAffinityBadge.classList.add("hidden");
      }
      fcMods.innerHTML = "";

      if (summary.kind === "single") {
        const target = summary.target, prev = summary.preview;
        const tArm = ARMOR_DEFS[target.armor];
        fcTargetName.textContent = target.name;
        if (tArm) {
          fcTargetArmor.classList.remove("hidden");
          fcTargetArmor.textContent = tArm.label;
          fcTargetArmor.style.color = tArm.color;
        } else fcTargetArmor.classList.add("hidden");

        fcKillBadge.classList.toggle("hidden", prev.isHeal || !prev.willKill);
        fcHpWrap.classList.remove("hidden");
        if (prev.isHeal) {
          fcHpCurrent.style.width = `${(prev.afterHp / target.maxHp) * 100}%`;
          fcHpCurrent.style.backgroundColor = "#38bdf8";
          fcHpAfter.style.width = `${(target.hp / target.maxHp) * 100}%`;
          fcHpAfter.style.backgroundColor = "#10b981";
        } else {
          fcHpCurrent.style.width = `${(target.hp / target.maxHp) * 100}%`;
          fcHpCurrent.style.backgroundColor = "#f43f5e";
          fcHpAfter.style.width = `${(prev.afterHp / target.maxHp) * 100}%`;
          fcHpAfter.style.backgroundColor = "#10b981";
        }
        appendForecastChips(prev.mods);
      } else {
        fcTargetArmor.classList.add("hidden");
        const isSupport = ["buff", "heal", "aegis", "item"].includes(action.type) || Boolean(summary.isSmoke);
        if (summary.isSmoke) {
          fcTargetName.textContent = "연막 지대";
          fcKillBadge.classList.add("hidden");
          fcHpWrap.classList.add("hidden");
          appendForecastChips(summary.primaryPreview ? summary.primaryPreview.mods : [{ label: "연막 전개", kind: "buff" }]);
        } else if (isSupport) {
          fcTargetName.textContent = summary.allyTargets.length > 0 ? "아군 진형" : "범위 보조";
          fcKillBadge.classList.add("hidden");
          fcHpWrap.classList.add("hidden");
          const sMods = [];
          if (action.applyGuard) sMods.push({ label: "철벽", kind: "buff" });
          if (action.applyCalm) sMods.push({ label: "냉정", kind: "buff" });
          if (action.applyArmorBreak) sMods.push({ label: "적 파갑", kind: "crit" });
          if (action.applySlow) sMods.push({ label: "적 둔화", kind: "info" });
          appendForecastChips(sMods);
        } else {
          const enemies = summary.enemyTargets;
          fcTargetName.textContent = enemies.length === 1 ? enemies[0].name : enemies.length > 1 ? `${enemies[0].name} 외` : "범위 지정";
          fcKillBadge.textContent = "격파";
          fcKillBadge.classList.toggle("hidden", summary.killCount === 0);

          if (summary.primaryTarget && summary.primaryPreview && enemies.length === 1) {
            const pt = summary.primaryTarget, pp = summary.primaryPreview;
            fcHpWrap.classList.remove("hidden");
            fcHpCurrent.style.width = `${(pt.hp / pt.maxHp) * 100}%`;
            fcHpCurrent.style.backgroundColor = "#f43f5e";
            fcHpAfter.style.width = `${(pp.afterHp / pt.maxHp) * 100}%`;
            fcHpAfter.style.backgroundColor = "#10b981";
          } else {
            fcHpWrap.classList.add("hidden");
          }

          if (summary.primaryPreview) {
            appendForecastChips(summary.primaryPreview.mods);
          } else {
            const fallbackMods = [];
            if (action.applyArmorBreak) fallbackMods.push({ label: "파갑", kind: "info" });
            if (action.applyBurn) fallbackMods.push({ label: "화상", kind: "crit" });
            if (action.applySlow) fallbackMods.push({ label: "둔화", kind: "info" });
            if (action.applyIllusion) fallbackMods.push({ label: "환각", kind: "info" });
            appendForecastChips(fallbackMods);
          }
        }
      }
    }

    function updateHUD() {
      const placedCount = getLivingUnits(battle, "ally").length;
      const aliveEnemies = getLivingUnits(battle, "enemy").length;
      const isDeployPhase = battle.phase === "deploy";
      const marching = (flow === "player" || flow === "anim") && !isAnySquadAlerted(battle);

      hudTurn.textContent = isDeployPhase ? "배치" : `T${battle.turn}`;
      hudCounts.textContent = isDeployPhase ? `${placedCount}/5` : `${placedCount} · ${aliveEnemies}`;
      hudPhaseDot.style.background = (flow === "enemy" || flow === "intercept") ? "#f43f5e" : isDeployPhase ? "#38bdf8" : (marching ? "#10b981" : "#f2c94c");
      hudMarchPip.classList.toggle("hidden", !marching);

      btnZoc.setAttribute("aria-pressed", showExclusionZones ? "true" : "false");
      btnZoc.className = showExclusionZones
        ? "tac-btn tac-glass tac-chamfer w-9 h-9 sm:w-10 sm:h-10 flex items-center justify-center text-[#38bdf8] border-[#38bdf8]/70 cursor-pointer"
        : "tac-btn tac-glass tac-chamfer w-9 h-9 sm:w-10 sm:h-10 flex items-center justify-center text-slate-500 cursor-pointer";
      btnSpeed.textContent = `${speedMult}×`;

      btnDiffStd.className = `tac-btn tac-chamfer px-2.5 py-1.5 cursor-pointer ${difficulty === "standard" ? "font-bold bg-[#f2c94c]/20 border border-[#f2c94c]/70 text-[#f2c94c]" : "font-semibold bg-slate-900/80 border border-slate-700 text-slate-300"}`;
      btnDiffTac.className = `tac-btn tac-chamfer px-2.5 py-1.5 cursor-pointer ${difficulty === "tactical" ? "font-bold bg-rose-950/80 border border-rose-500/80 text-rose-200" : "font-semibold bg-slate-900/80 border border-slate-700 text-slate-300"}`;
      btnBgm.textContent = sfx.bgmMuted ? "BGM OFF" : "BGM ON";
      btnAudio.textContent = sfx.sfxMuted ? "SFX OFF" : "SFX ON";

      const showEndTurn = flow === "player" || flow === "intercept" || flow === "anim" || flow === "enemy";
      btnEndTurn.classList.toggle("hidden", !showEndTurn);
      btnEndTurn.disabled = flow !== "player";

      deployTray.classList.toggle("hidden", flow !== "deploy");
      bottomRightHud.classList.toggle("deploy-mobile-lift", flow === "deploy" && deployEditMode !== "zone");
      bottomRightHud.classList.toggle("deploy-mobile-lift-high", flow === "deploy" && deployEditMode === "zone");
      if (flow === "deploy") {
        const isZone = deployEditMode === "zone";
        zoneBrushStrip.classList.toggle("hidden", !isZone);
        btnToggleBrush.setAttribute("aria-pressed", isZone ? "true" : "false");
        btnToggleBrush.className = isZone
          ? "tac-btn tac-chamfer w-9 h-10 sm:w-10 sm:h-10 flex items-center justify-center bg-[#f2c94c]/25 border border-[#f2c94c] text-[#fde047] cursor-pointer shrink-0"
          : "tac-btn tac-chamfer w-9 h-10 sm:w-10 sm:h-10 flex items-center justify-center bg-slate-900/85 border border-slate-600/80 text-slate-200 cursor-pointer shrink-0";

        const setBrush = (el, active, cls) => {
          el.className = active
            ? `tac-btn tac-chamfer px-2.5 py-1 text-xs font-bold border cursor-pointer ${cls}`
            : "tac-btn tac-chamfer px-2.5 py-1 text-xs font-bold bg-slate-900/80 border border-slate-700 text-slate-300 cursor-pointer";
        };
        setBrush(btnBrushAdd, zoneBrushAction === "add", "bg-[#f2c94c]/25 border-[#f2c94c] text-[#fde047]");
        setBrush(btnBrushErase, zoneBrushAction === "erase", "bg-rose-950/90 border-rose-500 text-rose-200");
        setBrush(btnBrushPan, zoneBrushAction === "pan", "bg-sky-950/90 border-[#38bdf8] text-[#7dd3fc]");

        document.querySelectorAll("[data-zone]").forEach((btn) => {
          const active = btn.dataset.zone === battle.zonePreset;
          btn.className = active
            ? "tac-btn tac-chamfer px-2.5 py-1 text-xs font-bold bg-[#f2c94c]/20 border border-[#f2c94c]/70 text-[#f2c94c] cursor-pointer"
            : "tac-btn tac-chamfer px-2.5 py-1 text-xs font-bold bg-slate-900/80 border border-slate-700 text-slate-200 cursor-pointer";
        });

        btnStartBattle.disabled = placedCount < 5;
        startBattleLabel.textContent = placedCount >= 5 ? "출진" : `출진 ${placedCount}/5`;
      }

      const showCancelChip = flow === "player" && ((uiMode === "target" && !pendingTarget) || uiMode === "facing");
      targetCancelBar.classList.toggle("hidden", !showCancelChip);
      if (showCancelChip) {
        const act = getSelectedAction();
        cancelActionLabel.textContent = uiMode === "facing" ? "방향" : (act ? act.name : "조준");
      }

      renderInterceptBar();
      renderMinimapSquadPips();
      renderCTBRibbon();
      renderDeployRoster();
      renderActiveActorChip();
      renderCharInfoSheet();
      renderHexRadialMenu();
      positionFloatingOverlays();
      updateForecast();
      updateCanvasCursor();
    }

    // ---- Animation & Combat Choreography ----
    function enqueue(task) { animQueue.push(task); }
    function spawnWalkDust(gx, gy) {
      const w = worldIso(gx, gy, ELEV[Math.round(gy)][Math.round(gx)]);
      vfx.push({ kind: "dust", wx: w.x, wy: w.y + 2, age: 0, life: 0.28 });
    }
    function enqueueWalk(unit, path) {
      if (!path || path.length === 0) return;
      const isAllyWalk = unit.team === "ally";
      for (let idx = 0; idx < path.length; idx++) {
        const step = path[idx];
        const isFirst = idx === 0;
        const isLast = idx === path.length - 1;
        let init = false, sx = 0, sy = 0;
        enqueue({
          dur: unit.team === "enemy" ? 0.10 : 0.13,
          elapsed: 0,
          step(dt, t, task) {
            const v = ensureUnitVis(unit);
            if (!init) {
              init = true; sx = unit.gx; sy = unit.gy;
              if (isAllyWalk && isFirst) { isWalkingAnim = true; updateCanvasCursor(); }
              unit.facing = getFacingFromDelta(step.gx - sx, step.gy - sy);
              sfx.playStep(); spawnWalkDust(sx, sy);
            }
            const p = Math.min(1, task.elapsed / task.dur);
            v.rgx = sx + (step.gx - sx) * p; v.rgy = sy + (step.gy - sy) * p;
            v.offsetY = reducedMotion ? 0 : -Math.abs(Math.sin(p * Math.PI)) * 8;
            if (p >= 1) {
              unit.gx = step.gx; unit.gy = step.gy; v.rgx = step.gx; v.rgy = step.gy; v.offsetY = 0;
              if (isAllyWalk && isLast) { isWalkingAnim = false; updateCanvasCursor(); }
            }
          },
        });
      }
    }
    function enqueueCutin(caster, skill) {
      let shown = false, exiting = false;
      enqueue({
        dur: reducedMotion ? 0.65 : 1.15, elapsed: 0,
        step(dt, t, task) {
          if (!shown) {
            shown = true; sfx.playUltimateDrop();
            const fallbackPortrait = ASSETS.portraits[caster.portraitKey] || "";
            const cutinSrc = caster.id === "hero" ? ASSETS.cutins.hero : (PACK_CUTINS[caster.id] || fallbackPortrait);
            cutinImg.onerror = () => { cutinImg.onerror = null; if (fallbackPortrait) cutinImg.src = fallbackPortrait; };
            cutinImg.src = cutinSrc;
            cutinSpeaker.textContent = caster.name; cutinSkill.textContent = `★ ${skill.name}`;
            cutinLine.textContent = `"${skill.cutinLine || ""}"`;
            cutinOverlay.classList.remove("hidden");
            requestAnimationFrame(() => cutinBanner.classList.add("active"));
          }
          if (!exiting && task.elapsed >= task.dur - 0.22) { exiting = true; cutinBanner.classList.remove("active"); }
          if (task.elapsed >= task.dur) { cutinBanner.classList.remove("active"); cutinOverlay.classList.add("hidden"); }
        },
      });
    }
    function spawnSlashVFX(gx, gy, color = "#fde68a", angle = -0.6, radius = 56) {
      const w = worldIso(gx, gy, ELEV[gy][gx]);
      vfx.push({ kind: "slash", wx: w.x, wy: w.y - 30, color, angle, radius, age: 0, life: 0.25 });
    }
    function spawnArrowVFX(fromUnit, tx, ty, color = "#fde68a") {
      const a = worldIso(fromUnit.gx, fromUnit.gy, ELEV[fromUnit.gy][fromUnit.gx]);
      const b = worldIso(tx, ty, ELEV[ty][tx]);
      vfx.push({ kind: "arrow", wx1: a.x, wy1: a.y - 36, wx2: b.x, wy2: b.y - 28, color, age: 0, life: 0.22 });
    }
    function spawnIceVFX(gx, gy, color = "#38bdf8") {
      const w = worldIso(gx, gy, ELEV[gy][gx]);
      vfx.push({ kind: "ice", wx: w.x, wy: w.y - 24, color, age: 0, life: 0.36 });
    }
    function spawnHealVFX(gx, gy, color = "#4ade80") {
      const w = worldIso(gx, gy, ELEV[gy][gx]);
      vfx.push({ kind: "heal", wx: w.x, wy: w.y - 10, color, age: 0, life: 0.46 });
    }
    function spawnLinkBeam(fromUnit, toUnit) {
      const a = worldIso(fromUnit.gx, fromUnit.gy, ELEV[fromUnit.gy][fromUnit.gx]);
      const b = worldIso(toUnit.gx, toUnit.gy, ELEV[toUnit.gy][toUnit.gx]);
      vfx.push({ kind: "beam", wx1: a.x, wy1: a.y - 32, wx2: b.x, wy2: b.y - 32, age: 0, life: 0.32 });
    }
    function spawnShockwaveVFX(tiles) {
      for (const t of tiles) {
        const w = worldIso(t.gx, t.gy, ELEV[t.gy][t.gx]);
        vfx.push({ kind: "shock", wx: w.x, wy: w.y, age: 0, life: 0.44 });
      }
    }
    function spawnSmokeVFX(tiles) {
      for (const t of tiles) {
        const w = worldIso(t.gx, t.gy, ELEV[t.gy][t.gx]);
        vfx.push({ kind: "smoke", wx: w.x, wy: w.y - 8, age: 0, life: 0.56 });
      }
    }

    function showMoraleRallyPopups(affected) {
      for (const item of affected) {
        if (item.kind === "rally") {
          addPopup(item.unit.gx, item.unit.gy, `사기 +${item.delta}`, "#34d399", false, 14, -92);
        } else if (item.kind === "shock") {
          addPopup(item.unit.gx, item.unit.gy, `동요 ${item.delta}`, "#c084fc", false, -14, -92);
        }
      }
    }

    function handleSquadTransitions() {
      const cleared = checkSquadClears(battle);
      for (const sq of cleared) {
        sfx.playHeal();
        showBanner(`${sq.name} 격파`, "HP +25% · AP +30", 1.1);
        for (const a of getLivingUnits(battle, "ally")) {
          spawnHealVFX(a.gx, a.gy, "#4ade80");
          addPopup(a.gx, a.gy, "재정비", "#4ade80", false, 0, -78);
        }
      }
      const alerted = checkSquadAlerts(battle);
      if (alerted.length > 0) {
        sfx.playAlertHorn();
        for (const sq of alerted) {
          addPopup(sq.cx, sq.cy, `${sq.name}!`, sq.color, true, 0, -68);
        }
        showBanner(alerted[0].name, "교전 돌입", 0.95);
        focusCameraOnTile(alerted[0].cx, alerted[0].cy, false);
      }
    }

    function applyBossChargeDamage(boss, dmg) {
      if (!boss.isBoss || !battle.telegraph || battle.telegraph.casterId !== boss.id || boss.hp <= 0) return;
      battle.telegraph.chargeHp = Math.max(0, battle.telegraph.chargeHp - dmg);
      if (battle.telegraph.chargeHp <= 0) {
        battle.telegraph = null; boss.brokenTurns = 1; battle.stats.breaks++;
        sfx.playBreak(); triggerShake(7.5, 0.22); hitStopTimer = 0.07;
        addPopup(boss.gx, boss.gy, "⚡ BREAK!", "#38bdf8", true, 0, -86);
      }
    }

    // ---- Unified v8 Action / Skill / Potion / Tool Execution (Symmetric for Allies & Enemies!) ----
    function executeAction(caster, action, tx, ty, onComplete = null) {
      flow = "anim"; uiMode = "move"; facingHoverDir = null; previewWaitCT = false;
      clearHexTimers(); hexMenu.open = false; hexMenu.pinned = false; hexMenu.ring = "root";
      clearSwapWindow(battle);
      selectedSkillId = null; selectedItemId = null; reachableTiles = []; directAttackTargets = []; skillTargetTiles = []; hoverTile = null; pendingTarget = null;
      haptic(action.isUltimate ? 28 : 16);

      // Lock pre-action movement anchor (Hit-and-Run still allowed with remaining MV!)
      lockPreActionMoveAnchor(caster);
      const apCost = action.apCost || 0;
      caster.ap = Math.max(0, (caster.ap || 0) - apCost);
      caster.turnApSpent = (caster.turnApSpent || 0) + apCost;
      caster.sp = Math.max(0, (caster.sp || 0) - (action.spCost || 0));
      caster.actionsTakenThisTurn = (caster.actionsTakenThisTurn || 0) + 1;
      if (action.type === "item" || action.type === "tool") {
        battle.items[action.id] = Math.max(0, (battle.items[action.id] || 0) - 1);
      } else {
        caster.usedSkillsThisTurn = caster.usedSkillsThisTurn || [];
        caster.usedSkillsThisTurn.push(action.id);
      }

      if (caster.gx !== tx || caster.gy !== ty) caster.facing = getFacingFromDelta(tx - caster.gx, ty - caster.gy);
      updateHUD();

      const aoeTiles = getAoETiles(caster, action, tx, ty);
      const allyTargets = [], enemyTargets = [];
      for (const t of aoeTiles) {
        const u = getUnitAt(battle, t.gx, t.gy);
        if (!u) continue;
        if (u.team === caster.team) allyTargets.push(u); else enemyTargets.push(u);
      }

      if (action.isUltimate) enqueueCutin(caster, action);

      enqueue({
        dur: 0.08, elapsed: 0,
        step(dt, t, task) {
          const v = ensureUnitVis(caster), p = Math.min(1, task.elapsed / task.dur);
          v.scaleY = reducedMotion ? 1 : 1 - Math.sin(p * Math.PI) * 0.08;
          v.scaleX = reducedMotion ? 1 : 1 + Math.sin(p * Math.PI) * 0.06;
        },
      });

      const isSupportOnly = action.type === "heal" || action.type === "buff" || action.type === "item" || Boolean(action.createSmoke);
      const totalHits = action.hits || 1;
      const impactDur = action.isUltimate ? 0.85 : totalHits > 1 ? 0.48 : 0.34;
      let hitIndex = 0, impactStarted = false;
      const rolledByTarget = new Map();

      enqueue({
        dur: impactDur, elapsed: 0,
        step(dt, t, task) {
          const v = ensureUnitVis(caster), p = Math.min(1, task.elapsed / task.dur);
          if (!impactStarted) {
            impactStarted = true; v.scaleX = 1; v.scaleY = 1;
            setUnitPose(caster.id, "attack", impactDur + 0.05);
            if (action.isUltimate) dimLevel = 0.52;

            if (action.type === "item") {
              sfx.playHeal();
              for (const tg of allyTargets) {
                if (action.healHp) {
                  tg.hp = Math.min(tg.maxHp, tg.hp + action.healHp);
                  addPopup(tg.gx, tg.gy, `+${action.healHp}`, "#4ade80", false);
                }
                if (action.applyRegen) {
                  tg.regenTurns = Math.max(tg.regenTurns || 0, action.applyRegen);
                  addPopup(tg.gx, tg.gy, "재생!", "#34d399", false, 0, -94);
                }
                if (action.mvGain) {
                  const newMv = Math.min(tg.maxMv + 16, (tg.mv || 0) + action.mvGain);
                  const gained = newMv - (tg.mv || 0);
                  tg.mv = newMv;
                  if (tg.id === caster.id && tg.moveAnchor) tg.moveAnchor.mvAtAnchor += gained;
                  addPopup(tg.gx, tg.gy, `+${action.mvGain} MV`, "#14b8a6", false, 0, -76);
                }
                if (action.spGainTarget) {
                  tg.sp = Math.min(tg.maxSp, (tg.sp || 0) + action.spGainTarget);
                  addPopup(tg.gx, tg.gy, `+${action.spGainTarget} SP`, "#f2c94c", false, 0, -76);
                }
                if (action.condGain) adjustCondition(tg, action.condGain);
                if (action.clearSlow) tg.slowTurns = 0;
                if (action.clearGloom) tg.gloomTurns = 0;
                if (action.clearMental) { tg.illusionTurns = 0; tg.gloomTurns = 0; tg.fearTurns = 0; }
                if (action.applyCalm) { tg.calmTurns = Math.max(tg.calmTurns, action.applyCalm); addPopup(tg.gx, tg.gy, "냉정", "#7dd3fc", false, 0, -94); }
                spawnHealVFX(tg.gx, tg.gy, "#34d399");
              }
            } else if (action.createSmoke) {
              sfx.playMental();
              addSmokeZone(battle, aoeTiles, action.createSmoke, caster.id);
              spawnSmokeVFX(aoeTiles);
              addPopup(tx, ty, "연막 전개", "#cbd5e1", true, 0, -64);
            } else if (isSupportOnly || action.type === "aegis") {
              sfx.playHeal();
              for (const tg of allyTargets) {
                if (action.power > 0) {
                  const hAmt = Math.round(action.power * (caster.atkBuffTurns > 0 ? 1.15 : 1.0));
                  tg.hp = Math.min(tg.maxHp, tg.hp + hAmt);
                  addPopup(tg.gx, tg.gy, `+${hAmt}`, "#4ade80", false);
                }
                if (action.applyAtkBuff) { tg.atkBuffTurns = Math.max(tg.atkBuffTurns, action.applyAtkBuff); addPopup(tg.gx, tg.gy, "강화 +20%", "#67e8f9", false, 0, -76); }
                if (action.applyGuard) { tg.guardTurns = Math.max(tg.guardTurns, action.applyGuard); addPopup(tg.gx, tg.gy, "철벽 -30%", "#38bdf8", false, 0, -76); }
                if (action.applyCalm) { tg.calmTurns = Math.max(tg.calmTurns, action.applyCalm); addPopup(tg.gx, tg.gy, "냉정", "#7dd3fc", false, 0, -92); }
                if (action.condGainAlly) adjustCondition(tg, action.condGainAlly);
                if (action.clearMental) { tg.illusionTurns = 0; tg.gloomTurns = 0; tg.fearTurns = 0; }
                spawnHealVFX(tg.gx, tg.gy, action.applyGuard ? "#38bdf8" : "#4ade80");
              }
              if (action.type === "aegis") {
                for (const eg of enemyTargets) {
                  if (action.applyArmorBreak) eg.armorBreakTurns = Math.max(eg.armorBreakTurns, action.applyArmorBreak);
                  if (action.applySlow) eg.slowTurns = Math.max(eg.slowTurns, action.applySlow);
                  if (action.ctDelay) eg.ct = Math.max(0, (eg.ct || 0) - action.ctDelay);
                  setUnitPose(eg.id, "hit", 0.28); addPopup(eg.gx, eg.gy, "파갑·둔화!", "#fbbf24", false);
                }
              }
            }
          }

          if (!isSupportOnly && action.type !== "aegis") {
            if (action.type !== "ranged" && action.type !== "mag" && action.type !== "mental" && action.type !== "tool") {
              const dW = worldIso(caster.gx + Math.sign(tx - caster.gx || 0) * 0.14, caster.gy + Math.sign(ty - caster.gy || 0) * 0.14, 0);
              const cW = worldIso(caster.gx, caster.gy, 0);
              const lAmt = Math.sin(Math.min(1, p * 2.1) * Math.PI) * (reducedMotion ? 0.25 : 1.0);
              v.lungeX = (dW.x - cW.x) * lAmt * 1.4; v.lungeY = (dW.y - cW.y) * lAmt * 1.4;
            }
            const threshold = (hitIndex / totalHits) * 0.68 + 0.06;
            if (hitIndex < totalHits && p >= threshold) {
              const curHit = hitIndex++, isFinal = curHit === totalHits - 1;
              if (action.type === "mental") sfx.playMental();
              else if (action.type === "tool") {
                if (action.applyBurn) sfx.playSlash(true);
                else sfx.playMental();
              } else if (action.type === "mag") sfx.playIce();
              else if (action.type === "ranged") sfx.playBow();
              else sfx.playSlash(action.isUltimate || isFinal);

              if (action.type === "tool" && action.applyBurn) spawnShockwaveVFX(aoeTiles);
              for (const tile of aoeTiles) {
                const affColor = AFFINITY_DEFS[action.affinity || "slash"]?.color || "#fde68a";
                if (action.type === "mag" || action.type === "mental" || (action.type === "tool" && !action.applyBurn)) spawnIceVFX(tile.gx, tile.gy, affColor);
                else if (action.type === "ranged") spawnArrowVFX(caster, tile.gx, tile.gy, action.isUltimate ? "#fde047" : (caster.team === "enemy" ? "#fca5a5" : "#f8fafc"));
                else spawnSlashVFX(tile.gx, tile.gy, action.isUltimate ? (isFinal ? "#ef4444" : "#f6c453") : (action.applyBurn ? "#fb923c" : (caster.team === "enemy" ? "#fca5a5" : affColor)), [-0.7, 0.55, -0.15, 0.9, -1.05][curHit % 5], action.isUltimate ? 74 : 54);
              }

              let anyCrit = false;
              for (const tg of enemyTargets) {
                if (!rolledByTarget.has(tg.id)) {
                  const rolled = rollCombatHitOutcome(caster, tg, action, battle);
                  rolledByTarget.set(tg.id, { rolled, appliedSum: 0 });
                }
                const rec = rolledByTarget.get(tg.id);
                const res = rec.rolled;

                if (res.evaded) {
                  if (curHit === 0) {
                    sfx.playEvade();
                    battle.stats.evades++;
                    const tv = ensureUnitVis(tg);
                    tv.lungeX = reducedMotion ? 0 : (tg.gx >= caster.gx ? 14 : -14);
                    addPopup(tg.gx, tg.gy, "MISS", "#cbd5e1", true, 0, -64);
                    setTimeout(() => { tv.lungeX = 0; }, 160);
                  }
                  continue;
                }

                const portion = isFinal ? res.rolledMain - rec.appliedSum : Math.round(res.rolledMain / totalHits);
                rec.appliedSum += portion;
                const wasAlive = tg.hp > 0;
                tg.hp = Math.max(0, tg.hp - portion);
                setUnitPose(tg.id, "hit", 0.28); ensureUnitVis(tg).flashTimer = 0.13;

                if (res.isCrit) anyCrit = true;
                const isCritPop = isFinal && (res.isCrit || action.isUltimate);
                const popText = isCritPop ? `CRIT! ${portion}` : `${portion}`;
                const popCol = isCritPop ? "#fde047" : (action.type === "mental" ? "#e879f9" : action.type === "mag" ? "#7dd3fc" : (caster.team === "enemy" ? "#fca5a5" : "#ffffff"));
                addPopup(tg.gx, tg.gy, popText, popCol, isCritPop, ((curHit % 3) - 1) * 14, -48 - curHit * 13);
                applyBossChargeDamage(tg, portion);

                if (isFinal) {
                  if (caster.team === "ally") battle.stats.maxDamage = Math.max(battle.stats.maxDamage, res.rolledMain);
                  if (res.isCrit) {
                    battle.stats.crits++;
                    sfx.playCrit();
                    showMoraleRallyPopups(applyNearbyMoraleRally(caster, battle, "crit"));
                  }
                  if (wasAlive && tg.hp === 0) {
                    showMoraleRallyPopups(applyNearbyMoraleRally(caster, battle, "kill"));
                  }
                  if (action.applyFervorSelf && caster.hp > 0) {
                    caster.fervorTurns = Math.max(caster.fervorTurns, action.applyFervorSelf);
                    addPopup(caster.gx, caster.gy, "고양!", "#fde047", false, 0, -82);
                  }
                  if (tg.hp > 0) {
                    if (action.applyArmorBreak) { tg.armorBreakTurns = Math.max(tg.armorBreakTurns, action.applyArmorBreak); addPopup(tg.gx, tg.gy, "파갑!", "#fbbf24", false, 0, -88); }
                    if (action.applyBurn) { tg.burnTurns = Math.max(tg.burnTurns || 0, action.applyBurn); addPopup(tg.gx, tg.gy, "화상!", "#fb923c", false, 0, -98); }
                    if (action.applySlow) { tg.slowTurns = Math.max(tg.slowTurns, action.applySlow); addPopup(tg.gx, tg.gy, "둔화!", "#67e8f9", false, 0, -104); }
                    if (action.applyWeaken) { tg.weakenTurns = Math.max(tg.weakenTurns, action.applyWeaken); addPopup(tg.gx, tg.gy, "위축!", "#f472b6", false, 0, -88); }
                    if (action.applyIllusion) { tg.illusionTurns = Math.max(tg.illusionTurns, action.applyIllusion); addPopup(tg.gx, tg.gy, "환각!", "#e879f9", false, 0, -88); }
                    if (action.applyGloom) { tg.gloomTurns = Math.max(tg.gloomTurns, action.applyGloom); addPopup(tg.gx, tg.gy, "우울!", "#c084fc", false, 0, -104); }
                    if (action.applyFear) { tg.fearTurns = Math.max(tg.fearTurns, action.applyFear); addPopup(tg.gx, tg.gy, "공포!", "#fb7185", false, 0, -88); }
                    if (action.ctDelay) { tg.ct = Math.max(0, (tg.ct || 0) - action.ctDelay); addPopup(tg.gx, tg.gy, `CT -${action.ctDelay}`, "#38bdf8", false, 0, -118); }
                    if (action.forceFaceCaster) tg.facing = getFacingFromDelta(caster.gx - tg.gx, caster.gy - tg.gy);
                    if (action.knockback) {
                      const kb = computeKnockbackOutcome({ gx: caster.gx, gy: caster.gy }, tg, getFacingFromDelta(tg.gx - caster.gx, tg.gy - caster.gy), battle);
                      if (kb.pushed) { tg.gx = kb.destGx; tg.gy = kb.destGy; ensureUnitVis(tg).rgx = tg.gx; ensureUnitVis(tg).rgy = tg.gy; addPopup(tg.gx, tg.gy, "밀려남", "#cbd5e1", false, 0, -78); }
                      else if (kb.collided) { tg.hp = Math.max(0, tg.hp - kb.bonusDmg); triggerShake(4, 0.13); addPopup(tg.gx, tg.gy, `${kb.reason} +${kb.bonusDmg}`, "#f87171", true, 0, -84); applyBossChargeDamage(tg, kb.bonusDmg); }
                    }
                  }
                }
              }

              triggerShake(action.isUltimate || anyCrit ? (isFinal ? 6 : 3.2) : 2.1, isFinal ? 0.16 : 0.09);
              if (isFinal) hitStopTimer = action.isUltimate || anyCrit ? 0.06 : 0.03;
            }
          }
          if (p >= 1) { v.lungeX = 0; v.lungeY = 0; dimLevel = 0; v.pose = "idle"; }
        },
      });

      // Single-target Link Assist (Allies) + Symmetric Counterattack (Both Teams!)
      if (enemyTargets.length === 1 && action.aoe === "single" && !isSupportOnly && action.type !== "aegis") {
        const tg = enemyTargets[0];
        if (caster.team === "ally") {
          const assistPrev = computeDamagePreview(caster, tg, action, battle);
          if (assistPrev.assistAlly) {
            const assist = assistPrev.assistAlly;
            let fired = false;
            enqueue({
              dur: 0.36, elapsed: 0,
              step() {
                if (!fired) {
                  fired = true;
                  if (tg.hp > 0) {
                    if (assist.isArcher) { sfx.playBow(); spawnArrowVFX(assist, tg.gx, tg.gy, "#facc15"); } else sfx.playSlash(false);
                    triggerShake(2.8, 0.11);
                    assist.facing = getFacingFromDelta(tg.gx - assist.gx, tg.gy - assist.gy);
                    setUnitPose(assist.id, "attack", 0.28); setUnitPose(tg.id, "hit", 0.25);
                    spawnLinkBeam(assist, tg); spawnSlashVFX(tg.gx, tg.gy, "#facc15", 0.35, 54);
                    const wasAlive = tg.hp > 0;
                    tg.hp = Math.max(0, tg.hp - assistPrev.assistDamage);
                    ensureUnitVis(tg).flashTimer = 0.12;
                    addPopup(tg.gx, tg.gy, `${assist.name} 협공 +${assistPrev.assistDamage}`, "#facc15", true, 12, -80);
                    applyBossChargeDamage(tg, assistPrev.assistDamage);
                    if (wasAlive && tg.hp === 0) showMoraleRallyPopups(applyNearbyMoraleRally(assist, battle, "kill"));
                  }
                  assist.sp = Math.min(assist.maxSp, assist.sp + 10);
                  caster.sp = Math.min(caster.maxSp, caster.sp + 10);
                  battle.stats.assists++;
                }
              },
            });
          }
        }
        if (canCounterattack(caster, tg, action, battle)) {
          let cf = false;
          enqueue({
            dur: 0.38, elapsed: 0,
            step() {
              if (!cf) {
                cf = true;
                if (tg.hp > 0 && caster.hp > 0 && canCounterattack(caster, tg, action, battle)) {
                  const cDmg = computeCounterDamage(tg, caster, battle);
                  tg.facing = getFacingFromDelta(caster.gx - tg.gx, caster.gy - tg.gy);
                  setUnitPose(tg.id, "attack", 0.28); setUnitPose(caster.id, "hit", 0.24);
                  sfx.playSlash(false); triggerShake(3, 0.11);
                  spawnSlashVFX(caster.gx, caster.gy, tg.team === "ally" ? "#fde047" : "#f87171", 0.65, 52);
                  const wasAlive = caster.hp > 0;
                  caster.hp = Math.max(0, caster.hp - cDmg); ensureUnitVis(caster).flashTimer = 0.13;
                  tg.sp = Math.min(tg.maxSp, (tg.sp || 0) + 12);
                  addPopup(caster.gx, caster.gy, `반격 ${cDmg}`, tg.team === "ally" ? "#fde047" : "#fca5a5", true, 0, -72);
                  applyBossChargeDamage(caster, cDmg);
                  if (wasAlive && caster.hp === 0) showMoraleRallyPopups(applyNearbyMoraleRally(tg, battle, "kill"));
                }
              }
            },
          });
        }
      }

      enqueue({
        dur: 0.06, elapsed: 0,
        step(dt, t, task) {
          if (task._done) return;
          task._done = true;
          if (action.spGain > 0 && caster.hp > 0) caster.sp = Math.min(caster.maxSp, caster.sp + action.spGain);
          handleSquadTransitions();
          const outcome = checkBattleOutcome(battle);
          if (outcome !== "ongoing") { triggerOutcome(outcome); return; }

          if (shouldAwakenBoss(battle)) {
            battle.bossAwakened = true; sfx.setIntense(true);
            const boss = getUnitById(battle, "boss");
            if (boss) focusCameraOnTile(boss.gx, boss.gy, false);
            startDialogue(DIALOGUES.bossPhase2, () => {
              if (onComplete) onComplete();
              else resumeActiveAllyTurn(caster);
            });
            return;
          }

          if (onComplete) onComplete();
          else resumeActiveAllyTurn(caster);
        },
      });
    }

    // ---- Symmetric Multi-Action Enemy CTB AI Runner ----
    function runEnemyCTBTurn(enemy) {
      if (!enemy || enemy.hp <= 0) { startNextCTBTurn(); return; }

      if (enemy.isBoss) {
        battle.bossTurnCounter++;
        if (battle.bossAwakened) {
          if (battle.telegraph) {
            const tele = battle.telegraph; battle.telegraph = null;
            enqueueCutin(enemy, { name: "흑성 패왕파", cutinLine: "어리석은 자들아—흑성의 패왕파 앞에 무릎 꿇어라!" });
            let boomed = false;
            enqueue({
              dur: 0.54, elapsed: 0,
              step() {
                if (!boomed) {
                  boomed = true; setUnitPose(enemy.id, "attack", 0.46);
                  sfx.playUltimateDrop(); sfx.playSlash(true); triggerShake(7, 0.22);
                  spawnShockwaveVFX(tele.tiles);
                  for (const t of tele.tiles) {
                    const victim = getUnitAt(battle, t.gx, t.gy);
                    if (victim && victim.team === "ally") {
                      const mit = (victim.guardTurns > 0 ? 0.7 : 1.0) * (isPhalanxShielded(victim, battle) ? 0.8 : 1.0);
                      const dmg = Math.round(Math.max(36, enemy.atk * 1.35 - victim.def * 0.45) * mit);
                      victim.hp = Math.max(0, victim.hp - dmg);
                      setUnitPose(victim.id, "hit", 0.3); ensureUnitVis(victim).flashTimer = 0.16;
                      addPopup(victim.gx, victim.gy, `패왕파 ${dmg}`, "#f87171", true, 0, -72);
                    }
                  }
                }
              },
            });
            enqueue({
              dur: 0.18, elapsed: 0,
              step(dt, t, task) {
                if (task.elapsed >= task.dur && !task._done) {
                  task._done = true;
                  if (checkBattleOutcome(battle) !== "ongoing") triggerOutcome(checkBattleOutcome(battle));
                  else performEnemyCTBStep(enemy);
                }
              },
            });
            return;
          } else if (battle.bossTurnCounter % 2 === 1) {
            const allies = getLivingUnits(battle, "ally");
            if (allies.length === 0) { triggerOutcome("defeat"); return; }
            let nearest = allies[0], minD = Infinity;
            for (const a of allies) { const d = manhattan(enemy.gx, enemy.gy, a.gx, a.gy); if (d < minD) { minD = d; nearest = a; } }
            const plan = chooseBestEnemyAction(enemy, battle);
            if (plan && plan.moveTo && (plan.moveTo.gx !== enemy.gx || plan.moveTo.gy !== enemy.gy)) {
              const path = findPath(enemy.gx, enemy.gy, plan.moveTo.gx, plan.moveTo.gy, enemy, battle);
              enqueueWalk(enemy, path);
              enqueue({
                dur: 0.01, elapsed: 0,
                step(dt, t, task) {
                  if (!task._done) {
                    task._done = true;
                    applyMoveOutcome(enemy, plan.moveTo.gx, plan.moveTo.gy, plan.moveTo.anchorCost || 0);
                  }
                },
              });
            }
            enqueue({
              dur: 0.36, elapsed: 0,
              step(dt, t, task) {
                if (!task._armed) {
                  task._armed = true;
                  const teleData = getBossTelegraphTiles(enemy, { gx: nearest.gx, gy: nearest.gy });
                  enemy.facing = teleData.facing;
                  battle.telegraph = { ...teleData, casterId: enemy.id };
                  sfx.playUltimateDrop();
                  addPopup(enemy.gx, enemy.gy, "패왕파 차징! (200)", "#f87171", true, 0, -82);
                }
                if (task.elapsed >= task.dur && !task._done) {
                  task._done = true;
                  finishUnitTurn(enemy, battle);
                  startNextCTBTurn();
                }
              },
            });
            return;
          }
        }
      }

      performEnemyCTBStep(enemy);
    }

    function finishEnemyCTBTurn(enemy) {
      if (enemy && enemy.hp > 0) {
        const res = finishUnitTurn(enemy, battle);
        if (res.ctBonus >= 14) addPopup(enemy.gx, enemy.gy, `+${res.ctBonus} CT`, "#fca5a5", false, 0, -74);
      }
      startNextCTBTurn();
    }

    function performEnemyCTBStep(enemy) {
      if (!enemy || enemy.hp <= 0) { startNextCTBTurn(); return; }
      const plan = chooseBestEnemyAction(enemy, battle);
      if (!plan || plan.type === "end" || plan.type === "standby") {
        finishEnemyCTBTurn(enemy);
        return;
      }

      if (plan.moveTo && (plan.moveTo.gx !== enemy.gx || plan.moveTo.gy !== enemy.gy)) {
        const path = findPath(enemy.gx, enemy.gy, plan.moveTo.gx, plan.moveTo.gy, enemy, battle);
        enqueueWalk(enemy, path);
        enqueue({
          dur: 0.01, elapsed: 0,
          step(dt, t, task) {
            if (!task._done) {
              task._done = true;
              applyMoveOutcome(enemy, plan.moveTo.gx, plan.moveTo.gy, plan.moveTo.anchorCost || 0);
            }
          },
        });
      }

      if (plan.type === "attack" && plan.skill) {
        enqueue({
          dur: 0.01, elapsed: 0,
          step(dt, t, task) {
            if (task._done) return;
            task._done = true;
            executeAction(enemy, plan.skill, plan.tx, plan.ty, () => {
              if (enemy.hp > 0 && enemy.actionsTakenThisTurn < 2 && enemy.ap >= 36) {
                performEnemyCTBStep(enemy);
              } else {
                finishEnemyCTBTurn(enemy);
              }
            });
          },
        });
      } else {
        enqueue({
          dur: 0.14, elapsed: 0,
          step(dt, t, task) {
            if (!task._faced && plan.faceTarget) {
              task._faced = true;
              enemy.facing = getFacingFromDelta(plan.faceTarget.gx - enemy.gx, plan.faceTarget.gy - enemy.gy);
            }
            if (task.elapsed >= task.dur && !task._done) {
              task._done = true;
              finishEnemyCTBTurn(enemy);
            }
          },
        });
      }
    }

    function triggerOutcome(outcome) {
      flow = "result"; battle.telegraph = null; sfx.setIntense(false);
      uiMode = "move"; inspectedUnitId = null; pendingIntercept = null; isWalkingAnim = false; hideMetricTip(true);
      clearHexTimers(); hexMenu.open = false; hexMenu.pinned = false; hexMenu.ring = "root"; hexMenu.overMenu = false;
      deployTray.classList.add("hidden");
      hexRadialMenu.classList.add("hex-hidden");
      interceptBar.classList.add("intercept-hidden");
      deployUnitTools.classList.add("cmd-hidden");
      startDialogue(outcome === "victory" ? DIALOGUES.victory : DIALOGUES.defeat, () => {
        flow = "result";
        resultTitle.textContent = outcome === "victory" ? "흑성 함락" : "작전 실패";
        resultTitle.style.color = outcome === "victory" ? "#f2c94c" : "#f43f5e";
        if (resultBackdrop) {
          resultBackdrop.src = outcome === "victory" ? PACK_BACKDROPS.throne : PACK_BACKDROPS.fortress;
          resultBackdrop.classList.remove("hidden");
        }
        statTurns.textContent = `${battle.turn}`;
        statMaxDmg.textContent = `${battle.stats.maxDamage}`;
        statSquads.textContent = `${battle.stats.squadsCleared} / 5`;
        statBreaks.textContent = `${battle.stats.crits} / ${battle.stats.evades}`;
        resultModal.classList.remove("hidden"); updateHUD();
      });
    }

    function resetGame(newDiff = difficulty) {
      difficulty = newDiff;
      sfx.unlock(); sfx.playTick(580, 0.05, 0.05);
      cutinBanner.classList.remove("active"); cutinOverlay.classList.add("hidden");
      resultModal.classList.add("hidden");
      deployTray.classList.add("hidden");
      hexRadialMenu.classList.add("hex-hidden");
      interceptBar.classList.add("intercept-hidden");
      deployUnitTools.classList.add("cmd-hidden");
      try { settingsPopover.hidePopover(); } catch (_) {}
      mobileMinimapOpen = false; syncMinimapDrawer();
      battle = createInitialState(difficulty, "south");
      selectedUnitId = "shield";
      initVisuals();
      focusCameraOnZone("south");
      startDialogue(DIALOGUES.opening, () => enterDeployPhase());
    }

    // ---- Viewport-Culled 32x32 Renderer & Interactive Minimap ----
    function drawTile(gx, gy, allyExSet, enemyExSet) {
      const elev = ELEV[gy][gx];
      const hw = (BASE_TILE_W / 2) * cam.zoom;
      const hh = (BASE_TILE_H / 2) * cam.zoom;
      const wallH = (elev + 0.72) * BASE_ELEV_H * cam.zoom;
      const c = isoToScreen(gx, gy, elev);

      if (c.x + hw < -40 || c.x - hw > view.w + 40 || c.y + hh + wallH < -40 || c.y - hh > view.h + 40) return;

      ctx.beginPath();
      ctx.moveTo(c.x - hw, c.y); ctx.lineTo(c.x, c.y + hh);
      ctx.lineTo(c.x, c.y + hh + wallH); ctx.lineTo(c.x - hw, c.y + wallH);
      ctx.closePath();
      ctx.fillStyle = elev === 3 ? "#272c38" : elev === 2 ? "#212731" : elev === 1 ? "#1b212b" : "#141921";
      ctx.fill();

      ctx.beginPath();
      ctx.moveTo(c.x + hw, c.y); ctx.lineTo(c.x, c.y + hh);
      ctx.lineTo(c.x, c.y + hh + wallH); ctx.lineTo(c.x + hw, c.y + wallH);
      ctx.closePath();
      ctx.fillStyle = elev === 3 ? "#33394a" : elev === 2 ? "#2b3340" : elev === 1 ? "#232b37" : "#1a212b";
      ctx.fill();

      const drawDiamond = () => {
        ctx.beginPath();
        ctx.moveTo(c.x, c.y - hh); ctx.lineTo(c.x + hw, c.y);
        ctx.lineTo(c.x, c.y + hh); ctx.lineTo(c.x - hw, c.y);
        ctx.closePath();
      };

      const tileKey = pickTerrainTileKey(gx, gy);
      const bakedTex = BAKED_TILE_TEX[tileKey] && BAKED_TILE_TEX[tileKey][elev];

      ctx.save();
      drawDiamond(); ctx.clip();
      ctx.drawImage(bakedTex || TILE_TEX[elev], c.x - hw, c.y - hh, hw * 2, hh * 2);
      if ((gx + gy) % 2 === 1) { ctx.fillStyle = "rgba(6,10,16,0.10)"; ctx.fill(); }
      ctx.restore();

      drawDiamond();
      ctx.strokeStyle = "rgba(218, 226, 238, 0.12)"; ctx.lineWidth = 0.75; ctx.stroke();

      // v8 2-Tier Cliff Rim Highlight (marks sheer |dElev| >= 2 drops that require Cliff Leap)
      if (elev >= 2) {
        const cliffEdges = [
          [gx, gy - 1, c.x - hw, c.y, c.x, c.y - hh],
          [gx + 1, gy, c.x, c.y - hh, c.x + hw, c.y],
          [gx, gy + 1, c.x + hw, c.y, c.x, c.y + hh],
          [gx - 1, gy, c.x - hw, c.y, c.x, c.y + hh],
        ];
        ctx.save();
        ctx.strokeStyle = "rgba(245, 158, 11, 0.72)";
        ctx.lineWidth = Math.max(1.5, 2.2 * cam.zoom);
        ctx.lineCap = "round";
        for (const [nx, ny, x1, y1, x2, y2] of cliffEdges) {
          if (inBounds(nx, ny) && elev - ELEV[ny][nx] >= 2) {
            ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
          }
        }
        ctx.restore();
      }

      const key = `${gx},${gy}`;

      if (flow === "deploy") {
        if (battle.deployZone.has(key)) {
          const sigilTex = BAKED_TILE_TEX.deploy_sigil && BAKED_TILE_TEX.deploy_sigil[elev];
          if (sigilTex) {
            ctx.save();
            drawDiamond(); ctx.clip();
            ctx.globalAlpha = 0.62;
            ctx.drawImage(sigilTex, c.x - hw, c.y - hh, hw * 2, hh * 2);
            ctx.restore();
          }
          drawDiamond();
          ctx.fillStyle = deployEditMode === "zone" ? "rgba(250, 204, 21, 0.20)" : "rgba(59, 130, 246, 0.16)";
          ctx.fill();
          ctx.strokeStyle = deployEditMode === "zone" ? "rgba(253, 224, 71, 0.78)" : "rgba(96, 165, 250, 0.70)";
          ctx.lineWidth = 1.2; ctx.stroke();
        } else if (deployEditMode === "zone" && !isValidCustomDeployPaintTile(gx, gy, battle) && !isPillarTile(gx, gy)) {
          drawDiamond();
          ctx.fillStyle = "rgba(15, 23, 42, 0.45)"; ctx.fill();
        }
      }

      if (showExclusionZones && !isPillarTile(gx, gy)) {
        if (allyExSet.has(key)) {
          drawDiamond(); ctx.fillStyle = "rgba(56, 189, 248, 0.13)"; ctx.fill();
          ctx.strokeStyle = "rgba(56, 189, 248, 0.50)"; ctx.lineWidth = 1.1; ctx.stroke();
        }
        if (enemyExSet.has(key)) {
          // v8: Enemy ZOC is clean Orange (distinct from Crimson attack range) with ZERO '+'/'×' marks!
          drawDiamond(); ctx.fillStyle = "rgba(249, 115, 22, 0.18)"; ctx.fill();
          ctx.strokeStyle = "rgba(251, 146, 60, 0.64)"; ctx.lineWidth = 1.15; ctx.stroke();
        }
      }

      if (battle.telegraph && battle.telegraph.tiles.some((t) => t.gx === gx && t.gy === gy)) {
        const emberTex = BAKED_TILE_TEX.ember_crack && BAKED_TILE_TEX.ember_crack[elev];
        if (emberTex) {
          ctx.save();
          drawDiamond(); ctx.clip();
          ctx.globalAlpha = 0.78;
          ctx.drawImage(emberTex, c.x - hw, c.y - hh, hw * 2, hh * 2);
          ctx.restore();
        }
        const pulse = reducedMotion ? 0.35 : 0.26 + Math.sin(animTime * 4.5) * 0.1;
        drawDiamond(); ctx.fillStyle = `rgba(220, 38, 38, ${pulse.toFixed(3)})`; ctx.fill();
        ctx.strokeStyle = "#f87171"; ctx.lineWidth = 1.8; ctx.stroke();
      }

      const reachObj = reachableTiles.find((t) => t.gx === gx && t.gy === gy);
      const isSkillT = skillTargetTiles.some((t) => t.gx === gx && t.gy === gy);
      const isDirectEnemy = (uiMode === "move" || uiMode === "menu") && directAttackTargets.some((e) => e.gx === gx && e.gy === gy);
      const activePreview = pendingTarget || hoverTile;
      const isHover = activePreview && activePreview.gx === gx && activePreview.gy === gy;
      const isPending = pendingTarget && pendingTarget.gx === gx && pendingTarget.gy === gy;
      const activeU = getActiveUnit();
      const isActiveTile = activeU && activeU.placed && activeU.gx === gx && activeU.gy === gy;

      if (reachObj) {
        drawDiamond();
        if (reachObj.isBacktrack) {
          // Cyan/Teal backtrack refund tile (walks back & refunds MV!)
          ctx.fillStyle = reachObj.isOrigin ? "rgba(56, 189, 248, 0.34)" : "rgba(56, 189, 248, 0.22)";
          ctx.fill();
          ctx.strokeStyle = reachObj.isOrigin ? "#fde047" : "rgba(125, 211, 252, 0.85)";
          ctx.lineWidth = reachObj.isOrigin ? 1.8 : 1.3;
          ctx.stroke();
        } else {
          ctx.fillStyle = "rgba(16, 185, 129, 0.26)";
          ctx.fill();
          ctx.strokeStyle = "rgba(52, 211, 153, 0.78)";
          ctx.lineWidth = 1.3;
          ctx.stroke();
        }
      }
      if (isDirectEnemy) {
        const pulse = reducedMotion ? 0.34 : 0.24 + Math.sin(animTime * 5) * 0.08;
        drawDiamond(); ctx.fillStyle = `rgba(244, 63, 94, ${pulse.toFixed(3)})`; ctx.fill();
        ctx.strokeStyle = "#fb7185"; ctx.lineWidth = 1.8; ctx.stroke();
      }
      if (isSkillT) {
        const act = getSelectedAction();
        const isSmokeTool = act && Boolean(act.createSmoke);
        const isAllySkill = act && ["heal", "buff", "aegis", "item"].includes(act.type);
        drawDiamond();
        ctx.fillStyle = isSmokeTool ? "rgba(148, 163, 184, 0.30)" : isAllySkill ? "rgba(56, 189, 248, 0.26)" : "rgba(244, 63, 94, 0.28)";
        ctx.fill();
        ctx.strokeStyle = isSmokeTool ? "rgba(203, 213, 225, 0.82)" : isAllySkill ? "rgba(125, 211, 252, 0.82)" : "rgba(251, 113, 133, 0.80)";
        ctx.lineWidth = 1.3; ctx.stroke();
      }
      if (activePreview && activeU) {
        const act = uiMode === "target" ? getSelectedAction() : (isDirectEnemy && activePreview.gx === gx && activePreview.gy === gy ? activeU.skills[0] : null);
        if (act && (uiMode !== "target" || skillTargetTiles.some((t) => t.gx === activePreview.gx && t.gy === activePreview.gy))) {
          if (getAoETiles(activeU, act, activePreview.gx, activePreview.gy).some((t) => t.gx === gx && t.gy === gy)) {
            drawDiamond();
            const isSup = ["heal", "buff", "item"].includes(act.type);
            ctx.fillStyle = act.createSmoke ? "rgba(203, 213, 225, 0.42)" : isSup ? "rgba(56, 189, 248, 0.45)" : "rgba(242, 201, 76, 0.42)";
            ctx.fill();
            ctx.strokeStyle = act.createSmoke ? "#e2e8f0" : "#fde047";
            ctx.lineWidth = 1.8; ctx.stroke();
          }
        }
      }

      // v8 Tactical Smoke Cloud Overlay
      if (isTileInSmoke(gx, gy, battle)) {
        const drift = reducedMotion ? 0 : Math.sin(animTime * 2.1 + gx * 0.9 + gy * 0.7) * 3.5 * cam.zoom;
        drawDiamond();
        ctx.fillStyle = "rgba(148, 163, 184, 0.30)";
        ctx.fill();
        ctx.strokeStyle = "rgba(203, 213, 225, 0.48)";
        ctx.lineWidth = 1.1; ctx.stroke();
        ctx.save();
        ctx.fillStyle = "rgba(226, 232, 240, 0.24)";
        ctx.beginPath();
        ctx.ellipse(c.x - 7 * cam.zoom + drift, c.y - 4 * cam.zoom, hw * 0.46, hh * 0.44, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = "rgba(148, 163, 184, 0.28)";
        ctx.beginPath();
        ctx.ellipse(c.x + 8 * cam.zoom - drift * 0.7, c.y + 1 * cam.zoom, hw * 0.42, hh * 0.40, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      for (const fl of tileFlashes) {
        if (fl.gx === gx && fl.gy === gy) {
          const a = Math.max(0, 1 - fl.age / fl.life);
          ctx.save();
          ctx.globalAlpha = a * 0.7;
          drawDiamond(); ctx.fillStyle = fl.color; ctx.fill();
          ctx.globalAlpha = a;
          ctx.strokeStyle = "#ffffff"; ctx.lineWidth = 2.2;
          const r = 7 * cam.zoom;
          ctx.beginPath();
          ctx.moveTo(c.x - r, c.y - r * 0.55); ctx.lineTo(c.x + r, c.y + r * 0.55);
          ctx.moveTo(c.x + r, c.y - r * 0.55); ctx.lineTo(c.x - r, c.y + r * 0.55);
          ctx.stroke();
          ctx.restore();
        }
      }
      if (isPending) {
        const pulse = reducedMotion ? 1 : 0.85 + Math.sin(animTime * 6) * 0.15;
        drawDiamond(); ctx.strokeStyle = `rgba(253, 224, 71, ${pulse.toFixed(3)})`; ctx.lineWidth = 2.8; ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(c.x, c.y - hh * 0.62); ctx.lineTo(c.x + hw * 0.62, c.y);
        ctx.lineTo(c.x, c.y + hh * 0.62); ctx.lineTo(c.x - hw * 0.62, c.y);
        ctx.closePath();
        ctx.strokeStyle = "#ffffff"; ctx.lineWidth = 1.4; ctx.stroke();
      } else if (isActiveTile) {
        drawDiamond(); ctx.strokeStyle = "#f2c94c"; ctx.lineWidth = 2.4; ctx.stroke();
      } else if (isHover && !isPillarTile(gx, gy)) {
        drawDiamond(); ctx.strokeStyle = "rgba(242, 201, 76, 0.85)"; ctx.lineWidth = 1.6; ctx.stroke();
      }
    }

    function drawHoverTileCostPill() {
      if (flow !== "player" || (uiMode !== "move" && uiMode !== "menu") || !hoverTile) return;
      const actor = getActiveUnit();
      if (!actor || actor.team !== "ally") return;
      const t = reachableTiles.find((r) => r.gx === hoverTile.gx && r.gy === hoverTile.gy);
      if (!t) return;

      const c = isoToScreen(t.gx, t.gy, ELEV[t.gy][t.gx]);
      const dElev = ELEV[t.gy][t.gx] - ELEV[actor.gy][actor.gx];
      let label, fg, border;
      if (t.isBacktrack) {
        label = `+${Math.abs(t.deltaMv)} MV ↩`;
        fg = "#7dd3fc"; border = "#38bdf8";
      } else if (dElev > 0) {
        label = `-${t.deltaMv} MV ▲`;
        fg = "#fde047"; border = "#f59e0b";
      } else if (dElev < 0) {
        label = `-${t.deltaMv} MV ▼`;
        fg = "#6ee7b7"; border = "#10b981";
      } else {
        label = `-${t.deltaMv} MV`;
        fg = "#f1f5f9"; border = "rgba(148,163,184,0.7)";
      }

      ctx.save();
      ctx.font = "800 11px ui-monospace, SFMono-Regular, Menlo, monospace";
      const tw = ctx.measureText(label).width + 14;
      const th = 20;
      const px = Math.round(c.x - tw / 2);
      const py = Math.round(c.y - 26 * cam.zoom - th);
      ctx.fillStyle = "rgba(7, 11, 18, 0.92)";
      ctx.strokeStyle = border;
      ctx.lineWidth = 1.3;
      ctx.fillRect(px, py, tw, th);
      ctx.strokeRect(px, py, tw, th);
      ctx.fillStyle = fg;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(label, c.x, py + th / 2 + 0.5);
      ctx.restore();
    }

    function drawPropSprite(item) {
      const img = PACK_PROP_IMGS[item.key];
      if (!img || !img.complete || img.naturalWidth === 0) return false;
      const c = isoToScreen(item.gx, item.gy, item.elev);
      const dh = BASE_TILE_W * (item.scale || 1.35) * cam.zoom;
      const dw = dh * (img.naturalWidth / img.naturalHeight);
      const anchorY = c.y + BASE_TILE_H * (item.yOff ?? 0.24) * cam.zoom;
      if (c.x + dw / 2 < -80 || c.x - dw / 2 > view.w + 80 || anchorY < -80 || anchorY - dh > view.h + 80) return true;

      ctx.save();
      if (item.shadow !== false) {
        ctx.fillStyle = "rgba(5, 8, 14, 0.44)";
        ctx.beginPath();
        ctx.ellipse(c.x, anchorY - 2 * cam.zoom, Math.min(dw * 0.42, BASE_TILE_W * 0.62 * cam.zoom), BASE_TILE_H * 0.32 * cam.zoom, 0, 0, Math.PI * 2);
        ctx.fill();
      }
      if (item.glow) {
        const fl = reducedMotion ? 1 : 0.88 + Math.sin(animTime * 7.5 + item.gx * 1.7 + item.gy) * 0.14;
        const r = BASE_TILE_W * 0.95 * cam.zoom * fl;
        const gyPos = anchorY - dh * 0.62;
        const g = ctx.createRadialGradient(c.x, gyPos, 2, c.x, gyPos, r);
        g.addColorStop(0, item.glow);
        g.addColorStop(1, "rgba(0,0,0,0)");
        ctx.fillStyle = g;
        ctx.beginPath(); ctx.arc(c.x, gyPos, r, 0, Math.PI * 2); ctx.fill();
      }
      ctx.drawImage(img, c.x - dw / 2, anchorY - dh, dw, dh);
      ctx.restore();
      return true;
    }

    function drawPillar(gx, gy) {
      const isBroken = gx === 3 || gx === 9 || gx === 22 || gx === 28;
      const key = isBroken ? "pillar_broken" : "pillar_stone";
      const drawn = drawPropSprite({
        key,
        gx,
        gy,
        elev: ELEV[gy][gx],
        scale: isBroken ? 1.30 : 1.56,
        yOff: 0.34,
        glow: (gx === 28 && gy === 12) ? "rgba(251, 146, 60, 0.30)" : null,
      });
      if (drawn) return;

      const c = isoToScreen(gx, gy, ELEV[gy][gx]);
      const hw = BASE_TILE_W * 0.34 * cam.zoom, hh = BASE_TILE_H * 0.34 * cam.zoom, h = BASE_TILE_W * 0.9 * cam.zoom;
      if (c.x + hw < -40 || c.x - hw > view.w + 40 || c.y + hh < -40 || c.y - h - hh > view.h + 40) return;
      ctx.beginPath(); ctx.moveTo(c.x - hw, c.y); ctx.lineTo(c.x, c.y + hh); ctx.lineTo(c.x, c.y + hh - h); ctx.lineTo(c.x - hw, c.y - h); ctx.closePath();
      ctx.fillStyle = "#2b323e"; ctx.fill(); ctx.strokeStyle = "rgba(201,155,66,0.22)"; ctx.lineWidth = 1; ctx.stroke();
      ctx.beginPath(); ctx.moveTo(c.x + hw, c.y); ctx.lineTo(c.x, c.y + hh); ctx.lineTo(c.x, c.y + hh - h); ctx.lineTo(c.x + hw, c.y - h); ctx.closePath();
      ctx.fillStyle = "#3a4352"; ctx.fill(); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(c.x, c.y - hh - h); ctx.lineTo(c.x + hw, c.y - h); ctx.lineTo(c.x, c.y + hh - h); ctx.lineTo(c.x - hw, c.y - h); ctx.closePath();
      ctx.fillStyle = "#4c5666"; ctx.fill(); ctx.strokeStyle = "rgba(255,232,179,0.26)"; ctx.stroke();
    }

    function drawGateAndBraziers() {
      // Fallback procedural citadel gate only while external WebP prop pack is still loading
      const gateImg = PACK_PROP_IMGS.gate_iron;
      if (gateImg && gateImg.complete && gateImg.naturalWidth > 0) return;
      const gC = isoToScreen(15.5, -0.7, 3);
      const gw = BASE_TILE_W * 3.4 * cam.zoom, gh = BASE_TILE_W * 2.2 * cam.zoom;
      if (gC.x + gw > -60 && gC.x - gw < view.w + 60 && gC.y + 40 > -60 && gC.y - gh < view.h + 60) {
        ctx.save();
        ctx.fillStyle = "#121720"; ctx.strokeStyle = "rgba(201,155,66,0.4)"; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.rect(gC.x - gw / 2, gC.y - gh, gw, gh + 18 * cam.zoom); ctx.fill(); ctx.stroke();
        ctx.fillStyle = "#080b10";
        ctx.beginPath(); ctx.arc(gC.x, gC.y - gh * 0.42, gw * 0.25, Math.PI, 0);
        ctx.lineTo(gC.x + gw * 0.25, gC.y + 8 * cam.zoom); ctx.lineTo(gC.x - gw * 0.25, gC.y + 8 * cam.zoom); ctx.closePath(); ctx.fill();
        ctx.strokeStyle = "#2b3340"; ctx.lineWidth = 2;
        for (let i = -3; i <= 3; i++) {
          const bx = gC.x + i * (gw * 0.068);
          ctx.beginPath(); ctx.moveTo(bx, gC.y - gh * 0.65); ctx.lineTo(bx, gC.y + 8 * cam.zoom); ctx.stroke();
        }
        ctx.restore();
      }
    }

    function selectSpriteKeyForPose(u, pose) {
      const base = MIRROR_MAP[u.facing] || MIRROR_MAP.SW;
      if (pose === "attack") {
        const ak = base.src === "NE" ? "attack_NE" : "attack_SW";
        if (ASSETS.units[u.spriteKey][ak]) return { key: ak, flipX: base.flipX };
      } else if (pose === "hit" && ASSETS.units[u.spriteKey].hit_SW) {
        return { key: "hit_SW", flipX: base.flipX };
      }
      return { key: base.src, flipX: base.flipX };
    }

    function drawUnit(u, swappableIds = null, interceptIds = null) {
      const v = ensureUnitVis(u);
      const p = isoToScreen(v.rgx, v.rgy, bilinearElev(v.rgx, v.rgy));
      const s = ((BASE_TILE_W * 1.54) / 212) * cam.zoom;
      if (p.x < -120 || p.x > view.w + 120 || p.y < -120 || p.y > view.h + 140) return;

      const chosen = selectSpriteKeyForPose(u, v.pose);
      const meta = ASSETS.units[u.spriteKey][chosen.key];
      const img = IMAGES[u.spriteKey][chosen.key];
      if (!img || !img.complete) return;

      const dw = meta.width * s, dh = meta.height * s;
      const ax = meta.footAnchorX * s, ay = meta.footAnchorY * s;
      const lx = v.lungeX * cam.zoom, ly = v.lungeY * cam.zoom, oy = v.offsetY * cam.zoom;

      ctx.save();
      const shadowScale = 1 - Math.min(0.3, Math.abs(v.offsetY) * 0.025);
      ctx.fillStyle = "rgba(5,8,12,0.56)";
      ctx.beginPath();
      ctx.ellipse(p.x + lx, p.y + ly + 1, BASE_TILE_W * (u.isBoss ? 0.38 : 0.3) * cam.zoom * shadowScale, BASE_TILE_H * 0.28 * cam.zoom * shadowScale, 0, 0, Math.PI * 2);
      ctx.fill();

      if (isPhalanxShielded(u, battle) || u.guardTurns > 0) {
        ctx.strokeStyle = "rgba(56,189,248,0.55)"; ctx.lineWidth = 1.8;
        ctx.beginPath(); ctx.ellipse(p.x, p.y + 1, BASE_TILE_W * 0.4 * cam.zoom, BASE_TILE_H * 0.38 * cam.zoom, 0, 0, Math.PI * 2); ctx.stroke();
      }
      if (swappableIds && swappableIds.has(u.id)) {
        const pulse = reducedMotion ? 0.8 : 0.55 + Math.sin(animTime * 5.2) * 0.3;
        ctx.strokeStyle = `rgba(52, 211, 153, ${pulse.toFixed(3)})`; ctx.lineWidth = 2.4;
        ctx.beginPath(); ctx.ellipse(p.x, p.y + 1, BASE_TILE_W * 0.44 * cam.zoom, BASE_TILE_H * 0.42 * cam.zoom, 0, 0, Math.PI * 2); ctx.stroke();
      }
      if (interceptIds && interceptIds.has(u.id)) {
        const pulse = reducedMotion ? 0.9 : 0.6 + Math.sin(animTime * 6.5) * 0.32;
        ctx.strokeStyle = `rgba(245, 158, 11, ${pulse.toFixed(3)})`; ctx.lineWidth = 2.8;
        ctx.beginPath(); ctx.ellipse(p.x, p.y + 1, BASE_TILE_W * 0.47 * cam.zoom, BASE_TILE_H * 0.44 * cam.zoom, 0, 0, Math.PI * 2); ctx.stroke();
      }
      if (u.isBoss && battle.bossAwakened) {
        const aura = reducedMotion ? 0.45 : 0.35 + Math.sin(animTime * 4) * 0.14;
        ctx.strokeStyle = `rgba(239,68,68,${aura.toFixed(3)})`; ctx.lineWidth = 2.6;
        ctx.beginPath(); ctx.ellipse(p.x, p.y + 1, BASE_TILE_W * 0.46 * cam.zoom, BASE_TILE_H * 0.42 * cam.zoom, 0, 0, Math.PI * 2); ctx.stroke();
      }

      const fv = DIR_VEC[u.facing];
      ctx.fillStyle = u.team === "ally" ? "#f3ca6b" : (battle.squads[u.squadId]?.color || "#f87171");
      ctx.beginPath();
      ctx.arc(p.x + (fv[0] - fv[1]) * (BASE_TILE_W * 0.32 * cam.zoom), p.y + (fv[0] + fv[1]) * (BASE_TILE_H * 0.32 * cam.zoom), 2.7 * cam.zoom, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      let breathSX = v.scaleX, breathSY = v.scaleY;
      if (v.pose === "idle" && !reducedMotion) {
        const b = Math.sin(animTime * 2.8 + u.gx * 1.1);
        breathSY *= 1 + b * 0.018; breathSX *= 1 - b * 0.01;
      }

      ctx.save();
      ctx.translate(p.x + lx, p.y + ly + oy);
      ctx.scale(chosen.flipX ? -breathSX : breathSX, breathSY);
      const isStandbyEnemy = u.team === "enemy" && battle.squads[u.squadId] && !battle.squads[u.squadId].alerted;
      if (u.team === "enemy" && u.isHexer) {
        ctx.filter = isStandbyEnemy ? "hue-rotate(112deg) saturate(1.08) brightness(0.66)" : "hue-rotate(112deg) saturate(1.25) brightness(0.76)";
      } else if (isStandbyEnemy) {
        ctx.filter = "brightness(0.84) saturate(0.82)";
      }
      ctx.drawImage(img, -ax, -ay, dw, dh);

      if (v.flashTimer > 0) {
        tintCanvas.width = Math.max(1, Math.ceil(dw)); tintCanvas.height = Math.max(1, Math.ceil(dh));
        tintCtx.clearRect(0, 0, tintCanvas.width, tintCanvas.height);
        tintCtx.globalCompositeOperation = "source-over"; tintCtx.drawImage(img, 0, 0, dw, dh);
        tintCtx.globalCompositeOperation = "source-in"; tintCtx.fillStyle = "#ffffff";
        tintCtx.fillRect(0, 0, tintCanvas.width, tintCanvas.height);
        ctx.globalAlpha = Math.min(0.85, v.flashTimer * 6);
        ctx.drawImage(tintCanvas, -ax, -ay);
      }
      ctx.restore();

      // Overhead HP / SP micro-bars + tiny condition dot + squad/swap/intercept badge
      const idleMeta = ASSETS.units[u.spriteKey].SW;
      const barW = (u.isBoss ? 56 : 38) * Math.max(0.7, cam.zoom);
      const barX = p.x + lx - barW / 2;
      const barY = p.y + ly - idleMeta.height * s * 0.96 - 10 * cam.zoom;
      const band = getConditionBand(u);

      ctx.save();
      ctx.fillStyle = "rgba(8,12,18,0.88)";
      ctx.fillRect(barX - 1, barY - 1, barW + 2, u.team === "ally" ? 7 : 5);
      ctx.fillStyle = u.team === "ally" ? "#2ea885" : (u.isBoss ? "#f59e0b" : (battle.squads[u.squadId]?.color || "#d64545"));
      ctx.fillRect(barX, barY, barW * Math.max(0, u.hp / u.maxHp), 3.5);
      if (u.team === "ally") {
        ctx.fillStyle = u.sp >= 100 ? "#fde047" : "#38bdf8";
        ctx.fillRect(barX, barY + 3.5, barW * Math.max(0, u.sp / u.maxSp), 2);
        if (interceptIds && interceptIds.has(u.id)) {
          ctx.fillStyle = "#fbbf24";
          ctx.font = "900 12px system-ui, sans-serif"; ctx.textAlign = "center";
          ctx.fillText("⚡", p.x + lx, barY - 4);
        } else if (swappableIds && swappableIds.has(u.id)) {
          ctx.fillStyle = "#34d399";
          ctx.font = "900 12px system-ui, sans-serif"; ctx.textAlign = "center";
          ctx.fillText("⇄", p.x + lx, barY - 4);
        }
      } else if (u.squadId && cam.zoom >= 0.72) {
        const sq = battle.squads[u.squadId];
        ctx.fillStyle = sq.alerted ? "#fca5a5" : "#94a3b8";
        ctx.font = "700 10px system-ui, sans-serif"; ctx.textAlign = "center";
        ctx.fillText(sq.alerted ? `${u.squadId.toUpperCase()}!` : `${u.squadId.toUpperCase()}`, p.x + lx, barY - 3);
      }
      // Subtle condition indicator dot right beside overhead bar
      ctx.fillStyle = band.color;
      ctx.beginPath();
      ctx.arc(barX + barW + 4.5, barY + 2, 2.3, 0, Math.PI * 2);
      ctx.fill();

      if (u.isBoss && battle.telegraph && battle.telegraph.casterId === u.id) {
        const sy = barY - 16;
        ctx.fillStyle = "rgba(8,12,18,0.9)"; ctx.fillRect(barX - 1, sy - 1, barW + 2, 6);
        ctx.fillStyle = "#38bdf8"; ctx.fillRect(barX, sy, barW * Math.max(0, battle.telegraph.chargeHp / battle.telegraph.maxChargeHp), 4);
        ctx.fillStyle = "#e0f2fe"; ctx.font = "700 10px ui-monospace, monospace"; ctx.textAlign = "center";
        ctx.fillText(`BREAK ${battle.telegraph.chargeHp}`, p.x, sy - 3);
      }
      ctx.restore();
    }

    function drawVFX() {
      for (const fx of vfx) {
        const p = fx.age / fx.life; if (p >= 1) continue;
        const alpha = 1 - p;
        ctx.save();
        const toSc = (wx, wy) => ({ x: view.w / 2 + (wx - cam.x) * cam.zoom, y: view.h / 2 + (wy - cam.y) * cam.zoom });
        if (fx.kind === "slash") {
          const sc = toSc(fx.wx, fx.wy);
          ctx.translate(sc.x, sc.y); ctx.rotate(fx.angle); ctx.scale(1.15 * cam.zoom, 0.52 * cam.zoom); ctx.globalAlpha = Math.max(0, alpha);
          ctx.strokeStyle = fx.color; ctx.lineWidth = (1 - p * 0.7) * 11; ctx.lineCap = "round";
          ctx.beginPath(); ctx.arc(0, 0, fx.radius * (0.75 + p * 0.35), -1.5 + p * 1.1, 0.5 + p * 0.6); ctx.stroke();
          ctx.strokeStyle = "#ffffff"; ctx.lineWidth = (1 - p * 0.75) * 3.5; ctx.stroke();
        } else if (fx.kind === "arrow") {
          const s1 = toSc(fx.wx1, fx.wy1), s2 = toSc(fx.wx2, fx.wy2);
          const arc = Math.sin(p * Math.PI) * 26 * cam.zoom;
          const cx = s1.x + (s2.x - s1.x) * p, cy = s1.y + (s2.y - s1.y) * p - arc;
          const prevP = Math.max(0, p - 0.14);
          const px = s1.x + (s2.x - s1.x) * prevP, py = s1.y + (s2.y - s1.y) * prevP - Math.sin(prevP * Math.PI) * 26 * cam.zoom;
          ctx.strokeStyle = fx.color; ctx.lineWidth = 2.6; ctx.lineCap = "round";
          ctx.beginPath(); ctx.moveTo(px, py); ctx.lineTo(cx, cy); ctx.stroke();
          ctx.fillStyle = "#ffffff"; ctx.beginPath(); ctx.arc(cx, cy, 2.5, 0, Math.PI * 2); ctx.fill();
        } else if (fx.kind === "ice") {
          const sc = toSc(fx.wx, fx.wy);
          ctx.translate(sc.x, sc.y); ctx.scale(cam.zoom, cam.zoom); ctx.globalAlpha = Math.max(0, alpha);
          for (let i = -1; i <= 1; i++) {
            const ox = i * 12, drop = (1 - Math.min(1, p * 2.5)) * 40;
            ctx.fillStyle = i === 0 ? "#f8fafc" : (fx.color || "#38bdf8");
            ctx.beginPath(); ctx.moveTo(ox, -24 - drop); ctx.lineTo(ox + 6, 4 - drop); ctx.lineTo(ox, 14 - drop); ctx.lineTo(ox - 6, 4 - drop); ctx.closePath(); ctx.fill();
          }
        } else if (fx.kind === "heal") {
          const sc = toSc(fx.wx, fx.wy - p * 22);
          ctx.translate(sc.x, sc.y); ctx.scale(cam.zoom, cam.zoom); ctx.globalAlpha = Math.max(0, alpha);
          ctx.strokeStyle = fx.color || "#4ade80"; ctx.lineWidth = 2.2;
          ctx.beginPath(); ctx.ellipse(0, 0, 18 + p * 16, 8 + p * 7, 0, 0, Math.PI * 2); ctx.stroke();
        } else if (fx.kind === "beam") {
          const s1 = toSc(fx.wx1, fx.wy1), s2 = toSc(fx.wx2, fx.wy2);
          ctx.globalAlpha = Math.max(0, alpha);
          ctx.strokeStyle = "#facc15"; ctx.lineWidth = (1 - p * 0.6) * 7 * cam.zoom;
          ctx.beginPath(); ctx.moveTo(s1.x, s1.y); ctx.lineTo(s2.x, s2.y); ctx.stroke();
          ctx.strokeStyle = "#ffffff"; ctx.lineWidth = (1 - p * 0.6) * 2 * cam.zoom; ctx.stroke();
        } else if (fx.kind === "shock") {
          const sc = toSc(fx.wx, fx.wy);
          ctx.translate(sc.x, sc.y); ctx.globalAlpha = Math.max(0, alpha);
          ctx.fillStyle = "rgba(239,68,68,0.45)";
          ctx.beginPath(); ctx.ellipse(0, 0, BASE_TILE_W * (0.28 + p * 0.35) * cam.zoom, BASE_TILE_H * (0.28 + p * 0.35) * cam.zoom, 0, 0, Math.PI * 2); ctx.fill();
          ctx.strokeStyle = "#fca5a5"; ctx.lineWidth = 2; ctx.stroke();
        } else if (fx.kind === "smoke") {
          const sc = toSc(fx.wx, fx.wy - p * 18);
          ctx.translate(sc.x, sc.y); ctx.globalAlpha = Math.max(0, alpha * 0.62);
          ctx.fillStyle = "#cbd5e1";
          ctx.beginPath();
          ctx.ellipse(-6 * cam.zoom, 0, (12 + p * 20) * cam.zoom, (7 + p * 10) * cam.zoom, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = "#94a3b8";
          ctx.beginPath();
          ctx.ellipse(8 * cam.zoom, -4 * cam.zoom, (10 + p * 18) * cam.zoom, (6 + p * 9) * cam.zoom, 0, 0, Math.PI * 2);
          ctx.fill();
        } else if (fx.kind === "dust") {
          const sc = toSc(fx.wx, fx.wy);
          ctx.translate(sc.x, sc.y); ctx.globalAlpha = Math.max(0, alpha * 0.45);
          ctx.fillStyle = "#cbd5e1";
          ctx.beginPath(); ctx.ellipse(0, 0, (6 + p * 8) * cam.zoom, (3 + p * 3.5) * cam.zoom, 0, 0, Math.PI * 2); ctx.fill();
        }
        ctx.restore();
      }
    }

    function drawDirectAttackBrackets() {
      if (flow !== "player" || (uiMode !== "move" && uiMode !== "menu") || directAttackTargets.length === 0) return;
      const pulse = reducedMotion ? 0 : Math.sin(animTime * 6.5) * 2.5 * cam.zoom;
      for (const enemy of directAttackTargets) {
        const v = ensureUnitVis(enemy);
        const p = isoToScreen(v.rgx, v.rgy, bilinearElev(v.rgx, v.rgy));
        const bw = (enemy.isBoss ? 28 : 22) * cam.zoom + pulse;
        const bh = (enemy.isBoss ? 34 : 26) * cam.zoom + pulse * 0.6;
        const cy = p.y - (enemy.isBoss ? 36 : 28) * cam.zoom;
        const arm = 7 * cam.zoom;
        const isHov = hoverTile && hoverTile.gx === enemy.gx && hoverTile.gy === enemy.gy;
        ctx.save();
        ctx.strokeStyle = isHov ? "#fde047" : "#f43f5e";
        ctx.lineWidth = isHov ? 2.4 : 1.9;
        ctx.lineCap = "square";
        ctx.beginPath();
        ctx.moveTo(p.x - bw, cy - bh + arm); ctx.lineTo(p.x - bw, cy - bh); ctx.lineTo(p.x - bw + arm, cy - bh);
        ctx.moveTo(p.x + bw - arm, cy - bh); ctx.lineTo(p.x + bw, cy - bh); ctx.lineTo(p.x + bw, cy - bh + arm);
        ctx.moveTo(p.x + bw, cy + bh - arm); ctx.lineTo(p.x + bw, cy + bh); ctx.lineTo(p.x + bw - arm, cy + bh);
        ctx.moveTo(p.x - bw + arm, cy + bh); ctx.lineTo(p.x - bw, cy + bh); ctx.lineTo(p.x - bw, cy + bh - arm);
        ctx.stroke();
        ctx.restore();
      }
    }

    function drawFacingArrows(u) {
      const p = isoToScreen(u.gx, u.gy, ELEV[u.gy][u.gx]);
      const hw = (BASE_TILE_W / 2) * cam.zoom;
      const hh = (BASE_TILE_H / 2) * cam.zoom;
      const activeDir = facingHoverDir || u.facing;
      const bob = reducedMotion ? 0 : Math.sin(animTime * 7) * 2.5 * cam.zoom;

      ctx.save();
      ctx.strokeStyle = "rgba(242, 201, 76, 0.55)";
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.ellipse(p.x, p.y, hw * 0.48, hh * 0.48, 0, 0, Math.PI * 2);
      ctx.stroke();

      for (const dir of DIR_ORDER) {
        const fv = DIR_VEC[dir];
        const isActive = dir === activeDir;
        const ux = (fv[0] - fv[1]) * hw;
        const uy = (fv[0] + fv[1]) * hh;
        const len = Math.hypot(ux, uy) || 1;
        const nx = ux / len, ny = uy / len;
        const px = -ny, py = nx;

        const baseDist = len * (isActive ? 1.35 : 1.18) + (isActive ? bob : 0);
        const cx = p.x + nx * baseDist;
        const cy = p.y + ny * baseDist;
        const tipDist = (isActive ? 19 : 15) * cam.zoom;
        const backDist = (isActive ? 9 : 7) * cam.zoom;
        const wingW = (isActive ? 13 : 10.5) * cam.zoom;

        ctx.beginPath();
        ctx.moveTo(cx + nx * tipDist, cy + ny * tipDist);
        ctx.lineTo(cx - nx * backDist + px * wingW, cy - ny * backDist + py * wingW);
        ctx.lineTo(cx - nx * (backDist * 0.35), cy - ny * (backDist * 0.35));
        ctx.lineTo(cx - nx * backDist - px * wingW, cy - ny * backDist - py * wingW);
        ctx.closePath();

        if (isActive) {
          ctx.shadowColor = "rgba(242, 201, 76, 0.85)";
          ctx.shadowBlur = 12;
          ctx.fillStyle = "#fde047";
          ctx.strokeStyle = "#ffffff";
          ctx.lineWidth = 2;
        } else {
          ctx.shadowBlur = 0;
          ctx.fillStyle = "rgba(15, 23, 42, 0.84)";
          ctx.strokeStyle = "rgba(242, 201, 76, 0.78)";
          ctx.lineWidth = 1.5;
        }
        ctx.fill();
        ctx.stroke();
      }
      ctx.restore();
    }

    function drawMinimap() {
      const cell = miniCanvas.width / GRID_SIZE;
      const elevCols = ["#1c2430", "#293444", "#39465a", "#4b556b"];
      for (let y = 0; y < GRID_SIZE; y++) {
        for (let x = 0; x < GRID_SIZE; x++) {
          mctx.fillStyle = elevCols[ELEV[y][x]];
          mctx.fillRect(x * cell, y * cell, cell, cell);
        }
      }
      mctx.fillStyle = "#94a3b8";
      for (const p of PILLARS) mctx.fillRect(p.gx * cell, p.gy * cell, cell, cell);

      if (flow === "deploy") {
        mctx.fillStyle = "rgba(56, 189, 248, 0.50)";
        for (const k of battle.deployZone) {
          const [gx, gy] = k.split(",").map(Number);
          mctx.fillRect(gx * cell, gy * cell, cell, cell);
        }
      }

      for (const sq of Object.values(battle.squads)) {
        if (sq.cleared) continue;
        const alive = getSquadLivingUnits(battle, sq.id);
        if (alive.length === 0) continue;
        const ax = alive.reduce((s, u) => s + u.gx, 0) / alive.length;
        const ay = alive.reduce((s, u) => s + u.gy, 0) / alive.length;
        const bx = (ax + 0.5) * cell, by = (ay + 0.5) * cell;

        mctx.save();
        if (sq.alerted) {
          const pulse = reducedMotion ? 1 : (Math.sin(animTime * 5.2) + 1) * 0.5;
          mctx.strokeStyle = sq.color || "#f43f5e";
          mctx.globalAlpha = 0.45 + pulse * 0.5;
          mctx.lineWidth = 1.6;
          mctx.beginPath(); mctx.arc(bx, by, (2.6 + pulse * 1.4) * cell, 0, Math.PI * 2); mctx.stroke();
        } else {
          mctx.strokeStyle = sq.id === "g5" ? "#f2c94c" : (sq.color || "#94a3b8");
          mctx.globalAlpha = sq.id === "g5" ? 0.78 : 0.45;
          mctx.lineWidth = 1.1;
          const r = 2.4 * cell;
          mctx.beginPath();
          if (sq.id === "g5") {
            mctx.moveTo(bx, by - r); mctx.lineTo(bx + r, by); mctx.lineTo(bx, by + r); mctx.lineTo(bx - r, by); mctx.closePath();
          } else mctx.arc(bx, by, r, 0, Math.PI * 2);
          mctx.stroke();
        }
        mctx.restore();
      }

      for (const u of getLivingUnits(battle)) {
        if (u.team === "ally") {
          mctx.fillStyle = u.id === battle.activeUnitId ? "#fde047" : "#34d399";
          mctx.fillRect(u.gx * cell - 0.5, u.gy * cell - 0.5, cell + 1, cell + 1);
        } else {
          const sq = battle.squads[u.squadId];
          mctx.fillStyle = u.isBoss ? "#f2c94c" : (sq?.alerted ? (sq.color || "#f43f5e") : "rgba(248, 113, 113, 0.65)");
          const pad = u.isBoss ? 1.2 : 0.2;
          mctx.fillRect(u.gx * cell - pad, u.gy * cell - pad, cell + pad * 2, cell + pad * 2);
        }
      }

      const centerSum = cam.y / (BASE_TILE_H / 2) + (GRID_SIZE - 1);
      const centerDiff = cam.x / (BASE_TILE_W / 2);
      const cgx = (centerSum + centerDiff) / 2, cgy = (centerSum - centerDiff) / 2;
      const spanX = (view.w / cam.zoom) / BASE_TILE_W * 0.55;
      const spanY = (view.h / cam.zoom) / BASE_TILE_H * 0.55;
      mctx.strokeStyle = "rgba(255, 255, 255, 0.85)"; mctx.lineWidth = 1.2;
      mctx.beginPath();
      mctx.moveTo((cgx - spanY) * cell, (cgy - spanY) * cell);
      mctx.lineTo((cgx + spanX) * cell, (cgy - spanX) * cell);
      mctx.lineTo((cgx + spanY) * cell, (cgy + spanY) * cell);
      mctx.lineTo((cgx - spanX) * cell, (cgy + spanX) * cell);
      mctx.closePath(); mctx.stroke();
    }

    function drawSealedGapBarriers() {
      const links = [...getSealedGapLinks("ally", battle), ...getSealedGapLinks("enemy", battle)];
      if (links.length === 0) return;
      const pulse = reducedMotion ? 0.85 : 0.72 + Math.sin(animTime * 4.2) * 0.22;
      const alphaScale = showExclusionZones ? 1 : 0.65;
      ctx.save();
      for (const link of links) {
        const p1 = isoToScreen(link.u1.gx, link.u1.gy, ELEV[link.u1.gy][link.u1.gx]);
        const p2 = isoToScreen(link.u2.gx, link.u2.gy, ELEV[link.u2.gy][link.u2.gx]);
        const pm = isoToScreen(link.gx, link.gy, ELEV[link.gy][link.gx]);
        if (pm.x < -80 || pm.x > view.w + 80 || pm.y < -80 || pm.y > view.h + 80) continue;

        const isAlly = link.team === "ally";
        const strokeCol = isAlly ? `rgba(56, 189, 248, ${(0.84 * pulse * alphaScale).toFixed(3)})` : `rgba(251, 146, 60, ${(0.88 * pulse * alphaScale).toFixed(3)})`;
        const glowCol = isAlly ? "rgba(56, 189, 248, 0.35)" : "rgba(249, 115, 22, 0.38)";

        // Luminous barrier cord linking the two phalanx anchors across the sealed gap
        ctx.strokeStyle = glowCol;
        ctx.lineWidth = Math.max(4, 6.5 * cam.zoom);
        ctx.lineCap = "round";
        ctx.beginPath();
        ctx.moveTo(p1.x, p1.y - 4 * cam.zoom);
        ctx.lineTo(pm.x, pm.y - 4 * cam.zoom);
        ctx.lineTo(p2.x, p2.y - 4 * cam.zoom);
        ctx.stroke();

        ctx.strokeStyle = strokeCol;
        ctx.lineWidth = Math.max(1.6, 2.4 * cam.zoom);
        ctx.beginPath();
        ctx.moveTo(p1.x, p1.y - 4 * cam.zoom);
        ctx.lineTo(pm.x, pm.y - 4 * cam.zoom);
        ctx.lineTo(p2.x, p2.y - 4 * cam.zoom);
        ctx.stroke();

        // Compact diamond lock glyph on the sealed midpoint tile
        const r = Math.max(4.5, 6.5 * cam.zoom);
        ctx.fillStyle = isAlly ? "rgba(14, 116, 144, 0.92)" : "rgba(154, 52, 18, 0.92)";
        ctx.strokeStyle = isAlly ? "#7dd3fc" : "#fdba74";
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(pm.x, pm.y - 4 * cam.zoom - r * 0.72);
        ctx.lineTo(pm.x + r, pm.y - 4 * cam.zoom);
        ctx.lineTo(pm.x, pm.y - 4 * cam.zoom + r * 0.72);
        ctx.lineTo(pm.x - r, pm.y - 4 * cam.zoom);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }
      ctx.restore();
    }

    function draw() {
      ctx.save();
      ctx.scale(view.dpr, view.dpr);
      let sx = 0, sy = 0;
      if (shakeTimer > 0 && !reducedMotion) {
        sx = Math.sin(animTime * 95) * shakeMag; sy = Math.cos(animTime * 78) * shakeMag * 0.65;
      }
      ctx.translate(sx, sy);

      const bg = ctx.createRadialGradient(view.w * 0.5, view.h * 0.25, 30, view.w * 0.5, view.h * 0.55, Math.max(view.w, view.h) * 0.85);
      bg.addColorStop(0, "#1c2433"); bg.addColorStop(0.55, "#101621"); bg.addColorStop(1, "#070b12");
      ctx.fillStyle = bg; ctx.fillRect(-12, -12, view.w + 24, view.h + 24);

      drawGateAndBraziers();

      const allyExSet = new Set(showExclusionZones ? getExclusionZoneTiles("ally", battle).map((t) => `${t.gx},${t.gy}`) : []);
      const enemyExSet = new Set(showExclusionZones ? getExclusionZoneTiles("enemy", battle).map((t) => `${t.gx},${t.gy}`) : []);

      for (let sum = 0; sum <= (GRID_SIZE - 1) * 2; sum++) {
        for (let gx = 0; gx < GRID_SIZE; gx++) {
          const gy = sum - gx;
          if (gy >= 0 && gy < GRID_SIZE) drawTile(gx, gy, allyExSet, enemyExSet);
        }
      }

      drawSealedGapBarriers();

      if (dimLevel > 0.01) {
        ctx.fillStyle = `rgba(6, 9, 14, ${dimLevel.toFixed(3)})`;
        ctx.fillRect(-12, -12, view.w + 24, view.h + 24);
      }

      const activeActor = getActiveUnit();
      const swappableIds = (flow === "player" && activeActor && activeActor.team === "ally")
        ? new Set(getNearTieSwappableAllies(activeActor, battle, 12).map((a) => a.id))
        : null;
      const interceptIds = (flow === "intercept" && pendingIntercept)
        ? new Set(pendingIntercept.allies.map((a) => a.id))
        : null;

      const entities = [];
      for (const d of BATTLEFIELD_DECOR) {
        const bias = d.gy < 0 ? -0.5 : (d.gy >= 31 ? 0.5 : 0);
        entities.push({ depth: d.gx + d.gy + bias, kind: "prop", obj: d });
      }
      for (const b of BRAZIERS) {
        if (isPillarTile(b.gx, b.gy)) continue;
        entities.push({
          depth: b.gx + b.gy - 0.02,
          kind: "prop",
          obj: { key: "brazier_lit", gx: b.gx, gy: b.gy, elev: ELEV[b.gy][b.gx], scale: 1.08, yOff: 0.20, glow: "rgba(251, 146, 60, 0.36)" },
        });
      }
      for (const p of PILLARS) entities.push({ depth: p.gx + p.gy, kind: "pillar", obj: p });
      for (const u of getLivingUnits(battle)) {
        const v = ensureUnitVis(u);
        entities.push({ depth: v.rgx + v.rgy + 0.05, kind: "unit", obj: u });
      }
      entities.sort((a, b) => a.depth - b.depth);
      for (const e of entities) {
        if (e.kind === "pillar") drawPillar(e.obj.gx, e.obj.gy);
        else if (e.kind === "prop") drawPropSprite(e.obj);
        else drawUnit(e.obj, swappableIds, interceptIds);
      }

      drawDirectAttackBrackets();
      drawHoverTileCostPill();
      if (flow === "player" && uiMode === "facing") {
        const u = getActiveUnit();
        if (u && u.placed) drawFacingArrows(u);
      }

      drawVFX();

      for (const pop of popups) {
        const p = pop.age / pop.life; if (p >= 1) continue;
        const alpha = p < 0.72 ? 1 : 1 - (p - 0.72) / 0.28;
        const scX = view.w / 2 + (pop.wx - cam.x) * cam.zoom;
        const scY = view.h / 2 + (pop.wy - cam.y) * cam.zoom - (reducedMotion ? 0 : p * 26);
        ctx.save(); ctx.globalAlpha = Math.max(0, alpha);
        ctx.font = pop.big ? "800 17px ui-monospace, SFMono-Regular, Menlo, monospace" : "700 13px ui-monospace, SFMono-Regular, Menlo, monospace";
        ctx.textAlign = "center"; ctx.lineWidth = 3.2; ctx.strokeStyle = "#06090e";
        ctx.strokeText(pop.text, scX, scY);
        ctx.fillStyle = pop.color; ctx.fillText(pop.text, scX, scY);
        ctx.restore();
      }
      ctx.restore();

      drawMinimap();
    }

    function tick(ts) {
      if (pausedByVisibility) { rafId = null; return; }
      if (!lastTs) lastTs = ts;
      const rawDt = Math.min(0.05, (ts - lastTs) / 1000);
      lastTs = ts;

      if (hitStopTimer > 0) {
        hitStopTimer = Math.max(0, hitStopTimer - rawDt);
        draw(); rafId = requestAnimationFrame(tick); return;
      }

      const dt = rawDt, animDt = rawDt * speedMult;
      animTime += dt;

      if (heldPanKeys.size > 0 && flow !== "dialogue") {
        let px = 0, py = 0;
        if (heldPanKeys.has("KeyW") || heldPanKeys.has("ArrowUp")) py -= 1;
        if (heldPanKeys.has("KeyS") || heldPanKeys.has("ArrowDown")) py += 1;
        if (heldPanKeys.has("KeyA") || heldPanKeys.has("ArrowLeft")) px -= 1;
        if (heldPanKeys.has("KeyD") || heldPanKeys.has("ArrowRight")) px += 1;
        if (px !== 0 || py !== 0) {
          cam.panLerp = false;
          const spd = 480 / cam.zoom;
          const cl = clampCamera(cam.x + px * spd * dt, cam.y + py * spd * dt);
          cam.x = cl.x; cam.y = cl.y; cam.targetX = cl.x; cam.targetY = cl.y;
        }
      }

      if (cam.panLerp) {
        const k = Math.min(1, dt * 8);
        cam.x += (cam.targetX - cam.x) * k;
        cam.y += (cam.targetY - cam.y) * k;
        if (Math.hypot(cam.targetX - cam.x, cam.targetY - cam.y) < 1) { cam.x = cam.targetX; cam.y = cam.targetY; cam.panLerp = false; }
      }
      cam.zoom += (cam.targetZoom - cam.zoom) * Math.min(1, dt * 10);

      positionFloatingOverlays();

      if (flow === "dialogue" && dlgScript[dlgIdx]) {
        const full = dlgScript[dlgIdx].text;
        if (dlgCharCount < full.length) {
          dlgCharTimer += dt;
          if (dlgCharTimer >= 0.02) { dlgCharTimer = 0; dlgCharCount = Math.min(full.length, dlgCharCount + 2); dlgText.textContent = full.slice(0, dlgCharCount); }
        }
      }

      if (bannerTimer > 0) { bannerTimer -= dt; if (bannerTimer <= 0) phaseBanner.classList.add("phase-banner-hidden"); }
      if (shakeTimer > 0) { shakeTimer = Math.max(0, shakeTimer - dt); if (shakeTimer === 0) shakeMag = 0; }

      for (const id of Object.keys(unitVis)) {
        const v = unitVis[id];
        if (v.flashTimer > 0) v.flashTimer = Math.max(0, v.flashTimer - animDt);
        if (v.poseTimer > 0) { v.poseTimer = Math.max(0, v.poseTimer - animDt); if (v.poseTimer === 0) v.pose = "idle"; }
      }
      for (const fx of vfx) fx.age += animDt;
      vfx = vfx.filter((fx) => fx.age < fx.life);
      for (const fl of tileFlashes) fl.age += dt;
      tileFlashes = tileFlashes.filter((fl) => fl.age < fl.life);
      for (const pop of popups) pop.age += dt;
      popups = popups.filter((pop) => pop.age < pop.life);

      if (animQueue.length > 0) {
        const task = animQueue[0];
        task.elapsed += animDt;
        task.step(animDt, task.elapsed, task);
        if (task.elapsed >= task.dur) animQueue.shift();
      }

      draw();
      rafId = requestAnimationFrame(tick);
    }

    function startLoop() { if (rafId !== null || pausedByVisibility) return; lastTs = 0; rafId = requestAnimationFrame(tick); }
    function stopLoop() { if (rafId !== null) { cancelAnimationFrame(rafId); rafId = null; } }

    // ---- Multi-Touch Canvas Pointer (Split-Move + Backtrack MV Refund / Direct Attack / Hex Hover-Bloom / Swap / Intercept) ----
    function isValidActionTarget(u, act, gx, gy) {
      if (!skillTargetTiles.some((t) => t.gx === gx && t.gy === gy)) return false;
      if (act.createSmoke) return true;
      const target = getUnitAt(battle, gx, gy);
      const isSelf = act.minRange === 0 && act.maxRange === 0;
      if (isSelf) return gx === u.gx && gy === u.gy;
      if (act.type === "heal" || act.type === "item") return Boolean(target && target.team === "ally");
      if (act.aoe === "single") return Boolean(target && target.team === "enemy");
      return true;
    }

    function triggerDirectBasicAttack(u, gx, gy, useTouchConfirm) {
      const basic = u.skills[0];
      if (!basic || !canUseSkill(u, basic)) return;
      clearHexTimers();
      hexMenu.open = false;
      hexMenu.pinned = false;
      hexMenu.ring = "root";
      if (useTouchConfirm) {
        selectedSkillId = basic.id;
        selectedItemId = null;
        uiMode = "target";
        pendingTarget = { gx, gy };
        hoverTile = { gx, gy };
        sfx.playTick(700, 0.04, 0.04); haptic(10);
        recomputeHighlights();
        updateHUD();
      } else {
        executeAction(u, basic, gx, gy);
      }
    }

    function handleCanvasTap(px, py, pointerType) {
      const useTouchConfirm = isTouchConfirmMode(pointerType);
      const u = getActiveUnit();

      // 1. In-Place 4-Way Isometric Facing Selection
      if (flow === "player" && uiMode === "facing" && u && u.team === "ally" && u.placed) {
        const sc = isoToScreen(u.gx, u.gy, ELEV[u.gy][u.gx]);
        const dir = pickFacingDirectionFromOffset(px - sc.x, py - sc.y, 22 * Math.max(0.75, cam.zoom));
        commitWaitWithFacing(dir);
        return;
      }

      const picked = pickTile(px, py, useTouchConfirm);
      if (!picked) {
        if (flow === "player" && uiMode === "target") {
          pendingTarget = null; hoverTile = null; openHexMenu("root", true);
        } else if (flow === "player" && (hexMenu.open || uiMode === "menu")) {
          closeHexMenu();
        } else if (inspectedUnitId) {
          closeInspectSheet();
        }
        return;
      }

      // 2. Enemy Initiative Intercept Phase (tap glowing amber ally to jump in with fatigue!)
      if (flow === "intercept" && pendingIntercept) {
        const clickedU = getUnitAt(battle, picked.gx, picked.gy);
        if (clickedU && pendingIntercept.allies.some((a) => a.id === clickedU.id)) {
          resolveEnemyIntercept(clickedU.id);
          return;
        }
        if (clickedU) {
          sfx.playTick(500, 0.04, 0.04); haptic(8);
          openInspectSheet(clickedU.id);
        }
        return;
      }

      // 3. Deployment Phase: Manual Placement & Explicit Unit Inspect
      if (flow === "deploy" && deployEditMode === "place") {
        const clickedU = getUnitAt(battle, picked.gx, picked.gy);
        const selU = getActiveUnit();
        if (clickedU && clickedU.team === "enemy") {
          sfx.playTick(420, 0.04, 0.04); haptic(8); openInspectSheet(clickedU.id); return;
        }
        if (battle.deployZone.has(`${picked.gx},${picked.gy}`)) {
          if (clickedU && clickedU.team === "ally") {
            sfx.playTick(680, 0.04, 0.04); haptic(8);
            selectDeployUnit(clickedU.id);
            openInspectSheet(clickedU.id);
            return;
          }
          if (selU && selU.team === "ally") {
            const wasUnplaced = !selU.placed;
            const ok = placeAllyUnit(battle, selU.id, picked.gx, picked.gy);
            if (ok) {
              syncAllVisPositions(); sfx.playStep(); haptic(12);
              if (wasUnplaced) {
                const nextUnplaced = getAllAllies(battle).find((a) => !a.placed);
                if (nextUnplaced) selectedUnitId = nextUnplaced.id;
              }
              updateHUD(); return;
            }
          }
        } else {
          if (inspectedUnitId) closeInspectSheet();
          sfx.playTick(240, 0.05, 0.04); haptic(10);
          flashInvalidTile(picked.gx, picked.gy, "#f2c94c");
        }
        return;
      }

      if (flow !== "player") return;

      // 4. Skill / Potion / Tool Targeting Mode
      if (uiMode === "target" && u && u.team === "ally") {
        const act = getSelectedAction();
        if (act && isValidActionTarget(u, act, picked.gx, picked.gy)) {
          if (useTouchConfirm) {
            if (pendingTarget && pendingTarget.gx === picked.gx && pendingTarget.gy === picked.gy) {
              executeAction(u, act, picked.gx, picked.gy);
              return;
            }
            pendingTarget = { gx: picked.gx, gy: picked.gy };
            hoverTile = { gx: picked.gx, gy: picked.gy };
            sfx.playTick(700, 0.04, 0.04); haptic(10);
            updateForecast();
            return;
          }
          executeAction(u, act, picked.gx, picked.gy);
          return;
        }
        pendingTarget = null; hoverTile = null;
        sfx.playTick(400, 0.035, 0.035);
        openHexMenu("root", true);
        return;
      }

      // 5. Unified Move & Hex Radial Menu Mode (1-click movement works even while hover-bloom is open!)
      if (u && u.team === "ally" && directAttackTargets.some((e) => e.gx === picked.gx && e.gy === picked.gy)) {
        triggerDirectBasicAttack(u, picked.gx, picked.gy, useTouchConfirm);
        return;
      }

      const clickedUnit = getUnitAt(battle, picked.gx, picked.gy);
      if (clickedUnit) {
        if (u && clickedUnit.id === u.id && u.team === "ally") {
          sfx.playTick(680, 0.04, 0.045); haptic(8);
          if (hexMenu.open && hexMenu.pinned && hexMenu.ring === "root") closeHexMenu();
          else openHexMenu("root", true);
          return;
        }
        if (u && u.team === "ally" && clickedUnit.team === "ally") {
          const swappable = getNearTieSwappableAllies(u, battle, 12);
          if (swappable.some((a) => a.id === clickedUnit.id)) {
            handleAllyCTBSwapUI(clickedUnit.id);
            return;
          }
        }
        sfx.playTick(clickedUnit.team === "ally" ? 680 : 420, 0.045, 0.05); haptic(8);
        openInspectSheet(clickedUnit.id);
        return;
      }

      if (u && u.team === "ally") {
        const reachTile = reachableTiles.find((t) => t.gx === picked.gx && t.gy === picked.gy);
        if (reachTile) {
          const path = findPath(u.gx, u.gy, picked.gx, picked.gy, u, battle);
          if (path.length === 0) return;
          clearHexTimers(); hexMenu.open = false; hexMenu.pinned = false; hexMenu.ring = "root"; uiMode = "move";
          flow = "anim"; reachableTiles = []; directAttackTargets = []; pendingTarget = null;
          haptic(10);
          updateHUD();
          enqueueWalk(u, path);
          enqueue({
            dur: 0.02, elapsed: 0,
            step(dt, t, task) {
              if (task._done) return;
              task._done = true;
              const mvRes = applyMoveOutcome(u, picked.gx, picked.gy, reachTile.anchorCost);
              if (mvRes.deltaMv > 0) clearSwapWindow(battle);
              if (mvRes.refunded > 0) {
                sfx.playTick(760, 0.05, 0.05);
                addPopup(u.gx, u.gy, `+${mvRes.refunded} MV ↩`, "#38bdf8", false, 0, -72);
              } else if (mvRes.deltaMv > 0) {
                addPopup(u.gx, u.gy, `-${mvRes.deltaMv} MV`, "#94a3b8", false, 0, -72);
              }
              flow = "player";
              handleSquadTransitions();
              recomputeHighlights();
              if (u.mv < 7 && canAffordAnyAction(u)) {
                openHexMenu("root", true);
              } else {
                updateHUD();
              }
            },
          });
          return;
        }
        if (isHostileOrthogonalTile(picked.gx, picked.gy, u.team, battle) || isSealedFormationGap(picked.gx, picked.gy, u.team, battle)) {
          sfx.playTick(220, 0.06, 0.05); haptic(12);
          flashInvalidTile(picked.gx, picked.gy, "#f97316");
          return;
        }
        if (hexMenu.open || uiMode === "menu") {
          sfx.playTick(440, 0.03, 0.03);
          closeHexMenu();
        } else if (inspectedUnitId) {
          closeInspectSheet();
        }
      }
    }

    canvas.addEventListener("contextmenu", (e) => {
      e.preventDefault();
      if (flow === "deploy" && deployEditMode === "place") {
        const rect = canvas.getBoundingClientRect();
        const picked = pickTile(e.clientX - rect.left, e.clientY - rect.top);
        if (!picked) return;
        const u = getUnitAt(battle, picked.gx, picked.gy);
        if (u && u.team === "ally") {
          unplaceAllyUnit(battle, u.id);
          syncAllVisPositions(); sfx.playTick(400, 0.04, 0.04);
          selectedUnitId = u.id; updateHUD();
        }
        return;
      }
      if (flow === "player") stepBackPlayerUI();
    });

    canvas.addEventListener("pointerdown", (e) => {
      sfx.unlock();
      if (e.pointerType === "mouse" && e.button === 2) return;
      if (e.pointerType === "mouse" && e.button !== 0) return;

      try { canvas.setPointerCapture(e.pointerId); } catch (_) {}
      activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY, pointerType: e.pointerType });

      if (activePointers.size === 2) {
        const pts = [...activePointers.values()];
        const rect = canvas.getBoundingClientRect();
        const midX = (pts[0].x + pts[1].x) / 2 - rect.left;
        const midY = (pts[0].y + pts[1].y) / 2 - rect.top;
        pinchStartDist = Math.max(8, Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y));
        pinchStartZoom = cam.zoom;
        pinchWorldX = (midX - view.w / 2) / cam.zoom + cam.x;
        pinchWorldY = (midY - view.h / 2) / cam.zoom + cam.y;
        isPinching = true; pinchSuppressedTap = true; isDraggingCam = false; paintDragVal = null; cam.panLerp = false;
        return;
      }

      if (activePointers.size > 2) return;

      primaryPointerId = e.pointerId;
      isDraggingCam = false; pinchSuppressedTap = false; paintDragVal = null;
      dragStartX = e.clientX; dragStartY = e.clientY;
      camStartX = cam.x; camStartY = cam.y;

      if (flow === "deploy" && deployEditMode === "zone" && zoneBrushAction !== "pan") {
        const rect = canvas.getBoundingClientRect();
        const picked = pickTile(e.clientX - rect.left, e.clientY - rect.top, e.pointerType !== "mouse");
        paintDragVal = zoneBrushAction === "add";
        if (picked && isValidCustomDeployPaintTile(picked.gx, picked.gy, battle)) {
          const k = `${picked.gx},${picked.gy}`;
          if (battle.deployZone.has(k) !== paintDragVal) {
            toggleCustomDeployTile(battle, picked.gx, picked.gy, paintDragVal);
            battle.zonePreset = "custom";
            syncAllVisPositions(); sfx.playTick(paintDragVal ? 680 : 420, 0.03, 0.035); haptic(6);
            updateHUD();
          }
        }
      }
    });

    canvas.addEventListener("pointermove", (e) => {
      const rect = canvas.getBoundingClientRect();
      const px = e.clientX - rect.left, py = e.clientY - rect.top;

      if (activePointers.has(e.pointerId)) {
        activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY, pointerType: e.pointerType });
      }

      if (isPinching && activePointers.size >= 2) {
        const pts = [...activePointers.values()];
        const curDist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
        const midX = (pts[0].x + pts[1].x) / 2 - rect.left;
        const midY = (pts[0].y + pts[1].y) / 2 - rect.top;
        const next = computePinchCameraState(
          pinchStartZoom, pinchWorldX, pinchWorldY,
          pinchStartDist, curDist, midX, midY, view.w, view.h, MIN_ZOOM, MAX_ZOOM
        );
        const cl = clampCamera(next.x, next.y);
        cam.zoom = next.zoom; cam.targetZoom = next.zoom;
        cam.x = cl.x; cam.y = cl.y; cam.targetX = cl.x; cam.targetY = cl.y;
        cam.panLerp = false;
        return;
      }

      if (primaryPointerId === e.pointerId && !pinchSuppressedTap) {
        if (flow === "deploy" && deployEditMode === "zone" && paintDragVal !== null) {
          const picked = pickTile(px, py, e.pointerType !== "mouse");
          if (picked && isValidCustomDeployPaintTile(picked.gx, picked.gy, battle)) {
            const k = `${picked.gx},${picked.gy}`;
            if (battle.deployZone.has(k) !== paintDragVal) {
              toggleCustomDeployTile(battle, picked.gx, picked.gy, paintDragVal);
              battle.zonePreset = "custom"; syncAllVisPositions(); updateHUD();
            }
          }
          return;
        }
        const dragThreshold = e.pointerType === "mouse" ? 7 : 11;
        const dist = Math.hypot(e.clientX - dragStartX, e.clientY - dragStartY);
        if (dist > dragThreshold && !isDraggingCam) {
          isDraggingCam = true;
          clearHexTimers();
          updateCanvasCursor();
        }
        if (isDraggingCam) {
          cam.panLerp = false;
          const cl = clampCamera(camStartX - (e.clientX - dragStartX) / cam.zoom, camStartY - (e.clientY - dragStartY) / cam.zoom);
          cam.x = cl.x; cam.y = cl.y; cam.targetX = cl.x; cam.targetY = cl.y;
          return;
        }
      }

      if (flow === "player" && uiMode === "facing" && e.pointerType === "mouse" && !isDraggingCam) {
        const u = getActiveUnit();
        if (u && u.placed) {
          const sc = isoToScreen(u.gx, u.gy, ELEV[u.gy][u.gx]);
          const dir = pickFacingDirectionFromOffset(px - sc.x, py - sc.y, 22 * Math.max(0.75, cam.zoom));
          if (dir !== "center") {
            facingHoverDir = dir;
            u.facing = dir;
          }
        }
        return;
      }

      if (e.pointerType === "mouse" && !pendingTarget && px >= 0 && py >= 0 && px <= rect.width && py <= rect.height) {
        const picked = pickTile(px, py, false);
        const changed = picked?.gx !== hoverTile?.gx || picked?.gy !== hoverTile?.gy;
        hoverTile = picked;
        if (changed) {
          updateForecast();
          updateCanvasCursor();
        }

        // v8 PC Hover-Bloom on active ally (dwell 210ms opens root hex ring; leaves cleanly if unpinned)
        if (flow === "player" && (uiMode === "move" || uiMode === "menu") && !isDraggingCam) {
          const u = getActiveUnit();
          if (u && u.team === "ally" && u.placed) {
            const sc = isoToScreen(u.gx, u.gy, ELEV[u.gy][u.gx]);
            const onActiveUnit = (picked && picked.gx === u.gx && picked.gy === u.gy)
              || Math.hypot(px - sc.x, py - (sc.y - 26 * cam.zoom)) <= 36;
            if (onActiveUnit) {
              if (hexMenu.closeTimer) { clearTimeout(hexMenu.closeTimer); hexMenu.closeTimer = null; }
              if (!hexMenu.open) scheduleHexOpen();
            } else {
              if (hexMenu.openTimer) { clearTimeout(hexMenu.openTimer); hexMenu.openTimer = null; }
              if (hexMenu.open && !hexMenu.pinned && !hexMenu.overMenu && hexMenu.ring === "root") {
                const cx = parseFloat(hexRadialMenu.style.left) || sc.x;
                const cy = parseFloat(hexRadialMenu.style.top) || (sc.y - 26 * cam.zoom);
                if (Math.hypot(px - cx, py - cy) > 128) scheduleHexClose();
              }
            }
          }
        }
      }
    });

    canvas.addEventListener("pointerleave", () => {
      if (hexMenu.openTimer) { clearTimeout(hexMenu.openTimer); hexMenu.openTimer = null; }
      if (!pendingTarget && hoverTile) {
        hoverTile = null;
        updateForecast();
      }
      updateCanvasCursor();
      if (hexMenu.open && !hexMenu.pinned && !hexMenu.overMenu && hexMenu.ring === "root") {
        scheduleHexClose();
      }
    });

    function finishCanvasPointer(e, canceled = false) {
      try { if (canvas.hasPointerCapture(e.pointerId)) canvas.releasePointerCapture(e.pointerId); } catch (_) {}
      activePointers.delete(e.pointerId);
      if (activePointers.size < 2) isPinching = false;

      if (e.pointerId !== primaryPointerId) {
        if (activePointers.size === 0) pinchSuppressedTap = false;
        return;
      }

      const wasDrag = isDraggingCam;
      const wasPaint = paintDragVal !== null;
      const wasPinch = pinchSuppressedTap;
      primaryPointerId = null; isDraggingCam = false; paintDragVal = null;
      if (activePointers.size === 0) pinchSuppressedTap = false;
      updateCanvasCursor();

      if (canceled || wasDrag || wasPaint || wasPinch) return;
      if (e.pointerType === "mouse" && e.button !== 0) return;

      const rect = canvas.getBoundingClientRect();
      const px = e.clientX - rect.left, py = e.clientY - rect.top;
      if (px < 0 || py < 0 || px > rect.width || py > rect.height) return;
      handleCanvasTap(px, py, e.pointerType);
    }

    canvas.addEventListener("pointerup", (e) => finishCanvasPointer(e, false));
    canvas.addEventListener("pointercancel", (e) => finishCanvasPointer(e, true));

    canvas.addEventListener("wheel", (e) => {
      e.preventDefault();
      setZoom(cam.targetZoom + (e.deltaY < 0 ? 0.12 : -0.12));
    }, { passive: false });

    // Interactive Minimap Drag
    function jumpFromMinimap(e) {
      const rect = miniCanvas.getBoundingClientRect();
      const gx = Math.max(0, Math.min(GRID_SIZE - 1, ((e.clientX - rect.left) / rect.width) * GRID_SIZE));
      const gy = Math.max(0, Math.min(GRID_SIZE - 1, ((e.clientY - rect.top) / rect.height) * GRID_SIZE));
      focusCameraOnTile(gx, gy, true);
    }
    miniCanvas.addEventListener("pointerdown", (e) => {
      e.stopPropagation(); sfx.unlock();
      miniDragging = true; miniPointerId = e.pointerId;
      try { miniCanvas.setPointerCapture(e.pointerId); } catch (_) {}
      jumpFromMinimap(e);
    });
    miniCanvas.addEventListener("pointermove", (e) => { if (miniDragging && e.pointerId === miniPointerId) jumpFromMinimap(e); });
    function endMiniDrag(e) {
      if (e.pointerId !== miniPointerId) return;
      miniDragging = false; miniPointerId = null;
      try { if (miniCanvas.hasPointerCapture(e.pointerId)) miniCanvas.releasePointerCapture(e.pointerId); } catch (_) {}
    }
    miniCanvas.addEventListener("pointerup", endMiniDrag);
    miniCanvas.addEventListener("pointercancel", endMiniDrag);

    // ---- Hex Radial Menu, Intercept Bar, Character Sheet & Control Bindings ----
    function stepBackPlayerUI() {
      if (flow !== "player") return;
      if (uiMode === "facing") {
        sfx.playTick(420, 0.035, 0.04);
        cancelFacingSelection();
      } else if (uiMode === "target") {
        sfx.playTick(420, 0.035, 0.04);
        pendingTarget = null; hoverTile = null;
        openHexMenu("root", true);
      } else if (hexMenu.open || uiMode === "menu") {
        sfx.playTick(420, 0.035, 0.04);
        if (hexMenu.ring !== "root") switchHexRing("root");
        else closeHexMenu();
      } else if (inspectedUnitId) {
        sfx.playTick(420, 0.035, 0.04);
        closeInspectSheet();
      }
    }

    hexRadialMenu.addEventListener("pointerenter", () => {
      hexMenu.overMenu = true;
      clearHexTimers();
    });
    hexRadialMenu.addEventListener("pointerleave", () => {
      hexMenu.overMenu = false;
      scheduleHexClose();
    });
    hexCenterHub.addEventListener("click", (e) => {
      e.stopPropagation(); sfx.unlock();
      if (flow !== "player") return;
      if (hexMenu.ring !== "root") {
        sfx.playTick(480, 0.04, 0.045); haptic(8);
        switchHexRing("root");
      } else {
        sfx.playTick(420, 0.035, 0.04); haptic(8);
        closeHexMenu();
      }
    });

    btnInterceptPass.addEventListener("click", (e) => {
      e.stopPropagation(); sfx.unlock();
      sfx.playTick(440, 0.04, 0.04); haptic(8);
      resolveEnemyIntercept(null);
    });

    activeActorChip.addEventListener("click", (e) => {
      e.stopPropagation(); sfx.unlock(); sfx.playTick(680, 0.04, 0.04); haptic(8);
      const actor = getActiveUnit();
      if (actor) openInspectSheet(actor.id, false);
    });

    btnSheetClose.addEventListener("click", (e) => {
      e.stopPropagation(); sfx.unlock(); sfx.playTick(420, 0.035, 0.04); haptic(8);
      closeInspectSheet();
    });

    btnCancelAction.addEventListener("click", (e) => {
      e.stopPropagation(); sfx.unlock(); haptic(8);
      stepBackPlayerUI();
    });

    btnFcConfirm.addEventListener("click", (e) => {
      e.stopPropagation(); sfx.unlock();
      const u = getActiveUnit();
      const act = uiMode === "target" ? getSelectedAction() : (u ? u.skills[0] : null);
      if (flow === "player" && u && act && pendingTarget) {
        if (uiMode !== "target" || isValidActionTarget(u, act, pendingTarget.gx, pendingTarget.gy)) {
          executeAction(u, act, pendingTarget.gx, pendingTarget.gy);
        }
      }
    });
    btnFcCancel.addEventListener("click", (e) => {
      e.stopPropagation(); sfx.unlock(); sfx.playTick(400, 0.04, 0.04);
      pendingTarget = null; hoverTile = null;
      const act = getSelectedAction();
      if (act && act.minRange === 0 && act.maxRange === 0) openHexMenu("root", true);
      else updateForecast();
    });

    btnMinimapToggle.addEventListener("click", () => {
      sfx.unlock(); sfx.playTick(600, 0.04, 0.04); haptic(8);
      mobileMinimapOpen = !mobileMinimapOpen;
      syncMinimapDrawer();
    });
    btnMinimapClose.addEventListener("click", () => { mobileMinimapOpen = false; syncMinimapDrawer(); });

    dialogueOverlay.addEventListener("click", advanceDialogue);
    btnDlgSkip.addEventListener("click", (e) => { e.stopPropagation(); sfx.unlock(); finishDialogue(); });

    function rotateSelected(delta) {
      const u = getActiveUnit();
      if ((flow !== "player" && flow !== "deploy") || !u || u.team !== "ally" || !u.placed) return;
      sfx.unlock(); u.facing = rotateFacing(u.facing, delta);
      if (uiMode === "facing") facingHoverDir = u.facing;
      sfx.playTick(600, 0.035, 0.04); haptic(8); updateHUD();
    }

    btnDeployRot.addEventListener("click", (e) => { e.stopPropagation(); rotateSelected(1); });
    btnDeployUnplace.addEventListener("click", (e) => {
      e.stopPropagation();
      if (flow !== "deploy") return;
      const u = getActiveUnit();
      if (!u || u.team !== "ally" || !u.placed) return;
      sfx.unlock(); unplaceAllyUnit(battle, u.id);
      syncAllVisPositions(); sfx.playTick(400, 0.04, 0.04); haptic(10);
      updateHUD();
    });

    btnToggleBrush.addEventListener("click", () => {
      if (flow !== "deploy") return;
      sfx.unlock(); sfx.playTick(600, 0.04, 0.04); haptic(8);
      deployEditMode = deployEditMode === "zone" ? "place" : "zone";
      updateHUD();
    });
    btnBrushAdd.addEventListener("click", () => { zoneBrushAction = "add"; haptic(8); updateHUD(); });
    btnBrushErase.addEventListener("click", () => { zoneBrushAction = "erase"; haptic(8); updateHUD(); });
    btnBrushPan.addEventListener("click", () => { zoneBrushAction = "pan"; haptic(8); updateHUD(); });
    document.querySelectorAll("[data-zone]").forEach((btn) => {
      btn.addEventListener("click", () => {
        if (flow !== "deploy") return;
        sfx.unlock(); sfx.playTick(640, 0.04, 0.05); haptic(8);
        battle.zonePreset = btn.dataset.zone;
        battle.deployZone = buildZonePreset(battle.zonePreset);
        for (const a of getAllAllies(battle)) {
          if (a.placed && !battle.deployZone.has(`${a.gx},${a.gy}`)) unplaceAllyUnit(battle, a.id);
        }
        syncAllVisPositions();
        focusCameraOnZone(battle.zonePreset);
        updateHUD();
      });
    });
    btnQuickPlace.addEventListener("click", () => {
      if (flow !== "deploy") return;
      sfx.unlock(); sfx.playStep(); haptic(12);
      deployEditMode = "place";
      autoFillDeployment(battle); syncAllVisPositions(); updateHUD();
    });
    btnClearPlace.addEventListener("click", () => {
      if (flow !== "deploy") return;
      sfx.unlock(); sfx.playTick(400, 0.04, 0.04); haptic(10);
      for (const a of getAllAllies(battle)) unplaceAllyUnit(battle, a.id);
      selectedUnitId = "shield"; syncAllVisPositions(); updateHUD();
    });
    btnStartBattle.addEventListener("click", startBattleFromDeploy);

    btnZoomOut.addEventListener("click", () => setZoom(cam.targetZoom - 0.16));
    btnZoomIn.addEventListener("click", () => setZoom(cam.targetZoom + 0.16));
    btnCamAllies.addEventListener("click", () => {
      haptic(8);
      const act = getActiveUnit();
      if (act && act.placed) focusCameraOnTile(act.gx, act.gy, false);
      else {
        const placed = getLivingUnits(battle, "ally");
        if (placed.length > 0) focusCameraOnTile(placed[0].gx, placed[0].gy, false);
        else focusCameraOnZone(battle.zonePreset);
      }
    });

    btnZoc.addEventListener("click", () => { showExclusionZones = !showExclusionZones; haptic(8); updateHUD(); });
    btnSpeed.addEventListener("click", () => { speedMult = speedMult === 1 ? 2 : speedMult === 2 ? 3 : 1; haptic(8); updateHUD(); });
    btnDiffStd.addEventListener("click", () => resetGame("standard"));
    btnDiffTac.addEventListener("click", () => resetGame("tactical"));
    btnBgm.addEventListener("click", () => { sfx.unlock(); sfx.toggleBgm(); updateHUD(); });
    btnAudio.addEventListener("click", () => { sfx.unlock(); sfx.toggleSfx(); updateHUD(); });
    btnRestart.addEventListener("click", () => resetGame(difficulty));
    btnRetry.addEventListener("click", () => resetGame(difficulty));
    btnEndTurn.addEventListener("click", () => {
      sfx.unlock();
      if (flow !== "player") return;
      sfx.playTick(540, 0.05, 0.05); haptic(10);
      if (uiMode === "facing") commitWaitWithFacing("center");
      else enterFacingSelection();
    });

    document.addEventListener("touchstart", () => sfx.unlock(), { once: true, passive: true });

    const PAN_CODES = new Set(["KeyW", "KeyA", "KeyS", "KeyD", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"]);
    window.addEventListener("keydown", (e) => {
      if (PAN_CODES.has(e.code) && flow !== "dialogue") {
        e.preventDefault(); heldPanKeys.add(e.code); return;
      }
      if (flow === "dialogue") {
        if (e.code === "Enter" || e.code === "Space") { e.preventDefault(); advanceDialogue(); }
        return;
      }
      if (e.code === "Equal" || e.code === "NumpadAdd") { setZoom(cam.targetZoom + 0.14); return; }
      if (e.code === "Minus" || e.code === "NumpadSubtract") { setZoom(cam.targetZoom - 0.14); return; }
      if (flow === "intercept") {
        if (e.code === "Escape" || e.code === "Space" || e.code === "Enter") {
          e.preventDefault(); resolveEnemyIntercept(null);
        }
        return;
      }
      if (flow === "deploy") {
        if (e.code === "KeyQ") rotateSelected(-1);
        else if (e.code === "KeyR") rotateSelected(1);
        else if (e.code === "Escape" && inspectedUnitId) closeInspectSheet();
        return;
      }
      if (flow !== "player") return;
      if (e.code === "Escape") { stepBackPlayerUI(); }
      else if (e.code === "KeyI") {
        const u = getActiveUnit();
        if (inspectedUnitId) closeInspectSheet();
        else if (u) openInspectSheet(u.id, false);
      } else if (e.code === "KeyE") {
        if (uiMode === "facing") commitWaitWithFacing("center");
        else enterFacingSelection();
      } else if (e.code === "KeyQ") rotateSelected(-1);
      else if (e.code === "KeyR") rotateSelected(1);
      else if (["Digit1", "Digit2", "Digit3", "Digit4", "Digit5"].includes(e.code)) {
        const u = getActiveUnit();
        if (!u || u.team !== "ally") return;
        const sk = u.skills[Number(e.code.slice(-1)) - 1];
        if (sk && canUseSkill(u, sk)) {
          sfx.unlock(); sfx.playTick(720, 0.04, 0.05);
          if (uiMode === "target" && selectedSkillId === sk.id) openHexMenu("root", true);
          else enterActionTargeting(sk);
        }
      }
    });
    window.addEventListener("keyup", (e) => heldPanKeys.delete(e.code));
    window.addEventListener("blur", () => {
      heldPanKeys.clear();
      activePointers.clear();
      primaryPointerId = null; isDraggingCam = false; isPinching = false; pinchSuppressedTap = false; paintDragVal = null;
      miniDragging = false; miniPointerId = null;
    });

    document.addEventListener("visibilitychange", () => sfx.setHidden(document.hidden || pausedByVisibility));
    window.matchMedia("(prefers-reduced-motion: reduce)").addEventListener("change", (ev) => { reducedMotion = ev.matches; });

    if ("contentVisibility" in document.documentElement.style) {
      stageWrapper.addEventListener("contentvisibilityautostatechange", (event) => {
        pausedByVisibility = Boolean(event.skipped);
        sfx.setHidden(document.hidden || pausedByVisibility);
        if (pausedByVisibility) stopLoop(); else startLoop();
      });
    } else {
      new IntersectionObserver((entries) => {
        for (const entry of entries) {
          pausedByVisibility = !entry.isIntersecting;
          sfx.setHidden(document.hidden || pausedByVisibility);
          if (pausedByVisibility) stopLoop(); else startLoop();
        }
      }, { rootMargin: "200px" }).observe(stageWrapper);
    }

    new ResizeObserver(resizeCanvas).observe(canvas.parentElement);

    initVisuals();
    resizeCanvas();
    if (view.w < 540) { cam.zoom = 0.86; cam.targetZoom = 0.86; }
    syncMinimapDrawer();
    focusCameraOnTile(15.5, 24, true);
    startDialogue(DIALOGUES.opening, () => enterDeployPhase());
    startLoop();
  })();
}

