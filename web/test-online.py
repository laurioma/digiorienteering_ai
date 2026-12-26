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
        self.owned, self.answer, self.prompts, self.scores = [forest], '', [], []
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
        elif name == 'course_data':
            body = payload
        elif name == 'save_time':
            body = self.calls[-1][1]['milliseconds']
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
    s.answer = 'Mari'
    s.fail['course_list'] = (500, dict(code='XX000', message='Offline', details=None, hint=None))
    s.page.goto(site)
    expect(s.page.locator('#notice')).to_have_text('Offline')
    expect(s.page.locator('#list')).to_have_text('No courses yet. Make one in Fieldwork.')
    s.page.evaluate("id=>sessionStorage.setItem('finish:/',JSON.stringify({id,elapsed:5000,night:true,when:Date.now()}))", forest)
    s.page.reload()
    expect(s.page.locator('#notice')).to_have_text('Offline')
    assert not s.named('save_time')
    s.fail.clear()
    s.page.reload()
    expect(s.page.locator('#hint')).to_have_text('Personal best · 0:05.000')
    assert s.named('save_time') == [dict(course=forest, milliseconds=5000, nickname='Mari', night=True)]
    assert s.page.evaluate("sessionStorage.getItem('finish:/')") is None
    s.close()


(root / 'Builds').mkdir(exist_ok=True)
with tempfile.TemporaryDirectory(dir=root / 'Builds') as folder, sync_playwright() as pw:
    home = Path(folder) / 'Home.html'
    subprocess.run(['node', 'package-studio.mjs'], cwd=root / 'web', check=True,
                   env={**os.environ, 'SUPABASE_URL': 'https://backend.test',
                        'SUPABASE_PUBLISHABLE_KEY': 'test', 'HOME_FILE': str(home)})
    html = home.read_text(encoding='utf8')
    browser = pw.chromium.launch(executable_path=os.environ.get('CHROMIUM'),
                                 args=['--enable-unsafe-swiftshader'])
    for test in hung_backend, shared_link, before_owner_sql, unpublish, day_and_night, nickname, pending_finish:
        test(browser, html)
        print(test.__name__, 'passed')
    browser.close()
