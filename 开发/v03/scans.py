"""Admin-only, revision-checked photo drafts and permanent evidence."""
import hashlib, json, secrets
from flask import Blueprint, request, jsonify, g, abort, Response
from ledger import clean, require, normalize, insert, now, FIELDS
from recognition import decode, recognize, MODEL

bp=Blueprint('scan',__name__,url_prefix='/api/scan')
SCHEMA="""
CREATE TABLE IF NOT EXISTS scans(
 token TEXT PRIMARY KEY, owner TEXT NOT NULL REFERENCES accounts(name), created INTEGER,
 rev INTEGER DEFAULT 1, fields TEXT DEFAULT '{}', bottle TEXT UNIQUE REFERENCES bottles(id),
 confirmed INTEGER, seconds INTEGER DEFAULT 0);
CREATE TABLE IF NOT EXISTS photos(
 token TEXT PRIMARY KEY, draft TEXT REFERENCES scans(token) ON DELETE CASCADE, digest TEXT,
 filename TEXT, mime TEXT, content BLOB, results TEXT);
CREATE INDEX IF NOT EXISTS photo_index ON photos(draft);
CREATE INDEX IF NOT EXISTS digest_index ON photos(digest);
CREATE TABLE IF NOT EXISTS properties(
 bottle TEXT PRIMARY KEY REFERENCES bottles(id), details TEXT NOT NULL);
"""
PROPS={'concentration':'浓度','acid':'酸碱性','acidRef':'酸碱性来源','redox':'氧化还原性','redoxRef':'氧化还原性来源','hazard':'危险性分类','hazardRef':'危险性来源'}
def properties(data):
    values={k:clean(data.get(k),200) for k in PROPS}
    for key in ('acid','redox','hazard'):
        require(not values[key] or values[key+'Ref'],'填写'+PROPS[key]+'时，请同时注明对应产品的资料来源及版本')
    return values

def save_properties(c,code,data):
    values=properties(data)
    c.execute('INSERT OR REPLACE INTO properties VALUES(?,?)',(code,json.dumps(values,ensure_ascii=False)))

def extra(c):
    refs={r['bottle']:json.loads(r['details']) for r in c.execute('SELECT * FROM properties')}
    for r in c.execute('SELECT token,bottle,fields FROM scans WHERE bottle IS NOT NULL'):
        d=json.loads(r['fields'])
        refs.setdefault(r['bottle'],{}).update(evidence=r['token'],originalName=d['name'],originalCas=d['cas'],
                                            nameRef=d['nameRef'],casRef=d['casRef'])
    return refs

def jsonstr(data):
    return json.dumps(data,ensure_ascii=False)

@bp.before_request
def permission():
    if g.user['role']!='admin':
        abort(403)
    g.owner=g.user['name']

def reopen():
    g.c.execute('BEGIN IMMEDIATE')
    if not g.c.execute("SELECT 1 FROM accounts WHERE name=? AND active AND role='admin'",(g.owner,)).fetchone():
        abort(403)

def draft(token,rev=None):
    row=g.c.execute('SELECT * FROM scans WHERE token=? AND owner=? AND bottle IS NULL',(token,g.owner)).fetchone()
    require(row,'草稿已处理或不存在，请刷新')
    if rev is not None:
        require(str(row['rev'])==str(rev),'草稿已在其他窗口更新，请刷新后核对')
    return row

def photos(token):
    return [dict(token=p['token'],name=p['filename'],results=json.loads(p['results']))
            for p in g.c.execute('SELECT token,filename,results FROM photos WHERE draft=? ORDER BY rowid',(token,))]

def listing():
    items=[]
    for row in g.c.execute('SELECT * FROM scans WHERE owner=? AND bottle IS NULL ORDER BY rowid DESC',(g.owner,)):
        items.append(dict(token=row['token'],rev=row['rev'],created=row['created'],fields=json.loads(row['fields']),
                          photos=photos(row['token'])))
    return dict(items=items,model=MODEL)

@bp.get('')
def index():
    return jsonify(listing())

@bp.get('/evidence/<token>')
def evidence(token):
    row=g.c.execute('SELECT * FROM scans WHERE token=? AND bottle IS NOT NULL',(token,)).fetchone()
    require(row,'找不到原始照片')
    return jsonify(photos=photos(token),owner=row['owner'],time=row['confirmed'],seconds=row['seconds'],
                   fields=json.loads(row['fields']))

@bp.get('/image/<token>')
def image(token):
    row=g.c.execute('''SELECT content,mime FROM photos p JOIN scans s ON s.token=p.draft
         WHERE p.token=? AND (s.owner=? OR s.bottle IS NOT NULL)''',(token,g.owner)).fetchone()
    if not row:
        abort(404)
    return Response(row['content'],mimetype=row['mime'],headers={'Cross-Origin-Resource-Policy':'same-origin'})

