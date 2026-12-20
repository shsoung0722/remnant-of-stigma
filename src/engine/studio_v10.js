/*
 * 성흔의 잔영 — 흑성 대요새 공성전 (v10 Cloud Studio Engine Module: Map Editor, Character Editor & Save/Load Serialization)
 * Pure logic module: zero DOM / Canvas dependencies.
 * Safe for both Node.js CommonJS and browser script concatenation after combat_v9.js.
 */

const _ST_MAP = (typeof globalThis !== "undefined" && globalThis.__V9_MAP__)
  || (typeof require === "function" ? require("./map_v9") : {});
const _ST_STATS = (typeof globalThis !== "undefined" && globalThis.__V9_STATS__)
  || (typeof require === "function" ? require("./stats_v9") : {});
const _ST_UNITS = (typeof globalThis !== "undefined" && globalThis.__V9_UNITS__)
  || (typeof require === "function" ? require("./units_v9") : {});

const STUDIO_VERSION = 10;

// ---- Decor Catalog for Map Editor ----
const EDITOR_DECOR_PRESETS = {
  watchtower_mini:        { key: "watchtower_mini",        label: "소형 망루",           scale: 2.35, yOff: 0.32, occludable: true },
  camp_tent:              { key: "camp_tent",              label: "야영 천막",           scale: 1.95, yOff: 0.32, occludable: true },
  banner_blackstar:       { key: "banner_blackstar",       label: "흑성 군기",           scale: 1.50, yOff: 0.22, occludable: true },
  banner_ally:            { key: "banner_ally",            label: "아군 군기",           scale: 1.55, yOff: 0.22, occludable: true },
  statue_knight:          { key: "statue_knight",          label: "기사 석상",           scale: 1.60, yOff: 0.28, occludable: true },
  supply_crates:          { key: "supply_crates",          label: "보급 상자",           scale: 1.30, yOff: 0.24 },
  weapon_rack:            { key: "weapon_rack",            label: "무기 거치대",         scale: 1.32, yOff: 0.24 },
  obsidian_core:          { key: "obsidian_core",          label: "흑요석 핵",           scale: 1.50, yOff: 0.25, glow: "rgba(244, 63, 94, 0.36)" },
  gate_iron:              { key: "gate_iron",              label: "철제 성문",           scale: 2.85, yOff: 0.35, shadow: false, occludable: true },
  // v10 Lore-Friendly Siege Engines, War Camp & Citadel Landmarks
  siege_ballista:         { key: "siege_ballista",         label: "제국 공성 노포",      scale: 1.62, yOff: 0.14, occludable: true },
  siege_catapult:         { key: "siege_catapult",         label: "공성 투석기",         scale: 1.72, yOff: 0.14, occludable: true },
  war_command_table:      { key: "war_command_table",      label: "야전 작전 지도 탁자", scale: 1.38, yOff: 0.14, glow: "rgba(251, 191, 36, 0.24)" },
  supply_wagon:           { key: "supply_wagon",           label: "성흔 군수 보급 마차", scale: 1.88, yOff: 0.14, occludable: true },
  imperial_throne:        { key: "imperial_throne",        label: "흑갑 패왕의 옥좌",    scale: 1.92, yOff: 0.18, occludable: true, glow: "rgba(244, 63, 94, 0.28)" },
  fallen_knight_memorial: { key: "fallen_knight_memorial", label: "전사자의 검무덤",     scale: 1.50, yOff: 0.16, glow: "rgba(56, 189, 248, 0.28)" },
  iron_cage_gallows:      { key: "iron_cage_gallows",      label: "흑성 철제 감옥대",    scale: 1.92, yOff: 0.16, occludable: true },
  stigma_sigil:           { key: "stigma_sigil",           label: "고대 성흔 마법진",    scale: 0.78, yOff: 0.00, shadow: false, flat: true, glow: "rgba(56, 189, 248, 0.30)" },
};

// ---- Compact Run-Length Encoding for 72x72 Elevation Grid (-1..4 -> letters 'v','a','b','c','d','e') ----
const _ELEV_TO_SYM = { "-1": "v", "0": "a", "1": "b", "2": "c", "3": "d", "4": "e" };
const _SYM_TO_ELEV = { v: -1, a: 0, b: 1, c: 2, d: 3, e: 4 };

function encodeElevationRle(elevGrid) {
  const G = _ST_MAP.GRID_SIZE || 72;
  const toCh = (v) => _ELEV_TO_SYM[String(Math.max(-1, Math.min(4, v | 0)))] || "v";
  let out = "";
  let prev = null;
  let run = 0;
  for (let y = 0; y < G; y++) {
    const row = elevGrid[y];
    for (let x = 0; x < G; x++) {
      const ch = toCh(row ? row[x] : -1);
      if (ch === prev) {
        run++;
      } else {
        if (prev !== null) out += run > 1 ? `${prev}${run}` : prev;
        prev = ch;
        run = 1;
      }
    }
  }
  if (prev !== null) out += run > 1 ? `${prev}${run}` : prev;
  return out;
}

function decodeElevationRle(rleStr, targetGrid = null) {
  const G = _ST_MAP.GRID_SIZE || 72;
  const grid = targetGrid || Array.from({ length: G }, () => Array(G).fill(-1));
  if (typeof rleStr !== "string" || rleStr.length === 0) return grid;

  const flat = [];
  let i = 0;
  const n = rleStr.length;
  while (i < n && flat.length < G * G) {
    const ch = rleStr[i++];
    const val = _SYM_TO_ELEV[ch];
    if (val === undefined) continue;
    let numStr = "";
    while (i < n && rleStr[i] >= "0" && rleStr[i] <= "9") {
      numStr += rleStr[i++];
    }
    const count = numStr.length > 0 ? Math.min(G * G - flat.length, parseInt(numStr, 10)) : 1;
    for (let k = 0; k < count; k++) flat.push(val);
  }
  let idx = 0;
  for (let y = 0; y < G; y++) {
    for (let x = 0; x < G; x++) {
      grid[y][x] = idx < flat.length ? flat[idx++] : -1;
    }
  }
  return grid;
}

