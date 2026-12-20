/*
 * 성흔의 잔영 — 흑성 대요새 공성전 (v9 Engine Module 1/4: 72x72 Grand Citadel Map)
 * Pure logic module: zero DOM / Canvas dependencies.
 * Works both in Node.js CommonJS and browser script concatenation (map_v9 -> stats_v9 -> units_v9 -> combat_v9).
 */

const GRID_SIZE = 72;

const DIR_ORDER = ["NW", "NE", "SE", "SW"];
const DIR_VEC = { SW: [0, 1], SE: [1, 0], NE: [0, -1], NW: [-1, 0] };
const MIRROR_MAP = {
  SW: { src: "SW", flipX: false },
  SE: { src: "SW", flipX: true },
  NE: { src: "NE", flipX: false },
  NW: { src: "NE", flipX: true },
};
const DIR_LABEL = { SW: "남서(SW)", SE: "남동(SE)", NE: "북동(NE)", NW: "북서(NW)" };

function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

function inBounds(gx, gy) {
  return gx >= 0 && gy >= 0 && gx < GRID_SIZE && gy < GRID_SIZE;
}

function manhattan(ax, ay, bx, by) {
  return Math.abs(ax - bx) + Math.abs(ay - by);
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
  const vx = attackerPos.gx - targetPos.gx;
  const vy = attackerPos.gy - targetPos.gy;
  const fv = DIR_VEC[targetFacing] || [0, 1];
  const mag = Math.hypot(vx, vy) * Math.hypot(fv[0], fv[1]);
  if (mag === 0) return "front";
  const cos = (vx * fv[0] + vy * fv[1]) / mag;
  if (cos >= 0.45) return "front";
  if (cos <= -0.45) return "rear";
  return "side";
}

