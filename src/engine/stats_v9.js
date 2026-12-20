/*
 * 성흔의 잔영 — 흑성 대요새 공성전 (v9 Engine Module 2/4: 8-Stat, Equipment & Multi-Factor Profile Engine)
 * Pure logic module: zero DOM / Canvas dependencies.
 * Safe for both Node.js CommonJS and browser concatenation after map_v9.js.
 */

const _STATS_MAP = (typeof globalThis !== "undefined" && globalThis.__V9_MAP__)
  || (typeof require === "function" ? require("./map_v9") : {});

function _sClamp(v, lo, hi) {
  return _STATS_MAP.clamp ? _STATS_MAP.clamp(v, lo, hi) : Math.max(lo, Math.min(hi, v));
}

function _statsIsAnySquadAlerted(state) {
  if (!state || !state.squads || !Array.isArray(state.units)) return false;
  return Object.values(state.squads).some((sq) =>
    sq.alerted && !sq.cleared && state.units.some((u) => u.team === "enemy" && u.hp > 0 && u.squadId === sq.id)
  );
}

function _statsIsPhalanxShielded(unit, state) {
  if (!unit || !state || unit.team !== "ally" || unit.id === "shield" || !Array.isArray(state.units)) return false;
  return state.units.some((o) =>
    o.id === "shield" && o.hp > 0 && o.placed !== false && !o.retired &&
    Math.abs(o.gx - unit.gx) + Math.abs(o.gy - unit.gy) === 1
  );
}

// ---- 8 Core Stats Metadata (for Detailed Stats Modal) ----
const STAT_META = [
  { key: "vit", label: "체력",   short: "VIT", color: "#ef4444", desc: "생존·물리방어·부활속도" },
  { key: "str", label: "근력",   short: "STR", color: "#f97316", desc: "물리화력·방어자세·치명배수" },
  { key: "dex", label: "기량",   short: "DEX", color: "#eab308", desc: "명중·관통·치명률·AP 회복" },
  { key: "agi", label: "민첩",   short: "AGI", color: "#10b981", desc: "CT 속도·기동력·회피율" },
  { key: "end", label: "지구력", short: "END", color: "#14b8a6", desc: "물리방어·피로저항·MV/AP 지속" },
  { key: "int", label: "지능",   short: "INT", color: "#38bdf8", desc: "마법화력·마법저항·AP 상한" },
  { key: "wil", label: "의지",   short: "WIL", color: "#a855f7", desc: "정신저항·피로저항·SP·부활" },
  { key: "luk", label: "행운",   short: "LUK", color: "#f2c94c", desc: "치명률·편향피해·회피·정신저항" },
];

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

// ---- 4 Armor Materials ----
const ARMOR_DEFS = {
  plate: {
    key: "plate", label: "중갑", color: "#94a3b8", weight: 2,
    physDefBonus: 10, magResBonus: -6, mentalResBonus: 2,
    mvMult: 0.84, ctMult: 0.87, evadeMod: -8, critMod: -2, apRegenMult: 0.96, spRegenMult: 1.02, uphillExtra: 1,
    resist: { blunt: 0.88, slash: 0.68, pierce: 0.74, arcane: 1.22, hex: 1.18, stigma: 1.12, illusion: 1.05, dominion: 1.00, emotion: 1.00 },
  },
  leather: {
    key: "leather", label: "가죽", color: "#d97706", weight: 1,
    physDefBonus: 5, magResBonus: 0, mentalResBonus: 0,
    mvMult: 1.06, ctMult: 1.05, evadeMod: 6, critMod: 5, apRegenMult: 1.04, spRegenMult: 1.00, uphillExtra: 0,
    resist: { blunt: 0.92, slash: 0.96, pierce: 1.08, arcane: 1.00, hex: 1.04, stigma: 1.00, illusion: 1.00, dominion: 1.00, emotion: 1.00 },
  },
  cloth: {
    key: "cloth", label: "천갑", color: "#34d399", weight: 0,
    physDefBonus: 1, magResBonus: 4, mentalResBonus: 2,
    mvMult: 1.15, ctMult: 1.11, evadeMod: 11, critMod: 4, apRegenMult: 1.10, spRegenMult: 1.04, uphillExtra: -1,
    resist: { blunt: 0.95, slash: 1.22, pierce: 1.15, arcane: 0.92, hex: 0.94, stigma: 0.98, illusion: 0.96, dominion: 0.98, emotion: 0.96 },
  },
  robe: {
    key: "robe", label: "로브", color: "#818cf8", weight: 0,
    physDefBonus: -2, magResBonus: 14, mentalResBonus: 8,
    mvMult: 1.02, ctMult: 1.03, evadeMod: 4, critMod: 2, apRegenMult: 1.12, spRegenMult: 1.16, uphillExtra: 0,
    resist: { blunt: 1.15, slash: 1.28, pierce: 1.22, arcane: 0.68, hex: 0.72, stigma: 0.88, illusion: 0.82, dominion: 0.84, emotion: 0.85 },
  },
};