// ---- Map Export / Apply / Reset ----
function exportMapData(state = null) {
  const G = _ST_MAP.GRID_SIZE || 72;
  const pairsFromSet = (s) => {
    const out = [];
    for (const k of s) {
      const sep = k.indexOf(",");
      if (sep > 0) out.push([Number(k.slice(0, sep)), Number(k.slice(sep + 1))]);
    }
    return out;
  };

  const enemies = state && Array.isArray(state.units)
    ? state.units
        .filter((u) => u.team === "enemy")
        .map((e) => ({
          id: e.id,
          name: e.name,
          classKey: e.classKey,
          squadId: e.squadId || "g1_shield",
          gx: e.gx,
          gy: e.gy,
          facing: e.facing || "SW",
          maxHp: e.maxHp,
          atk: e.atk,
          mag: e.mag,
          def: e.def,
          armor: e.armor,
          stats: e.stats ? { ...e.stats } : undefined,
          equip: e.equip ? { ...e.equip } : undefined,
          traits: Array.isArray(e.traits) ? [...e.traits] : undefined,
        }))
    : null;

  const deployZone = state && state.deployZone instanceof Set
    ? pairsFromSet(state.deployZone)
    : null;

  return {
    version: STUDIO_VERSION,
    gridSize: G,
    elevRle: encodeElevationRle(_ST_MAP.ELEV),
    stairs: pairsFromSet(_ST_MAP.STAIR_TILES),
    arches: pairsFromSet(_ST_MAP.ARCH_TILES),
    pillars: _ST_MAP.PILLARS.map((p) => ({ gx: p.gx, gy: p.gy, kind: p.kind || "pillar", variant: p.variant || "pillar_stone" })),
    walls: _ST_MAP.WALL_BLOCKS.map((w) => ({
      gx: w.gx,
      gy: w.gy,
      kind: w.kind || "wall",
      orientation: w.orientation || "ne",
      ...(w.propKey ? { propKey: w.propKey } : {}),
    })),
    braziers: _ST_MAP.BRAZIERS.map((b) => ({ gx: b.gx, gy: b.gy, variant: b.variant || "brazier_lit" })),
    destructibles: _ST_MAP.INITIAL_DESTRUCTIBLES.map((o) => ({ id: o.id, kind: o.kind, gx: o.gx, gy: o.gy })),
    decor: _ST_MAP.BATTLEFIELD_DECOR_V9.map((d) => ({ ...d })),
    enemies,
    deployZone,
  };
}

function _replaceArrayInPlace(targetArr, items) {
  targetArr.length = 0;
  for (const it of items) targetArr.push(it);
}