// ---- 72x72 Non-Rectangular Grand Citadel Elevation Map ----
// -1: Void / Deep Moat / Abyss (unwalkable, unrendered abyss framing irregular fortress silhouette)
//  0: Ground / Outer Plaza / Base Camp / Canyon Floor
//  1: Raised Courtyard / Terrace / Corridors / Under-Gate Passage
//  2: High Wall / Bastion / Central Dais / Inner Citadel Lower Tier
//  3: Curtain Wall Battlement / Watchtower Peak / Inner Citadel Battlement
//  4: Boss Throne Sanctum (Barkas)
function buildElevationMap() {
  const m = Array.from({ length: GRID_SIZE }, () => Array(GRID_SIZE).fill(-1));

  const fillRect = (x1, y1, x2, y2, val) => {
    for (let y = Math.max(0, y1); y <= Math.min(GRID_SIZE - 1, y2); y++) {
      for (let x = Math.max(0, x1); x <= Math.min(GRID_SIZE - 1, x2); x++) {
        m[y][x] = val;
      }
    }
  };

  // 1. Rear Allied Base Camp (South, y=60..70, x=25..46) — elev 0
  fillRect(25, 60, 46, 69, 0);
  fillRect(28, 70, 43, 70, 0);
  // Organic chamfered south camp corners
  m[69][25] = -1; m[69][26] = -1; m[68][25] = -1;
  m[69][46] = -1; m[69][45] = -1; m[68][46] = -1;
  m[60][25] = -1; m[60][46] = -1;

  // 2. Southern Stone Bridge over Outer Moat (y=56..59, x=32..39) — elev 0
  //    Deep void moat (ELEV=-1) flanks east & west of this 8-tile wide grand siege bridge!
  fillRect(32, 56, 39, 59, 0);

  // 3. Outer Siege Plaza (y=44..55, x=11..60) — elev 0 with raised gate approach terrace (elev 1)
  fillRect(11, 45, 60, 55, 0);
  // Irregular outer bailey chamfers
  fillRect(11, 54, 14, 55, -1); m[53][11] = -1; m[53][12] = -1;
  fillRect(57, 54, 60, 55, -1); m[53][60] = -1; m[53][59] = -1;
  // West & East Outer Courtyard Spurs linking to West Cliff & East Watchtower wings
  fillRect(6, 44, 10, 51, 0);
  m[51][6] = -1; m[50][6] = -1; m[51][7] = -1;
  fillRect(61, 44, 65, 51, 0);
  m[51][65] = -1; m[50][65] = -1; m[51][64] = -1;
  // Raised Gatehouse Approach Terrace & Wing Entry Ramps (elev 1)
  fillRect(25, 43, 46, 46, 1);
  fillRect(6, 42, 16, 43, 1);
  fillRect(55, 42, 65, 43, 1);

  // 4. South Gatehouse, Curtain Wall Battlements & Under-Gate Passage (y=38..42)
  //    Under-Gate Corridor (y=38..42, x=34..37, elev=1) — overhead stone gatehouse arch spans this!
  fillRect(34, 38, 37, 42, 1);
  //    West Curtain Wall Battlement (x=27..33, y=38..42)
  fillRect(27, 42, 33, 42, 1); // South wall base (sheer 2-tier drop from y=41 elev 3!)
  fillRect(27, 39, 33, 41, 3); // High curtain battlement crest
  fillRect(27, 38, 33, 38, 2); // North inner rampart step (3 -> 2 -> 1 into Central Square)
  //    East Curtain Wall Battlement (x=38..44, y=38..42)
  fillRect(38, 42, 44, 42, 1);
  fillRect(38, 39, 44, 41, 3);
  fillRect(38, 38, 44, 38, 2);
  //    Flanking Breachable Side Passages beside the Curtain Walls
  fillRect(23, 38, 26, 42, 1);
  fillRect(45, 38, 48, 42, 1);
  //    Side terrace connectors to South Plaza approach
  fillRect(23, 43, 24, 45, 1);
  fillRect(47, 43, 48, 45, 1);

  // 5. Central Grand Square (y=20..37, x=24..47) — elev 1 with raised central command dais (elev 2)
  fillRect(24, 20, 47, 37, 1);
  fillRect(32, 26, 39, 31, 2); // Central raised dais

  //    Four fortified bridges crossing the interior architectural chasms (x=21..23 & x=48..50)
  fillRect(21, 33, 23, 35, 1); // SW gated bridge
  fillRect(21, 22, 23, 24, 1); // NW inner bridge
  fillRect(48, 33, 50, 35, 1); // SE gated bridge
  fillRect(48, 22, 50, 24, 1); // NE inner bridge

  // 6. West Cliff Corridors (y=14..41, x=4..20)
  fillRect(4, 22, 9, 41, 0);    // Lower Canyon Walk
  m[41][4] = -1; m[40][4] = -1; m[22][4] = -1; m[23][4] = -1;
  fillRect(10, 15, 20, 41, 1);  // Mid Cliff Corridor & NW Terrace
  m[15][10] = -1; m[15][11] = -1; m[16][10] = -1;
  //    West Sheer Cliff Parapet (elev 2 directly abutting Lower Canyon elev 0 at x=9 <-> x=10!)
  fillRect(10, 25, 15, 31, 2);
  //    NW Citadel Flank Approach connecting West Wing to North Citadel
  fillRect(15, 15, 23, 19, 1);
  fillRect(18, 13, 23, 17, 2);

  // 7. East Watchtower Bastion (y=14..41, x=51..67)
  fillRect(62, 22, 67, 41, 0);  // Outer East Lower Terrace
  m[41][67] = -1; m[40][67] = -1; m[22][67] = -1; m[23][67] = -1;
  fillRect(51, 15, 61, 41, 1);  // East Bastion Walk & NE Terrace
  m[15][61] = -1; m[15][60] = -1; m[16][61] = -1;
  //    East Watchtower Tier-2 Bastion (sheer 2-tier cliff at x=61 elev 2 <-> x=62 elev 0!)
  fillRect(56, 24, 61, 31, 2);
  //    East Watchtower Peak (elev 3)
  fillRect(57, 26, 60, 29, 3);
  //    NE Citadel Flank Approach connecting East Wing to North Citadel
  fillRect(48, 15, 56, 19, 1);
  fillRect(48, 13, 53, 17, 2);

  // 8. North Citadel Sanctum & Boss Throne (y=3..19, x=20..51) — ascending 1 -> 2 -> 3 -> 4
  fillRect(24, 16, 47, 19, 1);  // Citadel Forecourt
  fillRect(20, 12, 51, 15, 2);  // Inner Citadel Lower Tier
  m[12][20] = -1; m[12][51] = -1;
  //    Sheer 2-tier forecourt wall drops on far east/west citadel shoulders (y=15 elev 2 -> y=16 elev 0)
  fillRect(24, 16, 26, 17, 0);
  fillRect(45, 16, 47, 17, 0);
  //    Inner Citadel Battlement Tier (elev 3)
  fillRect(22, 8, 49, 11, 3);
  m[8][22] = -1; m[8][23] = -1; m[8][49] = -1; m[8][48] = -1;
  //    Sheer 2-tier alcove recesses beneath the inner battlement (y=11 elev 3 -> y=12 elev 1)
  fillRect(25, 12, 27, 13, 1);
  fillRect(44, 12, 46, 13, 1);
  //    Flanking Guard Bastion Ledges (elev 2) beside the Boss Throne Sanctum (sheer 2-tier drop from elev 4!)
  fillRect(23, 5, 27, 7, 2);
  m[5][23] = -1;
  fillRect(44, 5, 48, 7, 2);
  m[5][48] = -1;
  //    Boss Throne Sanctum (elev 4)
  fillRect(28, 4, 43, 7, 4);
  fillRect(31, 3, 40, 3, 4);

  return m;
}

const ELEV = buildElevationMap();