// ---- Class Coefficient Tables (9 Hero Classes + 11 Enemy Classes) ----
const CLASS_DEFS = {
  // 9 Playable Hero Classes
  vanguard:          { label: "철벽기사",   ctMult: 0.94, mvMult: 0.96, mvRegenMult: 0.96, apMult: 0.98, apRegenMult: 0.96, spRegenMult: 1.08, physDefBonus: 6,  magResBonus: 0,  mentalResBonus: 4 },
  stigma_blade:      { label: "성흔검사",   ctMult: 1.04, mvMult: 1.03, mvRegenMult: 1.03, apMult: 1.04, apRegenMult: 1.04, spRegenMult: 1.14, physDefBonus: 3,  magResBonus: 2,  mentalResBonus: 4 },
  lancer:            { label: "돌격창병",   ctMult: 1.03, mvMult: 1.06, mvRegenMult: 1.04, apMult: 1.02, apRegenMult: 1.02, spRegenMult: 1.02, physDefBonus: 2,  magResBonus: 0,  mentalResBonus: 2 },
  mystic:            { label: "청화술사",   ctMult: 0.98, mvMult: 0.96, mvRegenMult: 0.98, apMult: 1.10, apRegenMult: 1.10, spRegenMult: 1.15, physDefBonus: -2, magResBonus: 8,  mentalResBonus: 6 },
  ranger:            { label: "질풍궁수",   ctMult: 1.09, mvMult: 1.08, mvRegenMult: 1.08, apMult: 1.05, apRegenMult: 1.08, spRegenMult: 1.04, physDefBonus: 0,  magResBonus: 1,  mentalResBonus: 2 },
  battle_priest:     { label: "전투사제",   ctMult: 0.97, mvMult: 0.96, mvRegenMult: 0.98, apMult: 1.06, apRegenMult: 1.06, spRegenMult: 1.16, physDefBonus: 4,  magResBonus: 7,  mentalResBonus: 10 },
  siege_crossbow:    { label: "공성석궁병", ctMult: 1.01, mvMult: 1.00, mvRegenMult: 1.00, apMult: 1.04, apRegenMult: 1.04, spRegenMult: 1.05, physDefBonus: 3,  magResBonus: 1,  mentalResBonus: 3 },
  assassin_scout:    { label: "암살척후",   ctMult: 1.15, mvMult: 1.12, mvRegenMult: 1.10, apMult: 1.06, apRegenMult: 1.08, spRegenMult: 1.06, physDefBonus: -1, magResBonus: 2,  mentalResBonus: 3 },
  pyromancer:        { label: "화염마도사", ctMult: 0.99, mvMult: 0.97, mvRegenMult: 0.98, apMult: 1.12, apRegenMult: 1.10, spRegenMult: 1.14, physDefBonus: -2, magResBonus: 7,  mentalResBonus: 5 },

  // 11 Distinct Enemy Classes
  heavy_guard:       { label: "제국 방패병",     ctMult: 0.90, mvMult: 0.92, mvRegenMult: 0.92, apMult: 0.95, apRegenMult: 0.92, spRegenMult: 0.90, physDefBonus: 6,  magResBonus: -3, mentalResBonus: 2 },
  imperial_lancer:   { label: "제국 창병",       ctMult: 1.00, mvMult: 1.00, mvRegenMult: 1.00, apMult: 1.00, apRegenMult: 0.98, spRegenMult: 0.95, physDefBonus: 2,  magResBonus: 0,  mentalResBonus: 1 },
  assault_sword:     { label: "제국 돌격검병",   ctMult: 1.08, mvMult: 1.06, mvRegenMult: 1.05, apMult: 1.04, apRegenMult: 1.05, spRegenMult: 0.98, physDefBonus: 1,  magResBonus: 0,  mentalResBonus: 1 },
  crossbow:          { label: "제국 강노병",     ctMult: 1.01, mvMult: 0.98, mvRegenMult: 0.98, apMult: 1.00, apRegenMult: 1.00, spRegenMult: 0.95, physDefBonus: 1,  magResBonus: 0,  mentalResBonus: 1 },
  longbow_sniper:    { label: "제국 장궁저격수", ctMult: 1.06, mvMult: 1.04, mvRegenMult: 1.04, apMult: 1.03, apRegenMult: 1.04, spRegenMult: 0.96, physDefBonus: 0,  magResBonus: 1,  mentalResBonus: 2 },
  imperial_hexer:    { label: "제국 주술사",     ctMult: 0.98, mvMult: 0.96, mvRegenMult: 0.96, apMult: 1.08, apRegenMult: 1.08, spRegenMult: 1.10, physDefBonus: -2, magResBonus: 7,  mentalResBonus: 6 },
  siege_sapper:      { label: "제국 공성파쇄병", ctMult: 0.92, mvMult: 0.94, mvRegenMult: 0.94, apMult: 1.02, apRegenMult: 0.98, spRegenMult: 0.95, physDefBonus: 5,  magResBonus: -2, mentalResBonus: 2 },
  battle_mage:       { label: "제국 화염마도사", ctMult: 0.99, mvMult: 0.96, mvRegenMult: 0.96, apMult: 1.08, apRegenMult: 1.08, spRegenMult: 1.08, physDefBonus: -2, magResBonus: 6,  mentalResBonus: 4 },
  shadow_scout:      { label: "제국 척후암살자", ctMult: 1.12, mvMult: 1.10, mvRegenMult: 1.08, apMult: 1.04, apRegenMult: 1.06, spRegenMult: 1.00, physDefBonus: -1, magResBonus: 1,  mentalResBonus: 2 },
  battalion_captain: { label: "제국 군단지휘관", ctMult: 1.04, mvMult: 1.02, mvRegenMult: 1.02, apMult: 1.10, apRegenMult: 1.08, spRegenMult: 1.12, physDefBonus: 6,  magResBonus: 4,  mentalResBonus: 8 },
  overlord:          { label: "흑갑장군",        ctMult: 1.06, mvMult: 1.04, mvRegenMult: 1.05, apMult: 1.15, apRegenMult: 1.12, spRegenMult: 1.18, physDefBonus: 8,  magResBonus: 6,  mentalResBonus: 10 },

  // Legacy v8 classKey aliases
  raider:            { label: "제국 돌격검병",   ctMult: 1.08, mvMult: 1.06, mvRegenMult: 1.05, apMult: 1.04, apRegenMult: 1.05, spRegenMult: 0.98, physDefBonus: 1,  magResBonus: 0,  mentalResBonus: 1 },
  hexer:             { label: "제국 주술사",     ctMult: 0.98, mvMult: 0.96, mvRegenMult: 0.96, apMult: 1.08, apRegenMult: 1.08, spRegenMult: 1.10, physDefBonus: -2, magResBonus: 7,  mentalResBonus: 6 },
  warlord:           { label: "흑갑장군",        ctMult: 1.06, mvMult: 1.04, mvRegenMult: 1.05, apMult: 1.15, apRegenMult: 1.12, spRegenMult: 1.18, physDefBonus: 8,  magResBonus: 6,  mentalResBonus: 10 },
};

// ---- Personal & Class Traits ----
const TRAIT_DEFS = {
  iron_wall:          { label: "철벽 방진",   physDef: 5, fatigueResist: 0.82, mentalRes: 0.08 },
  steadfast:          { label: "부동심",      fatigueResist: 0.85, mentalRes: 0.12, ctRefund: 0.06 },
  stigma_blood:       { label: "성흔 공명",   spRegenMult: 1.14, critMult: 0.08 },
  duelist:            { label: "결투자",      crit: 7, evade: 4, ctMult: 1.03 },
  skirmisher:         { label: "기동전",      mvMult: 1.06, uphillDiscount: 2, ctRefund: 0.08, cliffLeap: true },
  spear_mastery:      { label: "장병기",      crit: 5, armorPen: 0.05, apRegenMult: 1.04 },
  mana_conduit:       { label: "마력 감응",   apMult: 1.06, apRegenMult: 1.08, spRegenMult: 1.10, magRes: 4 },
  clear_mind:         { label: "명경지수",    mentalRes: 0.16, magRes: 3, fatigueResist: 0.88 },
  wind_step:          { label: "질풍보",      mvMult: 1.08, ctMult: 1.05, evade: 6, uphillDiscount: 2, cliffLeap: true },
  eagle_eye:          { label: "매의 눈",     crit: 9, critMult: 0.10, acc: 7 },
  holy_aegis:         { label: "성광 수호",   magRes: 6, mentalRes: 0.14, fatigueResist: 0.86 },
  revive_grace:       { label: "소생의 은총", spRegenMult: 1.10, apRegenMult: 1.04 },
  siege_expert:       { label: "공성 파괴",   structDmgMult: 1.25, armorPen: 0.08 },
  heavy_bolt_drill:   { label: "중석궁 장전", crit: 6, acc: 5, fatigueResist: 0.90 },
  shadow_step:        { label: "그림자 도약", mvMult: 1.08, ctMult: 1.06, evade: 8, uphillDiscount: 2, cliffLeap: true },
  backstab_master:    { label: "배후 급소",   crit: 10, critMult: 0.14, rearBonus: 0.18 },
  ember_mastery:      { label: "적염 조율",   apRegenMult: 1.08, magRes: 5, structDmgMult: 1.15 },
  siege_arc:          { label: "곡사 포격",   acc: 5, armorPen: 0.05 },
  phalanx_drill:      { label: "제국 방진",   physDef: 4, fatigueResist: 0.90 },
  bloodlust:          { label: "호전성",      crit: 6, ctMult: 1.04, evade: -3, cliffLeap: true },
  dark_chant:         { label: "암흑 영창",   apRegenMult: 1.06, magRes: 4, mentalRes: 0.10 },
  sapper_might:       { label: "성벽 파쇄",   physDef: 3, structDmgMult: 1.35, armorPen: 0.06 },
  commander_presence: { label: "군단 통솔",   physDef: 4, mentalRes: 0.14, fatigueResist: 0.84, ctRefund: 0.06 },
  iron_will:          { label: "패왕의 의지", physDef: 5, mentalRes: 0.20, fatigueResist: 0.78, ctRefund: 0.08 },
  dread_aura:         { label: "공포의 위압", crit: 6, critMult: 0.10 },
};

