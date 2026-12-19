import os, sys, json, sqlite3, secrets, logging
from datetime import datetime, timedelta
from pathlib import Path
from flask import Flask, request, session, jsonify, g, send_file, abort
from werkzeug.security import generate_password_hash, check_password_hash
from waitress import create_server
import threading
from ledger import (SCHEMA, FIELDS, clean, require, position, normalize, insert, update, present, now)
import scans
from sheets import parse, workbook, smart_grid, smart_preview

HERE=Path(__file__).resolve().parent
DATA=Path(os.environ.get("LAB_FDU_DATA",HERE.parent.parent/"本地数据"))
DATA.mkdir(exist_ok=True,parents=True)
DB=DATA/'lab.sqlite3'
PORT=int(os.environ.get('LAB_FDU_PORT',18742))
app=Flask(__name__,static_folder=None)
app.config.update(SECRET_KEY=secrets.token_hex(32),SESSION_COOKIE_NAME='lm_fdu_'+str(PORT),
    SESSION_COOKIE_SAMESITE='Strict',MAX_CONTENT_LENGTH=13*1024*1024,PERMANENT_SESSION_LIFETIME=timedelta(hours=8),
    TRUSTED_HOSTS=['127.0.0.1','localhost'])
app.register_blueprint(scans.bp)
def connection():
    conn=sqlite3.connect(DB,timeout=8)
    conn.row_factory=sqlite3.Row
    conn.execute("PRAGMA foreign_keys=ON")
    return conn

with connection() as initial:
    initial.executescript(SCHEMA+scans.SCHEMA)
initial.close()

@app.before_request
def before():
    if request.path=='/campus':
        if request.headers.get('Origin')!='https://lab-manager-fdu.auburnmonk4.chatgpt.site' or (request.method!='OPTIONS' and request.headers.get('X-Lab')!='2'):
            abort(403)
        return
    if request.method=='POST' and (request.headers.get('X-Lab')!='2' or
           request.headers.get('Origin',request.host_url[:-1])!=request.host_url[:-1]):
        abort(403)
    if request.path.startswith('/api/'):
        g.c=connection()
        g.c.execute('BEGIN IMMEDIATE' if request.method=='POST' else 'BEGIN')
        g.user=g.c.execute('SELECT name,role FROM accounts WHERE name=? AND active=1',(session.get('user'),)).fetchone()
        if request.path not in ('/api/auth','/api/state') and not g.user:
            abort(401)

@app.after_request
def finish(res):
    if request.path=='/campus':
        res.headers.update({'Access-Control-Allow-Origin':'https://lab-manager-fdu.auburnmonk4.chatgpt.site',
            'Access-Control-Allow-Methods':'POST','Access-Control-Allow-Headers':'Content-Type,X-Lab',
            'Access-Control-Allow-Private-Network':'true','Cache-Control':'no-store'})
    if 'c' in g and res.status_code<400:
        g.c.commit()
    res.headers['Cache-Control']='no-store' if request.path.startswith('/api/') or request.path=='/campus' else 'no-cache'
    res.headers['X-Content-Type-Options']='nosniff'
    res.headers['Content-Security-Policy']="default-src 'self'; img-src 'self' blob: data:; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; object-src 'none'; base-uri 'none'"
    return res

@app.teardown_request
def teardown(exc):
    if 'c' in g:
        g.c.close()

@app.errorhandler(ValueError)
def bad(e):
    return jsonify(error=str(e)),400

@app.errorhandler(sqlite3.IntegrityError)
def duplicate(e):
    return jsonify(error='瓶号、导入行或用户名已存在，未写入本次更改。请刷新后核对。'),409

@app.errorhandler(401)
@app.errorhandler(403)
@app.errorhandler(413)
def denied(e):
    return jsonify(error={401:'会话已失效，请重新登录',403:'当前账户无权执行此操作',413:'文件过大，照片限 12 MB，Excel 限 5 MB'}[e.code]),e.code

@app.get('/')
def index():
    return send_file(HERE/'index.html')

@app.get('/status')
def status():
    return jsonify(service='Lab Manager Fdu 0.3',pid=os.getpid())

@app.get('/ui/<name>')
def ui(name):
    if name in ['style.css','art.js']:
        return send_file(HERE.parent/name)
    if name in ['campus.png','fdu.png','serif.ttf']:
        return send_file(HERE.parent/'assets'/name)
    if name in ['model.js','view.js','flows.js','work.js','main.js','v02.css','scan.css','scan.js','camera.js','llm.js','llm.css','assist.js','assist.css']:
        return send_file(HERE/name)
    if name=='icons.js':
        return app.response_class('const icons='+(HERE.parent/'icons.json').read_text(encoding='utf8')+';',mimetype='application/javascript')
    abort(404)

def admin():
    if g.user['role']!='admin':
        abort(403)

def configured():
    return bool(g.c.execute('SELECT 1 FROM accounts LIMIT 1').fetchone())