// ---- Explicit Staircases / Ramps (STAIR_TILES) for stone stair textures & route clarity ----
function buildStairTileSet() {
  const s = new Set();
  const addRect = (x1, y1, x2, y2) => {
    for (let y = y1; y <= y2; y++) {
      for (let x = x1; x <= x2; x++) {
        if (inBounds(x, y) && ELEV[y][x] >= 0) s.add(`${x},${y}`);
      }
    }
  };
  // South Plaza -> South Gatehouse Approach Terrace (0 -> 1)
  addRect(32, 46, 39, 46);
  addRect(27, 46, 28, 46);
  addRect(43, 46, 44, 46);
  // South Spurs -> West & East Wings (0 -> 1)
  addRect(11, 43, 14, 43);
  addRect(57, 43, 60, 43);
  // Central Square -> Curtain Wall Battlements (1 -> 2 -> 3)
  addRect(28, 38, 30, 39);
  addRect(41, 38, 43, 39);
  // Central Grand Square Dais 4-way stairs (1 -> 2)
  addRect(35, 26, 36, 26);
  addRect(35, 31, 36, 31);
  addRect(32, 28, 32, 29);
  addRect(39, 28, 39, 29);
  // West Cliff Corridors stairs (0 -> 1 & 1 -> 2)
  addRect(10, 34, 10, 36);
  addRect(12, 31, 14, 31);
  addRect(12, 25, 14, 25);
  addRect(18, 17, 19, 17);
  // East Watchtower Bastion stairs (0 -> 1 -> 2 -> 3)
  addRect(61, 34, 61, 36);
  addRect(56, 27, 57, 28);
  addRect(57, 31, 59, 31);
  addRect(58, 26, 59, 26);
  addRect(52, 17, 53, 17);
  // North Citadel Grand Double Golden Staircases (1 -> 2 -> 3 -> 4)
  addRect(30, 15, 33, 16);
  addRect(38, 15, 41, 16);
  addRect(30, 11, 33, 12);
  addRect(38, 11, 41, 12);
  addRect(33, 7, 38, 8);
  return s;
}

const STAIR_TILES = buildStairTileSet();

// ---- Under-Gate Passage Overhead Arch Tiles (walkable corridor underneath stone gatehouse!) ----
function buildArchTileSet() {
  const s = new Set();
  for (let y = 38; y <= 42; y++) {
    for (let x = 34; x <= 37; x++) {
      s.add(`${x},${y}`);
    }
  }
  return s;
}

const ARCH_TILES = buildArchTileSet();

// ---- Rear Base Camp Respawn Tiles (8 open ground tiles, guaranteed obstacle-free) ----
const RESPAWN_TILES = [
  { gx: 34, gy: 67 }, { gx: 35, gy: 67 }, { gx: 36, gy: 67 }, { gx: 37, gy: 67 },
  { gx: 34, gy: 68 }, { gx: 35, gy: 68 }, { gx: 36, gy: 68 }, { gx: 37, gy: 68 },
];

// ---- Indestructible Stone Pillars & Castle Wall Segments ----
const PILLARS = [
  // Outer Siege Plaza colonnade markers
  { gx: 29, gy: 52, kind: "pillar", variant: "pillar_stone" },
  { gx: 42, gy: 52, kind: "pillar", variant: "pillar_stone" },
  { gx: 20, gy: 51, kind: "pillar", variant: "pillar_broken" },
  { gx: 51, gy: 51, kind: "pillar", variant: "pillar_broken" },
  // Central Grand Square Dais 4 corner knight-statue pillars
  { gx: 32, gy: 26, kind: "pillar", variant: "statue_knight" },
  { gx: 39, gy: 26, kind: "pillar", variant: "statue_knight" },
  { gx: 32, gy: 31, kind: "pillar", variant: "statue_knight" },
  { gx: 39, gy: 31, kind: "pillar", variant: "statue_knight" },
  // Central Grand Square outer colonnade
  { gx: 27, gy: 23, kind: "pillar", variant: "pillar_stone" },
  { gx: 44, gy: 23, kind: "pillar", variant: "pillar_stone" },
  // West & East Wing architectural pillars
  { gx: 17, gy: 35, kind: "pillar", variant: "pillar_broken" },
  { gx: 17, gy: 27, kind: "pillar", variant: "pillar_stone" },
  { gx: 54, gy: 35, kind: "pillar", variant: "pillar_broken" },
  { gx: 54, gy: 27, kind: "pillar", variant: "pillar_stone" },
  // North Citadel Inner Tier & Sanctum Pillars
  { gx: 28, gy: 14, kind: "pillar", variant: "pillar_stone" },
  { gx: 43, gy: 14, kind: "pillar", variant: "pillar_stone" },
  { gx: 28, gy: 10, kind: "pillar", variant: "pillar_stone" },
  { gx: 43, gy: 10, kind: "pillar", variant: "pillar_stone" },
  { gx: 30, gy: 5,  kind: "pillar", variant: "pillar_stone" },
  { gx: 41, gy: 5,  kind: "pillar", variant: "pillar_stone" },
];

