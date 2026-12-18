"""Single-lab SQLite ledger. All writes run in the caller's transaction."""
import json, re, time
from datetime import date
from decimal import Decimal

SCHEMA = """
CREATE TABLE IF NOT EXISTS accounts(
 name TEXT PRIMARY KEY COLLATE NOCASE, secret TEXT NOT NULL, role TEXT NOT NULL
 CHECK(role IN ('admin','member','viewer')), active INTEGER NOT NULL DEFAULT 1);
CREATE TABLE IF NOT EXISTS cabinets(
 room TEXT NOT NULL, cabinet TEXT NOT NULL, levels INTEGER NOT NULL CHECK(levels BETWEEN 1 AND 30),
 PRIMARY KEY(room,cabinet));
CREATE TABLE IF NOT EXISTS bottles(
 seq INTEGER PRIMARY KEY AUTOINCREMENT, id TEXT UNIQUE COLLATE NOCASE, name TEXT NOT NULL,
 en TEXT, cas TEXT, formula TEXT, grade TEXT, brand TEXT, batch TEXT, exp TEXT, note TEXT,
 cap INTEGER NOT NULL CHECK(cap>0), amount INTEGER CHECK(amount>=0 AND amount<=cap),
 unit TEXT NOT NULL, room TEXT NOT NULL,cabinet TEXT NOT NULL, floor INTEGER NOT NULL,
 borrower TEXT REFERENCES accounts(name), borrowed INTEGER, archived INTEGER NOT NULL DEFAULT 0,
 version INTEGER NOT NULL DEFAULT 1, source TEXT, fingerprint TEXT UNIQUE,
 FOREIGN KEY(room,cabinet) REFERENCES cabinets(room,cabinet));
CREATE TABLE IF NOT EXISTS events(
 seq INTEGER PRIMARY KEY, id TEXT NOT NULL REFERENCES bottles(id), act TEXT, actor TEXT, t INTEGER, note TEXT,
 previous TEXT, current TEXT);
CREATE TABLE IF NOT EXISTS previews(
 token TEXT PRIMARY KEY, owner TEXT REFERENCES accounts(name), created INTEGER, content TEXT);
"""
FIELDS = dict(id='瓶号', name='试剂名称', en='英文名', cas='CAS号', formula='分子式', grade='纯度', brand='厂家',
              batch='批号', cap='规格', amount='余量', unit='单位', room='房间', cabinet='柜号', floor='层位', exp='有效期', note='备注')
UNITS = ('mg','g','kg','μL','mL','L')
SCALE = 1000000

def now():
    return time.time_ns()//1000000

def require(cond, message):
    if not cond:
        raise ValueError(message)

def clean(val, limit=80):
    val = str(val if val is not None else '').strip()
    require(len(val)<=limit and not re.search(r'[\x00-\x08\x0b-\x1f]',val),'内容过长或包含控制字符')
    return val

def position(data, level='floor'):
    room=clean(data.get('room'),24)
    cabinet=clean(data.get('cabinet'),24)
    require(room and cabinet and all(re.fullmatch(r'[\w .()（）\-]+',s) for s in [room,cabinet]),'房间、柜号必填，请使用文字、数字、空格、点、括号或短横线')
    n=clean(data.get(level))
    require(n.isdecimal() and 1<=int(n)<=30,'层位或层数须为 1–30 的整数')
    return room,cabinet,int(n)

def scaled(value, nullable=False):
    text=clean(value)
    if nullable and text in ('','待核实','未知','—'):
        return None
    if re.fullmatch(r'\d+(?:\.\d+)?[eE]-\d{1,2}',text):
        text=format(Decimal(text),'f')
    require(re.fullmatch(r'\d{1,10}(?:\.\d{1,6})?',text) is not None,'预期非负数字，最多六位小数')
    n=int(Decimal(text)*SCALE)
    require(n<=10**15,'数量过大')
    return n

def valid_cas(cas):
    return re.fullmatch(r'\d{2,7}-\d{2}-\d',cas) and sum(i*int(v) for i,v in enumerate(cas.replace('-','')[-2::-1],1))%10==int(cas[-1])

def normalize(raw):
    item={k:clean(raw.get(k),400 if k=='note' else 100) for k in FIELDS}
    require(item['name'],'缺少试剂名称')
    item['id']=item['id'].upper()
    require(not item['id'] or re.fullmatch(r'[\w][\w.\-]{0,39}',item['id']),'瓶号限 40 位字母、汉字、数字、点、下划线、短横线')
    cas=item['cas']
    if cas:
        require(valid_cas(cas),'CAS 号格式或校验位错误')
    for key in ['cap','amount']:
        try:
            item[key]=scaled(item[key], key=='amount')
        except ValueError as e:
            raise ValueError(FIELDS[key]+'无效，'+str(e))
    require(item['cap']>0,'规格须大于 0')
    require((item['amount'] or 0)<=item['cap'],'余量超过标称规格')
    unit=item['unit'].lower().replace('u','μ')
    item['unit']=next((u for u in UNITS if u.lower()==unit),None)
    require(item['unit'],'单位须为 mg、g、kg、μL、mL 或 L')
    item['room'],item['cabinet'],item['floor']=position(item)
    if item['exp']:
        try:
            item['exp']=date.fromisoformat(item['exp']).isoformat()
        except ValueError:
            raise ValueError('有效期应为 YYYY-MM-DD')
    return item

