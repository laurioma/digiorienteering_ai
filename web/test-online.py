"""Homepage test against a mocked Supabase backend. Run `npm run studio` first."""
import base64
import gzip
import json
import os
import subprocess
import tempfile
from pathlib import Path
from urllib.parse import urlparse
from playwright.sync_api import sync_playwright, expect

root = Path(__file__).resolve().parents[1]
site = 'https://courses.test/'
forest = '11111111-1111-4111-8111-111111111111'
payload = base64.b64encode(bytes(range(256))).decode()
user = dict(id='22222222-2222-4222-8222-222222222222', aud='authenticated', app_metadata=dict(provider='google'))
session = dict(access_token='test', refresh_token='test', token_type='bearer',
               expires_in=10**9, expires_at=10**10, user=user)

guest = '55555555-5555-4555-8555-555555555555'

world = dict(name='Mine', width=100, height=100, spawn=dict(x=50, z=50), controls=[dict(x=50, z=90)], flatByChoice=True,
             features=[], trees=[], buildings=[], fences=[], landmarks=[], fixtures=[], details=[])
png = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jR1sAAAAASUVORK5CYII='
local = dict(id='mine', name='Mine', distance=40, controls=0, thumb='', created=1,
             payload=gzip.compress(json.dumps(dict(image=png, world=world)).encode()).decode('latin1'))


class Site:
    """One browser profile and its backend. RPCs named in `hang` wait for release()."""
    def __init__(self, browser, html, signed_in=False, hang=()):
        self.html, self.hang = html, set(hang)
        self.calls, self.waiting, self.errors, self.fail = [], [], [], {}
        self.public = [dict(id=forest, name='Forest', distance=900, controls=4, thumb='')]
        self.known = self.report = None
        self.routes, self.results = {}, []
        self.owned, self.answer, self.prompts, self.scores, self.runs = [forest], '', [], [], []
        self.context = browser.new_context()
        self.context.route('**/*', self.serve)
        if signed_in:
            self.context.add_init_script(
                "if(self===top)localStorage.setItem('orienteering-/',%s)" % json.dumps(json.dumps(session)))
        self.page = self.context.new_page()
        self.page.set_default_timeout(10000)
        self.page.on('pageerror', lambda e: self.errors.append(str(e)))
        self.page.on('dialog', self.dialog)

    def dialog(self, dialog):
        self.prompts.append(dialog.default_value)
        dialog.accept(self.answer)

    def serve(self, route):
        url = urlparse(route.request.url)
        if url.netloc == 'courses.test':
            if url.path == '/':
                return route.fulfill(body=self.html, content_type='text/html; charset=utf-8')
            if url.path == '/admin/':
                return route.fulfill(body=admin_html, content_type='text/html; charset=utf-8')
            if url.path == '/studio/':
                return route.fulfill(body='Fieldwork', content_type='text/html')
            return route.fulfill(status=404)
        assert url.netloc == 'backend.test', route.request.url
        name = url.path.split('/')[-1]
        self.calls.append((name, json.loads(route.request.post_data or '{}')))
        if name in self.hang:
            self.waiting.append((route, name))
        else:
            self.reply(route, name)

    def reply(self, route, name):
        status, body = 200, None
        if name in self.fail:
            status, body = self.fail[name]
        elif name == 'course_list':
            body = self.public
        elif name == 'my_courses':
            body = [dict(id=v) for v in self.owned]
        elif name == 'course_scores':
            body = self.scores
        elif name == 'course_splits':
            body = self.runs
        elif name == 'course_data':
            body = payload
        elif name == 'my_nickname':
            body = self.known
        elif name == 'is_admin':
            body = self.report is not None
        elif name == 'usage_report':
            body = self.report
        elif name in ('admin_set_season', 'admin_set_weather'):
            key = name.removeprefix('admin_set_')
            next(c for c in self.public if c['id'] == self.calls[-1][1]['course'])[key] = self.calls[-1][1][key] or None
        elif name == 'admin_order_courses':
            self.public.sort(key=lambda c: self.calls[-1][1]['ids'].index(c['id']))
        elif name == 'admin_results':
            body = self.results
        elif name == 'course_route':
            body = self.routes.get(self.calls[-1][1]['runner'])
        elif name == 'signup':
            body = {**session, 'user': {**user, 'id': guest, 'app_metadata': {}, 'is_anonymous': True}}
        elif name == 'save_time':
            body = self.calls[-1][1]['milliseconds']
        elif name == 'replace_course':
            sent = self.calls[-1][1]
            next(c for c in self.public if c['id'] == sent['course']).update(name=sent['title'], version=sent['version'])
        elif name == 'unpublish_course':
            self.public, self.owned = [], []
        route.fulfill(status=status, json=body, headers={'Access-Control-Allow-Origin': '*'})

    def save_local(self):
        self.page.evaluate('''map=>new Promise(done=>{const open=indexedDB.open('orienteering:/',1);open.onsuccess=()=>{
            const put=open.result.transaction('maps','readwrite');put.oncomplete=()=>{open.result.close();done()};
            put.objectStore('maps').put(map)}})''', local)

    def release(self):
        self.hang.clear()
        while self.waiting:
            self.reply(*self.waiting.pop(0))

    def named(self, name):
        return [args for call, args in self.calls if call == name]

    def name(self, text):
        expect(self.page.locator('#name')).to_have_text(text)

    def close(self):
        assert not self.errors, self.errors
        for route, _ in self.waiting:
            route.abort()
        self.context.close()


def hung_backend(browser, html):
    s = Site(browser, html, hang=['course_list', 'course_scores'])
    page = s.page
    page.goto(site)
    expect(page.locator('#list')).to_have_text('Loading courses…')
    s.save_local()
    page.reload()
    expect(page.locator('.card strong')).to_have_text('Mine')
    expect(page.locator('#run')).to_be_enabled()
    expect(page.locator('#notice')).to_contain_text('not responding', timeout=12000)
    page.click('#run')
    page.wait_for_selector('iframe')
    s.release()
    expect(page.locator('.card')).to_have_count(2)
    expect(page.locator('#version a')).to_have_text('0123456')
    page.frames[1].evaluate("parent.postMessage({type:'course-finished',elapsed:61234,night:true},'*')")
    expect(page.locator('#finish')).to_have_text('Your time · 1:01.234 · ☾ Night')
    s.name('Mine')
    expect(page.locator('#notice')).to_have_text('')
    # A course that never downloads must not block running another one.
    s.hang.add('course_data')
    page.click('.card:has-text("Forest")')
    page.click('#run')
    expect(page.locator('#run')).to_be_disabled()
    page.click('.card:has-text("Mine")')
    expect(page.locator('#run')).to_be_enabled()
    page.click('#run')
    page.wait_for_selector('iframe')
    s.close()


