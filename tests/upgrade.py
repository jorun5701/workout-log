"""Run with Python Playwright and Chromium installed: python tests/upgrade.py"""
import functools
import http.server
import json
import os
import shutil
import subprocess
import tempfile
import threading
from pathlib import Path
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
V2 = '83ff83d'
ASSETS = ROOT / 'workout-pwa'
PLAN = json.loads((ASSETS / 'weekly-plan.json').read_text())


class QuietServer(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *_):
        pass


with tempfile.TemporaryDirectory() as tmp, sync_playwright() as pw:
    dest = Path(tmp, 'workout-pwa')
    dest.mkdir()
    for name in ['index.html', 'sw.js', 'manifest.webmanifest', 'icon-192.png', 'icon-512.png']:
        (dest / name).write_bytes(subprocess.check_output(
            ['git', 'show', f'{V2}:workout-pwa/{name}'], cwd=ROOT))
    server = http.server.ThreadingHTTPServer(('127.0.0.1', 0),
        functools.partial(QuietServer, directory=tmp))
    threading.Thread(target=server.serve_forever, daemon=True).start()
    url = f'http://127.0.0.1:{server.server_port}/workout-pwa/'
    browser = pw.chromium.launch(executable_path=os.getenv('CHROMIUM_PATH') or shutil.which('chromium'))
    ctx = browser.new_context(viewport={'width': 375, 'height': 812}, is_mobile=True, has_touch=True)
    p = ctx.new_page()
    errors = []
    dialogs = []
    p.on('pageerror', lambda e: errors.append(str(e)))
    p.on('dialog', lambda d: (dialogs.append(d.message), d.accept()))
    p.goto(url)
    p.evaluate('navigator.serviceWorker.ready.then(()=>true)')
    p.reload()
    p.get_by_text('계획 수정', exact=True).click()
    p.locator('#newItem').fill('개인 운동')
    p.get_by_text('추가', exact=True).click()
    p.evaluate("page='home';selected='2026-01-05';render()")
    p.locator('input[type=checkbox]').first.check()
    old = p.evaluate("localStorage.getItem('workout-v2')")
    shutil.copytree(ASSETS, dest, dirs_exist_ok=True)
    p.wait_for_timeout(1100)
    (dest/'sw.js').touch()
    p.evaluate("navigator.serviceWorker.ready.then(r=>r.update()).then(()=>true)")
    p.wait_for_function("navigator.serviceWorker.ready.then(r=>!!r.waiting)")
    blank = ctx.new_page()
    Path(tmp,'check.html').write_text('<title>Update observer</title>')
    blank.goto(url.replace('workout-pwa/', 'check.html'))
    p.close()
    blank.wait_for_function("""async url => {
        const r=await navigator.serviceWorker.getRegistration(url);
        return r && !r.waiting && r.active?.state==='activated';
    }""", arg=url)
    p = blank
    p.on('pageerror', lambda e: errors.append(str(e)))
    p.on('dialog', lambda d: (dialogs.append(d.message), d.accept()))
    p.goto(url)
    p.wait_for_selector('progress')
    raw = lambda: p.evaluate("localStorage.getItem('workout-v3')")
    migrated = json.loads(raw())
    assert migrated['revisions'][0]['days'][0]['exercises'][-1]['name']=='개인 운동'
    assert migrated['logs']['2026-01-05'][0]['done'] and p.evaluate("localStorage.getItem('workout-v2')")==old
    p.get_by_text('계획 수정',exact=True).click()
    before = raw()
    p.locator('#json').fill('{"days":')
    p.get_by_text('미리보기',exact=True).click()
    assert dialogs and raw()==before
    p.get_by_text('v0.3 주간안 보기').click()
    assert p.locator('details').count()==7
    p.get_by_text('취소',exact=True).click()
    assert raw()==before
    p.locator('#importFile').set_input_files(ASSETS/'weekly-plan.json')
    p.get_by_text('계획 적용',exact=True).click()
    p.wait_for_function('state.revisions.length===2')
    assert p.evaluate("dayAt(state,'2026-01-06').title")=='화요일 계획'
    assert json.loads(raw())['logs']==migrated['logs']
    assert p.evaluate('weekAt(today())')==PLAN['days']
    p.get_by_text('오늘의 운동',exact=True).click()
    p.evaluate("selected=key(add(parse(today()),7-idx(parse(today()))));render()")
    p.evaluate("""() => {for (const k of DAYS.map((_,i)=>key(add(parse(selected),i))))
        state.logs[k]=itemsAt(state,k).map(x=>({...x,done:!x.optional}));render()}""")
    assert p.locator('.accent').inner_text()=='100%'
    p.reload()
    p.get_by_text('운동 기록',exact=True).click()
    assert p.evaluate('document.documentElement.scrollWidth <= innerWidth')
    with p.expect_download() as dl:
        p.get_by_text('JSON 내보내기').click()
    exported=json.loads(Path(dl.value.path()).read_text())
    assert exported==json.loads(raw())
    before=raw()
    bad=dict(exported,logs={'2026-02-30':[]})
    put=lambda b:p.locator('#restore').set_input_files({'name':'backup.json','mimeType':'application/json','buffer':json.dumps(b).encode()})
    count=len(dialogs)
    put(bad)
    p.wait_for_timeout(100)
    assert len(dialogs)>count and raw()==before
    put(json.loads(old))
    p.get_by_text('복원 확정').click()
    p.wait_for_function('state.revisions.length===1')
    assert json.loads(raw())==migrated
    put(exported)
    p.get_by_text('복원 확정').click()
    p.wait_for_function('state.revisions.length===2')
    assert json.loads(raw())==exported
    p.get_by_text('계획 수정',exact=True).click()
    p.locator('#newItem').fill('저장 실패 시험')
    p.evaluate("() => { Storage.prototype.setItem=()=>{throw Error('quota')} }")
    count=len(dialogs)
    p.get_by_text('추가',exact=True).click()
    p.wait_for_timeout(100)
    assert len(dialogs)>count and raw()==before and p.get_by_text('저장 실패 시험',exact=True).count()==0
    p.get_by_text('운동 기록',exact=True).click()
    put(json.loads(old))
    count=len(dialogs)
    p.get_by_text('복원 확정').click()
    p.wait_for_timeout(100)
    assert len(dialogs)>count and raw()==before
    ctx.set_offline(True)
    p.reload()
    p.wait_for_selector('progress')
    assert raw()==before and not errors, errors
    fresh=browser.new_context(viewport={'width':320,'height':640}, is_mobile=True, has_touch=True)
    f=fresh.new_page()
    f.goto(url)
    f.wait_for_selector('progress')
    assert f.evaluate('state.revisions[0].days')==PLAN['days']
    f.get_by_text('계획 수정',exact=True).click()
    f.get_by_text('v0.3 주간안 보기').click()
    assert f.evaluate('document.documentElement.scrollWidth <= innerWidth')
    f.get_by_text('취소',exact=True).click()
    f.locator('#newItem').fill('테스트 선택 운동')
    f.locator('#optional').check()
    f.get_by_text('추가',exact=True).click()
    f.wait_for_function("weekAt(today())[0].exercises.at(-1).name==='테스트 선택 운동'")
    assert f.evaluate('weekAt(today())[0].exercises.at(-1).optional')
    target=f.get_by_text('삭제',exact=True).last
    target.scroll_into_view_if_needed()
    button=target.bounding_box()
    assert button
    saved=f.evaluate("localStorage.getItem('workout-v3')")
    f.touchscreen.tap(button['x']-6, button['y']+button['height']/2)
    f.wait_for_timeout(400)  # Allow the touch-generated click and async storage write.
    assert f.evaluate("localStorage.getItem('workout-v3')")==saved, '빈 공간 터치로 계획 변경'
    f.locator('span').filter(has_text='테스트 선택 운동').tap()
    f.wait_for_timeout(400)  # Allow the touch-generated click and async storage write.
    assert f.evaluate("localStorage.getItem('workout-v3')")==saved, '운동 이름 터치로 계획 변경'
    target.tap()
    f.wait_for_function("weekAt(today())[0].exercises.at(-1).name!=='테스트 선택 운동'")
    browser.close()
    server.shutdown()
    print('PASS: mobile layout, v2 worker upgrade, offline restart, migration, preview, import, history, optional rate, backup round-trip, invalid input and failed write.')