function applyMapData(mapData, state = null, difficulty = "standard") {
  if (!mapData || typeof mapData !== "object") return false;
  const G = _ST_MAP.GRID_SIZE || 72;

  if (typeof mapData.elevRle === "string" && mapData.elevRle.length > 0) {
    decodeElevationRle(mapData.elevRle, _ST_MAP.ELEV);
  } else if (Array.isArray(mapData.elev) && mapData.elev.length === G) {
    for (let y = 0; y < G; y++) {
      for (let x = 0; x < G; x++) {
        const v = Number(mapData.elev[y]?.[x]);
        _ST_MAP.ELEV[y][x] = Number.isFinite(v) ? Math.max(-1, Math.min(4, Math.round(v))) : -1;
      }
    }
  }

  _ST_MAP.STAIR_TILES.clear();
  for (const item of (mapData.stairs || [])) {
    const [gx, gy] = Array.isArray(item) ? item : String(item).split(",").map(Number);
    if (_ST_MAP.inBounds(gx, gy) && _ST_MAP.ELEV[gy][gx] >= 0) _ST_MAP.STAIR_TILES.add(`${gx},${gy}`);
  }

  _ST_MAP.ARCH_TILES.clear();
  for (const item of (mapData.arches || [])) {
    const [gx, gy] = Array.isArray(item) ? item : String(item).split(",").map(Number);
    if (_ST_MAP.inBounds(gx, gy) && _ST_MAP.ELEV[gy][gx] >= 0) _ST_MAP.ARCH_TILES.add(`${gx},${gy}`);
  }

  _replaceArrayInPlace(
    _ST_MAP.PILLARS,
    (mapData.pillars || [])
      .filter((p) => p && _ST_MAP.inBounds(p.gx, p.gy) && _ST_MAP.ELEV[p.gy][p.gx] >= 0)
      .map((p) => ({ gx: p.gx | 0, gy: p.gy | 0, kind: p.kind || "pillar", variant: p.variant || "pillar_stone" }))
  );

  _replaceArrayInPlace(
    _ST_MAP.WALL_BLOCKS,
    (mapData.walls || [])
      .filter((w) => w && _ST_MAP.inBounds(w.gx, w.gy) && _ST_MAP.ELEV[w.gy][w.gx] >= 0)
      .map((w) => ({
        gx: w.gx | 0,
        gy: w.gy | 0,
        kind: w.kind || "wall",
        orientation: w.orientation || "ne",
        ...(w.propKey ? { propKey: w.propKey } : {}),
      }))
  );

  _replaceArrayInPlace(
    _ST_MAP.BRAZIERS,
    (mapData.braziers || [])
      .filter((b) => b && _ST_MAP.inBounds(b.gx, b.gy) && _ST_MAP.ELEV[b.gy][b.gx] >= 0)
      .map((b) => ({ gx: b.gx | 0, gy: b.gy | 0, variant: b.variant || "brazier_lit" }))
  );

  _replaceArrayInPlace(
    _ST_MAP.INITIAL_DESTRUCTIBLES,
    (mapData.destructibles || [])
      .filter((o) => o && _ST_MAP.inBounds(o.gx, o.gy) && _ST_MAP.ELEV[o.gy][o.gx] >= 0)
      .map((o, i) => ({
        id: o.id || `obs_custom_${i}_${o.gx}_${o.gy}`,
        kind: _ST_MAP.DESTRUCTIBLE_KIND_DEFS[o.kind] ? o.kind : "wood_fence",
        gx: o.gx | 0,
        gy: o.gy | 0,
      }))
  );

  _replaceArrayInPlace(
    _ST_MAP.BATTLEFIELD_DECOR_V9,
    (mapData.decor || [])
      .filter((d) => d && typeof d.key === "string" && Number.isFinite(d.gx) && Number.isFinite(d.gy))
      .map((d) => ({ ...d }))
  );

  if (typeof _ST_MAP.rebuildMapSpatialGrids === "function") {
    _ST_MAP.rebuildMapSpatialGrids();
  }

  if (state) {
    state.obstacles = _ST_MAP.createInitialObstacles();
    if (Array.isArray(mapData.deployZone) && mapData.deployZone.length > 0) {
      const nextZone = new Set();
      for (const item of mapData.deployZone) {
        const [gx, gy] = Array.isArray(item) ? item : String(item).split(",").map(Number);
        if (_ST_MAP.inBounds(gx, gy) && !_ST_MAP.isVoidTile(gx, gy) && !_ST_MAP.isSolidMapTile(gx, gy)) {
          nextZone.add(`${gx},${gy}`);
        }
      }
      if (nextZone.size > 0) state.deployZone = nextZone;
    } else if (state.deployZone instanceof Set) {
      for (const k of [...state.deployZone]) {
        const [gx, gy] = k.split(",").map(Number);
        if (_ST_MAP.isVoidTile(gx, gy) || _ST_MAP.isSolidMapTile(gx, gy)) state.deployZone.delete(k);
      }
    }

    if (Array.isArray(mapData.enemies)) {
      const allies = (state.units || []).filter((u) => u.team === "ally");
      const newEnemies = [];
      for (let i = 0; i < mapData.enemies.length; i++) {
        const ed = mapData.enemies[i];
        if (!ed || !_ST_MAP.inBounds(ed.gx, ed.gy) || _ST_MAP.isVoidTile(ed.gx, ed.gy) || _ST_MAP.isSolidMapTile(ed.gx, ed.gy)) continue;
        const unit = _ST_UNITS.createEnemyUnitFromClass(
          ed.id || `custom_e_${i}_${ed.gx}_${ed.gy}`,
          ed.squadId || "g1_shield",
          ed.name || null,
          ed.classKey || "imperial_lancer",
          ed.gx | 0,
          ed.gy | 0,
          {
            facing: ed.facing || "SW",
            ...(ed.armor ? { armor: ed.armor } : {}),
            ...(ed.stats ? { stats: ed.stats } : {}),
            ...(ed.equip ? { equip: ed.equip } : {}),
            ...(Array.isArray(ed.traits) ? { traits: ed.traits } : {}),
          },
          state.difficulty || difficulty
        );
        if (Number.isFinite(ed.maxHp) && ed.maxHp >= 50) {
          unit.maxHp = Math.round(ed.maxHp);
          unit.hp = unit.maxHp;
        }
        if (Number.isFinite(ed.atk) && ed.atk >= 1) unit.atk = Math.round(ed.atk);
        if (Number.isFinite(ed.mag) && ed.mag >= 1) unit.mag = Math.round(ed.mag);
        if (Number.isFinite(ed.def) && ed.def >= 1) unit.def = Math.round(ed.def);
        newEnemies.push(unit);
      }
      state.units = [...allies, ...newEnemies];
    }

    // Ensure any placed ally doesn't stand on void/solid/obstacle
    for (const u of (state.units || [])) {
      if (u.team === "ally" && u.placed) {
        if (_ST_MAP.isVoidTile(u.gx, u.gy) || _ST_MAP.isSolidMapTile(u.gx, u.gy) || _ST_MAP.isObstacleBlocking(state, u.gx, u.gy)) {
          u.placed = false;
          u.gx = -1;
          u.gy = -1;
        }
      }
    }
  }

  return true;
}

function resetDefaultMapData(state = null, difficulty = "standard") {
  const snap = _ST_MAP.DEFAULT_MAP_SNAPSHOT;
  if (!snap) return false;
  const fresh = state ? _ST_UNITS.createInitialState(state.difficulty || difficulty, "south") : null;
  applyMapData({
    version: STUDIO_VERSION,
    gridSize: _ST_MAP.GRID_SIZE,
    elev: snap.elev,
    stairs: snap.stairs,
    arches: snap.arches,
    pillars: snap.pillars,
    walls: snap.walls,
    braziers: snap.braziers,
    destructibles: snap.destructibles,
    decor: snap.decor,
    enemies: fresh ? fresh.units.filter((u) => u.team === "enemy") : null,
    deployZone: fresh ? [...fresh.deployZone] : null,
  }, state, difficulty);
  if (state) state.zonePreset = "south";
  return true;
}

// ---- Map Editor Direct Tile Mutation Helpers ----
function _removeEntitiesAtTile(gx, gy, state = null, keepFloorFeatures = false) {
  let removed = false;
  const filterOut = (arr) => {
    const before = arr.length;
    for (let i = arr.length - 1; i >= 0; i--) {
      if (Math.round(arr[i].gx) === gx && Math.round(arr[i].gy) === gy) arr.splice(i, 1);
    }
    if (arr.length !== before) removed = true;
  };

  filterOut(_ST_MAP.PILLARS);
  filterOut(_ST_MAP.WALL_BLOCKS);
  filterOut(_ST_MAP.BRAZIERS);
  filterOut(_ST_MAP.INITIAL_DESTRUCTIBLES);
  filterOut(_ST_MAP.BATTLEFIELD_DECOR_V9);

  if (!keepFloorFeatures) {
    const key = `${gx},${gy}`;
    if (_ST_MAP.STAIR_TILES.delete(key)) removed = true;
    if (_ST_MAP.ARCH_TILES.delete(key)) removed = true;
  }

  if (state) {
    if (Array.isArray(state.obstacles)) {
      const before = state.obstacles.length;
      state.obstacles = state.obstacles.filter((o) => !(o.gx === gx && o.gy === gy));
      if (state.obstacles.length !== before) removed = true;
    }
    if (Array.isArray(state.units)) {
      const before = state.units.length;
      for (let i = state.units.length - 1; i >= 0; i--) {
        const u = state.units[i];
        if (u.gx === gx && u.gy === gy) {
          if (u.team === "enemy") {
            state.units.splice(i, 1);
            removed = true;
          } else if (u.team === "ally" && u.placed) {
            u.placed = false;
            u.gx = -1;
            u.gy = -1;
            removed = true;
          }
        }
      }
      if (state.units.length !== before) removed = true;
    }
  }
  return removed;
}

