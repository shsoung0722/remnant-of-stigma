#!/usr/bin/env python3
"""
Process 16 new lore-friendly v10 placeable battlefield props (Blackstar Citadel & Stigma Order)
into optimized RGBA WebPs + public/assets/v10_props_manifest.json + dark-checkerboard QA contact sheet.
"""

import glob
import json
import os
from collections import deque
from PIL import Image, ImageDraw

ARTIFACT_DIR = "/home/antigravity/.gemini/jetski/brain/v1/default/jetski_remote_agents_3p_devbox/e8dedf61-ac22-4667-9d25-4fec95a5f273"
SCRATCH_DIR = os.path.join(ARTIFACT_DIR, "scratch")
REPO_ROOT = "/home/antigravity/genesis-prototype"

OUT_DIR = os.path.join(REPO_ROOT, "public", "assets", "webp", "props_v10")
MANIFEST_PATH = os.path.join(REPO_ROOT, "public", "assets", "v10_props_manifest.json")

# (key, glob_pattern, max_dim, category, title_ko, destructible, is_ground, protect_glow, foot_y_bias)
PROP_SPECS = [
    # 1. Citadel Structures & Fortifications (Walls / Bastions / Pillars)
    ("blackstar_obelisk",     "v10_prop_blackstar_obelisk_*.jpg", 512, "pillar",    "흑성 저주 오벨리스크", False, False, True,  0.0),
    ("stigma_shrine",         "v10_prop_stigma_shrine_*.jpg",     512, "pillar",    "성흔 수호 제단",       False, False, True,  0.0),
    ("bastion_corner_tower",  "v10_prop_bastion_tower_*.jpg",     512, "wall",      "성채 모서리 망루탑",   False, False, False, 0.0),
    ("iron_portcullis_arch",  "v10_prop_portcullis_arch_*.jpg",   512, "wall",      "흑철 성문 아치",       False, False, False, 0.0),
    # 2. Destructible Siege Obstacles
    ("cheval_de_frise",       "v10_prop_cheval_de_frise_*.jpg",   512, "obstacle",  "철가시 거마창",        True,  False, False, 0.0),
    ("siege_shield_wall",     "v10_prop_pavise_wall_*.jpg",       512, "obstacle",  "제국 공성 파비스",     True,  False, False, 0.0),
    ("alchemy_powder_keg",    "v10_prop_powder_kegs_*.jpg",       512, "obstacle",  "연금 화약통 적재",     True,  False, True,  0.0),
    ("blackstar_ward_crystal","v10_prop_ward_crystal_*.jpg",      512, "obstacle",  "흑성 결계 수정탑",     True,  False, True,  0.0),
    # 3. Siege Engines & War Camp Landmarks
    ("siege_ballista",        "v10_prop_siege_ballista_*.jpg",    512, "prop",      "제국 공성 노포",       False, False, False, 0.0),
    ("siege_catapult",        "v10_prop_siege_catapult_*.jpg",    512, "prop",      "공성 투석기",          False, False, False, 0.0),
    ("war_command_table",     "v10_prop_command_table_*.jpg",     512, "prop",      "야전 작전 지도 탁자",  False, False, True,  0.0),
    ("supply_wagon",          "v10_prop_supply_wagon_*.jpg",      512, "prop",      "성흔 군수 보급 마차",  False, False, False, 0.0),
    # 4. Citadel Landmarks & Floor Magic Sigil
    ("imperial_throne",       "v10_prop_imperial_throne_*.jpg",   512, "prop",      "흑갑 패왕의 옥좌",     False, False, False, 0.0),
    ("fallen_knight_memorial","v10_prop_fallen_memorial_*.jpg",   512, "prop",      "전사자의 검무덤",      False, False, True,  0.0),
    ("iron_cage_gallows",     "v10_prop_iron_cage_*.jpg",         512, "prop",      "흑성 철제 감옥대",     False, False, False, 0.0),
    ("stigma_sigil",          "v10_prop_stigma_sigil_*.jpg",      480, "floor",     "고대 성흔 마법진",     False, True,  True,  0.0),
]


