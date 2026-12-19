import {clean,check} from './ledger.js'
function result(input){
 const keys=['name','en','brand','cas','cap','unit','batch','grade','exp','formula','concentration']
 const fields={}
 for(const k of keys)if(input.fields?.[k])fields[k]=clean(input.fields[k])
 return {fields,engine:'Tesseract',rows:(input.rows||[]).slice(0,80).map(r=>[clean(r[0],300),null]),
 warnings:input.rows?.length?[]:['未读取到文字，可手填或重新拍摄']}
}
export async function scan({s,req,path,env,uid,digest,post,create,u,all}){
 const {get,insert,drop,set,write,list,lock}=s
 const own=d=>d&&d.owner===u.name&&!d.id
 const listing=async()=>({items:(await list('d')).filter(own),model:''})
 if(path==='scan'&&!post)return listing()
 if(path.startsWith('scan/image/')&&!post){
  const key=path.split('/').pop(),ref=await get('i:'+key)
  check(ref,'未找到照片',404)
  const d=await get('d:'+ref.draft)
  check(d&&(own(d)||d.id),'禁止查看',403)
  const file=await env.BUCKET.get(key)
  check(file,'照片未找到',404)
  return new Response(file.body,{headers:{'Content-Type':ref.mime,'Content-Security-Policy':"default-src 'none'; sandbox",'Cross-Origin-Resource-Policy':'same-origin'}})
 }
 if(path.startsWith('scan/evidence/')&&!post){
  const doc=await get('d:'+path.split('/').pop())
  check(doc?.id,'没有入库记录')
  return doc
 }
 check(post&&+req.headers.get('Content-Length')<=13*1024*1024,'文件过大')
 if(path==='scan/upload'){
  const fd=await req.formData(),file=fd.get('file'),parent=fd.get('draft')
  check(file?.size>0&&file.size<=12*1024*1024,'请选择 12 MB 以内的照片')
  const data=await file.arrayBuffer(),bytes=new Uint8Array(data)
  const mime=bytes[0]===255&&bytes[1]===216?'image/jpeg':bytes[0]===137&&bytes[1]===80?'image/png':
    String.fromCharCode(...bytes.slice(8,12))==='WEBP'?'image/webp':''
  check(mime,'图片格式无效')
  const h=await digest(data),ref=await get('h:'+h)
  if(ref)return {...await listing(),duplicate:'已有照片或草稿'}
  const ocr=result(JSON.parse(fd.get('ocr')||'{}'))
  const d=parent?await get('d:'+parent):{token:uid(),photos:[],rev:0,owner:u.name,created:Date.now(),fields:{},seconds:0}
  check(own(d)&&d.photos.length<6&&(!parent||Number(fd.get('rev'))===d.rev),'草稿已更新，或照片已达 6 张')
  const key=uid(),ops=[lock('d:'+d.token+':'+d.rev),insert('i:'+key,{mime,draft:d.token}),insert('h:'+h,d.token)]
  d.photos.push({token:key,name:clean(file.name,255),results:{ocr},digest:h})
  for(const [k,v] of Object.entries(ocr.fields))if(!d.fields[k]&&k!=='cap'&&k!=='unit')d.fields[k]=v
  if(!d.fields.cap&&ocr.fields.cap)Object.assign(d.fields,{cap:ocr.fields.cap,unit:ocr.fields.unit})
  d.rev++
  ops.push((parent?set:insert)('d:'+d.token,d))
  await env.BUCKET.put(key,data)
  await write(ops)
  return {...await listing(),selected:d.token}
 }
 const data=await req.json(),key='d:'+data.token,d=await get(key)
 check(own(d)&&d.rev===data.rev,'草稿已更新或处理，请刷新',409)
 const ops=[lock(key+':'+d.rev)]
 d.rev++
 if(path==='scan/retry'){
  const p=d.photos.find(p=>p.token===data.photo)
  check(p)
  p.results.ocr=result(data.ocr)
 }else if(path==='scan/edit'&&data.op==='discard'){
  for(const p of d.photos)ops.push(drop('i:'+p.token),drop('h:'+p.digest))
  await write([...ops,drop(key)])
  await env.BUCKET.delete(d.photos.map(p=>p.token))
  return listing()
 }else{
  check(path==='scan/edit'&&['confirm','save'].includes(data.op))
  check(JSON.stringify(data.fields).length<=20000)
  d.fields=Object.fromEntries(Object.entries(data.fields).map(([k,v])=>[k,clean(v,400)]))
  d.seconds+=Math.min(86400,Math.max(0,Number(data.seconds)||0))
  if(data.op==='confirm'){
   check(data.checked===true,'请核对实物并确认')
   const f=d.fields
   check(data.distinct===true||!(await all()).some(b=>!b.archived&&(b.name===f.name||(f.cas&&f.cas===b.cas))),'请确认这是另一瓶')
   const source=k=>d.photos.some(p=>p.results.ocr.fields[k]===f[k])?'照片识别 · 人工复核':'人工填写'
   const item=create(f,'拍照建账',{evidence:d.token,nameRef:source('name'),casRef:source('cas'),originalName:f.name,originalCas:f.cas})
   d.id=item.b.id;d.time=Date.now()
   ops.push(...item.ops)
  }
 }
 await write([...ops,set(key,d)])
 return {...await listing(),id:d.id}
}