function editMapElevation(gx, gy, elevVal, state = null) {
  if (!_ST_MAP.inBounds(gx, gy)) return false;
  const clamped = Math.max(-1, Math.min(4, Math.round(elevVal)));
  const prev = _ST_MAP.ELEV[gy][gx];
  if (prev === clamped) return false;
  _ST_MAP.ELEV[gy][gx] = clamped;
  if (clamped < 0) {
    _removeEntitiesAtTile(gx, gy, state, false);
    if (state && state.deployZone instanceof Set) state.deployZone.delete(`${gx},${gy}`);
  } else {
    // Sync decor elevation on this tile if any
    for (const d of _ST_MAP.BATTLEFIELD_DECOR_V9) {
      if (Math.round(d.gx) === gx && Math.round(d.gy) === gy) d.elev = clamped;
    }
  }
  _ST_MAP.rebuildMapSpatialGrids();
  return true;
}

function editMapToggleStair(gx, gy) {
  if (!_ST_MAP.inBounds(gx, gy) || _ST_MAP.ELEV[gy][gx] < 0) return false;
  const k = `${gx},${gy}`;
  if (_ST_MAP.STAIR_TILES.has(k)) _ST_MAP.STAIR_TILES.delete(k);
  else _ST_MAP.STAIR_TILES.add(k);
  return true;
}

function editMapToggleArch(gx, gy) {
  if (!_ST_MAP.inBounds(gx, gy) || _ST_MAP.ELEV[gy][gx] < 0) return false;
  const k = `${gx},${gy}`;
  if (_ST_MAP.ARCH_TILES.has(k)) _ST_MAP.ARCH_TILES.delete(k);
  else _ST_MAP.ARCH_TILES.add(k);
  return true;
}

function editMapPlaceWall(gx, gy, kind = "wall", orientation = "ne", state = null, propKey = null) {
  if (!_ST_MAP.inBounds(gx, gy) || _ST_MAP.ELEV[gy][gx] < 0) return false;
  _removeEntitiesAtTile(gx, gy, state, true);
  if (state && state.deployZone instanceof Set) state.deployZone.delete(`${gx},${gy}`);
  _ST_MAP.WALL_BLOCKS.push({
    gx,
    gy,
    kind: kind === "gate_arch" ? "gate_arch" : "wall",
    orientation: orientation === "nw" ? "nw" : "ne",
    ...(propKey ? { propKey } : {}),
  });
  _ST_MAP.rebuildMapSpatialGrids();
  return true;
}

function editMapPlacePillar(gx, gy, variant = "pillar_stone", state = null) {
  if (!_ST_MAP.inBounds(gx, gy) || _ST_MAP.ELEV[gy][gx] < 0) return false;
  _removeEntitiesAtTile(gx, gy, state, true);
  if (state && state.deployZone instanceof Set) state.deployZone.delete(`${gx},${gy}`);
  _ST_MAP.PILLARS.push({ gx, gy, kind: "pillar", variant });
  _ST_MAP.rebuildMapSpatialGrids();
  return true;
}

function editMapPlaceDestructible(gx, gy, kind = "wood_fence", state = null) {
  if (!_ST_MAP.inBounds(gx, gy) || _ST_MAP.ELEV[gy][gx] < 0) return false;
  const def = _ST_MAP.DESTRUCTIBLE_KIND_DEFS[kind] || _ST_MAP.DESTRUCTIBLE_KIND_DEFS.wood_fence;
  _removeEntitiesAtTile(gx, gy, state, true);
  if (state && state.deployZone instanceof Set) state.deployZone.delete(`${gx},${gy}`);
  const id = `obs_ed_${Date.now().toString(36)}_${gx}_${gy}`;
  _ST_MAP.INITIAL_DESTRUCTIBLES.push({ id, kind: def.kind, gx, gy });
  if (state) {
    state.obstacles = state.obstacles || [];
    state.obstacles.push({
      id,
      kind: def.kind,
      name: def.name,
      propKey: def.propKey,
      gx,
      gy,
      hp: def.maxHp,
      maxHp: def.maxHp,
      def: def.def,
      destroyed: false,
    });
  }
  _ST_MAP.rebuildMapSpatialGrids();
  return true;
}

function editMapPlaceProp(gx, gy, propKey) {
  if (!_ST_MAP.inBounds(gx, gy) || _ST_MAP.ELEV[gy][gx] < 0) return false;
  if (propKey === "brazier_lit" || propKey === "brazier_blue") {
    for (let i = _ST_MAP.BRAZIERS.length - 1; i >= 0; i--) {
      if (_ST_MAP.BRAZIERS[i].gx === gx && _ST_MAP.BRAZIERS[i].gy === gy) _ST_MAP.BRAZIERS.splice(i, 1);
    }
    _ST_MAP.BRAZIERS.push({ gx, gy, variant: propKey });
    return true;
  }
  const preset = EDITOR_DECOR_PRESETS[propKey];
  if (!preset) return false;
  for (let i = _ST_MAP.BATTLEFIELD_DECOR_V9.length - 1; i >= 0; i--) {
    const d = _ST_MAP.BATTLEFIELD_DECOR_V9[i];
    if (Math.round(d.gx) === gx && Math.round(d.gy) === gy) _ST_MAP.BATTLEFIELD_DECOR_V9.splice(i, 1);
  }
  _ST_MAP.BATTLEFIELD_DECOR_V9.push({
    key: preset.key,
    gx,
    gy,
    elev: _ST_MAP.ELEV[gy][gx],
    scale: preset.scale,
    yOff: preset.yOff,
    ...(preset.glow ? { glow: preset.glow } : {}),
    ...(preset.shadow === false ? { shadow: false } : {}),
    ...(preset.flat ? { flat: true } : {}),
    ...(preset.occludable ? { occludable: true } : {}),
  });
  return true;
}