def find_latest_file(pattern):
    matches = sorted(glob.glob(os.path.join(ARTIFACT_DIR, pattern)))
    if not matches:
        raise FileNotFoundError(f"No source file found matching {pattern} in {ARTIFACT_DIR}")
    return matches[-1]


def is_white_bg(r, g, b, strict=False):
    mx = max(r, g, b)
    mn = min(r, g, b)
    sat = mx - mn
    if strict:
        return mn >= 238 and sat <= 12
    return mn >= 224 and sat <= 20


def remove_white_bg_and_defringe(crop_img, protect_glow=False):
    """
    Flood-fill remove solid #FFFFFF background + enclosed white background holes
    surrounded by dark ink outlines, then perform 2-pass alpha-matte color decontamination
    against pure white so there is zero white halo on dark stone terrain.
    """
    rgba = crop_img.convert("RGBA")
    w, h = rgba.size
    px = rgba.load()

    removed = [[False] * w for _ in range(h)]
    q = deque()

    def try_seed(x, y):
        if not removed[y][x] and is_white_bg(*px[x, y][:3], strict=False):
            removed[y][x] = True
            q.append((x, y))

    for x in range(w):
        try_seed(x, 0)
        try_seed(x, h - 1)
    for y in range(h):
        try_seed(0, y)
        try_seed(w - 1, y)

    while q:
        x, y = q.popleft()
        for nx, ny in ((x - 1, y), (x + 1, y), (x, y - 1), (x, y + 1)):
            if 0 <= nx < w and 0 <= ny < h and not removed[ny][nx]:
                if is_white_bg(*px[nx, ny][:3], strict=False):
                    removed[ny][nx] = True
                    q.append((nx, ny))

    # Enclosed white background gaps (between cage bars, wheel spokes, portcullis grate, gothic arches)
    visited = [[False] * w for _ in range(h)]
    for y in range(h):
        for x in range(w):
            if removed[y][x] or visited[y][x] or not is_white_bg(*px[x, y][:3], strict=True):
                continue
            comp = []
            border_lums = []
            border_sats = []
            cq = deque([(x, y)])
            visited[y][x] = True
            while cq:
                cx, cy = cq.popleft()
                comp.append((cx, cy))
                for nx, ny in ((cx - 1, cy), (cx + 1, cy), (cx, cy - 1), (cx, cy + 1)):
                    if 0 <= nx < w and 0 <= ny < h and not removed[ny][nx]:
                        if not visited[ny][nx] and is_white_bg(*px[nx, ny][:3], strict=True):
                            visited[ny][nx] = True
                            cq.append((nx, ny))
                        elif not is_white_bg(*px[nx, ny][:3], strict=True):
                            br, bg, bb, _ = px[nx, ny]
                            border_lums.append(0.299 * br + 0.587 * bg + 0.114 * bb)
                            border_sats.append(max(br, bg, bb) - min(br, bg, bb))
            if len(comp) >= 6:
                mean_border = (sum(border_lums) / len(border_lums)) if border_lums else 255.0
                mean_sat = (sum(border_sats) / len(border_sats)) if border_sats else 0.0
                if protect_glow:
                    # Only clear enclosed holes framed by dark outlines / muted stone, NOT bright colored glow cores
                    is_hole = (mean_border < 172.0 and mean_sat < 55.0) or (len(comp) >= 120 and mean_border < 210.0 and mean_sat < 35.0)
                else:
                    is_hole = mean_border < 178.0 or len(comp) >= 45
                if is_hole:
                    hole_q = deque(comp)
                    for cx, cy in comp:
                        removed[cy][cx] = True
                    while hole_q:
                        cx, cy = hole_q.popleft()
                        for nx, ny in ((cx - 1, cy), (cx + 1, cy), (cx, cy - 1), (cx, cy + 1)):
                            if 0 <= nx < w and 0 <= ny < h and not removed[ny][nx]:
                                if is_white_bg(*px[nx, ny][:3], strict=False):
                                    removed[ny][nx] = True
                                    hole_q.append((nx, ny))

    for y in range(h):
        for x in range(w):
            if removed[y][x]:
                px[x, y] = (0, 0, 0, 0)

    # Discard tiny stray JPEG dust specks
    fg_vis = [[False] * w for _ in range(h)]
    comps = []
    for y in range(h):
        for x in range(w):
            if fg_vis[y][x] or px[x, y][3] == 0:
                continue
            comp = []
            fq = deque([(x, y)])
            fg_vis[y][x] = True
            while fq:
                cx, cy = fq.popleft()
                comp.append((cx, cy))
                for nx, ny in (
                    (cx - 1, cy), (cx + 1, cy), (cx, cy - 1), (cx, cy + 1),
                    (cx - 1, cy - 1), (cx + 1, cy - 1), (cx - 1, cy + 1), (cx + 1, cy + 1),
                ):
                    if 0 <= nx < w and 0 <= ny < h and not fg_vis[ny][nx] and px[nx, ny][3] > 0:
                        fg_vis[ny][nx] = True
                        fq.append((nx, ny))
            comps.append(comp)

    if comps:
        max_len = max(len(c) for c in comps)
        for c in comps:
            if len(c) < 28 and len(c) < max_len * 0.005:
                for cx, cy in c:
                    px[cx, cy] = (0, 0, 0, 0)

    # 2-pass alpha matte & white-halo color decontamination on boundary pixels
    for pass_idx in range(2):
        dist_map = [[9] * w for _ in range(h)]
        dq = deque()
        for y in range(h):
            for x in range(w):
                if px[x, y][3] == 0:
                    dist_map[y][x] = 0
                    dq.append((x, y))
        while dq:
            x, y = dq.popleft()
            if dist_map[y][x] >= 2:
                continue
            nd = dist_map[y][x] + 1
            for nx, ny in ((x - 1, y), (x + 1, y), (x, y - 1), (x, y + 1)):
                if 0 <= nx < w and 0 <= ny < h and dist_map[ny][nx] > nd:
                    dist_map[ny][nx] = nd
                    dq.append((nx, ny))

        for y in range(h):
            for x in range(w):
                d = dist_map[y][x]
                if d not in (1, 2):
                    continue
                r, g, b, a = px[x, y]
                if a == 0:
                    continue
                lum = 0.299 * r + 0.587 * g + 0.114 * b
                sat = max(r, g, b) - min(r, g, b)

                if d == 1:
                    if lum >= 214 and sat <= 28:
                        px[x, y] = (0, 0, 0, 0)
                        continue
                    if lum > 82:
                        base_dark = 30.0 if sat <= 28 else 48.0
                        alpha_est = max(0.0, min(1.0, (242.0 - lum) / (242.0 - base_dark)))
                        if alpha_est < 0.08:
                            px[x, y] = (0, 0, 0, 0)
                            continue
                        inv = 1.0 - alpha_est
                        nr = max(0, min(255, int(round((r - inv * 255.0) / max(alpha_est, 0.22)))))
                        ng = max(0, min(255, int(round((g - inv * 255.0) / max(alpha_est, 0.22)))))
                        nb = max(0, min(255, int(round((b - inv * 255.0) / max(alpha_est, 0.22)))))
                        na = min(a, int(round(alpha_est * 255.0)))
                        px[x, y] = (nr, ng, nb, na)
                elif d == 2 and pass_idx == 0:
                    if lum > 175 and sat <= 22:
                        alpha_est = max(0.25, min(1.0, (248.0 - lum) / 140.0))
                        inv = 1.0 - alpha_est
                        nr = max(0, min(255, int(round((r - inv * 255.0) / max(alpha_est, 0.35)))))
                        ng = max(0, min(255, int(round((g - inv * 255.0) / max(alpha_est, 0.35)))))
                        nb = max(0, min(255, int(round((b - inv * 255.0) / max(alpha_est, 0.35)))))
                        px[x, y] = (nr, ng, nb, min(a, int(round(alpha_est * 255.0))))

    return rgba