// ---- Named Equipment System (Weapons, Armors, Relics with Real Coefficient Modifiers) ----
const EQUIP_DEFS = {
  // Hero Weapons
  wpn_stigma_blade:      { id: "wpn_stigma_blade",      slot: "weapon", name: "성흔 장검",         desc: "성흔이 새겨진 균형 잡힌 장검",     weaponCursor: "sword",      armorPen: 0.08, critMod: 5,  spRegenBonus: 1 },
  wpn_aegis_mace:        { id: "wpn_aegis_mace",        slot: "weapon", name: "성채 방패·철퇴",    desc: "방어와 파쇄를 겸한 중량 철퇴",     weaponCursor: "mace",       physDef: 7,     structDmgMult: 1.30 },
  wpn_gale_lance:        { id: "wpn_gale_lance",        slot: "weapon", name: "비룡 장창",         desc: "장거리 관통과 기동에 특화된 창",   weaponCursor: "spear",      armorPen: 0.12, critMod: 4,  mvBonus: 2 },
  wpn_azure_staff:       { id: "wpn_azure_staff",       slot: "weapon", name: "청화 빙결지팡이",   desc: "빙결 마력과 회복을 증폭하는 지팡이", weaponCursor: "staff_ice",  magRes: 7,      apRegenBonus: 4 },
  wpn_wind_longbow:      { id: "wpn_wind_longbow",      slot: "weapon", name: "질풍 장궁",         desc: "고지대 저격에 최적화된 탄성 장궁", weaponCursor: "bow",        accMod: 6,      critMod: 7,  armorPen: 0.08 },
  wpn_holy_mace:         { id: "wpn_holy_mace",         slot: "weapon", name: "성광 전투둔기",     desc: "성흔 타격과 신성 치유를 겸한 둔기", weaponCursor: "mace",       magRes: 5,      mentalRes: 7, structDmgMult: 1.25 },
  wpn_siege_arbalest:    { id: "wpn_siege_arbalest",    slot: "weapon", name: "중공성 석궁",       desc: "성문·목책 파괴에 특화된 중석궁",   weaponCursor: "crossbow",   armorPen: 0.18, critMod: 5,  structDmgMult: 1.60 },
  wpn_shadow_daggers:    { id: "wpn_shadow_daggers",    slot: "weapon", name: "그림자 쌍단검",     desc: "배후 급소와 고속 연격용 쌍단검",   weaponCursor: "dagger",     critMod: 12,    critMult: 0.14, evadeMod: 6, ctBonus: 0.6 },
  wpn_ember_staff:       { id: "wpn_ember_staff",       slot: "weapon", name: "흑요석 화염지팡이", desc: "성벽 너머 화염 포격을 이끄는 지팡이", weaponCursor: "staff_fire", armorPen: 0.10, apRegenBonus: 3, structDmgMult: 1.45 },

  // Enemy Weapons
  wpn_imp_tower_mace:    { id: "wpn_imp_tower_mace",    slot: "weapon", name: "제국 철퇴·대방패",  desc: "방진 유지용 대방패와 철퇴",        weaponCursor: "mace",       physDef: 5,     structDmgMult: 1.20 },
  wpn_imp_halberd:       { id: "wpn_imp_halberd",       slot: "weapon", name: "제국 군용장창",     desc: "보병 저지용 제식 장창",            weaponCursor: "spear",      armorPen: 0.08 },
  wpn_imp_broadsword:    { id: "wpn_imp_broadsword",    slot: "weapon", name: "제국 돌격대검",     desc: "근접 돌파용 강철 검",              weaponCursor: "sword",      critMod: 4 },
  wpn_imp_crossbow:      { id: "wpn_imp_crossbow",      slot: "weapon", name: "제국 중강노",       desc: "중갑 관통용 제식 석궁",            weaponCursor: "crossbow",   armorPen: 0.12, structDmgMult: 1.25 },
  wpn_imp_longbow:       { id: "wpn_imp_longbow",       slot: "weapon", name: "제국 저격장궁",     desc: "성벽 위 장거리 제압용 장궁",       weaponCursor: "bow",        accMod: 5,      critMod: 6 },
  wpn_imp_hex_staff:     { id: "wpn_imp_hex_staff",     slot: "weapon", name: "암흑 주술지팡이",   desc: "저주와 환각을 엮는 흑요석 지팡이", weaponCursor: "staff_ice",  magRes: 5,      mentalRes: 6 },
  wpn_imp_warhammer:     { id: "wpn_imp_warhammer",     slot: "weapon", name: "공성 파쇄망치",     desc: "방패와 방책을 부수는 대형 망치",   weaponCursor: "siege",      armorPen: 0.14, structDmgMult: 1.65 },
  wpn_imp_pyro_staff:    { id: "wpn_imp_pyro_staff",    slot: "weapon", name: "적염 전투지팡이",   desc: "고열 화염탄을 쏘는 전투 지팡이",   weaponCursor: "staff_fire", armorPen: 0.08, structDmgMult: 1.35 },
  wpn_imp_twin_blade:    { id: "wpn_imp_twin_blade",    slot: "weapon", name: "척후 쌍단검",       desc: "절벽 기습에 쓰이는 경량 단검",     weaponCursor: "dagger",     critMod: 8,     evadeMod: 4, ctBonus: 0.4 },
  wpn_captain_greatsword:{ id: "wpn_captain_greatsword",slot: "weapon", name: "군단장 지휘대검",   desc: "지휘관 전용 도금 대검",            weaponCursor: "sword",      physDef: 4,     armorPen: 0.10, critMod: 6 },
  wpn_overlord_blade:    { id: "wpn_overlord_blade",    slot: "weapon", name: "흑철 패왕대검",     desc: "흑성의 마력이 깃든 거대 양손검",   weaponCursor: "sword",      physDef: 6,     armorPen: 0.16, critMod: 8, structDmgMult: 1.45 },

  // Armors
  arm_citadel_plate:     { id: "arm_citadel_plate",     slot: "armor",  name: "성채 중갑",         desc: "정면 충격을 흡수하는 기사단 중갑", physDef: 14, magRes: -3, fatigueResist: 0.92, weight: 2 },
  arm_stigma_leather:    { id: "arm_stigma_leather",    slot: "armor",  name: "성흔 경갑",         desc: "기동성과 방호를 조화한 경갑",      physDef: 7,  evadeMod: 4, mvBonus: 2, weight: 1 },
  arm_skirmish_brigandine:{ id: "arm_skirmish_brigandine", slot: "armor", name: "기동 가죽갑",     desc: "고지대 등반에 유리한 경량 가죽갑", physDef: 6,  evadeMod: 5, uphillDiscount: 1, weight: 1 },
  arm_azure_robe:        { id: "arm_azure_robe",        slot: "armor",  name: "청화 마도 로브",    desc: "마법·정신 저항이 뛰어난 예복",     physDef: 2,  magRes: 14, mentalRes: 10, spRegenBonus: 2, weight: 0 },
  arm_wind_cloak:        { id: "arm_wind_cloak",        slot: "armor",  name: "질풍 천갑옷",       desc: "바람을 가르는 초경량 망토 갑옷",   physDef: 3,  evadeMod: 8,  mvBonus: 4, uphillDiscount: 1, weight: 0 },
  arm_templar_mail:      { id: "arm_templar_mail",      slot: "armor",  name: "성전사 사슬중갑",   desc: "물리와 성광 저항을 겸비한 갑옷",   physDef: 11, magRes: 8,  mentalRes: 8, weight: 2 },
  arm_siege_coat:        { id: "arm_siege_coat",        slot: "armor",  name: "공성 강철 외투",    desc: "파편 방호와 장전 안정용 외투",     physDef: 9,  magRes: 3,  fatigueResist: 0.90, weight: 1 },
  arm_shadow_garb:       { id: "arm_shadow_garb",       slot: "armor",  name: "암영 척후복",       desc: "기척을 지우고 회피를 높이는 복장", physDef: 4,  evadeMod: 11, mvBonus: 4, ctBonus: 0.5, weight: 0 },
  arm_ember_vestment:    { id: "arm_ember_vestment",    slot: "armor",  name: "적염 마도 로브",    desc: "화염 마력을 순환시키는 방염 로브", physDef: 3,  magRes: 13, mentalRes: 7, apRegenBonus: 3, weight: 0 },
  arm_imp_plate:         { id: "arm_imp_plate",         slot: "armor",  name: "제국 중갑주",       desc: "흑성 군단 제식 철갑",              physDef: 11, magRes: -2, weight: 2 },
  arm_imp_leather:       { id: "arm_imp_leather",       slot: "armor",  name: "제국 군용 경갑",    desc: "보병 표준 가죽 갑옷",              physDef: 6,  evadeMod: 2, weight: 1 },
  arm_imp_cloth:         { id: "arm_imp_cloth",         slot: "armor",  name: "제국 척후 천갑",    desc: "사수·척후용 경량 천갑",            physDef: 3,  evadeMod: 6, weight: 0 },
  arm_imp_robe:          { id: "arm_imp_robe",          slot: "armor",  name: "제국 주술 로브",    desc: "암흑 룬이 새겨진 주술 로브",       physDef: 2,  magRes: 11, mentalRes: 7, weight: 0 },
  arm_overlord_plate:    { id: "arm_overlord_plate",    slot: "armor",  name: "흑철 패왕갑주",     desc: "물리와 마법을 동시에 튕기는 갑주", physDef: 18, magRes: 8,  mentalRes: 10, fatigueResist: 0.85, weight: 2 },

  // Relics
  rel_stigma_crest:      { id: "rel_stigma_crest",      slot: "relic",  name: "성흔 문장",         desc: "성흔 공명과 정신 집중을 강화",     mentalRes: 6,  spRegenBonus: 2, critMod: 3 },
  rel_iron_oath:         { id: "rel_iron_oath",         slot: "relic",  name: "철벽의 맹세석",     desc: "방어 자세와 피로 회복을 강화",     physDef: 6,    mentalRes: 8, fatigueResist: 0.88 },
  rel_gale_charm:        { id: "rel_gale_charm",        slot: "relic",  name: "질풍 깃털 부적",    desc: "보폭과 회피를 가볍게 만드는 부적", mvBonus: 3,    evadeMod: 4, ctBonus: 0.4 },
  rel_moon_prism:        { id: "rel_moon_prism",        slot: "relic",  name: "월영 마력석",       desc: "마법 저항과 AP 순환을 증폭",       magRes: 8,     apRegenBonus: 4, spRegenBonus: 2 },
  rel_hawk_lens:         { id: "rel_hawk_lens",         slot: "relic",  name: "매의 조준경",       desc: "원거리 급소 조준을 돕는 수정렌즈", accMod: 6,     critMod: 6, armorPen: 0.05 },
  rel_saint_censer:      { id: "rel_saint_censer",      slot: "relic",  name: "성녀의 향로",       desc: "정신 안정과 소생 기도를 증폭",     magRes: 6,     mentalRes: 12, fatigueResist: 0.90, spRegenBonus: 2 },
  rel_siege_gear:        { id: "rel_siege_gear",        slot: "relic",  name: "공성 장력 톱니",    desc: "석궁 장력과 구조물 파쇄력을 증폭", armorPen: 0.08, structDmgMult: 1.20, apRegenBonus: 2 },
  rel_night_veil:        { id: "rel_night_veil",        slot: "relic",  name: "밤안개 목걸이",     desc: "치명 배수와 회피 감각을 예리화",   evadeMod: 6,   critMult: 0.08, ctBonus: 0.4 },
  rel_crimson_core:      { id: "rel_crimson_core",      slot: "relic",  name: "적염 결정석",       desc: "마력 재생과 화염 치명을 높임",     magRes: 6,     critMod: 4, apRegenBonus: 3 },
  rel_imp_insignia:      { id: "rel_imp_insignia",      slot: "relic",  name: "흑성 군단 휘장",    desc: "군단 규율로 전의를 유지",          physDef: 3,    mentalRes: 5 },
  rel_commander_seal:    { id: "rel_commander_seal",    slot: "relic",  name: "군단장 인장",       desc: "지휘관의 방어와 통솔 의지 강화",   physDef: 5,    magRes: 5, mentalRes: 10, fatigueResist: 0.90 },
  rel_blackstar_heart:   { id: "rel_blackstar_heart",   slot: "relic",  name: "흑성의 심장",       desc: "모든 저항과 패왕의 기운을 증폭",   physDef: 8,    magRes: 10, mentalRes: 14, spRegenBonus: 3 },
};