function editMapPlaceEnemy(gx, gy, classKey, squadId = "g1_shield", state = null, customName = null) {
  if (!state || !_ST_MAP.inBounds(gx, gy) || _ST_MAP.ELEV[gy][gx] < 0) return null;
  if (_ST_MAP.isSolidMapTile(gx, gy) || _ST_MAP.isObstacleBlocking(state, gx, gy)) {
    _removeEntitiesAtTile(gx, gy, state, true);
    _ST_MAP.rebuildMapSpatialGrids();
  }
  // Remove any existing enemy on same tile
  state.units = (state.units || []).filter((u) => !(u.team === "enemy" && u.gx === gx && u.gy === gy));
  if (state.units.filter((u) => u.team === "enemy").length >= 115) return null; // Stay within Firestore 120-enemy rule cap!

  const id = `ed_e_${classKey}_${gx}_${gy}_${(Date.now() % 10000).toString(36)}`;
  const unit = _ST_UNITS.createEnemyUnitFromClass(
    id,
    squadId || "g1_shield",
    customName,
    classKey,
    gx,
    gy,
    {},
    state.difficulty || "standard"
  );
  state.units.push(unit);
  return unit;
}

function editMapEraseTile(gx, gy, state = null) {
  if (!_ST_MAP.inBounds(gx, gy)) return false;
  const changed = _removeEntitiesAtTile(gx, gy, state, false);
  if (changed) _ST_MAP.rebuildMapSpatialGrids();
  return changed;
}

function computeMapSummaryStats(state = null) {
  let startPos = { gx: 35, gy: 66 };
  if (state && state.deployZone instanceof Set && state.deployZone.size > 0) {
    const first = [...state.deployZone][0];
    const [gx, gy] = first.split(",").map(Number);
    if (_ST_MAP.inBounds(gx, gy) && !_ST_MAP.isVoidTile(gx, gy) && !_ST_MAP.isSolidMapTile(gx, gy)) {
      startPos = { gx, gy };
    }
  } else if (_ST_MAP.isVoidTile(startPos.gx, startPos.gy) || _ST_MAP.isSolidMapTile(startPos.gx, startPos.gy)) {
    outer: for (let y = _ST_MAP.GRID_SIZE - 1; y >= 0; y--) {
      for (let x = 0; x < _ST_MAP.GRID_SIZE; x++) {
        if (!_ST_MAP.isVoidTile(x, y) && !_ST_MAP.isSolidMapTile(x, y)) {
          startPos = { gx: x, gy: y };
          break outer;
        }
      }
    }
  }

  const enemyTargets = state && Array.isArray(state.units)
    ? state.units
        .filter((u) => u.team === "enemy" && u.hp > 0 && u.placed !== false)
        .map((e) => ({ label: e.name, gx: e.gx, gy: e.gy }))
    : [];

  const conn = _ST_MAP.verifyMapConnectivity(enemyTargets.length > 0 ? enemyTargets : null, startPos);
  return {
    playableTiles: conn.playableCount,
    enemyCount: enemyTargets.length,
    obstacleCount: _ST_MAP.INITIAL_DESTRUCTIBLES.length,
    wallCount: _ST_MAP.WALL_BLOCKS.length + _ST_MAP.PILLARS.length,
    connectivity: conn,
  };
}

// ---- Character Stat, Armor, Equipment & Trait Editor ----
function applyUnitEdit(unit, patch, state = null) {
  if (!unit || !patch || typeof patch !== "object") return false;
  const clampN = (v, lo, hi) => Math.max(lo, Math.min(hi, Math.round(v)));
  const ARMOR_DEFS = _ST_STATS.ARMOR_DEFS || {};
  const EQUIP_DEFS = _ST_STATS.EQUIP_DEFS || {};
  const TRAIT_DEFS = _ST_STATS.TRAIT_DEFS || {};

  if (typeof patch.name === "string" && patch.name.trim().length > 0) {
    unit.name = patch.name.trim().slice(0, 24);
  }

  if (patch.stats && typeof patch.stats === "object") {
    unit.stats = { ..._ST_STATS.normalizeUnitStats(unit) };
    for (const k of ["vit", "str", "dex", "agi", "end", "int", "wil", "luk"]) {
      if (Number.isFinite(Number(patch.stats[k]))) {
        unit.stats[k] = clampN(Number(patch.stats[k]), 1, 40);
      }
    }
  }

  if (Number.isFinite(Number(patch.maxHp))) {
    const prevMax = Math.max(1, unit.maxHp || unit.hp || 100);
    const ratio = unit.hp > 0 ? Math.min(1, unit.hp / prevMax) : 0;
    unit.maxHp = clampN(Number(patch.maxHp), 50, 3000);
    if (unit.hp > 0) {
      unit.hp = Math.max(1, Math.min(unit.maxHp, Math.round(unit.maxHp * ratio)));
    }
  }
  if (Number.isFinite(Number(patch.atk))) unit.atk = clampN(Number(patch.atk), 5, 250);
  if (Number.isFinite(Number(patch.mag))) unit.mag = clampN(Number(patch.mag), 5, 250);
  if (Number.isFinite(Number(patch.def))) unit.def = clampN(Number(patch.def), 1, 150);

  if (typeof patch.armor === "string" && ARMOR_DEFS[patch.armor]) {
    unit.armor = patch.armor;
    if (unit.team === "ally") {
      const clsLabel = unit.classLabelKo || (_ST_STATS.CLASS_DEFS?.[unit.classKey]?.label) || "";
      if (clsLabel) unit.role = `${clsLabel} · ${ARMOR_DEFS[patch.armor].label}`;
    }
  }

  if (patch.equip && typeof patch.equip === "object") {
    unit.equip = { ...(unit.equip || {}) };
    for (const slot of ["weapon", "armor", "relic"]) {
      if (slot in patch.equip) {
        const val = patch.equip[slot];
        if (!val) {
          unit.equip[slot] = null;
        } else if (EQUIP_DEFS[val] && EQUIP_DEFS[val].slot === slot) {
          unit.equip[slot] = val;
        }
      }
    }
    const wpn = unit.equip.weapon ? EQUIP_DEFS[unit.equip.weapon] : null;
    if (wpn && wpn.weaponCursor) unit.weaponCursor = wpn.weaponCursor;
  }

  if (Array.isArray(patch.traits)) {
    unit.traits = [...new Set(patch.traits.filter((t) => Boolean(TRAIT_DEFS[t])))].slice(0, 4);
  }

  // Recompute derived MV / AP caps immediately!
  const caps = _ST_STATS.computeUnitResourceCaps(unit);
  const mvRatio = unit.maxMv > 0 ? Math.min(1, (unit.mv ?? caps.maxMv) / unit.maxMv) : 1;
  const apRatio = unit.maxAp > 0 ? Math.min(1, (unit.ap ?? caps.maxAp) / unit.maxAp) : 1;
  unit.maxMv = caps.maxMv;
  unit.maxAp = caps.maxAp;
  unit.mv = Math.min(caps.maxMv, Math.round(caps.maxMv * mvRatio));
  unit.ap = Math.min(caps.maxAp, Math.round(caps.maxAp * apRatio));
  if (unit.moveAnchor) {
    unit.moveAnchor.mvAtAnchor = Math.min(caps.maxMv, Math.max(unit.mv, unit.moveAnchor.mvAtAnchor));
  }

  return true;
}

