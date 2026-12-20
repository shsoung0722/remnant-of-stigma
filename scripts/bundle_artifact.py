import json
import os

ROOT_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
TEMPLATE_PATH = os.path.join(ROOT_DIR, "src", "template.html")
ASSETS_PATH = os.path.join(ROOT_DIR, "assets", "bundle_payload.json")
HEROES_MANIFEST_PATH = os.path.join(ROOT_DIR, "public", "assets", "v9_heroes_manifest.json")
ENEMIES_MANIFEST_PATH = os.path.join(ROOT_DIR, "public", "assets", "v9_enemies_manifest.json")
V10_PROPS_MANIFEST_PATH = os.path.join(ROOT_DIR, "public", "assets", "v10_props_manifest.json")

ENGINE_PARTS = [
    os.path.join(ROOT_DIR, "src", "engine", "map_v9.js"),
    os.path.join(ROOT_DIR, "src", "engine", "stats_v9.js"),
    os.path.join(ROOT_DIR, "src", "engine", "units_v9.js"),
    os.path.join(ROOT_DIR, "src", "engine", "combat_v9.js"),
    os.path.join(ROOT_DIR, "src", "engine", "studio_v10.js"),
]

RUNTIME_PARTS = [
    os.path.join(ROOT_DIR, "src", "runtime", "ui_v9.js"),
    os.path.join(ROOT_DIR, "src", "runtime", "cloud_v10.js"),
    os.path.join(ROOT_DIR, "src", "runtime", "studio_ui_v10.js"),
    os.path.join(ROOT_DIR, "src", "runtime", "canvas_v9.js"),
]

HOSTING_HTML = os.path.join(ROOT_DIR, "public", "index.html")
EXTRA_OUT_HTML = os.environ.get("ARTIFACT_OUT_HTML", "")

ASSET_MARKER = "/*__ASSET_PAYLOAD__*/ null"
JS_MARKER = "/*__GAME_ENGINE_JS__*/"


def read_text(path):
    with open(path, "r", encoding="utf-8") as f:
        return f.read()


def read_compact_json(path):
    with open(path, "r", encoding="utf-8") as f:
        data = json.load(f)
    return json.dumps(data, ensure_ascii=False, separators=(",", ":"))


def main():
    html = read_text(TEMPLATE_PATH)
    assets = read_text(ASSETS_PATH).strip()
    heroes_manifest_json = read_compact_json(HEROES_MANIFEST_PATH)
    enemies_manifest_json = read_compact_json(ENEMIES_MANIFEST_PATH)
    v10_props_manifest_json = read_compact_json(V10_PROPS_MANIFEST_PATH)

    chunks = []
    for p in ENGINE_PARTS:
        rel = os.path.relpath(p, ROOT_DIR)
        chunks.append(f"// ===== {rel} =====\n" + read_text(p).rstrip())

    # Embed v9 hero & enemy/prop manifests + v10 placeable lore props manifest synchronously right before ui_v9.js
    chunks.append(
        "// ===== Embedded v9/v10 Asset Manifests =====\n"
        f"window.__V9_HEROES_MANIFEST__ = {heroes_manifest_json};\n"
        f"window.__V9_ENEMIES_MANIFEST__ = {enemies_manifest_json};\n"
        f"window.__V10_PROPS_MANIFEST__ = {v10_props_manifest_json};"
    )

    for p in RUNTIME_PARTS:
        rel = os.path.relpath(p, ROOT_DIR)
        chunks.append(f"// ===== {rel} =====\n" + read_text(p).rstrip())

    combined_js = "\n\n".join(chunks) + "\n"

    assert html.count(ASSET_MARKER) == 1, f"Expected 1 asset marker, got {html.count(ASSET_MARKER)}"
    assert html.count(JS_MARKER) == 1, f"Expected 1 JS marker, got {html.count(JS_MARKER)}"

    bundled = html.replace(ASSET_MARKER, assets, 1).replace(JS_MARKER, combined_js, 1)

    assert ASSET_MARKER not in bundled, "Asset marker left behind!"
    assert JS_MARKER not in bundled, "JS marker left behind!"
    webp_count = bundled.count("data:image/webp;base64,")
    assert webp_count == 47, f"Expected 47 WebP data URIs (8x5 sprites + 6 portraits + 1 cutin), got {webp_count}"

    os.makedirs(os.path.dirname(HOSTING_HTML), exist_ok=True)
    with open(HOSTING_HTML, "w", encoding="utf-8") as f:
        f.write(bundled)

    if EXTRA_OUT_HTML:
        os.makedirs(os.path.dirname(EXTRA_OUT_HTML), exist_ok=True)
        with open(EXTRA_OUT_HTML, "w", encoding="utf-8") as f:
            f.write(bundled)

    size_kb = os.path.getsize(HOSTING_HTML) / 1024.0
    print(f"Bundled v9 successfully -> {HOSTING_HTML}")
    if EXTRA_OUT_HTML:
        print(f"Extra artifact copy     -> {EXTRA_OUT_HTML}")
    print(f"Size: {size_kb:.1f} KB, Embedded WebP URIs: {webp_count}")


if __name__ == "__main__":
    main()