def new_user(data,role):
    name=clean(data.get('name'),24)
    password=data.get('password','')
    require(name and isinstance(password,str) and 8<=len(password)<=128,'请填写用户名和 8–128 位密码')
    require(role in ('admin','member','viewer'),'角色无效')
    g.c.execute('INSERT INTO accounts(name,secret,role) VALUES(?,?,?)',(name,generate_password_hash(password),role))
    return name

@app.post('/api/auth')
def auth():
    data=request.json
    if data.get('op')=='logout':
        session.clear()
        return jsonify(ok=True)
    if data.get('op')=='setup':
        require(not configured(),'已创建管理员，请刷新登录')
        user=new_user(data,'admin')
    else:
        row=g.c.execute('SELECT * FROM accounts WHERE name=? AND active=1',(clean(data.get('name')),)).fetchone()
        require(row and check_password_hash(row['secret'],data.get('password','')),'用户名或密码错误，或账户已停用')
        user=row['name']
    session.clear()
    session.permanent=True
    session['user']=user
    return jsonify(ok=True)

@app.post('/api/users')
def users():
    data=request.json
    if data.get('op')=='password':
        name=g.user['name']
        row=g.c.execute("SELECT secret FROM accounts WHERE name=?",(name,)).fetchone()
        require(check_password_hash(row[0],data['old']),'原密码不正确')
        require(8<=len(data['password'])<=128,'新密码需为 8–128 位')
        g.c.execute("UPDATE accounts SET secret=? WHERE name=?",(generate_password_hash(data['password']),name))
    else:
        admin()
        if data.get('op')=='toggle':
            g.c.execute('UPDATE accounts SET active=1-active WHERE name=? AND name<>?',(data['name'],g.user['name']))
        else:
            new_user(data,data.get('role'))
    return jsonify(ok=True)

@app.get('/api/state')
def state():
    if not g.user:
        return jsonify(setup=not configured())
    accounts=[]
    if g.user['role']=='admin':
        accounts=[dict(x) for x in g.c.execute('SELECT name,role,active FROM accounts ORDER BY rowid')]
    return jsonify(user=dict(g.user),accounts=accounts,extra=scans.extra(g.c),
        bottles=[present(b) for b in g.c.execute('SELECT * FROM bottles ORDER BY seq DESC')],
        locations=[dict(x) for x in g.c.execute('SELECT * FROM cabinets ORDER BY room,cabinet')],
        events=[dict(x) for x in g.c.execute('SELECT id,act,actor AS "by",t,note FROM events ORDER BY seq DESC')])

@app.post('/api/cabinets')
def cabinet():
    admin()
    args=position(request.json,'levels')
    row=g.c.execute('SELECT levels FROM cabinets WHERE room=? AND cabinet=?',args[:2]).fetchone()
    require(not row or args[-1]>row[0],'已存在该柜，可填写更大的层数来扩展')
    g.c.execute('INSERT INTO cabinets VALUES(?,?,?) ON CONFLICT(room,cabinet) DO UPDATE SET levels=excluded.levels',args)
    return jsonify(ok=True)

@app.post('/api/bottle')
def bottle():
    data=request.json
    user=g.user['name']
    if data.get('op')=='new':
        admin()
        from_label=data.get('origin')=='ai-label'
        if from_label and data.get('owner')!=user:
            abort(403)
        b=normalize(data)
        if from_label and data.get('distinct')!='yes':
            match=g.c.execute("SELECT 1 FROM bottles WHERE archived=0 AND (name=? OR (cas<>'' AND cas=?)) LIMIT 1",
                              (b['name'],b['cas'])).fetchone()
            require(not match,'台账中已有同名或同 CAS 试剂，请核对后确认是另一瓶。若未显示确认框，请刷新台账。')
        code=insert(g.c,user,b,'AI 标签整理 · 人工确认' if from_label else '手工登记')
        scans.save_properties(g.c,code,data)
        return jsonify(id=code)
    if g.user['role']=='viewer' or data.get('op') in ('edit','archive','restore','reconcile') and g.user['role']!='admin':
        abort(403)
    note=''
    if data.get('op')=='edit' and 'acid' in data:
        before=g.c.execute('SELECT details FROM properties WHERE bottle=?',(data.get('id'),)).fetchone()
        old=json.loads(before[0]) if before else {}
        current=scans.properties(data)
        note='、'.join(f"{label} {old.get(k) or '未填'} → {current[k] or '未填'}" for k,label in scans.PROPS.items() if old.get(k,'')!=current[k])
    update(g.c,user,g.user['role']=='admin',data,note)
    if note:
        scans.save_properties(g.c,data['id'],data)
    return jsonify(ok=True)

def read_excel_file():
    f=request.files.get('file')
    require(f and f.filename.lower().endswith('.xlsx'),'请选择 .xlsx 格式文件')
    content=f.read()
    require(len(content)<=5*1024*1024,'文件超过 5 MB')
    return content

