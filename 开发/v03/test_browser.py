"""Exercise V0.3 on a throwaway database with the system's Playwright."""
from pathlib import Path
import json, os, subprocess, tempfile, time, urllib.request, socket, sys
from playwright.sync_api import sync_playwright
from openpyxl import load_workbook

ROOT=Path(__file__).resolve().parents[2]
app=ROOT/'开发'/'v03'/'server.py'
python=ROOT/'.venv'/'Scripts'/'python.exe'
out=Path(tempfile.gettempdir())/'lm-fdu-prototype-tools'
out.mkdir(exist_ok=True)
def launch():
    server=subprocess.Popen([str(python),str(app)],env=dict(os.environ,LAB_FDU_DATA=str(tmp),LAB_FDU_PORT=str(port)),
        creationflags=getattr(subprocess,'CREATE_NO_WINDOW',0))
    for _ in range(100):
        try:
            with urllib.request.urlopen(url,timeout=1):
                return server
        except OSError:
            time.sleep(.1)
    server.terminate()
    raise RuntimeError("Server startup failed")

def btn(key):
    return page.locator(('#layer ' if page.locator('.dialog').count() else '')+f'[data-do="{key}"]:visible').first

def click(key):
    btn(key).click()
    ready()

def ready():
    page.locator('body:not(.waiting)').wait_for(state='attached')

def fill(**kw):
    for k,v in kw.items():
        page.locator(f'[name="{k}"]').fill(str(v))

def submit():
    page.locator('button[form="editor"]').click()
    ready()
    assert not page.locator('#form-error:not(:empty)').count(), page.locator('#form-error').inner_text()

def login(first=False):
    fill(name='林知夏',password='example-Test-026')
    if first:fill(repeat='example-Test-026')
    page.locator('#login button').click()
    ready()
    page.wait_for_selector('header')

def save(n):
    page.mouse.move(1,1)
    page.wait_for_timeout(150)
    page.screenshot(path=out/(n+'.png'))

def download(kind):
    dest=tmp/(kind+'.xlsx')
    with page.expect_download() as event:
        page.locator(f'a[href*="kind={kind}"]').click()
    event.value.save_as(dest)
    return dest

def upload(path):
    page.locator('#xlsx').set_input_files(path)
    ready()
    page.wait_for_selector('.import-list')

def check_label_import():
    """Mock only the model. Exercise the actual add form, storage and permissions."""
    result=dict(name='测试标签样品',en='Sample',cap=500,unit='g',grade='AR ≥99.5%',
                batch='LABEL-TEST',amount=500,room='invalid',hazard='invalid')
    calls=[]
    def respond(route):
        calls.append(True)
        route.fulfill(json={'text':json.dumps(result)})
    page.route('**/api/llm',respond)
    page.set_viewport_size(dict(width=360,height=740))
    click('go:profile')
    click('ai:open')
    page.select_option('[name=provider]','deepseek')
    fill(secret='mock-label-only-credential')
    page.click('[form=llmForm]')
    ready()
    def extract():
        page.fill('#aiText','测试标签样品 500 g')
        page.once('dialog',lambda d:d.accept())
        click('ai:extract')
    extract()
    click('ai:import')
    assert page.input_value('[name=grade]')==result['grade']
    for k in ('amount','room','cabinet','floor','hazard'):
        assert not page.input_value(f'[name="{k}"]')
    click('ai:back')
    assert len(calls)==1 and page.evaluate("db.bottles.length")==18
    page.fill('#aiText','changed')
    assert not btn('ai:import').count()
    extract()
    click('ai:import')
    fill(room='302',cabinet='A3',floor=2,name='测试标签样品')
    submit()
    assert page.evaluate("db.bottles.some(b=>b.batch==='LABEL-TEST' && b.amount===null && b.source==='AI 标签整理 · 人工确认')")
    click('go:profile')
    click('ai:paste')
    extract()
    click('ai:import')
    assert page.locator('[name=distinct]').is_visible()
    click('ai:back')
    click('close')
    assert page.evaluate("db.bottles.length")==19
    print('PASS one-click label import, no automatic stock changes, duplicate warning')

