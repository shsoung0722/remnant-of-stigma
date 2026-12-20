/*
 * 성흔의 잔영 — 흑성 대요새 공성전 (v9 Modular UI Shell Controller)
 * Owns:
 *  - SVG_CURSORS_V9 (17 weapon/tactical/movement/siege inline 32x32 SVG data-URI cursors)
 *  - resolveV9CursorKey(ctx)
 *  - createV9UIController(options) -> click-to-open 6-petal hex menu, 250ms delayed tooltip,
 *    minimal floating hover nameplate, bottom-left numeric resource HUD + respawn strip,
 *    centered native <dialog> detailed stats & multi-factor coefficient modal,
 *    CTB ribbon (9 allies + 46 enemies + selected-enemy highlight), 9-hero deploy tray,
 *    72x72 battalion/boss minimap pips, intercept bar, and non-numeric forecast card.
 *
 * Compatible with both browser bundle concatenation (exposes top-level & window globals)
 * and Node.js CommonJS (module.exports).
 */

const SVG_CURSORS_V9 = (function buildV9Cursors() {
  const makeCursor = (svg, hx, hy, fallback = "pointer") =>
    `url("data:image/svg+xml,${encodeURIComponent(svg.replace(/\s+/g, " ").trim())}") ${hx} ${hy}, ${fallback}`;

  const cursors = {
    // 1. Longsword (한설 / 검병)
    sword: makeCursor(
      `<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 32 32">
        <path d="M4 4l10.5 3.5L23 16l2.5-1.5 2 2-3.5 3.5 4.2 4.2-3 3L21 23l-3.5 3.5-2-2L17 22 8.5 13.5 4 4z" fill="#070b12" stroke="#070b12" stroke-width="2.6" stroke-linejoin="round"/>
        <path d="M5.2 5.2l8.8 3.2L22 16.4l-4.6 4.6-8-8L5.2 5.2z" fill="#e2e8f0" stroke="#070b12" stroke-width="1.2" stroke-linejoin="round"/>
        <path d="M5.5 5.5l13.2 13.2" stroke="#ffffff" stroke-width="1.2" stroke-linecap="round"/>
        <path d="M15.8 22.8l7-7 2 2-7 7-2-2z" fill="#f2c94c" stroke="#070b12" stroke-width="1.1"/>
        <path d="M21 21l4.8 4.8-1.8 1.8L19.2 22.8 21 21z" fill="#b45309" stroke="#070b12" stroke-width="1"/>
        <circle cx="26.4" cy="26.4" r="2.2" fill="#f2c94c" stroke="#070b12" stroke-width="1.1"/>
      </svg>`,
      4, 4, "crosshair"
    ),

    // 2. Spear / Polearm (유진 / 창병)
    spear: makeCursor(
      `<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 32 32">
        <path d="M3.5 3.5l10 3.2-1.8 3.4 16.5 16.5-2.6 2.6L9.1 12.7l-3.4 1.8L3.5 3.5z" fill="#070b12" stroke="#070b12" stroke-width="2.6" stroke-linejoin="round"/>
        <path d="M11.5 11.5L27 27" stroke="#94a3b8" stroke-width="2.8" stroke-linecap="round"/>
        <path d="M11.5 11.5L27 27" stroke="#cbd5e1" stroke-width="1.2" stroke-linecap="round"/>
        <path d="M4.2 4.2l8.5 3-2.5 3-3 2.5-3-8.5z" fill="#f1f5f9" stroke="#070b12" stroke-width="1.2" stroke-linejoin="round"/>
        <path d="M11.2 12.8c-1.8 2.4-2.8 4.2-2.2 6.2 1.6-1 3-2.4 4.2-4.2" fill="#f43f5e" stroke="#070b12" stroke-width="1"/>
        <circle cx="11.2" cy="11.2" r="2" fill="#f2c94c" stroke="#070b12" stroke-width="1"/>
      </svg>`,
      4, 4, "crosshair"
    ),

    // 3. War-Mace / Morning Star (가렌 / 베르나)
    mace: makeCursor(
      `<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 32 32">
        <path d="M11 3l2.2 3.2 3.8-1-1 3.8 3.2 2.2-3.2 2.2 1 3.8-3.8-1L11 19.4l-2.2-3.2-3.8 1 1-3.8L2.8 11.2 6 9 5 5.2l3.8 1L11 3z" fill="#070b12" stroke="#070b12" stroke-width="2.4" stroke-linejoin="round"/>
        <path d="M14 14l13 13" stroke="#070b12" stroke-width="5.2" stroke-linecap="round"/>
        <path d="M14 14l13 13" stroke="#94a3b8" stroke-width="2.8" stroke-linecap="round"/>
        <path d="M11 4.2l1.8 2.8 3.1-.8-.8 3.1 2.8 1.8-2.8 1.8.8 3.1-3.1-.8L11 18l-1.8-2.8-3.1.8.8-3.1-2.8-1.8 2.8-1.8-.8-3.1 3.1.8L11 4.2z" fill="#f2c94c" stroke="#070b12" stroke-width="1.1" stroke-linejoin="round"/>
        <circle cx="11" cy="11.1" r="2.8" fill="#cbd5e1" stroke="#070b12" stroke-width="1.1"/>
        <circle cx="27" cy="27" r="2.1" fill="#f2c94c" stroke="#070b12" stroke-width="1"/>
      </svg>`,
      6, 6, "crosshair"
    ),

    // 4. Longbow (리아 / 장궁 저격수)
    bow: makeCursor(
      `<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 32 32">
        <path d="M9 5c10 2 16 8 18 18" fill="none" stroke="#070b12" stroke-width="5.4" stroke-linecap="round"/>
        <path d="M9 5c10 2 16 8 18 18" fill="none" stroke="#f2c94c" stroke-width="2.6" stroke-linecap="round"/>
        <path d="M9.5 6.5L25.5 22.5" stroke="#070b12" stroke-width="2.8"/>
        <path d="M9.5 6.5L25.5 22.5" stroke="#cbd5e1" stroke-width="1.2"/>
        <path d="M25.5 6.5L7.5 24.5" stroke="#070b12" stroke-width="4.6" stroke-linecap="round"/>
        <path d="M25.5 6.5L7.5 24.5" stroke="#38bdf8" stroke-width="2" stroke-linecap="round"/>
        <polygon points="27.5,4.5 20.5,6.2 25.8,11.5" fill="#fde047" stroke="#070b12" stroke-width="1.2" stroke-linejoin="round"/>
        <path d="M7.5 24.5l-2.5-1 1-2.5M7.5 24.5l1 2.5 2.5-1" stroke="#f8fafc" stroke-width="1.4" stroke-linecap="round"/>
      </svg>`,
      16, 16, "crosshair"
    ),

    // 5. Siege Crossbow (카일 / 제국 강노병)
    crossbow: makeCursor(
      `<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 32 32">
        <path d="M7 11c5-5 13-5 18 0" fill="none" stroke="#070b12" stroke-width="5.2" stroke-linecap="round"/>
        <path d="M7 11c5-5 13-5 18 0" fill="none" stroke="#94a3b8" stroke-width="2.6" stroke-linecap="round"/>
        <path d="M7.5 11.5L16 18.5l8.5-7" fill="none" stroke="#070b12" stroke-width="2.8"/>
        <path d="M7.5 11.5L16 18.5l8.5-7" fill="none" stroke="#e2e8f0" stroke-width="1.1"/>
        <path d="M16 4v24" stroke="#070b12" stroke-width="5.4" stroke-linecap="round"/>
        <path d="M16 6v21" stroke="#f59e0b" stroke-width="2.6" stroke-linecap="round"/>
        <polygon points="16,2 12.2,8.5 19.8,8.5" fill="#fde047" stroke="#070b12" stroke-width="1.2" stroke-linejoin="round"/>
        <circle cx="16" cy="14" r="2.2" fill="#f43f5e" stroke="#070b12" stroke-width="1.1"/>
      </svg>`,
      16, 16, "crosshair"
    ),

    // 6. Twin Assassin Daggers (세라 / 암살척후)
    dagger: makeCursor(
      `<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 32 32">
        <path d="M5 5l11 5 9 11-3 3-11-9L5 5z" fill="#070b12" stroke="#070b12" stroke-width="2.8" stroke-linejoin="round"/>
        <path d="M27 5l-11 5-9 11 3 3 11-9 6-10z" fill="#070b12" stroke="#070b12" stroke-width="2.8" stroke-linejoin="round"/>
        <path d="M6 6l9.6 4.4 5.4 6.2-2.6 2.6-6.2-5.4L6 6z" fill="#34d399" stroke="#070b12" stroke-width="1.1" stroke-linejoin="round"/>
        <path d="M26 6l-9.6 4.4-5.4 6.2 2.6 2.6 6.2-5.4L26 6z" fill="#e2e8f0" stroke="#070b12" stroke-width="1.1" stroke-linejoin="round"/>
        <path d="M20 20l5 5M12 20l-5 5" stroke="#f2c94c" stroke-width="2.6" stroke-linecap="round"/>
      </svg>`,
      5, 5, "crosshair"
    ),

    // 7. Ice Arcane Staff (서린 / 청화술사)
    staff_ice: makeCursor(
      `<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 32 32">
        <path d="M13 13l14 14" stroke="#070b12" stroke-width="5.2" stroke-linecap="round"/>
        <path d="M13 13l14 14" stroke="#64748b" stroke-width="2.5" stroke-linecap="round"/>
        <polygon points="10,2.5 14.5,7.5 17.5,10 14.5,14.5 10,17.5 5.5,14.5 2.5,10 5.5,7.5" fill="#070b12" stroke="#070b12" stroke-width="2"/>
        <polygon points="10,3.8 14.2,9.8 10,16.2 5.8,9.8" fill="#38bdf8" stroke="#070b12" stroke-width="1.2" stroke-linejoin="round"/>
        <polygon points="10,6.2 12.2,9.8 10,13.6 7.8,9.8" fill="#e0f2fe"/>
        <path d="M10 1.5v2M10 16.5v2M1.5 10h2M16.5 10h2" stroke="#7dd3fc" stroke-width="1.5" stroke-linecap="round"/>
      </svg>`,
      16, 16, "crosshair"
    ),

    // 8. Fire Archmage Staff (이그니스 / 화염마도사)
    staff_fire: makeCursor(
      `<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 32 32">
        <path d="M13 13l14 14" stroke="#070b12" stroke-width="5.2" stroke-linecap="round"/>
        <path d="M13 13l14 14" stroke="#78350f" stroke-width="2.6" stroke-linecap="round"/>
        <path d="M10.5 2.2c3.5 3 6.3 5.8 6.3 9.2a6.4 6.4 0 1 1-12.8 0c0-2.6 1.4-5 3.1-6.6.4 1.8 1.5 2.6 2.1 2.6.2-2.2.8-3.8 1.3-5.2z" fill="#f97316" stroke="#070b12" stroke-width="1.8" stroke-linejoin="round"/>
        <path d="M10.5 6.8c1.8 1.8 3.2 3.3 3.2 5.2a3.2 3.2 0 1 1-6.4 0c0-1.4.8-2.7 1.6-3.6.3.9.9 1.3 1.2 1.3.1-1.1.3-2 .4-2.9z" fill="#fde047"/>
      </svg>`,
      16, 16, "crosshair"
    ),

    // 9. Holy Templar Staff (베르나 / 전투사제)
    staff_holy: makeCursor(
      `<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 32 32">
        <path d="M16 4v24" stroke="#070b12" stroke-width="5.2" stroke-linecap="round"/>
        <path d="M8 11h16" stroke="#070b12" stroke-width="5.2" stroke-linecap="round"/>
        <circle cx="16" cy="11" r="6.8" fill="none" stroke="#070b12" stroke-width="3.6"/>
        <circle cx="16" cy="11" r="6.8" fill="none" stroke="#f2c94c" stroke-width="1.8"/>
        <path d="M16 4.8v22.4M8.8 11h14.4" stroke="#fef08a" stroke-width="2.4" stroke-linecap="round"/>
        <circle cx="16" cy="11" r="2.2" fill="#ffffff" stroke="#070b12" stroke-width="1"/>
      </svg>`,
      16, 16, "crosshair"
    ),

    // 10. Siege Demolition Hammer / War-Axe (Destructible Obstacles!)
    siege: makeCursor(
      `<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 32 32">
        <path d="M14 14l13 13" stroke="#070b12" stroke-width="5.6" stroke-linecap="round"/>
        <path d="M14 14l13 13" stroke="#b45309" stroke-width="2.8" stroke-linecap="round"/>
        <path d="M7 4l12 6-3.5 5.5-5.5 3.5L4 7 7 4z" fill="#94a3b8" stroke="#070b12" stroke-width="2" stroke-linejoin="round"/>
        <path d="M7.5 5.2l9.8 5-2 3.2-3.2 2-5-9.8z" fill="#e2e8f0"/>
        <path d="M21 5l2.5 2.5M24 10h3M18 3v3" stroke="#fde047" stroke-width="2" stroke-linecap="round"/>
        <path d="M6 17l-2.5 2.5M4 12H1.5" stroke="#f59e0b" stroke-width="1.8" stroke-linecap="round"/>
      </svg>`,
      8, 8, "crosshair"
    ),

    // 11. Tactical Tool (Smoke / Fire Flask / Ward Talisman)
    tool: makeCursor(
      `<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 32 32">
        <circle cx="15" cy="18.5" r="8.5" fill="#1e293b" stroke="#070b12" stroke-width="2.6"/>
        <circle cx="15" cy="18.5" r="6.8" fill="#f59e0b" stroke="#070b12" stroke-width="1.2"/>
        <rect x="12.5" y="7.8" width="5" height="3.2" rx="1" fill="#cbd5e1" stroke="#070b12" stroke-width="1.4"/>
        <path d="M15 7.8c0-2.5 2-3.8 4.6-3.8" fill="none" stroke="#070b12" stroke-width="3.2" stroke-linecap="round"/>
        <path d="M15 7.8c0-2.5 2-3.8 4.6-3.8" fill="none" stroke="#fde047" stroke-width="1.6" stroke-linecap="round"/>
        <polygon points="22.5,2 23.8,4.6 26.6,5.2 24.4,7 24.8,9.8 22.5,8.3 20.2,9.8 20.6,7 18.4,5.2 21.2,4.6" fill="#fde047" stroke="#070b12" stroke-width="1"/>
      </svg>`,
      16, 16, "crosshair"
    ),

    // 12. Walk (Reachable Move Tile)
    walk: makeCursor(
      `<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 32 32">
        <g fill="#10b981" stroke="#070b12" stroke-width="2" stroke-linejoin="round">
          <ellipse cx="10.5" cy="11.5" rx="3.4" ry="5.5" transform="rotate(-14 10.5 11.5)"/>
          <ellipse cx="11.8" cy="19.5" rx="2.7" ry="3.1" transform="rotate(-10 11.8 19.5)"/>
          <ellipse cx="21" cy="15.5" rx="3.4" ry="5.5" transform="rotate(14 21 15.5)"/>
          <ellipse cx="19.6" cy="23.5" rx="2.7" ry="3.1" transform="rotate(10 19.6 23.5)"/>
        </g>
        <path d="M15.5 3.2l3.2 3.8h-2v3h-2.4V7h-2l3.2-3.8z" fill="#fde047" stroke="#070b12" stroke-width="1.2" stroke-linejoin="round"/>
      </svg>`,
      16, 16, "pointer"
    ),

    // 13. Backtrack (Split-Move MV Refund Tile)
    backtrack: makeCursor(
      `<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 32 32">
        <g fill="#38bdf8" stroke="#070b12" stroke-width="2" stroke-linejoin="round">
          <ellipse cx="10.5" cy="13.5" rx="3.2" ry="5.1" transform="rotate(-12 10.5 13.5)"/>
          <ellipse cx="21" cy="17.5" rx="3.2" ry="5.1" transform="rotate(12 21 17.5)"/>
        </g>
        <path d="M9 7h8a5 5 0 0 1 0 10h-2" fill="none" stroke="#070b12" stroke-width="4.4" stroke-linecap="round"/>
        <path d="M9 7h8a5 5 0 0 1 0 10h-2" fill="none" stroke="#fde047" stroke-width="2.2" stroke-linecap="round"/>
        <path d="M12.5 3.5L8 7l4.5 3.5" fill="none" stroke="#070b12" stroke-width="4.2" stroke-linecap="round" stroke-linejoin="round"/>
        <path d="M12.5 3.5L8 7l4.5 3.5" fill="none" stroke="#fde047" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>
      </svg>`,
      16, 16, "pointer"
    ),

    // 14. Heal / Potion / Support Buff
    heal: makeCursor(
      `<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 32 32">
        <circle cx="16" cy="16" r="11.5" fill="rgba(7,11,18,0.88)" stroke="#070b12" stroke-width="3"/>
        <circle cx="16" cy="16" r="10.5" fill="rgba(7,11,18,0.85)" stroke="#34d399" stroke-width="1.8"/>
        <path d="M16 8.5v15M8.5 16h15" stroke="#070b12" stroke-width="5.2" stroke-linecap="round"/>
        <path d="M16 8.5v15M8.5 16h15" stroke="#6ee7b7" stroke-width="3.2" stroke-linecap="round"/>
      </svg>`,
      16, 16, "pointer"
    ),

    // 15. CTB Near-Tie Swap / Intercept
    swap: makeCursor(
      `<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 32 32">
        <circle cx="16" cy="16" r="11.5" fill="rgba(7,11,18,0.88)" stroke="#34d399" stroke-width="2"/>
        <path d="M9.5 13h13l-3.2-3.2M22.5 19h-13l3.2 3.2" fill="none" stroke="#070b12" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/>
        <path d="M9.5 13h13l-3.2-3.2M22.5 19h-13l3.2 3.2" fill="none" stroke="#fde047" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>
      </svg>`,
      16, 16, "pointer"
    ),

    // 16 & 17. Camera Pan Cursors
    grab: "grab",
    grabbing: "grabbing",
  };

  // Safe alias for legacy callers
  cursors.attack = cursors.sword;
  return cursors;
})();

