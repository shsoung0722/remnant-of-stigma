#!/usr/bin/env python3
"""
Process v9 enemy portraits, isometric enemy unit sprite sheets, and citadel/siege props
into optimized WebP assets + public/assets/v9_enemies_manifest.json + QA visual sheets.
"""

import glob
import json
import math
import os
from collections import deque
from PIL import Image, ImageDraw

ARTIFACT_DIR = "/home/antigravity/.gemini/jetski/brain/52e19ab31587371b395e0aa9131f0d7d"
SCRATCH_DIR = os.path.join(ARTIFACT_DIR, "scratch")
REPO_ROOT = "/home/antigravity/genesis-prototype"

ENEMIES_OUT_DIR = os.path.join(REPO_ROOT, "public", "assets", "webp", "enemies_v9")
PROPS_OUT_DIR = os.path.join(REPO_ROOT, "public", "assets", "webp", "props_v9")
MANIFEST_PATH = os.path.join(REPO_ROOT, "public", "assets", "v9_enemies_manifest.json")

PORTRAIT_SPECS = [
    ("e_shield",   "portrait_e_shield_*.jpg",   "제국 방패병",       "heavy_guard",       0.12),
    ("e_lancer",   "portrait_e_lancer_*.jpg",   "제국 창병",         "imperial_lancer",   0.10),
    ("e_sword",    "portrait_e_sword_*.jpg",    "제국 돌격검병",     "assault_sword",     0.12),
    ("e_crossbow", "portrait_e_crossbow_*.jpg", "제국 강노병",       "crossbow",          0.12),
    ("e_sniper",   "portrait_e_sniper_*.jpg",   "제국 장궁 저격수",  "longbow_sniper",    0.12),
    ("e_hexer",    "portrait_e_hexer_*.jpg",    "제국 주술사",       "imperial_hexer",    0.12),
    ("e_sapper",   "portrait_e_sapper_*.jpg",   "제국 공성 파쇄병",  "siege_sapper",      0.08),
    ("e_pyro",     "portrait_e_pyro_*.jpg",     "제국 화염마도사",   "battle_mage",       0.12),
    ("e_captain",  "portrait_e_captain_*.jpg",  "제국 군단 지휘관",  "battalion_captain", 0.06),
    ("e_scout",    "portrait_e_scout_*.jpg",    "제국 척후암살자",   "shadow_scout",      0.12),
]

SPRITE_SPECS = [
    # (key, glob_pattern, target_height_px, class_ko)
    ("e_captain", "sheet_unit_e_captain_*.jpg", 224, "제국 군단 지휘관"),
    ("e_sapper",  "sheet_unit_e_sapper_*.jpg",  218, "제국 공성 파쇄병"),
    ("e_mage",    "sheet_unit_e_mage_*.jpg",    212, "제국 주술사/화염마도사"),
    ("e_scout",   "sheet_unit_e_scout_*.jpg",   206, "제국 척후암살자"),
]

