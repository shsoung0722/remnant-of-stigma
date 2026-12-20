/*
 * 성흔의 잔영 — 흑성 대요새 공성전 (v9 Unified Engine Entry)
 * Thin CommonJS re-export of src/engine/combat_v9.js (which aggregates map_v9, stats_v9, units_v9, combat_v9).
 * Browser runtime is bundled via scripts/bundle_artifact.py from src/engine/* + src/runtime/*.
 */
const combat = require("./engine/combat_v9.js");
const studio = require("./engine/studio_v10.js");
module.exports = Object.assign({}, combat, studio);