function exportRosterOverrides(state) {
  if (!state || !Array.isArray(state.units)) return { version: STUDIO_VERSION, units: {}, editedCount: 0 };
  const baseState = _ST_UNITS.createInitialState(state.difficulty || "standard", "south");
  const baseById = new Map(baseState.units.map((u) => [u.id, u]));
  const overrides = {};
  let editedCount = 0;

  for (const u of state.units) {
    const base = baseById.get(u.id);
    const snap = {
      name: u.name,
      maxHp: u.maxHp,
      atk: u.atk,
      mag: u.mag,
      def: u.def,
      armor: u.armor,
      stats: { ..._ST_STATS.normalizeUnitStats(u) },
      equip: {
        weapon: u.equip?.weapon || null,
        armor: u.equip?.armor || null,
        relic: u.equip?.relic || null,
      },
      traits: Array.isArray(u.traits) ? [...u.traits] : [],
    };
    if (!base) {
      overrides[u.id] = snap;
      editedCount++;
      continue;
    }
    const baseSnap = {
      name: base.name,
      maxHp: base.maxHp,
      atk: base.atk,
      mag: base.mag,
      def: base.def,
      armor: base.armor,
      stats: { ..._ST_STATS.normalizeUnitStats(base) },
      equip: {
        weapon: base.equip?.weapon || null,
        armor: base.equip?.armor || null,
        relic: base.equip?.relic || null,
      },
      traits: Array.isArray(base.traits) ? [...base.traits] : [],
    };
    if (JSON.stringify(snap) !== JSON.stringify(baseSnap)) {
      overrides[u.id] = snap;
      editedCount++;
    }
  }

  return {
    version: STUDIO_VERSION,
    units: overrides,
    editedCount,
  };
}

function applyRosterOverrides(state, rosterData) {
  if (!state || !Array.isArray(state.units) || !rosterData || typeof rosterData !== "object") return 0;
  const map = rosterData.units || rosterData;
  let applied = 0;
  for (const u of state.units) {
    if (map[u.id]) {
      applyUnitEdit(u, map[u.id], state);
      applied++;
    }
  }
  return applied;
}

function resetUnitToDefault(state, unitId = null) {
  if (!state || !Array.isArray(state.units)) return 0;
  const baseState = _ST_UNITS.createInitialState(state.difficulty || "standard", "south");
  const baseById = new Map(baseState.units.map((u) => [u.id, u]));
  let count = 0;
  for (const u of state.units) {
    if (unitId && u.id !== unitId) continue;
    const base = baseById.get(u.id);
    if (base) {
      applyUnitEdit(u, {
        name: base.name,
        maxHp: base.maxHp,
        atk: base.atk,
        mag: base.mag,
        def: base.def,
        armor: base.armor,
        stats: base.stats,
        equip: base.equip,
        traits: base.traits,
      }, state);
      count++;
    } else if (u.team === "enemy" && _ST_UNITS.ENEMY_CLASS_TEMPLATES[u.classKey]) {
      const tpl = _ST_UNITS.ENEMY_CLASS_TEMPLATES[u.classKey];
      applyUnitEdit(u, {
        maxHp: tpl.hp,
        atk: tpl.atk,
        mag: tpl.mag,
        def: tpl.def,
        armor: tpl.armor,
        stats: tpl.stats,
        equip: tpl.equip,
        traits: tpl.traits,
      }, state);
      count++;
    }
  }
  return count;
}

