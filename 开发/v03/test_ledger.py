"""Exercise roles, stale records, rollback and spreadsheet roundtrip with a temporary database."""
from tempfile import TemporaryDirectory
from pathlib import Path
import os, io
from openpyxl import load_workbook

with TemporaryDirectory() as temp:
    os.environ['LAB_FDU_DATA']=temp
    from server import app
    app.testing=True
    a,b,c=[app.test_client() for _ in range(3)]
    def post(who,url,code=200,**data):
        r=who.post('/api/'+url,headers={'X-Lab':'2'},json=data)
        assert r.status_code==code,(r.status_code,r.json)
        return r.json
    def rows():
        return a.get('/api/state').json['bottles']
    def preview(wb):
        src=io.BytesIO()
        wb.save(src)
        src.seek(0)
        res=a.post('/api/preview',headers={'X-Lab':'2'},data={'file':(src,'test.xlsx')})
        assert res.status_code==200,res.json
        return res.json
    post(a,'auth',op='setup',name='owner',password='test-password')
    post(b,'auth',400,op='setup',name='second',password='test-password')
    for client,key in [(b,'x'),(c,'y')]:
        post(a,'users',name=key,password='test-password',role='member')
        post(client,'auth',op='login',name=key,password='test-password')
    record=dict(name='盐',room='一室',cabinet='A01',floor=1,unit='g',cap=200,amount=130)
    post(b,'bottle',403,op='new',**record)
    first=post(a,'bottle',op='new',**record)['id']
    record['room']='二室'
    second=post(a,'bottle',op='new',**record)['id']
    assert first!=second and rows()[0]['cab']!=rows()[1]['cab']
    post(b,'bottle',op='borrow',id=first,version=1)
    post(c,'bottle',400,op='return',id=first,amount=110,version=2)
    post(b,'bottle',op='return',id=first,amount=110,version=2)
    post(b,'bottle',400,op='use',id=first,amount=20,version=2)
    post(b,'bottle',op='use',id=first,amount=110,version=3)
    assert rows()[1]['amount']==0
    post(a,'users',op='toggle',name='x')
    assert b.get('/api/export').status_code==401
    wb=load_workbook(io.BytesIO(a.get('/api/export?kind=inventory').data))
    assert all(r['duplicate'] for r in preview(wb)['rows'])
    ws=wb.active
    ws['A2']='new1'
    ws['A3']='new2'
    ready=preview(wb)
    post(a,'bottle',op='new',id='new2',**record)
    post(a,'import',409,token=ready['token'])
    assert len(rows())==3 and 'NEW1' not in [r['id'] for r in rows()]
    print('PASS separate rooms, roles, stale changes, zero amount, disable account, roundtrip, atomic conflict rollback')
