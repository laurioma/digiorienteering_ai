"""Touch runner checks with Chromium mobile emulation and an isolated profile."""
import base64
import json
import os
import re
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


def brightness(page):
    """Mean brightness of the scenery, read back from a screenshot."""
    size = page.viewport_size
    clip = dict(x=size["width"] * .35, y=size["height"] * .1,
                width=size["width"] * .3, height=size["height"] * .2)
    shot = base64.b64encode(page.screenshot(clip=clip)).decode()
    return page.evaluate("""async data => {
        const image = new Image();
        image.src = 'data:image/png;base64,' + data;
        await image.decode();
        const c = document.createElement('canvas');
        c.width = image.width; c.height = image.height;
        const x = c.getContext('2d'); x.drawImage(image, 0, 0);
        const d = x.getImageData(0, 0, c.width, c.height).data;
        let sum = 0;
        for (let i = 0; i < d.length; i += 4) sum += d[i] + d[i + 1] + d[i + 2];
        return sum / d.length * 4 / 3;
    }""", shot)


with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=os.environ.get("CHROMIUM"),
                                args=["--enable-unsafe-swiftshader"])
    # Phones are played sideways, tablets also upright.
    for width, height in [(844, 390), (768, 1024)]:
        context = browser.new_context(viewport=dict(width=width, height=height),
                                      device_scale_factor=2, is_mobile=True, has_touch=True)
        page = context.new_page()
        page.set_default_timeout(10000)
        errors = []
        page.on("pageerror", lambda error: errors.append(str(error)))
        page.set_content(html)
        expect(page.locator(".touch-help")).to_be_visible()
        expect(page.locator("#turn")).to_be_hidden()
        # The canvas once kept the page wider than an upright screen.
        assert page.evaluate("innerWidth") == width
        box = page.locator("#start").bounding_box()
        assert box["y"] + box["height"] <= height, box
        assert box["y"] + box["height"] <= page.locator("#panel").bounding_box()["y"] + page.locator("#panel").bounding_box()["height"]
        # With browser bars a sideways phone can be this low. Nothing to press may need scrolling.
        if height < 600:
            page.set_viewport_size(dict(width=667, height=280))
            for choice in ["#daylight label >> nth=0", "#daylight label >> nth=1", "#hear", "#start"]:
                box = page.locator(choice).bounding_box()
                assert box["y"] >= 0 and box["y"] + box["height"] <= 280 and box["height"] >= 44, (choice, box)
            page.set_viewport_size(dict(width=width, height=height))
        page.locator("#start").tap()
        expect(page.locator("#touch-controls")).to_be_visible()
        expect(page.locator("#track")).to_be_hidden()
        assert not page.evaluate("!!document.pointerLockElement")
        # The checks below need north up. Turning with the runner is the default.
        page.locator("#aligned").evaluate("box=>box.click()")
        box = page.locator("#map").bounding_box()
        assert height - 14 < box["y"] + box["height"] < height and width - 14 < box["x"] + box["width"] < width, box
        for selector in ["#move", "#compass"]:
            box = page.locator(selector).bounding_box()
            assert 0 <= box["x"] and box["x"] + box["width"] <= width, selector
            assert 0 <= box["y"] and box["y"] + box["height"] <= height, selector
        cdp = context.new_cdp_session(page)
        look = dict(x=width * .7, y=height * .4, id=2)
        cdp.send("Input.dispatchTouchEvent", dict(type="touchStart", touchPoints=[look]))
        look["x"] += 70
        cdp.send("Input.dispatchTouchEvent", dict(type="touchMove", touchPoints=[look]))
        cdp.send("Input.dispatchTouchEvent", dict(type="touchEnd", touchPoints=[]))
        page.locator('#rose:not([transform="rotate(0)"])').wait_for()
        expect(page.locator("body")).not_to_have_class(re.compile("map-open"))
        page.locator("#map").tap()
        expect(page.locator("#map")).to_be_visible()
        expect(page.locator("#track")).to_be_hidden()
        page.locator("#plus").tap()
        expect(page.locator("#sheet")).to_have_attribute(
            "style", "transform: translate(0px, 0px) scale(1.5);")
        page.locator("#fit").tap()
        # Pinch with two fingers, then double-tap. The view must survive closing the map.
        view = page.locator("#map-view").bounding_box()
        shown = lambda: page.evaluate("""()=>{const s=document.querySelector('#sheet').getBoundingClientRect(),v=document.querySelector('#map-view').getBoundingClientRect(),
            side=Math.min(s.width,s.height);return {zoom:+document.querySelector('#sheet').style.transform.match(/scale\\((.*)\\)/)[1],
            x:(v.x+v.width/2-s.x-(s.width-side)/2)/side,y:(v.y+v.height/2-s.y-(s.height-side)/2)/side}}""")
        fingers = lambda gap: [point(view, dx=-gap, dy=20, identity=1), point(view, dx=gap, dy=20, identity=2)]
        cdp.send("Input.dispatchTouchEvent", dict(type="touchStart", touchPoints=fingers(25)))
        for gap in (35, 50, 75):
            cdp.send("Input.dispatchTouchEvent", dict(type="touchMove", touchPoints=fingers(gap)))
        cdp.send("Input.dispatchTouchEvent", dict(type="touchEnd", touchPoints=[]))
        pinched = shown()
        assert 2.6 < pinched["zoom"] < 3.4, pinched
        page.touchscreen.tap(view["x"] + view["width"] * .6, view["y"] + view["height"] * .5)
        page.touchscreen.tap(view["x"] + view["width"] * .6, view["y"] + view["height"] * .5)
        zoomed = shown()
        assert abs(zoomed["zoom"] / pinched["zoom"] - 2.2) < .01, zoomed
        page.locator("#close").tap()
        expect(page.locator("body")).not_to_have_class(re.compile("map-open"))
        # In the corner it shows the same part, small and clear of the other controls.
        small, corner = page.locator("#map").bounding_box(), shown()
        assert all(abs(corner[k] - zoomed[k]) < .005 for k in corner), (corner, zoomed)
        assert .05 * width * height < small["width"] * small["height"] < (.08 if height < 600 else .11) * width * height, small
        for selector in ["#hud", "#move", "#compass", "#jump"]:
            box = page.locator(selector).bounding_box()
            assert (box["x"] >= small["x"] + small["width"] or box["x"] + box["width"] <= small["x"] or
                    box["y"] >= small["y"] + small["height"] or box["y"] + box["height"] <= small["y"]), selector
        # Jump is out of the way while the map is open.
        page.locator("#jump").tap()
        page.locator("#map").tap()
        expect(page.locator("#jump")).to_be_hidden()
        page.locator("#close").tap()
        # A drag that starts on it looks around instead of opening it.
        before = page.locator("#rose").get_attribute("transform")
        thumb = dict(x=small["x"] + small["width"] / 2, y=small["y"] + small["height"] / 2, id=3)
        cdp.send("Input.dispatchTouchEvent", dict(type="touchStart", touchPoints=[thumb]))
        thumb["x"] -= 60
        cdp.send("Input.dispatchTouchEvent", dict(type="touchMove", touchPoints=[thumb]))
        cdp.send("Input.dispatchTouchEvent", dict(type="touchEnd", touchPoints=[]))
        expect(page.locator("#rose")).not_to_have_attribute("transform", before)
        expect(page.locator("body")).not_to_have_class(re.compile("map-open"))
        page.touchscreen.tap(small["x"] + small["width"] / 2, small["y"] + small["height"] / 2)
        expect(page.locator("body")).to_have_class(re.compile("map-open"))
        page.locator("#close").tap()
        expect(page.locator("body")).not_to_have_class(re.compile("map-open"))
        page.locator("#map").tap()
        assert shown() == zoomed
        page.set_viewport_size(dict(width=height, height=width))
        page.set_viewport_size(dict(width=width, height=height))
        page.wait_for_timeout(200)
        turned = shown()
        assert all(abs(turned[k] - zoomed[k]) < .02 for k in turned), (turned, zoomed)
        # The leg runs from (50, 50) to (50, 70) on a 100 m sheet.
        page.locator("#leg").tap()
        expect(page.locator("#leg")).to_have_attribute("aria-pressed", "true")
        page.locator("#fit").tap()
        expect(page.locator("#leg")).to_have_attribute("aria-pressed", "false")
        # The map window has the shape of the sheet: no bars, open or small.
        def bars():
            page.locator("body").evaluate("document.fonts.ready")
            sheet, window = page.locator("#sheet").bounding_box(), page.locator("#map-view").bounding_box()
            return abs(sheet["width"] - window["width"]) + abs(sheet["height"] - window["height"]) + abs(sheet["width"] - sheet["height"])
        page.set_content(html)
        page.locator("#start").tap()
        assert bars() < 2
        page.locator("#map").tap()
        assert bars() < 2
        for button in page.locator("#map-tools button").all():
            box = button.bounding_box()
            assert box["y"] + box["height"] <= height and box["x"] + box["width"] <= width and box["height"] >= 44, box
        # An aligned map turns against the heading, like the compass rose, open or small.
        turn = lambda: page.evaluate("""()=>{const m=new DOMMatrix(getComputedStyle(document.querySelector('#sheet')).transform);
            return [Math.round(Math.atan2(m.b,m.a)*180/Math.PI),((-document.querySelector('#rose').getAttribute('transform').match(/-?\\d+/)[0]+540)%360)-180]}""")
        expect(page.locator("#aligned")).to_be_checked()
        page.locator("#close").tap()
        scale = lambda: page.evaluate("()=>{const m=new DOMMatrix(getComputedStyle(document.querySelector('#sheet')).transform);return Math.hypot(m.a,m.b)}")
        assert abs(scale() - 1) < .001, scale()
        assert turn() == [0, 0], turn()
        look = dict(x=width * .6, y=height * .4, id=4)
        cdp.send("Input.dispatchTouchEvent", dict(type="touchStart", touchPoints=[look]))
        look["x"] += 100
        cdp.send("Input.dispatchTouchEvent", dict(type="touchMove", touchPoints=[look]))
        cdp.send("Input.dispatchTouchEvent", dict(type="touchEnd", touchPoints=[]))
        page.locator('#rose:not([transform="rotate(0)"])').wait_for()
        page.wait_for_timeout(100)
        assert turn()[0] == -turn()[1] and turn()[1] > 15, turn()
        assert abs(scale() - 1) < .001, scale()
        # The turned small map stays on the screen and clear of the thumb pad.
        box, pad = page.locator("#sheet").bounding_box(), page.locator("#move").bounding_box()
        assert box["x"] + box["width"] <= width and box["y"] + box["height"] <= height and box["x"] > pad["x"] + pad["width"], box
        page.locator("#map").tap()
        assert turn()[0] == -turn()[1] < -15, turn()
        page.locator("#map-notes label").tap()
        assert turn()[0] == 0, turn()
        page.set_content(html)
        page.locator("#start").tap()
        page.locator('#rose[transform="rotate(0)"]').wait_for()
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
        expect(page.locator("#legs span")).to_have_count(1)
        assert page.locator("#legs").inner_text().startswith("Finish 0:0")
        assert page.evaluate("document.documentElement.scrollWidth") <= width
        page.locator("#plus").tap()
        expect(page.locator("#sheet")).to_have_attribute(
            "style", "transform: translate(0px, 0px) scale(1.5);")
        # Night is chosen on the same panel. Blocked storage must not matter.
        expect(page.locator("[name=daylight][value=day]")).to_be_checked()
        night = page.locator("#daylight label", has_text="Night")
        night.scroll_into_view_if_needed()
        assert night.bounding_box()["height"] >= 44
        night.tap()
        expect(page.locator("[name=daylight][value=night]")).to_be_checked()
        page.locator("#start").tap()
        expect(page.locator("#track")).to_be_hidden()
        expect(page.locator("#touch-controls")).to_be_visible()
        dark = brightness(page)
        assert dark < 60, dark
        cdp.send("Input.dispatchTouchEvent", dict(type="touchStart", touchPoints=[stick]))
        look = dict(x=width * .7, y=height * .4, id=2)
        cdp.send("Input.dispatchTouchEvent", dict(type="touchStart", touchPoints=[stick, look]))
        look["x"] += 3
        cdp.send("Input.dispatchTouchEvent", dict(type="touchMove", touchPoints=[stick, look]))
        page.locator('#tag:has-text("COURSE COMPLETE")').wait_for()
        cdp.send("Input.dispatchTouchEvent", dict(type="touchEnd", touchPoints=[]))
        page.locator("#daylight label", has_text="Day").tap()
        page.locator("#start").tap()
        expect(page.locator("#touch-controls")).to_be_visible()
        light = brightness(page)
        assert light > 120, light
        assert not errors, errors
        print(f"{width}x{height}: touch look, map, zoom, movement-to-finish and night start passed")
        context.close()

    context = browser.new_context(viewport=dict(width=1280, height=800))
    page = context.new_page()
    page.set_content(html)
    page.locator("#start").click()
    expect(page.locator("#touch-controls")).to_be_hidden()
    # Sound starts with the run. N or the button turns it off.
    expect(page.locator("#mute")).to_have_attribute("aria-label", "Turn sound off")
    page.keyboard.press("n")
    expect(page.locator("#mute")).to_have_attribute("aria-label", "Turn sound on")
    page.keyboard.press("m")
    expect(page.locator("#map")).to_be_visible()
    page.locator("#mute").click()
    expect(page.locator("#mute")).to_have_attribute("aria-label", "Turn sound off")
    page.locator("#aligned").uncheck()
    page.keyboard.press("+")
    expect(page.locator("#sheet")).to_have_attribute("style", "transform: translate(0px, 0px) scale(1.5);")
    page.keyboard.press("0")
    page.keyboard.press("m")
    expect(page.locator("body")).not_to_have_class(re.compile("map-open"))
    page.keyboard.down("w")
    page.locator('#tag:has-text("COURSE COMPLETE")').wait_for()
    page.keyboard.up("w")
    expect(page.locator("#track")).to_be_visible()
    assert page.locator("#track path").first.get_attribute("d").startswith("M50 50 L")
    page.locator("[name=daylight][value=day]").focus()
    page.keyboard.press("ArrowRight")
    expect(page.locator("[name=daylight][value=night]")).to_be_checked()
    page.locator("#start").click()
    expect(page.locator("#panel")).to_be_hidden()
    assert brightness(page) < 60
    print("Desktop map, keyboard movement-to-finish and night start passed")
    context.close()

    # The homepage receives splits, distance and a timed track from the frame.
    course = dict(world, controls=[dict(x=50, z=53), dict(x=50, z=54), dict(x=50, z=70)])
    page = browser.new_context(viewport=dict(width=1280, height=800)).new_page()
    page.set_content("<iframe style='width:1200px;height:700px'></iframe>")
    page.evaluate("""html=>{window.got=[];addEventListener('message',e=>got.push(e.data));
        document.querySelector('iframe').srcdoc=html}""", html.replace(json.dumps(world), json.dumps(course)))
    page.wait_for_function("got.some(m=>m.type==='course-ready')")
    game = page.frames[1]
    game.locator("#start").click()
    page.keyboard.down("w")
    page.wait_for_timeout(300)
    page.keyboard.press("r")
    page.wait_for_function("got.some(m=>m.type==='course-finished')")
    page.keyboard.up("w")
    # Running again must forget the first attempt. The blocked frame then punches two controls at once.
    page.evaluate("got=[]")
    game.locator("#start").click()
    page.keyboard.down("w")
    game.evaluate("()=>{const t=performance.now();while(performance.now()-t<400);}")
    page.wait_for_function("got.some(m=>m.type==='course-finished')")
    page.keyboard.up("w")
    run = page.evaluate("got.find(m=>m.type==='course-finished')")
    marks = run["splits"]
    assert len(marks) == 3 and marks[-1] == run["elapsed"], run
    assert run["device"] == "computer", run
    assert 0 < marks[0] < marks[1] < marks[2], marks
    assert 15 <= run["distance"] <= 17, run["distance"]
    times = [p["t"] for p in run["track"]]
    assert times == sorted(times) and times[0] == 0 and times[-1] == run["elapsed"], times
    expect(game.locator("#legs b")).to_have_text(["1", "2", "Finish"])
    expect(game.locator("#intro")).to_contain_text(f"in {run['distance']} m")
    print("Splits, distance and timed track in the finish message passed")
    browser.close()
