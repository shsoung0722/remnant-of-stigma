/*
 * 성흔의 잔영 — 흑성 대요새 공성전 (v9 Engine Module 3/4: 9 Heroes, 46 Enemies, 2-Tier Command & Skills)
 * Pure logic module: zero DOM / Canvas dependencies.
 * Safe for both Node.js CommonJS and browser concatenation after map_v9.js and stats_v9.js.
 */

const _UNITS_MAP = (typeof globalThis !== "undefined" && globalThis.__V9_MAP__)
  || (typeof require === "function" ? require("./map_v9") : {});
const _UNITS_STATS = (typeof globalThis !== "undefined" && globalThis.__V9_STATS__)
  || (typeof require === "function" ? require("./stats_v9") : {});

// ---- 2-Tier Enemy Command Hierarchy: 4 Battalions (Tier-1) -> 11 Subordinate Squads (Tier-2) ----
const BATTALION_DEFS = [
  {
    id: "b1",
    name: "제1군단 남문 공성군",
    shortName: "제1군단",
    sector: "남문 성벽·외곽 광장",
    color: "#ef4444",
    commanderId: "b1_cmd",
    hqX: 35, hqY: 42,
    alertRange: 10,
    commandRadius: 20,
    squadIds: ["g1_shield", "g1_west_fence", "g1_xbow"],
  },
  {
    id: "b2",
    name: "제2군단 서측 절벽 기동군",
    shortName: "제2군단",
    sector: "서측 절벽·협곡 회랑",
    color: "#f97316",
    commanderId: "b2_cmd",
    hqX: 13, hqY: 28,
    alertRange: 10,
    commandRadius: 20,
    squadIds: ["g2_cliff", "g2_hex", "g2_sniper"],
  },
  {
    id: "b3",
    name: "제3군단 동측 망루 화력군",
    shortName: "제3군단",
    sector: "동측 망루·중앙 광장",
    color: "#a855f7",
    commanderId: "b3_cmd",
    hqX: 35, hqY: 28,
    alertRange: 10,
    commandRadius: 24,
    squadIds: ["g3_plaza", "g3_pyro", "g3_sapper"],
  },
  {
    id: "b4",
    name: "흑갑 친위대 본진",
    shortName: "친위 본진",
    sector: "내곽 대계단·흑성 왕좌",
    color: "#f43f5e",
    commanderId: "boss",
    hqX: 35, hqY: 5,
    alertRange: 10,
    commandRadius: 24,
    squadIds: ["g4_guard", "g4_royal"],
  },
];

const SQUAD_DEFS = [
  // Battalion 1 (12 enemies)
  { id: "g1_shield",     battalionId: "b1", name: "남문 방패대",   sector: "남문 성문 앞",   color: "#ef4444", cx: 35, cy: 43, alertRange: 9 },
  { id: "g1_west_fence", battalionId: "b1", name: "서문 목책대",   sector: "서문 외곽 돌파구", color: "#dc2626", cx: 25, cy: 43, alertRange: 9 },
  { id: "g1_xbow",       battalionId: "b1", name: "동문 강노대",   sector: "남문 성벽 위",   color: "#fb7185", cx: 40, cy: 40, alertRange: 10 },
  // Battalion 2 (12 enemies)
  { id: "g2_cliff",      battalionId: "b2", name: "절벽 돌격대",   sector: "서측 2단 절벽",  color: "#f97316", cx: 13, cy: 29, alertRange: 9 },
  { id: "g2_hex",        battalionId: "b2", name: "회랑 주술대",   sector: "서측 하단 회랑", color: "#fb923c", cx: 15, cy: 36, alertRange: 9 },
  { id: "g2_sniper",     battalionId: "b2", name: "서측 저격대",   sector: "북서측 협곡",    color: "#f59e0b", cx: 16, cy: 21, alertRange: 10 },
  // Battalion 3 (12 enemies)
  { id: "g3_plaza",      battalionId: "b3", name: "중앙 광장수비대", sector: "중앙 대광장",  color: "#a855f7", cx: 35, cy: 30, alertRange: 9 },
  { id: "g3_pyro",       battalionId: "b3", name: "망루 화염대",   sector: "동측 망루 정상", color: "#c084fc", cx: 58, cy: 28, alertRange: 10 },
  { id: "g3_sapper",     battalionId: "b3", name: "동벽 파쇄대",   sector: "동측 외벽 통로", color: "#9333ea", cx: 57, cy: 36, alertRange: 9 },
  // Battalion 4 (10 enemies)
  { id: "g4_guard",      battalionId: "b4", name: "내곽 근위대",   sector: "황금 대계단",    color: "#e11d48", cx: 35, cy: 13, alertRange: 9 },
  { id: "g4_royal",      battalionId: "b4", name: "흑갑 친위대",   sector: "흑성 왕좌 성소", color: "#f43f5e", cx: 35, cy: 5,  alertRange: 10 },
];

const HERO_ROSTER_IDS = [
  "hero", "shield", "lancer", "ally", "archer",
  "priest", "crossbow", "assassin", "pyromancer",
];