function resolveV9CursorKey(ctx = {}) {
  if (ctx.isDraggingCam) return "grabbing";
  if (ctx.isWalkingAnim) return "walk";

  const inferWeapon = (unit, action) => {
    if (action && action.weaponCursor && SVG_CURSORS_V9[action.weaponCursor]) return action.weaponCursor;
    if (unit && unit.weaponCursor && SVG_CURSORS_V9[unit.weaponCursor]) return unit.weaponCursor;
    const ck = String(unit?.classKey || unit?.id || "");
    if (ck.includes("crossbow") || ck === "kyle") return "crossbow";
    if (ck.includes("archer") || ck.includes("ranger") || ck.includes("sniper")) return "bow";
    if (ck.includes("lancer") || ck.includes("spear")) return "spear";
    if (ck.includes("assassin") || ck.includes("scout") || ck.includes("dagger")) return "dagger";
    if (ck.includes("pyro") || ck.includes("fire")) return "staff_fire";
    if (ck.includes("priest") || ck.includes("holy")) return "staff_holy";
    if (ck.includes("mystic") || ck.includes("ally") || ck.includes("mage") || ck.includes("hexer")) return "staff_ice";
    if (ck.includes("shield") || ck.includes("vanguard") || ck.includes("guard") || ck.includes("sapper")) return "mace";
    return "sword";
  };

  if (ctx.flow === "intercept" && ctx.isInterceptAlly) return "swap";

  if (ctx.flow === "player" && ctx.activeUnit && ctx.activeUnit.team === "ally") {
    if (ctx.uiMode === "target" && ctx.selectedAction && ctx.isValidTarget) {
      const act = ctx.selectedAction;
      if (ctx.hoveredObstacle && !ctx.hoveredObstacle.destroyed) return "siege";
      if (act.type === "tool" || act.itemCategory === "tool") return "tool";
      if (act.type === "heal" || act.type === "buff" || act.type === "aegis" || act.type === "item" || act.itemCategory === "potion") {
        return "heal";
      }
      return inferWeapon(ctx.activeUnit, act);
    }

    if (ctx.uiMode === "move" || ctx.uiMode === "menu") {
      if (ctx.isDirectAttackObstacle || (ctx.hoveredObstacle && !ctx.hoveredObstacle.destroyed && ctx.canHitHoveredObstacle)) {
        return "siege";
      }
      if (ctx.isDirectAttackEnemy) {
        const basic = ctx.activeUnit.skills ? ctx.activeUnit.skills[0] : null;
        return inferWeapon(ctx.activeUnit, basic);
      }
      if (ctx.isSwappableAlly) return "swap";
      if (ctx.isBacktrackTile) return "backtrack";
      if (ctx.isReachableTile) return "walk";
    }
  }

  return "grab";
}