// ---- Separated Party Consumables: Potions (물약) & Tactical Tools (도구) ----
// Every item includes concise 1-line `desc` (<=24 chars), max 3 `tags`, and explicit `weaponCursor`.
const POTION_ITEMS = [
  {
    id: "heal_elixir", name: "치유 영약", shortName: "치유약",
    desc: "아군 HP를 즉시 크게 회복",
    tags: ["성흔", "즉시 회복", "활력"],
    weaponCursor: "heal",
    apCost: 24, minRange: 0, maxRange: 2, targetTeam: "ally", aoe: "heal",
    type: "item", itemCategory: "potion", affinity: "stigma",
    healHp: 185, condGain: 12, tag: "회복", initQty: 6,
  },
  {
    id: "regen_elixir", name: "재생 비약", shortName: "재생약",
    desc: "3턴간 매 턴 시작 시 HP 재생",
    tags: ["성흔", "지속 재생", "3턴"],
    weaponCursor: "heal",
    apCost: 22, minRange: 0, maxRange: 2, targetTeam: "ally", aoe: "heal",
    type: "item", itemCategory: "potion", affinity: "stigma",
    applyRegen: 3, condGain: 8, tag: "재생", initQty: 5,
  },
  {
    id: "stamina_tonic", name: "활력 탕약", shortName: "활력약",
    desc: "MV와 컨디션 회복·둔화 해제",
    tags: ["정서", "MV 회복", "피로 해소"],
    weaponCursor: "heal",
    apCost: 20, minRange: 0, maxRange: 2, targetTeam: "ally", aoe: "heal",
    type: "item", itemCategory: "potion", affinity: "emotion",
    mvGain: 28, condGain: 26, clearSlow: true, clearGloom: true, tag: "활력", initQty: 5,
  },
  {
    id: "clarity_incense", name: "청심 영약", shortName: "청심약",
    desc: "SP 충전·정신이상 정화·냉정",
    tags: ["정서", "SP 충전", "정신 정화"],
    weaponCursor: "heal",
    apCost: 24, minRange: 0, maxRange: 3, targetTeam: "ally", aoe: "heal",
    type: "item", itemCategory: "potion", affinity: "emotion",
    spGainTarget: 28, condGain: 12, clearMental: true, applyCalm: 2, tag: "청심", initQty: 5,
  },
];

const TOOL_ITEMS = [
  {
    id: "smoke_pouch", name: "연막 주머니", shortName: "연막",
    desc: "3x3 구역 시야·원거리 명중 차단",
    tags: ["환각", "연막 전개", "3x3 범위"],
    weaponCursor: "tool",
    apCost: 26, minRange: 1, maxRange: 4, targetTeam: "any", aoe: "box3",
    type: "tool", itemCategory: "tool", affinity: "illusion",
    power: 0, defPen: 0, createSmoke: 2, hits: 1, tag: "연막", initQty: 5, noCounter: true,
  },
  {
    id: "fire_flask", name: "화염병", shortName: "화염병",
    desc: "3x3 화상·파갑·목책 구조물 특효",
    tags: ["타격", "화상·파갑", "구조물 특효"],
    weaponCursor: "tool",
    apCost: 30, minRange: 2, maxRange: 4, targetTeam: "enemy", aoe: "box3",
    type: "tool", itemCategory: "tool", affinity: "blunt",
    power: 0.94, defPen: 0.25, structDmgMult: 1.75, applyArmorBreak: 2, applyBurn: 2, hits: 1, tag: "화상", initQty: 5, noCounter: true,
  },
  {
    id: "ward_talisman", name: "파마 부적", shortName: "파마부",
    desc: "적 단일 환각·우울·CT 행동 지연",
    tags: ["주술", "행동 지연", "환각·우울"],
    weaponCursor: "tool",
    apCost: 24, minRange: 2, maxRange: 4, targetTeam: "enemy", aoe: "single",
    type: "tool", itemCategory: "tool", affinity: "hex",
    power: 0.86, defPen: 0.20, applyIllusion: 2, applyGloom: 2, ctDelay: 16, hits: 1, tag: "주박", initQty: 5, noCounter: true,
  },
];

