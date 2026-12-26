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
    page.wait_for_function("document.querySelector('#filename').textContent.includes('Demo')")

    def save(button, name):
        page.click('#export')
        with page.expect_download() as download:
            page.click('#'+button)
        download.value.save_as(tmp/name)

    def load(path, title):
        page.set_input_files('#file', path)
        page.wait_for_function("title => document.querySelector('#filename').textContent===title", arg=title)
        assert 'candidate' in page.inner_text('#status')

    save('unity', 'demo.zip')
    with ZipFile(tmp/'demo.zip') as archive:
        world = json.loads(archive.read('World.json'))
        assert world['spawn'] == {'x': 155, 'z': 32}
        assert len(world['controls']) == 5
    page.click('#play')
    preview = page.frame_locator('#game')
    preview.locator('#start').click()
    page.keyboard.press('m')
    preview.locator('#map').wait_for(state='visible')
    preview.locator('#plus').click()
    assert 'scale(' in preview.locator('#sheet').get_attribute('style')
    page.click('#play')

    for ext in ['jpg','tiff','pdf','webp','png']:
        path = tmp/('course-'+ext+'.'+ext)
        Image.open(root/'web/demo.png').resize((680,680)).save(path)
        load(path,path.stem)

    def drag(x,y,u,v):
        page.mouse.move(x,y)
        page.mouse.down()
        page.mouse.move(u,v,steps=6)
        page.mouse.up()

    page.click('#crop')
    drag(770,300,1040,630)
    page.click('#measure')
    page.mouse.click(750,300)
    page.mouse.click(900,300)
    page.fill('#known','300')
    page.click('#apply')
    page.click('#classes button:nth-child(2)')
    drag(790,480,860,520)
    page.click('#course')
    for x,y in [(800,600),(900,400),(700,300)]:
        page.mouse.click(x,y)
    page.click('#pan')
    drag(900,400,920,420)
    save('unity','a.zip')
    save('browser','run.html')
    save('session','edit.fieldwork')
    page.click('#demo')
    page.wait_for_function("document.querySelector('#filename').textContent.includes('Demo')")
    load(tmp/'edit.fieldwork','course-png')
    save('unity','b.zip')
    with ZipFile(tmp/'a.zip') as a, ZipFile(tmp/'b.zip') as b:
        world = json.loads(a.read('World.json'))
        assert world == json.loads(b.read('World.json'))
        assert a.read('Map.png') == b.read('Map.png')
        assert len(world['controls']) == 2
        # The 150 px baseline is 300 m. First flag was dragged to 120 px east, 180 px north.
        assert abs(world['controls'][0]['x']-world['spawn']['x']-240)<0.01
        assert abs(world['controls'][0]['z']-world['spawn']['z']-360)<0.01
    game = browser.new_page()
    game.on('pageerror',lambda e: errors.append(str(e)))
    game.set_content((tmp/'run.html').read_text(encoding='utf8'))
    game.wait_for_selector('#start')
    assert json.loads(game.text_content('#data')) == world
    assert game.inner_text('#place') == 'course-png'
    assert not errors, errors
    browser.close()
    print('Studio import, embedded preview, calibration, course editing, round trip and export parity passed.')