function createV9UIController(options = {}) {
  const g = typeof window !== "undefined" ? window : globalThis;
  const doc = options.document || (typeof document !== "undefined" ? document : null);

  const clampNum = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const escHtml = (val) =>
    String(val ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");

  const FALLBACK_AFFINITIES = {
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

  const FALLBACK_ARMOR = {
    plate:   { key: "plate",   label: "중갑", color: "#94a3b8", resist: { blunt: 0.88, slash: 0.68, pierce: 0.74, arcane: 1.22, hex: 1.18, stigma: 1.12, illusion: 1.05, dominion: 1.00, emotion: 1.00 } },
    leather: { key: "leather", label: "가죽", color: "#d97706", resist: { blunt: 0.92, slash: 0.96, pierce: 1.08, arcane: 1.00, hex: 1.04, stigma: 1.00, illusion: 1.00, dominion: 1.00, emotion: 1.00 } },
    cloth:   { key: "cloth",   label: "천갑", color: "#34d399", resist: { blunt: 0.95, slash: 1.22, pierce: 1.15, arcane: 0.92, hex: 0.94, stigma: 0.98, illusion: 0.96, dominion: 0.98, emotion: 0.96 } },
    robe:    { key: "robe",    label: "로브", color: "#818cf8", resist: { blunt: 1.15, slash: 1.28, pierce: 1.22, arcane: 0.68, hex: 0.72, stigma: 0.88, illusion: 0.82, dominion: 0.84, emotion: 0.85 } },
  };

  const getDefs = () => {
    const d = options.defs || {};
    return {
      AFFINITY_DEFS: d.AFFINITY_DEFS || g.AFFINITY_DEFS || FALLBACK_AFFINITIES,
      ARMOR_DEFS:    d.ARMOR_DEFS    || g.ARMOR_DEFS    || FALLBACK_ARMOR,
      CLASS_DEFS:    d.CLASS_DEFS    || g.CLASS_DEFS    || {},
      TRAIT_DEFS:    d.TRAIT_DEFS    || g.TRAIT_DEFS    || {},
      EQUIP_DEFS:    d.EQUIP_DEFS    || g.EQUIP_DEFS    || {},
      POTION_ITEMS:  d.POTION_ITEMS  || g.POTION_ITEMS  || [],
      TOOL_ITEMS:    d.TOOL_ITEMS    || g.TOOL_ITEMS    || [],
      STATUS_ICONS:  d.STATUS_ICONS  || g.PACK_STATUS_ICONS || {},
      SKILL_ICONS:   d.SKILL_ICONS   || g.PACK_SKILL_ICONS  || {},
    };
  };

  const getEl = (id) => (doc ? doc.getElementById(id) : null);

  // Bind every v9 DOM element by ID (100% matched to src/template.html)
  const dom = {
    stageWrapper:        getEl("stage-wrapper"),
    canvas:              getEl("battle-canvas"),
    hudTurn:             getEl("hud-turn"),
    hudPhaseDot:         getEl("hud-phase-dot"),
    hudCounts:           getEl("hud-counts"),
    hudMarchPip:         getEl("hud-march-pip"),
    ctbTimelineShell:    getEl("ctb-timeline-shell"),
    ctbStrip:            getEl("ctb-strip"),
    btnSettings:         getEl("btn-settings"),
    settingsPopover:     getEl("settings-popover"),

    interceptBar:        getEl("intercept-bar"),
    interceptEnemyLabel: getEl("intercept-enemy-label"),
    interceptActions:    getEl("intercept-actions"),
    btnInterceptPass:    getEl("btn-intercept-pass"),

    unitHoverTag:        getEl("unit-hover-tag"),
    hoverTagAccent:      getEl("hover-tag-accent"),
    hoverTagBadge:       getEl("hover-tag-badge"),
    hoverTagPrimary:     getEl("hover-tag-primary"),
    hoverTagMeta:        getEl("hover-tag-meta"),
    hoverTagHpTrack:     getEl("hover-tag-hp-track"),
    hoverTagHpFill:      getEl("hover-tag-hp-fill"),

    bottomUnitHud:       getEl("bottom-unit-hud"),
    respawnStatusStrip:  getEl("respawn-status-strip"),
    activeActorChip:     getEl("active-actor-chip"),
    actorChipPortrait:   getEl("actor-chip-portrait"),
    actorChipTeamPip:    getEl("actor-chip-team-pip"),
    actorChipName:       getEl("actor-chip-name"),
    actorChipCondDot:    getEl("actor-chip-cond-dot"),
    actorChipGuardPip:   getEl("actor-chip-guard-pip"),
    actorChipSub:        getEl("actor-chip-sub"),
    btnOpenDetailModal:  getEl("btn-open-detail-modal"),
    actorChipHpText:     getEl("actor-chip-hp-text"),
    actorChipHp:         getEl("actor-chip-hp"),
    actorChipMvText:     getEl("actor-chip-mv-text"),
    actorChipMv:         getEl("actor-chip-mv"),
    actorChipApText:     getEl("actor-chip-ap-text"),
    actorChipAp:         getEl("actor-chip-ap"),
    actorChipSpWrap:     getEl("actor-chip-sp-wrap"),
    actorChipSpText:     getEl("actor-chip-sp-text"),
    actorChipSp:         getEl("actor-chip-sp"),

    hexRadialMenu:       getEl("hex-radial-menu"),
    hexWheelRotor:       getEl("hex-wheel-rotor"),
    hexPetalsLayer:      getEl("hex-petals-layer"),
    hexCenterHub:        getEl("hex-center-hub"),
    hexHubIcon:          getEl("hex-hub-icon"),
    hexHubLabel:         getEl("hex-hub-label"),

    hexSkillTooltip:     getEl("hex-skill-tooltip"),
    hexTipIcon:          getEl("hex-tip-icon"),
    hexTipName:          getEl("hex-tip-name"),
    hexTipDesc:          getEl("hex-tip-desc"),
    hexTipTags:          getEl("hex-tip-tags"),
    hexTipCost:          getEl("hex-tip-cost"),

    deployRoster:        getEl("deploy-roster"),
    deployTray:          getEl("deploy-tray"),
    startBattleLabel:    getEl("start-battle-label"),

    forecastCard:        getEl("forecast-card"),
    fcTargetName:        getEl("fc-target-name"),
    fcTargetArmor:       getEl("fc-target-armor"),
    fcSkillIcon:         getEl("fc-skill-icon"),
    fcSkillName:         getEl("fc-skill-name"),
    fcAffinityBadge:     getEl("fc-affinity-badge"),
    fcKillBadge:         getEl("fc-kill-badge"),
    fcHpWrap:            getEl("fc-hp-wrap"),
    fcHpCurrent:         getEl("fc-hp-current"),
    fcHpAfter:           getEl("fc-hp-after"),
    fcMods:              getEl("fc-mods"),
    fcConfirmRow:        getEl("fc-confirm-row"),
    btnFcCancel:         getEl("btn-fc-cancel"),
    btnFcConfirm:        getEl("btn-fc-confirm"),

    minimapShell:        getEl("minimap-shell"),
    minimapSquadPips:    getEl("minimap-squad-pips"),
    minimapAlertCount:   getEl("minimap-alert-count"),

    unitDetailModal:     getEl("unit-detail-modal"),
    detailTeamAccent:    getEl("detail-team-accent"),
    detailPortrait:      getEl("detail-portrait"),
    detailTierBadge:     getEl("detail-tier-badge"),
    detailModalName:     getEl("detail-modal-name"),
    detailSubtitle:      getEl("detail-subtitle"),
    btnDetailClose:      getEl("btn-detail-close"),
    detailArmorBadge:    getEl("detail-armor-badge"),
    detailConditionBadge:getEl("detail-condition-badge"),
    detailRespawnBadge:  getEl("detail-respawn-badge"),
    detailResources:     getEl("detail-resources"),
    detailStatsGrid:     getEl("detail-stats-grid"),
    detailCoeffList:     getEl("detail-coeff-list"),
    detailEquipGrid:     getEl("detail-equip-grid"),
    detailTraitsList:    getEl("detail-traits-list"),
    detailStatusesList:  getEl("detail-statuses-list"),
    detailAffinityGrid:  getEl("detail-affinity-grid"),
  };

  // Internal UI state
  const state = {
    hexOpen: false,
    hexRing: "root", // "root" | "skills" | "tools" | "potions"
    lastHexPosKey: "",
    tooltipTimer: null,
    tooltipGraceTimer: null,
    tooltipVisible: false,
    tooltipAnchor: null,
    detailUnitId: null,
    hudUnitId: null,
    ctbObserver: null,
    lastCursorMode: "",
    supportsDisplayTransition: undefined,
  };

  const TOOLTIP_DELAY_MS = 250;
  const TOOLTIP_GRACE_MS = 140;

  const playSfx = (kind, ...args) => {
    if (typeof options.playSfx === "function") options.playSfx(kind, ...args);
  };
  const doHaptic = (ms = 8) => {
    if (typeof options.haptic === "function") options.haptic(ms);
  };

  const getPortraitSrc = (unit) => {
    if (!unit) return "";
    if (typeof options.getPortraitSrc === "function") return options.getPortraitSrc(unit) || "";
    const payload = g.__ASSET_PAYLOAD__ || g.ASSETS;
    if (payload?.portraits && unit.portraitKey && payload.portraits[unit.portraitKey]) {
      return payload.portraits[unit.portraitKey];
    }
    if (unit.portraitSrc) return unit.portraitSrc;
    return "";
  };

  const getSkillIconSrc = (skill) => {
    if (!skill) return "";
    if (typeof options.getSkillIconSrc === "function") return options.getSkillIconSrc(skill) || "";
    const { SKILL_ICONS } = getDefs();
    return SKILL_ICONS[skill.id] || skill.iconSrc || "";
  };

  const getSkillIconHtml = (skill, fallbackSvg) => {
    const src = getSkillIconSrc(skill);
    if (src) {
      return `<img class="skill-icon-img" src="${escHtml(src)}" alt="" fetchpriority="low" decoding="async" />`;
    }
    return fallbackSvg;
  };

  const getRootPetalIconSvg = (kind) => {
    if (kind === "attack") return `<svg class="w-3.5 h-3.5 shrink-0" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M15 3l2 2-9.5 9.5L4 16l1.5-3.5L15 3z"/></svg>`;
    if (kind === "skills") return `<svg class="w-3.5 h-3.5 shrink-0" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M10 2l2.2 5.8L18 10l-5.8 2.2L10 18l-2.2-5.8L2 10l5.8-2.2z"/></svg>`;
    if (kind === "tools")  return `<svg class="w-3.5 h-3.5 shrink-0" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.9" aria-hidden="true"><circle cx="10" cy="11.5" r="5"/><path d="M10 6.5V3.5M10 3.5l2.5-1.5"/></svg>`;
    if (kind === "wait")   return `<svg class="w-3.5 h-3.5 shrink-0" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.9" aria-hidden="true"><path d="M10 3l3 3-3 3M10 17l-3-3 3-3M3 10l3-3v6zM17 10l-3-3v6z"/></svg>`;
    if (kind === "guard")  return `<svg class="w-3.5 h-3.5 shrink-0" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.9" aria-hidden="true"><path d="M10 2.5L16.5 5v4.8c0 3.8-2.7 6.8-6.5 7.9-3.8-1.1-6.5-4.1-6.5-7.9V5L10 2.5z"/></svg>`;
    return `<svg class="w-3.5 h-3.5 shrink-0" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.9" aria-hidden="true"><path d="M8 3h4v3l3 4.5a4 4 0 0 1-3.3 6.2H8.3A4 4 0 0 1 5 10.5L8 6V3z"/></svg>`;
  };

  const getToolIconSvg = (tool) => {
    if (tool?.createSmoke) return `<svg class="w-3.5 h-3.5 shrink-0" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M5.5 14a3.5 3.5 0 0 1 .4-7 4.5 4.5 0 0 1 8.4 1.2A3 3 0 0 1 15 14H5.5z"/></svg>`;
    if (tool?.applyBurn)   return `<svg class="w-3.5 h-3.5 shrink-0" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.9" aria-hidden="true"><path d="M10.5 2.5c2 2.5 4.5 4.5 4.5 8a5 5 0 1 1-10 0c0-2.1 1.1-3.9 2.3-5.2.3 1.5 1.2 2.2 1.8 2.2.2-2.2 1-3.8 1.4-5z"/></svg>`;
    return `<svg class="w-3.5 h-3.5 shrink-0" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><rect x="6" y="2.5" width="8" height="15" rx="1"/><path d="M10 5.5v9M7.5 9h5"/></svg>`;
  };

  const getSkillShapeSvg = (sk) => {
    if (!sk) return getRootPetalIconSvg("skills");
    if (sk.aoe === "line4") return `<svg class="w-3.5 h-3.5 shrink-0" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true"><rect x="1" y="6.5" width="3" height="3"/><rect x="5" y="6.5" width="3" height="3"/><rect x="9" y="6.5" width="3" height="3"/><rect x="13" y="6.5" width="2.5" height="3"/></svg>`;
    if (sk.aoe === "cross") return `<svg class="w-3.5 h-3.5 shrink-0" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true"><rect x="6.5" y="1.5" width="3" height="3"/><rect x="6.5" y="6.5" width="3" height="3"/><rect x="6.5" y="11.5" width="3" height="3"/><rect x="1.5" y="6.5" width="3" height="3"/><rect x="11.5" y="6.5" width="3" height="3"/></svg>`;
    if (sk.aoe === "box3")  return `<svg class="w-3.5 h-3.5 shrink-0" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true"><rect x="2" y="2" width="3.3" height="3.3"/><rect x="6.3" y="2" width="3.3" height="3.3"/><rect x="10.6" y="2" width="3.3" height="3.3"/><rect x="2" y="6.3" width="3.3" height="3.3"/><rect x="6.3" y="6.3" width="3.3" height="3.3"/><rect x="10.6" y="6.3" width="3.3" height="3.3"/><rect x="2" y="10.6" width="3.3" height="3.3"/><rect x="6.3" y="10.6" width="3.3" height="3.3"/><rect x="10.6" y="10.6" width="3.3" height="3.3"/></svg>`;
    if (sk.aoe === "radius2" || sk.aoe === "radius3") return `<svg class="w-3.5 h-3.5 shrink-0" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><circle cx="8" cy="8" r="5.5"/><circle cx="8" cy="8" r="2" fill="currentColor"/></svg>`;
    if (sk.type === "heal" || sk.type === "item") return `<svg class="w-3.5 h-3.5 shrink-0" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true"><rect x="6.5" y="2.5" width="3" height="11"/><rect x="2.5" y="6.5" width="11" height="3"/></svg>`;
    return `<svg class="w-3.5 h-3.5 shrink-0" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true"><polygon points="8,2.5 13.5,8 8,13.5 2.5,8"/></svg>`;
  };

  // ---- Dynamic Cursor Helper ----
  function applyCanvasCursor(canvasEl, mode) {
    const targetCanvas = canvasEl || dom.canvas;
    if (!targetCanvas) return;
    if (state.lastCursorMode === mode) return;
    state.lastCursorMode = mode;
    targetCanvas.dataset.cursorMode = mode;
    targetCanvas.style.cursor = SVG_CURSORS_V9[mode] || "grab";
  }

  // ---- 250ms Delayed Action Tooltip (#hex-skill-tooltip) ----
  function buildActionTooltipData(action, unit) {
    const { AFFINITY_DEFS } = getDefs();
    const aff = action?.affinity ? AFFINITY_DEFS[action.affinity] : null;

    // 1. Concise 1-line description (prefer explicit action.desc)
    let desc = action?.desc ? String(action.desc).trim() : "";
    if (!desc && action) {
      if (action.id === "__guard_stance__") {
        desc = "남은 AP로 방어·회피·반격 태세를 갖추고 턴 종료";
      } else if (action.createSmoke) {
        desc = "3×3 영역에 연막을 전개해 원거리 명중 저하";
      } else if (action.applyBurn) {
        desc = "화염 투척으로 파갑과 지속 화상 피해 부여";
      } else if (action.healHp) {
        desc = "대상 아군의 체력과 컨디션을 즉시 회복";
      } else if (action.applyRegen) {
        desc = "대상 아군에게 지속 체력 재생 효과 부여";
      } else if (action.mvGain) {
        desc = "아군 기동력과 컨디션 회복 · 둔화/우울 해제";
      } else if (action.spGainTarget) {
        desc = "아군 성흔 SP 충전 · 정신 이상 해제 및 냉정";
      } else if (action.reviveReduce || action.respawnReduce) {
        desc = "쓰러진 아군 복귀 대기 턴 단축 및 치유";
      } else if (action.type === "heal") {
        desc = "아군 체력 회복 및 전투 태세 정비";
      } else if (action.type === "buff" || action.type === "aegis") {
        desc = "아군 진형 방어 태세 강화 및 사기 고양";
      } else if (action.isUltimate) {
        desc = "성흔 해방 초필살기로 강력한 전술 일격";
      } else if (action.aoe === "line4") {
        desc = "직선 관통 공격으로 전열과 후열 동시 타격";
      } else if (action.aoe === "box3" || action.aoe === "cross" || action.aoe === "radius2" || action.aoe === "radius3") {
        desc = "지정 범위 내 다수 목표를 동시에 제압";
      } else {
        desc = "단일 목표를 겨냥한 정밀 전술 공격";
      }
    }

    // 2. Max 3 tactical tags: 1 Affinity badge + max 2 key property badges
    const tags = [];
    const pushTag = (label, color, isAff = false) => {
      if (!label || tags.length >= 3) return;
      if (tags.some((t) => t.label === label)) return;
      tags.push({ label, color: color || "#94a3b8", isAff });
    };

    if (Array.isArray(action?.tags) && action.tags.length > 0) {
      action.tags.slice(0, 3).forEach((raw, idx) => {
        if (typeof raw === "string") {
          const isAffMatch = aff && raw === aff.label;
          pushTag(raw, isAffMatch ? aff.color : (idx === 0 && aff ? aff.color : null), isAffMatch);
        } else if (raw && raw.label) {
          pushTag(raw.label, raw.color || (aff && raw.label === aff.label ? aff.color : null), Boolean(raw.isAff));
        }
      });
    } else if (action) {
      if (aff) pushTag(aff.label, aff.color, true);
      if ((action.structDmgMult && action.structDmgMult > 1.1) || action.siegeBonus) pushTag("구조물 특효", "#f59e0b");
      if (action.applyArmorBreak) pushTag("파갑", "#fbbf24");
      if (action.knockback) pushTag("넉백", "#38bdf8");
      if (action.createSmoke) pushTag("연막", "#94a3b8");
      if (action.applyBurn) pushTag("화상", "#fb923c");
      if (action.applySlow) pushTag("둔화", "#67e8f9");
      if (action.applyGuard) pushTag("철벽", "#38bdf8");
      if (action.applyRegen) pushTag("재생", "#34d399");
      if (action.applyIllusion) pushTag("환각", "#e879f9");
      if (action.applyFear || action.applyGloom) pushTag("위압", "#c084fc");
      if (action.reviveReduce || action.respawnReduce) pushTag("복귀 -1T", "#fde047");
      if (action.hits && action.hits >= 2) pushTag(`${action.hits}연격`, "#fb7185");
      if (action.aoe && action.aoe !== "single" && action.aoe !== "heal") pushTag("범위", "#38bdf8");
    }

    // 3. Compact Cost & Range micro-line
    const costParts = [];
    if (action?.id === "__guard_stance__") {
      const spendAp = unit ? clampNum(unit.ap || 0, 0, 24) : 24;
      costParts.push(spendAp >= 12 ? `AP ${spendAp}` : "AP 12+");
      costParts.push("자신 · 턴 종료");
    } else if (action) {
      if (typeof action.apCost === "number") costParts.push(`AP ${action.apCost}`);
      if (action.spCost && action.spCost > 0) costParts.push(`SP ${action.spCost}`);
      if (typeof action.minRange === "number" && typeof action.maxRange === "number") {
        costParts.push(
          action.minRange === 0 && action.maxRange === 0
            ? "사거리 자신"
            : action.minRange === action.maxRange
              ? `사거리 ${action.maxRange}`
              : `사거리 ${action.minRange}~${action.maxRange}`
        );
      }
    }

    const iconHtml = action?.tooltipIconHtml
      || (action?.id === "__guard_stance__"
        ? getRootPetalIconSvg("guard")
        : action?.itemCategory === "tool"
          ? getToolIconSvg(action)
          : action?.itemCategory === "potion"
            ? getRootPetalIconSvg("potions")
            : getSkillIconHtml(action, getSkillShapeSvg(action)));

    return {
      name: action?.name || "",
      desc,
      tags: tags.slice(0, 3),
      costText: costParts.join(" · "),
      iconHtml,
      accent: action?.isUltimate ? "#f2c94c" : (aff?.color || action?.tooltipAccent || "#38bdf8"),
    };
  }

  function positionSkillTooltip(anchorEl) {
    const tip = dom.hexSkillTooltip;
    if (!tip || !anchorEl || typeof window === "undefined") return;
    const ar = anchorEl.getBoundingClientRect();
    const tw = tip.offsetWidth || 236;
    const th = tip.offsetHeight || 86;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const pad = 10;
    const gap = 10;

    // Prefer right of petal, else left of petal, else above, else below (smart viewport clamp!)
    let left = ar.right + gap;
    let top = ar.top + ar.height / 2 - th / 2;
    let origin = "left center";

    if (left + tw > vw - pad) {
      if (ar.left - gap - tw >= pad) {
        left = ar.left - gap - tw;
        origin = "right center";
      } else {
        left = clampNum(ar.left + ar.width / 2 - tw / 2, pad, vw - tw - pad);
        if (ar.top - gap - th >= pad) {
          top = ar.top - gap - th;
          origin = "center bottom";
        } else {
          top = Math.min(vh - th - pad, ar.bottom + gap);
          origin = "center top";
        }
      }
    }

    left = clampNum(left, pad, Math.max(pad, vw - tw - pad));
    top = clampNum(top, pad, Math.max(pad, vh - th - pad));

    tip.style.setProperty("--tip-origin", origin);
    tip.style.left = `${Math.round(left)}px`;
    tip.style.top = `${Math.round(top)}px`;
  }

  function showSkillTooltipNow(anchorEl, action, unit, instant = false) {
    const tip = dom.hexSkillTooltip;
    if (!tip || !anchorEl || !action) return;
    const data = buildActionTooltipData(action, unit);

    if (dom.hexTipIcon) {
      dom.hexTipIcon.innerHTML = data.iconHtml;
      dom.hexTipIcon.style.color = data.accent;
    }
    if (dom.hexTipName) {
      dom.hexTipName.textContent = data.name;
      dom.hexTipName.style.color = action.isUltimate ? "#fde047" : "#ffffff";
    }
    if (dom.hexTipDesc) {
      dom.hexTipDesc.textContent = data.desc;
    }
    if (dom.hexTipTags) {
      dom.hexTipTags.innerHTML = data.tags.map((t) => {
        const border = t.isAff ? `${t.color}b3` : "rgba(148, 163, 184, 0.45)";
        const bg = t.isAff ? "rgba(15, 23, 42, 0.92)" : "rgba(8, 13, 22, 0.85)";
        const col = t.color || "#cbd5e1";
        return `<span class="px-1.5 py-0.5 text-[10px] font-bold border leading-none whitespace-nowrap" style="border-color:${escHtml(border)};background:${bg};color:${escHtml(col)}">${escHtml(t.label)}</span>`;
      }).join("");
      dom.hexTipTags.classList.toggle("hidden", data.tags.length === 0);
    }
    if (dom.hexTipCost) {
      dom.hexTipCost.textContent = data.costText;
      dom.hexTipCost.classList.toggle("hidden", !data.costText);
    }

    tip.dataset.instant = instant ? "true" : "false";
    tip.classList.remove("hex-tip-hidden");
    state.tooltipVisible = true;
    state.tooltipAnchor = anchorEl;
    positionSkillTooltip(anchorEl);
  }

  function scheduleSkillTooltip(anchorEl, action, unit) {
    if (!dom.hexSkillTooltip || !anchorEl || !action) return;
    if (state.tooltipTimer) { clearTimeout(state.tooltipTimer); state.tooltipTimer = null; }
    if (state.tooltipGraceTimer) { clearTimeout(state.tooltipGraceTimer); state.tooltipGraceTimer = null; }

    // Emil Design-Eng tooltip rule: 250ms initial delay, instant swap when gliding between adjacent petals
    if (state.tooltipVisible) {
      showSkillTooltipNow(anchorEl, action, unit, true);
      return;
    }
    state.tooltipTimer = setTimeout(() => {
      state.tooltipTimer = null;
      if (!state.hexOpen) return;
      showSkillTooltipNow(anchorEl, action, unit, false);
    }, TOOLTIP_DELAY_MS);
  }

  function hideSkillTooltip(immediate = true) {
    if (state.tooltipTimer) { clearTimeout(state.tooltipTimer); state.tooltipTimer = null; }
    if (state.tooltipGraceTimer) { clearTimeout(state.tooltipGraceTimer); state.tooltipGraceTimer = null; }
    const doHide = () => {
      state.tooltipVisible = false;
      state.tooltipAnchor = null;
      if (dom.hexSkillTooltip) {
        dom.hexSkillTooltip.dataset.instant = "false";
        dom.hexSkillTooltip.classList.add("hex-tip-hidden");
      }
    };
    if (immediate) {
      doHide();
    } else {
      state.tooltipGraceTimer = setTimeout(doHide, TOOLTIP_GRACE_MS);
    }
  }

  // ---- Minimal Floating Unit / Obstacle Hover Nameplate (#unit-hover-tag) ----
  function hideHoverTag() {
    if (dom.unitHoverTag) dom.unitHoverTag.classList.add("hover-tag-hidden");
  }

  function updateHoverTag(target, screenX, screenY) {
    const el = dom.unitHoverTag;
    if (!el) return;
    if (!target || typeof screenX !== "number" || typeof screenY !== "number") {
      hideHoverTag();
      return;
    }

    const battle = typeof options.getState === "function" ? options.getState() : null;
    const { CLASS_DEFS } = getDefs();

    const isObstacle = Boolean(
      target.isObstacle
      || (!target.team && typeof target.maxHp === "number" && (target.kind || target.name))
    );

    if (isObstacle) {
      const hp = Math.max(0, Math.round(target.hp ?? 0));
      const maxHp = Math.max(1, Math.round(target.maxHp ?? 100));
      const pct = clampNum((hp / maxHp) * 100, 0, 100);
      if (dom.hoverTagAccent) dom.hoverTagAccent.style.backgroundColor = "#f59e0b";
      if (dom.hoverTagBadge) dom.hoverTagBadge.classList.add("hidden");
      if (dom.hoverTagPrimary) dom.hoverTagPrimary.textContent = target.name || "구조물";
      if (dom.hoverTagMeta) {
        dom.hoverTagMeta.textContent = `· HP ${hp}/${maxHp}`;
        dom.hoverTagMeta.classList.remove("hidden");
      }
      if (dom.hoverTagHpTrack && dom.hoverTagHpFill) {
        dom.hoverTagHpTrack.classList.remove("hidden");
        dom.hoverTagHpFill.style.width = `${pct.toFixed(1)}%`;
      }
    } else if (target.team === "ally") {
      // Ally hover: ONLY character name (e.g. 한설)
      if (dom.hoverTagAccent) dom.hoverTagAccent.style.backgroundColor = "#38bdf8";
      if (dom.hoverTagBadge) dom.hoverTagBadge.classList.add("hidden");
      if (dom.hoverTagPrimary) dom.hoverTagPrimary.textContent = target.name || "";
      if (dom.hoverTagMeta) {
        dom.hoverTagMeta.textContent = "";
        dom.hoverTagMeta.classList.add("hidden");
      }
      if (dom.hoverTagHpTrack) dom.hoverTagHpTrack.classList.add("hidden");
    } else {
      // Enemy hover: Name + Battalion/Squad + Class
      const sq = battle?.squads?.[target.squadId];
      const bat = battle?.battalions?.[target.battalionId];
      const accentColor = sq?.color || bat?.color || "#f43f5e";
      const clsLabel = target.classLabelKo || CLASS_DEFS[target.classKey]?.label || target.role || "";
      const unitGroup = target.squadNameKo || (bat?.shortName && sq?.shortName ? `${bat.shortName} ${sq.shortName}` : "")
        || sq?.name || target.battalionNameKo || bat?.name || "";
      const metaParts = [unitGroup, clsLabel].filter(Boolean);

      if (dom.hoverTagAccent) dom.hoverTagAccent.style.backgroundColor = accentColor;
      if (dom.hoverTagBadge) {
        const isLeader = Boolean(target.isBoss || target.commandTier === 1);
        dom.hoverTagBadge.classList.toggle("hidden", !isLeader);
      }
      if (dom.hoverTagPrimary) dom.hoverTagPrimary.textContent = target.name || "";
      if (dom.hoverTagMeta) {
        dom.hoverTagMeta.textContent = metaParts.length > 0 ? `· ${metaParts.join(" · ")}` : "";
        dom.hoverTagMeta.classList.toggle("hidden", metaParts.length === 0);
      }
      if (dom.hoverTagHpTrack) dom.hoverTagHpTrack.classList.add("hidden");
    }

    el.classList.remove("hover-tag-hidden");

    const vw = typeof window !== "undefined" ? window.innerWidth : 1280;
    const vh = typeof window !== "undefined" ? window.innerHeight : 800;
    const ew = el.offsetWidth || 160;
    const eh = el.offsetHeight || 28;
    const clampedX = clampNum(screenX, ew / 2 + 8, Math.max(ew / 2 + 8, vw - ew / 2 - 8));
    const clampedY = clampNum(screenY, eh + 10, Math.max(eh + 10, vh - 12));
    el.style.left = `${Math.round(clampedX)}px`;
    el.style.top = `${Math.round(clampedY)}px`;
  }

  // ---- Click-to-Open 6-Petal Hexagonal Radial Menu (#hex-radial-menu) ----
  function triggerHexWhirl(direction = "in") {
    if (!dom.hexWheelRotor) return;
    dom.hexWheelRotor.classList.remove("hex-whirl-in", "hex-whirl-back");
    void dom.hexWheelRotor.offsetWidth;
    dom.hexWheelRotor.classList.add(direction === "back" ? "hex-whirl-back" : "hex-whirl-in");
  }

  function clampHexCenter(cx, cy, halfW, halfH, viewW, viewH, edgePad = 8, topSafe = 86, bottomSafe = 96) {
    return {
      x: Math.round(clampNum(cx, halfW + edgePad, Math.max(halfW + edgePad, viewW - halfW - edgePad))),
      y: Math.round(clampNum(cy, halfH + topSafe, Math.max(halfH + topSafe, viewH - halfH - bottomSafe))),
    };
  }

  function positionHexMenu(explicitX, explicitY) {
    if (!dom.hexRadialMenu || !state.hexOpen || dom.hexRadialMenu.classList.contains("hex-hidden")) return;
    const view = typeof options.getView === "function"
      ? options.getView()
      : { w: typeof window !== "undefined" ? window.innerWidth : 1280, h: typeof window !== "undefined" ? window.innerHeight : 800, zoom: 1 };

    let sx = explicitX;
    let sy = explicitY;
    if (typeof sx !== "number" || typeof sy !== "number") {
      const u = typeof options.getActiveUnit === "function" ? options.getActiveUnit() : null;
      if (!u || !u.placed || typeof options.isoToScreen !== "function") return;
      const elev = typeof options.getElev === "function" ? options.getElev(u.gx, u.gy) : 0;
      const sc = options.isoToScreen(u.gx, u.gy, elev);
      sx = sc.x;
      sy = sc.y - 26 * (view.zoom || 1);
    }

    const isCompact = view.w <= 520 || view.h <= 500;
    const half = isCompact ? 108 : 122;
    const topSafe = isCompact ? 58 : 96;
    const bottomSafe = isCompact ? 90 : 104;
    const pos = typeof options.clampRadialMenuCenter === "function"
      ? options.clampRadialMenuCenter(sx, sy, half, half, view.w, view.h, 8, topSafe, bottomSafe)
      : clampHexCenter(sx, sy, half, half, view.w, view.h, 8, topSafe, bottomSafe);

    const key = `${pos.x},${pos.y},${isCompact ? 1 : 0}`;
    if (key !== state.lastHexPosKey) {
      state.lastHexPosKey = key;
      dom.hexRadialMenu.style.left = `${pos.x}px`;
      dom.hexRadialMenu.style.top = `${pos.y}px`;
    }
  }

  function bindActionTooltipHover(btn, actionObj, unit) {
    if (!btn || !actionObj) return;
    btn.addEventListener("pointerenter", (e) => {
      if (e.pointerType && e.pointerType !== "mouse") return;
      scheduleSkillTooltip(btn, actionObj, unit);
    });
    btn.addEventListener("pointerleave", (e) => {
      if (e.pointerType && e.pointerType !== "mouse") return;
      hideSkillTooltip(false);
    });
    btn.addEventListener("focus", () => {
      scheduleSkillTooltip(btn, actionObj, unit);
    });
    btn.addEventListener("blur", () => {
      hideSkillTooltip(true);
    });
  }

  function renderHexRadialMenu() {
    if (!dom.hexRadialMenu || !dom.hexPetalsLayer) return;
    const flow = typeof options.getFlow === "function" ? options.getFlow() : "player";
    const u = typeof options.getActiveUnit === "function" ? options.getActiveUnit() : null;
    const battle = typeof options.getState === "function" ? options.getState() : null;

    const visible = flow === "player" && state.hexOpen && Boolean(u && u.team === "ally" && u.placed && u.hp > 0);
    dom.hexRadialMenu.classList.toggle("hex-hidden", !visible);
    if (!visible) {
      hideSkillTooltip(true);
      return;
    }

    const { AFFINITY_DEFS, POTION_ITEMS, TOOL_ITEMS } = getDefs();
    const canUse = typeof options.canUseSkill === "function"
      ? options.canUseSkill
      : (unit, sk) => (unit.ap || 0) >= (sk.apCost || 0) && (unit.sp || 0) >= (sk.spCost || 0) && !(unit.usedSkillsThisTurn || []).includes(sk.id);
    const directTargets = typeof options.getDirectAttackTargets === "function" ? (options.getDirectAttackTargets() || []) : [];
    const ctRefund = typeof options.computeTurnEndCTRefund === "function"
      ? options.computeTurnEndCTRefund(u)
      : { ctBonus: 0 };

    dom.hexRadialMenu.dataset.ring = state.hexRing;
    dom.hexPetalsLayer.innerHTML = "";

    const view = typeof options.getView === "function"
      ? options.getView()
      : { w: typeof window !== "undefined" ? window.innerWidth : 1280, h: typeof window !== "undefined" ? window.innerHeight : 800 };
    const isCompact = view.w <= 520 || view.h <= 500;
    const boxSize = isCompact ? 202 : 232;
    const center = boxSize / 2;
    const rootRadius = isCompact ? 73 : 86;
    const subRadius = isCompact ? 75 : 88;

    if (state.hexRing === "root") {
      if (dom.hexHubIcon) dom.hexHubIcon.textContent = "✦";
      if (dom.hexHubLabel) dom.hexHubLabel.textContent = "닫기";
      if (dom.hexCenterHub) dom.hexCenterHub.setAttribute("aria-label", "메뉴 닫기");

      const basic = u.skills && u.skills[0] ? u.skills[0] : null;
      const canBasic = Boolean(basic && canUse(u, basic) && directTargets.length > 0);
      const ult = u.skills && u.skills.length > 1 ? u.skills.find((s) => s.isUltimate) || u.skills[u.skills.length - 1] : null;
      const ultReady = Boolean(ult && ult.isUltimate && canUse(u, ult));
      const hasAnyTool = TOOL_ITEMS.some((it) => (battle?.items?.[it.id] || 0) > 0 && (u.ap || 0) >= it.apCost);
      const hasAnyPotion = POTION_ITEMS.some((it) => (battle?.items?.[it.id] || 0) > 0 && (u.ap || 0) >= it.apCost);
      const guardAp = clampNum(u.ap || 0, 0, 24);
      const canGuard = (u.ap || 0) >= 12;

      const guardActionTip = {
        id: "__guard_stance__",
        name: "방어 / 경계",
        desc: "남은 AP로 방어·회피·반격 태세를 갖추고 턴 종료",
        tags: [
          { label: "방어 태세", color: "#38bdf8", isAff: true },
          { label: "회피 상승", color: "#34d399" },
          { label: "반격 강화", color: "#f2c94c" },
        ],
        tooltipAccent: "#38bdf8",
      };

      // Exact 6 symmetrical root petals (NO 정보 slot!):
      // 1. 공격 (-90°)  2. 기술 (-30°)  3. 도구 (30°)  4. 대기 (90°)  5. 방어/경계 (150°)  6. 물약 (-150°)
      const slots = [
        {
          id: "hex-btn-attack", angle: -90, label: "공격", sub: basic ? `${basic.apCost}AP` : "-",
          accent: "#f43f5e", icon: getSkillIconHtml(basic, getRootPetalIconSvg("attack")),
          disabled: !canBasic,
          tooltipAction: basic,
          onClick: () => {
            if (!canBasic) return;
            hideSkillTooltip(true);
            playSfx("tick", 720, 0.04, 0.05); doHaptic(10);
            if (typeof options.onSelectAction === "function") options.onSelectAction(basic);
          },
        },
        {
          id: "hex-btn-skills", angle: -30, label: ultReady ? "★기술" : "기술", sub: ultReady ? "초필살!" : `SP ${Math.round(u.sp || 0)}`,
          accent: ultReady ? "#f2c94c" : "#38bdf8", icon: getSkillIconHtml(ultReady ? ult : null, getRootPetalIconSvg("skills")),
          disabled: false, glow: ultReady,
          onClick: () => {
            hideSkillTooltip(true);
            playSfx("tick", 680, 0.04, 0.05); doHaptic(8);
            switchHexRing("skills");
          },
        },
        {
          id: "hex-btn-tools", angle: 30, label: "도구", sub: hasAnyTool ? "전술" : "없음",
          accent: "#f59e0b", icon: getRootPetalIconSvg("tools"),
          disabled: false,
          onClick: () => {
            hideSkillTooltip(true);
            playSfx("tick", 660, 0.04, 0.045); doHaptic(8);
            switchHexRing("tools");
          },
        },
        {
          id: "hex-btn-wait", angle: 90, label: "대기", sub: `+${ctRefund.ctBonus || 0}CT`,
          accent: "#94a3b8", icon: getRootPetalIconSvg("wait"),
          disabled: false,
          onEnter: () => { if (typeof options.onPreviewWaitCT === "function") options.onPreviewWaitCT(true); },
          onLeave: () => { if (typeof options.onPreviewWaitCT === "function") options.onPreviewWaitCT(false); },
          onClick: () => {
            hideSkillTooltip(true);
            playSfx("tick", 560, 0.04, 0.045); doHaptic(8);
            if (typeof options.onWaitFacing === "function") options.onWaitFacing();
          },
        },
        {
          id: "hex-btn-guard", angle: 150, label: "방어/경계", sub: canGuard ? `${guardAp}AP` : "AP부족",
          accent: "#38bdf8", icon: getRootPetalIconSvg("guard"),
          disabled: !canGuard,
          tooltipAction: guardActionTip,
          onClick: () => {
            if (!canGuard) return;
            hideSkillTooltip(true);
            playSfx("tick", 620, 0.045, 0.05); doHaptic(10);
            if (typeof options.onGuardStance === "function") options.onGuardStance();
          },
        },
        {
          id: "hex-btn-potions", angle: -150, label: "물약", sub: hasAnyPotion ? "회복" : "없음",
          accent: "#10b981", icon: getRootPetalIconSvg("potions"),
          disabled: false,
          onClick: () => {
            hideSkillTooltip(true);
            playSfx("tick", 660, 0.04, 0.045); doHaptic(8);
            switchHexRing("potions");
          },
        },
      ];

      for (const s of slots) {
        const rad = (s.angle * Math.PI) / 180;
        const x = center + Math.cos(rad) * rootRadius;
        const y = center + Math.sin(rad) * rootRadius;
        const btn = doc.createElement("button");
        btn.type = "button";
        btn.id = s.id;
        btn.setAttribute("role", "menuitem");
        if (s.disabled) {
          btn.setAttribute("aria-disabled", "true");
          btn.dataset.disabled = "true";
        }
        btn.className = `hex-petal${s.glow ? " hex-petal-glow" : ""}`;
        btn.style.left = `${x.toFixed(1)}px`;
        btn.style.top = `${y.toFixed(1)}px`;
        btn.style.setProperty("--petal-accent", s.accent);
        btn.innerHTML = `
          <span class="flex items-center gap-1 text-[10.5px] font-extrabold leading-none whitespace-nowrap" style="color:${s.glow ? "#fde047" : "#f8fafc"}">
            <span style="color:${s.accent}">${s.icon}</span>
            <span>${escHtml(s.label)}</span>
          </span>
          <span class="font-mono text-[9px] font-bold leading-none tabular-nums" style="color:${s.glow ? "#fde047" : "#94a3b8"}">${escHtml(s.sub)}</span>
        `;
        if (s.onEnter) btn.addEventListener("pointerenter", s.onEnter);
        if (s.onLeave) btn.addEventListener("pointerleave", s.onLeave);
        if (s.tooltipAction) bindActionTooltipHover(btn, s.tooltipAction, u);
        btn.addEventListener("click", (e) => {
          e.stopPropagation();
          if (s.disabled) return;
          s.onClick();
        });
        dom.hexPetalsLayer.appendChild(btn);
      }
    } else {
      if (dom.hexHubIcon) dom.hexHubIcon.textContent = "↩";
      if (dom.hexHubLabel) dom.hexHubLabel.textContent = "상위";
      if (dom.hexCenterHub) dom.hexCenterHub.setAttribute("aria-label", "상위 6각 메뉴로 돌아가기");

      let entries = [];
      if (state.hexRing === "skills") {
        // General skills + ★Ultimate integrated in one clean sub-ring
        entries = (u.skills || []).slice(1).map((sk) => {
          const usable = canUse(u, sk);
          const alreadyUsed = (u.usedSkillsThisTurn || []).includes(sk.id);
          const aff = AFFINITY_DEFS[sk.affinity || "slash"] || FALLBACK_AFFINITIES.slash;
          const shortLabel = sk.isUltimate ? `★${sk.name.replace(/^[^·]+·\s*/, "").slice(0, 5)}` : sk.name.slice(0, 6);
          const subText = sk.isUltimate
            ? ((u.sp || 0) >= (sk.spCost || 100) ? `${sk.apCost}AP` : `SP ${Math.round(u.sp || 0)}%`)
            : (alreadyUsed ? "완료" : `${sk.apCost}AP`);
          return {
            id: `hex-skill-${sk.id}`,
            label: shortLabel,
            sub: subText,
            accent: sk.isUltimate ? "#f2c94c" : aff.color,
            icon: getSkillIconHtml(sk, getSkillShapeSvg(sk)),
            disabled: !usable,
            isUlt: Boolean(sk.isUltimate),
            ultFillPct: sk.isUltimate ? clampNum(u.sp || 0, 0, 100) : 0,
            action: sk,
            onClick: () => {
              hideSkillTooltip(true);
              playSfx("tick", sk.isUltimate ? 820 : 720, 0.045, 0.055);
              doHaptic(sk.isUltimate ? 14 : 10);
              if (typeof options.onSelectAction === "function") options.onSelectAction(sk);
            },
          };
        });
      } else if (state.hexRing === "potions") {
        entries = POTION_ITEMS.map((it) => {
          const qty = battle?.items?.[it.id] || 0;
          const usable = qty > 0 && (u.ap || 0) >= it.apCost;
          return {
            id: `hex-potion-${it.id}`,
            label: it.shortName || it.name,
            sub: `×${qty} · ${it.apCost}AP`,
            accent: "#10b981",
            icon: getRootPetalIconSvg("potions"),
            disabled: !usable,
            action: it,
            onClick: () => {
              hideSkillTooltip(true);
              playSfx("tick", 700, 0.045, 0.05); doHaptic(10);
              if (typeof options.onSelectAction === "function") options.onSelectAction(it);
            },
          };
        });
      } else if (state.hexRing === "tools") {
        entries = TOOL_ITEMS.map((it) => {
          const qty = battle?.items?.[it.id] || 0;
          const usable = qty > 0 && (u.ap || 0) >= it.apCost;
          const accent = it.createSmoke ? "#94a3b8" : it.applyBurn ? "#f97316" : "#a855f7";
          return {
            id: `hex-tool-${it.id}`,
            label: it.shortName || it.name,
            sub: `×${qty} · ${it.apCost}AP`,
            accent,
            icon: getToolIconSvg(it),
            disabled: !usable,
            action: it,
            onClick: () => {
              hideSkillTooltip(true);
              playSfx("tick", 700, 0.045, 0.05); doHaptic(10);
              if (typeof options.onSelectAction === "function") options.onSelectAction(it);
            },
          };
        });
      }

      const angles = entries.length === 4 ? [-135, -45, 45, 135]
        : entries.length === 3 ? [-90, 30, 150]
        : entries.length === 5 ? [-90, -18, 54, 126, 198]
        : entries.map((_, i) => -90 + (360 / Math.max(1, entries.length)) * i);

      entries.forEach((entry, i) => {
        const rad = (angles[i] * Math.PI) / 180;
        const x = center + Math.cos(rad) * subRadius;
        const y = center + Math.sin(rad) * subRadius;
        const btn = doc.createElement("button");
        btn.type = "button";
        btn.id = entry.id;
        btn.setAttribute("role", "menuitem");
        if (entry.disabled) {
          btn.setAttribute("aria-disabled", "true");
          btn.dataset.disabled = "true";
        }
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
            <span>${escHtml(entry.label)}</span>
          </span>
          <span class="relative font-mono text-[9px] font-bold leading-none tabular-nums mt-0.5" style="color:${entry.isUlt ? "#fde047" : "#7dd3fc"}">${escHtml(entry.sub)}</span>
        `;
        bindActionTooltipHover(btn, entry.action, u);
        btn.addEventListener("click", (e) => {
          e.stopPropagation();
          if (entry.disabled) return;
          entry.onClick();
        });
        dom.hexPetalsLayer.appendChild(btn);
      });
    }

    state.lastHexPosKey = "";
    positionHexMenu();
  }

  function openHexMenu(ring = "root") {
    const flow = typeof options.getFlow === "function" ? options.getFlow() : "player";
    const u = typeof options.getActiveUnit === "function" ? options.getActiveUnit() : null;
    if (flow !== "player" || !u || u.team !== "ally" || !u.placed) return;
    hideSkillTooltip(true);
    const wasOpen = state.hexOpen;
    const prevRing = state.hexRing;
    state.hexOpen = true;
    state.hexRing = ring;
    if (typeof options.onHexStateChange === "function") options.onHexStateChange(true, ring);
    renderHexRadialMenu();
    if (wasOpen && prevRing !== ring) {
      triggerHexWhirl(ring === "root" ? "back" : "in");
    }
  }

  function closeHexMenu() {
    hideSkillTooltip(true);
    const changed = state.hexOpen || state.hexRing !== "root";
    state.hexOpen = false;
    state.hexRing = "root";
    if (dom.hexRadialMenu) dom.hexRadialMenu.classList.add("hex-hidden");
    if (typeof options.onPreviewWaitCT === "function") options.onPreviewWaitCT(false);
    if (changed && typeof options.onHexStateChange === "function") options.onHexStateChange(false, "root");
  }

  function toggleHexMenu(ring = "root") {
    if (state.hexOpen && state.hexRing === ring) closeHexMenu();
    else openHexMenu(ring);
  }

  function switchHexRing(nextRing) {
    const flow = typeof options.getFlow === "function" ? options.getFlow() : "player";
    if (flow !== "player") return;
    if (state.hexRing === nextRing && state.hexOpen) return;
    hideSkillTooltip(true);
    state.hexRing = nextRing;
    state.hexOpen = true;
    if (typeof options.onPreviewWaitCT === "function") options.onPreviewWaitCT(false);
    if (typeof options.onHexStateChange === "function") options.onHexStateChange(true, nextRing);
    renderHexRadialMenu();
    triggerHexWhirl(nextRing === "root" ? "back" : "in");
  }

  // ---- Status Badges Collector (Shared by Bottom HUD & Detail Modal) ----
  function collectUnitStatusBadges(u, battle) {
    const { STATUS_ICONS } = getDefs();
    const out = [];
    if (!u) return out;
    const phalanx = typeof options.isPhalanxShielded === "function"
      ? options.isPhalanxShielded(u, battle)
      : (typeof g.isPhalanxShielded === "function" && battle ? g.isPhalanxShielded(u, battle) : false);
    if (u.placed && phalanx) out.push({ t: "방진", c: "text-[#38bdf8] border-[#38bdf8]/55 bg-sky-950/50", icon: STATUS_ICONS.guard });
    if (u.overwatchBonus) out.push({ t: "경계 태세", c: "text-[#7dd3fc] border-[#38bdf8]/65 bg-sky-950/60", icon: STATUS_ICONS.guard });
    if (u.regenTurns > 0) out.push({ t: `재생 ${u.regenTurns}T`, c: "text-[#34d399] border-[#34d399]/60 bg-emerald-950/45" });
    if (u.burnTurns > 0) out.push({ t: `화상 ${u.burnTurns}T`, c: "text-[#fb923c] border-[#fb923c]/60 bg-orange-950/45" });
    if (u.guardTurns > 0) out.push({ t: `철벽 ${u.guardTurns}T`, c: "text-[#38bdf8] border-[#38bdf8]/55 bg-sky-950/50", icon: STATUS_ICONS.guard });
    if (u.atkBuffTurns > 0) out.push({ t: `강화 ${u.atkBuffTurns}T`, c: "text-[#34d399] border-[#34d399]/55 bg-emerald-950/45" });
    if (u.fervorTurns > 0) out.push({ t: `고양 ${u.fervorTurns}T`, c: "text-[#fde047] border-[#fde047]/60 bg-amber-950/45" });
    if (u.calmTurns > 0) out.push({ t: `냉정 ${u.calmTurns}T`, c: "text-[#7dd3fc] border-[#7dd3fc]/60 bg-sky-950/45" });
    if (u.gloomTurns > 0) out.push({ t: `우울 ${u.gloomTurns}T`, c: "text-[#c084fc] border-[#c084fc]/60 bg-purple-950/45" });
    if (u.fearTurns > 0) out.push({ t: `공포 ${u.fearTurns}T`, c: "text-[#fb7185] border-[#fb7185]/70 bg-rose-950/55" });
    if (u.illusionTurns > 0) out.push({ t: `환각 ${u.illusionTurns}T`, c: "text-[#e879f9] border-[#e879f9]/60 bg-fuchsia-950/45" });
    if (u.armorBreakTurns > 0) out.push({ t: `파갑 ${u.armorBreakTurns}T`, c: "text-[#fbbf24] border-[#fbbf24]/55 bg-amber-950/45", icon: STATUS_ICONS.armorBreak });
    if (u.weakenTurns > 0) out.push({ t: `위축 ${u.weakenTurns}T`, c: "text-[#fb7185] border-[#fb7185]/55 bg-rose-950/45", icon: STATUS_ICONS.weaken });
    if (u.slowTurns > 0) out.push({ t: `둔화 ${u.slowTurns}T`, c: "text-[#67e8f9] border-[#67e8f9]/55 bg-cyan-950/45" });
    if (u.brokenTurns > 0) out.push({ t: "경직", c: "text-[#38bdf8] border-[#38bdf8]/80 bg-sky-950/60" });
    return out;
  }

  // ---- Bottom-Left Clean Numeric Resource HUD (#bottom-unit-hud / #active-actor-chip) & Respawn Strip ----
  function getUnitSubtitle(u, battle) {
    const { CLASS_DEFS } = getDefs();
    const cls = u.classLabelKo || CLASS_DEFS[u.classKey]?.label || u.role || "";
    if (u.team === "ally") return cls;
    const sq = battle?.squads?.[u.squadId];
    const bat = battle?.battalions?.[u.battalionId];
    const group = u.squadNameKo || sq?.name || u.battalionNameKo || bat?.name || "";
    return [group, cls].filter(Boolean).join(" · ");
  }

  function renderRespawnStrip(alliesOverride) {
    const strip = dom.respawnStatusStrip;
    if (!strip) return;
    const flow = typeof options.getFlow === "function" ? options.getFlow() : "player";
    const battle = typeof options.getState === "function" ? options.getState() : null;
    if (flow === "dialogue" || flow === "deploy" || flow === "result") {
      strip.classList.add("hidden");
      strip.innerHTML = "";
      return;
    }

    const allies = Array.isArray(alliesOverride)
      ? alliesOverride
      : (battle?.units ? battle.units.filter((u) => u.team === "ally") : []);

    const downed = allies.filter((u) => u.retired || u.respawnTurnsLeft > 0 || (u.hp <= 0 && !u.placed));
    if (downed.length === 0) {
      strip.classList.add("hidden");
      strip.innerHTML = "";
      return;
    }

    strip.classList.remove("hidden");
    strip.innerHTML = "";
    for (const hero of downed) {
      const btn = doc.createElement("button");
      btn.type = "button";
      const isRetired = Boolean(hero.retired || (hero.deathCount || 0) >= 2);
      const label = isRetired
        ? `${hero.name} 리타이어`
        : `${hero.name} 복귀 ${Math.max(1, hero.respawnTurnsLeft || 1)}T`;
      btn.className = `tac-btn tac-chamfer px-2 py-0.5 text-[10px] font-extrabold border flex items-center gap-1 cursor-pointer tabular-nums ${
        isRetired
          ? "bg-rose-950/90 border-rose-500/65 text-rose-300"
          : "bg-[#0c1628]/95 border-amber-400/70 text-amber-200"
      }`;
      btn.style.minBlockSize = "24px";
      btn.setAttribute("aria-label", `${label} 상세 보기`);
      btn.innerHTML = `<span class="w-1.5 h-1.5 rounded-full shrink-0" style="background:${isRetired ? "#f43f5e" : "#f2c94c"}"></span><span>${escHtml(label)}</span>`;
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        playSfx("tick", 640, 0.04, 0.04); doHaptic(8);
        openDetailModal(hero);
      });
      strip.appendChild(btn);
    }
  }

  function renderBottomUnitHud(unitOverride) {
    const chip = dom.activeActorChip;
    if (!chip) return;
    const flow = typeof options.getFlow === "function" ? options.getFlow() : "player";
    const battle = typeof options.getState === "function" ? options.getState() : null;

    let unit = unitOverride || null;
    if (!unit && typeof options.getSelectedUnit === "function") {
      unit = options.getSelectedUnit();
    }
    if (!unit && typeof options.getInspectedUnitId === "function" && battle?.units) {
      const iid = options.getInspectedUnitId();
      if (iid) unit = battle.units.find((u) => u.id === iid) || null;
    }
    if (!unit && typeof options.getActiveUnit === "function") {
      unit = options.getActiveUnit();
    }

    const visible = Boolean(unit && flow !== "dialogue" && flow !== "result" && flow !== "deploy");
    chip.classList.toggle("hidden", !visible);
    renderRespawnStrip();
    if (!visible) {
      state.hudUnitId = null;
      return;
    }

    state.hudUnitId = unit.id;
    chip.dataset.unitId = unit.id;
    chip.dataset.team = unit.team || "ally";

    const condBand = typeof options.getConditionBand === "function"
      ? options.getConditionBand(unit)
      : (typeof g.getConditionBand === "function" ? g.getConditionBand(unit) : { tierLabel: "안정", min: 55, max: 75, color: "#10b981" });

    const teamColor = unit.team === "ally"
      ? "#38bdf8"
      : (unit.isBoss ? "#f2c94c" : (battle?.squads?.[unit.squadId]?.color || battle?.battalions?.[unit.battalionId]?.color || "#f43f5e"));

    chip.style.borderLeftColor = teamColor;

    if (dom.actorChipPortrait) {
      dom.actorChipPortrait.src = getPortraitSrc(unit);
      dom.actorChipPortrait.style.borderColor = `${teamColor}99`;
    }
    if (dom.actorChipTeamPip) {
      const showCrown = Boolean(unit.isBoss || unit.commandTier === 1);
      dom.actorChipTeamPip.classList.toggle("hidden", !showCrown);
    }
    if (dom.actorChipName) dom.actorChipName.textContent = unit.name || "";
    if (dom.actorChipCondDot) {
      dom.actorChipCondDot.style.backgroundColor = condBand.color || "#10b981";
      dom.actorChipCondDot.title = `컨디션: ${condBand.tierLabel || ""}`;
    }
    if (dom.actorChipGuardPip) {
      dom.actorChipGuardPip.classList.toggle("hidden", !(unit.overwatchBonus || unit.guardTurns > 0));
    }
    if (dom.actorChipSub) {
      dom.actorChipSub.textContent = getUnitSubtitle(unit, battle);
    }

    // Numeric Resource Bars ONLY (HP / MV / AP / SP)
    const hp = Math.max(0, Math.round(unit.hp || 0));
    const maxHp = Math.max(1, Math.round(unit.maxHp || 1));
    const mv = Math.max(0, Math.round(unit.mv || 0));
    const maxMv = Math.max(1, Math.round(unit.maxMv || 1));
    const ap = Math.max(0, Math.round(unit.ap || 0));
    const maxAp = Math.max(1, Math.round(unit.maxAp || 1));
    const sp = Math.max(0, Math.round(unit.sp || 0));
    const maxSp = Math.max(1, Math.round(unit.maxSp || 100));
    const showSp = unit.team === "ally" || Boolean(unit.isBoss) || (unit.maxSp > 0 && unit.sp > 0);

    if (dom.actorChipHpText) dom.actorChipHpText.textContent = `${hp}/${maxHp}`;
    if (dom.actorChipHp) {
      dom.actorChipHp.style.width = `${clampNum((hp / maxHp) * 100, 0, 100).toFixed(1)}%`;
      dom.actorChipHp.style.backgroundColor = unit.team === "ally" ? "#10b981" : "#f43f5e";
    }
    if (dom.actorChipMvText) dom.actorChipMvText.textContent = `${mv}/${maxMv}`;
    if (dom.actorChipMv) dom.actorChipMv.style.width = `${clampNum((mv / maxMv) * 100, 0, 100).toFixed(1)}%`;
    if (dom.actorChipApText) dom.actorChipApText.textContent = `${ap}/${maxAp}`;
    if (dom.actorChipAp) dom.actorChipAp.style.width = `${clampNum((ap / maxAp) * 100, 0, 100).toFixed(1)}%`;

    if (dom.actorChipSpWrap) dom.actorChipSpWrap.classList.toggle("hidden", !showSp);
    if (showSp) {
      if (dom.actorChipSpText) dom.actorChipSpText.textContent = `${sp}/${maxSp}`;
      if (dom.actorChipSp) dom.actorChipSp.style.width = `${clampNum((sp / maxSp) * 100, 0, 100).toFixed(1)}%`;
    }
  }

  // ---- Centered Detailed Stats & Multi-Factor Coefficient Modal (<dialog id="unit-detail-modal">) ----
  function canTransitionDisplay() {
    if (state.supportsDisplayTransition !== undefined) return state.supportsDisplayTransition;
    if (typeof window === "undefined" || !window.CSS?.supports?.("transition-behavior", "allow-discrete") || !doc?.body) {
      return false;
    }
    const probe = doc.createElement("div");
    probe.style.cssText = "transition: display 1s allow-discrete !important; display: block;";
    doc.body.appendChild(probe);
    void window.getComputedStyle(probe).display;
    probe.style.display = "none";
    state.supportsDisplayTransition = window.getComputedStyle(probe).display === "block";
    probe.remove();
    return state.supportsDisplayTransition;
  }

  function supportsTopLayerExit() {
    return typeof window !== "undefined" && Boolean(window.CSS?.supports?.("overlay", "auto")) && canTransitionDisplay();
  }

  function synthesizeFallbackProfile(unit, battle) {
    const { ARMOR_DEFS, CLASS_DEFS, EQUIP_DEFS } = getDefs();
    const s = unit.stats || {};
    const vit = s.vit ?? Math.round((unit.maxHp || 240) / 18);
    const str = s.str ?? 14;
    const dex = s.dex ?? 14;
    const agi = s.agi ?? 13;
    const end = s.end ?? Math.round(((s.str || 14) + (s.wil || 12)) / 2);
    const intel = s.int ?? 12;
    const wil = s.wil ?? 13;
    const luk = s.luk ?? 11;
    const arm = ARMOR_DEFS[unit.armor] || FALLBACK_ARMOR.leather;
    const cls = CLASS_DEFS[unit.classKey] || {};
    const cond = unit.condBase ?? 70;
    const fatigueFactor = cond < 45 ? -10 : cond < 60 ? -4 : cond >= 80 ? 5 : 0;

    const eqObj = unit.equip || {};
    const eqItems = [eqObj.weapon, eqObj.armor, eqObj.relic]
      .map((item) => (typeof item === "string" ? EQUIP_DEFS[item] : item))
      .filter(Boolean);
    const sumEq = (k) => eqItems.reduce((acc, it) => acc + (typeof it[k] === "number" ? it[k] : 0), 0);

    const physDef = Math.round((unit.def || 14) + vit * 0.6 + end * 0.5 + sumEq("physDef") + (unit.guardTurns > 0 ? 8 : 0) - (unit.armorBreakTurns > 0 ? 8 : 0));
    const physMit = clampNum(Math.round((physDef / (physDef + 48)) * 100) + (unit.overwatchBonus ? 20 : 0), 5, 78);
    const magRes = Math.round(intel * 0.8 + wil * 0.9 + sumEq("magRes") + (unit.armor === "robe" ? 12 : unit.armor === "plate" ? -4 : 2));
    const magMit = clampNum(Math.round((magRes / (magRes + 46)) * 100) + (unit.overwatchBonus ? 20 : 0), 5, 78);
    const mentalRes = Math.round(wil * 1.1 + intel * 0.4 + luk * 0.3 + sumEq("mentalRes") + (unit.calmTurns > 0 ? 10 : 0) - (unit.gloomTurns > 0 ? 8 : 0));
    const mentalMit = clampNum(Math.round((mentalRes / (mentalRes + 42)) * 100), 5, 80);
    const armorPen = Math.max(0, Math.round(dex * 0.7 + str * 0.3 + sumEq("armorPen")));
    const critRate = clampNum(Math.round(6 + dex * 0.65 + luk * 0.55 + sumEq("critMod") + (arm.critMod || 0) + fatigueFactor * 0.4), 2, 75);
    const critMult = Number((1.45 + luk * 0.01).toFixed(2));
    const evadeRate = clampNum(Math.round(5 + agi * 0.85 + luk * 0.35 + sumEq("evadeMod") + (arm.evadeMod || 0) + (unit.overwatchBonus ? 15 : 0) + fatigueFactor * 0.5), 0, 68);
    const fatigueResist = clampNum(Math.round(end * 1.6 + wil * 1.1 + sumEq("fatigueResist")), 5, 75);
    const ctRate = Number(((10 + agi * 0.38) * (cls.ctMult || 1) * (arm.ctMult || 1)).toFixed(1));
    const respawnTurns = clampNum(Math.round(5 - (vit + end + wil) / 26 + (unit.armor === "plate" ? 1 : 0) + (cond < 45 ? 1 : 0)), 2, 5);

    const statusPhys = [];
    if (unit.guardTurns > 0) statusPhys.push({ source: "상태", label: "철벽", value: "+방어" });
    if (unit.overwatchBonus) statusPhys.push({ source: "상태", label: "경계 태세", value: "+20% 감쇄" });
    if (unit.armorBreakTurns > 0) statusPhys.push({ source: "상태", label: "파갑", value: "-방어" });

    return {
      physDef,
      physMitigation: physMit,
      magRes,
      magMitigation: magMit,
      mentalRes,
      mentalMitigation: mentalMit,
      armorPen,
      critRate,
      critMult,
      evadeRate,
      fatigueResist,
      ctRate,
      mvRegen: unit.mvRegen || Math.round((unit.maxMv || 36) * 0.55),
      apRegen: unit.apRegen || 56,
      spRegen: unit.spRegen || 10,
      respawnTurns,
      breakdown: {
        physDef: [
          { source: "스탯", label: `VIT ${vit} · END ${end}`, value: `+${Math.round(vit * 0.6 + end * 0.5)}` },
          { source: "장비", label: arm.label, value: sumEq("physDef") ? `+${sumEq("physDef")}` : "재질 상성" },
          ...(fatigueFactor !== 0 ? [{ source: "피로도", label: cond < 60 ? "피로" : "양호", value: `${fatigueFactor > 0 ? "+" : ""}${fatigueFactor}%` }] : []),
          ...statusPhys,
        ],
        magRes: [
          { source: "스탯", label: `INT ${intel} · WIL ${wil}`, value: `+${Math.round(intel * 0.8 + wil * 0.9)}` },
          { source: "장비", label: arm.label, value: unit.armor === "robe" ? "+12" : unit.armor === "plate" ? "-4" : "+2" },
          ...(unit.overwatchBonus ? [{ source: "상태", label: "경계 태세", value: "+20% 감쇄" }] : []),
        ],
        mentalRes: [
          { source: "스탯", label: `WIL ${wil} · INT ${intel} · LUK ${luk}`, value: `+${Math.round(wil * 1.1 + intel * 0.4 + luk * 0.3)}` },
          ...(unit.calmTurns > 0 ? [{ source: "상태", label: "냉정", value: "+10" }] : []),
          ...(unit.gloomTurns > 0 ? [{ source: "상태", label: "우울", value: "-8" }] : []),
        ],
        armorPen: [
          { source: "스탯", label: `DEX ${dex} · STR ${str}`, value: `+${Math.round(dex * 0.7 + str * 0.3)}%` },
          ...(sumEq("armorPen") ? [{ source: "장비", label: "무기 관통", value: `+${sumEq("armorPen")}%` }] : []),
        ],
        crit: [
          { source: "스탯", label: `DEX ${dex} · LUK ${luk}`, value: `+${Math.round(dex * 0.65 + luk * 0.55)}%` },
          { source: "장비", label: arm.label, value: `${(arm.critMod || 0) >= 0 ? "+" : ""}${arm.critMod || 0}%` },
        ],
        evade: [
          { source: "스탯", label: `AGI ${agi} · LUK ${luk}`, value: `+${Math.round(agi * 0.85 + luk * 0.35)}%` },
          { source: "장비", label: arm.label, value: `${(arm.evadeMod || 0) >= 0 ? "+" : ""}${arm.evadeMod || 0}%` },
          ...(unit.overwatchBonus ? [{ source: "상태", label: "경계 태세", value: "+15%" }] : []),
        ],
        fatigueResist: [
          { source: "스탯", label: `END ${end} · WIL ${wil}`, value: `+${Math.round(end * 1.6 + wil * 1.1)}%` },
        ],
        tempo: [
          { source: "직업", label: cls.label || "병과", value: `CT×${(cls.ctMult || 1).toFixed(2)}` },
          { source: "장비", label: arm.label, value: `CT×${(arm.ctMult || 1).toFixed(2)}` },
        ],
        respawn: [
          { source: "스탯", label: `VIT+END+WIL ${vit + end + wil}`, value: `${respawnTurns}턴` },
          { source: "장비", label: arm.label, value: unit.armor === "plate" ? "+1턴" : "표준" },
        ],
      },
    };
  }

  function normalizeFactors(rawList) {
    if (!Array.isArray(rawList)) return [];
    const sourcePalette = {
      "스탯":     "border-sky-500/45 text-sky-200 bg-sky-950/45",
      "stat":    "border-sky-500/45 text-sky-200 bg-sky-950/45",
      "피로도":   "border-amber-500/45 text-amber-200 bg-amber-950/45",
      "컨디션":   "border-amber-500/45 text-amber-200 bg-amber-950/45",
      "fatigue": "border-amber-500/45 text-amber-200 bg-amber-950/45",
      "장비":     "border-yellow-500/45 text-yellow-200 bg-yellow-950/40",
      "equip":   "border-yellow-500/45 text-yellow-200 bg-yellow-950/40",
      "방어구":   "border-yellow-500/45 text-yellow-200 bg-yellow-950/40",
      "직업":     "border-indigo-400/45 text-indigo-200 bg-indigo-950/45",
      "class":   "border-indigo-400/45 text-indigo-200 bg-indigo-950/45",
      "고유특성": "border-emerald-500/45 text-emerald-200 bg-emerald-950/45",
      "특성":     "border-emerald-500/45 text-emerald-200 bg-emerald-950/45",
      "trait":   "border-emerald-500/45 text-emerald-200 bg-emerald-950/45",
      "상태":     "border-fuchsia-500/45 text-fuchsia-200 bg-fuchsia-950/45",
      "status":  "border-fuchsia-500/45 text-fuchsia-200 bg-fuchsia-950/45",
    };
    const sourceNames = { stat: "스탯", fatigue: "피로도", equip: "장비", class: "직업", trait: "고유특성", status: "상태" };

    return rawList.slice(0, 6).map((f) => {
      if (typeof f === "string") {
        return { source: "", text: f, cls: "border-slate-600/70 text-slate-200 bg-slate-900/80" };
      }
      const rawSrc = String(f.source || f.category || f.kind || "");
      const srcLabel = sourceNames[rawSrc] || rawSrc;
      const cls = sourcePalette[rawSrc] || sourcePalette[srcLabel] || "border-slate-600/70 text-slate-200 bg-slate-900/80";
      const valStr = f.value !== undefined && f.value !== null ? String(f.value)
        : (f.delta !== undefined && f.delta !== null ? String(f.delta) : "");
      const labelStr = String(f.label || f.text || "");
      const tone = f.tone || "neutral";
      return { source: srcLabel, label: labelStr, val: valStr, tone, cls };
    });
  }

  function extractMetricFactors(profile, keyAliases) {
    for (const k of keyAliases) {
      if (profile?.metrics?.[k] && Array.isArray(profile.metrics[k].factors)) return normalizeFactors(profile.metrics[k].factors);
      if (profile?.factors && Array.isArray(profile.factors[k])) return normalizeFactors(profile.factors[k]);
      if (profile?.breakdown && Array.isArray(profile.breakdown[k])) return normalizeFactors(profile.breakdown[k]);
      if (profile?.[k] && typeof profile[k] === "object" && Array.isArray(profile[k].factors)) {
        return normalizeFactors(profile[k].factors);
      }
    }
    return [];
  }

  function extractMetricVal(profile, key, fallbackVal) {
    const raw = profile?.[key];
    if (typeof raw === "number") return raw;
    if (raw && typeof raw === "object" && typeof raw.value === "number") return raw.value;
    return fallbackVal;
  }

  function formatPct(v) {
    if (typeof v !== "number" || Number.isNaN(v)) return "0%";
    const pct = Math.abs(v) <= 1.0 && v !== 0 ? Math.round(v * 100) : Math.round(v);
    return `${pct}%`;
  }

  function populateDetailModal(unit) {
    if (!unit || !dom.unitDetailModal) return;
    const battle = typeof options.getState === "function" ? options.getState() : null;
    const { AFFINITY_DEFS, ARMOR_DEFS, CLASS_DEFS, TRAIT_DEFS, EQUIP_DEFS } = getDefs();

    const arm = ARMOR_DEFS[unit.armor] || FALLBACK_ARMOR.leather;
    const condBand = typeof options.getConditionBand === "function"
      ? options.getConditionBand(unit)
      : (typeof g.getConditionBand === "function" ? g.getConditionBand(unit) : { tierLabel: "안정", min: 55, max: 75, color: "#10b981" });

    const teamColor = unit.team === "ally"
      ? "#38bdf8"
      : (unit.isBoss ? "#f2c94c" : (battle?.squads?.[unit.squadId]?.color || battle?.battalions?.[unit.battalionId]?.color || "#f43f5e"));

    if (dom.detailTeamAccent) dom.detailTeamAccent.style.backgroundColor = teamColor;
    if (dom.detailPortrait) {
      dom.detailPortrait.src = getPortraitSrc(unit);
      dom.detailPortrait.style.borderColor = `${teamColor}99`;
    }
    if (dom.detailTierBadge) {
      const isBoss = Boolean(unit.isBoss);
      const isCmd = !isBoss && unit.commandTier === 1;
      dom.detailTierBadge.textContent = isBoss ? "총사령관" : isCmd ? "군단 지휘관" : "";
      dom.detailTierBadge.classList.toggle("hidden", !(isBoss || isCmd));
    }
    if (dom.detailModalName) dom.detailModalName.textContent = unit.name || "";
    if (dom.detailSubtitle) dom.detailSubtitle.textContent = getUnitSubtitle(unit, battle);

    if (dom.detailArmorBadge) {
      dom.detailArmorBadge.textContent = `방어구 · ${arm.label}`;
      dom.detailArmorBadge.style.borderColor = `${arm.color}99`;
      dom.detailArmorBadge.style.color = arm.color;
    }
    if (dom.detailConditionBadge) {
      dom.detailConditionBadge.textContent = `컨디션 · ${condBand.tierLabel} (${condBand.min}~${condBand.max})`;
      dom.detailConditionBadge.style.borderColor = `${condBand.color}88`;
      dom.detailConditionBadge.style.color = condBand.color;
    }
    if (dom.detailRespawnBadge) {
      if (unit.team === "ally") {
        if (unit.retired || (unit.deathCount || 0) >= 2) {
          dom.detailRespawnBadge.textContent = "리타이어 (복귀 불가)";
          dom.detailRespawnBadge.className = "px-1.5 py-0.5 text-[10px] font-bold tac-chamfer border border-rose-500/70 bg-rose-950/65 text-rose-200";
        } else if ((unit.respawnTurnsLeft || 0) > 0) {
          dom.detailRespawnBadge.textContent = `복귀 대기 ${unit.respawnTurnsLeft}턴`;
          dom.detailRespawnBadge.className = "px-1.5 py-0.5 text-[10px] font-bold tac-chamfer border border-amber-400/70 bg-amber-950/60 text-amber-200 tabular-nums";
        } else if ((unit.deathCount || 0) === 1) {
          dom.detailRespawnBadge.textContent = "부활 1회 완료 (다음 쓰러짐 시 리타이어)";
          dom.detailRespawnBadge.className = "px-1.5 py-0.5 text-[10px] font-bold tac-chamfer border border-amber-500/60 bg-amber-950/50 text-amber-200";
        } else {
          dom.detailRespawnBadge.textContent = "생존 (부활 1회 가능)";
          dom.detailRespawnBadge.className = "px-1.5 py-0.5 text-[10px] font-bold tac-chamfer border border-emerald-500/55 bg-emerald-950/50 text-emerald-200";
        }
      } else {
        const aliveText = unit.hp > 0 ? (unit.commandTier === 1 ? "지휘 계통 활성" : "전투 중") : "격파됨";
        dom.detailRespawnBadge.textContent = aliveText;
        dom.detailRespawnBadge.className = "px-1.5 py-0.5 text-[10px] font-bold tac-chamfer border border-rose-500/50 bg-rose-950/50 text-rose-200";
      }
    }

    // 1. Numeric Resources Strip
    if (dom.detailResources) {
      const resItems = [
        { code: "HP", label: "체력", cur: Math.max(0, Math.round(unit.hp || 0)), max: Math.max(1, Math.round(unit.maxHp || 1)), color: unit.team === "ally" ? "#10b981" : "#f43f5e" },
        { code: "MV", label: "기동력", cur: Math.max(0, Math.round(unit.mv || 0)), max: Math.max(1, Math.round(unit.maxMv || 1)), color: "#14b8a6" },
        { code: "AP", label: "행동력", cur: Math.max(0, Math.round(unit.ap || 0)), max: Math.max(1, Math.round(unit.maxAp || 1)), color: "#38bdf8" },
        { code: "SP", label: "성흔", cur: Math.max(0, Math.round(unit.sp || 0)), max: Math.max(1, Math.round(unit.maxSp || 100)), color: "#f2c94c" },
      ];
      dom.detailResources.innerHTML = resItems.map((r) => {
        const pct = clampNum((r.cur / r.max) * 100, 0, 100);
        return `
          <div class="bg-[#0b1220] border border-slate-800/90 tac-chamfer p-2">
            <div class="flex items-center justify-between text-[10px] mb-1">
              <span class="font-bold" style="color:${r.color}">${r.label} <span class="font-mono opacity-80">${r.code}</span></span>
              <span class="font-mono font-extrabold text-white">${r.cur}/${r.max}</span>
            </div>
            <div class="bar-track w-full h-1.5 overflow-hidden">
              <div class="h-full" style="width:${pct.toFixed(1)}%;background:${r.color}"></div>
            </div>
          </div>
        `;
      }).join("");
    }

    // 2. 8 Core Stats Grid (VIT / STR / DEX / AGI / END / INT / WIL / LUK)
    const engineProfileFn = typeof options.computeDerivedProfile === "function"
      ? options.computeDerivedProfile
      : (typeof g.computeUnitDerivedProfile === "function" ? g.computeUnitDerivedProfile : null);
    const fallbackProfile = synthesizeFallbackProfile(unit, battle);
    const engineProfile = engineProfileFn ? engineProfileFn(unit, battle) : null;
    const profile = engineProfile || fallbackProfile;

    if (dom.detailStatsGrid) {
      const s = profile?.stats || unit.stats || {};
      const statDefs = [
        { k: "vit", ko: "체력",   code: "VIT", color: "#10b981" },
        { k: "str", ko: "근력",   code: "STR", color: "#fb7185" },
        { k: "dex", ko: "기량",   code: "DEX", color: "#f59e0b" },
        { k: "agi", ko: "민첩",   code: "AGI", color: "#34d399" },
        { k: "end", ko: "지구력", code: "END", color: "#14b8a6" },
        { k: "int", ko: "지능",   code: "INT", color: "#38bdf8" },
        { k: "wil", ko: "의지",   code: "WIL", color: "#a855f7" },
        { k: "luk", ko: "행운",   code: "LUK", color: "#f2c94c" },
      ];
      dom.detailStatsGrid.innerHTML = statDefs.map((st) => {
        const val = typeof s[st.k] === "number" ? s[st.k] : 10;
        const pct = clampNum((val / 30) * 100, 10, 100);
        return `
          <div class="bg-[#0a101d] border border-slate-800/90 px-2 py-1.5 tac-chamfer">
            <div class="flex items-center justify-between text-[10px] leading-none mb-1.5">
              <span class="font-bold text-slate-300">${st.ko} <span class="font-mono text-[9px] text-slate-500">${st.code}</span></span>
              <span class="font-mono text-xs font-extrabold text-white">${val}</span>
            </div>
            <div class="bar-track w-full h-1.5 overflow-hidden">
              <div class="h-full" style="width:${pct.toFixed(1)}%;background:${st.color}"></div>
            </div>
          </div>
        `;
      }).join("");
    }

    // 3. Multi-Factor Defense, Resistance & Combat Coefficient Equations Panel
    if (dom.detailCoeffList) {
      const physDefVal = extractMetricVal(profile, "physDef", fallbackProfile.physDef);
      const physMitVal = extractMetricVal(profile, "physMitigation", fallbackProfile.physMitigation);
      const magResVal = extractMetricVal(profile, "magRes", fallbackProfile.magRes);
      const magMitVal = extractMetricVal(profile, "magMitigation", fallbackProfile.magMitigation);
      const mentalResVal = extractMetricVal(profile, "mentalRes", fallbackProfile.mentalRes);
      const mentalMitVal = extractMetricVal(profile, "mentalMitigation", fallbackProfile.mentalMitigation);
      const armorPenVal = extractMetricVal(profile, "armorPen", fallbackProfile.armorPen);
      const critRateVal = extractMetricVal(profile, "critRate", extractMetricVal(profile, "crit", fallbackProfile.critRate));
      const critMultVal = extractMetricVal(profile, "critMult", fallbackProfile.critMult);
      const evadeVal = extractMetricVal(profile, "evadeRate", extractMetricVal(profile, "evade", fallbackProfile.evadeRate));
      const fatResPct = typeof profile?.fatigueResistPct === "number"
        ? profile.fatigueResistPct
        : (typeof profile?.metrics?.fatigueResist?.pct === "number"
          ? profile.metrics.fatigueResist.pct
          : fallbackProfile.fatigueResist);
      const ctRateVal = extractMetricVal(profile, "ctRate", fallbackProfile.ctRate);
      const mvRegenVal = extractMetricVal(profile, "mvRegen", fallbackProfile.mvRegen);
      const apRegenVal = extractMetricVal(profile, "apRegen", fallbackProfile.apRegen);
      const spRegenVal = extractMetricVal(profile, "spRegen", fallbackProfile.spRegen);
      const respawnVal = extractMetricVal(profile, "respawnTurns", fallbackProfile.respawnTurns);

      const getFactors = (aliases, fbKey) => {
        const list = extractMetricFactors(profile, aliases);
        return list.length > 0 ? list : normalizeFactors(fallbackProfile.breakdown[fbKey] || []);
      };

      const mDisp = (k, fb) => profile?.metrics?.[k]?.display || fb;

      const coeffRows = [
        {
          title: "물리 방어 & 감쇄",
          value: mDisp("physDef", `DEF ${Math.round(physDefVal)} · 감쇄 ${formatPct(physMitVal)}`),
          accent: "#94a3b8",
          factors: getFactors(["physDef", "physMitigation", "physical"], "physDef"),
        },
        {
          title: "마법 저항 & 감쇄",
          value: mDisp("magRes", `RES ${Math.round(magResVal)} · 감쇄 ${formatPct(magMitVal)}`),
          accent: "#38bdf8",
          factors: getFactors(["magRes", "magMitigation", "magic"], "magRes"),
        },
        {
          title: "정신 저항 & 감쇄",
          value: mDisp("mentalRes", `MNT ${Math.round(mentalResVal)} · 감쇄 ${formatPct(mentalMitVal)}`),
          accent: "#c084fc",
          factors: getFactors(["mentalRes", "mentalMitigation", "mental"], "mentalRes"),
        },
        {
          title: "관통 / 방어무시",
          value: mDisp("armorPen", formatPct(armorPenVal)),
          accent: "#f97316",
          factors: getFactors(["armorPen", "penetration"], "armorPen"),
        },
        {
          title: "치명률 / 치명배수",
          value: mDisp("crit", `${formatPct(critRateVal)} / ×${Number(critMultVal).toFixed(2)}`),
          accent: "#f2c94c",
          factors: getFactors(["crit", "critRate", "critMult"], "crit"),
        },
        {
          title: "회피율",
          value: mDisp("evade", formatPct(evadeVal)),
          accent: "#34d399",
          factors: getFactors(["evade", "evadeRate"], "evade"),
        },
        {
          title: "피로 저항",
          value: mDisp("fatigueResist", `${fatResPct >= 0 ? "+" : ""}${Math.round(fatResPct)}%`),
          accent: "#14b8a6",
          factors: getFactors(["fatigueResist", "fatigue"], "fatigueResist"),
        },
        {
          title: "CT 속도 · MV/AP/SP 회복",
          value: mDisp("resources", `CT ${Number(ctRateVal).toFixed(1)} · MV+${Math.round(mvRegenVal)} · AP+${Math.round(apRegenVal)} · SP+${Math.round(spRegenVal)}`),
          accent: "#7dd3fc",
          factors: getFactors(["resources", "tempo", "ctRate", "regen"], "tempo"),
        },
      ];

      if (unit.team === "ally") {
        coeffRows.push({
          title: "부활 대기 턴 (아군 본진 복귀)",
          value: (unit.deathCount || 0) >= 1
            ? "재쓰러짐 시 리타이어"
            : mDisp("respawn", `${Math.round(respawnVal)} 라운드`),
          accent: "#f2c94c",
          factors: getFactors(["respawn", "respawnTurns"], "respawn"),
        });
      }

      dom.detailCoeffList.innerHTML = coeffRows.map((row) => `
        <div class="bg-[#0a101d] border border-slate-800/90 tac-chamfer px-2.5 py-2">
          <div class="flex items-center justify-between gap-2">
            <span class="text-[11px] font-bold text-slate-200 flex items-center gap-1.5">
              <span class="w-1.5 h-1.5 rounded-full shrink-0" style="background:${row.accent}"></span>
              <span>${escHtml(row.title)}</span>
            </span>
            <span class="font-mono text-[11px] font-extrabold text-white whitespace-nowrap">${escHtml(row.value)}</span>
          </div>
          ${row.factors.length > 0 ? `
            <div class="flex flex-wrap gap-1 mt-1.5">
              ${row.factors.map((f) => {
                const valTone = f.tone === "good" ? "text-emerald-300 font-bold"
                  : f.tone === "bad" ? "text-rose-300 font-bold"
                  : "text-slate-100 font-semibold";
                return `
                  <span class="inline-flex items-center gap-1 px-1.5 py-0.5 text-[10px] border leading-none ${f.cls}">
                    ${f.source ? `<span class="font-bold opacity-80">${escHtml(f.source)}</span>` : ""}
                    ${f.label ? `<span>${escHtml(f.label)}</span>` : ""}
                    ${f.val ? `<span class="font-mono ${valTone}">${escHtml(f.val)}</span>` : ""}
                  </span>
                `;
              }).join("")}
            </div>
          ` : ""}
        </div>
      `).join("");
    }

    // 4. Equipment (Weapon · Armor · Relic)
    if (dom.detailEquipGrid) {
      const eq = unit.equip || {};
      const resolvedEq = profile?.equipItems || {};
      const resolveItem = (slotKey) => {
        if (resolvedEq[slotKey]) return resolvedEq[slotKey];
        const slotVal = eq[slotKey];
        if (!slotVal) return null;
        if (typeof slotVal === "string") return EQUIP_DEFS[slotVal] || { name: slotVal };
        return slotVal;
      };
      const eqSlots = [
        { slotLabel: "무기",   color: "#fb7185", item: resolveItem("weapon") },
        { slotLabel: "방어구", color: "#94a3b8", item: resolveItem("armor") },
        { slotLabel: "성유물", color: "#f2c94c", item: resolveItem("relic") },
      ];
      const formatEquipChips = (item) => {
        const chips = [];
        const addSigned = (val, label, suffix = "") => {
          if (typeof val === "number" && val !== 0) {
            chips.push(`${label} ${val > 0 ? "+" : ""}${val}${suffix}`);
          }
        };
        addSigned(item.physDef, "물방");
        addSigned(item.magRes, "마저");
        addSigned(item.mentalRes, "정저");
        if (typeof item.armorPen === "number" && item.armorPen !== 0) {
          const penPct = Math.abs(item.armorPen) <= 1 ? Math.round(item.armorPen * 100) : Math.round(item.armorPen);
          chips.push(`관통 +${penPct}%`);
        }
        addSigned(item.critMod, "치명", "%");
        if (typeof item.critMult === "number" && item.critMult !== 0) {
          chips.push(`치명배수 +${item.critMult.toFixed(2)}`);
        }
        addSigned(item.evadeMod, "회피", "%");
        addSigned(item.accMod, "명중", "%");
        addSigned(item.mvBonus, "MV");
        addSigned(item.apRegenBonus, "AP회복");
        addSigned(item.spRegenBonus, "SP회복");
        addSigned(item.ctBonus, "CT");
        if (typeof item.uphillDiscount === "number" && item.uphillDiscount > 0) {
          chips.push(`오르막 -${item.uphillDiscount}`);
        }
        if (typeof item.fatigueResist === "number" && item.fatigueResist !== 0 && item.fatigueResist !== 1) {
          const fPct = item.fatigueResist < 1 ? Math.round((1 - item.fatigueResist) * 100) : Math.round(item.fatigueResist);
          chips.push(`피로저항 +${fPct}%`);
        }
        if (typeof item.structDmgMult === "number" && item.structDmgMult !== 1) {
          chips.push(`구조물 ×${item.structDmgMult.toFixed(2)}`);
        }
        if (chips.length === 0 && item.desc) chips.push(item.desc);
        return chips;
      };
      dom.detailEquipGrid.innerHTML = eqSlots.map(({ slotLabel, color, item }) => {
        if (!item) {
          return `
            <div class="bg-[#0a101d] border border-slate-800/80 tac-chamfer p-2">
              <div class="text-[10px] font-bold" style="color:${color}">${slotLabel}</div>
              <div class="text-[11px] text-slate-500 mt-0.5">장착 없음</div>
            </div>
          `;
        }
        const chips = formatEquipChips(item);
        return `
          <div class="bg-[#0a101d] border border-slate-800/90 tac-chamfer p-2">
            <div class="text-[10px] font-bold" style="color:${color}">${slotLabel}</div>
            <div class="text-xs font-extrabold text-white mt-0.5 truncate">${escHtml(item.name || item.label || "-")}</div>
            ${chips.length > 0 ? `
              <div class="flex flex-wrap gap-1 mt-1">
                ${chips.slice(0, 4).map((c) => `<span class="px-1 py-0.5 text-[9.5px] font-mono bg-slate-900/90 border border-slate-700/80 text-slate-300 leading-none">${escHtml(c)}</span>`).join("")}
              </div>
            ` : ""}
          </div>
        `;
      }).join("");
    }

    // 5. Traits & Active Statuses
    if (dom.detailTraitsList) {
      const traits = (unit.traits || []).map((tk) => TRAIT_DEFS[tk] || (typeof tk === "object" ? tk : { label: tk })).filter(Boolean);
      dom.detailTraitsList.innerHTML = traits.length > 0
        ? traits.map((td) => `
          <span class="px-2 py-1 text-[10.5px] font-bold tac-chamfer bg-[#0d1626] border border-emerald-500/45 text-emerald-200">
            ${escHtml(td.label || td.name || "")}
          </span>
        `).join("")
        : `<span class="text-[11px] text-slate-500">고유 특성 없음</span>`;
    }

    if (dom.detailStatusesList) {
      const badges = collectUnitStatusBadges(unit, battle);
      dom.detailStatusesList.innerHTML = badges.length > 0
        ? badges.map((b) => {
          const iconHtml = b.icon ? `<img class="status-icon-img" src="${escHtml(b.icon)}" alt="" fetchpriority="low" decoding="async" />` : "";
          return `<span class="inline-flex items-center gap-1 px-1.5 py-1 text-[10.5px] font-bold border tac-chamfer leading-none ${b.c}">${iconHtml}<span>${escHtml(b.t)}</span></span>`;
        }).join("")
        : `<span class="text-[11px] text-slate-500">적용 중인 상태 없음</span>`;
    }

    // 6. 9-Affinity Resistance Matrix
    if (dom.detailAffinityGrid) {
      const domainGroups = [
        { label: "물리", keys: ["blunt", "slash", "pierce"] },
        { label: "마법", keys: ["arcane", "hex", "stigma"] },
        { label: "정신", keys: ["illusion", "dominion", "emotion"] },
      ];
      const getAffMult = (akey) => {
        if (profile?.affinityMults && typeof profile.affinityMults[akey] === "number") return profile.affinityMults[akey];
        const base = arm.resist?.[akey] ?? 1.0;
        const aff = AFFINITY_DEFS[akey];
        if (aff?.domain === "mental") {
          const wil = unit.stats?.wil || 12;
          const intel = unit.stats?.int || 12;
          return clampNum(base * (1.18 - (wil * 0.015 + intel * 0.008)), 0.55, 1.28);
        }
        return base;
      };
      const tierStyle = (mult) => {
        if (mult <= 0.78) return { glyph: "▲▲", cls: "text-[#34d399] border-[#10b981]/60 bg-[#064e3b]/35" };
        if (mult <= 0.90) return { glyph: "▲",  cls: "text-[#6ee7b7] border-[#10b981]/40 bg-[#064e3b]/20" };
        if (mult >= 1.16) return { glyph: "▼▼", cls: "text-[#fb7185] border-[#f43f5e]/60 bg-[#4c0519]/40" };
        if (mult >= 1.08) return { glyph: "▼",  cls: "text-[#fda4af] border-[#f43f5e]/40 bg-[#4c0519]/20" };
        return { glyph: "●", cls: "text-slate-300 border-slate-700/80 bg-slate-900/60" };
      };

      dom.detailAffinityGrid.innerHTML = domainGroups.map((grp) => `
        <div class="bg-[#0a101d] border border-slate-800/90 tac-chamfer p-2">
          <div class="text-[10px] font-bold text-slate-400 mb-1.5">${grp.label} 상성</div>
          <div class="grid grid-cols-3 gap-1">
            ${grp.keys.map((akey) => {
              const aff = AFFINITY_DEFS[akey] || FALLBACK_AFFINITIES[akey];
              const mult = getAffMult(akey);
              const t = tierStyle(mult);
              return `
                <div class="border px-1 py-1 text-center ${t.cls}">
                  <div class="text-[10px] font-bold" style="color:${aff.color}">${escHtml(aff.label)}</div>
                  <div class="font-mono text-[10px] font-extrabold mt-0.5">${Math.round(mult * 100)}% <span class="text-[8.5px]">${t.glyph}</span></div>
                </div>
              `;
            }).join("")}
          </div>
        </div>
      `).join("");
    }
  }

  function isDetailModalOpen() {
    return Boolean(dom.unitDetailModal && dom.unitDetailModal.open);
  }

  function openDetailModal(unitOverride) {
    const dialog = dom.unitDetailModal;
    if (!dialog) return;
    const battle = typeof options.getState === "function" ? options.getState() : null;
    let unit = unitOverride || null;
    if (!unit && state.hudUnitId && battle?.units) {
      unit = battle.units.find((u) => u.id === state.hudUnitId) || null;
    }
    if (!unit && typeof options.getSelectedUnit === "function") unit = options.getSelectedUnit();
    if (!unit && typeof options.getActiveUnit === "function") unit = options.getActiveUnit();
    if (!unit) return;

    hideSkillTooltip(true);
    hideHoverTag();
    state.detailUnitId = unit.id;
    populateDetailModal(unit);

    dialog.removeAttribute("data-closing");
    if (!dialog.open) {
      if (typeof dialog.showModal === "function") dialog.showModal();
      else dialog.setAttribute("open", "");
    }
    if (typeof options.onDetailModalChange === "function") options.onDetailModalChange(true, unit.id);
  }

  async function closeDetailModal() {
    const dialog = dom.unitDetailModal;
    if (!dialog || !dialog.open) return;

    if (!supportsTopLayerExit()) {
      dialog.setAttribute("data-closing", "");
      const anims = typeof dialog.getAnimations === "function" ? dialog.getAnimations({ subtree: true }) : [];
      if (anims.length > 0) {
        await Promise.race([
          Promise.allSettled(anims.map((a) => a.finished)),
          new Promise((r) => setTimeout(r, 260)),
        ]);
      }
      if (!dialog.hasAttribute("data-closing")) return;
      dialog.removeAttribute("data-closing");
    }

    if (typeof dialog.close === "function") dialog.close();
    else dialog.removeAttribute("open");
  }

  function refreshDetailModal() {
    if (!isDetailModalOpen() || !state.detailUnitId) return;
    const battle = typeof options.getState === "function" ? options.getState() : null;
    const unit = battle?.units?.find((u) => u.id === state.detailUnitId);
    if (unit) populateDetailModal(unit);
  }

  // ---- Scrollable CTB Turn Ribbon (9 Allies + 46 Enemies + Selected-Enemy Highlight) ----
  function setupCTBFallbackObserver() {
    if (!dom.ctbStrip || typeof window === "undefined") return;
    if (window.CSS?.supports?.("animation-timeline", "scroll()")) return;
    if (state.ctbObserver) { state.ctbObserver.disconnect(); state.ctbObserver = null; }
    const first = dom.ctbStrip.firstElementChild;
    const last = dom.ctbStrip.lastElementChild;
    if (!first || !last || first === last) {
      dom.ctbStrip.classList.remove("more-start", "more-end");
      return;
    }
    if (typeof IntersectionObserver !== "undefined") {
      state.ctbObserver = new IntersectionObserver((entries) => {
        for (const { target, intersectionRatio } of entries) {
          dom.ctbStrip.classList.toggle(target === first ? "more-start" : "more-end", intersectionRatio < 1);
        }
      }, { root: dom.ctbStrip, threshold: 1, rootMargin: "1px" });
      state.ctbObserver.observe(first);
      state.ctbObserver.observe(last);
    }
  }

  function renderCTBRibbon(timeline = [], opts = {}) {
    if (!dom.ctbTimelineShell || !dom.ctbStrip) return;
    const flow = typeof options.getFlow === "function" ? options.getFlow() : "player";
    const showRibbon = opts.showRibbon !== undefined
      ? opts.showRibbon
      : (flow === "player" || flow === "intercept" || flow === "anim" || flow === "enemy");
    dom.ctbTimelineShell.classList.toggle("hidden", !showRibbon);
    if (!showRibbon) return;

    const battle = typeof options.getState === "function" ? options.getState() : null;
    const savedScroll = dom.ctbStrip.scrollLeft;
    const swappableIds = opts.swappableIds instanceof Set ? opts.swappableIds : new Set(opts.swappableIds || []);
    const interceptIds = opts.interceptIds instanceof Set ? opts.interceptIds : new Set(opts.interceptIds || []);
    const inspectedId = opts.inspectedUnitId !== undefined
      ? opts.inspectedUnitId
      : (typeof options.getInspectedUnitId === "function" ? options.getInspectedUnitId() : state.hudUnitId);

    const seenSwap = new Set();
    const seenInt = new Set();
    dom.ctbStrip.innerHTML = "";

    timeline.forEach((item, idx) => {
      const u = battle?.units?.find((x) => x.id === item.unitId) || item.unit;
      if (!u) return;
      const isEnemy = (item.team || u.team) === "enemy";
      const sqColor = isEnemy
        ? (battle?.squads?.[item.squadId || u.squadId]?.color || battle?.battalions?.[u.battalionId]?.color || "#f43f5e")
        : "#38bdf8";
      const isSelected = inspectedId === u.id && !item.isCurrent;
      const canSwapHere = !item.isCurrent && swappableIds.has(u.id) && !seenSwap.has(u.id);
      if (canSwapHere) seenSwap.add(u.id);
      const canInterceptHere = !item.isCurrent && interceptIds.has(u.id) && !seenInt.has(u.id);
      if (canInterceptHere) seenInt.add(u.id);

      const btn = doc.createElement("button");
      btn.type = "button";
      btn.setAttribute("role", "listitem");
      btn.dataset.unitId = u.id;
      if (canSwapHere) btn.dataset.ctbSwap = "true";
      if (canInterceptHere) btn.dataset.ctbIntercept = "true";
      if (isSelected) btn.dataset.ctbSelected = "true";
      btn.setAttribute(
        "aria-label",
        canSwapHere ? `${u.name} 순서 교대`
          : canInterceptHere ? `${u.name} 선공 끼어들기`
          : `${idx + 1}순위 ${u.name}`
      );
      btn.className = `ctb-slot tac-chamfer relative p-0.5 border overflow-hidden cursor-pointer bg-[#0a0f18] ${
        item.isCurrent ? "ctb-slot-active bg-[#f2c94c]/25"
          : canInterceptHere ? "ctb-slot-intercept bg-amber-500/20"
          : canSwapHere ? "ctb-slot-swap bg-emerald-500/20"
          : item.isPreviewActive ? "ctb-slot-preview bg-[#38bdf8]/25"
          : isSelected ? (isEnemy ? "ctb-slot-selected bg-rose-950/60" : "ctb-slot-selected-ally bg-sky-950/60")
          : "border-slate-700/90"
      }`;

      if (!item.isCurrent && !item.isPreviewActive && !isSelected && !canSwapHere && !canInterceptHere) {
        btn.style.borderBottomColor = sqColor;
        btn.style.borderBottomWidth = "2px";
      }

      const rankText = item.isCurrent ? "▶" : item.isPreviewActive ? "⏩" : `${idx + 1}`;
      const rankBg = item.isCurrent ? "bg-[#f2c94c] text-[#070b12]"
        : item.isPreviewActive ? "bg-[#38bdf8] text-[#070b12]"
        : (isEnemy ? "bg-rose-950/90 text-rose-200" : "bg-slate-900/90 text-slate-200");

      const isLeader = Boolean(u.isBoss || u.commandTier === 1);
      const cornerBadge = canInterceptHere
        ? `<span class="absolute top-0 right-0 px-1 py-[1px] bg-amber-400 text-[#070b12] text-[9px] font-black leading-none">⚡</span>`
        : canSwapHere
          ? `<span class="absolute top-0 right-0 px-1 py-[1px] bg-[#10b981] text-[#04120c] text-[9px] font-black leading-none">⇄</span>`
          : isLeader
            ? `<span class="absolute top-0 right-0 px-0.5 py-[1px] bg-black/85 text-[#f2c94c] text-[8px] font-black leading-none">♛</span>`
            : (isEnemy && (item.squadId || u.squadId) ? `<span class="absolute top-0 right-0 w-2 h-2 rounded-bl" style="background:${sqColor}"></span>` : "");

      btn.innerHTML = `
        <img src="${escHtml(getPortraitSrc(u))}" alt="" class="w-full h-full object-cover object-top" />
        <span class="absolute top-0 left-0 px-1 py-[1px] text-[9px] font-mono font-black leading-none ${rankBg}">${rankText}</span>
        ${cornerBadge}
        <div class="absolute inset-x-0 bottom-0 h-[3px] bg-black/85">
          <div class="h-full ${isEnemy ? "bg-[#f43f5e]" : "bg-[#10b981]"}" style="width:${clampNum((u.hp / Math.max(1, u.maxHp)) * 100, 0, 100)}%"></div>
        </div>
      `;

      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        if (canInterceptHere && typeof options.onCTBIntercept === "function") {
          options.onCTBIntercept(u.id);
          return;
        }
        if (canSwapHere && typeof options.onCTBSwap === "function") {
          options.onCTBSwap(u.id);
          return;
        }
        playSfx("tick", 660, 0.04, 0.04); doHaptic(8);
        if (typeof options.onSelectUnit === "function") {
          options.onSelectUnit(u.id, true);
        } else {
          renderBottomUnitHud(u);
        }
      });
      dom.ctbStrip.appendChild(btn);
    });

    dom.ctbStrip.scrollLeft = savedScroll;
    setupCTBFallbackObserver();
  }

  // ---- 9-Hero Compact Scrollable Deploy Roster ----
  function renderDeployRoster(allies, selectedUnitId, visible = true) {
    if (!dom.deployRoster) return;
    if (!visible) return;
    dom.deployRoster.innerHTML = "";
    const list = Array.isArray(allies) ? allies : [];
    for (const u of list) {
      const isSel = u.id === selectedUnitId;
      const btn = doc.createElement("button");
      btn.type = "button";
      btn.dataset.unitId = u.id;
      btn.setAttribute("aria-label", `${u.name} ${u.placed ? "배치됨" : "미배치"}`);
      btn.className = `tac-btn tac-chamfer relative w-[40px] h-11 sm:w-[46px] sm:h-[52px] p-0.5 border overflow-hidden cursor-pointer shrink-0 ${
        isSel ? "border-[#f2c94c] bg-[#f2c94c]/25 shadow-[0_0_12px_rgba(242,201,76,0.45)]"
          : u.placed ? "border-[#10b981]/75 bg-[#0d1d1a]"
          : "border-amber-400/60 bg-[#1e1810]"
      }`;
      btn.innerHTML = `
        <img src="${escHtml(getPortraitSrc(u))}" alt="" class="w-full h-full object-cover object-top" />
        <span class="absolute inset-x-0 bottom-0 bg-black/80 text-[9px] sm:text-[10px] font-bold text-center text-white leading-tight py-0.5 truncate">${escHtml(u.name)}</span>
        ${u.placed
          ? `<span class="absolute top-0.5 right-0.5 w-3.5 h-3.5 flex items-center justify-center bg-[#10b981] text-[#04120c] text-[9px] font-black tac-chamfer">✓</span>`
          : `<span class="absolute top-0.5 right-0.5 w-2 h-2 rounded-full bg-amber-400"></span>`}
      `;
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        playSfx("tick", 680, 0.04, 0.04); doHaptic(8);
        if (typeof options.onSelectDeployUnit === "function") options.onSelectDeployUnit(u.id, Boolean(u.placed));
      });
      dom.deployRoster.appendChild(btn);
    }
  }

  // ---- 72x72 Minimap Pips (3 Battalions + Boss Royal Guard, fallback to Squads) ----
  function renderMinimapPips(battleArg) {
    if (!dom.minimapSquadPips) return;
    const battle = battleArg || (typeof options.getState === "function" ? options.getState() : null);
    if (!battle) return;
    dom.minimapSquadPips.innerHTML = "";

    const livingEnemies = (battle.units || []).filter((u) => u.team === "enemy" && u.hp > 0 && u.placed !== false);
    let remaining = 0;

    if (battle.battalions && Object.keys(battle.battalions).length > 0) {
      const bats = Object.values(battle.battalions);
      bats.forEach((bat, idx) => {
        const members = livingEnemies.filter((u) => u.battalionId === bat.id);
        const cleared = members.length === 0 || Boolean(bat.cleared);
        if (!cleared) remaining++;
        const isBossBat = Boolean(bat.isBoss || bat.id === "b4" || members.some((m) => m.isBoss));
        const alerted = Boolean(bat.alerted) || members.some((m) => battle.squads?.[m.squadId]?.alerted);
        const pip = doc.createElement("button");
        pip.type = "button";
        pip.setAttribute("aria-label", bat.name || `군단 ${idx + 1}`);
        pip.title = `${bat.name || `군단 ${idx + 1}`} (${members.length})`;
        pip.className = `h-5 px-1.5 flex items-center justify-center gap-1 font-mono text-[10px] font-bold tac-chamfer border cursor-pointer transition-transform active:scale-95 tabular-nums ${
          cleared ? "bg-slate-900/60 border-slate-800 text-slate-600 line-through"
            : isBossBat ? "bg-amber-950/90 border-[#f2c94c]/80 text-[#fde047]"
            : alerted ? "bg-rose-950/90 border-rose-400 text-rose-200"
            : "bg-slate-900/90 border-slate-700 text-slate-300"
        }`;
        const tag = isBossBat ? "♛" : `B${idx + 1}`;
        pip.innerHTML = `<span class="w-1.5 h-1.5 rounded-full shrink-0" style="background:${cleared ? "#334155" : (bat.color || (isBossBat ? "#f2c94c" : "#f43f5e"))}"></span><span>${tag}</span><span class="opacity-85">${members.length}</span>`;
        pip.addEventListener("click", (e) => {
          e.stopPropagation();
          playSfx("tick", 620, 0.04, 0.04); doHaptic(8);
          const leader = members.find((m) => m.isBoss || m.commandTier === 1) || members[0];
          const gx = leader ? leader.gx : (bat.cx ?? 36);
          const gy = leader ? leader.gy : (bat.cy ?? 20);
          if (typeof options.onFocusTile === "function") options.onFocusTile(gx, gy);
        });
        dom.minimapSquadPips.appendChild(pip);
      });
    } else if (battle.squads) {
      for (const sq of Object.values(battle.squads)) {
        const alive = livingEnemies.filter((u) => u.squadId === sq.id);
        const cleared = alive.length === 0 || Boolean(sq.cleared);
        if (!cleared) remaining++;
        const pip = doc.createElement("button");
        pip.type = "button";
        pip.setAttribute("aria-label", sq.name || sq.id);
        pip.title = sq.name || sq.id;
        pip.className = `w-6 h-5 flex items-center justify-center font-mono text-[10px] font-bold tac-chamfer border cursor-pointer transition-transform active:scale-95 tabular-nums ${
          cleared ? "bg-slate-900/60 border-slate-800 text-slate-600 line-through"
            : sq.alerted ? "bg-rose-950/90 border-rose-400 text-rose-200"
            : "bg-slate-900/90 border-slate-700 text-slate-300"
        }`;
        pip.innerHTML = `<span class="w-1.5 h-1.5 rounded-full mr-1" style="background:${cleared ? "#334155" : (sq.color || "#f43f5e")}"></span>${alive.length}`;
        pip.addEventListener("click", (e) => {
          e.stopPropagation();
          playSfx("tick", 620, 0.04, 0.04); doHaptic(8);
          const gx = alive.length > 0 ? alive[0].gx : sq.cx;
          const gy = alive.length > 0 ? alive[0].gy : sq.cy;
          if (typeof options.onFocusTile === "function") options.onFocusTile(gx, gy);
        });
        dom.minimapSquadPips.appendChild(pip);
      }
    }

    if (dom.minimapAlertCount) dom.minimapAlertCount.textContent = `${remaining}`;
  }

  // ---- Intercept Bar Renderer ----
  function renderInterceptBar(pendingIntercept, visible) {
    if (!dom.interceptBar) return;
    const show = Boolean(visible && pendingIntercept);
    dom.interceptBar.classList.toggle("intercept-hidden", !show);
    if (!show) return;
    if (dom.interceptEnemyLabel) dom.interceptEnemyLabel.textContent = `${pendingIntercept.enemy?.name || "적"} 선공`;
    if (dom.interceptActions) {
      dom.interceptActions.innerHTML = "";
      for (const ally of (pendingIntercept.allies || [])) {
        const btn = doc.createElement("button");
        btn.type = "button";
        btn.className = "tac-btn tac-chamfer px-2.5 py-1 bg-amber-500/20 border border-amber-400/80 text-xs font-extrabold text-amber-200 cursor-pointer whitespace-nowrap shrink-0";
        btn.textContent = `⚡ ${ally.name} 끼어들기 (피로)`;
        btn.addEventListener("click", (e) => {
          e.stopPropagation();
          if (typeof options.onCTBIntercept === "function") options.onCTBIntercept(ally.id);
        });
        dom.interceptActions.appendChild(btn);
      }
    }
  }

  // ---- Non-Numeric Forecast Card (ZERO digits, ZERO grade words; supports units & destructible obstacles!) ----
  function appendNonNumericForecastChips(modsList) {
    if (!dom.fcMods) return;
    const seen = new Set();
    const cmap = {
      good: "border-emerald-500/55 text-emerald-300",
      bad:  "border-rose-500/55 text-rose-300",
      crit: "border-amber-400/75 text-amber-200 font-bold",
      buff: "border-cyan-500/55 text-cyan-200",
      info: "border-slate-600 text-slate-300",
    };
    for (const m of (modsList || [])) {
      // Defensively strip ALL digits, numeric signs, parenthetical numbers so #forecast-card stays 100% digit-free!
      const clean = String(m?.label || "")
        .replace(/\s*\([^)]*\)/g, "")
        .replace(/[0-9%+\-×]+/g, "")
        .replace(/\s+/g, " ")
        .trim();
      if (!clean || seen.has(clean)) continue;
      seen.add(clean);
      if (seen.size > 6) break;
      const chip = doc.createElement("span");
      chip.className = `px-1.5 py-0.5 bg-black/55 border text-[10px] leading-none ${cmap[m.kind] || cmap.info}`;
      chip.textContent = clean;
      dom.fcMods.appendChild(chip);
    }
  }

  function renderForecastCard(action, summary, opts = {}) {
    if (!dom.forecastCard) return;
    if (!action || !summary) {
      dom.forecastCard.classList.add("clash-hidden", "pointer-events-none");
      dom.forecastCard.classList.remove("pointer-events-auto");
      if (dom.fcConfirmRow) dom.fcConfirmRow.classList.add("hidden");
      return;
    }

    const { AFFINITY_DEFS, ARMOR_DEFS } = getDefs();
    const isLocked = Boolean(opts.isLocked);
    dom.forecastCard.classList.remove("clash-hidden");
    dom.forecastCard.classList.toggle("pointer-events-auto", isLocked);
    dom.forecastCard.classList.toggle("pointer-events-none", !isLocked);
    if (dom.fcConfirmRow) dom.fcConfirmRow.classList.toggle("hidden", !isLocked);
    if (isLocked && dom.btnFcConfirm) {
      dom.btnFcConfirm.textContent = action.isUltimate ? "★ 발동"
        : (["heal", "buff", "aegis", "item"].includes(action.type) || action.createSmoke) ? "사용"
        : (summary.kind === "obstacle" ? "파괴" : "공격");
    }

    const skIcon = getSkillIconSrc(action);
    if (dom.fcSkillIcon) {
      if (skIcon) {
        dom.fcSkillIcon.src = skIcon;
        dom.fcSkillIcon.classList.remove("hidden");
      } else {
        dom.fcSkillIcon.classList.add("hidden");
      }
    }
    if (dom.fcSkillName) dom.fcSkillName.textContent = action.name || "";

    const aff = AFFINITY_DEFS[action.affinity || "slash"];
    if (dom.fcAffinityBadge) {
      if (aff) {
        dom.fcAffinityBadge.classList.remove("hidden");
        dom.fcAffinityBadge.textContent = aff.label;
        dom.fcAffinityBadge.style.borderColor = `${aff.color}99`;
        dom.fcAffinityBadge.style.color = aff.color;
      } else {
        dom.fcAffinityBadge.classList.add("hidden");
      }
    }

    if (dom.fcMods) dom.fcMods.innerHTML = "";

    if (summary.kind === "obstacle" && summary.obstacle) {
      const obs = summary.obstacle;
      const prev = summary.preview || {};
      if (dom.fcTargetName) dom.fcTargetName.textContent = obs.name || "구조물";
      if (dom.fcTargetArmor) {
        dom.fcTargetArmor.classList.remove("hidden");
        dom.fcTargetArmor.textContent = "구조물";
        dom.fcTargetArmor.style.color = "#f59e0b";
      }
      if (dom.fcKillBadge) {
        dom.fcKillBadge.textContent = "파괴";
        dom.fcKillBadge.classList.toggle("hidden", !prev.willDestroy);
      }
      if (dom.fcHpWrap && dom.fcHpCurrent && dom.fcHpAfter) {
        dom.fcHpWrap.classList.remove("hidden");
        const maxHp = Math.max(1, obs.maxHp || 100);
        dom.fcHpCurrent.style.width = `${clampNum((obs.hp / maxHp) * 100, 0, 100)}%`;
        dom.fcHpCurrent.style.backgroundColor = "#f59e0b";
        dom.fcHpAfter.style.width = `${clampNum(((prev.afterHp ?? obs.hp) / maxHp) * 100, 0, 100)}%`;
        dom.fcHpAfter.style.backgroundColor = "#10b981";
      }
      appendNonNumericForecastChips(prev.mods || [{ label: "구조물 타격", kind: "info" }]);
    } else if (summary.kind === "single" && summary.target && summary.preview) {
      const target = summary.target;
      const prev = summary.preview;
      const tArm = ARMOR_DEFS[target.armor];
      if (dom.fcTargetName) dom.fcTargetName.textContent = target.name || "";
      if (dom.fcTargetArmor) {
        if (tArm) {
          dom.fcTargetArmor.classList.remove("hidden");
          dom.fcTargetArmor.textContent = tArm.label;
          dom.fcTargetArmor.style.color = tArm.color;
        } else {
          dom.fcTargetArmor.classList.add("hidden");
        }
      }
      if (dom.fcKillBadge) {
        dom.fcKillBadge.textContent = "격파";
        dom.fcKillBadge.classList.toggle("hidden", prev.isHeal || !prev.willKill);
      }
      if (dom.fcHpWrap && dom.fcHpCurrent && dom.fcHpAfter) {
        dom.fcHpWrap.classList.remove("hidden");
        const maxHp = Math.max(1, target.maxHp || 1);
        if (prev.isHeal) {
          dom.fcHpCurrent.style.width = `${clampNum((prev.afterHp / maxHp) * 100, 0, 100)}%`;
          dom.fcHpCurrent.style.backgroundColor = "#38bdf8";
          dom.fcHpAfter.style.width = `${clampNum((target.hp / maxHp) * 100, 0, 100)}%`;
          dom.fcHpAfter.style.backgroundColor = "#10b981";
        } else {
          dom.fcHpCurrent.style.width = `${clampNum((target.hp / maxHp) * 100, 0, 100)}%`;
          dom.fcHpCurrent.style.backgroundColor = "#f43f5e";
          dom.fcHpAfter.style.width = `${clampNum((prev.afterHp / maxHp) * 100, 0, 100)}%`;
          dom.fcHpAfter.style.backgroundColor = "#10b981";
        }
      }
      appendNonNumericForecastChips(prev.mods);
    } else {
      if (dom.fcTargetArmor) dom.fcTargetArmor.classList.add("hidden");
      const isSupport = ["buff", "heal", "aegis", "item"].includes(action.type) || Boolean(summary.isSmoke);
      if (summary.isSmoke) {
        if (dom.fcTargetName) dom.fcTargetName.textContent = "연막 지대";
        if (dom.fcKillBadge) dom.fcKillBadge.classList.add("hidden");
        if (dom.fcHpWrap) dom.fcHpWrap.classList.add("hidden");
        appendNonNumericForecastChips(summary.primaryPreview ? summary.primaryPreview.mods : [{ label: "연막 전개", kind: "buff" }]);
      } else if (isSupport) {
        if (dom.fcTargetName) dom.fcTargetName.textContent = (summary.allyTargets?.length || 0) > 0 ? "아군 진형" : "범위 보조";
        if (dom.fcKillBadge) dom.fcKillBadge.classList.add("hidden");
        if (dom.fcHpWrap) dom.fcHpWrap.classList.add("hidden");
        const sMods = [];
        if (action.applyGuard) sMods.push({ label: "철벽", kind: "buff" });
        if (action.applyCalm) sMods.push({ label: "냉정", kind: "buff" });
        if (action.reviveReduce || action.respawnReduce) sMods.push({ label: "복귀 단축", kind: "crit" });
        if (action.applyArmorBreak) sMods.push({ label: "적 파갑", kind: "crit" });
        if (action.applySlow) sMods.push({ label: "적 둔화", kind: "info" });
        appendNonNumericForecastChips(sMods);
      } else {
        const enemies = summary.enemyTargets || [];
        if (dom.fcTargetName) {
          dom.fcTargetName.textContent = enemies.length === 1 ? enemies[0].name : enemies.length > 1 ? `${enemies[0].name} 외` : "범위 지정";
        }
        if (dom.fcKillBadge) {
          dom.fcKillBadge.textContent = "격파";
          dom.fcKillBadge.classList.toggle("hidden", !summary.killCount);
        }
        if (summary.primaryTarget && summary.primaryPreview && enemies.length === 1 && dom.fcHpWrap && dom.fcHpCurrent && dom.fcHpAfter) {
          const pt = summary.primaryTarget;
          const pp = summary.primaryPreview;
          const maxHp = Math.max(1, pt.maxHp || 1);
          dom.fcHpWrap.classList.remove("hidden");
          dom.fcHpCurrent.style.width = `${clampNum((pt.hp / maxHp) * 100, 0, 100)}%`;
          dom.fcHpCurrent.style.backgroundColor = "#f43f5e";
          dom.fcHpAfter.style.width = `${clampNum((pp.afterHp / maxHp) * 100, 0, 100)}%`;
          dom.fcHpAfter.style.backgroundColor = "#10b981";
        } else if (dom.fcHpWrap) {
          dom.fcHpWrap.classList.add("hidden");
        }
        if (summary.primaryPreview) {
          appendNonNumericForecastChips(summary.primaryPreview.mods);
        } else {
          const fallbackMods = [];
          if (action.applyArmorBreak) fallbackMods.push({ label: "파갑", kind: "info" });
          if (action.applyBurn) fallbackMods.push({ label: "화상", kind: "crit" });
          if (action.applySlow) fallbackMods.push({ label: "둔화", kind: "info" });
          if (action.applyIllusion) fallbackMods.push({ label: "환각", kind: "info" });
          appendNonNumericForecastChips(fallbackMods);
        }
      }
    }
  }

  // ---- Wire Built-in Listeners (Center Hub, [상세] Button, Native <dialog> Fallbacks, Settings Anchor Fallback) ----
  const cleanups = [];
  const on = (el, ev, fn, opts) => {
    if (!el) return;
    el.addEventListener(ev, fn, opts);
    cleanups.push(() => el.removeEventListener(ev, fn, opts));
  };

  on(dom.hexCenterHub, "click", (e) => {
    e.stopPropagation();
    const flow = typeof options.getFlow === "function" ? options.getFlow() : "player";
    if (flow !== "player") return;
    if (state.hexRing !== "root") {
      playSfx("tick", 480, 0.04, 0.045); doHaptic(8);
      switchHexRing("root");
    } else {
      playSfx("tick", 420, 0.035, 0.04); doHaptic(8);
      closeHexMenu();
    }
  });

  on(dom.btnOpenDetailModal, "click", (e) => {
    e.stopPropagation();
    playSfx("tick", 680, 0.04, 0.045); doHaptic(8);
    openDetailModal();
  });

  on(dom.btnDetailClose, "click", (e) => {
    e.stopPropagation();
    playSfx("tick", 420, 0.035, 0.04); doHaptic(8);
    closeDetailModal();
  });

  // MWG Native <dialog> light-dismiss fallback (Safari without closedby) & top-layer exit animation routing
  if (dom.unitDetailModal) {
    on(dom.unitDetailModal, "cancel", (e) => {
      e.preventDefault();
      closeDetailModal();
    });
    on(dom.unitDetailModal, "close", () => {
      dom.unitDetailModal.returnValue = "";
      if (typeof options.onDetailModalChange === "function") options.onDetailModalChange(false, state.detailUnitId);
    });

    const hasClosedBy = typeof HTMLDialogElement !== "undefined" && ("closedBy" in HTMLDialogElement.prototype);
    if (!hasClosedBy) {
      let pressedOutside = false;
      const isOutside = (ev) => {
        const r = dom.unitDetailModal.getBoundingClientRect();
        return ev.clientX < r.left || ev.clientX > r.right || ev.clientY < r.top || ev.clientY > r.bottom;
      };
      on(dom.unitDetailModal, "pointerdown", (ev) => { pressedOutside = isOutside(ev); });
      on(dom.unitDetailModal, "pointerup", (ev) => {
        if (pressedOutside && isOutside(ev)) {
          pressedOutside = false;
          closeDetailModal();
        }
      });
    }
  }

  // Settings popover positioning fallback when CSS Anchor Positioning (position-area) is unavailable
  if (dom.settingsPopover && dom.btnSettings && typeof window !== "undefined" && !window.CSS?.supports?.("position-area: bottom")) {
    on(dom.settingsPopover, "beforetoggle", (ev) => {
      if (ev.newState === "open") {
        const r = dom.btnSettings.getBoundingClientRect();
        dom.settingsPopover.style.position = "fixed";
        dom.settingsPopover.style.top = `${Math.round(r.bottom + 8)}px`;
        dom.settingsPopover.style.right = `${Math.max(10, Math.round(window.innerWidth - r.right))}px`;
        dom.settingsPopover.style.left = "auto";
      }
    });
  }

  // Horizontal mouse-wheel convenience on CTB strip
  on(dom.ctbStrip, "wheel", (e) => {
    if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
      e.preventDefault();
      e.stopPropagation();
      dom.ctbStrip.scrollLeft += e.deltaY * 0.9;
    }
  }, { passive: false });

  function destroy() {
    hideSkillTooltip(true);
    hideHoverTag();
    if (state.ctbObserver) { state.ctbObserver.disconnect(); state.ctbObserver = null; }
    for (const off of cleanups) off();
    cleanups.length = 0;
  }

  return {
    dom,
    cursors: SVG_CURSORS_V9,
    resolveCursorKey: resolveV9CursorKey,
    applyCanvasCursor,

    // Hex Radial Menu (Click-to-open ONLY)
    isHexOpen: () => state.hexOpen,
    getHexRing: () => state.hexRing,
    openHexMenu,
    closeHexMenu,
    toggleHexMenu,
    switchHexRing,
    renderHexRadialMenu,
    positionHexMenu,

    // 250ms Action Tooltip
    scheduleSkillTooltip,
    hideSkillTooltip,
    buildActionTooltipData,

    // Floating Hover Nameplate
    updateHoverTag,
    hideHoverTag,

    // Bottom-Left Numeric Resource HUD + Respawn Strip
    renderBottomUnitHud,
    renderRespawnStrip,

    // Centered Detailed Stats & Multi-Factor Coefficient Modal
    openDetailModal,
    closeDetailModal,
    isDetailModalOpen,
    refreshDetailModal,

    // Upgraded v9 HUD Renderers
    renderCTBRibbon,
    renderDeployRoster,
    renderMinimapPips,
    renderInterceptBar,
    renderForecastCard,

    destroy,
  };
}

if (typeof window !== "undefined") {
  window.SVG_CURSORS_V9 = SVG_CURSORS_V9;
  window.resolveV9CursorKey = resolveV9CursorKey;
  window.createV9UIController = createV9UIController;
}

if (typeof module !== "undefined" && module.exports) {
  module.exports = {
    SVG_CURSORS_V9,
    resolveV9CursorKey,
    createV9UIController,
  };
}
