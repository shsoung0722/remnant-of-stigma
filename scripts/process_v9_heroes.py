#!/usr/bin/env python3
"""
Process v9 playable hero assets (priest, crossbow, assassin, pyromancer):
- Slice 2x2 magenta (#FF00FF) chroma-key sprite sheets into SW, NE, attack_SW, attack_NE
- Perform flood-fill + enclosed hole removal + analytical magenta un-premultiplication & despill
- Normalize body height across poses and compute exact foot anchors (footAnchorX, footAnchorY)
- Encode portraits (~360x440), 16:9 ultimate cut-ins (1280x720), and transparent unit sprites to WebP
- Write public/assets/v9_heroes_manifest.json and verify all files & alpha transparency ratios
"""

import json
import math
import os
from collections import deque
from PIL import Image, ImageDraw, ImageOps

REPO_ROOT = "/home/antigravity/genesis-prototype"
ARTIFACT_DIR = "/home/antigravity/.gemini/jetski/brain/65aaa6868a3817efdc84569418c8fb2a"
OUT_WEBP_DIR = os.path.join(REPO_ROOT, "public", "assets", "webp", "heroes_v9")
MANIFEST_PATH = os.path.join(REPO_ROOT, "public", "assets", "v9_heroes_manifest.json")
QA_SHEET_PATH = os.path.join(ARTIFACT_DIR, "scratch", "qa_v9_heroes.png")

HERO_SOURCES = {
    "priest": {
        "nameKo": "베르나 (전투사제)",
        "portrait": os.path.join(ARTIFACT_DIR, "v9_portrait_priest_1797733685381.jpg"),
        "sprites": os.path.join(ARTIFACT_DIR, "v9_sprites_priest_1797733731854.jpg"),
        "cutin": os.path.join(ARTIFACT_DIR, "v9_cutin_priest_1797733769871.jpg"),
        "target_body_h": 204,
        "max_sw_h": 218,
    },
    "crossbow": {
        "nameKo": "카일 (공성석궁병)",
        "portrait": os.path.join(ARTIFACT_DIR, "v9_portrait_crossbow_1797733686225.jpg"),
        "sprites": os.path.join(ARTIFACT_DIR, "v9_sprites_crossbow_1797733728025.jpg"),
        "cutin": os.path.join(ARTIFACT_DIR, "v9_cutin_crossbow_1797733771933.jpg"),
        "target_body_h": 206,
        "max_sw_h": 218,
    },
    "assassin": {
        "nameKo": "세라 (암살척후)",
        "portrait": os.path.join(ARTIFACT_DIR, "v9_portrait_assassin_1797733684760.jpg"),
        "sprites": os.path.join(ARTIFACT_DIR, "v9_sprites_assassin_1797733732165.jpg"),
        "cutin": os.path.join(ARTIFACT_DIR, "v9_cutin_assassin_1797733782295.jpg"),
        "target_body_h": 198,
        "max_sw_h": 212,
    },
    "pyromancer": {
        "nameKo": "이그니스 (화염마도사)",
        "portrait": os.path.join(ARTIFACT_DIR, "v9_portrait_pyromancer_1797733688939.jpg"),
        "sprites": os.path.join(ARTIFACT_DIR, "v9_sprites_pyromancer_1797733734408.jpg"),
        "cutin": os.path.join(ARTIFACT_DIR, "v9_cutin_pyromancer_1797733771853.jpg"),
        "target_body_h": 202,
        "max_sw_h": 226,
    },
}

PORTRAIT_SIZE = (360, 440)
CUTIN_SIZE = (1280, 720)