const PARTY_ITEMS = [...POTION_ITEMS, ...TOOL_ITEMS];

// ---- Trait & Equipment Aggregation Helpers ----
function getTraitProduct(unit, field, base = 1.0) {
  let v = base;
  for (const tk of (unit?.traits || [])) {
    const td = TRAIT_DEFS[tk];
    if (td && typeof td[field] === "number") v *= td[field];
  }
  return v;
}

function getTraitSum(unit, field, base = 0) {
  let v = base;
  for (const tk of (unit?.traits || [])) {
    const td = TRAIT_DEFS[tk];
    if (td && typeof td[field] === "number") v += td[field];
  }
  return v;
}

function getEquipItems(unit) {
  const eq = unit?.equip || {};
  return {
    weapon: eq.weapon ? (EQUIP_DEFS[eq.weapon] || null) : null,
    armor: eq.armor ? (EQUIP_DEFS[eq.armor] || null) : null,
    relic: eq.relic ? (EQUIP_DEFS[eq.relic] || null) : null,
  };
}

function getEquipSum(unit, field, base = 0) {
  const items = getEquipItems(unit);
  let v = base;
  for (const it of [items.weapon, items.armor, items.relic]) {
    if (it && typeof it[field] === "number") v += it[field];
  }
  return v;
}

function getEquipProduct(unit, field, base = 1.0) {
  const items = getEquipItems(unit);
  let v = base;
  for (const it of [items.weapon, items.armor, items.relic]) {
    if (it && typeof it[field] === "number") v *= it[field];
  }
  return v;
}