def trim_rgba(rgba, margin=4):
    w, h = rgba.size
    px = rgba.load()
    min_x, min_y, max_x, max_y = w, h, -1, -1
    for y in range(h):
        for x in range(w):
            if px[x, y][3] > 18:
                if x < min_x: min_x = x
                if x > max_x: max_x = x
                if y < min_y: min_y = y
                if y > max_y: max_y = y
    if max_x < min_x:
        raise RuntimeError("Empty image after background removal!")
    crop = rgba.crop((
        max(0, min_x - margin),
        max(0, min_y - margin),
        min(w, max_x + 1 + margin),
        min(h, max_y + 1 + margin),
    ))
    return crop


def measure_transparency_ratio(rgba):
    w, h = rgba.size
    px = rgba.load()
    trans = 0
    total = w * h
    for y in range(h):
        for x in range(w):
            if px[x, y][3] < 24:
                trans += 1
    return round(trans / float(total), 4) if total else 0.0


def measure_prop_anchor(trimmed, is_ground=False, key=""):
    w, h = trimmed.size
    px = trimmed.load()
    if is_ground:
        return round(w / 2.0, 2), round(h * 0.50, 2)
    # Special isometric base footprints whose visual center sits slightly higher than lowest tip
    if key == "iron_portcullis_arch":
        # Two piers span NW-SE; center of the archway ground midpoint sits around (0.48w, 0.74h)
        return round(w * 0.48, 2), round(h * 0.74, 2)
    if key == "iron_cage_gallows":
        # Stone base is on the left, cage hangs right; anchor visually balances the base near (0.40w, 0.90h)
        return round(w * 0.40, 2), round(h * 0.91, 2)
    if key in ("cheval_de_frise", "siege_shield_wall"):
        # Diagonal NW-SE barricade; center of its ground footprint lies near (0.50w, 0.78h)
        return round(w * 0.50, 2), round(h * 0.78, 2)
    if key == "supply_wagon":
        # Hitch shafts extend SW; wagon wheel center sits near (0.54w, 0.76h)
        return round(w * 0.54, 2), round(h * 0.76, 2)

    mid_lo = int(w * 0.42)
    mid_hi = max(mid_lo + 1, int(w * 0.58))
    best_y = int(h * 0.88)
    for y in range(h - 1, -1, -1):
        if any(px[x, y][3] > 96 for x in range(mid_lo, mid_hi)):
            best_y = y
            break
    return round(w / 2.0, 2), round(float(best_y), 2)