// ---- Complete Skill Tables (Every skill has concise <=24-char desc, <=3 tags, explicit weaponCursor) ----
const SKILLS = {
  // 1. 한설 (성흔검사)
  hero: [
    {
      id: "ilseom", key: "1", name: "일섬",
      desc: "날카로운 성흔 참격으로 적 베기",
      tags: ["참격", "치명 보정"],
      weaponCursor: "sword",
      apCost: 38, spCost: 0, minRange: 2, maxRange: 2, power: 1.06, defPen: 0,
      aoe: "single", type: "phys", affinity: "slash", targetTeam: "enemy", spGain: 18, hits: 1, critMod: 6,
    },
    {
      id: "gale", key: "2", name: "질풍 연참",
      desc: "2연속 고속 참격과 방어 파갑",
      tags: ["참격", "2연격", "파갑"],
      weaponCursor: "sword",
      apCost: 52, spCost: 0, minRange: 2, maxRange: 2, power: 1.38, defPen: 0.20,
      aoe: "single", type: "phys", affinity: "slash", targetTeam: "enemy", spGain: 24, hits: 2, critMod: 8, applyArmorBreak: 2,
    },
    {
      id: "wave", key: "3", name: "검기 파동",
      desc: "직선 4칸 성흔 검기와 넉백",
      tags: ["성흔", "직선 4칸", "넉백"],
      weaponCursor: "sword",
      apCost: 54, spCost: 0, minRange: 2, maxRange: 4, power: 1.02, defPen: 0.15,
      aoe: "line4", type: "mag", affinity: "stigma", targetTeam: "enemy", spGain: 20, hits: 1, knockback: 1, noCounter: true,
    },
    {
      id: "pacheon", key: "4", name: "성흔 · 열검 파천무",
      desc: "십자 범위 5연 성흔 난무 초필살",
      tags: ["성흔", "십자 5연격", "고양"],
      weaponCursor: "sword",
      apCost: 55, spCost: 100, minRange: 2, maxRange: 3, power: 2.50, defPen: 0.30,
      aoe: "cross", type: "phys", affinity: "stigma", targetTeam: "enemy", spGain: 0, hits: 5, critMod: 12,
      applyFervorSelf: 2, isUltimate: true, noCounter: true,
      cutinLine: "이 검에 새겨진 맹세로, 흑성의 철벽을 가르겠다!",
    },
  ],

  // 2. 가렌 (철벽기사)
  shield: [
    {
      id: "shield_bash", key: "1", name: "방패 타격",
      desc: "중량 방패로 강타해 1칸 밀침",
      tags: ["타격", "넉백", "구조물 특효"],
      weaponCursor: "mace",
      apCost: 40, spCost: 0, minRange: 2, maxRange: 2, power: 0.98, defPen: 0.05, structDmgMult: 1.30,
      aoe: "single", type: "phys", affinity: "blunt", targetTeam: "enemy", spGain: 18, hits: 1, knockback: 1, accMod: 4,
    },
    {
      id: "iron_phalanx", key: "2", name: "철벽 진형",
      desc: "십자 아군에 철벽·냉정·활력 부여",
      tags: ["지배", "십자 버프", "철벽"],
      weaponCursor: "heal",
      apCost: 46, spCost: 0, minRange: 0, maxRange: 0, power: 0, defPen: 0,
      aoe: "cross", type: "buff", affinity: "dominion", targetTeam: "ally", spGain: 22, hits: 1,
      applyGuard: 2, applyCalm: 1, condGainAlly: 8, noCounter: true,
    },
    {
      id: "taunt_roar", key: "3", name: "도발의 포효",
      desc: "주위 3칸 적 위축·우울·행동 지연",
      tags: ["지배", "주위 3칸", "위축·지연"],
      weaponCursor: "mace",
      apCost: 44, spCost: 0, minRange: 0, maxRange: 0, power: 0.48, defPen: 0.15,
      aoe: "radius3", type: "mental", affinity: "dominion", targetTeam: "enemy", spGain: 20, hits: 1,
      applyWeaken: 2, applyGloom: 2, ctDelay: 16, forceFaceCaster: true, noCounter: true,
    },
    {
      id: "citadel_aegis", key: "4", name: "성채의 수호",
      desc: "주위 아군 치유·철벽 및 적 파갑",
      tags: ["성흔", "광역 수호", "철벽·회복"],
      weaponCursor: "heal",
      apCost: 55, spCost: 100, minRange: 0, maxRange: 0, power: 155, defPen: 0,
      aoe: "radius2", type: "aegis", affinity: "stigma", targetTeam: "ally", spGain: 0, hits: 1,
      applyGuard: 2, applyCalm: 2, condGainAlly: 16, applyArmorBreak: 2, applySlow: 1, ctDelay: 18,
      isUltimate: true, noCounter: true,
      cutinLine: "내 방패가 부서지지 않는 한, 이 진형은 무너지지 않는다!",
    },
  ],

  // 3. 유진 (돌격창병)
  lancer: [
    {
      id: "long_thrust", key: "1", name: "장창 찌르기",
      desc: "2~3칸 사거리의 날카로운 관통격",
      tags: ["관통", "장거리 근접"],
      weaponCursor: "spear",
      apCost: 38, spCost: 0, minRange: 2, maxRange: 3, power: 1.03, defPen: 0.10,
      aoe: "single", type: "phys", affinity: "pierce", targetTeam: "enemy", spGain: 18, hits: 1, critMod: 4,
    },
    {
      id: "pierce_line", key: "2", name: "관통 돌격",
      desc: "직선 4칸 적을 꿰뚫는 관통 창격",
      tags: ["관통", "직선 4칸", "방어무시"],
      weaponCursor: "spear",
      apCost: 52, spCost: 0, minRange: 2, maxRange: 4, power: 1.20, defPen: 0.25,
      aoe: "line4", type: "phys", affinity: "pierce", targetTeam: "enemy", spGain: 22, hits: 1, critMod: 6, noCounter: true,
    },
    {
      id: "phalanx_breaker", key: "3", name: "진형 붕괴",
      desc: "방진 적을 파갑하고 1칸 밀쳐냄",
      tags: ["타격", "파갑", "넉백"],
      weaponCursor: "spear",
      apCost: 50, spCost: 0, minRange: 2, maxRange: 3, power: 1.14, defPen: 0.15, structDmgMult: 1.30,
      aoe: "single", type: "phys", affinity: "blunt", targetTeam: "enemy", spGain: 20, hits: 2, applyArmorBreak: 2, knockback: 1,
    },
    {
      id: "dragon_lance", key: "4", name: "비룡 일섬",
      desc: "직선 4칸 초고속 3연 관통 초필살",
      tags: ["관통", "직선 3연격", "고관통"],
      weaponCursor: "spear",
      apCost: 55, spCost: 100, minRange: 2, maxRange: 4, power: 2.20, defPen: 0.35,
      aoe: "line4", type: "phys", affinity: "pierce", targetTeam: "enemy", spGain: 0, hits: 3, critMod: 14,
      isUltimate: true, noCounter: true,
      cutinLine: "창끝 하나로 제국의 방진을 꿰뚫어주마!",
    },
  ],

  // 4. 서린 (청화술사)
  ally: [
    {
      id: "ice_bolt", key: "1", name: "빙결 화살",
      desc: "중갑에 강한 냉기 마술 탄환",
      tags: ["마술", "중갑 특효"],
      weaponCursor: "staff_ice",
      apCost: 38, spCost: 0, minRange: 2, maxRange: 4, power: 0.98, defPen: 0.10,
      aoe: "single", type: "mag", affinity: "arcane", targetTeam: "enemy", spGain: 18, hits: 1, noCounter: true,
    },
    {
      id: "frost_storm", key: "2", name: "창빙의 폭풍",
      desc: "십자 범위 빙결 2연타 및 둔화",
      tags: ["마술", "십자 2연타", "둔화"],
      weaponCursor: "staff_ice",
      apCost: 54, spCost: 0, minRange: 2, maxRange: 4, power: 1.14, defPen: 0.10,
      aoe: "cross", type: "mag", affinity: "arcane", targetTeam: "enemy", spGain: 22, hits: 2, applySlow: 1, noCounter: true,
    },
    {
      id: "mirage_hex", key: "3", name: "환몽의 주박",
      desc: "십자 적에 환각·우울·행동 지연",
      tags: ["환각", "십자 범위", "행동 지연"],
      weaponCursor: "staff_ice",
      apCost: 48, spCost: 0, minRange: 2, maxRange: 4, power: 0.78, defPen: 0.15,
      aoe: "cross", type: "mental", affinity: "illusion", targetTeam: "enemy", spGain: 20, hits: 1,
      applyIllusion: 2, applyGloom: 1, ctDelay: 12, noCounter: true,
    },
    {
      id: "azure_heal", key: "4", name: "청화의 숨결",
      desc: "아군 HP 치유·공격 강화·정신 정화",
      tags: ["성흔", "회복·강화", "정신 정화"],
      weaponCursor: "heal",
      apCost: 44, spCost: 0, minRange: 0, maxRange: 4, power: 170, defPen: 0,
      aoe: "heal", type: "heal", affinity: "stigma", targetTeam: "ally", spGain: 18, hits: 1,
      applyAtkBuff: 2, applyCalm: 2, condGainAlly: 16, clearMental: true, noCounter: true,
    },
    {
      id: "moon_meteor", key: "5", name: "월영 · 천빙낙성",
      desc: "3x3 빙결 유성 3연타·둔화·파갑",
      tags: ["마술", "3x3 광역", "둔화·파갑"],
      weaponCursor: "staff_ice",
      apCost: 55, spCost: 100, minRange: 2, maxRange: 5, power: 1.95, defPen: 0.25,
      aoe: "box3", type: "mag", affinity: "arcane", targetTeam: "enemy", spGain: 0, hits: 3,
      applySlow: 1, applyArmorBreak: 1, isUltimate: true, noCounter: true,
      cutinLine: "차디찬 달빛이여, 흑성의 갑주를 꿰뚫어라!",
    },
  ],

  // 5. 리아 (질풍궁수)
  archer: [
    {
      id: "quick_shot", key: "1", name: "속사",
      desc: "원거리 3칸 이상에서 위력 증폭",
      tags: ["관통", "적정사거리", "고치명"],
      weaponCursor: "bow",
      apCost: 36, spCost: 0, minRange: 2, maxRange: 5, power: 0.96, defPen: 0.05,
      aoe: "single", type: "ranged", affinity: "pierce", targetTeam: "enemy", spGain: 18, hits: 1, critMod: 8, noCounter: true, sweetSpotMin: 3,
    },
    {
      id: "pierce_arrow", key: "2", name: "관통 화살",
      desc: "장거리 고관통 저격 및 파갑",
      tags: ["관통", "고관통", "파갑"],
      weaponCursor: "bow",
      apCost: 50, spCost: 0, minRange: 3, maxRange: 5, power: 1.32, defPen: 0.30,
      aoe: "single", type: "ranged", affinity: "pierce", targetTeam: "enemy", spGain: 22, hits: 1, critMod: 10, applyArmorBreak: 1, noCounter: true,
    },
    {
      id: "arrow_rain", key: "3", name: "화살비",
      desc: "3x3 구역 2연 화살 세례와 둔화",
      tags: ["관통", "3x3 광역", "둔화"],
      weaponCursor: "bow",
      apCost: 54, spCost: 0, minRange: 3, maxRange: 5, power: 0.92, defPen: 0.10,
      aoe: "box3", type: "ranged", affinity: "pierce", targetTeam: "enemy", spGain: 20, hits: 2, applySlow: 1, noCounter: true,
    },
    {
      id: "starlight_snipe", key: "4", name: "성광 관통시",
      desc: "초장거리 단발 초고화력 저격",
      tags: ["성흔", "초장거리", "고관통·치명"],
      weaponCursor: "bow",
      apCost: 55, spCost: 100, minRange: 3, maxRange: 6, power: 2.65, defPen: 0.40,
      aoe: "single", type: "ranged", affinity: "stigma", targetTeam: "enemy", spGain: 0, hits: 1, critMod: 18,
      isUltimate: true, noCounter: true,
      cutinLine: "바람이 멎은 이 순간, 심장을 꿰뚫어주지!",
    },
  ],

  // 6. 베르나 (전투사제 — NEW v9 HERO)
  priest: [
    {
      id: "holy_smite", key: "1", name: "성흔 강타",
      desc: "성광 전투둔기로 적과 구조물 강타",
      tags: ["타격", "구조물 특효"],
      weaponCursor: "mace",
      apCost: 38, spCost: 0, minRange: 2, maxRange: 2, power: 1.02, defPen: 0.10, structDmgMult: 1.25,
      aoe: "single", type: "phys", affinity: "blunt", targetTeam: "enemy", spGain: 18, hits: 1, accMod: 4,
    },
    {
      id: "sanctuary_wave", key: "2", name: "성역 치유",
      desc: "십자 아군 광역 치유·정화·냉정",
      tags: ["성흔", "십자 치유", "정화"],
      weaponCursor: "heal",
      apCost: 48, spCost: 0, minRange: 0, maxRange: 4, power: 145, defPen: 0,
      aoe: "cross", type: "heal", affinity: "stigma", targetTeam: "ally", spGain: 22, hits: 1,
      applyCalm: 2, condGainAlly: 14, clearMental: true, clearBurn: true, noCounter: true,
    },
    {
      id: "revive_prayer", key: "3", name: "소생의 기도",
      desc: "쓰러진 아군 복귀 -1턴 및 치유·강화",
      tags: ["성흔", "부활 가속", "치유·강화"],
      weaponCursor: "staff_holy",
      apCost: 50, spCost: 0, minRange: 0, maxRange: 4, power: 130, defPen: 0,
      aoe: "heal", type: "heal", affinity: "stigma", targetTeam: "ally", spGain: 24, hits: 1,
      respawnReduce: 1, applyAtkBuff: 2, applyRegen: 2, condGainAlly: 16, clearMental: true, noCounter: true,
    },
    {
      id: "divine_judgment", key: "4", name: "천벌의 성광",
      desc: "3x3 성광 심판·파갑 및 복귀 -1턴",
      tags: ["성흔", "3x3 심판", "부활 가속"],
      weaponCursor: "staff_holy",
      apCost: 55, spCost: 100, minRange: 2, maxRange: 5, power: 2.05, defPen: 0.28,
      aoe: "box3", type: "mag", affinity: "stigma", targetTeam: "enemy", spGain: 0, hits: 2,
      applyArmorBreak: 2, applyGloom: 2, respawnReduce: 1, isUltimate: true, noCounter: true,
      cutinLine: "성광의 맹세로 어둠을 태우고 동료를 불러내리라!",
    },
  ],

  // 7. 카일 (공성석궁병 — NEW v9 HERO)
  crossbow: [
    {
      id: "heavy_quarrel", key: "1", name: "파갑 볼트",
      desc: "중갑 관통·목책/성문 특효 볼트",
      tags: ["관통", "파갑", "구조물 특효"],
      weaponCursor: "crossbow",
      apCost: 40, spCost: 0, minRange: 2, maxRange: 5, power: 1.04, defPen: 0.25, structDmgMult: 1.60,
      aoe: "single", type: "ranged", affinity: "pierce", targetTeam: "enemy", spGain: 18, hits: 1, critMod: 6, noCounter: true,
    },
    {
      id: "repeater_volley", key: "2", name: "연사 볼트",
      desc: "2연발 중볼트 사격과 파갑 부여",
      tags: ["관통", "2연발", "파갑"],
      weaponCursor: "crossbow",
      apCost: 50, spCost: 0, minRange: 2, maxRange: 5, power: 1.28, defPen: 0.22, structDmgMult: 1.50,
      aoe: "single", type: "ranged", affinity: "pierce", targetTeam: "enemy", spGain: 22, hits: 2, critMod: 8, applyArmorBreak: 2, noCounter: true,
    },
    {
      id: "breach_bolt", key: "3", name: "공성 파쇄시",
      desc: "성문·방책 파괴 특화 충격 볼트",
      tags: ["타격", "구조물 특효", "넉백"],
      weaponCursor: "siege",
      apCost: 48, spCost: 0, minRange: 2, maxRange: 5, power: 1.18, defPen: 0.20, structDmgMult: 2.00,
      aoe: "single", type: "ranged", affinity: "blunt", targetTeam: "enemy", spGain: 22, hits: 1,
      knockback: 1, applyArmorBreak: 2, noCounter: true,
    },
    {
      id: "siege_barrage", key: "4", name: "공성 파쇄포",
      desc: "3x3 초고위력 공성 포격·구조물 파괴",
      tags: ["타격", "3x3 공성", "구조물 특효"],
      weaponCursor: "siege",
      apCost: 55, spCost: 100, minRange: 3, maxRange: 6, power: 2.25, defPen: 0.35, structDmgMult: 2.20,
      aoe: "box3", type: "ranged", affinity: "blunt", targetTeam: "enemy", spGain: 0, hits: 2,
      applyArmorBreak: 2, applySlow: 1, isUltimate: true, noCounter: true,
      cutinLine: "성문이든 중갑이든, 공성 파쇄포 앞에선 종잇장일 뿐!",
    },
  ],

  // 8. 세라 (암살척후 — NEW v9 HERO)
  assassin: [
    {
      id: "twin_fang", key: "1", name: "쌍아 찌르기",
      desc: "배후 공격 시 치명·위력 대폭 증폭",
      tags: ["참격", "2연격", "배후 특화"],
      weaponCursor: "dagger",
      apCost: 34, spCost: 0, minRange: 2, maxRange: 2, power: 1.00, defPen: 0.12,
      aoe: "single", type: "phys", affinity: "slash", targetTeam: "enemy", spGain: 18, hits: 2, critMod: 12, rearBonus: 0.22,
    },
    {
      id: "shadow_ambush", key: "2", name: "그림자 습격",
      desc: "반격 불가 급소 찌르기·환각 부여",
      tags: ["관통", "배후 급소", "반격 불가"],
      weaponCursor: "dagger",
      apCost: 48, spCost: 0, minRange: 2, maxRange: 2, power: 1.36, defPen: 0.28,
      aoe: "single", type: "phys", affinity: "pierce", targetTeam: "enemy", spGain: 22, hits: 1, critMod: 18,
      rearBonus: 0.30, applyIllusion: 2, noCounter: true,
    },
    {
      id: "venomed_edge", key: "3", name: "신경 마비날",
      desc: "암기 투척으로 둔화·위축·CT 지연",
      tags: ["주술", "둔화·위축", "행동 지연"],
      weaponCursor: "dagger",
      apCost: 44, spCost: 0, minRange: 2, maxRange: 3, power: 0.92, defPen: 0.18,
      aoe: "single", type: "ranged", affinity: "hex", targetTeam: "enemy", spGain: 20, hits: 1, critMod: 10,
      applySlow: 2, applyWeaken: 2, ctDelay: 18, noCounter: true,
    },
    {
      id: "phantom_execution", key: "4", name: "암영 절명참",
      desc: "4연 급소 처형·배후 치명 극대화",
      tags: ["참격", "4연 급소", "배후 처형"],
      weaponCursor: "dagger",
      apCost: 55, spCost: 100, minRange: 2, maxRange: 2, power: 2.55, defPen: 0.35,
      aoe: "single", type: "phys", affinity: "slash", targetTeam: "enemy", spGain: 0, hits: 4, critMod: 24,
      rearBonus: 0.35, isUltimate: true, noCounter: true,
      cutinLine: "눈을 깜빡인 순간, 이미 네 등 뒤는 끝났다.",
    },
  ],

  // 9. 이그니스 (화염마도사 — NEW v9 HERO)
  pyromancer: [
    {
      id: "ember_bolt", key: "1", name: "화염탄",
      desc: "화상을 남기는 고열 화염 탄환",
      tags: ["마술", "화상", "구조물 특효"],
      weaponCursor: "staff_fire",
      apCost: 38, spCost: 0, minRange: 2, maxRange: 4, power: 1.00, defPen: 0.12, structDmgMult: 1.35,
      aoe: "single", type: "mag", affinity: "arcane", targetTeam: "enemy", spGain: 18, hits: 1, applyBurn: 2, noCounter: true,
    },
    {
      id: "fireball_arc", key: "2", name: "화염구",
      desc: "십자 폭발 화염·화상·목책 소각",
      tags: ["마술", "십자 화상", "구조물 특효"],
      weaponCursor: "staff_fire",
      apCost: 52, spCost: 0, minRange: 2, maxRange: 5, power: 1.20, defPen: 0.15, structDmgMult: 1.60,
      aoe: "cross", type: "mag", affinity: "arcane", targetTeam: "enemy", spGain: 22, hits: 1, applyBurn: 2, noCounter: true, ignoreWallCover: true,
    },
    {
      id: "siege_mortar", key: "3", name: "곡사 화염포격",
      desc: "성벽 너머 3x3 곡사 화염·파갑",
      tags: ["마술", "성벽 곡사", "3x3 화상"],
      weaponCursor: "staff_fire",
      apCost: 56, spCost: 0, minRange: 3, maxRange: 6, power: 1.06, defPen: 0.18, structDmgMult: 1.75,
      aoe: "box3", type: "mag", affinity: "arcane", targetTeam: "enemy", spGain: 24, hits: 1,
      applyBurn: 2, applyArmorBreak: 1, noCounter: true, ignoreWallCover: true,
    },
    {
      id: "magma_eruption", key: "4", name: "용암 분출",
      desc: "3x3 대지 용암 폭발·강화 화상·파갑",
      tags: ["마술", "3x3 용암", "구조물 특효"],
      weaponCursor: "staff_fire",
      apCost: 55, spCost: 100, minRange: 2, maxRange: 5, power: 2.35, defPen: 0.28, structDmgMult: 2.00,
      aoe: "box3", type: "mag", affinity: "arcane", targetTeam: "enemy", spGain: 0, hits: 3,
      applyBurn: 3, applyArmorBreak: 2, isUltimate: true, noCounter: true, ignoreWallCover: true,
      cutinLine: "흑성의 성벽이여, 태초의 용암 아래 재가 되어라!",
    },
  ],

  // ---- 11 Enemy Class Skill Sets ----
  boss: [
    {
      id: "boss_slash", key: "1", name: "흑철 대검",
      desc: "패왕의 육중한 대검 참격",
      tags: ["참격", "고화력"],
      weaponCursor: "sword",
      apCost: 42, spCost: 0, minRange: 2, maxRange: 2, power: 1.08, defPen: 0.14, structDmgMult: 1.45,
      aoe: "single", type: "phys", affinity: "slash", targetTeam: "enemy", spGain: 18, hits: 1, critMod: 6,
    },
    {
      id: "boss_crush", key: "2", name: "파쇄 일격",
      desc: "파갑과 넉백을 동반한 분쇄격",
      tags: ["타격", "파갑", "넉백"],
      weaponCursor: "sword",
      apCost: 52, spCost: 0, minRange: 2, maxRange: 2, power: 1.22, defPen: 0.20, structDmgMult: 1.60,
      aoe: "single", type: "phys", affinity: "blunt", targetTeam: "enemy", spGain: 22, hits: 1, knockback: 1, applyArmorBreak: 2,
    },
    {
      id: "boss_dread", key: "3", name: "패왕의 위압",
      desc: "주위 3칸 공포·우울·행동 지연",
      tags: ["지배", "주위 3칸", "공포"],
      weaponCursor: "sword",
      apCost: 48, spCost: 0, minRange: 0, maxRange: 0, power: 0.58, defPen: 0.20,
      aoe: "radius3", type: "mental", affinity: "dominion", targetTeam: "enemy", spGain: 20, hits: 1,
      applyFear: 1, applyGloom: 1, ctDelay: 18, noCounter: true,
    },
  ],
  e_captain: [
    {
      id: "cap_cleave", key: "1", name: "군단장 참격",
      desc: "지휘관 대검의 정교한 참격",
      tags: ["참격", "치명 보정"],
      weaponCursor: "sword",
      apCost: 40, spCost: 0, minRange: 2, maxRange: 2, power: 1.06, defPen: 0.12, structDmgMult: 1.30,
      aoe: "single", type: "phys", affinity: "slash", targetTeam: "enemy", spGain: 16, hits: 1, critMod: 6,
    },
    {
      id: "cap_order_strike", key: "2", name: "진격 명령격",
      desc: "강력한 타격과 파갑·우울 압박",
      tags: ["지배", "파갑", "행동 지연"],
      weaponCursor: "sword",
      apCost: 50, spCost: 0, minRange: 2, maxRange: 2, power: 1.18, defPen: 0.16,
      aoe: "single", type: "phys", affinity: "blunt", targetTeam: "enemy", spGain: 20, hits: 1,
      applyArmorBreak: 2, applyGloom: 1, ctDelay: 12,
    },
  ],
  e_shield: [
    {
      id: "e_shield_strike", key: "1", name: "철벽 강타",
      desc: "중갑 방패와 철퇴의 안정 타격",
      tags: ["타격", "근접"],
      weaponCursor: "mace",
      apCost: 42, spCost: 0, minRange: 2, maxRange: 2, power: 0.96, defPen: 0.05, structDmgMult: 1.20,
      aoe: "single", type: "phys", affinity: "blunt", targetTeam: "enemy", spGain: 14, hits: 1,
    },
    {
      id: "e_press", key: "2", name: "방진 압박",
      desc: "정면 시선 고정·우울·행동 지연",
      tags: ["지배", "우울", "행동 지연"],
      weaponCursor: "mace",
      apCost: 48, spCost: 0, minRange: 2, maxRange: 2, power: 0.72, defPen: 0.10,
      aoe: "single", type: "mental", affinity: "dominion", targetTeam: "enemy", spGain: 16, hits: 1,
      applyGloom: 1, ctDelay: 12, forceFaceCaster: true,
    },
  ],
  e_spear: [
    {
      id: "spear_thrust", key: "1", name: "제국 장창",
      desc: "2~3칸 사거리의 제식 관통 창격",
      tags: ["관통", "2~3칸"],
      weaponCursor: "spear",
      apCost: 40, spCost: 0, minRange: 2, maxRange: 3, power: 1.00, defPen: 0.10,
      aoe: "single", type: "phys", affinity: "pierce", targetTeam: "enemy", spGain: 14, hits: 1, critMod: 4,
    },
    {
      id: "spear_rend", key: "2", name: "갑옷 꿰뚫기",
      desc: "높은 관통력으로 갑주 파갑",
      tags: ["관통", "파갑"],
      weaponCursor: "spear",
      apCost: 54, spCost: 0, minRange: 2, maxRange: 3, power: 1.18, defPen: 0.25,
      aoe: "single", type: "phys", affinity: "pierce", targetTeam: "enemy", spGain: 18, hits: 1, applyArmorBreak: 1,
    },
  ],
  e_sword: [
    {
      id: "soldier_slash", key: "1", name: "기습 참격",
      desc: "빠른 속도의 돌격 참격",
      tags: ["참격", "치명 보정"],
      weaponCursor: "sword",
      apCost: 36, spCost: 0, minRange: 2, maxRange: 2, power: 1.00, defPen: 0.05,
      aoe: "single", type: "phys", affinity: "slash", targetTeam: "enemy", spGain: 14, hits: 1, critMod: 8,
    },
    {
      id: "raider_frenzy", key: "2", name: "광란의 베기",
      desc: "2연타 참격과 자신 고양 부여",
      tags: ["참격", "2연격", "고양"],
      weaponCursor: "sword",
      apCost: 50, spCost: 0, minRange: 2, maxRange: 2, power: 1.16, defPen: 0.10,
      aoe: "single", type: "phys", affinity: "slash", targetTeam: "enemy", spGain: 18, hits: 2, critMod: 10, applyFervorSelf: 2,
    },
  ],
  e_crossbow: [
    {
      id: "heavy_bolt", key: "1", name: "강노 사격",
      desc: "방어 관통력이 높은 강노 사격",
      tags: ["관통", "원거리"],
      weaponCursor: "crossbow",
      apCost: 40, spCost: 0, minRange: 2, maxRange: 5, power: 0.96, defPen: 0.18, structDmgMult: 1.25,
      aoe: "single", type: "ranged", affinity: "pierce", targetTeam: "enemy", spGain: 14, hits: 1, critMod: 6, noCounter: true,
    },
    {
      id: "hex_bolt", key: "2", name: "부식 독시",
      desc: "파갑과 우울을 유발하는 저주 볼트",
      tags: ["주술", "파갑", "우울"],
      weaponCursor: "crossbow",
      apCost: 52, spCost: 0, minRange: 2, maxRange: 5, power: 0.92, defPen: 0.15,
      aoe: "single", type: "mag", affinity: "hex", targetTeam: "enemy", spGain: 18, hits: 1, applyArmorBreak: 1, applyGloom: 1, noCounter: true,
    },
  ],
  e_sniper: [
    {
      id: "sniper_shot", key: "1", name: "장궁 저격",
      desc: "초장거리 고정밀 치명 사격",
      tags: ["관통", "장거리", "고치명"],
      weaponCursor: "bow",
      apCost: 40, spCost: 0, minRange: 3, maxRange: 6, power: 1.00, defPen: 0.18,
      aoe: "single", type: "ranged", affinity: "pierce", targetTeam: "enemy", spGain: 14, hits: 1, critMod: 10, noCounter: true, sweetSpotMin: 4,
    },
    {
      id: "pin_arrow", key: "2", name: "족쇄 화살",
      desc: "발목을 노려 둔화를 부여",
      tags: ["관통", "둔화"],
      weaponCursor: "bow",
      apCost: 50, spCost: 0, minRange: 3, maxRange: 6, power: 0.95, defPen: 0.12,
      aoe: "single", type: "ranged", affinity: "pierce", targetTeam: "enemy", spGain: 16, hits: 1, applySlow: 2, noCounter: true,
    },
  ],
  e_hexer: [
    {
      id: "dark_hex", key: "1", name: "암흑 주살",
      desc: "갑주를 부식시키는 암흑 주술",
      tags: ["주술", "파갑"],
      weaponCursor: "staff_ice",
      apCost: 40, spCost: 0, minRange: 2, maxRange: 4, power: 0.95, defPen: 0.12,
      aoe: "single", type: "mag", affinity: "hex", targetTeam: "enemy", spGain: 16, hits: 1, applyArmorBreak: 1, noCounter: true,
    },
    {
      id: "mirage_mist", key: "2", name: "환각의 안개",
      desc: "십자 구역에 환각 저주 살포",
      tags: ["환각", "십자 범위"],
      weaponCursor: "staff_ice",
      apCost: 48, spCost: 0, minRange: 2, maxRange: 4, power: 0.72, defPen: 0.10,
      aoe: "cross", type: "mental", affinity: "illusion", targetTeam: "enemy", spGain: 18, hits: 1, applyIllusion: 2, noCounter: true,
    },
    {
      id: "dread_whisp", key: "3", name: "절망의 속삭임",
      desc: "정신을 잠식해 우울·행동 지연",
      tags: ["정서", "우울", "행동 지연"],
      weaponCursor: "staff_ice",
      apCost: 46, spCost: 0, minRange: 2, maxRange: 4, power: 0.78, defPen: 0.10,
      aoe: "single", type: "mental", affinity: "emotion", targetTeam: "enemy", spGain: 18, hits: 1, applyGloom: 2, ctDelay: 14, noCounter: true,
    },
  ],
  e_sapper: [
    {
      id: "sapper_smash", key: "1", name: "공성 망치격",
      desc: "중갑과 목책을 부수는 묵직한 일격",
      tags: ["타격", "구조물 특효", "파갑"],
      weaponCursor: "siege",
      apCost: 44, spCost: 0, minRange: 2, maxRange: 2, power: 1.12, defPen: 0.18, structDmgMult: 1.70,
      aoe: "single", type: "phys", affinity: "blunt", targetTeam: "enemy", spGain: 16, hits: 1, applyArmorBreak: 2,
    },
    {
      id: "sapper_quake", key: "2", name: "파쇄 충격",
      desc: "적을 1칸 밀치고 방진 균열 유발",
      tags: ["타격", "넉백", "구조물 특효"],
      weaponCursor: "siege",
      apCost: 52, spCost: 0, minRange: 2, maxRange: 2, power: 1.16, defPen: 0.15, structDmgMult: 1.85,
      aoe: "single", type: "phys", affinity: "blunt", targetTeam: "enemy", spGain: 18, hits: 1, knockback: 1, applySlow: 1,
    },
  ],
  e_pyro: [
    {
      id: "e_flame_bolt", key: "1", name: "적염 화구",
      desc: "화상을 남기는 제국 화염 마법",
      tags: ["마술", "화상"],
      weaponCursor: "staff_fire",
      apCost: 40, spCost: 0, minRange: 2, maxRange: 4, power: 0.96, defPen: 0.12, structDmgMult: 1.35,
      aoe: "single", type: "mag", affinity: "arcane", targetTeam: "enemy", spGain: 16, hits: 1, applyBurn: 2, noCounter: true,
    },
    {
      id: "e_flame_burst", key: "2", name: "화염 작열",
      desc: "십자 구역에 고열 화염 폭발",
      tags: ["마술", "십자 화상"],
      weaponCursor: "staff_fire",
      apCost: 52, spCost: 0, minRange: 2, maxRange: 5, power: 1.04, defPen: 0.14, structDmgMult: 1.50,
      aoe: "cross", type: "mag", affinity: "arcane", targetTeam: "enemy", spGain: 18, hits: 1, applyBurn: 2, noCounter: true, ignoreWallCover: true,
    },
  ],
  e_scout: [
    {
      id: "scout_slice", key: "1", name: "척후 단검격",
      desc: "고속 2연 단검·배후 치명 특화",
      tags: ["참격", "2연격", "배후 특화"],
      weaponCursor: "dagger",
      apCost: 34, spCost: 0, minRange: 2, maxRange: 2, power: 0.96, defPen: 0.12,
      aoe: "single", type: "phys", affinity: "slash", targetTeam: "enemy", spGain: 14, hits: 2, critMod: 10, rearBonus: 0.20,
    },
    {
      id: "scout_cripple", key: "2", name: "힘줄 베기",
      desc: "적을 둔화시키고 CT를 지연",
      tags: ["관통", "둔화", "행동 지연"],
      weaponCursor: "dagger",
      apCost: 46, spCost: 0, minRange: 2, maxRange: 2, power: 1.04, defPen: 0.18,
      aoe: "single", type: "phys", affinity: "pierce", targetTeam: "enemy", spGain: 16, hits: 1, applySlow: 2, ctDelay: 14, noCounter: true,
    },
  ],
};

