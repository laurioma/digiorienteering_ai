"""Optional end-to-end checks. Run after building Fieldwork with Playwright and Pillow installed."""
import json
import os
from pathlib import Path
import tempfile
from zipfile import ZipFile

from PIL import Image
from playwright.sync_api import sync_playwright

root = Path(__file__).resolve().parents[1]
with sync_playwright() as pw, tempfile.TemporaryDirectory() as folder:
    tmp = Path(folder)
    browser = pw.chromium.launch(executable_path=os.environ.get('CHROMIUM'),
                                 args=['--enable-unsafe-swiftshader'])
    page = browser.new_page(viewport={'width': 1380, 'height': 910})
    errors = []
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.set_content((root/'Fieldwork.html').read_text(encoding='utf8'))
    page.wait_for_selector('#objects:not(:empty)')
    page.click('#openWorld')
    page.wait_for_selector('#areaMap .leaflet-overlay-pane path')
    before = page.input_value('#lon')
    page.locator('#areaMap').click(position={'x': 415, 'y': 240})
    assert page.input_value('#lon') != before
    page.select_option('#area', '1000')
    page.fill('#lat', '59.39')
    page.keyboard.press('Tab')
    assert page.input_value('#lat') == '59.39'
    page.click('#cancelArea')

    def save(button, name):
        page.click('#export')
        with page.expect_download() as download:
            page.click('#'+button)
        download.value.save_as(tmp/name)

    save('unity', 'original.zip')
    for ext in ['jpg','tiff','pdf','webp','png']:
        path = tmp/('course.'+ext)
        Image.new('RGB',(680,680),'lightblue').save(path)
        page.set_input_files('#file', path)
        page.wait_for_selector('#align[open]')
        page.fill('#angle','15')
        page.click('#applyImage')
        assert page.inner_text('#filename') == path.name

    save('unity','aligned.zip')
    with ZipFile(tmp/'original.zip') as a, ZipFile(tmp/'aligned.zip') as b:
        assert a.read('World.json') == b.read('World.json')
        assert a.read('Map.png') != b.read('Map.png')
        world = json.loads(a.read('World.json'))
        assert world['sources'] == ['OpenStreetMap','Geo3D · DTM · ETAK']
        assert len(world['trees']) > 3000
        assert world['elevation']['cols'] == 501
        assert max(world['elevation']['values']) - min(world['elevation']['values']) > 30
        assert world['fences'] and world['buildings'][0]['faces']
        assert {'bench','waste_basket'} <= {p['kind'] for p in world['fixtures']}
        assert {'paved','trail','steps'} <= {p.get('surface') for p in world['features']}
        assert world['features'] and world['buildings']
        assert 0 in world['land']['values']

    page.click('#play')
    preview = page.frame_locator('#game')
    preview.locator('#start').click()
    page.keyboard.press('v')
    assert preview.locator('#locator').count() == 0
    assert preview.locator('#next').inner_text() == 'Control 1'
    assert preview.locator('#compass').is_visible()
    page.keyboard.press('c')
    preview.locator('#compass').wait_for()
    page.keyboard.press('b')
    preview.locator('.setting #map').wait_for()
    bounds = preview.locator('#map-view').bounding_box()
    x, y = bounds['x'] + bounds['width']/3, bounds['y'] + bounds['height']/2
    page.mouse.move(x,y)
    dial = preview.locator('#dial')
    def centre():
        rect = dial.bounding_box()
        return (rect['x']+rect['width']/2,rect['y']+rect['height']/2)
    assert all(abs(a-b)<2 for a,b in zip(centre(),(x,y)))
    page.mouse.click(x,y)
    fixed = centre()
    page.mouse.move(x+80,y)
    assert centre() == fixed
    page.mouse.click(x+80,y)
    azimuth = preview.locator('#azimuth')
    assert '090°' in azimuth.inner_text()
    page.keyboard.press('b')
    preview.locator('#map').wait_for(state='hidden')
    page.keyboard.down('ArrowRight')
    try:
        preview.locator('#bearing:not(:has-text("000°"))').wait_for(timeout=4000)
    finally:
        page.keyboard.up('ArrowRight')
    assert '090°' in azimuth.inner_text()
    page.keyboard.press('m')
    preview.locator('#map').wait_for()
    page.click('#play')
    page.click('#course')
    for x,y in [(800,600),(900,400),(700,300)]:
        page.mouse.click(x,y)
    page.click('#pan')
    save('unity','a.zip')
    save('browser','run.html')
    save('session','edit.fieldwork')
    page.click('#baseMap')
    page.set_input_files('#file', tmp/'edit.fieldwork')
    page.wait_for_function("document.querySelector('#filename').textContent==='course.png'")
    save('unity','b.zip')
    with ZipFile(tmp/'a.zip') as a, ZipFile(tmp/'b.zip') as b:
        world = json.loads(a.read('World.json'))
        assert world == json.loads(b.read('World.json'))
        assert a.read('Map.png') == b.read('Map.png')
        assert len(world['controls']) == 2
    game = browser.new_page()
    game.on('pageerror',lambda e: errors.append(str(e)))
    game.set_content((tmp/'run.html').read_text(encoding='utf8'))
    game.wait_for_selector('#start')
    assert json.loads(game.text_content('#data')) == world
    assert game.inner_text('#place') == world['name']
    assert not errors, errors
    browser.close()
    print('Studio import, embedded preview, alignment, course editing, round trip and export parity passed.')