def check_assist():
    # Isolated synthetic inventory. Only the provider is stubbed.
    import io,uuid
    from openpyxl import Workbook
    from samples import label
    page.set_default_timeout(24000)
    page.set_viewport_size(dict(width=390,height=830))
    marker=uuid.uuid4().hex[:6]
    calls=[]
    def mock(route):
        prompt=route.request.post_data_json['body']['messages'][0]['content']
        calls.append(prompt)
        if 'dictionary' in prompt:
            assert 'private-value' not in prompt
            data={'columns':{'5':'batch','6':'constructor'}}
        elif '安全技术说明书原文' in prompt:
            data={'acid':2,'hazard':'fabrication','redox':900}
        else:
            data={'name':'模型建议','formula':'NaCl','amount':500,'hazard':'ignored'}
        route.fulfill(json={'text':json.dumps(data)})
    page.route('**/api/llm',mock)
    click('go:profile')
    click('ai:open')
    page.select_option('[name=provider]','deepseek')
    fill(secret='mock-isolated-key')
    page.click('[form=llmForm]')
    ready()
    click('close')
    def accept():
        page.once('dialog',lambda d:d.accept())
    def show(tag):
        page.wait_for_timeout(300)
        assert page.evaluate("document.querySelector('.dialog-body').scrollWidth<=document.querySelector('.dialog-body').clientWidth+1"),tag
        save(tag)
    click('go:review')
    book=Workbook()
    ws=book.active
    ws.append(['旧表'])
    ws.append(['药品名称','包装规格','存放位置','实际余量','实验室批次号','瓶数','瓶号'])
    ws.append(['样例'+marker,'500 g','302 / A03 / 2','0 g','private-value',1,marker])
    ws.append(['单位冲突','500 g','302 / A03 / 2','12 mL','',1,''])
    ws.append(['汇总行','500 g','302 / A03 / 2','100 g','',3,''])
    ws.append(['含公式','=1+2','302 / A03 / 2','100 g','',1,''])
    ws.append(['重复样例','500 g','302 / A03 / 2','0 g','',1,marker])
    buf=io.BytesIO()
    book.save(buf)
    page.locator('#smartFile').set_input_files(dict(name='旧台账.xlsx',mimeType='application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',buffer=buf.getvalue()))
    ready()
    assert page.input_value('#sheetHead')=='1'
    accept()
    click('assist:suggest')
    assert page.locator('#sheetMap select').nth(4).input_value()=='batch'
    show('smart-sheet')
    click('assist:preview')
    assert page.evaluate('preview.rows.filter(r=>!r.error).length')==1
    assert page.evaluate("preview.rows[0].raw.amount==='0' && preview.rows[0].raw.floor==='2' && preview.rows[4].duplicate")
    click('confirmBatch')
    assert page.evaluate("id=>get(id).amount===0&&get(id).batch==='private-value'",marker.upper())
    page.evaluate('id=>detail(id)',marker.upper())
    click('edit:'+marker.upper())
    page.fill('[name=cas]','7647-14-5')
    page.locator('.chem>summary').click()
    page.locator('#sdsPanel>summary').click()
    page.fill('#sdsRef','演示资料 · V1 · 第 3 页')
    page.fill('#sdsText','仅用于软件测试\n酸碱性：模拟摘录甲\n危险性分类：模拟摘录乙')
    click('assist:localSds')
    assert page.locator('.sdsChoice').count()==2
    accept()
    click('assist:aiSds')
    assert page.locator('.sdsChoice').count()==1
    assert not page.input_value('input[name=acid]')
    page.check('.sdsChoice input')
    page.check('#sdsChecked')
    page.locator('#sdsPanel').evaluate("x=>x.scrollIntoView({block:'start'})")
    show('smart-sds')
    click('assist:applySds')
    assert page.input_value('input[name=acid]')=='酸碱性：模拟摘录甲'
    assert 'V1' in page.input_value('input[name=acidRef]')
    submit()
    assert page.evaluate("id=>db.extra[id].acidRef.includes('摘录第 2 行')",marker.upper())
    click('go:inventory')
    page.evaluate('editBottle()')
    fill(name='样例'+marker,cas='7647-14-5')
    page.locator('.chem>summary').click()
    page.locator('#sdsPanel>summary').click()
    page.wait_for_selector('#sdsRelated select')
    assert '模拟摘录甲' in page.inner_text('#sdsRelated')
    assert not page.input_value('input[name=acid]')
    fill(concentration='实测另核')
    assert not page.inner_text('#sdsRelated')
    click('close')
    click('go:scan')
    def file(n):
        return dict(name='试剂'+n+'.png',mimeType='image/png',buffer=label(browser,batch='T'+marker+n))
    page.locator('#photos').set_input_files([file('1'),file('2')])
    ready()
    assert page.locator('.draftRow').count()>=2
    total=page.evaluate('db.bottles.length')
    click('assist:batch')
    for row in page.locator('.multiItem').all()[2:]:
        row.locator('.multiPick').uncheck()
    for k,v in [('room','302'),('cabinet','A08'),('floor','3')]:
        page.fill('.batchPlace [name='+k+']',v)
    click('assist:fill')
    accept()
    click('assist:group')
    assert len(calls)==4,len(calls)
    rows=page.locator('.multiItem').all()[:2]
    for row in rows:
        assert not row.locator('[name=amount]').input_value()
        assert row.locator('[name=formula]').input_value()=='NaCl'
        assert row.locator('[name=cabinet]').input_value()=='A08'
        row.locator('[name=name]').fill('同名示例'+marker)
        row.locator('[name=cap]').fill('500')
        row.locator('[name=unit]').select_option('g')
        row.locator('[name=cas]').fill('7647-14-5')
    show('smart-photos')
    click('assist:commit')
    assert page.evaluate('db.bottles.length')==total
    for row in rows:
        row.locator('.multiOK').check()
        row.locator('.multiWarning input').check()
    accept()
    click('assist:commit')
    assert page.evaluate('db.bottles.length')==total+2
    assert page.evaluate("key=>db.bottles.filter(b=>b.name===key).every(b=>b.amount===null&&b.source==='拍照建账')",'同名示例'+marker)
    print('PASS smart import, redacted sheet headers, SDS evidence, photo batch, duplicate and verification checks')