def shared_link(browser, html):
    link = site + '?map=' + forest
    s = Site(browser, html, hang=['course_list'])
    s.page.goto(link)
    expect(s.page.locator('#notice')).to_have_text('Loading the shared course…')
    assert s.page.url == link
    s.release()
    s.name('Forest')
    assert s.page.url == link
    s.close()
    # A choice made while waiting wins over the link.
    s = Site(browser, html, hang=['course_list'])
    s.page.goto(site)
    expect(s.page.locator('#list')).to_have_text('Loading courses…')
    s.save_local()
    s.page.goto(link)
    s.page.click('.card')
    s.release()
    expect(s.page.locator('.card')).to_have_count(2)
    s.name('Mine')
    assert s.page.url == site + '?map=mine'
    s.close()


def before_owner_sql(browser, html):
    s = Site(browser, html, signed_in=True)
    s.fail['my_courses'] = (404, dict(code='PGRST202', message='Could not find the function', details=None, hint=None))
    with s.page.expect_response('**/my_courses'):
        s.page.goto(site + '?map=' + forest)
    s.name('Forest')
    expect(s.page.locator('#login')).to_have_text('Sign out')
    s.page.wait_for_timeout(200)
    for control in '#unpublish', '#rename', '#publish':
        expect(s.page.locator(control)).to_be_hidden()
    expect(s.page.locator('#notice')).to_have_text('')
    s.close()


def unpublish(browser, html):
    s = Site(browser, html, signed_in=True)
    page = s.page
    s.fail['unpublish_course'] = (400, dict(code='P0001', message='Try later', details=None, hint=None))
    page.goto(site + '?map=' + forest)
    page.click('#unpublish')
    expect(page.locator('#notice')).to_have_text('Try later')
    page.reload()
    expect(page.locator('#source')).to_have_text('Community')
    expect(page.locator('.card')).to_have_count(1)
    expect(page.locator('#remove')).to_be_hidden()
    s.fail.clear()
    page.click('#unpublish')
    expect(page.locator('#source')).to_have_text('On this device')
    assert s.named('unpublish_course')[-1] == dict(course=forest)
    page.reload()
    s.name('Forest')
    expect(page.locator('#source')).to_have_text('On this device')
    expect(page.locator('#publish')).to_be_visible()
    expect(page.locator('#unpublish')).to_be_hidden()
    # The private copy holds the whole course: publishing it sends the same content.
    page.click('#publish')
    expect(page.locator('#unpublish')).to_be_visible()
    assert s.named('publish_course')[-1]['content'] == payload
    s.close()


def updating(browser, html):
    global payload
    kept = payload
    def packed(**more):
        return gzip.compress(json.dumps(dict(image=png, world={**world, 'centre': dict(lat=59, lon=24, metres=100), 'rules': 2, **more})).encode())
    payload = base64.b64encode(packed(season='summer')).decode()
    s = Site(browser, html, signed_in=True)
    page = s.page
    s.public = [dict(s.public[0], version=1, season='winter', weather=None), dict(s.public[0], id='other', name='Other', version=1)]
    s.scores = [dict(runner='Mari', elapsed=60000, night=True, device='phone')]
    page.goto(site)
    s.name('Forest')
    # Fieldwork gets the area, the course and what an administrator chose.
    page.click('#update')
    page.wait_for_url('**/studio/?update=' + forest)
    page.goto(site)
    left = json.loads(page.evaluate("sessionStorage.getItem('update:/')"))
    assert left == dict(id=forest, name='Forest', area=dict(lat=59, lon=24, metres=100), course=[dict(x=50, z=50), dict(x=50, z=90)], season='winter'), left
    page.click('.card:has-text("Other")')
    expect(page.locator('#update')).to_be_hidden()
    # The new version waits on this device until it replaces the published one.
    def draft(**more):
        page.evaluate('''map=>new Promise(done=>{const open=indexedDB.open('orienteering:/',1);open.onsuccess=()=>{
            const put=open.result.transaction('maps','readwrite');put.oncomplete=()=>{open.result.close();done()};
            put.objectStore('maps').put(map)}})''', dict(local, id='draft', name='Forest 2', replaces=forest, payload=packed(rules=3, **more).decode('latin1')))
        page.goto(site + '?map=draft')
        expect(page.locator('#source')).to_have_text('New version · not published')
        expect(page.locator('#publish')).to_have_text('Replace published map')
    draft()
    s.fail['replace_course'] = (400, dict(code='P0001', message='This map was changed or removed meanwhile. Reload the page.', details=None, hint=None))
    page.click('#publish')
    expect(page.locator('#notice')).to_contain_text('Reload the page')
    expect(page.locator('#source')).to_have_text('New version · not published')
    s.fail.clear()
    page.click('#publish')
    s.name('Forest 2')
    expect(page.locator('#source')).to_have_text('Community')
    expect(page.locator('.card')).to_have_count(2)
    assert page.url == site + '?map=' + forest
    sent = s.named('replace_course')[-1]
    assert (sent['course'], sent['version'], sent['moved'], sent['title']) == (forest, 2, False, 'Forest 2'), sent
    new = json.loads(gzip.decompress(base64.b64decode(sent['content'])))['world']
    assert new['rules'] == 3 and new['version'] == 2 and not s.named('publish_course')
    # The times stay on the one leaderboard. A run on the new version says so to the database only.
    expect(page.locator('#board')).to_have_text('1.Mari☾ Night · 📱 Phone1:00.000')
    payload = sent['content']
    page.reload()
    expect(page.locator('.card')).to_have_count(2)
    page.evaluate("localStorage.setItem('runner-name:/','Jaan')")
    finish(page, elapsed=61234, night=False)
    expect(page.locator('#hint')).to_contain_text('Saved as Jaan')
    assert s.named('save_time')[-1]['version'] == 2
    assert 'ersion' not in page.inner_text('#details')
    # Moved controls are reported. Without the published map the draft is an ordinary private map.
    draft(controls=[dict(x=50, z=80)])
    page.click('#publish')
    expect(page.locator('#source')).to_have_text('Community')
    assert s.named('replace_course')[-1]['moved'] is True and s.named('replace_course')[-1]['version'] == 3
    draft()
    s.public = s.public[1:]
    page.reload()
    expect(page.locator('#publish')).to_have_text('Publish map')
    s.close()
    payload = kept