def detect_magenta_bg(img):
    px = img.load()
    w, h = img.size
    samples = []
    for x in (4, 12, w // 2, w - 5, w - 13):
        for y in (4, 12, h // 2, h - 5, h - 13):
            r, g, b = px[x, y][:3]
            if min(r, b) - g > 140:
                samples.append((r, g, b))
    if not samples:
        return (252.0, 3.0, 251.0)
    return (
        sum(s[0] for s in samples) / len(samples),
        sum(s[1] for s in samples) / len(samples),
        sum(s[2] for s in samples) / len(samples),
    )


def is_magenta_bg(r, g, b, bg_rgb, strict=False):
    dist = math.sqrt((r - bg_rgb[0]) ** 2 + (g - bg_rgb[1]) ** 2 + (b - bg_rgb[2]) ** 2)
    excess = min(r, b) - g
    if strict:
        return dist < 72 or (excess > 135 and g < 75 and r > 175 and b > 175)
    return dist < 90 or (excess > 115 and g < 92 and r > 160 and b > 160)


def find_grid_splits(img, bg_rgb):
    w, h = img.size
    px = img.load()

    best_x, best_x_score = w // 2, 10**9
    for x in range(int(w * 0.40), int(w * 0.60)):
        hits = 0
        for y in range(0, h, 2):
            if not is_magenta_bg(*px[x, y][:3], bg_rgb, strict=True):
                hits += 1
        score = hits * 1000 + abs(x - w // 2)
        if score < best_x_score:
            best_x_score = score
            best_x = x

    best_y, best_y_score = h // 2, 10**9
    for y in range(int(h * 0.40), int(h * 0.60)):
        hits = 0
        for x in range(0, w, 2):
            if not is_magenta_bg(*px[x, y][:3], bg_rgb, strict=True):
                hits += 1
        score = hits * 1000 + abs(y - h // 2)
        if score < best_y_score:
            best_y_score = score
            best_y = y

    return best_x, best_y


def clamp_byte(v):
    if v < 0:
        return 0
    if v > 255:
        return 255
    return int(round(v))


def remove_magenta_bg(crop_img, bg_rgb):
    """
    Remove solid #FF00FF magenta background using:
    1. Border flood-fill for outer background
    2. Connected-component removal for enclosed magenta gaps (legs, weapon loops, cloak gaps)
    3. Analytical un-premultiplication & magenta despill on transition/glow boundary pixels
    4. Isolated speck cleanup
    """
    rgba = crop_img.convert("RGBA")
    w, h = rgba.size
    px = rgba.load()

    removed = [[False] * w for _ in range(h)]
    q = deque()

    def try_seed(x, y):
        if not removed[y][x] and is_magenta_bg(*px[x, y][:3], bg_rgb, strict=False):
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
                if is_magenta_bg(*px[nx, ny][:3], bg_rgb, strict=False):
                    removed[ny][nx] = True
                    q.append((nx, ny))

    # Enclosed interior magenta holes (between legs, crossbow prods, cloak/arm loops)
    visited = [[False] * w for _ in range(h)]
    for y in range(h):
        for x in range(w):
            if removed[y][x] or visited[y][x]:
                continue
            if not is_magenta_bg(*px[x, y][:3], bg_rgb, strict=True):
                continue
            comp = []
            cq = deque([(x, y)])
            visited[y][x] = True
            while cq:
                cx, cy = cq.popleft()
                comp.append((cx, cy))
                for nx, ny in ((cx - 1, cy), (cx + 1, cy), (cx, cy - 1), (cx, cy + 1)):
                    if 0 <= nx < w and 0 <= ny < h and not removed[ny][nx] and not visited[ny][nx]:
                        if is_magenta_bg(*px[nx, ny][:3], bg_rgb, strict=True):
                            visited[ny][nx] = True
                            cq.append((nx, ny))
            if len(comp) >= 8:
                for cx, cy in comp:
                    removed[cy][cx] = True

    for y in range(h):
        for x in range(w):
            if removed[y][x]:
                px[x, y] = (0, 0, 0, 0)

    # BFS distance map from hard background:
    # - Rings 1..2: anti-aliased sprite edges (dark ink outline, armor, cloth)
    # - Rings 3..24: ONLY propagate through bright magenta-contaminated translucent VFX glow
    MAX_RING = 24
    dist_map = [[99] * w for _ in range(h)]
    dq = deque()
    for y in range(h):
        for x in range(w):
            if removed[y][x]:
                dist_map[y][x] = 0
                dq.append((x, y))

    while dq:
        x, y = dq.popleft()
        d = dist_map[y][x]
        if d >= MAX_RING:
            continue
        nd = d + 1
        for nx, ny in ((x - 1, y), (x + 1, y), (x, y - 1), (x, y + 1)):
            if 0 <= nx < w and 0 <= ny < h and dist_map[ny][nx] > nd:
                r, g, b, _ = px[nx, ny]
                excess = min(r, b) - g
                if nd <= 2:
                    dist_map[ny][nx] = nd
                    dq.append((nx, ny))
                elif r > 155 and b > 135 and excess > 14:
                    dist_map[ny][nx] = nd
                    dq.append((nx, ny))

    bg_r, bg_g, bg_b = bg_rgb
    for y in range(h):
        for x in range(w):
            d = dist_map[y][x]
            if d == 0:
                continue
            r, g, b, a = px[x, y]
            mn = min(r, b)
            excess = mn - g

            # Catch both boundary rings AND any enclosed bright hot-pink/lavender VFX pockets
            # (none of the 4 heroes wear pink/magenta; bright r>155, b>135, excess>14 is pure bg bleed)
            is_bright_vfx_bleed = (r > 155 and b > 135 and excess > 14)
            if d > MAX_RING and not (r > 165 and b > 140 and excess > 18):
                continue
            if d <= 2:
                # Strict anti-alias edge only when real magenta excess exists (protect dark crimson/maroon)
                if excess <= 12 or (r < 140 and b < 110 and excess < 28):
                    continue
            elif not is_bright_vfx_bleed:
                continue

            # Compute magenta background fraction
            if abs(r - b) < 22:
                # Neutral / dark outline / silver-white / emerald anti-aliased edge
                bg_frac = excess / 248.0
            elif r > b and r > 195 and g > 80:
                # Warm luminous golden/fire slash arc blended over #FF00FF:
                # B channel is predominantly magenta contamination; preserve warm golden color cleanly
                bg_frac = max(excess / 248.0, (b - g * 0.35) / 248.0)
            else:
                bg_frac = excess / 248.0

            bg_frac = max(0.0, min(1.0, bg_frac))
            alpha_f = 1.0 - bg_frac

            if alpha_f < 0.06:
                px[x, y] = (0, 0, 0, 0)
                continue

            # Analytical un-premultiplication against detected magenta background
            ur = (r - bg_frac * bg_r) / alpha_f
            ug = (g - bg_frac * bg_g) / alpha_f
            ub = (b - bg_frac * bg_b) / alpha_f

            ur_c = clamp_byte(ur)
            ug_c = clamp_byte(ug)
            ub_c = clamp_byte(ub)

            # Final residual magenta despill clamp so zero pink fringe survives
            if min(ur_c, ub_c) > ug_c + 2:
                cap = ug_c + 2
                if ur_c >= ub_c:
                    ub_c = min(ub_c, cap)
                else:
                    ur_c = min(ur_c, cap)

            # Tighten immediate 1px outer border when strong magenta excess existed
            if d == 1 and excess > 24:
                alpha_f = min(alpha_f, max(0.0, 1.0 - (excess / 225.0)))

            new_a = clamp_byte(alpha_f * 255.0)
            if new_a < 14:
                px[x, y] = (0, 0, 0, 0)
            else:
                px[x, y] = (ur_c, ug_c, ub_c, new_a)

    # Discard tiny disconnected specks (< 24px and < 0.5% of main body)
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
            if len(c) < 24 and len(c) < max_len * 0.005:
                for cx, cy in c:
                    px[cx, cy] = (0, 0, 0, 0)

    return rgba


def _largest_run(xs, gap=6):
    best = []
    cur = [xs[0]]
    for x in xs[1:]:
        if x <= cur[-1] + gap:
            cur.append(x)
        else:
            if len(cur) > len(best):
                best = cur
            cur = [x]
    if len(cur) > len(best):
        best = cur
    return best


def trim_rgba(rgba, margin=4):
    w, h = rgba.size
    px = rgba.load()
    min_x, min_y, max_x, max_y = w, h, -1, -1
    for y in range(h):
        for x in range(w):
            if px[x, y][3] > 18:
                if x < min_x:
                    min_x = x
                if x > max_x:
                    max_x = x
                if y < min_y:
                    min_y = y
                if y > max_y:
                    max_y = y
    if max_x < min_x:
        raise RuntimeError("Empty sprite after magenta chroma-key removal")
    box = (
        max(0, min_x - margin),
        max(0, min_y - margin),
        min(w, max_x + 1 + margin),
        min(h, max_y + 1 + margin),
    )
    return rgba.crop(box), (max_y - min_y + 1)


def measure_body_metrics(trimmed):
    tw, th = trimmed.size
    px = trimmed.load()

    # Lowest solidly opaque foot row
    bottom_y = th - 1
    found_bottom = False
    for y in range(th - 1, int(th * 0.65) - 1, -1):
        row_xs = [x for x in range(tw) if px[x, y][3] > 100]
        if len(row_xs) >= 3:
            bottom_y = y
            found_bottom = True
            break
    if not found_bottom:
        for y in range(th - 1, -1, -1):
            if any(px[x, y][3] > 48 for x in range(tw)):
                bottom_y = y
                break

    # Torso center & width (middle 42%-62% band, largest contiguous opaque run ignores detached weapon tips/arcs)
    run_widths, torso_mids = [], []
    for y in range(int(th * 0.42), int(th * 0.64)):
        xs = [x for x in range(tw) if px[x, y][3] > 160]
        if xs:
            run = _largest_run(xs, gap=6)
            run_widths.append(run[-1] - run[0] + 1)
            torso_mids.append((run[0] + run[-1]) / 2.0)
    run_widths.sort()
    torso_w = run_widths[len(run_widths) // 2] if run_widths else tw * 0.45
    torso_mid = sum(torso_mids) / len(torso_mids) if torso_mids else tw / 2.0

    # Head top: first row where largest contiguous opaque run >= 28% of torso width
    head_top_y = 0
    for y in range(th):
        xs = [x for x in range(tw) if px[x, y][3] > 160]
        if xs:
            run = _largest_run(xs, gap=6)
            if (run[-1] - run[0] + 1) >= torso_w * 0.28:
                head_top_y = y
                break

    # Head horizontal center
    body_span = max(1, bottom_y - head_top_y)
    head_mids = []
    hy0 = min(bottom_y - 1, head_top_y + int(body_span * 0.08))
    hy1 = min(bottom_y, head_top_y + int(body_span * 0.25))
    for y in range(max(0, hy0), max(1, hy1)):
        xs = [x for x in range(tw) if px[x, y][3] > 160]
        if xs:
            run = _largest_run(xs, gap=6)
            head_mids.append((run[0] + run[-1]) / 2.0)
    head_mid = sum(head_mids) / len(head_mids) if head_mids else torso_mid

    # Feet midpoint (bottom 15% of body span, weighted average of boot pixels near torso)
    feet_xs = []
    fy0 = max(0, bottom_y - int(body_span * 0.14))
    for y in range(fy0, bottom_y + 1):
        for x in range(tw):
            if px[x, y][3] > 140:
                feet_xs.append(x)
    feet_mid = (min(feet_xs) + max(feet_xs)) / 2.0 if feet_xs else torso_mid

    # Blend head, torso, and feet centers for grounded isometric tile centering
    foot_ax = head_mid * 0.30 + torso_mid * 0.35 + feet_mid * 0.35

    return {
        "body_h": max(1, bottom_y - head_top_y + 1),
        "head_top_y": head_top_y,
        "bottom_y": bottom_y,
        "foot_ax": foot_ax,
    }


def compute_transparency_ratio(rgba):
    w, h = rgba.size
    alpha_band = rgba.getchannel("A")
    hist = alpha_band.histogram()
    transparent_px = sum(hist[:16])
    return transparent_px / float(w * h)


def process_portrait(src_path, out_path):
    im = Image.open(src_path).convert("RGB")
    # Center-top fit to 360x440 so crown/weapon top is never cropped
    fitted = ImageOps.fit(im, PORTRAIT_SIZE, method=Image.Resampling.LANCZOS, centering=(0.5, 0.15))
    fitted.save(out_path, format="WEBP", quality=84, method=6)
    return fitted, os.path.getsize(out_path)


def process_cutin(src_path, out_path):
    im = Image.open(src_path).convert("RGB")
    fitted = ImageOps.fit(im, CUTIN_SIZE, method=Image.Resampling.LANCZOS, centering=(0.5, 0.5))
    fitted.save(out_path, format="WEBP", quality=84, method=6)
    return fitted, os.path.getsize(out_path)


def save_sprite_webp(trimmed, scale, metrics, out_path):
    nw = max(1, round(trimmed.width * scale))
    nh = max(1, round(trimmed.height * scale))
    res = trimmed.resize((nw, nh), Image.Resampling.LANCZOS)
    res.save(out_path, format="WEBP", quality=86, method=6)
    trans_ratio = compute_transparency_ratio(res)
    return res, {
        "width": nw,
        "height": nh,
        "footAnchorX": round(metrics["foot_ax"] * scale, 2),
        "footAnchorY": round(metrics["bottom_y"] * scale, 2),
        "bodyHeight": round(metrics["body_h"] * scale, 1),
        "transparencyRatio": round(trans_ratio, 4),
        "webpBytes": os.path.getsize(out_path),
    }


def draw_checkerboard(canvas, x0, y0, w, h, cell=12, dark=False):
    draw = ImageDraw.Draw(canvas)
    c1 = (34, 40, 52, 255) if dark else (232, 236, 242, 255)
    c2 = (22, 27, 36, 255) if dark else (200, 206, 216, 255)
    for y in range(y0, y0 + h, cell):
        for x in range(x0, x0 + w, cell):
            c = c1 if ((x - x0) // cell + (y - y0) // cell) % 2 == 0 else c2
            draw.rectangle([x, y, min(x + cell - 1, x0 + w - 1), min(y + cell - 1, y0 + h - 1)], fill=c)


def render_qa_sheet(qa_sprites, qa_meta, qa_portraits, qa_cutins, ref_body_h):
    os.makedirs(os.path.dirname(QA_SHEET_PATH), exist_ok=True)
    heroes = list(HERO_SOURCES.keys())
    poses = ["SW", "NE", "attack_SW", "attack_NE"]
    cw, ch = 260, 255
    pad = 10
    # 4 poses on light checkerboard + 2 dark-bg checks (SW & attack_SW) per hero row = 6 cols
    cols = 6
    sheet_w = cols * (cw + pad) + pad
    portrait_row_h = 260
    cutin_row_h = 210
    sheet_h = 36 + len(heroes) * (ch + pad) + portrait_row_h + cutin_row_h + 40

    sheet = Image.new("RGBA", (sheet_w, sheet_h), (14, 17, 23, 255))
    draw = ImageDraw.Draw(sheet)
    draw.text(
        (pad, 10),
        "V9 NEW HEROES QA: priest / crossbow / assassin / pyromancer (4 light-checker poses + 2 obsidian-dark halo checks; red=foot, cyan=head)",
        fill=(235, 240, 248, 255),
    )

    s_disp = 0.84
    for ri, hid in enumerate(heroes):
        cy = 36 + ri * (ch + pad)
        foot_y_line = cy + ch - 20
        head_y_line = int(round(foot_y_line - ref_body_h[hid] * s_disp))

        cell_specs = [
            ("SW", False),
            ("NE", False),
            ("attack_SW", False),
            ("attack_NE", False),
            ("SW", True),
            ("attack_SW", True),
        ]
        for ci, (pose, dark_bg) in enumerate(cell_specs):
            cx = pad + ci * (cw + pad)
            draw_checkerboard(sheet, cx, cy, cw, ch, cell=12, dark=dark_bg)
            im = qa_sprites[hid][pose]
            meta = qa_meta[hid][pose]
            dw = max(1, round(im.width * s_disp))
            dh = max(1, round(im.height * s_disp))
            rim = im.resize((dw, dh), Image.Resampling.LANCZOS)
            ax = meta["footAnchorX"] * s_disp
            ay = meta["footAnchorY"] * s_disp
            dx = int(round(cx + cw / 2.0 - ax))
            dy = int(round(foot_y_line - ay))
            sheet.alpha_composite(rim, (dx, dy))

            draw.line([(cx, foot_y_line), (cx + cw, foot_y_line)], fill=(239, 68, 68, 210), width=1)
            pax = int(round(cx + cw / 2.0))
            draw.line([(pax - 7, foot_y_line), (pax + 7, foot_y_line)], fill=(239, 68, 68, 255), width=2)
            draw.line([(pax, foot_y_line - 7), (pax, foot_y_line + 7)], fill=(239, 68, 68, 255), width=2)
            for xx in range(cx, cx + cw, 10):
                draw.line([(xx, head_y_line), (min(cx + cw, xx + 5), head_y_line)], fill=(14, 165, 233, 210), width=2)

            tag = f"{hid} {pose}" + (" [DARK]" if dark_bg else f" (a={meta['transparencyRatio']:.2f})")
            draw.rectangle([cx, cy, cx + 205, cy + 18], fill=(10, 14, 20, 225))
            draw.text((cx + 5, cy + 3), tag, fill=(242, 246, 250, 255))

    # Portrait strip
    py = 36 + len(heroes) * (ch + pad) + 12
    px_cur = pad
    for hid in heroes:
        pim = qa_portraits[hid].convert("RGBA")
        ps = 230.0 / pim.height
        pim_r = pim.resize((round(pim.width * ps), 230), Image.Resampling.LANCZOS)
        sheet.alpha_composite(pim_r, (px_cur, py))
        draw.rectangle([px_cur, py, px_cur + 150, py + 18], fill=(10, 14, 20, 225))
        draw.text((px_cur + 5, py + 3), f"portrait_{hid}", fill=(242, 246, 250, 255))
        px_cur += pim_r.width + 18

    # Cut-in strip
    cut_y = py + portrait_row_h
    cx_cur = pad
    for hid in heroes:
        cim = qa_cutins[hid].convert("RGBA")
        cw_t = 380
        ch_t = round(cw_t * 9 / 16)
        cim_r = cim.resize((cw_t, ch_t), Image.Resampling.LANCZOS)
        sheet.alpha_composite(cim_r, (cx_cur, cut_y))
        draw.rectangle([cx_cur, cut_y, cx_cur + 150, cut_y + 18], fill=(10, 14, 20, 225))
        draw.text((cx_cur + 5, cut_y + 3), f"cutin_{hid}", fill=(242, 246, 250, 255))
        cx_cur += cw_t + 14

    sheet.convert("RGB").save(QA_SHEET_PATH, format="PNG")
    print(f"Saved QA contact sheet: {QA_SHEET_PATH}")


def main():
    os.makedirs(OUT_WEBP_DIR, exist_ok=True)

    manifest = {"heroes": {}}
    qa_sprites = {}
    qa_meta = {}
    qa_portraits = {}
    qa_cutins = {}
    ref_body_h = {}

    for hid, cfg in HERO_SOURCES.items():
        # 1. Portrait
        portrait_filename = f"portrait_{hid}.webp"
        portrait_out = os.path.join(OUT_WEBP_DIR, portrait_filename)
        pim, p_bytes = process_portrait(cfg["portrait"], portrait_out)
        qa_portraits[hid] = pim
        print(f"[{hid:10s}] portrait  : {pim.size[0]}x{pim.size[1]}  {p_bytes:,} B")

        # 2. Cut-in
        cutin_filename = f"cutin_{hid}.webp"
        cutin_out = os.path.join(OUT_WEBP_DIR, cutin_filename)
        cim, c_bytes = process_cutin(cfg["cutin"], cutin_out)
        qa_cutins[hid] = cim
        print(f"[{hid:10s}] cutin     : {cim.size[0]}x{cim.size[1]}  {c_bytes:,} B")

        # 3. 2x2 Isometric Sprite Sheet -> 4 transparent WebPs
        sheet_img = Image.open(cfg["sprites"]).convert("RGB")
        bg_rgb = detect_magenta_bg(sheet_img)
        sx, sy = find_grid_splits(sheet_img, bg_rgb)
        w, h = sheet_img.size
        print(f"[{hid:10s}] sheet {w}x{h} bg={tuple(round(v, 1) for v in bg_rgb)} split=({sx}, {sy})")

        quads = {
            "SW": sheet_img.crop((0, 0, sx, sy)),
            "NE": sheet_img.crop((sx, 0, w, sy)),
            "attack_SW": sheet_img.crop((0, sy, sx, h)),
            "attack_NE": sheet_img.crop((sx, sy, w, h)),
        }

        extracted = {}
        for pose, qimg in quads.items():
            rgba = remove_magenta_bg(qimg, bg_rgb)
            trimmed, raw_h = trim_rgba(rgba, margin=4)
            metrics = measure_body_metrics(trimmed)
            extracted[pose] = (trimmed, raw_h, metrics)

        # Normalize SW scale by target body height, capping total height to max_sw_h
        sw_trim, sw_raw_h, sw_met = extracted["SW"]
        s_sw_body = cfg["target_body_h"] / float(sw_met["body_h"])
        s_sw_cap = cfg["max_sw_h"] / float(sw_trim.height)
        s_sw = min(s_sw_body, s_sw_cap)

        hero_sprites_manifest = {}
        qa_sprites[hid] = {}
        qa_meta[hid] = {}

        sw_file = f"unit_{hid}_SW.webp"
        sw_res, sw_info = save_sprite_webp(sw_trim, s_sw, sw_met, os.path.join(OUT_WEBP_DIR, sw_file))
        ref_body_h[hid] = sw_info["bodyHeight"]
        qa_sprites[hid]["SW"] = sw_res
        qa_meta[hid]["SW"] = sw_info
        hero_sprites_manifest["SW"] = {
            "src": f"./assets/webp/heroes_v9/{sw_file}",
            "width": sw_info["width"],
            "height": sw_info["height"],
            "footAnchorX": sw_info["footAnchorX"],
            "footAnchorY": sw_info["footAnchorY"],
        }
        print(
            f"[{hid:10s}] SW        : {sw_info['width']}x{sw_info['height']} "
            f"body={sw_info['bodyHeight']} anchor=({sw_info['footAnchorX']},{sw_info['footAnchorY']}) "
            f"alpha={sw_info['transparencyRatio']:.3f} {sw_info['webpBytes']:,} B"
        )

        # Normalize NE, attack_SW, attack_NE to match SW body height (with safe clamping)
        for pose in ("NE", "attack_SW", "attack_NE"):
            trim_im, raw_h, met = extracted[pose]
            raw_scale = s_sw  # same source grid scale baseline
            des_scale = ref_body_h[hid] / float(met["body_h"])
            clamped_scale = max(raw_scale * 0.86, min(raw_scale * 1.16, des_scale))

            out_file = f"unit_{hid}_{pose}.webp"
            res_im, info = save_sprite_webp(trim_im, clamped_scale, met, os.path.join(OUT_WEBP_DIR, out_file))
            qa_sprites[hid][pose] = res_im
            qa_meta[hid][pose] = info
            hero_sprites_manifest[pose] = {
                "src": f"./assets/webp/heroes_v9/{out_file}",
                "width": info["width"],
                "height": info["height"],
                "footAnchorX": info["footAnchorX"],
                "footAnchorY": info["footAnchorY"],
            }
            print(
                f"[{hid:10s}] {pose:9s} : {info['width']}x{info['height']} "
                f"body={info['bodyHeight']} anchor=({info['footAnchorX']},{info['footAnchorY']}) "
                f"alpha={info['transparencyRatio']:.3f} {info['webpBytes']:,} B"
            )

        manifest["heroes"][hid] = {
            "portrait": f"./assets/webp/heroes_v9/{portrait_filename}",
            "cutin": f"./assets/webp/heroes_v9/{cutin_filename}",
            "sprites": hero_sprites_manifest,
        }

    with open(MANIFEST_PATH, "w", encoding="utf-8") as f:
        json.dump(manifest, f, indent=2, ensure_ascii=False)
    print(f"\nWrote manifest: {MANIFEST_PATH}")

    render_qa_sheet(qa_sprites, qa_meta, qa_portraits, qa_cutins, ref_body_h)

    # Full verification pass
    errors = []
    total_files = 0
    total_bytes = 0
    min_alpha_ratio = 1.0

    for hid, hdata in manifest["heroes"].items():
        for kind in ("portrait", "cutin"):
            rel = hdata[kind]
            abs_p = os.path.join(REPO_ROOT, "public", rel.lstrip("./"))
            if not os.path.isfile(abs_p) or os.path.getsize(abs_p) == 0:
                errors.append(f"Missing/empty {abs_p}")
                continue
            im = Image.open(abs_p)
            assert im.format == "WEBP", f"Not WEBP: {abs_p}"
            total_files += 1
            total_bytes += os.path.getsize(abs_p)

        for pose, sp in hdata["sprites"].items():
            rel = sp["src"]
            abs_p = os.path.join(REPO_ROOT, "public", rel.lstrip("./"))
            if not os.path.isfile(abs_p) or os.path.getsize(abs_p) == 0:
                errors.append(f"Missing/empty {abs_p}")
                continue
            im = Image.open(abs_p)
            assert im.format == "WEBP", f"Not WEBP: {abs_p}"
            assert im.mode in ("RGBA", "LA"), f"No alpha channel: {abs_p} ({im.mode})"
            rgba = im.convert("RGBA")
            tr = compute_transparency_ratio(rgba)
            min_alpha_ratio = min(min_alpha_ratio, tr)
            if tr <= 0.25:
                errors.append(f"Low transparencyRatio ({tr:.3f} <= 0.25) on {abs_p}")
            total_files += 1
            total_bytes += os.path.getsize(abs_p)

    if errors:
        raise RuntimeError("Verification FAILED:\n" + "\n".join(errors))

    print(
        f"\nVERIFICATION PASSED: {total_files} valid WebPs ({total_bytes / 1024:.1f} KB total), "
        f"min sprite transparencyRatio={min_alpha_ratio:.4f} (> 0.25)"
    )


if __name__ == "__main__":
    main()