const WALL_BLOCKS = [
  // South Gatehouse Arch Stone Piers (flanking the 2-tile wooden gate at 35,40 & 36,40)
  { gx: 34, gy: 40, kind: "gate_arch", orientation: "ne" },
  { gx: 37, gy: 40, kind: "gate_arch", orientation: "nw" },
  // Side Breach Stone Buttresses (flanking breachable wood_fence at 24..25,40 & 46..47,40)
  { gx: 23, gy: 40, kind: "wall", orientation: "ne" },
  { gx: 26, gy: 40, kind: "wall", orientation: "ne" },
  { gx: 45, gy: 40, kind: "wall", orientation: "nw" },
  { gx: 48, gy: 40, kind: "wall", orientation: "nw" },
  // SW & SE Gated Bridge Stone Parapets (flanking wood_gate at 22,34 & 49,34)
  { gx: 22, gy: 33, kind: "wall", orientation: "nw" },
  { gx: 22, gy: 35, kind: "wall", orientation: "nw" },
  { gx: 49, gy: 33, kind: "wall", orientation: "ne" },
  { gx: 49, gy: 35, kind: "wall", orientation: "ne" },
  // Central Grand Square Purposeful Low Cover Walls
  { gx: 27, gy: 33, kind: "wall", orientation: "ne" },
  { gx: 28, gy: 33, kind: "wall", orientation: "ne" },
  { gx: 43, gy: 33, kind: "wall", orientation: "nw" },
  { gx: 44, gy: 33, kind: "wall", orientation: "nw" },
  // North Citadel Forecourt Defensive Wall Bastions
  { gx: 27, gy: 18, kind: "wall", orientation: "ne" },
  { gx: 28, gy: 18, kind: "wall", orientation: "ne" },
  { gx: 43, gy: 18, kind: "wall", orientation: "nw" },
  { gx: 44, gy: 18, kind: "wall", orientation: "nw" },
];

const BRAZIERS = [
  // Base Camp blue braziers
  { gx: 31, gy: 61, variant: "brazier_blue" },
  { gx: 40, gy: 61, variant: "brazier_blue" },
  // Bridgeheads
  { gx: 32, gy: 56, variant: "brazier_lit" },
  { gx: 39, gy: 56, variant: "brazier_lit" },
  // South Gatehouse flanking flames
  { gx: 32, gy: 43, variant: "brazier_lit" },
  { gx: 39, gy: 43, variant: "brazier_lit" },
  // Central Dais & North Sanctum braziers
  { gx: 33, gy: 25, variant: "brazier_lit" },
  { gx: 38, gy: 25, variant: "brazier_lit" },
  { gx: 31, gy: 7,  variant: "brazier_lit" },
  { gx: 40, gy: 7,  variant: "brazier_lit" },
  { gx: 32, gy: 3,  variant: "brazier_lit" },
  { gx: 39, gy: 3,  variant: "brazier_lit" },
];

// ---- Destructible Siege Obstacles (20 thoughtfully placed barricades, fences & wooden gates) ----
const DESTRUCTIBLE_KIND_DEFS = {
  wood_fence:             { kind: "wood_fence",             name: "목책",              maxHp: 110, def: 8,  propKey: "wood_fence" },
  barricade_wood:         { kind: "barricade_wood",         name: "목재 바리케이드",    maxHp: 160, def: 14, propKey: "barricade_wood" },
  wood_gate:              { kind: "wood_gate",              name: "성문 목책문",        maxHp: 240, def: 18, propKey: "wood_gate" },
  sandbag_wall:           { kind: "sandbag_wall",           name: "야전 토낭 방벽",     maxHp: 140, def: 12, propKey: "sandbag_wall" },
  cheval_de_frise:        { kind: "cheval_de_frise",        name: "철가시 거마창",      maxHp: 135, def: 10, propKey: "cheval_de_frise" },
  siege_shield_wall:      { kind: "siege_shield_wall",      name: "제국 공성 파비스",   maxHp: 195, def: 16, propKey: "siege_shield_wall" },
  alchemy_powder_keg:     { kind: "alchemy_powder_keg",     name: "연금 화약통 적재",   maxHp: 75,  def: 4,  propKey: "alchemy_powder_keg" },
  blackstar_ward_crystal: { kind: "blackstar_ward_crystal", name: "흑성 결계 수정탑",   maxHp: 180, def: 14, propKey: "blackstar_ward_crystal" },
};

const INITIAL_DESTRUCTIBLES = [
  // 1) South Gatehouse Under-Gate Reinforced Wooden Gate (seals the arched under-gate corridor!)
  { id: "obs_sgate_w", kind: "wood_gate",      gx: 35, gy: 40 },
  { id: "obs_sgate_e", kind: "wood_gate",      gx: 36, gy: 40 },

  // 2) Flanking Curtain Wall Breachable Side Palisades
  { id: "obs_wbreach_1", kind: "wood_fence",   gx: 24, gy: 40 },
  { id: "obs_wbreach_2", kind: "wood_fence",   gx: 25, gy: 40 },
  { id: "obs_ebreach_1", kind: "wood_fence",   gx: 46, gy: 40 },
  { id: "obs_ebreach_2", kind: "wood_fence",   gx: 47, gy: 40 },

  // 3) Outer Siege Plaza Forward Tactical Barricades
  { id: "obs_plaza_w1",  kind: "barricade_wood", gx: 22, gy: 48 },
  { id: "obs_plaza_w2",  kind: "barricade_wood", gx: 23, gy: 48 },
  { id: "obs_plaza_cw",  kind: "barricade_wood", gx: 33, gy: 50 },
  { id: "obs_plaza_ce",  kind: "barricade_wood", gx: 38, gy: 50 },
  { id: "obs_plaza_e1",  kind: "barricade_wood", gx: 48, gy: 48 },
  { id: "obs_plaza_e2",  kind: "barricade_wood", gx: 49, gy: 48 },

  // 4) West Cliff Corridor & SW Bridgehead Defenses
  { id: "obs_wcor_1",    kind: "wood_fence",     gx: 12, gy: 37 },
  { id: "obs_wcor_2",    kind: "wood_fence",     gx: 13, gy: 37 },
  { id: "obs_swbridge",  kind: "wood_gate",      gx: 22, gy: 34 },
  { id: "obs_nwbar",     kind: "barricade_wood", gx: 13, gy: 21 },

  // 5) East Watchtower Bastion & SE Bridgehead Defenses
  { id: "obs_ecor_1",    kind: "wood_fence",     gx: 58, gy: 37 },
  { id: "obs_ecor_2",    kind: "wood_fence",     gx: 59, gy: 37 },
  { id: "obs_sebridge",  kind: "wood_gate",      gx: 49, gy: 34 },
  { id: "obs_nebar",     kind: "barricade_wood", gx: 58, gy: 21 },
];

