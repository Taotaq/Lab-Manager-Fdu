const scripts={}
function loadLib(name){
 return scripts[name]??=new Promise((ok,fail)=>{
  const s=document.createElement('script')
  s.src='/ui/'+name+'.min.js'
  s.onload=ok
  s.onerror=()=>{delete scripts[name];fail(new Error('组件加载失败，请检查网络'))}
  document.head.append(s)
 })
}
const columns={id:'瓶号',name:'试剂名称',en:'英文名',cas:'CAS号',formula:'分子式',grade:'纯度',brand:'厂家',batch:'批号',cap:'规格',amount:'余量',unit:'单位',room:'房间',cabinet:'柜号',floor:'层位',exp:'有效期',note:'备注',concentration:'浓度',acid:'酸碱性',acidRef:'酸碱性来源',redox:'氧化还原性',redoxRef:'氧化还原性来源',hazard:'危险性分类',hazardRef:'危险性来源'}
async function exportBook(kind){
 await loadLib('exceljs')
 const book=new ExcelJS.Workbook()
 const ws=book.addWorksheet(({errors:'问题行',template:'导入模板',inventory:'库存台账',events:'流水'})[kind],{views:[{state:'frozen',ySplit:1}]})
 const keys=Object.keys(columns)
 const row=b=>keys.map(k=>b[k]??(k==='amount'?'待核实':''))
 if(kind==='template')ws.addRow(Object.values(columns))
 else if(kind==='errors'){
  ws.addRow([...Object.values(columns),'原行号','错误原因'])
  for(const r of preview.rows.filter(x=>x.error))ws.addRow([...row(r.raw),r.row,r.error])
 }else{
  if(!await refresh())return
  const matches=b=>(!state.reportCab||state.reportCab===b.cab)&&(!state.reportFloor||state.reportFloor==b.floor)
  if(kind==='inventory'){
   ws.addRow([...Object.values(columns),'状态','借用人','来源','名称来源','CAS 来源'])
   for(const b of db.bottles.filter(matches))ws.addRow([...row(b),b.loan?'借出中':'在柜',b.loan?.by||'',b.source,...['name','cas'].map(k=>b.meta?.[k+'Ref']?(b.meta[k==='name'?'originalName':'originalCas']===b[k]?b.meta[k+'Ref']:'人工更新'):b.source)])
  }else{
   ws.addRow(['操作时间','瓶号','名称','操作','经办人','说明'])
   for(const e of db.events)if(get(e.id)&&matches(get(e.id)))ws.addRow([timeText(e.t),e.id,get(e.id).name,e.act,e.by,e.note])
  }
 }
 ws.columns.forEach(c=>c.width=21)
 ws.getRow(1).eachCell(c=>{c.font={bold:true,color:{argb:'FFFFFFFF'}};c.fill={type:'pattern',pattern:'solid',fgColor:{argb:'FF123677'}}})
 const a=document.createElement('a')
 a.href=URL.createObjectURL(new Blob([await book.xlsx.writeBuffer()]))
 a.download='Lab Manager Fdu-'+ws.name+'.xlsx';a.click()
 setTimeout(()=>URL.revokeObjectURL(a.href),30000)
}
async function readBook(file){
 if(!/\.xlsx$/i.test(file.name)||file.size>5*1024**2)throw Error('请选择 5 MB 以内的 .xlsx 文件')
 await loadLib('exceljs')
 const book=new ExcelJS.Workbook()
 await book.xlsx.load(await file.arrayBuffer())
 const ws=book.worksheets[0],rows=[]
 if(!ws||ws.rowCount>2001||ws.columnCount>60)throw Error('请检查表格，最多 2000 行、60 列')
 const alias={...Object.fromEntries(Object.entries(columns).map(([k,v])=>[v,k])),名称:'name',中文名:'name',CAS:'cas',品牌:'brand',实际余量:'amount',状态:'status',借用人:'borrower',瓶数:'count',数量:'count'}
 const keys=ws.getRow(1).values.map(v=>alias[String(v).replace(/[\s*＊]/g,'')])
 if(!['name','cap','unit','room','cabinet','floor'].every(k=>keys.includes(k)))throw Error('表头缺少必填列，请参考模板')
 ws.eachRow((r,row)=>{
  if(row===1)return
  const raw={}
  r.eachCell((c,i)=>{
   if(c.formula||c.type===ExcelJS.ValueType.Error)raw.invalid=true
   if(typeof keys[i]==='string')raw[keys[i]]=c.value instanceof Date?c.value.toISOString().slice(0,10):c.text.trim()
  })
  if(raw.borrower||['借出中','已归档'].includes(raw.status)||raw.count&&raw.count!=='1')raw.invalid=true
  rows.push({row,raw})
 })
 return {rows}
}
function parseText(text){
 const lines=text.normalize('NFKC').split('\n').map(x=>x.trim().replace(/([\u4e00-\u9fff])\s+(?=[\u4e00-\u9fff])/g,'$1')).filter(Boolean)
 const fields={},s=lines.join('\n')
 const cas=[...new Set(s.match(/\b\d{2,7}[-‐]\d\d[-‐]\d\b/g))]
 if(cas.length===1)fields.cas=cas[0].replaceAll('‐','-')
 const sizes=[...s.matchAll(/(?<![\d./])(\d+(?:\.\d+)?)\s*(mg|kg|g|[μum]l|l)(?![a-z]|\s*\/)/gi)]
 if(sizes.length===1){fields.cap=sizes[0][1];fields.unit=({mg:'mg',kg:'kg',g:'g',ml:'mL',l:'L',ul:'μL','μl':'μL'})[sizes[0][2].toLowerCase()]}
 function extract(k,re){const m=s.match(re);if(m)fields[k]=m[1].trim().slice(0,90)}
 extract('name',/^(?:品名|试剂名称|中文名|名称)\s*:?\s*([^\n]+)/m)
 extract('en',/^([A-Za-z][A-Za-z -]{3,60})$/m)
 extract('brand',/^(.{2,40}有限公司)/m)
 extract('batch',/(?:批号|LOT|Batch)\s*:?\s*([\w-]+)/i)
 extract('grade',/(分析纯|优级纯|化学纯|色谱纯|\bAR\b|\bHPLC\b)/)
 extract('exp',/(?:有效期至?|EXP)\s*:?\s*(20\d\d-\d\d-\d\d)/i)
 extract('formula',/分子式\s*:?\s*([A-Za-z0-9()]+)/)
 extract('concentration',/浓度\s*:?\s*([^\n]+)/)
 fields.name||=lines.find(l=>/^[\u4e00-\u9fff]{2,18}$/.test(l)&&!/公司|纯|试剂|品名|规格|批号|日期|生产|危险|有效|注意|厂家|警告/.test(l))||fields.en
 return {fields,rows:lines.slice(0,80).map(l=>[l.slice(0,250)])}
}
async function readLabel(file){
 let worker
 try{
  await loadLib('tesseract')
  worker=await Tesseract.createWorker(['chi_sim','eng'],1,{workerBlobURL:false,workerPath:location.origin+'/ui/worker.min.js',corePath:location.origin+'/ui/tesseract-core-lstm.wasm.js',langPath:location.origin+'/ui',errorHandler:()=>{}})
  const img=await createImageBitmap(file)
  const factor=Math.min(1,2000/Math.max(img.width,img.height))
  const canvas=document.createElement('canvas')
  canvas.width=Math.round(img.width*factor);canvas.height=Math.round(img.height*factor)
  canvas.getContext('2d').drawImage(img,0,0,canvas.width,canvas.height);img.close()
  const {data}=await worker.recognize(canvas)
  return parseText(data.text)
 }catch{return {fields:{},rows:[]}}
 finally{if(worker)await worker.terminate()}
}
