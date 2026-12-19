import base64
import io
import json
import math
import os
from collections import deque
from PIL import Image, ImageDraw

ARTIFACT_DIR = "/home/antigravity/.gemini/jetski/brain/v1/default/jetski_remote_agents_3p_devbox/e8dedf61-ac22-4667-9d25-4fec95a5f273"
HERO_PAYLOAD = os.path.join(ARTIFACT_DIR, "scratch", "sprites_payload.json")

IDLE_SHEETS = {
    "ally":         os.path.join(ARTIFACT_DIR, "ally_sprites_1797651420921.jpg"),
    "boss":         os.path.join(ARTIFACT_DIR, "boss_sprites_1797651422556.jpg"),
    "soldier":      os.path.join(ARTIFACT_DIR, "soldier_sprites_1797651422877.jpg"),
    "shield":       os.path.join(ARTIFACT_DIR, "shield_sprites_1797653750876.jpg"),
    "lancer":       os.path.join(ARTIFACT_DIR, "lancer_sprites_1797653764143.jpg"),
    "archer":       os.path.join(ARTIFACT_DIR, "archer_sprites_1797653754880.jpg"),
    "enemy_archer": os.path.join(ARTIFACT_DIR, "enemy_archer_sprites_1797653755734.jpg"),
}

ATTACK_SHEETS = {
    "hero":         os.path.join(ARTIFACT_DIR, "hero_attack_sprites_1797652552718.jpg"),
    "ally":         os.path.join(ARTIFACT_DIR, "ally_attack_sprites_1797652544869.jpg"),
    "boss":         os.path.join(ARTIFACT_DIR, "boss_attack_sprites_1797652554286.jpg"),
    "soldier":      os.path.join(ARTIFACT_DIR, "soldier_attack_sprites_1797652559301.jpg"),
    "shield":       os.path.join(ARTIFACT_DIR, "shield_attack_sprites_1797653806587.jpg"),
    "lancer":       os.path.join(ARTIFACT_DIR, "lancer_attack_sprites_1797653809812.jpg"),
    "archer":       os.path.join(ARTIFACT_DIR, "archer_attack_sprites_1797653802535.jpg"),
    "enemy_archer": os.path.join(ARTIFACT_DIR, "enemy_archer_attack_sprites_1797653802043.jpg"),
}

# (path, left_unit, flip_left, right_unit, flip_right)
HIT_SPECS = [
    (os.path.join(ARTIFACT_DIR, "allies_hit_sprites_1797652566931.jpg"),        "hero",   True,  "ally",         False),
    (os.path.join(ARTIFACT_DIR, "enemies_hit_sprites_1797652569550.jpg"),       "boss",   False, "soldier",      True),
    (os.path.join(ARTIFACT_DIR, "shield_lancer_hit_sprites_1797653810646.jpg"), "shield", False, "lancer",       False),
    (os.path.join(ARTIFACT_DIR, "archers_hit_sprites_1797653818600.jpg"),       "archer", False, "enemy_archer", False),
]

PORTRAITS = {
    "hero":   os.path.join(ARTIFACT_DIR, "hero_portrait_1797651408425.jpg"),
    "ally":   os.path.join(ARTIFACT_DIR, "ally_portrait_1797651449464.jpg"),
    "boss":   os.path.join(ARTIFACT_DIR, "boss_portrait_1797651446709.jpg"),
    "shield": os.path.join(ARTIFACT_DIR, "shield_portrait_1797653853225.jpg"),
    "lancer": os.path.join(ARTIFACT_DIR, "lancer_portrait_1797653854692.jpg"),
    "archer": os.path.join(ARTIFACT_DIR, "archer_portrait_1797653854100.jpg"),
}
CUTIN_PATH = os.path.join(ARTIFACT_DIR, "hero_cutin_1797651409817.jpg")

TARGET_HEIGHTS = {
    "hero": 212,
    "ally": 204,
    "shield": 224,
    "lancer": 212,
    "archer": 204,
    "soldier": 212,
    "enemy_archer": 208,
    "boss": 250,
}

OUT_DIR = "/home/antigravity/genesis-prototype/assets"
BUNDLE_PATH = os.path.join(OUT_DIR, "bundle_payload.json")
QA_PATH = os.path.join(OUT_DIR, "qa_contact_sheet_v3.png")