PROP_SPECS = [
    # (key, glob_pattern, max_dim, title_ko, destructible, orientation, keep_small_pebbles)
    ("castle_wall_nw", "raw_prop_castle_wall_nw_*.jpg", 512, "흑성 석조 성벽 (NW-SE)", False, "NW-SE (\\)", False),
    ("castle_wall_ne", "raw_prop_castle_wall_ne_*.jpg", 512, "흑성 석조 성벽 (SW-NE)", False, "SW-NE (/)",  False),
    ("wood_fence",     "raw_prop_wood_fence_*.jpg",     512, "파괴 가능 목책 방책",   True,  "NW-SE (\\)", False),
    ("wood_gate",      "raw_prop_wood_gate_*.jpg",      512, "파괴 가능 철제 목재 성문", True, "NW-SE (\\)", False),
    ("rubble_debris",  "raw_prop_rubble_debris_*.jpg",  480, "파괴 잔해 표식",        False, "ground-tile", True),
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


def remove_white_bg_and_defringe(crop_img, keep_small_pebbles=False):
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

    # Enclosed white background gaps (between planks in rubble, between legs, inside gate rings, under arms)
    visited = [[False] * w for _ in range(h)]
    for y in range(h):
        for x in range(w):
            if removed[y][x] or visited[y][x] or not is_white_bg(*px[x, y][:3], strict=True):
                continue
            comp = []
            border_lums = []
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
            if len(comp) >= 6:
                # Check if enclosed region is framed by dark/mid outlines (true background hole)
                mean_border = (sum(border_lums) / len(border_lums)) if border_lums else 255.0
                if mean_border < 178.0 or len(comp) >= 45:
                    # Also absorb 1px loose white ring right inside the hole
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

    # Discard tiny stray JPEG dust specks (preserve pebbles for rubble_debris)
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
        min_keep = 12 if keep_small_pebbles else 28
        for c in comps:
            if len(c) < min_keep and len(c) < max_len * 0.005:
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
                    # Near-white outer anti-aliasing fringe -> clean wipe
                    if lum >= 214 and sat <= 28:
                        px[x, y] = (0, 0, 0, 0)
                        continue
                    # Anti-aliased ink-over-white blend -> un-premultiply against white (255,255,255)
                    if lum > 82:
                        # Assume true edge ink/surface darkness ~32 for low-sat edges
                        base_dark = 30.0 if sat <= 28 else 48.0
                        alpha_est = max(0.0, min(1.0, (242.0 - lum) / (242.0 - base_dark)))
                        if alpha_est < 0.08:
                            px[x, y] = (0, 0, 0, 0)
                            continue
                        # Blend toward un-premultiplied dark color against white
                        inv = 1.0 - alpha_est
                        nr = max(0, min(255, int(round((r - inv * 255.0) / max(alpha_est, 0.22)))))
                        ng = max(0, min(255, int(round((g - inv * 255.0) / max(alpha_est, 0.22)))))
                        nb = max(0, min(255, int(round((b - inv * 255.0) / max(alpha_est, 0.22)))))
                        na = min(a, int(round(alpha_est * 255.0)))
                        px[x, y] = (nr, ng, nb, na)
                elif d == 2 and pass_idx == 0:
                    # Gentle suppression for any pale 2nd-ring JPEG bleed next to dark outline
                    if lum > 175 and sat <= 22:
                        alpha_est = max(0.25, min(1.0, (248.0 - lum) / 140.0))
                        inv = 1.0 - alpha_est
                        nr = max(0, min(255, int(round((r - inv * 255.0) / max(alpha_est, 0.35)))))
                        ng = max(0, min(255, int(round((g - inv * 255.0) / max(alpha_est, 0.35)))))
                        nb = max(0, min(255, int(round((b - inv * 255.0) / max(alpha_est, 0.35)))))
                        px[x, y] = (nr, ng, nb, min(a, int(round(alpha_est * 255.0))))

    return rgba


def find_grid_splits(img):
    """Find cleanest vertical & horizontal pure-white gutter near center of 2x2 sheet."""
    w, h = img.size
    px = img.load()

    best_x, best_xs = w // 2, 10**9
    for x in range(int(w * 0.40), int(w * 0.60)):
        hits = 0
        for y in range(0, h, 2):
            if not is_white_bg(*px[x, y][:3], strict=False):
                hits += 1
        score = hits * 1000 + abs(x - w // 2)
        if score < best_xs:
            best_xs = score
            best_x = x

    best_y, best_ys = h // 2, 10**9
    for y in range(int(h * 0.40), int(h * 0.60)):
        hits = 0
        for x in range(0, w, 2):
            if not is_white_bg(*px[x, y][:3], strict=False):
                hits += 1
        score = hits * 1000 + abs(y - h // 2)
        if score < best_ys:
            best_ys = score
            best_y = y

    return best_x, best_y


def _largest_run(xs):
    best = []
    cur = [xs[0]]
    for x in xs[1:]:
        if x <= cur[-1] + 6:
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
    return crop, (max_y - min_y + 1)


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


def measure_body_metrics(trimmed):
    tw, th = trimmed.size
    px = trimmed.load()

    bottom_y = 0
    foot_xs = []
    for y in range(int(th * 0.78), th):
        row_xs = [x for x in range(tw) if px[x, y][3] > 96]
        if row_xs:
            bottom_y = max(bottom_y, y)
    # Measure foot X span in the lowest 12% of the sprite
    for y in range(max(0, bottom_y - max(6, int(th * 0.08))), bottom_y + 1):
        for x in range(tw):
            if px[x, y][3] > 96:
                foot_xs.append(x)

    run_widths, torso_mids = [], []
    for y in range(int(th * 0.42), int(th * 0.64)):
        xs = [x for x in range(tw) if px[x, y][3] > 128]
        if xs:
            run = _largest_run(xs)
            run_widths.append(run[-1] - run[0] + 1)
            torso_mids.append((run[0] + run[-1]) / 2.0)
    run_widths.sort()
    torso_w = run_widths[len(run_widths) // 2] if run_widths else tw * 0.5
    torso_mid = sum(torso_mids) / len(torso_mids) if torso_mids else tw / 2.0

    head_top_y = 0
    for y in range(th):
        xs = [x for x in range(tw) if px[x, y][3] > 128]
        if xs:
            run = _largest_run(xs)
            if (run[-1] - run[0] + 1) >= torso_w * 0.28:
                head_top_y = y
                break

    head_mids = []
    hy0 = min(bottom_y - 1, head_top_y + int((bottom_y - head_top_y) * 0.08))
    hy1 = min(bottom_y, head_top_y + int((bottom_y - head_top_y) * 0.24))
    for y in range(max(0, hy0), max(1, hy1)):
        xs = [x for x in range(tw) if px[x, y][3] > 128]
        if xs:
            run = _largest_run(xs)
            head_mids.append((run[0] + run[-1]) / 2.0)
    head_mid = sum(head_mids) / len(head_mids) if head_mids else torso_mid

    foot_mid = (min(foot_xs) + max(foot_xs)) / 2.0 if foot_xs else torso_mid
    foot_ax = head_mid * 0.30 + torso_mid * 0.35 + foot_mid * 0.35

    return {
        "body_h": max(1, bottom_y - head_top_y + 1),
        "head_top_y": head_top_y,
        "bottom_y": bottom_y,
        "foot_ax": foot_ax,
    }


def measure_prop_anchor(trimmed, is_ground=False):
    w, h = trimmed.size
    px = trimmed.load()
    if is_ground:
        return round(w / 2.0, 2), round(h * 0.52, 2)
    # Find lowest opaque pixel in the middle horizontal band (isometric base center)
    mid_lo = int(w * 0.44)
    mid_hi = max(mid_lo + 1, int(w * 0.56))
    best_y = int(h * 0.88)
    for y in range(h - 1, -1, -1):
        if any(px[x, y][3] > 96 for x in range(mid_lo, mid_hi)):
            best_y = y
            break
    return round(w / 2.0, 2), round(float(best_y), 2)


def draw_checkerboard(canvas, x0, y0, w, h, cell=12, dark=False):
    draw = ImageDraw.Draw(canvas)
    c1 = (38, 43, 52, 255) if dark else (228, 232, 238, 255)
    c2 = (26, 30, 38, 255) if dark else (196, 203, 214, 255)
    for y in range(y0, y0 + h, cell):
        for x in range(x0, x0 + w, cell):
            c = c1 if ((x - x0) // cell + (y - y0) // cell) % 2 == 0 else c2
            draw.rectangle([x, y, min(x + cell - 1, x0 + w - 1), min(y + cell - 1, y0 + h - 1)], fill=c)


def process_portraits():
    os.makedirs(ENEMIES_OUT_DIR, exist_ok=True)
    target_w, target_h = 360, 440
    target_aspect = target_w / float(target_h)
    manifest_portraits = {}
    qa_images = []

    for key, pattern, class_ko, unit_class, top_bias in PORTRAIT_SPECS:
        src_path = find_latest_file(pattern)
        im = Image.open(src_path).convert("RGB")
        w, h = im.size
        # Crop cleanly to 360:440 aspect ratio preserving top of helmets/crests
        desired_h = int(round(w / target_aspect))
        if desired_h < h:
            extra = h - desired_h
            top = int(round(extra * top_bias))
            im = im.crop((0, top, w, top + desired_h))
        elif desired_h > h:
            desired_w = int(round(h * target_aspect))
            left = (w - desired_w) // 2
            im = im.crop((left, 0, left + desired_w, h))

        im = im.resize((target_w, target_h), Image.Resampling.LANCZOS)
        out_name = f"portrait_{key}.webp"
        out_path = os.path.join(ENEMIES_OUT_DIR, out_name)
        im.save(out_path, format="WEBP", quality=86, method=6)
        nbytes = os.path.getsize(out_path)

        manifest_portraits[key] = {
            "src": f"./assets/webp/enemies_v9/{out_name}",
            "width": target_w,
            "height": target_h,
            "webpBytes": nbytes,
            "classKo": class_ko,
            "unitClass": unit_class,
        }
        qa_images.append((key, class_ko, im))
        print(f"portrait {key:11s}: {target_w}x{target_h} {nbytes:6d}B  <- {os.path.basename(src_path)}")

    # Render Portrait QA sheet (2 rows x 5 cols)
    cols, rows = 5, 2
    pw, ph, pad = 216, 264, 12
    sheet = Image.new("RGB", (cols * (pw + pad) + pad, rows * (ph + pad + 20) + 46), (16, 20, 26))
    draw = ImageDraw.Draw(sheet)
    draw.text((pad, 12), "V9 ENEMY CLASS PORTRAITS (10 DISTINCT CLASSES — 360x440 WebP)", fill=(238, 242, 248))
    for idx, (key, class_ko, im) in enumerate(qa_images):
        r, c = divmod(idx, cols)
        x = pad + c * (pw + pad)
        y = 38 + r * (ph + pad + 20)
        thumb = im.resize((pw, ph), Image.Resampling.LANCZOS)
        sheet.paste(thumb, (x, y))
        draw.rectangle([x, y + ph, x + pw, y + ph + 18], fill=(24, 30, 40))
        draw.text((x + 6, y + ph + 3), f"{key}", fill=(240, 210, 140))
    qa_out = os.path.join(SCRATCH_DIR, "qa_v9_enemy_portraits.png")
    sheet.save(qa_out, format="PNG")
    print(f"Saved portrait QA sheet: {qa_out}")

    return manifest_portraits


def process_sprites():
    os.makedirs(ENEMIES_OUT_DIR, exist_ok=True)
    manifest_sprites = {}
    qa_rows = []
    poses = ("SW", "NE", "attack_SW", "attack_NE")

    for key, pattern, target_h, class_ko in SPRITE_SPECS:
        src_path = find_latest_file(pattern)
        sheet_im = Image.open(src_path).convert("RGB")
        w, h = sheet_im.size
        sx, sy = find_grid_splits(sheet_im)

        quads = {
            "SW":        sheet_im.crop((0, 0, sx, sy)),
            "NE":        sheet_im.crop((sx, 0, w, sy)),
            "attack_SW": sheet_im.crop((0, sy, sx, h)),
            "attack_NE": sheet_im.crop((sx, sy, w, h)),
        }

        extracted = {}
        for pose in poses:
            rgba = remove_white_bg_and_defringe(quads[pose], keep_small_pebbles=False)
            trimmed, raw_h = trim_rgba(rgba, margin=4)
            met = measure_body_metrics(trimmed)
            extracted[pose] = (trimmed, raw_h, met)

        # Anchor scale to SW pose, match body_h for NE & attacks cleanly
        sw_trim, sw_raw_h, sw_met = extracted["SW"]
        s_sw = target_h / float(sw_raw_h)
        ref_body_h = sw_met["body_h"] * s_sw

        manifest_sprites[key] = {}
        qa_unit = {}
        for pose in poses:
            trimmed, raw_h, met = extracted[pose]
            if pose == "SW":
                scale = s_sw
            else:
                raw_s = target_h / float(raw_h)
                des_s = ref_body_h / float(met["body_h"])
                scale = max(raw_s * 0.80, min(raw_s * 1.32, des_s))

            nw = max(1, round(trimmed.width * scale))
            nh = max(1, round(trimmed.height * scale))
            resized = trimmed.resize((nw, nh), Image.Resampling.LANCZOS)

            out_name = f"unit_{key}_{pose}.webp"
            out_path = os.path.join(ENEMIES_OUT_DIR, out_name)
            resized.save(out_path, format="WEBP", quality=85, method=6)
            nbytes = os.path.getsize(out_path)
            tr = measure_transparency_ratio(resized)
            assert tr > 0.20, f"{out_name} transparencyRatio {tr} <= 0.20!"

            meta = {
                "src": f"./assets/webp/enemies_v9/{out_name}",
                "width": nw,
                "height": nh,
                "footAnchorX": round(met["foot_ax"] * scale, 2),
                "footAnchorY": round(met["bottom_y"] * scale, 2),
                "bodyHeight": round(met["body_h"] * scale, 1),
                "transparencyRatio": tr,
                "webpBytes": nbytes,
            }
            manifest_sprites[key][pose] = meta
            qa_unit[pose] = (resized, meta)
            print(
                f"sprite   {key:10s} {pose:9s}: {nw:3d}x{nh:3d} "
                f"anchor=({meta['footAnchorX']:5.1f},{meta['footAnchorY']:5.1f}) "
                f"body={meta['bodyHeight']:5.1f} tr={tr:.3f} {nbytes:6d}B"
            )
        qa_rows.append((key, ref_body_h, qa_unit))

    # Render Sprite QA sheet: 4 units x (4 poses on light checker + 1 SW on dark obsidian to verify zero white halo!)
    cw, ch, pad = 250, 260, 10
    cols = 5
    sheet_w = cols * (cw + pad) + pad
    sheet_h = len(qa_rows) * (ch + pad) + 46
    sheet = Image.new("RGBA", (sheet_w, sheet_h), (16, 20, 28, 255))
    draw = ImageDraw.Draw(sheet)
    draw.text(
        (pad, 12),
        "V9 NEW ENEMY SPRITES (cols 1-4: SW/NE/atk_SW/atk_NE checker | col 5: SW on dark slate for halo check)",
        fill=(235, 240, 248, 255),
    )

    s_disp = 0.85
    for ri, (uk, ref_bh, qa_unit) in enumerate(qa_rows):
        cy = 38 + ri * (ch + pad)
        foot_y_line = cy + ch - 20
        head_y_line = int(round(foot_y_line - ref_bh * s_disp))

        panels = [("SW", False), ("NE", False), ("attack_SW", False), ("attack_NE", False), ("SW", True)]
        for ci, (pose, is_dark) in enumerate(panels):
            cx = pad + ci * (cw + pad)
            if is_dark:
                draw_checkerboard(sheet, cx, cy, cw, ch, cell=12, dark=True)
            else:
                draw_checkerboard(sheet, cx, cy, cw, ch, cell=12, dark=False)

            im, meta = qa_unit[pose]
            dw = max(1, round(im.width * s_disp))
            dh = max(1, round(im.height * s_disp))
            rim = im.resize((dw, dh), Image.Resampling.LANCZOS)
            ax = meta["footAnchorX"] * s_disp
            ay = meta["footAnchorY"] * s_disp
            dx = int(round(cx + cw / 2.0 - ax))
            dy = int(round(foot_y_line - ay))
            sheet.alpha_composite(rim, (dx, dy))

            draw.line([(cx, foot_y_line), (cx + cw, foot_y_line)], fill=(239, 68, 68, 220), width=1)
            pax = int(round(cx + cw / 2.0))
            draw.line([(pax - 7, foot_y_line), (pax + 7, foot_y_line)], fill=(220, 38, 38, 255), width=2)
            draw.line([(pax, foot_y_line - 7), (pax, foot_y_line + 7)], fill=(220, 38, 38, 255), width=2)
            for xx in range(cx, cx + cw, 10):
                draw.line([(xx, head_y_line), (min(cx + cw, xx + 5), head_y_line)], fill=(14, 165, 233, 220), width=2)

            label = f"{uk} DARK-HALO" if is_dark else f"{uk} {pose} (tr={meta['transparencyRatio']:.2f})"
            draw.rectangle([cx, cy, cx + cw, cy + 18], fill=(12, 16, 22, 225))
            draw.text((cx + 5, cy + 3), label, fill=(242, 246, 250, 255))

    qa_out = os.path.join(SCRATCH_DIR, "qa_v9_enemy_sprites.png")
    sheet.convert("RGB").save(qa_out, format="PNG")
    print(f"Saved sprite QA sheet: {qa_out}")

    return manifest_sprites


def process_props():
    os.makedirs(PROPS_OUT_DIR, exist_ok=True)
    manifest_props = {}
    qa_items = []

    for key, pattern, max_dim, title_ko, destructible, orientation, keep_pebbles in PROP_SPECS:
        src_path = find_latest_file(pattern)
        raw_im = Image.open(src_path).convert("RGB")
        rgba = remove_white_bg_and_defringe(raw_im, keep_small_pebbles=keep_pebbles)
        trimmed, _ = trim_rgba(rgba, margin=4)

        w, h = trimmed.size
        scale = min(1.0, max_dim / float(max(w, h)))
        nw = max(1, round(w * scale))
        nh = max(1, round(h * scale))
        resized = trimmed.resize((nw, nh), Image.Resampling.LANCZOS)

        ax, ay = measure_prop_anchor(resized, is_ground=(orientation == "ground-tile"))
        tr = measure_transparency_ratio(resized)
        assert tr > 0.20, f"prop_{key}.webp transparencyRatio {tr} <= 0.20!"

        out_name = f"prop_{key}.webp"
        out_path = os.path.join(PROPS_OUT_DIR, out_name)
        resized.save(out_path, format="WEBP", quality=85, method=6)
        nbytes = os.path.getsize(out_path)

        meta = {
            "src": f"./assets/webp/props_v9/{out_name}",
            "width": nw,
            "height": nh,
            "footAnchorX": ax,
            "footAnchorY": ay,
            "transparencyRatio": tr,
            "webpBytes": nbytes,
            "titleKo": title_ko,
            "destructible": destructible,
            "orientation": orientation,
        }
        manifest_props[key] = meta
        qa_items.append((key, resized, meta))
        print(
            f"prop     {key:15s}: {nw:3d}x{nh:3d} "
            f"anchor=({ax:5.1f},{ay:5.1f}) tr={tr:.3f} {nbytes:6d}B"
        )

    # Render Prop QA sheet: row 1 = light checker, row 2 = dark obsidian slate (verify zero white halo!)
    cw, ch, pad = 280, 280, 12
    cols = len(qa_items)
    sheet = Image.new("RGBA", (cols * (cw + pad) + pad, 2 * (ch + pad) + 48), (16, 20, 28, 255))
    draw = ImageDraw.Draw(sheet)
    draw.text(
        (pad, 12),
        "V9 CITADEL WALLS & DESTRUCTIBLE PROPS (row 1: light checker | row 2: dark slate halo check)",
        fill=(235, 240, 248, 255),
    )

    for ci, (key, im, meta) in enumerate(qa_items):
        for ri, is_dark in enumerate((False, True)):
            cx = pad + ci * (cw + pad)
            cy = 40 + ri * (ch + pad)
            draw_checkerboard(sheet, cx, cy, cw, ch, cell=12, dark=is_dark)

            s = min((cw - 24) / float(im.width), (ch - 36) / float(im.height))
            dw = max(1, round(im.width * s))
            dh = max(1, round(im.height * s))
            rim = im.resize((dw, dh), Image.Resampling.LANCZOS)
            dx = cx + (cw - dw) // 2
            dy = cy + 24 + (ch - 32 - dh) // 2
            sheet.alpha_composite(rim, (dx, dy))

            # Draw red anchor crosshair
            pax = int(round(dx + meta["footAnchorX"] * s))
            pay = int(round(dy + meta["footAnchorY"] * s))
            draw.line([(pax - 8, pay), (pax + 8, pay)], fill=(239, 68, 68, 255), width=2)
            draw.line([(pax, pay - 8), (pax, pay + 8)], fill=(239, 68, 68, 255), width=2)

            label = f"{key} DARK" if is_dark else f"{key} ({meta['width']}x{meta['height']} tr={meta['transparencyRatio']:.2f})"
            draw.rectangle([cx, cy, cx + cw, cy + 18], fill=(12, 16, 22, 225))
            draw.text((cx + 5, cy + 3), label, fill=(242, 246, 250, 255))

    qa_out = os.path.join(SCRATCH_DIR, "qa_v9_props.png")
    sheet.convert("RGB").save(qa_out, format="PNG")
    print(f"Saved prop QA sheet: {qa_out}")

    return manifest_props


def main():
    os.makedirs(SCRATCH_DIR, exist_ok=True)
    portraits = process_portraits()
    sprites = process_sprites()
    props = process_props()

    manifest = {
        "version": "v9",
        "counts": {
            "portraits": len(portraits),
            "spriteSets": len(sprites),
            "spriteFiles": sum(len(v) for v in sprites.values()),
            "props": len(props),
        },
        "portraits": portraits,
        "sprites": sprites,
        "props": props,
    }

    with open(MANIFEST_PATH, "w", encoding="utf-8") as f:
        json.dump(manifest, f, ensure_ascii=False, indent=2)
    print(f"\nWrote manifest: {MANIFEST_PATH} ({os.path.getsize(MANIFEST_PATH)} bytes)")


if __name__ == "__main__":
    main()