function getUnitWeaponCursor(unit, skill = null) {
  if (skill && skill.weaponCursor) return skill.weaponCursor;
  if (unit && unit.weaponCursor) return unit.weaponCursor;
  const items = getEquipItems(unit);
  if (items.weapon && items.weapon.weaponCursor) return items.weapon.weaponCursor;
  return "sword";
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

function normalizeUnitStats(unit) {
  const raw = unit?.stats || {};
  return {
    vit: raw.vit ?? 14,
    str: raw.str ?? 12,
    dex: raw.dex ?? 12,
    agi: raw.agi ?? 12,
    end: raw.end ?? 13,
    int: raw.int ?? 12,
    wil: raw.wil ?? 12,
    luk: raw.luk ?? 12,
  };
}

// ---- Fuzzy Dynamic Condition / Fatigue System ----
function getConditionBand(unit) {
  const s = normalizeUnitStats(unit);
  let spread = Math.max(4, Math.round(11 - s.wil * 0.35));
  let shift = 0;
  if (unit.fervorTurns > 0) shift += 8;
  if (unit.calmTurns > 0) { shift += 6; spread = Math.max(3, Math.round(spread * 0.55)); }
  if (unit.gloomTurns > 0) shift -= 18;
  if (unit.fearTurns > 0) shift -= 22;
  if (unit.illusionTurns > 0) shift -= 6;
  const center = _sClamp(Math.round((unit.condBase ?? 72) + shift), 0, 100);
  const min = _sClamp(center - spread, 0, 100);
  const max = _sClamp(center + spread, 0, 100);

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
  const tri = (rng() + rng()) * 0.5;
  return _sClamp(Math.round(band.min + (band.max - band.min) * tri), 0, 100);
}

function computeFatigueResistFactor(unit) {
  const s = normalizeUnitStats(unit);
  const statFactor = 1 - (s.end - 12) * 0.014 - (s.wil - 12) * 0.010;
  const eqFactor = getEquipProduct(unit, "fatigueResist", 1.0);
  const trFactor = getTraitProduct(unit, "fatigueResist", 1.0);
  return _sClamp(Number((statFactor * eqFactor * trFactor).toFixed(3)), 0.50, 1.18);
}

function adjustCondition(unit, delta) {
  if (!unit || unit.hp <= 0) return 0;
  let effDelta = delta;
  if (delta < 0) {
    const res = computeFatigueResistFactor(unit);
    effDelta = Math.round(delta * res);
  }
  const prev = unit.condBase ?? 72;
  unit.condBase = _sClamp(prev + effDelta, 0, 100);
  return unit.condBase - prev;
}

// ---- 4-Resource Composite Equations (Upgraded with VIT & END + Equipment!) ----
function computeUnitResourceCaps(unit) {
  const s = normalizeUnitStats(unit);
  const cls = CLASS_DEFS[unit.classKey] || CLASS_DEFS.imperial_lancer;
  const arm = ARMOR_DEFS[unit.armor] || ARMOR_DEFS.leather;
  const eqMv = getEquipSum(unit, "mvBonus", 0);

  const maxMv = Math.max(
    28,
    Math.round((32 + s.agi * 1.35 + s.end * 0.55 + s.str * 0.25) * cls.mvMult * arm.mvMult * getTraitProduct(unit, "mvMult", 1.0) + eqMv)
  );
  const maxAp = Math.max(
    78,
    Math.round((80 + s.dex * 1.25 + s.int * 0.65 + s.end * 0.45) * cls.apMult * getTraitProduct(unit, "apMult", 1.0))
  );
  const maxSp = 100;
  return { maxMv, maxAp, maxSp };
}

function computeUnitRegenRates(unit, effCond = null, state = null) {
  const s = normalizeUnitStats(unit);
  const cls = CLASS_DEFS[unit.classKey] || CLASS_DEFS.imperial_lancer;
  const arm = ARMOR_DEFS[unit.armor] || ARMOR_DEFS.leather;
  const caps = computeUnitResourceCaps(unit);
  const cVal = effCond !== null ? effCond : getConditionBand(unit).center;
  const condFactor = 0.84 + (cVal / 100) * 0.28;

  let statusCt = 1.0;
  if (unit.slowTurns > 0) statusCt *= 0.72;
  if (unit.fervorTurns > 0) statusCt *= 1.15;
  if (unit.calmTurns > 0) statusCt *= 1.04;
  if (unit.gloomTurns > 0) statusCt *= 0.90;
  if (unit.fearTurns > 0) statusCt *= 0.80;
  if (unit.brokenTurns > 0) statusCt *= 0.55;

  const eqCt = getEquipSum(unit, "ctBonus", 0);
  const ctRate = Number((
    (9.4 + s.agi * 0.46 + s.dex * 0.14 + s.wil * 0.06 + eqCt)
    * cls.ctMult * arm.ctMult * getTraitProduct(unit, "ctMult", 1.0) * statusCt
    * (0.88 + (cVal / 100) * 0.22)
  ).toFixed(2));

  let mvRegen = Math.round(
    caps.maxMv * (0.64 + s.agi * 0.011 + s.end * 0.004)
    * cls.mvRegenMult * getTraitProduct(unit, "mvRegenMult", 1.0)
    * condFactor * (unit.slowTurns > 0 ? 0.75 : 1.0)
  );
  if (state && unit.team === "ally" && !_statsIsAnySquadAlerted(state)) {
    mvRegen += 28; // Non-combat march momentum across 72x72 Grand Citadel
  }

  const apRegen = Math.round(
    (40 + s.dex * 1.05 + s.int * 0.50 + s.end * 0.35)
    * cls.apRegenMult * arm.apRegenMult * getTraitProduct(unit, "apRegenMult", 1.0)
    * condFactor * (unit.gloomTurns > 0 ? 0.88 : 1.0)
    + getEquipSum(unit, "apRegenBonus", 0)
  );
  const spRegen = Math.round(
    (8 + s.wil * 0.50 + s.luk * 0.22 + s.vit * 0.12)
    * cls.spRegenMult * arm.spRegenMult * getTraitProduct(unit, "spRegenMult", 1.0)
    * (0.86 + (cVal / 100) * 0.24)
    + getEquipSum(unit, "spRegenBonus", 0)
  );

  return { ctRate, mvRegen, apRegen, spRegen };
}

// ---- Composite Hero Respawn Formula (VIT + END + WIL + armorWeight + fatiguePenalty, clamped 2..5) ----
function computeRespawnTurns(unit, state = null) {
  if (!unit || unit.team !== "ally") return null;
  const s = normalizeUnitStats(unit);
  const arm = ARMOR_DEFS[unit.armor] || ARMOR_DEFS.leather;
  const eqItems = getEquipItems(unit);
  const armorWeight = eqItems.armor && typeof eqItems.armor.weight === "number" ? eqItems.armor.weight : (arm.weight ?? 1);
  const condCenter = getConditionBand(unit).center;
  const fatiguePenalty = condCenter < 30 ? 1.0 : condCenter < 50 ? 0.5 : 0;

  const resilienceTerm = s.vit * 0.085 + s.end * 0.075 + s.wil * 0.045;
  const raw = 5.8 - resilienceTerm + armorWeight * 0.22 + fatiguePenalty;
  return _sClamp(Math.round(raw), 2, 5);
}

// ---- Explicit Multi-Factor Derived Profile & Breakdown Engine (for Combat & Detailed Stats Modal) ----
function computeUnitDerivedProfile(unit, state = null) {
  const s = normalizeUnitStats(unit);
  const cls = CLASS_DEFS[unit.classKey] || CLASS_DEFS.imperial_lancer;
  const arm = ARMOR_DEFS[unit.armor] || ARMOR_DEFS.leather;
  const equipItems = getEquipItems(unit);
  const band = getConditionBand(unit);
  const caps = computeUnitResourceCaps(unit);
  const regen = computeUnitRegenRates(unit, band.center, state);

  const phalanxActive = _statsIsPhalanxShielded(unit, state);
  const guardActive = (unit.guardTurns || 0) > 0;
  const overwatchActive = Boolean(unit.overwatchBonus);
  const overwatchPow = overwatchActive ? (unit.overwatchPower ?? 1.0) : 0;
  const armorBroken = (unit.armorBreakTurns || 0) > 0;
  const calmActive = (unit.calmTurns || 0) > 0;
  const gloomActive = (unit.gloomTurns || 0) > 0;
  const fearActive = (unit.fearTurns || 0) > 0;
  const fervorActive = (unit.fervorTurns || 0) > 0;
  const illusionActive = (unit.illusionTurns || 0) > 0;
  const slowActive = (unit.slowTurns || 0) > 0;
  const brokenActive = (unit.brokenTurns || 0) > 0;

  const fmtSign = (n, suffix = "") => `${n >= 0 ? "+" : ""}${n}${suffix}`;

  // 1) Physical Defense & Mitigation
  const physStatBase = Math.round(s.vit * 0.65 + s.end * 0.75 + s.str * 0.30 + (unit.def || 16) * 0.45);
  const physArmorMat = arm.physDefBonus || 0;
  const physEquip = getEquipSum(unit, "physDef", 0);
  const physClass = cls.physDefBonus || 0;
  const physTrait = getTraitSum(unit, "physDef", 0);
  const physCondMult = Number((0.86 + (band.center / 100) * 0.22).toFixed(2));
  let physRaw = Math.round((physStatBase + physArmorMat + physEquip + physClass + physTrait) * physCondMult);
  if (armorBroken) physRaw = Math.round(physRaw * 0.68);
  if (guardActive) physRaw = Math.round(physRaw * 1.18);
  const physDef = Math.max(4, physRaw);
  let physMit = physDef / (physDef + 130);
  if (overwatchActive) physMit += 0.20 * overwatchPow * (1 - physMit);
  if (phalanxActive) physMit += 0.16 * (1 - physMit);
  const physMitigation = Number(_sClamp(physMit, 0.04, 0.76).toFixed(3));

  const physFactors = [
    { category: "스탯", label: `VIT ${s.vit}·END ${s.end}·STR ${s.str}`, delta: `+${physStatBase}`, tone: "neutral" },
    { category: "방어구", label: arm.label, delta: fmtSign(physArmorMat), tone: physArmorMat >= 0 ? "good" : "bad" },
  ];
  if (physEquip !== 0) physFactors.push({ category: "장비", label: "장비 방어", delta: fmtSign(physEquip), tone: physEquip > 0 ? "good" : "bad" });
  if (physClass !== 0) physFactors.push({ category: "직업", label: cls.label, delta: fmtSign(physClass), tone: physClass > 0 ? "good" : "bad" });
  if (physTrait !== 0) physFactors.push({ category: "고유특성", label: "방어 특성", delta: fmtSign(physTrait), tone: "good" });
  physFactors.push({ category: "피로도", label: band.tierLabel, delta: `×${physCondMult.toFixed(2)}`, tone: physCondMult >= 1 ? "good" : "bad" });
  if (armorBroken) physFactors.push({ category: "상태", label: "파갑", delta: "×0.68", tone: "bad" });
  if (guardActive) physFactors.push({ category: "상태", label: "철벽 방어", delta: "×1.18", tone: "good" });
  if (overwatchActive) physFactors.push({ category: "상태", label: "경계 태세", delta: `+${Math.round(20 * overwatchPow)}% 감쇄`, tone: "good" });
  if (phalanxActive) physFactors.push({ category: "상태", label: "가렌 방진", delta: "+16% 감쇄", tone: "good" });

  // 2) Magic Resistance & Mitigation
  const magStatBase = Math.round(s.int * 0.90 + s.wil * 0.85 + s.end * 0.25);
  const magArmorMat = arm.magResBonus || 0;
  const magEquip = getEquipSum(unit, "magRes", 0);
  const magClass = cls.magResBonus || 0;
  const magTrait = getTraitSum(unit, "magRes", 0);
  const magCondMult = Number((0.86 + (band.center / 100) * 0.22).toFixed(2));
  let magRaw = Math.round((magStatBase + magArmorMat + magEquip + magClass + magTrait) * magCondMult);
  if (calmActive) magRaw += 10;
  if (gloomActive) magRaw -= 8;
  if (guardActive) magRaw += 8;
  const magRes = Math.max(4, magRaw);
  let magMit = magRes / (magRes + 115);
  if (overwatchActive) magMit += 0.20 * overwatchPow * (1 - magMit);
  const magMitigation = Number(_sClamp(magMit, 0.04, 0.74).toFixed(3));

  const magFactors = [
    { category: "스탯", label: `INT ${s.int}·WIL ${s.wil}·END ${s.end}`, delta: `+${magStatBase}`, tone: "neutral" },
    { category: "방어구", label: arm.label, delta: fmtSign(magArmorMat), tone: magArmorMat >= 0 ? "good" : "bad" },
  ];
  if (magEquip !== 0) magFactors.push({ category: "장비", label: "장비 마저", delta: fmtSign(magEquip), tone: magEquip > 0 ? "good" : "bad" });
  if (magClass !== 0) magFactors.push({ category: "직업", label: cls.label, delta: fmtSign(magClass), tone: magClass > 0 ? "good" : "bad" });
  if (magTrait !== 0) magFactors.push({ category: "고유특성", label: "마력 저항", delta: fmtSign(magTrait), tone: "good" });
  magFactors.push({ category: "피로도", label: band.tierLabel, delta: `×${magCondMult.toFixed(2)}`, tone: magCondMult >= 1 ? "good" : "bad" });
  if (calmActive) magFactors.push({ category: "상태", label: "냉정", delta: "+10", tone: "good" });
  if (gloomActive) magFactors.push({ category: "상태", label: "우울", delta: "-8", tone: "bad" });
  if (overwatchActive) magFactors.push({ category: "상태", label: "경계 태세", delta: `+${Math.round(20 * overwatchPow)}% 감쇄`, tone: "good" });

  // 3) Mental Resistance & Mitigation
  const menStatBase = Math.round(s.wil * 1.10 + s.int * 0.55 + s.luk * 0.40);
  const menArmorMat = arm.mentalResBonus || 0;
  const menEquip = getEquipSum(unit, "mentalRes", 0);
  const menClass = cls.mentalResBonus || 0;
  const menTrait = Math.round(getTraitSum(unit, "mentalRes", 0) * 70);
  const menCondMult = Number((0.82 + (band.center / 100) * 0.26).toFixed(2));
  let menRaw = Math.round((menStatBase + menArmorMat + menEquip + menClass + menTrait) * menCondMult);
  if (calmActive) menRaw += 16;
  if (gloomActive) menRaw -= 12;
  if (fearActive) menRaw -= 16;
  const mentalRes = Math.max(4, menRaw);
  const mentalMitigation = Number(_sClamp(mentalRes / (mentalRes + 110), 0.04, 0.72).toFixed(3));

  const menFactors = [
    { category: "스탯", label: `WIL ${s.wil}·INT ${s.int}·LUK ${s.luk}`, delta: `+${menStatBase}`, tone: "neutral" },
    { category: "방어구", label: arm.label, delta: fmtSign(menArmorMat), tone: menArmorMat >= 0 ? "good" : "neutral" },
  ];
  if (menEquip !== 0) menFactors.push({ category: "장비", label: "장비 정신저항", delta: fmtSign(menEquip), tone: "good" });
  if (menClass !== 0) menFactors.push({ category: "직업", label: cls.label, delta: fmtSign(menClass), tone: "good" });
  if (menTrait !== 0) menFactors.push({ category: "고유특성", label: "정신 특성", delta: fmtSign(menTrait), tone: "good" });
  menFactors.push({ category: "피로도", label: band.tierLabel, delta: `×${menCondMult.toFixed(2)}`, tone: menCondMult >= 1 ? "good" : "bad" });
  if (calmActive) menFactors.push({ category: "상태", label: "냉정", delta: "+16", tone: "good" });
  if (gloomActive) menFactors.push({ category: "상태", label: "우울", delta: "-12", tone: "bad" });
  if (fearActive) menFactors.push({ category: "상태", label: "공포", delta: "-16", tone: "bad" });

  // 4) Armor Penetration
  const penStat = Number(Math.max(0, (s.dex - 10) * 0.008 + (s.str - 10) * 0.004).toFixed(3));
  const penEquip = Number(getEquipSum(unit, "armorPen", 0).toFixed(3));
  const penTrait = Number(getTraitSum(unit, "armorPen", 0).toFixed(3));
  const armorPen = Number(_sClamp(penStat + penEquip + penTrait, 0, 0.48).toFixed(3));

  const penFactors = [
    { category: "스탯", label: `DEX ${s.dex}·STR ${s.str}`, delta: `+${Math.round(penStat * 100)}%`, tone: "neutral" },
  ];
  if (penEquip > 0) penFactors.push({ category: "장비", label: equipItems.weapon?.name || "장비 관통", delta: `+${Math.round(penEquip * 100)}%`, tone: "good" });
  if (penTrait > 0) penFactors.push({ category: "고유특성", label: "관통 특성", delta: `+${Math.round(penTrait * 100)}%`, tone: "good" });

  // 5) Crit Rate & Crit Multiplier
  const critStat = Math.round(6 + s.dex * 0.65 + s.luk * 0.85 + s.agi * 0.20);
  const critArm = arm.critMod || 0;
  const critEquip = getEquipSum(unit, "critMod", 0);
  const critTrait = getTraitSum(unit, "crit", 0);
  const critCond = Math.round((band.center - 55) * 0.16);
  const critStatus = (fervorActive ? 12 : 0) + (calmActive ? 8 : 0) - (gloomActive ? 8 : 0);
  const critRate = _sClamp(critStat + critArm + critEquip + critTrait + critCond + critStatus, 2, 85);

  const critMult = Number(_sClamp(
    1.42 + s.str * 0.006 + s.dex * 0.008 + s.luk * 0.012
    + getEquipSum(unit, "critMult", 0)
    + getTraitSum(unit, "critMult", 0)
    + (band.center >= 80 ? 0.10 : band.center <= 25 ? -0.10 : 0),
    1.35, 2.35
  ).toFixed(2));

  const critFactors = [
    { category: "스탯", label: `DEX ${s.dex}·LUK ${s.luk}`, delta: `${critStat}%`, tone: "neutral" },
    { category: "방어구", label: arm.label, delta: fmtSign(critArm, "%"), tone: critArm >= 0 ? "good" : "bad" },
  ];
  if (critEquip !== 0) critFactors.push({ category: "장비", label: "장비 치명", delta: fmtSign(critEquip, "%"), tone: "good" });
  if (critTrait !== 0) critFactors.push({ category: "고유특성", label: "치명 특성", delta: fmtSign(critTrait, "%"), tone: "good" });
  if (critCond !== 0) critFactors.push({ category: "피로도", label: band.tierLabel, delta: fmtSign(critCond, "%"), tone: critCond > 0 ? "good" : "bad" });
  if (critStatus !== 0) critFactors.push({ category: "상태", label: fervorActive ? "고양" : calmActive ? "냉정" : "우울", delta: fmtSign(critStatus, "%"), tone: critStatus > 0 ? "good" : "bad" });

  // 6) Evade Rate
  const evaStat = Math.round(6 + s.agi * 1.05 + s.luk * 0.35);
  const evaArm = arm.evadeMod || 0;
  const evaEquip = getEquipSum(unit, "evadeMod", 0);
  const evaTrait = getTraitSum(unit, "evade", 0);
  const evaCond = Math.round((band.center - 55) * 0.12);
  let evaStatus = 0;
  if (overwatchActive) evaStatus += Math.round(15 * overwatchPow);
  if (fervorActive) evaStatus -= 6;
  if (illusionActive) evaStatus -= 10;
  if (slowActive) evaStatus -= 12;
  if (brokenActive) evaStatus -= 25;
  const evadeRate = Math.max(0, evaStat + evaArm + evaEquip + evaTrait + evaCond + evaStatus);

  const evaFactors = [
    { category: "스탯", label: `AGI ${s.agi}·LUK ${s.luk}`, delta: `+${evaStat}%`, tone: "neutral" },
    { category: "방어구", label: arm.label, delta: fmtSign(evaArm, "%"), tone: evaArm >= 0 ? "good" : "bad" },
  ];
  if (evaEquip !== 0) evaFactors.push({ category: "장비", label: "장비 회피", delta: fmtSign(evaEquip, "%"), tone: evaEquip > 0 ? "good" : "bad" });
  if (evaTrait !== 0) evaFactors.push({ category: "고유특성", label: "기동 특성", delta: fmtSign(evaTrait, "%"), tone: evaTrait > 0 ? "good" : "bad" });
  if (evaCond !== 0) evaFactors.push({ category: "피로도", label: band.tierLabel, delta: fmtSign(evaCond, "%"), tone: evaCond > 0 ? "good" : "bad" });
  if (overwatchActive) evaFactors.push({ category: "상태", label: "경계 태세", delta: `+${Math.round(15 * overwatchPow)}%`, tone: "good" });
  if (slowActive) evaFactors.push({ category: "상태", label: "둔화", delta: "-12%", tone: "bad" });
  if (illusionActive) evaFactors.push({ category: "상태", label: "환각", delta: "-10%", tone: "bad" });

  // 7) Fatigue Resistance
  const fatigueResist = computeFatigueResistFactor(unit);
  const fatigueResistPct = Math.round((1 - fatigueResist) * 100);
  const fatStatPct = Math.round(((s.end - 12) * 0.014 + (s.wil - 12) * 0.010) * 100);
  const fatEquipPct = Math.round((1 - getEquipProduct(unit, "fatigueResist", 1.0)) * 100);
  const fatTraitPct = Math.round((1 - getTraitProduct(unit, "fatigueResist", 1.0)) * 100);
  const fatFactors = [
    { category: "스탯", label: `END ${s.end}·WIL ${s.wil}`, delta: fmtSign(fatStatPct, "%"), tone: fatStatPct >= 0 ? "good" : "bad" },
  ];
  if (fatEquipPct !== 0) fatFactors.push({ category: "장비", label: "장비 내구", delta: fmtSign(fatEquipPct, "%"), tone: "good" });
  if (fatTraitPct !== 0) fatFactors.push({ category: "고유특성", label: "정신·체력 특성", delta: fmtSign(fatTraitPct, "%"), tone: "good" });

  // 8) Resource Regen & Structure Damage Multiplier
  const structDmgMult = Number((getEquipProduct(unit, "structDmgMult", 1.0) * getTraitProduct(unit, "structDmgMult", 1.0)).toFixed(2));
  const resFactors = [
    { category: "직업", label: cls.label, delta: `CT×${cls.ctMult.toFixed(2)}`, tone: cls.ctMult >= 1 ? "good" : "neutral" },
    { category: "방어구", label: arm.label, delta: `MV×${arm.mvMult.toFixed(2)}`, tone: arm.mvMult >= 1 ? "good" : "bad" },
    { category: "피로도", label: band.tierLabel, delta: `컨디션 ${band.center}`, tone: band.center >= 62 ? "good" : band.center < 42 ? "bad" : "neutral" },
  ];
  if (getEquipSum(unit, "apRegenBonus", 0) > 0 || getEquipSum(unit, "mvBonus", 0) > 0) {
    resFactors.push({
      category: "장비",
      label: "장비 보조",
      delta: `MV+${getEquipSum(unit, "mvBonus", 0)} AP+${getEquipSum(unit, "apRegenBonus", 0)}`,
      tone: "good",
    });
  }

  // 9) Respawn Turns (Allies Only)
  const respawnTurns = computeRespawnTurns(unit, state);
  const armorWeight = equipItems.armor && typeof equipItems.armor.weight === "number" ? equipItems.armor.weight : (arm.weight ?? 1);
  const respFactors = respawnTurns !== null ? [
    { category: "스탯", label: `VIT ${s.vit}·END ${s.end}·WIL ${s.wil}`, delta: `회복력`, tone: "good" },
    { category: "방어구", label: `${arm.label} 중량`, delta: armorWeight > 0 ? `+${(armorWeight * 0.22).toFixed(1)}T` : "경량", tone: armorWeight >= 2 ? "bad" : "good" },
    { category: "피로도", label: band.tierLabel, delta: band.center < 30 ? "+1T 지연" : band.center < 50 ? "+0.5T" : "정상", tone: band.center < 50 ? "bad" : "good" },
  ] : [{ category: "소속", label: "적군 유닛", delta: "부활 불가", tone: "neutral" }];

  const metrics = {
    physDef:       { label: "물리 방어 & 감쇄", value: physDef, pct: Math.round(physMitigation * 100), display: `${physDef} (${Math.round(physMitigation * 100)}%)`, factors: physFactors },
    magRes:        { label: "마법 저항 & 감쇄", value: magRes, pct: Math.round(magMitigation * 100), display: `${magRes} (${Math.round(magMitigation * 100)}%)`, factors: magFactors },
    mentalRes:     { label: "정신 저항 & 감쇄", value: mentalRes, pct: Math.round(mentalMitigation * 100), display: `${mentalRes} (${Math.round(mentalMitigation * 100)}%)`, factors: menFactors },
    armorPen:      { label: "관통 / 방어무시", value: armorPen, pct: Math.round(armorPen * 100), display: `${Math.round(armorPen * 100)}%`, factors: penFactors },
    crit:          { label: "치명률 / 치명배수", value: critRate, mult: critMult, display: `${critRate}% / ×${critMult.toFixed(2)}`, factors: critFactors },
    evade:         { label: "회피율", value: evadeRate, display: `${evadeRate}%`, factors: evaFactors },
    fatigueResist: { label: "피로 저항", value: fatigueResist, pct: fatigueResistPct, display: `${fatigueResistPct >= 0 ? "+" : ""}${fatigueResistPct}%`, factors: fatFactors },
    resources:     { label: "CT 속도 / MV·AP·SP 회복", ctRate: regen.ctRate, mvRegen: regen.mvRegen, apRegen: regen.apRegen, spRegen: regen.spRegen, display: `CT ${regen.ctRate} · MV+${regen.mvRegen} · AP+${regen.apRegen} · SP+${regen.spRegen}`, factors: resFactors },
    respawn:       { label: "부활 대기 턴", value: respawnTurns, display: respawnTurns !== null ? `${respawnTurns} 라운드` : "해당 없음", factors: respFactors },
  };

  return {
    conditionBand: band,
    stats: s,
    equipItems,
    physDef,
    physMitigation,
    magRes,
    magMitigation,
    mentalRes,
    mentalMitigation,
    armorPen,
    critRate,
    critMult,
    evadeRate,
    fatigueResist,
    fatigueResistPct,
    structDmgMult,
    ctRate: regen.ctRate,
    mvRegen: regen.mvRegen,
    apRegen: regen.apRegen,
    spRegen: regen.spRegen,
    maxMv: caps.maxMv,
    maxAp: caps.maxAp,
    maxSp: caps.maxSp,
    respawnTurns,
    metrics,
    factors: {
      physDef: physFactors,
      magRes: magFactors,
      mentalRes: menFactors,
      armorPen: penFactors,
      crit: critFactors,
      evade: evaFactors,
      fatigueResist: fatFactors,
      resources: resFactors,
      respawn: respFactors,
    },
  };
}

function computeTurnEndCTRefund(unit) {
  const maxMv = Math.max(1, unit.maxMv || 40);
  const maxAp = Math.max(1, unit.maxAp || 100);
  const mvFrac = _sClamp((unit.mv || 0) / maxMv, 0, 1);
  const apFrac = _sClamp((unit.ap || 0) / maxAp, 0, 1);
  const s = normalizeUnitStats(unit);
  const arm = ARMOR_DEFS[unit.armor] || ARMOR_DEFS.leather;

  const refundMult = (0.85 + s.agi * 0.012 + getTraitSum(unit, "ctRefund", 0)) * (0.94 + (arm.ctMult - 0.86) * 0.35);
  const ctBonus = Math.min(46, Math.round((mvFrac * 18 + apFrac * 26) * refundMult));

  const mvSpentFrac = _sClamp((unit.turnMvSpent || 0) / maxMv, 0, 1.2);
  const apSpentFrac = _sClamp((unit.turnApSpent || 0) / maxAp, 0, 1.2);
  const effort = mvSpentFrac * 0.45 + apSpentFrac * 0.55;
  let fatigueDelta = 0;
  if (effort >= 0.78) {
    fatigueDelta = -Math.round((effort - 0.64) * 28);
  } else if (effort <= 0.35) {
    fatigueDelta = Math.round(5 + s.end * 0.14 + s.wil * 0.14);
  }
  return { ctBonus, mvFrac, apFrac, effort, fatigueDelta };
}

const _STATS_V9_EXPORTS = {
  STAT_META,
  AFFINITY_DEFS,
  ARMOR_DEFS,
  CLASS_DEFS,
  TRAIT_DEFS,
  EQUIP_DEFS,
  POTION_ITEMS,
  TOOL_ITEMS,
  PARTY_ITEMS,
  normalizeUnitStats,
  getTraitProduct,
  getTraitSum,
  getEquipItems,
  getEquipSum,
  getEquipProduct,
  getUnitWeaponCursor,
  hasCliffLeap,
  getUnitMaxClimb,
  getConditionBand,
  sampleCondition,
  computeFatigueResistFactor,
  adjustCondition,
  computeUnitResourceCaps,
  computeUnitRegenRates,
  computeRespawnTurns,
  computeUnitDerivedProfile,
  computeTurnEndCTRefund,
};

if (typeof globalThis !== "undefined") {
  globalThis.__V9_STATS__ = _STATS_V9_EXPORTS;
}
if (typeof window !== "undefined") {
  Object.assign(window, _STATS_V9_EXPORTS);
}
if (typeof module !== "undefined" && module.exports) {
  module.exports = _STATS_V9_EXPORTS;
}