// Legacy alias for any v8 code looking up SKILLS.e_archer
SKILLS.e_archer = SKILLS.e_crossbow;

const DIALOGUES = {
  opening: [
    { left: "shield", right: "boss", active: "left", speaker: "철벽기사 가렌", text: "72칸 흑성 대성채다. 3개 외곽 군단과 남문 성문 목책을 돌파해 왕좌까지 진격한다!" },
    { left: "crossbow", right: "boss", active: "left", speaker: "공성석궁병 카일", text: "성문 목책과 바리케이드는 내 공성 석궁에 맡겨둬. 지휘관부터 끊으면 군단 전체가 흔들릴 거야." },
    { left: "hero", right: "boss", active: "right", speaker: "흑갑장군 바르카스", text: "아홉 명이서 흑성 대성채를 넘보겠다고? 제1~제3군단, 전원 배치! 성문 아래에서 짓밟아라!" },
  ],
  bossPhase2: [
    { left: "hero", right: "boss", active: "right", speaker: "흑갑장군 바르카스", text: "외곽 군단이 모두 뚫리다니… 흑성의 패왕파로 직접 끝장을 내주마!" },
    { left: "priest", right: "boss", active: "left", speaker: "전투사제 베르나", text: "패왕파가 응집되고 있어요—모두 방어 태세와 집중 포화로 파쇄해야 해요!" },
  ],
  victory: [
    { left: "hero", right: "boss", active: "right", speaker: "흑갑장군 바르카스", text: "흑성 대성채의 세 군단과 친위대가 모두 무너지다니… 훌륭한 지휘로군…" },
    { left: "hero", right: "ally", active: "left", speaker: "한설", text: "흑성 대요새가 완전히 함락되었다. 모두 수고했다." },
  ],
  defeat: [
    { left: "hero", right: "boss", active: "right", speaker: "흑갑장군 바르카스", text: "성채의 벽은 그리 호락호락하지 않다. 전열을 다시 세우고 돌아와라." },
  ],
};