def check_scan():
    from samples import label
    page.set_default_timeout(20000)
    click('go:scan')
    save('v3scan')
    click('photo:camera')
    click('photo:snap')
    page.wait_for_selector('#scanForm')
    page.once("dialog", lambda d:d.accept())
    click('photo:discard')
    assert not page.locator('.draftRow').count()
    print("PASS virtual camera capture")
    image=label(browser)
    def file(data):
        return dict(name='测试.png',mimeType='image/png',buffer=data)
    page.locator('#photos').set_input_files([file(image),file(label(browser,batch='A2602'))])
    ready()
    assert page.locator('.draftRow').count()==2
    page.locator('#photos').set_input_files(file(image))
    ready()
    assert page.locator('.draftRow').count()==2 and '已存在' in page.inner_text('#scanProgress')
    save('v3queue')
    click('photo:open:1')
    assert page.input_value('[name=name]')=='氯化钠' and page.input_value('[name=cas]')=='7647-14-5'
    assert page.input_value('[name=cap]')=='500' and not page.input_value('[name=amount]')
    fill(room='302',cabinet='A01',floor=2,batch='CORRECT')
    save('v3review')
    click('photo:save')
    page.reload()
    page.wait_for_selector('header')
    assert page.evaluate('db.bottles.length')==17
    click('go:scan')
    click('photo:open:1')
    assert page.input_value('[name=batch]')=='CORRECT'
    page.locator('#supplement').set_input_files(file(label(browser,batch='BACK')))
    ready()
    assert btn('photo:show:1').count()
    click('photo:retry:ocr')
    assert page.input_value('[name=batch]')=='CORRECT'
    click('photo:show:0')
    click('photo:ocr:batch')
    assert page.input_value('[name=batch]')=='A2601'
    page.set_viewport_size(dict(width=390,height=844))
    page.wait_for_timeout(3100)
    save('v3mobilephoto')
    assert page.evaluate("document.querySelector('.dialog-body').scrollWidth<=document.querySelector('.dialog-body').clientWidth+1")
    page.set_viewport_size(dict(width=1440,height=950))
    page.locator('.chem>summary').click()
    fill(acid='测试字段')
    page.check('#distinct')
    page.check('#verified')
    page.click('button[form=scanForm]')
    ready()
    assert '来源' in page.inner_text('#form-error'),page.inner_text('#form-error')
    fill(acidRef='模拟资料 V1')
    page.check('#verified')
    page.click('button[form=scanForm]')
    ready()
    assert page.evaluate("db.bottles.length===18 && get('FDU-0018').amount===null")
    page.locator('[data-do^="photo:evidence"]').click()
    ready()
    assert btn('photo:show:1').count()
    save('v3evidence')
    click('detail:FDU-0018')
    click('edit:FDU-0018')
    fill(concentration='实测待核')
    submit()
    assert page.evaluate("db.extra['FDU-0018'].concentration==='实测待核'")
    page.locator('#photos').set_input_files(file(image))
    ready()
    assert 'FDU-0018' in page.inner_text('#scanProgress')
    page.once("dialog", lambda d:d.accept())
    click('photo:open:0')
    click('photo:discard')
    assert not page.locator('.draftRow').count()
    click('go:reports')
    table=load_workbook(download('inventory')).active
    assert '模拟资料 V1' in [c.value for c in table[2]]
    print('PASS real local OCR, draft persistence, duplicate, supplement, retry, source, confirmation, evidence, export')
    
