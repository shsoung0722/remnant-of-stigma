import os

ROOT_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
TEMPLATE_PATH = os.path.join(ROOT_DIR, "src", "template.html")
ASSETS_PATH = os.path.join(ROOT_DIR, "assets", "bundle_payload.json")
GAME_JS_PATH = os.path.join(ROOT_DIR, "src", "game.js")
HOSTING_HTML = os.path.join(ROOT_DIR, "public", "index.html")
EXTRA_OUT_HTML = os.environ.get("ARTIFACT_OUT_HTML", "")

ASSET_MARKER = "/*__ASSET_PAYLOAD__*/ null"
JS_MARKER = "/*__GAME_ENGINE_JS__*/"


def main():
    with open(TEMPLATE_PATH, "r", encoding="utf-8") as f:
        html = f.read()
    with open(ASSETS_PATH, "r", encoding="utf-8") as f:
        assets = f.read().strip()
    with open(GAME_JS_PATH, "r", encoding="utf-8") as f:
        game_js = f.read()

    assert html.count(ASSET_MARKER) == 1, f"Expected 1 asset marker, got {html.count(ASSET_MARKER)}"
    assert html.count(JS_MARKER) == 1, f"Expected 1 JS marker, got {html.count(JS_MARKER)}"

    bundled = html.replace(ASSET_MARKER, assets, 1).replace(JS_MARKER, game_js, 1)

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
    print(f"Bundled successfully -> {HOSTING_HTML}")
    if EXTRA_OUT_HTML:
        print(f"Extra artifact copy  -> {EXTRA_OUT_HTML}")
    print(f"Size: {size_kb:.1f} KB, WebP URIs: {webp_count}")


if __name__ == "__main__":
    main()