// ---- Flat Skill Lookup Table (for Save/Load re-hydration without duplicating skill objects) ----
const SKILLS_BY_ID = {};
for (const arr of Object.values(SKILLS)) {
  if (!Array.isArray(arr)) continue;
  for (const sk of arr) {
    if (sk && sk.id && !SKILLS_BY_ID[sk.id]) SKILLS_BY_ID[sk.id] = sk;
  }
}

// ---- Reusable Enemy Class Templates (Shared by createInitialState & v10 Map Editor) ----
const ENEMY_CLASS_TEMPLATES = {
  heavy_guard: {
    armor: "plate", traits: ["phalanx_drill"], isShield: true,
    spriteKey: "soldier", portraitKey: "e_shield", weaponCursor: "mace",
    equip: { weapon: "wpn_imp_tower_mace", armor: "arm_imp_plate", relic: "rel_imp_insignia" },
    hp: 225, atk: 58, mag: 12, def: 30, move: 4, basicRange: [2, 2], skills: SKILLS.e_shield,
    stats: { vit: 18, str: 16, dex: 11, agi: 9, end: 18, int: 8, wil: 14, luk: 9 },
  },
  imperial_lancer: {
    armor: "leather", traits: ["spear_mastery"], isSpear: true,
    spriteKey: "soldier", portraitKey: "e_lancer", weaponCursor: "spear",
    equip: { weapon: "wpn_imp_halberd", armor: "arm_imp_leather", relic: "rel_imp_insignia" },
    hp: 198, atk: 63, mag: 12, def: 20, move: 4, basicRange: [2, 3], skills: SKILLS.e_spear,
    stats: { vit: 15, str: 15, dex: 14, agi: 14, end: 15, int: 9, wil: 11, luk: 11 },
  },
  assault_sword: {
    armor: "leather", traits: ["bloodlust"],
    spriteKey: "soldier", portraitKey: "e_sword", weaponCursor: "sword",
    equip: { weapon: "wpn_imp_broadsword", armor: "arm_imp_leather", relic: "rel_imp_insignia" },
    hp: 186, atk: 65, mag: 12, def: 18, move: 5, basicRange: [2, 2], skills: SKILLS.e_sword,
    stats: { vit: 14, str: 16, dex: 15, agi: 17, end: 14, int: 9, wil: 10, luk: 13 },
  },
  crossbow: {
    armor: "cloth", traits: ["eagle_eye"], isArcher: true,
    spriteKey: "enemy_archer", portraitKey: "e_crossbow", weaponCursor: "crossbow",
    equip: { weapon: "wpn_imp_crossbow", armor: "arm_imp_cloth", relic: "rel_imp_insignia" },
    hp: 156, atk: 62, mag: 16, def: 15, move: 4, basicRange: [2, 5], skills: SKILLS.e_crossbow,
    stats: { vit: 12, str: 12, dex: 17, agi: 15, end: 12, int: 10, wil: 11, luk: 13 },
  },
  longbow_sniper: {
    armor: "cloth", traits: ["eagle_eye", "wind_step"], isArcher: true,
    spriteKey: "enemy_archer", portraitKey: "e_sniper", weaponCursor: "bow",
    equip: { weapon: "wpn_imp_longbow", armor: "arm_imp_cloth", relic: "rel_hawk_lens" },
    hp: 152, atk: 65, mag: 14, def: 14, move: 4, basicRange: [3, 6], skills: SKILLS.e_sniper,
    stats: { vit: 11, str: 12, dex: 19, agi: 17, end: 12, int: 10, wil: 11, luk: 15 },
  },
  imperial_hexer: {
    armor: "robe", traits: ["dark_chant"], isMage: true, isHexer: true,
    spriteKey: "e_mage", portraitKey: "e_hexer", weaponCursor: "staff_ice",
    equip: { weapon: "wpn_imp_hex_staff", armor: "arm_imp_robe", relic: "rel_imp_insignia" },
    hp: 162, atk: 34, mag: 68, def: 15, move: 4, basicRange: [2, 4], skills: SKILLS.e_hexer,
    stats: { vit: 11, str: 8, dex: 13, agi: 13, end: 11, int: 18, wil: 17, luk: 12 },
  },
  siege_sapper: {
    armor: "plate", traits: ["sapper_might", "phalanx_drill"], isShield: false,
    spriteKey: "e_sapper", portraitKey: "e_sapper", weaponCursor: "siege",
    equip: { weapon: "wpn_imp_warhammer", armor: "arm_imp_plate", relic: "rel_imp_insignia" },
    hp: 235, atk: 68, mag: 12, def: 28, move: 4, basicRange: [2, 2], skills: SKILLS.e_sapper,
    stats: { vit: 19, str: 19, dex: 12, agi: 9, end: 19, int: 8, wil: 13, luk: 10 },
  },
  battle_mage: {
    armor: "robe", traits: ["ember_mastery"], isMage: true,
    spriteKey: "e_mage", portraitKey: "e_pyro", weaponCursor: "staff_fire",
    equip: { weapon: "wpn_imp_pyro_staff", armor: "arm_imp_robe", relic: "rel_crimson_core" },
    hp: 164, atk: 34, mag: 70, def: 14, move: 4, basicRange: [2, 4], skills: SKILLS.e_pyro,
    stats: { vit: 11, str: 8, dex: 14, agi: 13, end: 11, int: 19, wil: 15, luk: 13 },
  },
  shadow_scout: {
    armor: "cloth", traits: ["shadow_step"],
    spriteKey: "e_scout", portraitKey: "e_scout", weaponCursor: "dagger",
    equip: { weapon: "wpn_imp_twin_blade", armor: "arm_imp_cloth", relic: "rel_night_veil" },
    hp: 164, atk: 66, mag: 14, def: 15, move: 5, basicRange: [2, 2], skills: SKILLS.e_scout,
    stats: { vit: 12, str: 14, dex: 17, agi: 19, end: 13, int: 10, wil: 11, luk: 16 },
  },
  battalion_captain: {
    armor: "plate", traits: ["commander_presence", "steadfast"], commandTier: 1, isCommander: true,
    spriteKey: "e_captain", portraitKey: "e_captain", weaponCursor: "sword",
    equip: { weapon: "wpn_captain_greatsword", armor: "arm_imp_plate", relic: "rel_commander_seal" },
    hp: 340, atk: 74, mag: 26, def: 32, move: 4, basicRange: [2, 2], skills: SKILLS.e_captain,
    stats: { vit: 20, str: 18, dex: 15, agi: 13, end: 19, int: 13, wil: 18, luk: 13 },
  },
  overlord: {
    armor: "plate", traits: ["iron_will", "dread_aura", "commander_presence"], commandTier: 1, isCommander: true, isBoss: true,
    spriteKey: "boss", portraitKey: "boss", weaponCursor: "sword",
    equip: { weapon: "wpn_overlord_blade", armor: "arm_overlord_plate", relic: "rel_blackstar_heart" },
    hp: 840, atk: 90, mag: 58, def: 34, move: 4, basicRange: [2, 2], skills: SKILLS.boss,
    stats: { vit: 24, str: 22, dex: 17, agi: 14, end: 23, int: 16, wil: 22, luk: 15 },
  },
};