// Perimeter & non-blocking landmark battlefield props for the 72x72 Grand Citadel renderer
const BATTLEFIELD_DECOR_V9 = [
  // North Boss Throne Apex
  { key: "gate_iron",        gx: 35.5, gy: 1.5,  elev: 4, scale: 3.3, yOff: 0.35, shadow: false },
  { key: "obsidian_core",    gx: 35.5, gy: 2.6,  elev: 4, scale: 1.55, yOff: 0.25, glow: "rgba(244, 63, 94, 0.36)" },
  { key: "banner_blackstar", gx: 31.4, gy: 2.4,  elev: 4, scale: 1.6, yOff: 0.22 },
  { key: "banner_blackstar", gx: 39.6, gy: 2.4,  elev: 4, scale: 1.6, yOff: 0.22 },
  { key: "statue_knight",    gx: 27.6, gy: 3.4,  elev: 4, scale: 1.65, yOff: 0.28 },
  { key: "statue_knight",    gx: 43.4, gy: 3.4,  elev: 4, scale: 1.65, yOff: 0.28 },
  // East & West Watchtower landmarks
  { key: "watchtower_mini",  gx: 67.2, gy: 28.0, elev: 0, scale: 2.5, yOff: 0.32 },
  { key: "watchtower_mini",  gx: 4.0,  gy: 28.0, elev: 0, scale: 2.4, yOff: 0.32 },
  { key: "banner_blackstar", gx: 58.5, gy: 25.2, elev: 3, scale: 1.45, yOff: 0.22 },
  { key: "banner_blackstar", gx: 12.5, gy: 24.4, elev: 2, scale: 1.45, yOff: 0.22 },
  // South Gatehouse Banners
  { key: "banner_blackstar", gx: 32.5, gy: 38.4, elev: 3, scale: 1.5, yOff: 0.22 },
  { key: "banner_blackstar", gx: 38.5, gy: 38.4, elev: 3, scale: 1.5, yOff: 0.22 },
  // Rear Allied Base Camp Staging Landmarks
  { key: "camp_tent",        gx: 35.5, gy: 71.1, elev: 0, scale: 2.05, yOff: 0.32 },
  { key: "banner_ally",      gx: 30.2, gy: 69.8, elev: 0, scale: 1.6, yOff: 0.22 },
  { key: "banner_ally",      gx: 40.8, gy: 69.8, elev: 0, scale: 1.6, yOff: 0.22 },
  { key: "supply_crates",    gx: 27.8, gy: 67.6, elev: 0, scale: 1.3, yOff: 0.24 },
  { key: "weapon_rack",      gx: 43.2, gy: 67.6, elev: 0, scale: 1.32, yOff: 0.24 },
];

// Fast O(1) static geometry lookup arrays (zero string allocation in hot loops!)
const _PILLAR_GRID = new Uint8Array(GRID_SIZE * GRID_SIZE);
const _WALL_GRID = new Uint8Array(GRID_SIZE * GRID_SIZE);
const _SOLID_GRID = new Uint8Array(GRID_SIZE * GRID_SIZE);
const _INIT_OBS_GRID = new Uint8Array(GRID_SIZE * GRID_SIZE);

function rebuildMapSpatialGrids() {
  _PILLAR_GRID.fill(0);
  _WALL_GRID.fill(0);
  _SOLID_GRID.fill(0);
  _INIT_OBS_GRID.fill(0);
  for (const p of PILLARS) {
    if (inBounds(p.gx, p.gy) && ELEV[p.gy][p.gx] >= 0) {
      const idx = p.gy * GRID_SIZE + p.gx;
      _PILLAR_GRID[idx] = 1;
      _SOLID_GRID[idx] = 1;
    }
  }
  for (const w of WALL_BLOCKS) {
    if (inBounds(w.gx, w.gy) && ELEV[w.gy][w.gx] >= 0) {
      const idx = w.gy * GRID_SIZE + w.gx;
      _WALL_GRID[idx] = 1;
      _SOLID_GRID[idx] = 1;
    }
  }
  for (const o of INITIAL_DESTRUCTIBLES) {
    if (inBounds(o.gx, o.gy) && ELEV[o.gy][o.gx] >= 0) {
      _INIT_OBS_GRID[o.gy * GRID_SIZE + o.gx] = 1;
    }
  }
}

