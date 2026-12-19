import {test} from 'node:test'
import assert from 'node:assert/strict'
import {relay} from '../worker/llm.js'

test('personal relay never forwards to arbitrary URLs or the campus provider',async t=>{
 const key='test-only-'+crypto.randomUUID()
 const request={owner:'example',provider:'deepseek',key,confirmed:true,
  body:{model:'deepseek-flash',max_tokens:96,messages:[{role:'user',content:'测试'}]}}
 let status=200,reply='{"ok":true}'
 const calls=t.mock.method(globalThis,'fetch',async(url,opts)=>{
  assert.equal(opts.redirect,'manual')
  assert.equal(url,'https://api.deepseek.com/chat/completions')
  assert.equal(opts.headers.Authorization,'Bearer '+key)
  if(status===307)return Response.redirect('https://example.org/other',307)
  if(status===204)return new Response(null,{status})
  if(status===0)throw new Error(key)
  return Response.json({choices:[{message:{content:reply}}]},{status})
 })
 const run=(extra={},n=1)=>relay({q:()=>({first:async()=>n})},{name:'example'},
   new Request('https://example.org/api/llm',{method:'POST',body:JSON.stringify({...request,...extra})}))
 for(const overrides of [{owner:'other'},{key:''},{provider:'cfff'},{provider:'constructor'},
   {provider:'https://example.org'},{confirmed:false},{body:{model:'unknown'}}])
   await assert.rejects(run(overrides))
 await assert.rejects(run({},31))
 assert.equal(calls.mock.callCount(),0)
 assert.deepEqual(await run(),{text:reply})
 reply=key
 await assert.rejects(run(),e=>e.status===502&&!e.message.includes(key))
 status=401
 await assert.rejects(run(),e=>e.status===502&&e.message.includes('密钥验证失败')&&!e.message.includes(key))
 for(const [code,reason] of [[402,'余额不足'],[429,'限流'],[307,'跳转'],[204,'响应格式'],[0,'未能连接']]){
  status=code
  const before=calls.mock.callCount()
  await assert.rejects(run(),e=>e.status===502&&e.message.includes(reason)&&!e.message.includes(key))
  assert.equal(calls.mock.callCount(),before+1)
 }
})