def get(conn,code):
    b=conn.execute("SELECT * FROM bottles WHERE id=?",(code,)).fetchone()
    require(b is not None,'未找到这瓶试剂')
    return dict(b)

def present(b):
    b=dict(b)
    for k in ('cap','amount'):
        if b[k] is not None:
            b[k]=b[k]/SCALE
    b.pop('fingerprint',None)
    b['cab']=b['room']+' / '+b['cabinet']
    b['style']=(b['seq']-1)%24
    b['loan']={'by':b['borrower'],'at':b['borrowed']} if b['borrower'] else None
    return b

def record(conn,user,code,action,note,old=None):
    conn.execute("INSERT INTO events(id,act,actor,t,note,previous,current) VALUES(?,?,?,?,?,?,?)",
                 (code,action,user,now(),note,json.dumps(old,ensure_ascii=False),
                  json.dumps(get(conn,code),ensure_ascii=False)))

def ensure_cabinet(conn,b):
    conn.execute("""INSERT INTO cabinets VALUES(?,?,?)
                    ON CONFLICT(room,cabinet) DO UPDATE SET levels=max(levels,excluded.levels)""",
                 (b['room'],b['cabinet'],b['floor']))

def insert(conn,user,b,source='手工登记',fingerprint=None):
    ensure_cabinet(conn,b)
    code=b['id'] or None
    cols=','.join(FIELDS)
    marks=','.join('?' for _ in FIELDS)
    seq=conn.execute(f"INSERT INTO bottles({cols},source,fingerprint) VALUES({marks},?,?)",
        [code if k=='id' else b[k] for k in FIELDS]+[source,fingerprint]).lastrowid
    if not code:
        n=seq
        while conn.execute("SELECT 1 FROM bottles WHERE id=?",(f'FDU-{n:04d}',)).fetchone():
            n+=1
        code=f'FDU-{n:04d}'
        conn.execute('UPDATE bottles SET id=? WHERE seq=?',(code,seq))
    record(conn,user,code,'入库',source)
    return code

def update(conn,user,admin,data,extra_note=''):
    code=data.get('id')
    old=get(conn,code)
    require(old['version']==data.get('version'),'该瓶记录已更新，请刷新台账后重试')
    op=data.get('op')
    require(not old['archived'] or op=='restore','此瓶已归档')
    require(not old['borrower'] or op=='return','此瓶已借出，需先归还')
    ceiling=old['amount'] if old['amount'] is not None else old['cap']
    delta={}
    note=''
    if op=='use':
        n=scaled(data.get('amount'))
        require(old['amount'] is not None and 0<n<=ceiling,'用量必须大于 0 且不超过已核实余量')
        delta['amount']=ceiling-n
        action='取用'
        note=f"使用 {Decimal(n)/SCALE} {old['unit']}"
    elif op=='borrow':
        require(old['amount']!=0,'已用尽，不能借出')
        delta.update(borrower=user,borrowed=now())
        action='借出'
        note='整瓶借出'
    elif op=='return':
        require(old['borrower'] and (admin or user==old['borrower']),'只能归还本人借出的瓶子')
        amount=scaled(data.get('amount')) if not data.get('unknown') else None
        require(amount is None or amount<=ceiling,'余量超过借出前数量')
        delta.update(borrower=None,borrowed=None,amount=amount)
        action='归还'
        note='原借用人 '+old['borrower']
    elif op=='edit':
        require(admin,'仅管理员可编辑')
        delta=normalize(data)
        delta.pop('id')
        action='编辑'
        def display(k,value):
            if value is None or value=='':
                return '未填'
            return str(Decimal(value)/SCALE) if k in ('amount','cap') else str(value)
        note='、'.join(f"{FIELDS[k]} {display(k,old[k])} → {display(k,v)}" for k,v in delta.items() if v!=old[k])
        note='、'.join(filter(None,[note,extra_note]))
        require(note,'没有修改任何字段')
    elif op=='reconcile':
        require(admin and old['amount'] is None,'请管理员核对当前状态')
        delta['amount']=scaled(data.get('amount'))
        require(delta['amount']<=old['cap'],'超过标称规格')
        action='核实'
    elif op in ('archive','restore'):
        require(admin and old['archived']==(op=='restore'),'请管理员核对归档状态')
        delta['archived']=int(op=='archive')
        action='归档' if op=='archive' else '恢复'
        note=clean(data.get('reason'))
        require(note,'请填写原因')
    else:
        raise ValueError('无此操作')
    if 'amount' in delta and op!='edit':
        amt=delta['amount']
        note=(note+' · ' if note else '')+('余量待核实' if amt is None else f"剩余 {Decimal(amt)/SCALE} {old['unit']}")
    if op=='edit':
        ensure_cabinet(conn,delta)
    changes=','.join(f'{k}=?' for k in delta)
    conn.execute(f'UPDATE bottles SET {changes},version=version+1 WHERE id=?',list(delta.values())+[code])
    record(conn,user,old['id'],action,note,old)