def detect_corner_bg(img):
    px = img.load()
    w, h = img.size
    samples = []
    for x in (4, 12, w - 5, w - 13):
        for y in (4, 12, h - 5, h - 13):
            samples.append(px[x, y][:3])
    return (
        sum(s[0] for s in samples) / len(samples),
        sum(s[1] for s in samples) / len(samples),
        sum(s[2] for s in samples) / len(samples),
    )


def is_green_bg(r, g, b, bg_rgb, strict=False):
    dist = math.sqrt((r - bg_rgb[0]) ** 2 + (g - bg_rgb[1]) ** 2 + (b - bg_rgb[2]) ** 2)
    if b > 155 and b > r + 20 and (g - b) < 34:
        return False
    if strict:
        return dist < 52 or (g > 130 and g - max(r, b) > 52)
    return dist < 64 or (g > 118 and g - max(r, b) > 40)


def find_split_x(img, bg_rgb):
    w, h = img.size
    px = img.load()
    best_x = w // 2
    best_score = 10**9
    for x in range(int(w * 0.35), int(w * 0.65)):
        hits = 0
        for y in range(0, h, 2):
            if not is_green_bg(*px[x, y][:3], bg_rgb, strict=True):
                hits += 1
        score = hits * 1000 + abs(x - w // 2)
        if score < best_score:
            best_score = score
            best_x = x
    return best_x


def remove_chroma_bg(crop_img, bg_rgb):
    rgba = crop_img.convert("RGBA")
    w, h = rgba.size
    px = rgba.load()

    removed = [[False] * w for _ in range(h)]
    q = deque()

    def try_seed(x, y):
        if not removed[y][x] and is_green_bg(*px[x, y][:3], bg_rgb, strict=False):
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
                if is_green_bg(*px[nx, ny][:3], bg_rgb, strict=False):
                    removed[ny][nx] = True
                    q.append((nx, ny))

    # Enclosed chroma-key gap removal (bowstring loops, crossbow prods, leg gaps)
    visited = [[False] * w for _ in range(h)]
    for y in range(h):
        for x in range(w):
            if removed[y][x] or visited[y][x] or not is_green_bg(*px[x, y][:3], bg_rgb, strict=True):
                continue
            comp = []
            cq = deque([(x, y)])
            visited[y][x] = True
            while cq:
                cx, cy = cq.popleft()
                comp.append((cx, cy))
                for nx, ny in ((cx - 1, cy), (cx + 1, cy), (cx, cy - 1), (cx, cy + 1)):
                    if 0 <= nx < w and 0 <= ny < h and not removed[ny][nx] and not visited[ny][nx]:
                        if is_green_bg(*px[nx, ny][:3], bg_rgb, strict=True):
                            visited[ny][nx] = True
                            cq.append((nx, ny))
            if len(comp) >= 18:
                for cx, cy in comp:
                    removed[cy][cx] = True

    for y in range(h):
        for x in range(w):
            if removed[y][x]:
                r, g, b, _ = px[x, y]
                px[x, y] = (r, g, b, 0)

    # Discard tiny isolated specks (< 25px)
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
            if len(c) < 25 and len(c) < max_len * 0.008:
                for cx, cy in c:
                    r, g, b, _ = px[cx, cy]
                    px[cx, cy] = (r, g, b, 0)

    # 2px green-spill suppression & edge defringe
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
            if d in (1, 2):
                r, g, b, a = px[x, y]
                mx_rb = max(r, b)
                if g > mx_rb:
                    excess = g - mx_rb
                    if b > 155 and b > r + 20 and excess < 26:
                        new_g = min(g, b + 4)
                        new_a = a
                    else:
                        new_g = mx_rb
                        if d == 1 and excess > 22:
                            new_a = 0 if excess > 45 else min(a, 110)
                        elif d == 1 and excess > 10:
                            new_a = min(a, 180)
                        else:
                            new_a = a
                    px[x, y] = (r, new_g, b, new_a)

    return rgba


def _largest_run(xs):
    best = []
    cur = [xs[0]]
    for x in xs[1:]:
        if x <= cur[-1] + 5:
            cur.append(x)
        else:
            if len(cur) > len(best):
                best = cur
            cur = [x]
    if len(cur) > len(best):
        best = cur
    return best


def _trim(rgba, margin=4):
    w, h = rgba.size
    px = rgba.load()
    min_x, min_y, max_x, max_y = w, h, -1, -1
    for y in range(h):
        for x in range(w):
            if px[x, y][3] > 16:
                if x < min_x: min_x = x
                if x > max_x: max_x = x
                if y < min_y: min_y = y
                if y > max_y: max_y = y
    if max_x < min_x:
        raise RuntimeError("Empty sprite after background removal")
    return rgba.crop((max(0, min_x - margin), max(0, min_y - margin), min(w, max_x + 1 + margin), min(h, max_y + 1 + margin))), (max_y - min_y + 1)


def measure_body_metrics(trimmed):
    tw, th = trimmed.size
    px = trimmed.load()

    bottom_y = 0
    for y in range(int(th * 0.75), th):
        for x in range(tw):
            if px[x, y][3] > 64 and y > bottom_y:
                bottom_y = y

    run_widths, torso_mids = [], []
    for y in range(int(th * 0.42), int(th * 0.62)):
        xs = [x for x in range(tw) if px[x, y][3] > 128]
        if xs:
            run = _largest_run(xs)
            run_widths.append(run[-1] - run[0] + 1)
            torso_mids.append((run[0] + run[-1]) / 2.0)
    run_widths.sort()
    torso_w = run_widths[len(run_widths) // 2] if run_widths else tw * 0.5
    torso_mid = sum(torso_mids) / len(torso_mids) if torso_mids else tw / 2.0

    # Crown/head top: top-most row where largest contiguous opaque run >= 28% of torso width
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

    return {
        "body_h": max(1, bottom_y - head_top_y + 1),
        "head_top_y": head_top_y,
        "bottom_y": bottom_y,
        "foot_ax": head_mid * 0.45 + torso_mid * 0.55,
    }


def scale_and_encode(trimmed, scale, metrics):
    nw = max(1, round(trimmed.width * scale))
    nh = max(1, round(trimmed.height * scale))
    res = trimmed.resize((nw, nh), Image.Resampling.LANCZOS)
    buf = io.BytesIO()
    res.save(buf, format="WEBP", quality=83, method=6)
    return res, {
        "width": nw,
        "height": nh,
        "footAnchorX": round(metrics["foot_ax"] * scale, 2),
        "footAnchorY": round(metrics["bottom_y"] * scale, 2),
        "bodyHeight": round(metrics["body_h"] * scale, 1),
        "webpBytes": len(buf.getvalue()),
        "dataUri": "data:image/webp;base64," + base64.b64encode(buf.getvalue()).decode("ascii"),
    }


def encode_photo_webp(path, max_w=None, max_h=None, quality=80):
    im = Image.open(path).convert("RGB")
    w, h = im.size
    scale = 1.0
    if max_w is not None: scale = min(scale, max_w / float(w))
    if max_h is not None: scale = min(scale, max_h / float(h))
    if scale < 1.0:
        im = im.resize((max(1, round(w * scale)), max(1, round(h * scale))), Image.Resampling.LANCZOS)
    buf = io.BytesIO()
    im.save(buf, format="WEBP", quality=quality, method=6)
    return im, "data:image/webp;base64," + base64.b64encode(buf.getvalue()).decode("ascii"), len(buf.getvalue())


def draw_checkerboard(canvas, x0, y0, w, h, cell=12):
    draw = ImageDraw.Draw(canvas)
    for y in range(y0, y0 + h, cell):
        for x in range(x0, x0 + w, cell):
            c = (234, 238, 243, 255) if ((x - x0) // cell + (y - y0) // cell) % 2 == 0 else (204, 210, 219, 255)
            draw.rectangle([x, y, min(x + cell - 1, x0 + w - 1), min(y + cell - 1, y0 + h - 1)], fill=c)


def extract_pair(path, flip_left=False, flip_right=False):
    img = Image.open(path).convert("RGB")
    bg_rgb = detect_corner_bg(img)
    sx = find_split_x(img, bg_rgb)
    l_rgba = remove_chroma_bg(img.crop((0, 0, sx, img.height)), bg_rgb)
    r_rgba = remove_chroma_bg(img.crop((sx, 0, img.width, img.height)), bg_rgb)
    if flip_left: l_rgba = l_rgba.transpose(Image.Transpose.FLIP_LEFT_RIGHT)
    if flip_right: r_rgba = r_rgba.transpose(Image.Transpose.FLIP_LEFT_RIGHT)
    lt, lh = _trim(l_rgba)
    rt, rh = _trim(r_rgba)
    return (lt, lh, measure_body_metrics(lt)), (rt, rh, measure_body_metrics(rt))


def main():
    os.makedirs(OUT_DIR, exist_ok=True)
    bundle = {"units": {}, "portraits": {}, "cutins": {}}
    qa_imgs = {}
    qa_meta = {}
    ref_body_h = {}

    # 1. Hero idle SW/NE from original verified payload
    hero_src = json.load(open(HERO_PAYLOAD, "r", encoding="utf-8"))
    bundle["units"]["hero"] = {}
    qa_imgs["hero"] = {}
    qa_meta["hero"] = {}
    base_hero_h = max(hero_src["sprites"]["SW"]["height"], hero_src["sprites"]["NE"]["height"])
    h_scale = TARGET_HEIGHTS["hero"] / float(base_hero_h)
    for d in ("SW", "NE"):
        sp = hero_src["sprites"][d]
        im = Image.open(io.BytesIO(base64.b64decode(sp["dataUri"].split(",", 1)[1]))).convert("RGBA")
        m = measure_body_metrics(im)
        m["foot_ax"] = sp["footAnchorX"]
        m["bottom_y"] = sp["footAnchorY"]
        res, meta = scale_and_encode(im, h_scale, m)
        bundle["units"]["hero"][d] = meta
        qa_imgs["hero"][d] = res
        qa_meta["hero"][d] = meta
    ref_body_h["hero"] = bundle["units"]["hero"]["SW"]["bodyHeight"]
    print(f"hero         idle ref_body_h={ref_body_h['hero']}")

    # 2. All other idle sheets (SW & NE) — normalize NE body_h to SW body_h so raised spears don't shrink NE!
    for uk, path in IDLE_SHEETS.items():
        (lt, lh, lm), (rt, rh, rm) = extract_pair(path)
        s_sw = TARGET_HEIGHTS[uk] / float(lh)
        bundle["units"][uk] = {}
        qa_imgs[uk] = {}
        qa_meta[uk] = {}
        res_sw, meta_sw = scale_and_encode(lt, s_sw, lm)
        bundle["units"][uk]["SW"] = meta_sw
        qa_imgs[uk]["SW"] = res_sw
        qa_meta[uk]["SW"] = meta_sw
        ref_body_h[uk] = meta_sw["bodyHeight"]

        # Scale NE by core body_h matching SW!
        raw_ne = TARGET_HEIGHTS[uk] / float(rh)
        s_ne = max(raw_ne * 0.78, min(raw_ne * 1.38, ref_body_h[uk] / float(rm["body_h"])))
        res_ne, meta_ne = scale_and_encode(rt, s_ne, rm)
        bundle["units"][uk]["NE"] = meta_ne
        qa_imgs[uk]["NE"] = res_ne
        qa_meta[uk]["NE"] = meta_ne
        print(f"{uk:12s} idle ref_body={ref_body_h[uk]} SW=({meta_sw['width']}x{meta_sw['height']}) NE=({meta_ne['width']}x{meta_ne['height']}, body={meta_ne['bodyHeight']})")

    # 3. All attack sheets (SW & NE) body-height matched
    for uk, path in ATTACK_SHEETS.items():
        (lt, lh, lm), (rt, rh, rm) = extract_pair(path)
        for d, trim_im, rh_val, met in (("attack_SW", lt, lh, lm), ("attack_NE", rt, rh, rm)):
            raw_r = TARGET_HEIGHTS[uk] / float(rh_val)
            des_s = ref_body_h[uk] / float(met["body_h"])
            clamped_s = max(raw_r * 0.78, min(raw_r * 1.38, des_s))
            res, meta = scale_and_encode(trim_im, clamped_s, met)
            bundle["units"][uk][d] = meta
            qa_imgs[uk][d] = res
            qa_meta[uk][d] = meta
            print(f"{uk:12s} {d:9s}: body={meta['bodyHeight']} (ref {ref_body_h[uk]}) size=({meta['width']}x{meta['height']})")

    # 4. All hit sheets (SW) body-height matched
    for path, lu, fl, ru, fr in HIT_SPECS:
        (lt, lh, lm), (rt, rh, rm) = extract_pair(path, flip_left=fl, flip_right=fr)
        for uk, trim_im, rh_val, met in ((lu, lt, lh, lm), (ru, rt, rh, rm)):
            raw_r = TARGET_HEIGHTS[uk] / float(rh_val)
            des_s = ref_body_h[uk] / float(met["body_h"])
            clamped_s = max(raw_r * 0.78, min(raw_r * 1.35, des_s))
            res, meta = scale_and_encode(trim_im, clamped_s, met)
            bundle["units"][uk]["hit_SW"] = meta
            qa_imgs[uk]["hit_SW"] = res
            qa_meta[uk]["hit_SW"] = meta
            print(f"{uk:12s} hit_SW   : body={meta['bodyHeight']} (ref {ref_body_h[uk]}) size=({meta['width']}x{meta['height']})")

    # 5. Portraits & Cut-in
    qa_portraits = {}
    for pk, path in PORTRAITS.items():
        im, uri, nb = encode_photo_webp(path, max_h=300, quality=80)
        bundle["portraits"][pk] = uri
        qa_portraits[pk] = im
        print(f"portrait {pk:8s}: {im.size} {nb}B")
    _, cutin_uri, c_nb = encode_photo_webp(CUTIN_PATH, max_w=720, quality=80)
    bundle["cutins"]["hero"] = cutin_uri
    print(f"cutin hero       : {c_nb}B")

    with open(BUNDLE_PATH, "w", encoding="utf-8") as f:
        json.dump(bundle, f, ensure_ascii=False)
    total_kb = os.path.getsize(BUNDLE_PATH) / 1024.0
    print(f"Saved bundle: {BUNDLE_PATH} ({total_kb:.1f} KB)")

    # 6. Render QA v3 sheet for the 4 NEW unit types + 3 NEW portraits
    new_units = ["shield", "lancer", "archer", "enemy_archer"]
    poses = ["SW", "NE", "attack_SW", "attack_NE", "hit_SW"]
    cw, ch = 260, 265
    pad = 10
    sheet_w = len(poses) * (cw + pad) + pad
    sheet_h = len(new_units) * (ch + pad) + 280 + 50
    sheet = Image.new("RGBA", (sheet_w, sheet_h), (18, 22, 29, 255))
    draw = ImageDraw.Draw(sheet)
    draw.text((pad, 10), "V3 NEW UNIT QA: shield / lancer / archer / enemy_archer (red=foot base, cyan=head ref)", fill=(235, 240, 248, 255))

    s_disp = 0.80
    for ri, uk in enumerate(new_units):
        cy = 32 + ri * (ch + pad)
        foot_y_line = cy + ch - 20
        head_y_line = int(round(foot_y_line - ref_body_h[uk] * s_disp))
        for ci, pk in enumerate(poses):
            cx = pad + ci * (cw + pad)
            draw_checkerboard(sheet, cx, cy, cw, ch, cell=12)
            im = qa_imgs[uk][pk]
            meta = qa_meta[uk][pk]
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
            draw.rectangle([cx, cy, cx + 160, cy + 18], fill=(12, 16, 22, 220))
            draw.text((cx + 5, cy + 3), f"{uk} {pk}", fill=(242, 246, 250, 255))

    by = 32 + len(new_units) * (ch + pad) + 18
    cur_x = pad
    for pk in ("shield", "lancer", "archer"):
        pim = qa_portraits[pk].convert("RGBA")
        ps = 250.0 / pim.height
        pim = pim.resize((round(pim.width * ps), 250), Image.Resampling.LANCZOS)
        sheet.alpha_composite(pim, (cur_x, by))
        draw.rectangle([cur_x, by, cur_x + 120, by + 18], fill=(12, 16, 22, 220))
        draw.text((cur_x + 5, by + 3), f"{pk}_portrait", fill=(242, 246, 250, 255))
        cur_x += pim.width + 16

    sheet.convert("RGB").save(QA_PATH, format="PNG")
    print(f"Saved QA v3 sheet: {QA_PATH}")


if __name__ == "__main__":
    main()