def day_and_night(browser, html):
    s = Site(browser, html, signed_in=True)
    s.scores = [dict(runner='Mari', elapsed=5000, night=True), dict(runner='Jaan', elapsed=6000, night=False),
                dict(runner='Early', elapsed=7000)]
    s.page.goto(site)
    expect(s.page.locator('#board small')).to_have_text(['☾ Night', '☀ Day', ''])
    # An older database rejects the extra argument. The time must still be saved.
    s.fail['save_time'] = (404, dict(code='PGRST202', message='Could not find the function', details=None, hint=None))
    s.page.evaluate("id=>{localStorage.setItem('runner:'+id,'Mari')}", user['id'])
    s.page.evaluate("id=>sessionStorage.setItem('finish:/',JSON.stringify({id,elapsed:5000,night:false,when:Date.now()}))", forest)
    s.page.reload()
    expect(s.page.locator('#notice')).to_contain_text('Could not find')
    first, second = s.named('save_time')
    assert first['night'] is False and 'night' not in second and second['milliseconds'] == 5000
    s.close()


def nickname(browser, html):
    s = Site(browser, html, signed_in=True)
    s.answer = ' Mari '
    s.page.goto(site)
    with s.page.expect_response('**/rename_runner'):
        s.page.click('#rename')
    assert s.named('rename_runner') == [dict(nickname='Mari')]
    s.page.reload()
    s.page.click('#rename')
    assert s.prompts == ['', 'Mari'], s.prompts
    s.close()


def pending_finish(browser, html):
    s = Site(browser, html, signed_in=True)
    s.fail['course_list'] = (500, dict(code='XX000', message='Offline', details=None, hint=None))
    s.page.goto(site)
    expect(s.page.locator('#notice')).to_have_text('Offline')
    expect(s.page.locator('#list')).to_have_text('No courses yet. Make one in Fieldwork.')
    s.page.evaluate("id=>sessionStorage.setItem('finish:/',JSON.stringify({id,elapsed:5000,night:true,when:Date.now()}))", forest)
    s.page.reload()
    expect(s.page.locator('#notice')).to_have_text('Offline')
    assert not s.named('save_time')
    s.fail.clear()
    s.page.evaluate("localStorage.setItem('runner-name:/','Mari')")
    s.page.reload()
    expect(s.page.locator('#hint')).to_have_text('Personal best · 0:05.000 · Saved as Mari.')
    assert s.named('save_time') == [dict(course=forest, milliseconds=5000, nickname='Mari', night=True)]
    assert s.page.evaluate("sessionStorage.getItem('finish:/')") is None
    s.close()


no_guests = (422, dict(code=422, error_code='anonymous_provider_disabled', msg='Anonymous sign-ins are disabled'))
missing = (404, dict(code='PGRST202', message='Could not find the function', details=None, hint=None))
rivals = [dict(runner='Mari', elapsed=60000, splits=[10000, 20000, 30000, 45000, 60000], distance=1100, night=True, mine=False),
          dict(runner='Jaan', elapsed=61000, splits=[9000, 21000, 32000, 44000, 61000], distance=None, night=None, mine=False)]


def finish(page, **data):
    """Run the selected course and post a finish from its frame."""
    page.click('#run')
    page.wait_for_selector('iframe')
    page.frames[1].evaluate("data=>parent.postMessage({type:'course-finished',...data},'*')", data)
    page.wait_for_selector('iframe', state='detached')
    if page.is_visible('#offer'):
        page.click('#offer-no')


def table(page):
    return [row.split('\t') for row in page.inner_text('#legs').splitlines()]


def splits(browser, html):
    # The mocked course must unpack here, because the finish comes from its frame.
    global payload
    kept, payload = payload, base64.b64encode(local['payload'].encode('latin1')).decode()
    run = dict(elapsed=60500, night=False, splits=[9000, 20000, 31000, 44000, 60500], distance=1233,
               track=[dict(x=50, z=50, t=0), dict(x=50, z=85, t=60500)])
    # A guest compares an unsaved run.
    s = Site(browser, html)
    page = s.page
    s.runs, s.scores = rivals, [dict(runner='Mari', elapsed=60000, night=True)]
    page.goto(site)
    s.name('Forest')
    assert not s.named('course_splits')
    finish(page, **run)
    expect(page.locator('#rival')).to_have_text('Compared with the winner: Mari · 1:00.000 · ☾ Night. '
                                                'Places are among the 3 runners with leg times.')
    expect(page.locator('#length')).to_have_text('Ran 1233 m · straight lines 900 m · +37%')
    assert table(page) == [['Control', 'Leg', 'Rank', 'Behind', 'Time', 'Place'],
                           ['1', '0:09.0', '1', '−1.0', '0:09.0', '1/3'], ['2', '0:11.0', '2', '+1.0', '0:20.0', '1/3'],
                           ['3', '0:11.0', '2', '+1.0', '0:31.0', '2/3'], ['4', '0:13.0', '2', '−2.0', '0:44.0', '1/3'],
                           ['Finish', '0:16.5', '2', '+1.5', '1:00.5', '2/3']], table(page)
    expect(page.locator('#legs .best')).to_have_count(1)
    expect(page.locator('#hint')).to_contain_text('Others can see them.')
    # The fastest time may come from before leg times were stored.
    s.scores = [dict(runner='Early', elapsed=50000, night=None)] + s.scores
    finish(page, **run)
    expect(page.locator('#rival')).to_contain_text('Mari · 1:00.000 · ☾ Night. The leaderboard’s fastest time has none.')
    # Unusable details do not cost the player the time.
    finish(page, elapsed=60500, splits=[1, 2, 60500], distance=-1, track='x')
    expect(page.locator('#finish')).to_have_text('Your time · 1:00.500')
    expect(page.locator('#splits')).to_be_hidden()
    expect(page.locator('#result-map')).to_be_hidden()
    s.close()

    # Without the database update the time is saved as before and own legs remain.
    s = Site(browser, html, signed_in=True)
    page = s.page
    s.fail['course_splits'] = missing
    page.goto(site)
    expect(page.locator('#login')).to_have_text('Sign out')
    page.evaluate("id=>localStorage.setItem('runner:'+id,'Mari')", user['id'])
    reply = s.reply
    def old(route, name):
        if name == 'save_time':
            s.fail.pop(name, None)
            if set(s.calls[-1][1]) - {'course', 'milliseconds', 'nickname'}:
                s.fail[name] = missing
        reply(route, name)
    s.reply = old
    finish(page, **run)
    expect(page.locator('#hint')).to_have_text('Personal best · 1:00.500 · Saved as Mari.')
    assert [len(c) for c in s.named('save_time')] == [8, 7, 4, 3]
    assert table(page)[0] == ['Control', 'Leg', 'Time'] and len(table(page)) == 6
    expect(page.locator('#rival')).to_have_text('')
    expect(page.locator('#notice')).to_have_text('')
    s.close()

    # After saving, the player's stored run is the current one. Later visits show it.
    s = Site(browser, html, signed_in=True)
    page = s.page
    s.runs = rivals + [dict(runner='Me', elapsed=70000, splits=[1, 2, 3, 4, 70000], distance=1500, night=False, mine=True)]
    page.goto(site)
    expect(page.locator('#splits-title')).to_have_text('Your best run · 1:10.000 · ☀ Day')
    assert table(page)[-1][-1] == '3/3'
    page.evaluate("id=>localStorage.setItem('runner:'+id,'Me')", user['id'])
    s.runs = [dict(s.runs[2], elapsed=59000, splits=[9000, 20000, 31000, 44000, 59000])] + rivals
    finish(page, **{**run, 'elapsed': 59000, 'splits': [9000, 20000, 31000, 44000, 59000],
                    'track': [dict(x=50, z=50, t=0), dict(x=50, z=85, t=59000)]})
    expect(page.locator('#hint')).to_contain_text('Personal best · 0:59.000 · Saved as Me with your leg times')
    expect(page.locator('#rival')).to_contain_text('You lead. Compared with the next fastest: Mari')
    assert table(page)[-1][-1] == '1/3'
    saved = s.named('save_time')[-1]
    assert saved['splits'][-1] == 59000 and saved['distance'] == 1233 and saved['track'].startswith('H4sI')
    s.runs = s.runs[:1]
    page.reload()
    expect(page.locator('#rival')).to_have_text('No other leg times to compare with yet.')
    assert table(page)[0] == ['Control', 'Leg', 'Time']
    s.close()
    payload = kept