rebuildMapSpatialGrids();

// Immutable boot-time snapshot of the canonical 72x72 Grand Citadel geometry for Map Editor resets
const DEFAULT_MAP_SNAPSHOT = {
  elev: ELEV.map((row) => row.slice()),
  stairs: [...STAIR_TILES],
  arches: [...ARCH_TILES],
  pillars: PILLARS.map((p) => ({ ...p })),
  walls: WALL_BLOCKS.map((w) => ({ ...w })),
  braziers: BRAZIERS.map((b) => ({ ...b })),
  destructibles: INITIAL_DESTRUCTIBLES.map((o) => ({ ...o })),
  decor: BATTLEFIELD_DECOR_V9.map((d) => ({ ...d })),
};

function isVoidTile(gx, gy) {
  if (gx < 0 || gy < 0 || gx >= GRID_SIZE || gy >= GRID_SIZE) return true;
  return ELEV[gy][gx] < 0;
}

function isPillarTile(gx, gy) {
  if (gx < 0 || gy < 0 || gx >= GRID_SIZE || gy >= GRID_SIZE) return false;
  return _PILLAR_GRID[gy * GRID_SIZE + gx] === 1;
}

function isWallBlockTile(gx, gy) {
  if (gx < 0 || gy < 0 || gx >= GRID_SIZE || gy >= GRID_SIZE) return false;
  return _WALL_GRID[gy * GRID_SIZE + gx] === 1;
}

function isSolidMapTile(gx, gy) {
  if (gx < 0 || gy < 0 || gx >= GRID_SIZE || gy >= GRID_SIZE) return false;
  return _SOLID_GRID[gy * GRID_SIZE + gx] === 1;
}

function isStairTile(gx, gy) {
  return STAIR_TILES.has(`${gx},${gy}`);
}

function isArchTile(gx, gy) {
  return ARCH_TILES.has(`${gx},${gy}`);
}

function createInitialObstacles() {
  return INITIAL_DESTRUCTIBLES.map((item) => {
    const def = DESTRUCTIBLE_KIND_DEFS[item.kind] || DESTRUCTIBLE_KIND_DEFS.wood_fence;
    return {
      id: item.id,
      kind: def.kind,
      name: def.name,
      propKey: def.propKey,
      gx: item.gx,
      gy: item.gy,
      hp: def.maxHp,
      maxHp: def.maxHp,
      def: def.def,
      destroyed: false,
    };
  });
}

function getObstacleAt(state, gx, gy, includeDestroyed = false) {
  if (!state || !Array.isArray(state.obstacles)) return null;
  for (let i = 0; i < state.obstacles.length; i++) {
    const obs = state.obstacles[i];
    if (obs.gx === gx && obs.gy === gy) {
      if (includeDestroyed || (!obs.destroyed && obs.hp > 0)) return obs;
    }
  }
  return null;
}

function isObstacleBlocking(state, gx, gy) {
  return Boolean(getObstacleAt(state, gx, gy, false));
}

function pickTerrainTileKey(gx, gy) {
  if (isVoidTile(gx, gy)) return null;
  const elev = ELEV[gy][gx];
  if (isStairTile(gx, gy)) return "stairs_stone";
  // Boss sanctum ember accent fissures
  if (elev === 4 && ((gy === 3 && (gx === 32 || gx === 39)) || (gy === 5 && (gx === 31 || gx === 40)) || (gy === 7 && (gx === 30 || gx === 41)))) {
    return "ember_crack";
  }
  if (elev === 4 || (elev === 3 && gx >= 31 && gx <= 40 && gy >= 8 && gy <= 11)) {
    return "stone_gold_inlay";
  }
  if (elev === 0) {
    // Rear Base Camp & Outer Siege Flanks grass / cobble blend
    if (gy >= 60 || gy >= 52 || gx <= 10 || gx >= 61) {
      if (gx >= 32 && gx <= 39 && gy >= 56 && gy <= 64) return "moss_cobble";
      return "grass_highland";
    }
    return "moss_cobble";
  }
  if (elev === 1 && (gy >= 43 || gx <= 12 || gx >= 59)) {
    return "moss_cobble";
  }
  if (((gx * 17 + gy * 31) % 5) === 0) {
    return "stone_cracked";
  }
  return "stone_dark";
}

// ---- Spatial Unit Lookups (state-driven, zero circular dependency) ----
function getLivingUnits(state, team = null) {
  if (!state || !Array.isArray(state.units)) return [];
  return state.units.filter((u) => u.hp > 0 && u.placed !== false && !u.retired && (team === null || u.team === team));
}

function getAllAllies(state) {
  if (!state || !Array.isArray(state.units)) return [];
  return state.units.filter((u) => u.team === "ally");
}

function getUnitAt(state, gx, gy) {
  if (!state || !Array.isArray(state.units)) return null;
  for (let i = 0; i < state.units.length; i++) {
    const u = state.units[i];
    if (u.hp > 0 && u.placed !== false && !u.retired && u.gx === gx && u.gy === gy) return u;
  }
  return null;
}

