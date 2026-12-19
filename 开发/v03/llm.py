"""Stateless personal API relay for the loopback-only Windows app."""
import http.client
import json
import re

SERVICES = {
    'cfff': ('console.cfff.fudan.edu.cn', '/token/v1', ('deepseek-v4-flash','glm-5.3-flash','qwen3.8-27b')),
    'deepseek': ('api.deepseek.com', '', ('deepseek-flash','deepseek-v4-pro')),
    'qwen': ('dashscope.aliyuncs.com', '/compatible-mode/v1', ('qwen3-vl-plus','qwen3-vl-flash')),
}

def invoke(data):
    provider, key, body = data.get('provider'), data.get('key'), data.get('body')
    if (not isinstance(provider,str) or provider not in SERVICES or not isinstance(key,str)
            or not re.fullmatch(r'[!-~]{12,512}',key) or data.get('confirmed') is not True or not isinstance(body,dict)):
        raise ValueError('请核对服务商和个人密钥')
    host, path, models = SERVICES[provider]
    messages = body.get('messages')
    if (body.get('model') not in models or body.get('max_tokens') not in (96,700)
            or not isinstance(messages,list) or len(messages)!=1 or not isinstance(messages[0],dict)):
        raise ValueError('模型参数无效')
    content = messages[0].get('content')
    if isinstance(content,list) and provider=='qwen':
        try:
            url = content[1]['image_url']['url']
            prompt = content[0]['text']
            if (not re.fullmatch(r'data:image/jpeg;base64,/9j/[A-Za-z0-9+/]+=*',url)
                    or not isinstance(prompt,str) or len(prompt)>1500):
                raise ValueError
        except (IndexError,KeyError,TypeError,ValueError):
            raise ValueError('图片无效') from None
        content = [{'type':'text','text':prompt},{'type':'image_url','image_url':{'url':url}}]
    elif not isinstance(content,str) or len(content)>7500:
        raise ValueError('请检查标签文字')
    payload = dict(model=body['model'],messages=[dict(role='user',content=content)],
                   max_tokens=body['max_tokens'],stream=False)
    if provider=='cfff':
        payload['chat_template_kwargs'] = {'enable_thinking':False}
    elif provider=='deepseek':
        payload.update(thinking={'type':'disabled'},response_format={'type':'json_object'})
    else:
        payload['enable_thinking'] = False
    connection = http.client.HTTPSConnection(host,timeout=35)
    try:
        connection.request('POST',path+'/chat/completions',json.dumps(payload).encode(),
                           {'Authorization':'Bearer '+key,'Content-Type':'application/json'})
        response = connection.getresponse()
        if response.status!=200:
            raise ValueError({401:'密钥验证失败',403:'请核对服务权限',429:'服务商额度或频率受限'}
                             .get(response.status,'模型服务不可用，请检查接口与模型'))
        result = json.loads(response.read(65537))['choices'][0]['message']['content']
        if not isinstance(result,str) or len(result)>16000 or key in result:
            raise ValueError('模型结果无效')
        return result
    except (http.client.HTTPException,OSError,KeyError,IndexError,TypeError,UnicodeError,json.JSONDecodeError):
        raise ValueError('无法连接模型，请检查网络和 HTTPS。复旦 CFFF 需要校园网访问权限。') from None
    finally:
        connection.close()