def analysis(browser, html):
    """The review of a run: every leg against the winner and the own average, and the route."""
    global payload
    kept = payload
    course = {**world, 'width': 400, 'height': 400, 'spawn': dict(x=50, z=50),
              'controls': [dict(x=50, z=150), dict(x=150, z=150), dict(x=150, z=250), dict(x=250, z=250), dict(x=350, z=250)]}
    sheet = gzip.compress(json.dumps(dict(image=png, world=course)).encode())
    payload = base64.b64encode(sheet).decode()
    run = dict(elapsed=60500, night=False, splits=[9000, 20000, 31000, 44000, 60500], distance=520,
               track=[dict(x=50, z=50, t=0), dict(x=50, z=150, t=9000), dict(x=150, z=150, t=20000), dict(x=150, z=250, t=31000),
                      dict(x=250, z=250, t=44000), dict(x=300, z=300, t=52000), dict(x=350, z=250, t=60500)])
    def rows(page):
        return [row.split('\t') for row in page.inner_text('#review-legs').splitlines()]
    def check(page):
        page.click('#analyse')
        expect(page.locator('#review-track g')).to_have_count(5)
        expect(page.locator('#review-note')).to_have_text('')
        assert rows(page)[0] == ['To', 'Leg', 'Rank', 'Leg vs winner', 'Time', 'Place', 'Total vs winner', 'km/h', 'vs own average', 'Detour'], rows(page)
        assert rows(page)[1] == ['1', '0:09.0', '1', '−1.0', '0:09.0', '1/3', '−1.0', '40.0', '−3.1', '+0%'], rows(page)
        assert rows(page)[5] == ['Finish', '0:16.5', '2', '+1.5', '1:00.5', '2/3', '+0.5', '21.8', '+4.4', '+41%'], rows(page)
        expect(page.locator('#review-text')).to_have_text(
            'Behind Mari, the fastest of 3 runners with leg times: +0.5. Most lost to Mari on the leg to the finish: +1.5. '
            'Average 29.8 km/h along straight lines. Slowest against it: Finish (+4.4), 4 (+0.9).')
        assert page.locator('#review-track .slow').count() == 2
        whole = page.locator('#review-sheet').bounding_box()
        page.click('#review-legs tbody tr:last-child')
        near = page.locator('#review-sheet').bounding_box()
        assert near['width'] > 1.8 * whole['width'], (whole, near)
        assert page.locator('#review-track .faded').count() == 4
        # The chosen leg lies inside the window.
        leg, window = page.locator('#review-track g').last.bounding_box(), page.locator('#review-map').bounding_box()
        assert window['x'] <= leg['x'] and leg['x'] + leg['width'] <= window['x'] + window['width'] + 1, (leg, window)
        page.click('#review-fit')
        assert page.locator('#review-track .faded').count() == 0
        page.click('#review-close')
    # Right after a finish.
    s = Site(browser, html)
    s.runs = rivals
    s.page.goto(site)
    s.name('Forest')
    finish(s.page, **run)
    expect(s.page.locator('#rival')).to_contain_text('Mari')
    check(s.page)
    assert not s.named('course_route')
    s.close()
    # A stored run fetches its own route, also on a phone.
    s = Site(browser, html, signed_in=True)
    s.page.set_viewport_size(dict(width=390, height=844))
    def encoded(points):
        script = "import {encodeTrack} from './web/track.mjs';console.log(encodeTrack(%s))" % json.dumps(points)
        return subprocess.run(['node', '--input-type=module', '-e', script], cwd=root, capture_output=True, text=True, check=True).stdout.strip()
    s.routes['Me'] = encoded(run['track'])
    s.runs = rivals + [dict(runner='Me', mine=True, **{k: run[k] for k in ('elapsed', 'splits', 'distance', 'night')})]
    s.page.goto(site)
    check(s.page)
    assert s.page.evaluate('document.documentElement.scrollWidth<=innerWidth')
    own = dict(course=forest, runner='Me', elapsed=60500)
    assert s.named('course_route') == [own]
    # A shared winner's route is drawn below the own one.
    s.routes['Mari'] = encoded(run['track'][:-1] + [dict(x=350, z=250, t=60000)])
    s.runs = [dict(r, shared=r['runner'] == 'Mari') for r in s.runs]
    s.page.reload()
    s.page.click('#analyse')
    expect(s.page.locator('#review-track .other')).to_have_count(5)
    expect(s.page.locator('#review-other-name')).to_have_text('Mari’s route')
    expect(s.page.locator('#review-note')).to_have_text('')
    assert s.named('course_route') == [own, own, dict(course=forest, runner='Mari', elapsed=60000)]
    s.page.click('#review-legs tbody tr:last-child')
    assert s.page.locator('#review-track .faded').count() == 8
    s.page.click('#review-close')
    # A damaged or hidden route is explained.
    s.routes['Mari'] = 'H4sInonsense'
    s.page.click('#analyse')
    expect(s.page.locator('#review-note')).to_have_text('The route of Mari could not be loaded.')
    s.page.click('#review-close')
    s.runs = [dict(r, shared=False) for r in s.runs]
    s.page.reload()
    s.page.click('#analyse')
    expect(s.page.locator('#review-note')).to_have_text('The route of Mari is not public. It was saved before routes were shared.')
    expect(s.page.locator('#review-track .other')).to_have_count(0)
    s.page.click('#review-close')
    # Without the database update everything but the route still works.
    s.fail['course_route'] = missing
    s.page.click('#analyse')
    expect(s.page.locator('#review-note')).to_have_text('The route of this run is not available. The route of Mari is not public. It was saved before routes were shared.')
    assert len(rows(s.page)[0]) == 9
    s.close()
    payload = kept