function getUnitById(state, id) {
  if (!state || !Array.isArray(state.units)) return null;
  return state.units.find((u) => u.id === id) || null;
}

// Elevation-Aware 4-Way Hostile Exclusion: ONLY blocks tiles on the SAME elevation!
function isHostileOrthogonalTile(gx, gy, myTeam, state) {
  if (isVoidTile(gx, gy) || !state || !Array.isArray(state.units)) return false;
  const tileElev = ELEV[gy][gx];
  for (let i = 0; i < state.units.length; i++) {
    const u = state.units[i];
    if (u.hp <= 0 || u.placed === false || u.retired || u.team === myTeam) continue;
    if (Math.abs(u.gx - gx) + Math.abs(u.gy - gy) === 1 && ELEV[u.gy][u.gx] === tileElev) return true;
  }
  return false;
}

// ---- Deployment Zones & 9-Hero Auto-Fill ----
function buildZonePreset(presetKey) {
  const bounds = {
    south: { minX: 28, maxX: 43, minY: 61, maxY: 68 },
    west:  { minX: 15, maxX: 22, minY: 49, maxY: 54 },
    east:  { minX: 49, maxX: 56, minY: 49, maxY: 54 },
  }[presetKey] || { minX: 28, maxX: 43, minY: 61, maxY: 68 };

  const set = new Set();
  for (let y = bounds.minY; y <= bounds.maxY; y++) {
    for (let x = bounds.minX; x <= bounds.maxX; x++) {
      if (!isVoidTile(x, y) && !isSolidMapTile(x, y) && _INIT_OBS_GRID[y * GRID_SIZE + x] === 0) {
        set.add(`${x},${y}`);
      }
    }
  }
  return set;
}

function isValidCustomDeployPaintTile(gx, gy, state) {
  if (isVoidTile(gx, gy) || isSolidMapTile(gx, gy) || isObstacleBlocking(state, gx, gy)) return false;
  if (state && Array.isArray(state.units)) {
    for (const e of state.units) {
      if (e.team === "enemy" && e.hp > 0 && manhattan(gx, gy, e.gx, e.gy) <= 3) return false;
    }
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
  if (!u || u.team !== "ally" || u.retired) return false;
  const k = `${gx},${gy}`;
  if (!state.deployZone.has(k) || isVoidTile(gx, gy) || isSolidMapTile(gx, gy) || isObstacleBlocking(state, gx, gy)) {
    return false;
  }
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
  }).filter((t) =>
    !isVoidTile(t.gx, t.gy) &&
    !isSolidMapTile(t.gx, t.gy) &&
    !isObstacleBlocking(state, t.gx, t.gy) &&
    !isHostileOrthogonalTile(t.gx, t.gy, "ally", state)
  );

  if (tiles.length === 0) return false;
  const cx = tiles.reduce((s, t) => s + t.gx, 0) / tiles.length;
  const cy = tiles.reduce((s, t) => s + t.gy, 0) / tiles.length;

  // 9-Hero Tactical Formation: Frontline Vanguard (3), Mid Skirmishers/Priest (3), Rear Ranged/Mages (3)
  const anchors = [
    { id: "shield",     ox:  0, oy: -2 },
    { id: "hero",       ox: -2, oy: -2 },
    { id: "lancer",     ox:  2, oy: -2 },
    { id: "assassin",   ox: -3, oy:  0 },
    { id: "priest",     ox:  0, oy:  0 },
    { id: "crossbow",   ox:  3, oy:  0 },
    { id: "ally",       ox: -2, oy:  2 },
    { id: "pyromancer", ox:  0, oy:  2 },
    { id: "archer",     ox:  2, oy:  2 },
  ];

  // Also include any ally IDs not listed above just in case
  const knownIds = new Set(anchors.map((a) => a.id));
  for (const u of getAllAllies(state)) {
    if (!knownIds.has(u.id)) anchors.push({ id: u.id, ox: 0, oy: 1 });
  }

  for (const a of anchors) {
    const u = getUnitById(state, a.id);
    if (!u || u.placed || u.retired) continue;
    const tx = Math.round(cx + a.ox);
    const ty = Math.round(cy + a.oy);
    const sorted = tiles
      .filter((t) => !getUnitAt(state, t.gx, t.gy))
      .sort((p, q) => manhattan(p.gx, p.gy, tx, ty) - manhattan(q.gx, q.gy, tx, ty));
    if (sorted.length > 0) {
      placeAllyUnit(state, u.id, sorted[0].gx, sorted[0].gy);
    }
  }
  return getAllAllies(state).every((u) => u.retired || u.placed);
}