function _buildUnitRecord(cfg) {
  const CLASS_DEFS_REF = _UNITS_STATS.CLASS_DEFS || {};
  const computeCaps = _UNITS_STATS.computeUnitResourceCaps;
  const cls = CLASS_DEFS_REF[cfg.classKey] || { label: cfg.classLabelKo || "" };
  const sq = cfg.squadId ? SQUAD_DEFS.find((s) => s.id === cfg.squadId) : null;
  const bat = cfg.battalionId
    ? BATTALION_DEFS.find((b) => b.id === cfg.battalionId)
    : (sq ? BATTALION_DEFS.find((b) => b.id === sq.battalionId) : null);

  const u = {
    placed: cfg.team === "ally" ? false : true,
    ct: cfg.team === "ally" ? (cfg.initCt ?? 48) : (cfg.initCt ?? 24),
    sp: cfg.sp ?? (cfg.team === "ally" ? 45 : 30),
    maxSp: 100,
    condBase: cfg.condBase ?? 72,
    moved: false,
    acted: false,
    overwatchBonus: false,
    overwatchPower: 0,
    deathCount: 0,
    respawnTurnsLeft: 0,
    retired: false,
    moveAnchor: null,
    turnMvSpent: 0,
    turnApSpent: 0,
    usedSkillsThisTurn: [],
    actionsTakenThisTurn: 0,
    slowTurns: 0,
    atkBuffTurns: 0,
    armorBreakTurns: 0,
    guardTurns: 0,
    weakenTurns: 0,
    brokenTurns: 0,
    illusionTurns: 0,
    fervorTurns: 0,
    calmTurns: 0,
    gloomTurns: 0,
    fearTurns: 0,
    regenTurns: 0,
    burnTurns: 0,
    battalionId: bat ? bat.id : null,
    battalionNameKo: bat ? bat.name : null,
    squadId: sq ? sq.id : null,
    squadNameKo: sq ? sq.name : null,
    commandTier: cfg.commandTier ?? (cfg.team === "enemy" ? 2 : 0),
    classLabelKo: cfg.classLabelKo || cls.label,
    ...cfg,
    maxHp: cfg.maxHp ?? cfg.hp,
  };

  const caps = computeCaps ? computeCaps(u) : { maxMv: 40, maxAp: 100, maxSp: 100 };
  u.maxMv = caps.maxMv;
  u.maxAp = caps.maxAp;
  u.mv = Math.round(caps.maxMv * 0.55);
  u.ap = Math.round(caps.maxAp * 0.40);
  return u;
}