@app.post('/api/sheet')
def read_sheet():
    admin()
    return jsonify(rows=smart_grid(read_excel_file()))

@app.post('/api/preview')
def preview():
    admin()
    if request.is_json:
        rows=smart_preview(request.json.get('rows'),g.c)
    else:
        rows=parse(read_excel_file(),g.c)
    token=secrets.token_hex(16)
    g.c.execute('DELETE FROM previews WHERE created<? OR owner=?',(now()-3600000,g.user['name']))
    g.c.execute('INSERT INTO previews VALUES(?,?,?,?)',(token,g.user['name'],now(),json.dumps(rows,ensure_ascii=False)))
    return jsonify(token=token,rows=[{k:r[k] for k in ('row','raw','error','duplicate')} for r in rows])

def batch(token):
    admin()
    r=g.c.execute('SELECT content FROM previews WHERE token=? AND owner=? AND created>?',
                  (token,g.user['name'],now()-3600000)).fetchone()
    require(r,'预览已过期或已处理，请重新上传')
    return json.loads(r[0])

@app.post('/api/import')
def confirm():
    token=request.json.get('token')
    rows=batch(token)
    count=0
    if not request.json.get('cancel'):
        valid=[r for r in rows if not r['error']]
        require(valid,'没有可入库的记录')
        for r in sorted(valid,key=lambda x:not x['item']['id']):
            code=insert(g.c,g.user['name'],r['item'],'Excel 导入',r['key'])
            scans.save_properties(g.c,code,r['raw'])
            count+=1
    g.c.execute('DELETE FROM previews WHERE token=?',(token,))
    return jsonify(count=count)

@app.get('/api/export')
def export():
    kind=request.args.get('kind')
    cab=request.args.get('cab','')
    floor=request.args.get('floor','')
    headers=list(FIELDS.values())
    rows=[]
    if kind=='template':
        name='入库模板'
        headers+=list(scans.PROPS.values())
    elif kind=='errors':
        name='待修正记录'
        rows=[[r['raw'].get(k,'') for k in [*FIELDS,*scans.PROPS]]+[r['row'],r['error']] for r in batch(request.args.get('token')) if r['error']]
        headers+=list(scans.PROPS.values())+['原行号','错误原因']
    else:
        def matches(b):
            return (not cab or b['cab']==cab) and (not floor or str(b['floor'])==floor)
        bottles=[present(r) for r in g.c.execute('SELECT * FROM bottles ORDER BY seq DESC')]
        if kind=='events':
            name='操作流水'
            headers=['操作时间','瓶号','试剂名称','操作','经办人','说明']
            lookup={b['id']:b for b in bottles if matches(b)}
            for e in g.c.execute("SELECT * FROM events ORDER BY seq DESC"):
                if e['id'] in lookup:
                    rows.append([datetime.fromtimestamp(e['t']/1000).strftime('%Y-%m-%d %H:%M:%S'),e['id'],lookup[e['id']]['name'],e['act'],e['actor'],e['note']])
        else:
            name='库存台账'
            headers+=['状态','借用人','来源',*scans.PROPS.values(),'名称来源','CAS 来源']
            meta=scans.extra(g.c)
            for b in bottles:
                if matches(b) and not b['archived']:
                    m=meta.get(b['id'],{})
                    rows.append([b[k] if k!='amount' or b[k] is not None else '待核实' for k in FIELDS]+
                                ['借出中' if b['loan'] else '在柜',b['borrower'],b['source']]+
                                [m.get(k,'') for k in scans.PROPS]+
                                [m.get(k+'Ref',b['source']) if m.get('original'+k.capitalize(),b[k])==b[k] else '人工更新' for k in ('name','cas')])
    return send_file(workbook(name,headers,rows,kind=='template'),as_attachment=True,download_name='Lab Manager Fdu-'+name+'.xlsx')

@app.post('/campus')
@app.post('/api/llm')
def personal_ai():
    from llm import invoke
    campus=request.path=='/campus'
    if (request.content_length or 0)>(65536 if campus else 2600000):
        abort(413)
    data=request.json
    if not isinstance(data,dict) or (campus and data.get('provider')!='cfff'):
        abort(403)
    if not campus:
        if data.get('owner')!=g.user['name']:
            abort(403)
        g.c.commit()
    return jsonify(text=invoke(data))

if __name__=='__main__':
    logging.basicConfig(level=logging.INFO)
    server=create_server(app,host='127.0.0.1',port=PORT,threads=4)
    stop=DATA/f'stop-{os.getpid()}.flag'
    stop.unlink(missing_ok=True)
    worker=threading.Thread(target=server.run,daemon=True)
    worker.start()
    while worker.is_alive() and not stop.exists():
        worker.join(.4)
    server.close()
    stop.unlink(missing_ok=True)
