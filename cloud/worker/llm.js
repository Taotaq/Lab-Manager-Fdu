import {check} from './ledger.js'

export const providers={
  qwen:{title:'通义千问 · 百炼北京',url:'https://dashscope.aliyuncs.com/compatible-mode/v1/chat/completions',
    models:['qwen3-vl-plus','qwen3-vl-flash'],image:true},
  deepseek:{title:'DeepSeek',url:'https://api.deepseek.com/chat/completions',
    models:['deepseek-flash','deepseek-v4-pro'],image:false}
}
// Only commercial endpoints are reachable here. CFFF runs on the user's device.
export async function relay(s,u,req){
  check(+req.headers.get('Content-Length')<=2600000,'请求过大')
  const d=await req.json()
  const p=typeof d?.provider==="string"&&Object.hasOwn(providers,d.provider)&&providers[d.provider]
  check(p&&p.models.includes(d.body?.model)&&d.confirmed===true&&u.name===d.owner,'请重新确认当前账号和服务商',403)
  const secret=d.key
  check(typeof secret==='string'&&/^[!-~]{12,512}$/.test(secret),'请检查密钥格式')
  const {messages,max_tokens}=d.body
  check(Array.isArray(messages)&&messages.length===1&&messages[0]?.role==='user'&&[96,700].includes(max_tokens))
  const content=messages[0].content
  check(typeof content==='string'?content.length<=7500:p.image&&Array.isArray(content)&&content.length===2&&
    content[0]?.type==='text'&&typeof content[0].text==='string'&&content[0].text.length<1500&&content[1]?.type==='image_url'&&
    /^data:image\/jpeg;base64,\/9j\/[a-zA-Z0-9+/]+=*$/.test(content[1].image_url?.url))
  const count=await s.q('INSERT INTO limits(id,n) VALUES(?,1) ON CONFLICT(id) DO UPDATE SET n=n+1 RETURNING n',
    Math.floor(Date.now()/600000)+':llm:'+u.name).first('n')
  check(count<=30,'本账号 10 分钟内调用次数已达上限，请稍后再试',429)
  const body={model:d.body.model,messages:[{role:'user',content}],max_tokens,stream:false,
    ...(d.provider==='deepseek'?{thinking:{type:'disabled'},response_format:{type:'json_object'}}:{enable_thinking:false})}
  // This Worker's compatibility date supports manual redirects. Never forward a Bearer token to a redirect target.
  const signal=AbortSignal.timeout(35000)
  let res,value
  try{
    res=await fetch(p.url,{method:'POST',redirect:'manual',signal,
      headers:{'Content-Type':'application/json',Authorization:'Bearer '+secret},body:JSON.stringify(body)})
  }catch{
    check(!signal.aborted,'模型请求超过 35 秒，请稍后重试',504)
    check(false,'云端未能连接模型服务，请稍后重试',502)
  }
  check(res.status<300||res.status>=400,'模型服务请求跳转，已停止转发以保护密钥',502)
  check(res.ok,({401:'密钥验证失败，请更换密钥',403:'模型访问被拒绝，请检查地域和授权',402:'模型账户余额不足',429:'服务商限流或额度不足',400:'服务商不接受此次请求，请检查模型或图片',404:'当前模型不可用'})[res.status]||'模型服务暂不可用',502)
  try{value=await res.json()}
  catch{
    check(!signal.aborted,'模型响应超过 35 秒，请稍后重试',504)
    check(false,'模型服务响应格式异常，请稍后重试',502)
  }
  const text=value?.choices?.[0]?.message?.content
  check(typeof text==='string'&&text.length<16000&&!text.includes(secret),'模型返回内容无效',502)
  return {text}
}
