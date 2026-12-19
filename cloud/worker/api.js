import {relay} from './llm.js'
import {check,clean,position,normalize,props,adjust} from './ledger.js'
import {scan} from './scan.js'
const json=JSON.stringify, enc=new TextEncoder()
const uid=()=>crypto.randomUUID().replaceAll('-','')
const hex=b=>Array.from(new Uint8Array(b),n=>n.toString(16).padStart(2,'0')).join('')
const digest=async v=>hex(await crypto.subtle.digest('SHA-256',typeof v==='string'?enc.encode(v):v))
async function password(p,salt){
 check(typeof p==='string'&&p.length>=8&&p.length<=128,'密码需为 8–128 位')
 const key=await crypto.subtle.importKey('raw',enc.encode(p),'PBKDF2',false,['deriveBits'])
 return hex(await crypto.subtle.deriveBits({name:'PBKDF2',hash:'SHA-256',iterations:100000,salt:enc.encode(salt)},key,256))
}
async function account(d){
 const name=clean(d.name,24),role=d.role,salt=uid()
 check(name&&['admin','member','viewer'].includes(role),'请核对账户信息')
 return {name,role,salt,active:1,hash:await password(d.password,salt)}
}
function store(db){
 const q=(sql,...args)=>db.prepare(sql).bind(...args)
 const get=async k=>JSON.parse(await q('SELECT body FROM records WHERE id=?',k).first('body')||'null')
 const list=async prefix=>(await q('SELECT body FROM records WHERE id>=? AND id<? ORDER BY rowid DESC',prefix+':',prefix+';').all()).results.map(x=>JSON.parse(x.body))
 const insert=(k,v)=>q('INSERT INTO records(id,body) VALUES(?,?)',k,json(v))
 const set=(k,v)=>q('UPDATE records SET body=?,rev=rev+1 WHERE id=?',json(v),k)
 const drop=k=>q('DELETE FROM records WHERE id=?',k)
 const lock=k=>q('INSERT INTO locks(id) VALUES(?)',k)
 const write=async stmts=>{try{await db.batch(stmts)}catch(e){
 if(/constraint|unique/i.test(e.message))check(false,'重复提交或已被其他成员更新，请刷新后核对',409)
 throw e}}
 return {q,get,list,insert,set,drop,write,lock}
}
const reply=(data,headers={})=>Response.json(data,{headers})
const userKey=name=>'u:'+name.toLowerCase()
async function handle(req,env){
 const url=new URL(req.url),path=url.pathname.slice(5),post=req.method==='POST'
 check(post||req.method==='GET','方法无效',405)
 check(!post||(req.headers.get('X-Lab')==='2'&&req.headers.get('Origin')===url.origin),'来源无效',403)
 const s=store(env.DB),{q,get,list,insert,set,write,drop,lock}=s
 const token=req.headers.get('Cookie')?.match(/(?:^|;\s*)lab_session=([a-f0-9]{32})(?:;|$)/)?.[1]
 const sk='s:'+await digest(token||'')
 const session=token&&await get(sk)
 const u=session?.expires>Date.now()&&await get(session.user)
 const logged=u&&u.active&&session.salt===u.salt
 const cookie=(v,ttl)=>({'Set-Cookie':'lab_session='+v+'; Path=/; Max-Age='+ttl+'; HttpOnly; SameSite=Lax'+(url.protocol==='https:'?'; Secure':'')})
 if(path==='auth'&&post){
  check(+req.headers.get('Content-Length')<=8192)
  const d=await req.json()
  if(d.op==='logout'){if(token)await drop(sk).run();return reply({},cookie('',0))}
  const slot=Math.floor(Date.now()/600000)
  const rate=slot+':'+await digest(req.headers.get('CF-Connecting-IP')||'local')
  const count=await q('INSERT INTO limits(id,n) VALUES(?,1) ON CONFLICT(id) DO UPDATE SET n=n+1 RETURNING n',rate).first('n')
  check(count<=30,'尝试次数过多，稍后重试',429)
  const k=userKey(clean(d.name,24)),ops=[]
  let a
  if(d.op==='setup'){
   check(!await get('owner')&&env.SETUP_SHA256&&await digest(clean(d.code))===env.SETUP_SHA256,'设置码无效或管理员已创建',403)
   a=await account({...d,role:'admin'})
   ops.push(insert('owner',true),insert(k,a))
  }else{
   a=await get(k)
   const hash=await password(d.password,a?.salt||uid())
   check(a?.active&&a.hash===hash,'账号或密码有误，或已被停用')
  }
  const raw=uid()
  ops.push(insert('s:'+await digest(raw),{user:k,salt:a.salt,expires:Date.now()+28800000}),
   q("DELETE FROM records WHERE id LIKE 's:%' AND json_extract(body,'$.expires')<?",Date.now()),
   q('DELETE FROM limits WHERE id<?',String(slot-1)))
  await write(ops)
  return reply({ok:true},cookie(raw,28800))
 }
 if(!logged&&path==='state'&&!post)return reply({setup:!await get('owner')})
 check(logged,'请重新登录',401)
 const admin=u.role==='admin',allow=()=>check(admin,'仅管理员可操作',403)
 const all=()=>list('b')
 if(path==='state'&&!post){
  const bottles=await all(),locations=await list('c'),events=await list('e'),extra={}
  for(const b of bottles){
   const loc=locations.find(c=>c.room===b.room&&c.cabinet===b.cabinet)
   if(loc)loc.levels=Math.max(loc.levels,b.floor)
   else locations.push({room:b.room,cabinet:b.cabinet,levels:b.floor})
   extra[b.id]={...b.meta,...Object.fromEntries(props.map(k=>[k,b[k]]))}
  }
  const accounts=admin?(await list('u')).map(({name,role,active})=>({name,role,active})):[]
  return reply({user:{name:u.name,role:u.role},bottles,locations,events,accounts,extra})
 }
 function event(b,act,note){return {id:b.id,act,note,by:u.name,t:Date.now()}}
 function create(d,source,meta={}){
  const b=normalize(d)
  b.id||='FDU-'+uid().slice(0,10).toUpperCase()
  Object.assign(b,{version:1,archived:false,loan:null,source,meta,style:Math.floor(Math.random()*24)})
  return {b,ops:[insert('b:'+b.id,b),insert('e:'+uid(),event(b,'入库',source))]}
 }
 if(path==='llm'&&post)return reply(await relay(s,u,req))
 if(path.startsWith('scan')){
  allow()
  return replyOrResponse(await scan({s,req,path,env,uid,digest,post,create,u,all}))
 }
 check(post&&Number(req.headers.get('Content-Length'))<=2000000)
 const d=await req.json()
 if(path==='users'){
  if(d.op==='password'){
   check(await password(d.old,u.salt)===u.hash,'原密码错误')
   const a=await account({...u,password:d.password})
   await write([set(session.user,a),set(sk,{...session,salt:a.salt})])
  }else{
   allow()
   if(d.op==='toggle'){
    const k=userKey(clean(d.name)),a=await get(k)
    check(a&&k!==session.user)
    a.active=1-a.active
    await write([set(k,a),q("DELETE FROM records WHERE id LIKE 's:%' AND json_extract(body,'$.user')=?",k)])
   }else{const a=await account(d);await write([insert(userKey(a.name),a)])}
  }
  return reply({})
 }
 if(path==='cabinets'){
  allow()
  const {room,cabinet,cab,floor}=position({...d,floor:d.levels})
  const k='c:'+cab,prev=await get(k)
  check(!prev||prev.levels<floor,'已有此柜，请增加总层数')
  await write([lock(k+':'+(prev?.levels||0)),(prev?set:insert)(k,{room,cabinet,levels:floor})])
  return reply({})
 }
 if(path==='bottle'){
  if(d.op==='new'){
   allow()
   const fromLabel=d.origin==='ai-label'
   if(fromLabel)check(d.owner===u.name,'登录账号已变化，请重新整理标签',403)
   const {b,ops}=create(d,fromLabel?'AI 标签整理 · 人工确认':'手工登记')
   if(fromLabel&&d.distinct!=='yes'){
    const matches=(await all()).some(x=>!x.archived&&(x.name===b.name||(b.cas&&x.cas===b.cas)))
    check(!matches,'台账中已有同名或同 CAS 试剂，请核对后确认是另一瓶。若未显示确认框，请刷新台账。',409)
   }
   await write(ops)
   return reply({id:b.id})
  }
  const k='b:'+clean(d.id),b=await get(k)
  check(b,'未找到该瓶')
  const guard=lock(k+':'+b.version)
  const {act,note}=adjust(b,d,u)
  await write([guard,set(k,b),insert('e:'+uid(),event(b,act,note))])
  return reply({})
 }
 allow()
 if(path==='preview'){
  check(Array.isArray(d.rows)&&d.rows.length>0&&d.rows.length<=2000,'请提交 1–2000 行数据')
  const existing=await all(),ids=new Set(existing.map(b=>b.id)),seen=new Set(existing.map(b=>b.meta.fingerprint)),times=new Map()
  const rows=[]
  for(const {row,raw} of d.rows){
   const r={row:Number(row),raw}
   try{
    check(!raw.invalid,'请检查公式、单位、瓶数或借出状态')
    const b=normalize(raw)
    if(!b.id){
     const key=await digest(json(b))
     times.set(key,(times.get(key)||0)+1)
     r.fingerprint=key+':'+times.get(key)
     r.duplicate=seen.has(r.fingerprint)
    }else{r.duplicate=ids.has(b.id);ids.add(b.id)}
    if(r.duplicate)r.error='重复记录'
   }catch(e){r.error=e.message}
   rows.push(r)
  }
  const token=uid()
  const doc={token,rows,expires:Date.now()+3600000}
  check(enc.encode(json(doc)).length<1900000,'数据过大，请分批导入')
  await q('INSERT OR REPLACE INTO records(id,body) VALUES(?,?)','p:'+u.name,json(doc)).run()
  return reply(doc)
 }
 if(path==='import'){
  const key='p:'+u.name,doc=await get(key)
  check(doc&&doc.token===d.token&&doc.expires>Date.now(),'预览已失效，请重新导入')
  const ops=[lock('import:'+doc.token),q("DELETE FROM records WHERE id=? AND json_extract(body,'$.token')=?",key,d.token)]
  const entries=[]
  let count=0
  if(!d.cancel)for(const r of doc.rows.filter(x=>!x.error)){
   const {b}=create(r.raw,'Excel 导入',{fingerprint:r.fingerprint})
   entries.push(['b:'+b.id,b],['e:'+uid(),event(b,'入库','Excel 导入')])
   if(r.fingerprint)entries.push(['f:'+r.fingerprint,true])
   count++
  }
  for(let n=0;n<entries.length;n+=200)ops.push(q("INSERT INTO records(id,body) SELECT json_extract(value,'$[0]'),json_extract(value,'$[1]') FROM json_each(?)",json(entries.slice(n,n+200))))
  await write(ops)
  return reply({count})
 }
 check(false,'不存在的操作',404)
}
const replyOrResponse=x=>x instanceof Response?x:reply(x)
export async function route(req,env){
 let res
 try{res=await handle(req,env)}
 catch(e){
  if(!e.status)console.warn('Request failed',e.name)
  res=Response.json({error:e.status?e.message:'云端处理失败，请刷新后重试'},{status:e.status||500})
 }
 res.headers.set('Cache-Control','private,no-store')
 res.headers.set('X-Content-Type-Options','nosniff')
 return res
}