def picking(browser, html):
    """Someone without a run of their own analyses the runs on the leaderboard."""
    global payload
    kept = payload
    course = {**world, 'controls': [dict(x=50, z=v) for v in (60, 70, 80, 90, 95)]}
    payload = base64.b64encode(gzip.compress(json.dumps(dict(image=png, world=course)).encode())).decode()
    s = Site(browser, html)
    page = s.page
    s.runs = [dict(r, device='phone', shared=r['runner'] == 'Mari') for r in rivals]
    s.scores = [{k: r[k] for k in ('runner', 'elapsed', 'night', 'device')} for r in s.runs] + [dict(runner='Early', elapsed=90000, night=None, device='')]
    script = "import {encodeTrack} from './web/track.mjs';console.log(encodeTrack([{x:50,z:50,t:0},{x:50,z:95,t:60000}]))"
    s.routes['Mari'] = subprocess.run(['node', '--input-type=module', '-e', script], cwd=root, capture_output=True, text=True, check=True).stdout.strip()
    page.goto(site)
    s.name('Forest')
    expect(page.locator('#analyse')).to_be_hidden()
    assert not s.named('course_splits')
    # The winner is compared with the next fastest, whose route is not public.
    page.click('#board button:has-text("Mari")')
    expect(page.locator('#review-title')).to_have_text('Mari · 1:00.000 · ☾ Night · 📱 Phone · Forest')
    expect(page.locator('#review-text')).to_contain_text('Mari leads. Compared with the next fastest, Jaan.')
    expect(page.locator('#review-track g')).to_have_count(5)
    expect(page.locator('#review-own')).to_have_text('Mari’s route')
    expect(page.locator('#review-note')).to_have_text('The route of Jaan is not public. It was saved before routes were shared.')
    page.click('#review-close')
    # A runner further down is compared with the winner.
    page.click('#board button:has-text("Jaan")')
    expect(page.locator('#review-text')).to_contain_text('Behind Mari, the fastest of 2 runners with leg times: +1.0.')
    expect(page.locator('#review-track .other')).to_have_count(5)
    expect(page.locator('#review-note')).to_have_text('The route of Jaan is not public. It was saved before routes were shared.')
    page.click('#review-close')
    page.click('#board button:has-text("Early")')
    expect(page.locator('#message')).to_have_text('The time of Early has no leg times for this course, so there is nothing to analyse.')
    expect(page.locator('#review')).to_be_hidden()
    assert len(s.named('course_splits')) == 1
    expect(page.locator('#splits')).to_be_hidden()
    s.close()
    payload = kept


def devices(browser, html):
    global payload
    kept, payload = payload, base64.b64encode(local['payload'].encode('latin1')).decode()
    s = Site(browser, html, signed_in=True)
    page, board = s.page, s.page.locator('#board')
    computer, phone = dict(runner='Mari', elapsed=60000, night=True, device='computer'), dict(runner='Jaan', elapsed=70000, night=False, device='phone')
    old = dict(runner='Kati', elapsed=80000, night=None, device='')
    reply = s.reply
    def scores(route, name):
        on, dark = s.calls[-1][1].get('on_device'), s.calls[-1][1].get('at_night')
        s.scores = [r for r in (computer, phone, old) if on in (None, r['device']) and dark in (None, r['night'])]
        s.runs = [dict(r, splits=[1000, 2000, 3000, 4000, r['elapsed']], distance=900, mine=False, shared=None) for r in s.scores]
        reply(route, name)
    s.reply = scores
    page.goto(site)
    page.evaluate("id=>localStorage.setItem('runner:'+id,'Me')", user['id'])
    expect(board).to_have_text('1.Mari☾ Night · 💻 Computer1:00.0002.Jaan☀ Day · 📱 Phone1:10.0003.Kati1:20.000')
    page.select_option('#device', 'phone')
    expect(board).to_have_text('1.Jaan☀ Day · 📱 Phone1:10.000')
    assert s.named('course_scores')[-1] == dict(course=forest, on_device='phone')
    # The game gets the season and weather that an administrator chose.
    s.public[0].update(season='autumn', weather='cloudy')
    page.reload()
    page.select_option('#device', 'phone')
    page.click('#run')
    page.wait_for_selector('iframe')
    assert page.frames[1].evaluate("JSON.parse(document.querySelector('#data').textContent).season") == 'autumn'
    assert page.frames[1].evaluate("JSON.parse(document.querySelector('#data').textContent).weather") == 'cloudy'
    page.click('#back')
    # A finish on a phone stays on that board and is compared there.
    finish(page, elapsed=71000, night=False, device='phone', splits=[900, 2000, 3000, 4000, 71000])
    expect(page.locator('#finish')).to_have_text('Your time · 1:11.000 · ☀ Day · 📱 Phone')
    expect(page.locator('#hint')).to_contain_text('Personal best on a phone by day · 1:11.000')
    expect(page.locator('#rival')).to_contain_text('Jaan · 1:10.000 · ☀ Day · 📱 Phone')
    assert s.named('save_time')[-1]['device'] == 'phone'
    # The other board has no such run. A finish there returns to all devices.
    page.select_option('#device', 'computer')
    expect(page.locator('#splits')).to_be_hidden()
    finish(page, elapsed=65000, night=False, device='phone', splits=[900, 2000, 3000, 4000, 65000])
    expect(page.locator('#device')).to_have_value('')
    expect(page.locator('#rival')).to_contain_text('Mari')
    # Day and night can be combined with the device.
    page.select_option('#light', 'night')
    expect(board).to_have_text('1.Mari☾ Night · 💻 Computer1:00.000')
    expect(page.locator('#splits')).to_be_hidden()
    page.select_option('#device', 'phone')
    expect(page.locator('#message')).to_have_text('No times on a phone at night yet. Be the first to finish.')
    assert s.named('course_scores')[-1] == dict(course=forest, on_device='phone', at_night=True)
    page.select_option('#light', '')
    page.select_option('#device', '')
    expect(page.locator('#board > button')).to_have_count(3)
    # An older database has one board only.
    s.fail['course_scores'] = s.fail['course_splits'] = missing
    page.select_option('#device', 'phone')
    expect(page.locator('#message')).to_have_text('Separate times are not available yet.')
    expect(page.locator('#notice')).to_have_text('')
    s.close()
    payload = kept