def draw_checkerboard(canvas, x0, y0, w, h, cell=12):
    draw = ImageDraw.Draw(canvas)
    c1 = (38, 43, 52, 255)
    c2 = (26, 30, 38, 255)
    for y in range(y0, y0 + h, cell):
        for x in range(x0, x0 + w, cell):
            c = c1 if ((x - x0) // cell + (y - y0) // cell) % 2 == 0 else c2
            draw.rectangle([x, y, min(x + cell - 1, x0 + w - 1), min(y + cell - 1, y0 + h - 1)], fill=c)


def main():
    os.makedirs(OUT_DIR, exist_ok=True)
    os.makedirs(SCRATCH_DIR, exist_ok=True)

    manifest_props = {}
    qa_entries = []

    for key, pattern, max_dim, category, title_ko, destructible, is_ground, protect_glow, _bias in PROP_SPECS:
        src_path = find_latest_file(pattern)
        raw = Image.open(src_path).convert("RGBA")
        rgba = remove_white_bg_and_defringe(raw, protect_glow=protect_glow)
        trimmed = trim_rgba(rgba, margin=4)

        w, h = trimmed.size
        scale = min(1.0, max_dim / float(max(w, h)))
        if scale < 1.0:
            trimmed = trimmed.resize(
                (max(1, int(round(w * scale))), max(1, int(round(h * scale)))),
                Image.Resampling.LANCZOS,
            )

        out_name = f"prop_{key}.webp"
        out_path = os.path.join(OUT_DIR, out_name)
        trimmed.save(out_path, "WEBP", quality=84, method=6)

        ax, ay = measure_prop_anchor(trimmed, is_ground=is_ground, key=key)
        t_ratio = measure_transparency_ratio(trimmed)
        size_b = os.path.getsize(out_path)

        manifest_props[key] = {
            "src": f"./assets/webp/props_v10/{out_name}",
            "width": trimmed.size[0],
            "height": trimmed.size[1],
            "footAnchorX": ax,
            "footAnchorY": ay,
            "category": category,
            "titleKo": title_ko,
            "destructible": destructible,
            "isGround": is_ground,
            "transparencyRatio": t_ratio,
            "webpBytes": size_b,
        }
        qa_entries.append((key, category, trimmed, ax, ay, t_ratio, size_b))
        print(
            f"[OK] {key:24s} -> {trimmed.size[0]:3d}x{trimmed.size[1]:3d}  "
            f"anchor=({ax:5.1f},{ay:5.1f})  trans={t_ratio:.3f}  {size_b/1024:.1f} KB"
        )

    manifest = {
        "version": "v10",
        "counts": {"props": len(manifest_props)},
        "props": manifest_props,
    }
    with open(MANIFEST_PATH, "w", encoding="utf-8") as f:
        json.dump(manifest, f, ensure_ascii=False, indent=2)

    # Render 4x4 dark-stone checkerboard QA contact sheet with anchor crosshairs
    cols, rows = 4, 4
    cell_w, cell_h = 280, 300
    sheet = Image.new("RGBA", (cols * cell_w, rows * cell_h), (16, 20, 28, 255))
    draw = ImageDraw.Draw(sheet)

    for idx, (key, cat, im, ax, ay, t_ratio, size_b) in enumerate(qa_entries):
        col = idx % cols
        row = idx // cols
        x0 = col * cell_w
        y0 = row * cell_h
        draw_checkerboard(sheet, x0 + 8, y0 + 28, cell_w - 16, cell_h - 48, cell=12)

        box_w = cell_w - 32
        box_h = cell_h - 68
        fit = min(box_w / float(im.size[0]), box_h / float(im.size[1]), 1.0)
        nw = max(1, int(round(im.size[0] * fit)))
        nh = max(1, int(round(im.size[1] * fit)))
        resized = im.resize((nw, nh), Image.Resampling.LANCZOS)
        px = x0 + (cell_w - nw) // 2
        py = y0 + 28 + (cell_h - 48 - nh) // 2
        sheet.alpha_composite(resized, (px, py))

        # Draw gold anchor crosshair
        cx = int(round(px + ax * fit))
        cy = int(round(py + ay * fit))
        draw.line([(cx - 10, cy), (cx + 10, cy)], fill=(250, 204, 21, 255), width=2)
        draw.line([(cx, cy - 10), (cx, cy + 10)], fill=(250, 204, 21, 255), width=2)
        draw.ellipse([cx - 3, cy - 3, cx + 3, cy + 3], fill=(244, 63, 94, 255))

        draw.rectangle([x0 + 8, y0 + 8, x0 + cell_w - 8, y0 + 27], fill=(12, 18, 28, 255))
        draw.text((x0 + 14, y0 + 12), f"{key} [{cat}]", fill=(242, 201, 76, 255))
        draw.text((x0 + 14, y0 + cell_h - 18), f"{im.size[0]}x{im.size[1]}  {size_b/1024:.1f}KB  t={t_ratio:.2f}", fill=(148, 163, 184, 255))
        draw.rectangle([x0 + 8, y0 + 8, x0 + cell_w - 8, y0 + cell_h - 20], outline=(71, 85, 105, 255), width=1)

    qa_path = os.path.join(SCRATCH_DIR, "v10_props_qa_sheet.png")
    sheet.save(qa_path, "PNG")
    print(f"\nManifest written -> {MANIFEST_PATH}")
    print(f"QA sheet written -> {qa_path}")


if __name__ == "__main__":
    main()