function createEnemyUnitFromClass(id, squadId, name, classKey, gx, gy, overrides = {}, difficulty = "standard") {
  const isHard = difficulty === "tactical";
  const hpMult = isHard ? 1.18 : 1.0;
  const atkMult = isHard ? 1.10 : 1.0;
  const CLASS_DEFS_REF = _UNITS_STATS.CLASS_DEFS || {};
  const sq = SQUAD_DEFS.find((s) => s.id === squadId) || SQUAD_DEFS[0];
  const tpl = ENEMY_CLASS_TEMPLATES[classKey] || ENEMY_CLASS_TEMPLATES.imperial_lancer;
  const hpScale = overrides.hpScale ?? 1.0;
  const atkScale = overrides.atkScale ?? 1.0;
  const finalName = name || CLASS_DEFS_REF[classKey]?.label || classKey;
  return _buildUnitRecord({
    ...tpl,
    id,
    squadId: sq.id,
    battalionId: sq.battalionId,
    name: finalName,
    role: `${sq.name} · ${CLASS_DEFS_REF[classKey]?.label || classKey}`,
    team: "enemy",
    classKey,
    gx,
    gy,
    facing: overrides.facing || "SW",
    hp: Math.round(tpl.hp * hpScale * hpMult),
    atk: Math.round(tpl.atk * atkScale * atkMult),
    mag: Math.round(tpl.mag * atkScale * (tpl.isMage || tpl.isBoss ? atkMult : 1.0)),
    traits: [...(overrides.traits || tpl.traits || [])],
    stats: { ...tpl.stats, ...(overrides.stats || {}) },
    equip: { ...tpl.equip, ...(overrides.equip || {}) },
    ...overrides,
  });
}

