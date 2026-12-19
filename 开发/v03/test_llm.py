"""Exercise the personal API with an isolated test ledger and a mock provider."""
import os
import json
import secrets
from tempfile import TemporaryDirectory
from unittest.mock import patch

with TemporaryDirectory() as folder:
    os.environ['LAB_FDU_DATA']=folder
    from server import app
    client=app.test_client()
    origin='https://lab-manager-fdu.auburnmonk4.chatgpt.site'
    key=secrets.token_hex(24)
    data=dict(provider='cfff',owner='owner',key=key,confirmed=True,
              body=dict(model='deepseek-v4-flash',messages=[dict(role='user',content='sample')],max_tokens=96))
    headers={'X-Lab':'2'}
    with patch('llm.http.client.HTTPSConnection') as conn:
        assert client.post('/api/llm',json=data,headers=headers).status_code==401
        assert client.post('/campus',json=data,headers=headers).status_code==403
        assert client.post('/api/auth',json=dict(op='setup',name='owner',password='only-test'),headers=headers).status_code==200
        assert client.post('/api/llm',json=dict(data,owner='other'),headers=headers).status_code==403
        assert not conn.called
        response=conn.return_value.getresponse.return_value
        response.status=200
        response.read.return_value=json.dumps({'choices':[{'message':{'content':'{"ok":true}'}}]}).encode()
        assert client.post('/api/llm',json=data,headers=headers).json['text']=='{"ok":true}'
        conn.assert_called_with('console.cfff.fudan.edu.cn',timeout=35)
        headers['Origin']=origin
        result=client.post('/campus',json=data,headers=headers)
        assert result.headers['Access-Control-Allow-Origin']==origin
        assert result.json['text']=='{"ok":true}'
        assert client.post('/campus',json=dict(data,provider='deepseek'),headers=headers).status_code==403
        response.status=401
        r=client.post('/campus',json=data,headers=headers)
        assert r.status_code==400 and key.encode() not in r.data
        print('PASS personal API and campus bridge')