def saving(browser, html):
    global payload
    kept, payload = payload, base64.b64encode(local['payload'].encode('latin1')).decode()
    def run(s, elapsed):
        s.page.click('#run')
        s.page.wait_for_selector('iframe')
        s.page.frames[1].evaluate("elapsed=>parent.postMessage({type:'course-finished',elapsed,night:true},'*')", elapsed)
        s.page.wait_for_selector('iframe', state='detached')
    # A guest is asked for a name once per visit. The button in the result stays.
    s = Site(browser, html)
    s.page.goto(site)
    s.name('Forest')
    expect(s.page.locator('#login')).to_have_text('Sign in to publish maps')
    run(s, 61234)
    expect(s.page.locator('#offer')).to_be_visible()
    expect(s.page.locator('#offer-time')).to_have_text('1:01.234 · ☾ Night · Forest')
    s.page.click('#offer-no')
    run(s, 60000)
    s.page.wait_for_timeout(200)
    expect(s.page.locator('#offer')).to_be_hidden()
    assert not s.named('save_time') and not s.named('signup')
    s.page.click('#submit')
    s.page.fill('#offer-name', '   ')
    s.page.click('#offer-yes')
    expect(s.page.locator('#offer')).to_be_visible()
    s.page.fill('#offer-name', ' Mari ')
    s.page.keyboard.press('Enter')
    expect(s.page.locator('#hint')).to_have_text('Personal best · 1:00.000 · Saved as Mari.')
    # The next run, also on a later visit, is saved under the same name and account.
    run(s, 59000)
    expect(s.page.locator('#hint')).to_contain_text('0:59.000 · Saved as Mari')
    s.page.reload()
    s.name('Forest')
    expect(s.page.locator('#rename')).to_be_visible()
    run(s, 58000)
    expect(s.page.locator('#hint')).to_contain_text('0:58.000 · Saved as Mari')
    assert [a['nickname'] for a in s.named('save_time')] == ['Mari'] * 3 and len(s.named('signup')) == 1
    assert not any(e['member'] for e in s.named('log_event')) and not s.named('is_admin')
    # Publishing still needs Google.
    s.save_local()
    s.page.reload()
    s.page.click('.card:has-text("%s")' % local['name'])
    expect(s.page.locator('#login')).to_have_text('Sign in to publish maps')
    s.fail['settings'] = (200, dict(external=dict(google=False)))
    s.page.click('#publish')
    expect(s.page.locator('#notice')).to_contain_text('Google sign-in is not enabled yet')
    assert not s.named('publish_course')
    s.close()
    # A refused save keeps the name and can be repeated.
    s = Site(browser, html)
    s.fail['signup'] = (429, dict(code=429, error_code='over_request_rate_limit', msg='Request rate limit reached'))
    s.page.goto(site)
    s.name('Forest')
    run(s, 61234)
    s.page.fill('#offer-name', 'Mari')
    s.page.click('#offer-yes')
    expect(s.page.locator('#hint')).to_have_text('Your time is not saved yet. Request rate limit reached')
    s.fail.clear()
    s.page.click('#submit')
    expect(s.page.locator('#hint')).to_contain_text('Saved as Mari')
    s.close()
    # Without anonymous accounts the finish waits for Google. Coming back without signing in asks nothing.
    s = Site(browser, html)
    reply = s.reply
    s.fail['signup'] = no_guests
    def google(route, name):
        if name == 'settings':
            return route.fulfill(json=dict(external=dict(google=True)), headers={'Access-Control-Allow-Origin': '*'})
        return route.fulfill(body='Google') if name == 'authorize' else reply(route, name)
    s.reply = google
    s.page.goto(site)
    s.name('Forest')
    run(s, 61234)
    s.page.fill('#offer-name', 'Mari')
    s.page.click('#offer-yes')
    s.page.wait_for_url('https://backend.test/**')
    s.html, kept_html = 'Empty page with the same storage', s.html
    s.page.goto(site)
    assert json.loads(s.page.evaluate("sessionStorage.getItem('finish:/')"))['elapsed'] == 61234
    s.html = kept_html
    s.page.reload()
    s.name('Forest')
    s.page.wait_for_timeout(300)
    assert s.page.url.startswith(site)
    s.close()
    # Signed in: saved without a click, with the nickname from another device.
    s = Site(browser, html, signed_in=True)
    s.known = 'Mari'
    s.page.goto(site)
    expect(s.page.locator('#unpublish')).to_be_visible()
    run(s, 61234)
    expect(s.page.locator('#hint')).to_contain_text('Personal best · 1:01.234')
    assert s.named('save_time')[0]['nickname'] == 'Mari' and s.prompts == []
    expect(s.page.locator('#submit')).to_be_hidden()
    # A failed save says so and can be repeated.
    s.fail['save_time'] = (500, dict(code='XX000', message='Offline', details=None, hint=None))
    run(s, 50000)
    expect(s.page.locator('#hint')).to_have_text('Your time is not saved yet. Offline')
    s.fail.clear()
    s.page.click('#submit')
    expect(s.page.locator('#hint')).to_contain_text('Personal best · 0:50.000')
    s.close()
    # A first run, on a database without my_nickname: asked once, then remembered.
    s = Site(browser, html, signed_in=True)
    s.fail['my_nickname'] = (404, dict(code='PGRST202', message='Could not find the function', details=None, hint=None))
    s.page.goto(site)
    expect(s.page.locator('#unpublish')).to_be_visible()
    for elapsed in 61234, 60000:
        run(s, elapsed)
        if elapsed == 61234:
            s.page.fill('#offer-name', 'Jaan')
            s.page.click('#offer-yes')
        expect(s.page.locator('#hint')).to_contain_text('Personal best')
    assert [a['nickname'] for a in s.named('save_time')] == ['Jaan', 'Jaan']
    s.close()
    payload = kept