def duplicate(digest):
    row=g.c.execute('''SELECT s.token,s.bottle FROM scans s JOIN photos p ON s.token=p.draft
        WHERE digest=? AND (s.bottle IS NOT NULL OR s.owner=?) LIMIT 1''',(digest,g.owner)).fetchone()
    if row:
        return jsonify(**listing(),duplicate=row['bottle'] or '待复核草稿',selected=None if row['bottle'] else row['token'])

@bp.post('/upload')
def upload():
    g.c.commit()
    file=request.files.get('file')
    require(file,'请选择单瓶照片')
    data=file.read()
    digest=hashlib.sha256(data).hexdigest()
    found=duplicate(digest)
    if found:
        return found
    im,mime=decode(data)
    result=recognize(im,'ocr')
    reopen()
    found=duplicate(digest)
    if found:
        return found
    token=request.form.get('draft')
    if token:
        row=draft(token,request.form.get('rev',''))
        require(len(photos(token))<6,'每瓶最多保留 6 张照片')
        fields=json.loads(row['fields'])
        for k,v in result['fields'].items():
            if not fields.get(k) and k not in ('cap','unit'):
                fields[k]=v
        if not fields.get('cap') and 'cap' in result['fields'] and fields.get('unit','') in ('',result['fields']['unit']):
            fields.update(cap=result['fields']['cap'],unit=result['fields']['unit'])
        g.c.execute('UPDATE scans SET fields=?,rev=rev+1 WHERE token=?',(jsonstr(fields),token))
    else:
        token=secrets.token_hex(16)
        g.c.execute('INSERT INTO scans(token,owner,created,fields) VALUES(?,?,?,?)',
                    (token,g.owner,now(),jsonstr(result['fields'])))
    g.c.execute('INSERT INTO photos VALUES(?,?,?,?,?,?,?)',
                (secrets.token_hex(16),token,digest,file.filename[:120],mime,data,jsonstr({'ocr':result})))
    return jsonify(**listing(),selected=token)

@bp.post('/retry')
def retry():
    data=request.json
    token,rev=data.get('token'),data.get('rev','')
    draft(token,rev)
    mode=data.get('mode')
    require(mode=='ocr' or (mode=='vision' and MODEL),'尚未启用本机视觉模型')
    row=g.c.execute('SELECT * FROM photos WHERE draft=? AND token=?',(token,data.get('photo'))).fetchone()
    require(row,'找不到照片')
    g.c.commit()
    im,_=decode(row['content'])
    result=recognize(im,mode)
    reopen()
    draft(token,rev)
    values=json.loads(row['results'])
    values[mode]=result
    g.c.execute('UPDATE photos SET results=? WHERE token=?',(jsonstr(values),row['token']))
    g.c.execute('UPDATE scans SET rev=rev+1 WHERE token=?',(token,))
    return jsonify(listing())

@bp.post('/edit')
def edit():
    data=request.json
    token,op=data.get('token'),data.get('op')
    row=draft(token,data.get('rev',''))
    if op=='discard':
        g.c.execute('DELETE FROM scans WHERE token=?',(token,))
        return jsonify(listing())
    require(op in ('save','confirm'),'操作无效')
    raw=data.get('fields')
    require(isinstance(raw,dict),'请填写草稿')
    values={key:clean(raw.get(key),400) for key in [*FIELDS,*PROPS]}
    seconds=min(86400,max(0,int(data.get('seconds',0))))
    code=None
    if op=='confirm':
        require(data.get('checked') is True,'请对照标签核实后确认')
        b=normalize(values)
        matches=g.c.execute('SELECT id FROM bottles WHERE archived=0 AND (name=? OR (cas<>"" AND cas=?)) LIMIT 1',
                            (b['name'],b['cas'])).fetchone()
        require(not matches or data.get('distinct') is True,'已有同名或同 CAS 试剂，请确认这是另一瓶')
        values.update(name=b['name'],cas=b['cas'])
        for k in ('name','cas'):
            sources=[f'图 {i} · '+r['engine'] for i,p in enumerate(photos(token),1)
                     for r in p['results'].values() if values[k] and r['fields'].get(k)==values[k]]
            values[k+'Ref']=('、'.join(sources)+' · 人工核对' if sources else '人工填写') if values[k] else '待核实'
        code=insert(g.c,g.owner,b,'拍照建账')
        save_properties(g.c,code,values)
    g.c.execute('''UPDATE scans SET fields=?,rev=rev+1,seconds=seconds+?,bottle=?,confirmed=? WHERE token=?''',
                (jsonstr(values),seconds,code,now() if code else None,token))
    return jsonify(**listing(),id=code)
