"""Touch runner checks with Chromium mobile emulation and an isolated profile."""
import json
import os
from pathlib import Path
from playwright.sync_api import expect, sync_playwright

web = Path(__file__).resolve().parent
world = dict(name="Touch sprint", width=100, height=100,
             spawn=dict(x=50, z=50), controls=[dict(x=50, z=70)],
             features=[], trees=[], buildings=[], fences=[], landmarks=[],
             fixtures=[], details=[])
png = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jR1sAAAAASUVORK5CYII="
html = (web / "index.html").read_text(encoding="utf8").replace(
    "__WORLD__", json.dumps(world)).replace("__PNG__", png).replace(
    "__BUNDLE__", (web / "preview.bundle.js").read_text(encoding="utf8"))


def point(box, dx=0, dy=0, identity=1):
    return dict(x=box["x"] + box["width"] / 2 + dx,
                y=box["y"] + box["height"] / 2 + dy, id=identity)


with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=os.environ.get("CHROMIUM"),
                                args=["--enable-unsafe-swiftshader"])
    for width, height in [(844, 390), (390, 844)]:
        context = browser.new_context(viewport=dict(width=width, height=height),
                                      is_mobile=True, has_touch=True)
        page = context.new_page()
        page.set_default_timeout(10000)
        errors = []
        page.on("pageerror", lambda error: errors.append(str(error)))
        page.set_content(html)
        expect(page.locator(".touch-help")).to_be_visible()
        page.locator("#start").tap()
        expect(page.locator("#touch-controls")).to_be_visible()
        expect(page.locator("#track")).to_be_hidden()
        assert not page.evaluate("!!document.pointerLockElement")
        for selector in ["#move", "#touch-map", "#touch-bearing", "#walk", "#restart"]:
            box = page.locator(selector).bounding_box()
            assert 0 <= box["x"] and box["x"] + box["width"] <= width, selector
            assert 0 <= box["y"] and box["y"] + box["height"] <= height, selector
        cdp = context.new_cdp_session(page)
        look = dict(x=width * .7, y=height * .4, id=2)
        cdp.send("Input.dispatchTouchEvent", dict(type="touchStart", touchPoints=[look]))
        look["x"] += 70
        cdp.send("Input.dispatchTouchEvent", dict(type="touchMove", touchPoints=[look]))
        cdp.send("Input.dispatchTouchEvent", dict(type="touchEnd", touchPoints=[]))
        page.locator('#bearing:not(:has-text("000°"))').wait_for()
        expect(page.locator("#map")).to_be_hidden()
        page.locator("#touch-map").tap()
        expect(page.locator("#map")).to_be_visible()
        expect(page.locator("#track")).to_be_hidden()
        page.locator("#plus").tap()
        expect(page.locator("#sheet")).to_have_attribute(
            "style", "transform: translate(0px, 0px) scale(1.5);")
        page.locator("#fit").tap()
        page.locator("#touch-bearing").tap()
        sheet = page.locator("#sheet").bounding_box()
        side = min(sheet["width"], sheet["height"])
        left = sheet["x"] + (sheet["width"] - side) / 2
        top = sheet["y"] + (sheet["height"] - side) / 2
        page.touchscreen.tap(left + side * .3, top + side * .45)
        page.touchscreen.tap(left + side * .7, top + side * .45)
        expect(page.locator("#azimuth")).to_contain_text("090°")
        page.locator("#touch-bearing").tap()
        expect(page.locator("#map")).to_be_hidden()
        page.locator("#walk").tap()
        expect(page.locator("#walk")).to_have_attribute("aria-pressed", "true")
        page.locator("#walk").tap()
        expect(page.locator("#walk")).to_have_attribute("aria-pressed", "false")
        page.locator("#restart").tap()
        page.locator('#bearing:has-text("000°")').wait_for()
        pad = page.locator("#move").bounding_box()
        stick = point(pad, dy=-pad["width"] * .32)
        cdp.send("Input.dispatchTouchEvent", dict(type="touchStart", touchPoints=[stick]))
        look = dict(x=width * .7, y=height * .4, id=2)
        cdp.send("Input.dispatchTouchEvent", dict(type="touchStart", touchPoints=[stick, look]))
        look["x"] += 3
        cdp.send("Input.dispatchTouchEvent", dict(type="touchMove", touchPoints=[stick, look]))
        page.locator('#tag:has-text("COURSE COMPLETE")').wait_for()
        cdp.send("Input.dispatchTouchEvent", dict(type="touchEnd", touchPoints=[]))
        expect(page.locator("#touch-controls")).to_be_hidden()
        expect(page.locator("#map")).to_be_visible()
        expect(page.locator("#track")).to_be_visible()
        path = page.locator("#track path").first.get_attribute("d")
        assert path.startswith("M50 50 L"), path
        assert float(path.split()[-1]) < 35, path
        page.locator("#plus").tap()
        expect(page.locator("#sheet")).to_have_attribute(
            "style", "transform: translate(0px, 0px) scale(1.5);")
        page.locator("#start").tap()
        expect(page.locator("#track")).to_be_hidden()
        assert not errors, errors
        print(f"{width}x{height}: touch look, map, zoom, bearing, walk, restart and movement-to-finish passed")
        context.close()

    context = browser.new_context(viewport=dict(width=1280, height=800))
    page = context.new_page()
    page.set_content(html)
    page.locator("#start").click()
    expect(page.locator("#touch-controls")).to_be_hidden()
    page.keyboard.press("m")
    expect(page.locator("#map")).to_be_visible()
    page.keyboard.press("b")
    assert page.locator("body").evaluate("el => el.classList.contains('setting')")
    page.keyboard.press("b")
    expect(page.locator("#map")).to_be_hidden()
    page.keyboard.down("w")
    page.locator('#tag:has-text("COURSE COMPLETE")').wait_for()
    page.keyboard.up("w")
    expect(page.locator("#track")).to_be_visible()
    assert page.locator("#track path").first.get_attribute("d").startswith("M50 50 L")
    print("Desktop map, bearing and keyboard movement-to-finish passed")
    context.close()
    browser.close()