def statistics(browser, html):
    global payload
    kept, payload = payload, base64.b64encode(local['payload'].encode('latin1')).decode()
    def events(s):
        return [(e['event'], e['course'], e['night'], e['member']) for e in s.named('log_event')]
    s = Site(browser, html)
    s.page.goto(site)
    s.name('Forest')
    s.page.click('#run')
    s.page.wait_for_selector('iframe')
    s.page.frames[1].evaluate("parent.postMessage({type:'course-started',night:true},'*')")
    s.page.frames[1].evaluate("parent.postMessage({type:'course-finished',elapsed:61234,night:true},'*')")
    s.page.wait_for_selector('iframe', state='detached')
    s.page.click('#offer-no')
    assert events(s) == [('visit', '', False, False), ('run', forest, True, False), ('finish', forest, True, False)], events(s)
    assert s.named('log_event')[0]['device'] == 'computer'
    # A private map is counted without its ID.
    s.save_local()
    s.page.reload()
    s.page.click('.card:has-text("%s")' % local['name'])
    s.page.click('#run')
    s.page.wait_for_selector('iframe')
    s.page.frames[1].evaluate("parent.postMessage({type:'course-started',night:false},'*')")
    s.page.wait_for_timeout(200)
    assert events(s)[-1] == ('run', 'private', False, False), events(s)
    assert local['id'] not in json.dumps(s.named('log_event'))
    s.close()
    # A browser that asks not to be tracked sends nothing.
    s = Site(browser, html)
    s.context.add_init_script("Object.defineProperty(Navigator.prototype,'globalPrivacyControl',{get:()=>true})")
    s.page.goto(site)
    s.name('Forest')
    s.page.wait_for_timeout(200)
    assert not s.named('log_event')
    s.close()
    payload = kept


def admin(browser, html):
    # Only administrators see the link. The page explains itself to everyone else.
    s = Site(browser, html)
    s.page.goto(site + 'admin/')
    expect(s.page.locator('#notice')).to_have_text('Sign in with Google to open this page.')
    expect(s.page.locator('#page')).to_be_hidden()
    assert not s.calls
    # Google returns to the homepage. A signed-in player continues to the admin page, once.
    reply, asked = s.reply, []
    def google(route, name):
        if name == 'authorize':
            asked.append(route.request.url)
            return route.fulfill(body='Google')
        reply(route, name)
    s.reply = google
    s.page.click('#login')
    s.page.wait_for_url('https://backend.test/**')
    assert 'redirect_to=https%3A%2F%2Fcourses.test%2F&' in asked[0] + '&', asked
    s.page.goto(site)
    s.name('Forest')
    assert s.page.url.startswith(site + '?')
    s.page.evaluate("v=>{localStorage.setItem('orienteering-/',v);sessionStorage.setItem('admin:/','1')}", json.dumps(session))
    s.page.reload()
    s.page.wait_for_url(site + 'admin/')
    s.page.goto(site)
    s.name('Forest')
    s.page.wait_for_timeout(200)
    assert s.page.url.startswith(site + '?')
    s.close()
    s = Site(browser, html, signed_in=True)
    page = s.page
    page.goto(site)
    s.name('Forest')
    page.wait_for_timeout(300)
    expect(page.locator('#admin')).to_be_hidden()
    page.goto(site + 'admin/')
    expect(page.locator('#notice')).to_have_text('Only administrators can see this page.')
    s.fail['usage_report'] = missing
    page.reload()
    expect(page.locator('#notice')).to_have_text('Run the current courses-owner.sql in Supabase first.')
    s.fail.clear()
    one = dict(total=40, people=12, phone=10, member=0, night=20)
    days = [dict(day='2026-12-%02d' % d, visitors=d % 7, runs=d % 5 * 3, finishes=d % 5 * 2) for d in range(27, 5, -1)]
    s.report = dict(today='2026-12-27', accounts=3, players=9, courses=2, events=dict(visit=one, run=one, finish={**one, 'total': 30}), days=days,
                    played=[dict(course=forest, name='<b>Glehn</b>', runs=40, people=12, finishes=30, typical=312400)])
    mine = dict(course=forest, title='Glehn', player=guest, runner='Rude', elapsed=1000, night=True, device='phone', light='night', saved='2026-12-27T10:00:00Z')
    s.results = [mine, dict(mine, player=user['id'], runner='Mari', elapsed=300000, night=None, device='', light='', saved=None)]
    s.public = [dict(s.public[0], id=v, name=v, distance=n) for v, n in (('Hard', 2400), ('Middle', 1500), ('Easy', 700))]
    page.goto(site)
    page.click('#admin')
    expect(page.locator('#notice')).to_have_text('')
    assert '<b>Glehn</b>\t40\t12\t30 (75%)\t5:12.4' in page.inner_text('#courses'), page.inner_text('#courses')
    expect(page.locator('#charts svg').first.locator('rect')).to_have_count(30)
    page.select_option('#period', '7')
    expect(page.locator('#charts svg').first.locator('rect')).to_have_count(7)
    assert s.named('usage_report')[-1] == dict(period=7)
    if os.environ.get('SHOT'):
        page.select_option('#period', '30')
        page.wait_for_timeout(300)
        page.screenshot(path=os.environ['SHOT'], full_page=True)
    # The season of a published map. A refused change goes back.
    # An older database has no weather to set.
    expect(page.locator('[aria-label="Weather of Easy"]')).to_have_count(0)
    for c in s.public:
        c['weather'] = None
    page.reload()
    page.select_option('[aria-label="Weather of Easy"]', 'cloudy')
    expect(page.locator('[aria-label="Weather of Easy"]')).to_be_enabled()
    assert s.named('admin_set_weather') == [dict(course='Easy', weather='cloudy')]
    page.select_option('[aria-label="Season of Easy"]', 'winter')
    expect(page.locator('[aria-label="Season of Easy"]')).to_be_enabled()
    assert s.named('admin_set_season') == [dict(course='Easy', season='winter')]
    page.reload()
    expect(page.locator('[aria-label="Season of Easy"]')).to_have_value('winter')
    expect(page.locator('[aria-label="Weather of Easy"]')).to_have_value('cloudy')
    expect(page.locator('[aria-label="Season of Hard"]')).to_have_value('')
    s.fail['admin_set_season'] = (400, dict(code='P0001', message='Not now', details=None, hint=None))
    page.select_option('[aria-label="Season of Hard"]', 'autumn')
    expect(page.locator('#notice')).to_have_text('Not now')
    expect(page.locator('[aria-label="Season of Hard"]')).to_have_value('')
    # Easier maps first, and the map browser follows.
    expect(page.locator('#maps button').first).to_be_disabled()
    expect(page.locator('#maps button').last).to_be_disabled()
    names = page.locator('#maps span')
    page.click('[aria-label="Move Easy up"]')
    expect(names.nth(1)).to_contain_text('2. Easy')
    expect(page.locator('[aria-label="Move Easy up"]')).to_be_focused()
    page.keyboard.press('Enter')
    expect(names.first).to_contain_text('1. Easy')
    page.click('[aria-label="Move Hard down"]')
    expect(names.last).to_contain_text('3. Hard')
    assert s.named('admin_order_courses')[-1] == dict(ids=['Easy', 'Middle', 'Hard'])
    s.fail['admin_order_courses'] = (400, dict(code='P0001', message='Only administrators can do this', details=None, hint=None))
    page.click('[aria-label="Move Hard up"]')
    expect(page.locator('#notice')).to_have_text('Only administrators can do this')
    expect(names.last).to_contain_text('3. Hard')
    page.fill('#find', 'rude')
    expect(page.locator('#results tr')).to_have_count(2)
    s.answer = 'Runner'
    page.click('#results button:has-text("Rename")')
    page.wait_for_timeout(200)
    assert s.named('admin_rename_player') == [dict(player=guest, nickname='Runner')]
    s.results = s.results[1:]
    page.click('#results .delete')
    expect(page.locator('#more')).to_have_text('No results.')
    assert s.named('admin_delete_result') == [dict(course=forest, player=guest, device='phone', light='night')]
    page.fill('#find', '')
    s.fail['admin_delete_result'] = (400, dict(code='P0001', message='Only administrators can do this', details=None, hint=None))
    page.click('#results .delete')
    expect(page.locator('#notice')).to_have_text('Only administrators can do this')
    s.close()