// ---- Full Battle State Serialization & Deserialization ----
function serializeBattleState(state, extras = {}) {
  if (!state) return null;
  const serializeUnit = (u) => ({
    id: u.id,
    name: u.name,
    role: u.role,
    team: u.team,
    classKey: u.classKey,
    classLabelKo: u.classLabelKo,
    armor: u.armor,
    traits: Array.isArray(u.traits) ? [...u.traits] : [],
    spriteKey: u.spriteKey,
    portraitKey: u.portraitKey,
    cutinKey: u.cutinKey || null,
    weaponCursor: u.weaponCursor,
    equip: {
      weapon: u.equip?.weapon || null,
      armor: u.equip?.armor || null,
      relic: u.equip?.relic || null,
    },
    gx: u.gx,
    gy: u.gy,
    facing: u.facing,
    placed: Boolean(u.placed),
    hp: u.hp,
    maxHp: u.maxHp,
    atk: u.atk,
    mag: u.mag,
    def: u.def,
    move: u.move,
    basicRange: Array.isArray(u.basicRange) ? [...u.basicRange] : [2, 2],
    stats: { ..._ST_STATS.normalizeUnitStats(u) },
    skillIds: (u.skills || []).map((s) => s.id),
    ct: u.ct,
    mv: u.mv,
    maxMv: u.maxMv,
    ap: u.ap,
    maxAp: u.maxAp,
    sp: u.sp,
    maxSp: u.maxSp,
    condBase: u.condBase,
    moved: Boolean(u.moved),
    acted: Boolean(u.acted),
    overwatchBonus: Boolean(u.overwatchBonus),
    overwatchPower: u.overwatchPower || 0,
    deathCount: u.deathCount || 0,
    respawnTurnsLeft: u.respawnTurnsLeft || 0,
    retired: Boolean(u.retired),
    moveAnchor: u.moveAnchor ? { ...u.moveAnchor } : null,
    turnMvSpent: u.turnMvSpent || 0,
    turnApSpent: u.turnApSpent || 0,
    usedSkillsThisTurn: Array.isArray(u.usedSkillsThisTurn) ? [...u.usedSkillsThisTurn] : [],
    actionsTakenThisTurn: u.actionsTakenThisTurn || 0,
    slowTurns: u.slowTurns || 0,
    atkBuffTurns: u.atkBuffTurns || 0,
    armorBreakTurns: u.armorBreakTurns || 0,
    guardTurns: u.guardTurns || 0,
    weakenTurns: u.weakenTurns || 0,
    brokenTurns: u.brokenTurns || 0,
    illusionTurns: u.illusionTurns || 0,
    fervorTurns: u.fervorTurns || 0,
    calmTurns: u.calmTurns || 0,
    gloomTurns: u.gloomTurns || 0,
    fearTurns: u.fearTurns || 0,
    regenTurns: u.regenTurns || 0,
    burnTurns: u.burnTurns || 0,
    battalionId: u.battalionId || null,
    battalionNameKo: u.battalionNameKo || null,
    squadId: u.squadId || null,
    squadNameKo: u.squadNameKo || null,
    commandTier: u.commandTier || 0,
    isBoss: Boolean(u.isBoss),
    isCommander: Boolean(u.isCommander),
    isShield: Boolean(u.isShield),
    isSpear: Boolean(u.isSpear),
    isArcher: Boolean(u.isArcher),
    isMage: Boolean(u.isMage),
    isHealer: Boolean(u.isHealer),
    isAssassin: Boolean(u.isAssassin),
    isHexer: Boolean(u.isHexer),
  });

  const payload = {
    version: STUDIO_VERSION,
    turn: state.turn || 1,
    turnCount: state.turnCount || 0,
    activeUnitId: state.activeUnitId || null,
    turnStartPreCt: state.turnStartPreCt || 0,
    turnStartSnapshot: state.turnStartSnapshot ? { ...state.turnStartSnapshot } : null,
    swapPool: Array.isArray(state.swapPool) ? [...state.swapPool] : null,
    smokeZones: (state.smokeZones || []).map((z) => ({ ...z })),
    obstacles: (state.obstacles || []).map((o) => ({ ...o })),
    difficulty: state.difficulty === "tactical" ? "tactical" : "standard",
    phase: ["deploy", "player", "enemy", "intercept", "result"].includes(state.phase) ? state.phase : "deploy",
    zonePreset: state.zonePreset || "south",
    deployZone: state.deployZone instanceof Set ? [...state.deployZone] : [],
    battalions: JSON.parse(JSON.stringify(state.battalions || {})),
    squads: JSON.parse(JSON.stringify(state.squads || {})),
    items: { ...(state.items || {}) },
    stats: { ...(state.stats || {}) },
    bossAwakened: Boolean(state.bossAwakened),
    bossTurnCounter: state.bossTurnCounter || 0,
    telegraph: state.telegraph ? JSON.parse(JSON.stringify(state.telegraph)) : null,
    units: (state.units || []).map(serializeUnit),
    customMapActive: Boolean(extras.customMapActive),
    mapData: extras.customMapActive ? exportMapData(null) : null,
    mapId: extras.mapId || "",
    rosterId: extras.rosterId || "",
  };

  return JSON.stringify(payload);
}

function _rehydrateUnitSkills(rawUnit) {
  const byId = _ST_UNITS.SKILLS_BY_ID || {};
  if (Array.isArray(rawUnit.skillIds) && rawUnit.skillIds.length > 0) {
    const resolved = rawUnit.skillIds.map((id) => byId[id]).filter(Boolean);
    if (resolved.length > 0) return resolved;
  }
  const SKILLS = _ST_UNITS.SKILLS || {};
  if (rawUnit.team === "ally" && SKILLS[rawUnit.id]) return SKILLS[rawUnit.id];
  const tpl = _ST_UNITS.ENEMY_CLASS_TEMPLATES?.[rawUnit.classKey];
  if (tpl && tpl.skills) return tpl.skills;
  return SKILLS.hero || [];
}