// ---- 72x72 Connectivity & Map Integrity Verifier ----
function verifyMapConnectivity(targets = null, startPos = { gx: 35, gy: 66 }) {
  let playableCount = 0;
  let twoTierCliffCount = 0;
  const sheerViolations = [];

  for (let y = 0; y < GRID_SIZE; y++) {
    for (let x = 0; x < GRID_SIZE; x++) {
      const e = ELEV[y][x];
      if (e < 0) continue;
      playableCount++;
      if (x + 1 < GRID_SIZE && ELEV[y][x + 1] >= 0) {
        const d = Math.abs(e - ELEV[y][x + 1]);
        if (d > 2 && !isSolidMapTile(x, y) && !isSolidMapTile(x + 1, y)) {
          sheerViolations.push({ a: [x, y], b: [x + 1, y], d });
        } else if (d === 2 && !isSolidMapTile(x, y) && !isSolidMapTile(x + 1, y)) {
          twoTierCliffCount++;
        }
      }
      if (y + 1 < GRID_SIZE && ELEV[y + 1][x] >= 0) {
        const d = Math.abs(e - ELEV[y + 1][x]);
        if (d > 2 && !isSolidMapTile(x, y) && !isSolidMapTile(x, y + 1)) {
          sheerViolations.push({ a: [x, y], b: [x, y + 1], d });
        } else if (d === 2 && !isSolidMapTile(x, y) && !isSolidMapTile(x, y + 1)) {
          twoTierCliffCount++;
        }
      }
    }
  }

  const runBfs = (ignoreDestructibles, maxClimb = 1) => {
    const startKey = `${startPos.gx},${startPos.gy}`;
    if (isVoidTile(startPos.gx, startPos.gy) || isSolidMapTile(startPos.gx, startPos.gy)) return new Set();
    const visited = new Set([startKey]);
    const q = [[startPos.gx, startPos.gy]];
    let head = 0;
    while (head < q.length) {
      const [cx, cy] = q[head++];
      const ce = ELEV[cy][cx];
      for (const [dx, dy] of [[0, 1], [0, -1], [1, 0], [-1, 0]]) {
        const nx = cx + dx, ny = cy + dy;
        if (isVoidTile(nx, ny) || isSolidMapTile(nx, ny)) continue;
        const nk = `${nx},${ny}`;
        if (visited.has(nk)) continue;
        if (!ignoreDestructibles && _INIT_OBS_GRID[ny * GRID_SIZE + nx] === 1) continue;
        if (Math.abs(ELEV[ny][nx] - ce) > maxClimb) continue;
        visited.add(nk);
        q.push([nx, ny]);
      }
    }
    return visited;
  };

  const reachableWithBreach = runBfs(true, 1);
  const reachableIntact = runBfs(false, 1);

  const defaultCheckpoints = [
    { label: "BaseCamp", gx: 35, gy: 66 },
    { label: "OuterPlaza", gx: 35, gy: 51 },
    { label: "UnderGate", gx: 35, gy: 40 },
    { label: "WestCurtain", gx: 30, gy: 40 },
    { label: "EastCurtain", gx: 41, gy: 40 },
    { label: "CentralSquare", gx: 35, gy: 28 },
    { label: "WestCliff", gx: 13, gy: 28 },
    { label: "EastWatchtower", gx: 58, gy: 28 },
    { label: "NorthInner", gx: 35, gy: 13 },
    { label: "BossThrone", gx: 35, gy: 5 },
  ];
  const checkList = Array.isArray(targets) && targets.length > 0 ? targets : defaultCheckpoints;
  const unreachable = [];
  for (const pt of checkList) {
    if (!reachableWithBreach.has(`${pt.gx},${pt.gy}`)) {
      unreachable.push(pt);
    }
  }

  return {
    ok: unreachable.length === 0 && sheerViolations.length === 0,
    playableCount,
    reachableWithBreachCount: reachableWithBreach.size,
    reachableIntactCount: reachableIntact.size,
    twoTierCliffCount,
    sheerViolations,
    unreachable,
    reachableWithBreach,
    reachableIntact,
  };
}

const _MAP_V9_EXPORTS = {
  GRID_SIZE,
  ELEV,
  PILLARS,
  WALL_BLOCKS,
  BRAZIERS,
  RESPAWN_TILES,
  STAIR_TILES,
  ARCH_TILES,
  DESTRUCTIBLE_KIND_DEFS,
  INITIAL_DESTRUCTIBLES,
  BATTLEFIELD_DECOR_V9,
  DIR_ORDER,
  DIR_VEC,
  MIRROR_MAP,
  DIR_LABEL,
  clamp,
  inBounds,
  manhattan,
  getFacingFromDelta,
  rotateFacing,
  getRelativePosition,
  rebuildMapSpatialGrids,
  DEFAULT_MAP_SNAPSHOT,
  isVoidTile,
  isPillarTile,
  isWallBlockTile,
  isSolidMapTile,
  isStairTile,
  isArchTile,
  createInitialObstacles,
  getObstacleAt,
  isObstacleBlocking,
  pickTerrainTileKey,
  getLivingUnits,
  getAllAllies,
  getUnitAt,
  getUnitById,
  isHostileOrthogonalTile,
  buildZonePreset,
  isValidCustomDeployPaintTile,
  toggleCustomDeployTile,
  placeAllyUnit,
  unplaceAllyUnit,
  autoFillDeployment,
  verifyMapConnectivity,
};

if (typeof globalThis !== "undefined") {
  globalThis.__V9_MAP__ = _MAP_V9_EXPORTS;
}
if (typeof window !== "undefined") {
  Object.assign(window, _MAP_V9_EXPORTS);
}
if (typeof module !== "undefined" && module.exports) {
  module.exports = _MAP_V9_EXPORTS;
}