def check():
    page.goto(url)
    page.wait_for_selector('#login')
    save('v3login')
    login(True)
    save('v3empty')
    click('cabinet')
    fill(room='302',cabinet='A01',levels=3)
    submit()
    click('new')
    fill(name='氯化钠',cas='7647-14-5',cap=500,amount=400,formula='NaCl',batch='TEST-1',grade='AR')
    save('v3edit')
    submit()
    assert page.evaluate("db.bottles.length")==1
    click('detail:FDU-0001')
    click('edit:FDU-0001')
    fill(grade='GR')
    submit()
    click('go:review')
    path=download('template')
    wb=load_workbook(path)
    ws=wb.active
    for i in range(17):
        ws.append(['' if i<16 else 'FDU-0001','氯化钠','Sodium chloride','7647-14-5','NaCl','AR','示例','B-002',500,None if i<2 else 240,'g','302','A01',1+i//6,'2028-05-20',''])
    ws.append(['','错误行','','7647-14-6','','','','',500,60,'g','302','A01',1])
    wb.save(path)
    upload(path)
    assert page.evaluate('preview.rows.filter(r=>!r.error).length')==16
    click('cancelBatch')
    assert page.evaluate("db.bottles.length")==1
    upload(path)
    click('subset:error')
    save('v3preview')
    assert load_workbook(download('errors')).active.max_row==3
    click('confirmBatch')
    assert page.evaluate('db.bottles.length')==17
    click('go:review')
    upload(path)
    assert btn('confirmBatch').is_disabled()
    click('cancelBatch')
    click('go:home')
    save('v3home')
    click('detail:FDU-0001')
    click('borrow:FDU-0001')
    click('commit:borrow')
    click('go:records')
    click('return:FDU-0001')
    page.fill('#amount','350')
    click('commit:return')
    click('go:reports')
    table=load_workbook(download('inventory')).active
    assert table.max_row==18
    assert table['J18'].value==350 and table['J17'].value=='待核实'
    click('go:inventory')
    page.fill('#term','TEST-1')
    click('detail:FDU-0001')
    click('archive:FDU-0001')
    fill(reason='测试归档')
    submit()
    assert page.evaluate('db.archived.length')==1
    page.select_option('#filter','archived')
    click('detail:FDU-0001')
    click('restore:FDU-0001')
    fill(reason='复核后恢复')
    submit()
    assert page.evaluate('db.archived.length')==0
    click('go:profile')
    click('users')
    fill(name='访客',password='test-account')
    page.select_option('select[name="role"]','viewer')
    submit()
    click('close')
    save('v3account')
    print('PASS setup, location, CRUD, import, cancel, duplicate, errors, export, borrow and return')
    page.set_viewport_size(dict(width=390,height=844))
    click('go:home')
    page.wait_for_timeout(3100)
    save('v3mobile')
    click('go:profile')
    assert page.locator('nav [aria-current="page"]').inner_text()=='我的'
    assert page.locator('.accountTools button').count()==6 and not page.locator('.shade').count()
    click('ai:open')
    click('close')
    assert page.locator('.accountPage').is_visible()
    page.locator('.accountExit').scroll_into_view_if_needed()
    assert page.evaluate("document.querySelector('.accountExit').getBoundingClientRect().bottom<=document.querySelector('nav').getBoundingClientRect().top")
    click('go:home')
    click('capture')
    save('v3mobileform')
    click('close')
    page.set_viewport_size(dict(width=1440,height=950))
    check_scan()
    for width in [320,390,768,920,1080,1440]:
        page.set_viewport_size(dict(width=width,height=850))
        for name in ['home','inventory','cabinets','alerts','reports','review','records','scan','profile']:
            page.evaluate("name=>go(name)",name)
            if page.evaluate("document.querySelector('.workspace').scrollWidth>document.querySelector('.workspace').clientWidth+2"):
                raise AssertionError((width,name))
    click('go:profile')
    click('logout')
    fill(name='访客',password='test-account')
    page.locator('#login button').click()
    ready()
    assert not btn('new').count()
    click('go:profile')
    assert page.locator('.accountTools button').count()==3
    assert page.locator('.accountName h2').inner_text()=='访客'
    assert not btn('users').count()
    assert page.evaluate("fetch('/api/scan').then(r=>r.status)")==403
    assert page.evaluate("fetch('/api/bottle',{method:'POST',headers:{'Content-Type':'application/json','X-Lab':'2'},body:JSON.stringify({op:'borrow',id:'FDU-0001'})}).then(r=>r.status)")==403
    print('PASS layouts and permissions')

with tempfile.TemporaryDirectory() as folder, sync_playwright() as pw:
    tmp=Path(folder)
    with socket.socket() as s:
        s.bind(('127.0.0.1',0))
        port=s.getsockname()[1]
    url=f'http://127.0.0.1:{port}/'
    server=launch()
    try:
        browser=pw.chromium.launch(channel="chrome",args=['--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream'])
        page=browser.new_page(viewport={'width':1440,'height':950})
        page.set_default_timeout(4500)
        errors=[]
        page.on('pageerror',lambda e: errors.append(str(e)))
        try:
            check()
            server.terminate()
            server.wait()
            server=launch()
            page.reload()
            login()
            assert page.evaluate("db.bottles.length")==18
            assert page.evaluate("get('FDU-0001').amount")==350
            check_label_import()
            check_assist()
            assert not errors,errors
            print('PASS restart and persistence')
        except Exception:
            print(errors,page.locator('body').inner_text()[-550:])
            save('v3error')
            raise
        finally:
            browser.close()
    finally:
        server.terminate()
        server.wait()