// ---- Initial State Factory (9 Heroes + 46 Enemies + 4 Battalions + 11 Squads + 20 Destructibles) ----
function createInitialState(difficulty = "standard", zonePreset = "south") {
  const PARTY_ITEMS_REF = _UNITS_STATS.PARTY_ITEMS || [];
  const buildZone = _UNITS_MAP.buildZonePreset;
  const makeObs = _UNITS_MAP.createInitialObstacles;

  const mk = (cfg) => _buildUnitRecord(cfg);

  const battalions = {};
  for (const b of BATTALION_DEFS) {
    battalions[b.id] = {
      ...b,
      squadIds: [...b.squadIds],
      alerted: false,
      cleared: false,
      commanderDefeated: false,
    };
  }

  const squads = {};
  for (const s of SQUAD_DEFS) {
    squads[s.id] = { ...s, alerted: false, cleared: false };
  }

  const items = {};
  for (const it of PARTY_ITEMS_REF) items[it.id] = it.initQty;

  const mkEnemy = (id, squadId, name, classKey, gx, gy, overrides = {}) =>
    createEnemyUnitFromClass(id, squadId, name, classKey, gx, gy, overrides, difficulty);

  const units = [
    // ==================== 9 PLAYABLE HEROES ====================
    mk({
      id: "hero", name: "한설", role: "성흔검사 · 가죽", team: "ally",
      classKey: "stigma_blade", armor: "leather", traits: ["stigma_blood", "duelist"],
      spriteKey: "hero", portraitKey: "hero", cutinKey: "hero", weaponCursor: "sword",
      equip: { weapon: "wpn_stigma_blade", armor: "arm_stigma_leather", relic: "rel_stigma_crest" },
      gx: -1, gy: -1, facing: "NE", hp: 375, sp: 60, initCt: 64, move: 5, atk: 84, mag: 44, def: 24,
      stats: { vit: 16, str: 17, dex: 17, agi: 16, end: 16, int: 13, wil: 15, luk: 15 },
      basicRange: [2, 2], skills: SKILLS.hero,
    }),
    mk({
      id: "shield", name: "가렌", role: "철벽기사 · 중갑", team: "ally",
      classKey: "vanguard", armor: "plate", traits: ["iron_wall", "steadfast"], isShield: true,
      spriteKey: "shield", portraitKey: "shield", cutinKey: "shield", weaponCursor: "mace",
      equip: { weapon: "wpn_aegis_mace", armor: "arm_citadel_plate", relic: "rel_iron_oath" },
      gx: -1, gy: -1, facing: "NE", hp: 490, sp: 50, initCt: 48, move: 4, atk: 72, mag: 16, def: 38,
      stats: { vit: 21, str: 19, dex: 13, agi: 10, end: 20, int: 9, wil: 18, luk: 11 },
      basicRange: [2, 2], skills: SKILLS.shield,
    }),
    mk({
      id: "lancer", name: "유진", role: "돌격창병 · 가죽", team: "ally",
      classKey: "lancer", armor: "leather", traits: ["skirmisher", "spear_mastery"], isSpear: true,
      spriteKey: "lancer", portraitKey: "lancer", cutinKey: "lancer", weaponCursor: "spear",
      equip: { weapon: "wpn_gale_lance", armor: "arm_skirmish_brigandine", relic: "rel_gale_charm" },
      gx: -1, gy: -1, facing: "NE", hp: 360, sp: 50, initCt: 62, move: 5, atk: 79, mag: 14, def: 24,
      stats: { vit: 16, str: 16, dex: 16, agi: 17, end: 17, int: 10, wil: 13, luk: 13 },
      basicRange: [2, 3], skills: SKILLS.lancer,
    }),
    mk({
      id: "ally", name: "서린", role: "청화술사 · 로브", team: "ally",
      classKey: "mystic", armor: "robe", traits: ["mana_conduit", "clear_mind"], isMage: true,
      spriteKey: "ally", portraitKey: "ally", cutinKey: "ally", weaponCursor: "staff_ice",
      equip: { weapon: "wpn_azure_staff", armor: "arm_azure_robe", relic: "rel_moon_prism" },
      gx: -1, gy: -1, facing: "NE", hp: 275, sp: 45, initCt: 54, move: 4, atk: 38, mag: 80, def: 16,
      stats: { vit: 11, str: 8, dex: 14, agi: 13, end: 11, int: 20, wil: 18, luk: 14 },
      basicRange: [2, 4], skills: SKILLS.ally,
    }),
    mk({
      id: "archer", name: "리아", role: "질풍궁수 · 천갑", team: "ally",
      classKey: "ranger", armor: "cloth", traits: ["wind_step", "eagle_eye"], isArcher: true,
      spriteKey: "archer", portraitKey: "archer", cutinKey: "archer", weaponCursor: "bow",
      equip: { weapon: "wpn_wind_longbow", armor: "arm_wind_cloak", relic: "rel_hawk_lens" },
      gx: -1, gy: -1, facing: "NE", hp: 260, sp: 45, initCt: 63, move: 5, atk: 83, mag: 16, def: 14,
      stats: { vit: 10, str: 13, dex: 20, agi: 19, end: 12, int: 11, wil: 12, luk: 18 },
      basicRange: [2, 5], skills: SKILLS.archer,
    }),
    mk({
      id: "priest", name: "베르나", role: "전투사제 · 중갑", team: "ally",
      classKey: "battle_priest", armor: "plate", traits: ["holy_aegis", "revive_grace"], isMage: true, isHealer: true,
      spriteKey: "priest", portraitKey: "priest", cutinKey: "priest", weaponCursor: "mace",
      equip: { weapon: "wpn_holy_mace", armor: "arm_templar_mail", relic: "rel_saint_censer" },
      gx: -1, gy: -1, facing: "NE", hp: 380, sp: 55, initCt: 52, move: 4, atk: 68, mag: 74, def: 28,
      stats: { vit: 18, str: 15, dex: 13, agi: 11, end: 17, int: 17, wil: 21, luk: 14 },
      basicRange: [2, 2], skills: SKILLS.priest,
    }),
    mk({
      id: "crossbow", name: "카일", role: "공성석궁병 · 가죽", team: "ally",
      classKey: "siege_crossbow", armor: "leather", traits: ["siege_expert", "heavy_bolt_drill"], isArcher: true,
      spriteKey: "crossbow", portraitKey: "crossbow", cutinKey: "crossbow", weaponCursor: "crossbow",
      equip: { weapon: "wpn_siege_arbalest", armor: "arm_siege_coat", relic: "rel_siege_gear" },
      gx: -1, gy: -1, facing: "NE", hp: 325, sp: 50, initCt: 56, move: 4, atk: 86, mag: 18, def: 22,
      stats: { vit: 15, str: 16, dex: 19, agi: 13, end: 16, int: 12, wil: 14, luk: 14 },
      basicRange: [2, 5], skills: SKILLS.crossbow,
    }),
    mk({
      id: "assassin", name: "세라", role: "암살척후 · 천갑", team: "ally",
      classKey: "assassin_scout", armor: "cloth", traits: ["shadow_step", "backstab_master"], isAssassin: true,
      spriteKey: "assassin", portraitKey: "assassin", cutinKey: "assassin", weaponCursor: "dagger",
      equip: { weapon: "wpn_shadow_daggers", armor: "arm_shadow_garb", relic: "rel_night_veil" },
      gx: -1, gy: -1, facing: "NE", hp: 270, sp: 55, initCt: 72, move: 6, atk: 85, mag: 24, def: 15,
      stats: { vit: 11, str: 14, dex: 19, agi: 22, end: 13, int: 11, wil: 12, luk: 19 },
      basicRange: [2, 2], skills: SKILLS.assassin,
    }),
    mk({
      id: "pyromancer", name: "이그니스", role: "화염마도사 · 로브", team: "ally",
      classKey: "pyromancer", armor: "robe", traits: ["ember_mastery", "siege_arc"], isMage: true,
      spriteKey: "pyromancer", portraitKey: "pyromancer", cutinKey: "pyromancer", weaponCursor: "staff_fire",
      equip: { weapon: "wpn_ember_staff", armor: "arm_ember_vestment", relic: "rel_crimson_core" },
      gx: -1, gy: -1, facing: "NE", hp: 265, sp: 50, initCt: 56, move: 4, atk: 34, mag: 86, def: 14,
      stats: { vit: 10, str: 8, dex: 15, agi: 14, end: 10, int: 22, wil: 16, luk: 15 },
      basicRange: [2, 4], skills: SKILLS.pyromancer,
    }),

    // ==================== BATTALION 1: 제1군단 남문 공성군 (12 Enemies) ====================
    // g1_shield (4) — Tier-1 Commander + Sealed Shield Phalanx Pair + Lancer
    mkEnemy("b1_cmd",    "g1_shield",     "제1군단장 마르쿠스", "battalion_captain", 35, 42, { initCt: 32 }),
    mkEnemy("g1_sh1",    "g1_shield",     "남문 방패병 A",     "heavy_guard",       34, 44),
    mkEnemy("g1_sh2",    "g1_shield",     "남문 방패병 B",     "heavy_guard",       36, 44),
    mkEnemy("g1_sp1",    "g1_shield",     "남문 근위창병",     "imperial_lancer",   35, 43),
    // g1_west_fence (4)
    mkEnemy("g1_wf_sh",  "g1_west_fence", "서문 방패병",       "heavy_guard",       25, 44),
    mkEnemy("g1_wf_sw",  "g1_west_fence", "서문 돌격검병",     "assault_sword",     24, 42),
    mkEnemy("g1_wf_sp",  "g1_west_fence", "서문 창병",         "imperial_lancer",   26, 43),
    mkEnemy("g1_wf_sap", "g1_west_fence", "서문 공성파쇄병",   "siege_sapper",      25, 41),
    // g1_xbow (4) — Perched on Curtain Wall Battlements (elev 3) + East Gate flank
    mkEnemy("g1_xb1",    "g1_xbow",       "남문 강노병 A",     "crossbow",          31, 40),
    mkEnemy("g1_xb2",    "g1_xbow",       "남문 강노병 B",     "crossbow",          40, 40),
    mkEnemy("g1_xb_sp",  "g1_xbow",       "동문 창병",         "imperial_lancer",   46, 42),
    mkEnemy("g1_xb_py",  "g1_xbow",       "성벽 화염마도사",   "battle_mage",       42, 40),

    // ==================== BATTALION 2: 제2군단 서측 절벽 기동군 (12 Enemies) ====================
    // g2_cliff (4) — Tier-1 Commander + Cliff-Leaping Assaults & Scout
    mkEnemy("b2_cmd",    "g2_cliff",      "제2군단장 카시안",  "battalion_captain", 13, 28, { initCt: 34 }),
    mkEnemy("g2_cl_sw1", "g2_cliff",      "절벽 돌격병 A",     "assault_sword",     12, 30),
    mkEnemy("g2_cl_sw2", "g2_cliff",      "절벽 돌격병 B",     "assault_sword",     14, 30),
    mkEnemy("g2_cl_sc1", "g2_cliff",      "절벽 척후암살자",   "shadow_scout",      11, 28),
    // g2_hex (4)
    mkEnemy("g2_hx1",    "g2_hex",        "회랑 주술사 A",     "imperial_hexer",    15, 34),
    mkEnemy("g2_hx2",    "g2_hex",        "회랑 주술사 B",     "imperial_hexer",    14, 36),
    mkEnemy("g2_hx_sh",  "g2_hex",        "회랑 방패병",       "heavy_guard",       15, 38),
    mkEnemy("g2_hx_sp",  "g2_hex",        "회랑 창병",         "imperial_lancer",   11, 38),
    // g2_sniper (4)
    mkEnemy("g2_sn1",    "g2_sniper",     "서측 장궁저격수 A", "longbow_sniper",    14, 26),
    mkEnemy("g2_sn2",    "g2_sniper",     "서측 장궁저격수 B", "longbow_sniper",    15, 20),
    mkEnemy("g2_sn_sc",  "g2_sniper",     "서측 척후암살자",   "shadow_scout",      17, 22),
    mkEnemy("g2_sn_xb",  "g2_sniper",     "서측 강노병",       "crossbow",          19, 17),

    // ==================== BATTALION 3: 제3군단 동측 망루 화력군 (12 Enemies) ====================
    // g3_plaza (4) — Tier-1 Commander on Central Command Dais + Sealed Phalanx Pair
    mkEnemy("b3_cmd",    "g3_plaza",      "제3군단장 발레리우스", "battalion_captain", 35, 28, { initCt: 34, hpScale: 1.06 }),
    mkEnemy("g3_pl_sh1", "g3_plaza",      "광장 방패근위 A",   "heavy_guard",       34, 32, { hpScale: 1.05 }),
    mkEnemy("g3_pl_sh2", "g3_plaza",      "광장 방패근위 B",   "heavy_guard",       36, 32, { hpScale: 1.05 }),
    mkEnemy("g3_pl_sp",  "g3_plaza",      "광장 근위창병",     "imperial_lancer",   36, 29, { hpScale: 1.05 }),
    // g3_pyro (4) — Perched atop East Watchtower Peak (elev 3)
    mkEnemy("g3_py1",    "g3_pyro",       "망루 화염마도사 A", "battle_mage",       58, 28),
    mkEnemy("g3_py2",    "g3_pyro",       "망루 화염마도사 B", "battle_mage",       59, 27),
    mkEnemy("g3_py_sn",  "g3_pyro",       "망루 장궁저격수",   "longbow_sniper",    59, 29),
    mkEnemy("g3_py_hx",  "g3_pyro",       "망루 주술사",       "imperial_hexer",    57, 25),
    // g3_sapper (4)
    mkEnemy("g3_sap1",   "g3_sapper",     "동벽 파쇄병 A",     "siege_sapper",      56, 38),
    mkEnemy("g3_sap2",   "g3_sapper",     "동벽 파쇄병 B",     "siege_sapper",      57, 35),
    mkEnemy("g3_sap_sw", "g3_sapper",     "동벽 돌격검병",     "assault_sword",     60, 38),
    mkEnemy("g3_sap_xb", "g3_sapper",     "동벽 강노병",       "crossbow",          55, 22),

    // ==================== BATTALION 4: 흑갑 친위대 본진 (10 Enemies) ====================
    // g4_guard (5) — Inner Citadel Grand Double Golden Stairs
    mkEnemy("g4_gd_sh1", "g4_guard",      "내곽 방패근위 A",   "heavy_guard",       34, 14, { hpScale: 1.12, atkScale: 1.05 }),
    mkEnemy("g4_gd_sh2", "g4_guard",      "내곽 방패근위 B",   "heavy_guard",       36, 14, { hpScale: 1.12, atkScale: 1.05 }),
    mkEnemy("g4_gd_sp",  "g4_guard",      "내곽 근위창병",     "imperial_lancer",   35, 12, { hpScale: 1.10, atkScale: 1.05 }),
    mkEnemy("g4_gd_sn",  "g4_guard",      "내곽 성벽저격수",   "longbow_sniper",    30, 10, { hpScale: 1.08, atkScale: 1.05 }),
    mkEnemy("g4_gd_sc",  "g4_guard",      "내곽 그림자척후",   "shadow_scout",      41, 10, { hpScale: 1.08, atkScale: 1.05 }),
    // g4_royal (5) — Boss Barkas & Royal Guard on Throne Sanctum (elev 4)
    mkEnemy("boss",      "g4_royal",      "흑갑장군 바르카스", "overlord",          35, 5,  { initCt: 38 }),
    mkEnemy("g4_ry_sh",  "g4_royal",      "친위 중갑기사",     "heavy_guard",       34, 6,  { hpScale: 1.16, atkScale: 1.08 }),
    mkEnemy("g4_ry_sp",  "g4_royal",      "친위 근위창병",     "imperial_lancer",   37, 6,  { hpScale: 1.14, atkScale: 1.08 }),
    mkEnemy("g4_ry_hx",  "g4_royal",      "친위 대주술사",     "imperial_hexer",    32, 5,  { hpScale: 1.14, atkScale: 1.08 }),
    mkEnemy("g4_ry_py",  "g4_royal",      "친위 화염마도사",   "battle_mage",       39, 5,  { hpScale: 1.14, atkScale: 1.08 }),
  ];

  return {
    version: 9,
    turn: 1,
    turnCount: 0,
    activeUnitId: null,
    turnStartPreCt: 0,
    turnStartSnapshot: null,
    swapPool: null,
    smokeZones: [],
    obstacles: makeObs ? makeObs() : [],
    difficulty,
    phase: "deploy",
    zonePreset,
    deployZone: buildZone ? buildZone(zonePreset) : new Set(),
    battalions,
    squads,
    items,
    lastRespawned: [],
    stats: {
      maxDamage: 0,
      assists: 0,
      breaks: 0,
      squadsCleared: 0,
      battalionsCleared: 0,
      crits: 0,
      evades: 0,
      obstaclesDestroyed: 0,
      allyDowns: 0,
      allyRetires: 0,
      enemiesDefeated: 0,
    },
    bossAwakened: false,
    bossTurnCounter: 0,
    telegraph: null,
    units,
  };
}

const _UNITS_V9_EXPORTS = {
  BATTALION_DEFS,
  SQUAD_DEFS,
  HERO_ROSTER_IDS,
  SKILLS,
  SKILLS_BY_ID,
  ENEMY_CLASS_TEMPLATES,
  createEnemyUnitFromClass,
  DIALOGUES,
  createInitialState,
};

if (typeof globalThis !== "undefined") {
  globalThis.__V9_UNITS__ = _UNITS_V9_EXPORTS;
}
if (typeof window !== "undefined") {
  Object.assign(window, _UNITS_V9_EXPORTS);
}
if (typeof module !== "undefined" && module.exports) {
  module.exports = _UNITS_V9_EXPORTS;
}