def pending_details(browser, html):
    """The finish must reach the sign-in page with as much detail as storage accepts."""
    pending = dict(id=forest, elapsed=60000, night=True, splits=[1, 2, 3, 4, 60000], distance=1200, track='H4sI' + 'A' * 400)
    for limit, kept in (10**6, {'splits', 'distance', 'track'}), (250, {'splits', 'distance'}), (130, set()), (0, None):
        s = Site(browser, html)
        page, visits = s.page, []
        page.goto(site)
        s.name('Forest')
        reply = s.reply
        def answer(route, name):
            if name == 'settings':
                return route.fulfill(json=dict(external=dict(google=True)), headers={'Access-Control-Allow-Origin': '*'})
            if name == 'authorize':
                visits.append(route.request.url)
                return route.fulfill(body='Google')
            reply(route, name)
        s.reply = answer
        s.runs = rivals
        page.evaluate("""a=>{sessionStorage.setItem('finish:/',JSON.stringify({...a,when:Date.now()}))}""", pending)
        # A finish is restored before the list loads and dropped for guests, so hold the list back.
        s.hang.add('course_list')
        page.reload()
        page.wait_for_timeout(200)
        s.release()
        expect(page.locator('#rival')).to_contain_text('Mari')
        page.evaluate("""limit=>{const set=Storage.prototype.setItem;Storage.prototype.setItem=function(k,v){
            if(this===sessionStorage&&v.length>limit)throw new DOMException('Full','QuotaExceededError');set.call(this,k,v)}}""", limit)
        s.fail['signup'] = no_guests
        page.click('#submit')
        page.fill('#offer-name', 'Mari')
        page.click('#offer-yes')
        page.wait_for_url('https://backend.test/**')
        assert len(visits) == 1
        s.html = 'Empty page with the same storage'
        page.goto(site)
        stored = json.loads(page.evaluate("sessionStorage.getItem('finish:/')") or 'null')
        if kept is None:
            assert stored is None
        else:
            assert {k: stored[k] for k in ('id', 'elapsed', 'night')} == {k: pending[k] for k in ('id', 'elapsed', 'night')}
            assert set(stored) - {'id', 'elapsed', 'night', 'when'} == kept, stored
        s.close()
    s = Site(browser, html, signed_in=True)
    s.page.goto(site)
    s.page.evaluate("id=>localStorage.setItem('runner:'+id,'Mari')", user['id'])
    s.page.evaluate("a=>{sessionStorage.setItem('finish:/',JSON.stringify({...a,when:Date.now()}))}", pending)
    s.page.reload()
    expect(s.page.locator('#hint')).to_contain_text('Personal best')
    sent = s.named('save_time')[0]
    assert all(sent[k] == pending[k] for k in ('splits', 'distance', 'track', 'night')), sent
    s.close()


(root / 'Builds').mkdir(exist_ok=True)
with tempfile.TemporaryDirectory(dir=root / 'Builds') as folder, sync_playwright() as pw:
    home = Path(folder) / 'Home.html'
    subprocess.run(['node', 'package-studio.mjs'], cwd=root / 'web', check=True,
                   env={**os.environ, 'SUPABASE_URL': 'https://backend.test',
                        'SUPABASE_PUBLISHABLE_KEY': 'test', 'GITHUB_SHA': '0123456789abcdef', 'HOME_FILE': str(home)})
    html = home.read_text(encoding='utf8')
    admin_html = (home.parent / 'Admin.html').read_text(encoding='utf8')
    browser = pw.chromium.launch(executable_path=os.environ.get('CHROMIUM'),
                                 args=['--enable-unsafe-swiftshader'])
    for test in hung_backend, shared_link, before_owner_sql, unpublish, updating, day_and_night, nickname, pending_finish, splits, analysis, picking, devices, saving, statistics, admin, pending_details:
        test(browser, html)
        print(test.__name__, 'passed')
    browser.close()