function deserializeBattleState(jsonOrObj) {
  const data = typeof jsonOrObj === "string" ? JSON.parse(jsonOrObj) : jsonOrObj;
  if (!data || typeof data !== "object" || !Array.isArray(data.units)) {
    throw new Error("Invalid saved battle state format");
  }

  // Restore map geometry first so spatial grids match obstacles & units
  if (data.customMapActive && data.mapData) {
    applyMapData(data.mapData, null, data.difficulty || "standard");
  } else {
    resetDefaultMapData(null, data.difficulty || "standard");
  }

  const units = data.units.map((ru) => {
    const skills = _rehydrateUnitSkills(ru);
    const { skillIds, ...rest } = ru;
    return {
      ...rest,
      skills,
      traits: Array.isArray(ru.traits) ? [...ru.traits] : [],
      stats: _ST_STATS.normalizeUnitStats(ru),
      equip: {
        weapon: ru.equip?.weapon || null,
        armor: ru.equip?.armor || null,
        relic: ru.equip?.relic || null,
      },
      usedSkillsThisTurn: Array.isArray(ru.usedSkillsThisTurn) ? [...ru.usedSkillsThisTurn] : [],
    };
  });

  const state = {
    version: data.version || STUDIO_VERSION,
    turn: Math.max(1, Number(data.turn) || 1),
    turnCount: Math.max(0, Number(data.turnCount) || 0),
    activeUnitId: data.activeUnitId || null,
    turnStartPreCt: Number(data.turnStartPreCt) || 0,
    turnStartSnapshot: data.turnStartSnapshot ? { ...data.turnStartSnapshot } : null,
    swapPool: Array.isArray(data.swapPool) ? [...data.swapPool] : null,
    smokeZones: Array.isArray(data.smokeZones) ? data.smokeZones.map((z) => ({ ...z })) : [],
    obstacles: Array.isArray(data.obstacles) ? data.obstacles.map((o) => ({ ...o })) : _ST_MAP.createInitialObstacles(),
    difficulty: data.difficulty === "tactical" ? "tactical" : "standard",
    phase: ["deploy", "player", "enemy", "intercept", "result"].includes(data.phase) ? data.phase : "deploy",
    zonePreset: data.zonePreset || "south",
    deployZone: new Set(Array.isArray(data.deployZone) ? data.deployZone : []),
    battalions: data.battalions || {},
    squads: data.squads || {},
    items: data.items || {},
    lastRespawned: [],
    stats: data.stats || {
      maxDamage: 0, assists: 0, breaks: 0, squadsCleared: 0, battalionsCleared: 0,
      crits: 0, evades: 0, obstaclesDestroyed: 0, allyDowns: 0, allyRetires: 0, enemiesDefeated: 0,
    },
    bossAwakened: Boolean(data.bossAwakened),
    bossTurnCounter: Number(data.bossTurnCounter) || 0,
    telegraph: data.telegraph || null,
    units,
  };

  return {
    state,
    customMapActive: Boolean(data.customMapActive),
    mapId: data.mapId || "",
    rosterId: data.rosterId || "",
  };
}

// ---- Strict Firestore Schema Document Builders (100% compliant with firestore.rules hasOnly allowlists!) ----
function _sanitizeIdRef(val) {
  return String(val || "").replace(/[/.]/g, "").slice(0, 64);
}

function buildSaveDocPayload(state, slotName, extras = {}) {
  const phaseMap = { deploy: "배치", player: "아군 턴", enemy: "적 턴", intercept: "선공 선택", result: "종료" };
  const phase = ["deploy", "player", "enemy", "intercept", "result"].includes(state.phase) ? state.phase : "deploy";
  const aliveAllies = Math.min(20, _ST_MAP.getLivingUnits(state, "ally").length);
  const aliveEnemies = Math.min(120, _ST_MAP.getLivingUnits(state, "enemy").length);
  const turn = Math.max(0, Math.min(9999, Math.round(state.turn || 1)));
  const stateJson = serializeBattleState(state, extras);
  const summary = `T${turn} · ${phaseMap[phase] || phase} · 아군 ${aliveAllies} · 적 ${aliveEnemies}`.slice(0, 160);

  return {
    name: String(slotName || `T${turn} 저장`).trim().slice(0, 80) || "전투 저장",
    turn,
    phase,
    stateJson,
    updatedAt: Date.now(),
    version: STUDIO_VERSION,
    difficulty: state.difficulty === "tactical" ? "tactical" : "standard",
    mapId: _sanitizeIdRef(extras.mapId),
    rosterId: _sanitizeIdRef(extras.rosterId),
    aliveAllies,
    aliveEnemies,
    summary,
  };
}

function buildMapDocPayload(name, description, state = null) {
  const mapObj = exportMapData(state);
  const mapJson = JSON.stringify(mapObj);
  const stats = computeMapSummaryStats(state);
  return {
    name: String(name || "커스텀 전장").trim().slice(0, 80) || "커스텀 전장",
    gridSize: 72,
    mapJson,
    updatedAt: Date.now(),
    version: STUDIO_VERSION,
    description: String(description || "").trim().slice(0, 240),
    playableTiles: Math.max(1, Math.min(5184, stats.playableTiles || 1)),
    enemyCount: Math.max(0, Math.min(120, stats.enemyCount || 0)),
    obstacleCount: Math.max(0, Math.min(400, stats.obstacleCount || 0)),
  };
}

function buildRosterDocPayload(name, description, state) {
  const rosterObj = exportRosterOverrides(state);
  const rosterJson = JSON.stringify(rosterObj);
  return {
    name: String(name || "커스텀 편성").trim().slice(0, 80) || "커스텀 편성",
    rosterJson,
    updatedAt: Date.now(),
    version: STUDIO_VERSION,
    description: String(description || "").trim().slice(0, 240),
    editedCount: Math.max(0, Math.min(100, rosterObj.editedCount || 0)),
  };
}

const _STUDIO_V10_EXPORTS = {
  STUDIO_VERSION,
  EDITOR_DECOR_PRESETS,
  encodeElevationRle,
  decodeElevationRle,
  exportMapData,
  applyMapData,
  resetDefaultMapData,
  editMapElevation,
  editMapToggleStair,
  editMapToggleArch,
  editMapPlaceWall,
  editMapPlacePillar,
  editMapPlaceDestructible,
  editMapPlaceProp,
  editMapPlaceEnemy,
  editMapEraseTile,
  computeMapSummaryStats,
  applyUnitEdit,
  exportRosterOverrides,
  applyRosterOverrides,
  resetUnitToDefault,
  serializeBattleState,
  deserializeBattleState,
  buildSaveDocPayload,
  buildMapDocPayload,
  buildRosterDocPayload,
};

if (typeof globalThis !== "undefined") {
  globalThis.__V10_STUDIO__ = _STUDIO_V10_EXPORTS;
  if (globalThis.__V9_ENGINE__) {
    Object.assign(globalThis.__V9_ENGINE__, _STUDIO_V10_EXPORTS);
  }
}
if (typeof window !== "undefined") {
  Object.assign(window, _STUDIO_V10_EXPORTS);
  if (window.V9Engine) {
    Object.assign(window.V9Engine, _STUDIO_V10_EXPORTS);
  }
}
if (typeof module !== "undefined" && module.exports) {
  module.exports = _STUDIO_V10_EXPORTS;
}
