"""Optional end-to-end checks. Run after building Fieldwork with Playwright installed."""
import gzip
import json
import os
import re
import struct
from pathlib import Path
import tempfile
from zipfile import ZipFile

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
    assert page.locator('header input, header label').count() == 0
    assert 'image' not in page.inner_text('header').lower()
    page.click('#changeArea')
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
    page.set_input_files('#file', {'name':'course.png','mimeType':'image/png','buffer':b'image'})
    page.wait_for_selector('#status.error:has-text(".fieldwork")')
    with ZipFile(tmp/'original.zip') as a:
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
    assert preview.locator('#next').inner_text() == 'Control 1 of 4'
    assert preview.locator('#compass').is_visible()
    page.keyboard.press('c')
    preview.locator('#compass').wait_for()
    page.keyboard.down('ArrowRight')
    try:
        preview.locator('#rose:not([transform="rotate(0)"])').wait_for(timeout=4000)
    finally:
        page.keyboard.up('ArrowRight')
    page.keyboard.press('m')
    preview.locator('.map-open #map').wait_for()
    page.click('#play')
    page.click('#course')
    for x,y in [(800,600),(900,400),(700,300)]:
        page.mouse.click(x,y)
    page.click('#pan')
    page.select_option('#season', 'winter')
    page.select_option('#weather', 'cloudy')
    save('browser','run.html')
    save('session','edit.fieldwork')
    saved = json.loads((tmp/'edit.fieldwork').read_text(encoding='utf8'))
    assert saved['weather'] == 'cloudy' and '"weather":"cloudy"' in (tmp/'run.html').read_text(encoding='utf8')
    assert saved['season'] == 'winter' and '"season":"winter"' in (tmp/'run.html').read_text(encoding='utf8')
    assert saved['version'] == 2 and not {'image','active'} & saved.keys()

    def exported(name):
        save('unity',name)
        with ZipFile(tmp/name) as archive:
            return json.loads(archive.read('World.json')), archive.read('Map.png')

    # Change the course first so each check proves that the file was loaded.
    # Opening clears the undo history, which also marks the end of loading.
    def change():
        page.click('#suggest')
        assert page.is_enabled('#undo')
    opened = '#undo:disabled'
    original = exported('a-map.zip')
    world = original[0]
    assert len(world['controls']) == 2
    change()
    assert exported('changed.zip')[0] != world
    page.focus('#openSession')
    with page.expect_file_chooser() as chooser:
        page.keyboard.press('Enter')
    page.select_option('#season', 'auto')
    page.select_option('#weather', 'sunny')
    chooser.value.set_files(tmp/'edit.fieldwork')
    page.wait_for_selector(opened)
    assert page.input_value('#season') == 'winter' and page.input_value('#weather') == 'cloudy'
    assert exported('b.zip') == original

    change()
    page.evaluate('''text => {
        const files = new DataTransfer();
        files.items.add(new File([text], 'edit.fieldwork'));
        document.dispatchEvent(new DragEvent('drop', {dataTransfer: files, cancelable: true}));
    }''', json.dumps(saved))
    page.wait_for_selector(opened)
    assert exported('dropped.zip') == original

    page.mouse.click(900,400)
    assert page.is_disabled('#undo')
    page.mouse.move(900,400)
    page.mouse.down()
    page.mouse.move(940,430,steps=4)
    page.mouse.up()
    assert page.is_enabled('#undo')
    assert exported('dragged.zip')[0] != world
    page.click('#undo')
    assert page.is_disabled('#undo')
    assert exported('undone.zip') == original

    change()
    old = {k:v for k,v in saved.items() if k != 'useSurvey'}
    old.update(active=True, image={'name':'old.png','url':'data:image/png;base64,AAAA',
                                   'transform':{'x':0,'y':0,'angle':15,'scale':100}})
    (tmp/'old.fieldwork').write_text(json.dumps(old),encoding='utf8')
    page.set_input_files('#file', tmp/'old.fieldwork')
    page.wait_for_selector('#status:has-text("no longer supported")')
    assert exported('old.zip') == original

    page.route('https://overpass-api.de/**', lambda route: route.fulfill(path=root/'web'/'nomme.json',
        content_type='application/json', headers={'Access-Control-Allow-Origin':'*'}))
    page.click('#changeArea')
    page.uncheck('#regional')
    page.click('#useArea')
    page.wait_for_selector('#picker', state='hidden')
    assert 'survey' not in page.inner_text('#source').lower()
    save('session','flat.fieldwork')
    flat = json.loads((tmp/'flat.fieldwork').read_text(encoding='utf8'))
    assert flat['survey'] is None and flat['useSurvey'] is False
    flat_export = exported('flat.zip')
    assert flat_export[0]['flatByChoice'] and flat_export[0]['sources'] == ['OpenStreetMap']
    page.set_input_files('#file', tmp/'edit.fieldwork')
    page.wait_for_selector('#source:has-text("survey")')
    page.set_input_files('#file', tmp/'flat.fieldwork')
    page.wait_for_selector('#source:not(:has-text("survey"))')
    assert exported('flat-again.zip') == flat_export

    # Route check: demo buildings, seen from the editor. The markers never reach the exported map.
    page.set_input_files('#file', tmp/'edit.fieldwork')
    page.wait_for_selector('#route .ok')
    houses = [b['points'] for b in world['buildings']]
    middle = lambda ring: (sum(p['x'] for p in ring[:-1])/len(ring[:-1]), sum(p['z'] for p in ring[:-1])/len(ring[:-1]))
    size = lambda ring: max(p['x'] for p in ring)-min(p['x'] for p in ring)
    x, z = middle(min(houses, key=size))
    inside = json.loads(json.dumps(saved))
    inside['course'].insert(1, dict(x=x*1024/500, y=1024-z*1024/500))
    page.set_input_files('#file', {'name':'inside.fieldwork','mimeType':'application/json','buffer':json.dumps(inside).encode()})
    page.wait_for_selector('#route li:has-text("Control 1")')
    assert 'inside a building' in page.inner_text('#route')
    assert exported('inside.zip')[1] == exported('inside-again.zip')[1]

    # A routed HTTP origin exercises hosted requests without contacting any service.
    hosted = browser.new_page(viewport={'width': 1380, 'height': 910})
    hosted.on('pageerror', lambda e: errors.append(str(e)))
    requests = []
    def respond(route):
        url = route.request.url
        if url.split('?')[0] == 'http://fieldwork.test/studio/':
            route.fulfill(path=root/'Fieldwork.html',content_type='text/html')
        elif url.startswith('http://fieldwork.test/?map='):
            route.fulfill(body='Map browser',content_type='text/html')
        elif url.startswith('https://overpass-api.de/'):
            requests.append('osm')
            route.fulfill(path=root/'web'/'nomme.json',content_type='application/json',
                          headers={'Access-Control-Allow-Origin':'*'})
        else:
            if url.endswith('nomme-keskus.gz'):
                requests.append('survey')
            route.abort()
    hosted.route(re.compile('^https?:'),respond)
    # National services with made-up terrain: a slope that rises 1 m every 10 m to the east.
    held = []
    hosted.hold = False
    def national(route):
        url = route.request.url
        if hosted.hold:
            return held.append(route)
        query = dict(q.split('=',1) for q in url.split('?')[1].split('&'))
        cors = {'Access-Control-Allow-Origin':'*'}
        if 'wfs' in url:
            return route.fulfill(json=dict(type='FeatureCollection',features=[]),headers=cors)
        w, h = int(query['width']), int(query['height'])
        west, _, east, north = map(float, query['bbox'].split(','))
        row = struct.pack('<%df'%w, *(100+(east-west)/w*(i+.5)/10 for i in range(w)))
        tags = [(256,w),(257,h),(258,32),(259,1),(262,1),(277,1),(278,h),(339,3)]
        place = struct.pack('<9d',(east-west)/w,(east-west)/w,0,0,0,0,west,north,0)
        at = 8+2+12*(len(tags)+4)+4
        head = at+len(place)
        entries = sorted([(k,3 if v<65536 else 4,1,v) for k,v in tags]+[(273,4,1,head),(279,4,1,4*w*h),(33550,12,3,at),(33922,12,6,at+24)])
        route.fulfill(content_type='image/tiff',headers=cors,body=b'II*\0'+struct.pack('<IH',8,len(entries))
                      +b''.join(struct.pack('<HHII',*e) for e in entries)+struct.pack('<I',0)+place+row*h)
    hosted.goto('http://fieldwork.test/studio/')
    hosted.wait_for_selector('#objects:not(:empty)')
    hosted.click('#changeArea')
    hosted.fill('#lat','59.3925')
    hosted.fill('#lon','24.6905')
    # The season chosen before stays when the area changes.
    hosted.evaluate("document.querySelector('#season').value='autumn'")
    hosted.click('#useArea')
    hosted.wait_for_selector('#picker',state='hidden')
    assert sorted(requests) == ['osm','survey']
    assert 'Heights and Estonian map data could not be loaded' in hosted.inner_text('#status.error')
    assert hosted.inner_text('#source') == 'OpenStreetMap'
    assert not hosted.inner_text('#objects').startswith('0 paths')
    hosted.click('#export')
    with hosted.expect_download() as download:
        hosted.click('#session')
    download.value.save_as(tmp/'failed.fieldwork')
    assert json.loads((tmp/'failed.fieldwork').read_text(encoding='utf8'))['season'] == 'autumn'
    hosted.click('#course')
    hosted.set_input_files('#file', tmp/'failed.fieldwork')
    hosted.wait_for_selector(opened)
    assert sorted(requests) == ['osm','survey']
    assert hosted.inner_text('#source') == 'OpenStreetMap'
    hosted.click('#changeArea')
    assert hosted.is_checked('#regional')
    hosted.click('#cancelArea')
    hosted.wait_for_timeout(200)
    # The same area again, now with the national services answering. The first try is cancelled.
    hosted.hold = True
    hosted.route(re.compile('^https://(teenus.maaamet.ee|gsavalik.envir.ee)/'),national)
    def load():
        hosted.click('#changeArea')
        hosted.fill('#lat','58.055')
        hosted.fill('#lon','26.5')
        hosted.click('#useArea')
    load()
    hosted.wait_for_selector('#steps .working:has-text("Ground heights")')
    hosted.wait_for_selector('#steps .done:has-text("OpenStreetMap")')
    assert 0 < hosted.eval_on_selector('#bar','b=>b.value') < 1
    hosted.click('#cancelArea')
    assert hosted.inner_text('#source') == 'OpenStreetMap'
    hosted.hold = False
    load()
    hosted.wait_for_selector('#picker',state='hidden')
    assert hosted.inner_text('#source') == 'OSM + survey'
    low, high = map(float, re.findall(r'[\d.]+(?= m elevation|–)', hosted.inner_text('#dimensions')))
    # The national grid is turned about two degrees here, so the corners reach a little further.
    assert 50 < high-low < 53, (low,high)
    assert 'DTM' in hosted.inner_text('#national')
    # Update map: the same controls, season and weather on fresh data. A failed download changes nothing.
    metres = [dict(x=100.5,z=400), dict(x=250,z=250), dict(x=400,z=120)]
    hosted.evaluate("u=>sessionStorage.setItem('update:/',JSON.stringify(u))", dict(id='forest',name='Forest',
        area=dict(lat=58.0550000004,lon=26.5,metres=500),course=metres,season='autumn',weather='cloudy'))
    broken = lambda route: route.abort()
    hosted.route('**/teenus.maaamet.ee/**', broken)
    hosted.goto('http://fieldwork.test/studio/?update=forest')
    hosted.wait_for_selector('#areaStatus:has-text("Heights and Estonian map data did not arrive. Try again.")')
    assert hosted.is_visible('#picker') and hosted.is_hidden('#updating')
    hosted.unroute('**/teenus.maaamet.ee/**', broken)
    hosted.click('#useArea')
    hosted.wait_for_selector('#updating:has-text("New version of Forest")')
    assert hosted.is_hidden('#picker') and hosted.inner_text('#source') == 'OSM + survey'
    assert hosted.input_value('#season') == 'autumn' and hosted.input_value('#weather') == 'cloudy'
    hosted.wait_for_selector('#route li')
    hosted.click('#save')
    assert hosted.input_value('#mapName') == 'Forest' and hosted.inner_text('#saveTitle') == 'Save the new version'
    # Browsers only have this on secure pages.
    hosted.evaluate("crypto.randomUUID=()=>'draft'")
    hosted.click('#confirmSave')
    hosted.wait_for_url('**/?map=*')
    hosted.goto('http://fieldwork.test/studio/')
    stored = hosted.evaluate('''()=>new Promise(done=>{const open=indexedDB.open('orienteering:/',1);open.onsuccess=()=>{
        const all=open.result.transaction('maps').objectStore('maps').getAll();all.onsuccess=()=>{open.result.close();done(all.result)}}})''')
    assert len(stored) == 1 and stored[0]['replaces'] == 'forest' and stored[0]['id'] != 'forest'
    new = json.loads(gzip.decompress(stored[0]['payload'].encode('latin1')))['world']
    route = [new['spawn'], *new['controls']]
    assert all(abs(p[k]-q[k]) < .001 for p,q in zip(route,metres) for k in 'xz') and len(route) == 3, route
    assert new['rules'] >= 3 and new['season'] == 'autumn' and new['weather'] == 'cloudy' and new['centre']['lat'] == 58.0550000004
    # Another area is a new map again.
    hosted.wait_for_selector('#objects:not(:empty)')
    assert hosted.is_hidden('#updating')
    # A fenced-in control stops saving. One that can be punched from outside only warns.
    fenced = json.loads((tmp/'failed.fieldwork').read_text(encoding='utf8'))
    corner = lambda dx, dy: dict(lat=fenced['area']['lat']+dy/111320, lon=fenced['area']['lon']+dx/56700)
    for half, level, label in (20, '.fail', None), (3, '.fix', 'Save anyway'):
        ring = [corner(x*half, y*half) for x, y in ((-1,-1),(1,-1),(1,1),(-1,1),(-1,-1))]
        fenced['extract'] = dict(elements=[dict(type='way', id=1, tags=dict(barrier='fence'), geometry=ring)])
        fenced['course'] = [dict(x=200,y=200), dict(x=512,y=512), dict(x=800,y=800)]
        hosted.set_input_files('#file', {'name':'fence.fieldwork','mimeType':'application/json','buffer':json.dumps(fenced).encode()})
        hosted.wait_for_selector('#route '+level)
        hosted.click('#save')
        assert hosted.locator('#saveDialog').is_visible() == bool(label)
        if label:
            assert hosted.inner_text('#confirmSave') == label and 'behind a fence' in hosted.inner_text('#saveCheck')
        else:
            assert 'Fix the route before saving' in hosted.inner_text('#status.error')
    game = browser.new_page()
    game.on('pageerror',lambda e: errors.append(str(e)))
    game.set_content((tmp/'run.html').read_text(encoding='utf8'))
    game.wait_for_selector('#start')
    assert json.loads(game.text_content('#data')) == world
    assert game.inner_text('#place') == world['name']
    assert not errors, errors
    browser.close()
    print('Studio sessions, embedded preview, course editing, survey fallback and export parity passed.')
