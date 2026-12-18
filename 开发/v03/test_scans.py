"""Isolation, stale revisions, OCR fallback and data-integrity tests."""
from io import BytesIO
from tempfile import TemporaryDirectory
from unittest.mock import patch, MagicMock
import os, json
from PIL import Image

with TemporaryDirectory() as folder:
    os.environ['LAB_FDU_DATA']=folder
    from server import app
    from recognition import parse_label,vision
    app.testing=True
    a,b,c=[app.test_client() for _ in range(3)]
    def call(client,path,status=200,**body):
        r=client.post('/api/'+path,headers={'X-Lab':'2'},json=body)
        assert r.status_code==status,(r.status_code,r.json)
        return r.json
    call(a,'auth',op='setup',name='admin',password='only-test')
    for name,role,client in [('other','admin',b),('student','member',c)]:
        call(a,'users',name=name,password='only-test',role=role)
        call(client,'auth',name=name,password='only-test')
    def upload(content):
        return a.post('/api/scan/upload',headers={'X-Lab':'2'},data={'file':(BytesIO(content),'label.png')})
    assert upload(b'not a valid photo').status_code==400
    im=Image.new('RGB',(260,130),'white')
    raw=BytesIO()
    im.save(raw,'PNG')
    with patch('recognition.local',side_effect=RuntimeError):
        item=upload(raw.getvalue()).json['items'][0]
    photo=item['photos'][0]
    assert photo['results']['ocr']['warnings'] and not item['fields']
    path='/api/scan/image/'+photo['token']
    assert a.get(path).data==raw.getvalue()
    assert app.test_client().get(path).status_code==401
    assert b.get(path).status_code==404 and not b.get('/api/scan').json['items']
    assert c.get(path).status_code==403
    fields=dict(name="测试标签",cap=10,unit="g",room='1',cabinet='A',floor='1')
    payload=dict(fields=fields,token=item['token'],rev=1,op='confirm',checked=True)
    call(b,'scan/edit',400,**payload)
    call(a,'scan/edit',400,**dict(payload,checked=False))
    call(a,'scan/edit',400,**dict(payload,fields=dict(fields,redox='无资料')))
    assert not a.get('/api/state').json['bottles']
    call(a,'scan/edit',**dict(payload,op='save'))
    call(a,'scan/edit',400,**payload)
    result=call(a,'scan/edit',**dict(payload,rev=2))
    call(a,'scan/edit',400,**dict(payload,rev=2))
    assert len(a.get('/api/state').json['bottles'])==1
    assert c.get(path).status_code==403
    assert not parse_label(['CAS 7647-14-6','15 mg/mL'])[0].get('cas')
    assert not parse_label(['15 mg/mL'])[0].get('cap')
    assert parse_label(['浓度：5%','250 mL'])[0]['concentration']=='5%'
    conn=MagicMock()
    response=conn.getresponse.return_value
    response.status=200
    response.read.return_value=json.dumps({'message':{'content':json.dumps({'lines':['品名：测试','10 g']})}})
    with patch('recognition.MODEL','local-test'), patch('http.client.HTTPConnection',return_value=conn):
        assert vision(im)['fields']['cap']=='10'
    print('PASS image validation, private drafts, offline fallback, rollback, stale edits, duplicate confirmation, mocked local vision response')
