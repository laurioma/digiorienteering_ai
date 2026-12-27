"""Browser smoke test against npm start, using an isolated guest profile."""
import os
import json
from pathlib import Path
from playwright.sync_api import sync_playwright

root = Path(__file__).resolve().parents[1]
with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=os.environ.get('CHROMIUM'),
                                 args=['--enable-unsafe-swiftshader'])
    page = browser.new_page()
    page.set_default_timeout(10000)
    errors = []
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.goto('http://127.0.0.1:5181/')
    page.wait_for_selector('#list:has-text("No courses yet")')
    assert page.locator('.card').count() == 0 and page.is_hidden('#details')
    page.click('nav a[href="studio/"]')
    page.wait_for_selector('#objects:not(:empty)')
    page.click('#save')
    page.click('#confirmSave')
    page.wait_for_selector('.card strong:has-text("Nõmme")')
    page.click('#run')
    game = page.frame_locator('iframe')
    game.locator('#start').click()
    page.mouse.move(600,400)
    page.mouse.move(690,400,steps=4)
    game.locator('#rose:not([transform="rotate(0)"])').wait_for()
    assert game.locator('#compass').is_visible()
    page.mouse.click(690,400,button='right')
    page.wait_for_timeout(200)
    game.locator('.running:not(.map-open) #map').wait_for()
    page.mouse.click(690,400)
    game.locator('.map-open #map').wait_for()
    assert game.locator('#compass').is_visible()
    page.keyboard.press('m')
    game.locator('.running:not(.map-open) #map').wait_for()
    page.click('#back')
    # The homepage remembers the map option for the next run.
    page.click('#run')
    game = page.frame_locator('iframe')
    assert game.locator('#aligned').is_checked()
    game.locator('#start').click()
    page.keyboard.press('m')
    game.locator('#aligned').uncheck()
    page.click('#back')
    page.click('#run')
    game.locator('#aligned').wait_for(state='attached')
    assert not game.locator('#aligned').is_checked()
    page.click('#back')
    page.click('nav a[href="studio/"]')
    page.wait_for_selector('#objects:not(:empty)')
    session = dict(version=2, area=dict(lat=59.38, lon=24.67, metres=500),
                   extract=json.loads((root/'web/nomme.json').read_text(encoding='utf8')),
                   course=[dict(x=500,y=500),dict(x=502,y=502)])
    page.set_input_files('#file',dict(name='short.fieldwork',mimeType='application/json',
                                      buffer=json.dumps(session).encode()))
    page.wait_for_selector('#summary:has-text("0 controls")')
    page.click('#save')
    page.fill('#mapName','Short sprint')
    page.click('#confirmSave')
    page.wait_for_selector('#name:has-text("Short sprint")')
    page.reload()
    page.wait_for_selector('#name:has-text("Short sprint")')
    assert page.inner_text('#name') == 'Short sprint'
    page.click('#run')
    page.frame_locator('iframe').locator('#start').click()
    page.wait_for_selector('#result')
    assert page.is_hidden('#submit')
    page.wait_for_selector('#result-map')
    assert page.locator('#legs tr').count() == 2
    assert page.inner_text('#length').startswith('Ran ')
    assert page.locator('#result-track path').first.get_attribute('d').startswith('M')
    assert page.locator('#result-sheet').get_attribute('src').startswith('data:image/png;base64,')
    assert page.locator('.card').count() == 2
    page.fill('#search','Nõmme')
    assert page.inner_text('#name') == 'Nõmme'
    page.fill('#search','Tartu')
    page.wait_for_selector('#list:has-text("No matching maps")')
    assert page.is_hidden('#result')
    assert page.is_hidden('#result-map')
    saved = page.evaluate('''()=>new Promise(done=>{const open=indexedDB.open('orienteering:/',1);open.onsuccess=()=>{
        const all=open.result.transaction('maps').objectStore('maps').getAll();all.onsuccess=()=>{open.result.close();done(all.result)}}})''')
    for full in True, False:
        phone = browser.new_context(viewport=dict(width=390,height=844),is_mobile=True,has_touch=True).new_page()
        phone.on('pageerror', lambda e: errors.append(str(e)))
        phone.add_init_script("window.locks=[];ScreenOrientation.prototype.lock=async way=>{window.locks.push(way)}")
        if not full:
            phone.add_init_script("Object.defineProperty(Document.prototype,'fullscreenEnabled',{get:()=>false})")
        phone.goto('http://127.0.0.1:5181/')
        phone.wait_for_selector('#list:has-text("No courses yet")')
        phone.evaluate('''maps=>new Promise(done=>{const open=indexedDB.open('orienteering:/',1);open.onsuccess=()=>{
            const put=open.result.transaction('maps','readwrite');put.oncomplete=()=>{open.result.close();done()};
            for(const m of maps)put.objectStore('maps').put(m)}})''', saved)
        phone.reload()
        phone.wait_for_selector('.card')
        assert phone.is_visible('#homescreen') != full
        phone.locator('#run').tap()
        phone.wait_for_selector('iframe')
        phone.wait_for_function('full=>!!document.fullscreenElement===full', arg=full)
        assert phone.is_hidden('#full')
        # Android is turned sideways. Until the phone is sideways the game only asks for that, and Exit works.
        phone.wait_for_function('n=>window.locks.length===n', arg=int(full))
        assert phone.evaluate('window.locks') == ['landscape']*full
        turn = phone.frame_locator('iframe').locator('#turn')
        turn.wait_for()
        phone.set_viewport_size(dict(width=844,height=390))
        turn.wait_for(state='hidden')
        phone.set_viewport_size(dict(width=390,height=844))
        turn.wait_for()
        if full:
            phone.evaluate('document.exitFullscreen()')
            phone.locator('#full').tap()
            phone.wait_for_function('!!document.fullscreenElement')
        phone.wait_for_selector('#bar', state='hidden')
        phone.frame_locator('iframe').locator('#exit').tap()
        phone.wait_for_selector('iframe', state='detached')
        phone.wait_for_function('!document.fullscreenElement')
        assert phone.is_visible('#run') and phone.is_visible('#back') == False
    page.fill('#search','')
    page.click('#run')
    page.wait_for_selector('iframe')
    page.wait_for_timeout(500)
    assert page.is_visible('#back') and page.frame_locator('iframe').locator('#exit').is_hidden()
    assert page.evaluate('!document.fullscreenElement') and page.is_hidden('#full') and page.is_hidden('#homescreen')
    assert not errors, errors
    print('Save, reload, guest finish, map search and phone full screen passed.')
    browser.close()
