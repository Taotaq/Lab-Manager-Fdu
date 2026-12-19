// All model values are suggestions. Final validation and writes use the existing ledger APIs.
const labAssist=(()=>{
 const sessions=new WeakMap()
 const win=document.body.hasAttribute('data-windows')
 const labels={id:'瓶号',name:'试剂名称',en:'英文名',cas:'CAS号',formula:'分子式',grade:'纯度',brand:'厂家',batch:'批号',cap:'规格',amount:'余量',unit:'单位',room:'房间',cabinet:'柜号',floor:'层位',exp:'有效期',note:'备注',concentration:'浓度',acid:'酸碱性',acidRef:'酸碱性来源',redox:'氧化还原性',redoxRef:'氧化还原性来源',hazard:'危险性分类',hazardRef:'危险性来源',location:'组合位置',count:'瓶数',status:'状态',borrower:'借用人',archived:'归档'}
 const canonical=s=>s.normalize('NFKC').replace(/[\s*_.:：]/g,'').toLowerCase()
 const aliases=new Map(Object.entries(labels).map(([k,v])=>[canonical(v),k]))
 const synonyms={name:'药品名 药品名称 名称 产品名 产品名称 中文名 试剂名 品名 reagent name chemical',en:'英文名称 englishname',cas:'CAS CAS编号 CASNo CASNumber',id:'独立瓶号 瓶子编号 瓶编号 bottleid',cap:'包装量 净含量 单瓶规格 标称规格 规格数值 包装规格 capacity',unit:'计量单位 规格单位 unit',amount:'剩余量 现存数量 当前余量 实际余量 余量值 remaining',room:'存放房间 房间号 实验室 room',cabinet:'试剂柜 柜子编号 柜子 存放柜 柜编号 cabinet',floor:'层 层数 所在层 floor shelf',location:'存放位置 位置 存放地点 location',exp:'到期时间 有效期至 失效日期 到期日 过期日期 expiry',brand:'品牌 供应商 生产企业 生产厂家 制造商 vendor',grade:'等级 纯度/等级 含量 级别 purity',batch:'批次 生产批号 lot lotno',count:'数量 库存瓶数 瓶数合计',borrower:'领用人 借出人',status:'在库状态 库存状态',archived:'是否归档'}
 for(const [k,v] of Object.entries(synonyms))for(const word of v.split(' '))aliases.set(canonical(word),k)
 const units={mg:'mg',g:'g',kg:'kg','μl':'μL',ul:'μL',ml:'mL',l:'L','克':'g','毫升':'mL','升':'L','千克':'kg','毫克':'mg','微升':'μL'}
 const unitOf=s=>Object.hasOwn(units,canonical(s))?units[canonical(s)]:''
 const headerUnit=s=>unitOf(s.normalize('NFKC').match(/\(([^()]+)\)\s*$/)?.[1]||'')
 const guess=s=>aliases.get(canonical(headerUnit(s)?s.normalize('NFKC').replace(/\([^()]+\)\s*$/,''):s))||''
 const protect=['status','count','borrower','archived']
 const columnOptions=k=>opt('','忽略',k)+Object.entries(labels).map(([key,title])=>opt(key,title,k)).join('')
 async function readSheet(file){
  if(!/\.xlsx$/i.test(file.name)||file.size>5*1024**2)throw Error('请选择 5 MB 以内的 .xlsx 文件')
  if(win){
   const fd=new FormData();fd.append('file',file)
   return (await api('sheet',fd)).rows
  }
  await loadLib('exceljs')
  const wb=new ExcelJS.Workbook()
  await wb.xlsx.load(await file.arrayBuffer())
  const ws=wb.worksheets[0],rows=[]
  if(!ws||ws.rowCount>2020||ws.columnCount>60)throw Error('请限制在 2,000 行数据、60 列内')
  ws.eachRow((r,row)=>{
   const values=Array(ws.columnCount).fill('')
   let invalid=false
   r.eachCell((c,i)=>{
    if(c.formula||c.type===ExcelJS.ValueType.Error||c.type===ExcelJS.ValueType.Formula)invalid=true
    values[i-1]=c.value instanceof Date?c.value.toISOString().slice(0,10):c.text.trim()
   })
   if(values.some(Boolean)||invalid)rows.push({row,values,invalid})
  })
  return rows
 }
 async function matchSheet(file){
  if(!file||!admin||state.page!=='review')return
  const rows=await readSheet(file)
  if(rows.length<2)throw Error('首张表至少需要一行表头和一行数据')
  const candidates=rows.slice(0,Math.min(rows.length-1,20))
  const score=r=>new Set(r.values.map(guess).filter(Boolean)).size
  const index=candidates.reduce((n,r,i)=>score(r)>score(rows[n])?i:n,0)
  openModal('mapSheet','智能匹配旧表',`<div class="aiHead">${ic('file-spreadsheet',22)}<div><b>${esc(file.name)}</b><p>已按常见列名匹配。可手动修改，或让 AI 仅根据表头建议字段。请核对瓶号、规格和位置。</p></div></div>
  <div class="assistButtons"><label class="field">表头行<select id="sheetHead">${candidates.map((r,i)=>opt(i,'第 '+r.row+' 行 · '+r.values.filter(Boolean).join(' / ').slice(0,36),index)).join('')}</select></label>${btn('assist:suggest','AI 匹配表头','scan')}</div>
  <p class="assistNote">一行一瓶。规格可写 500 g 或单列单位。组合位置可写 302 / A01 / 2。</p>
  <div id="sheetMap"></div><p id="sheetStatus" role="status"></p>${errorLine}`,
  btn('close','取消')+btn('assist:preview','校验并预览','check','primary'),true)
  const box=$('sheetMap')
  sessions.set(box,{rows,name:file.name})
  $('sheetHead').onchange=()=>drawMap(box)
  drawMap(box)
 }
 function drawMap(box){
  const info=sessions.get(box),i=+$('sheetHead').value
  info.heads=info.rows[i].values
  info.start=i
  $('form-error').textContent=''
  $('sheetStatus').textContent=''
  box.innerHTML=info.heads.map((h,n)=>{
   const k=guess(h),sample=info.rows.slice(i+1,i+6).map(r=>r.values[n]).find(Boolean)||'—'
   return `<label><span><b>${n+1}. ${esc(h||'空表头')}</b><small>${esc(sample.slice(0,70))}</small></span>
   <select aria-label="第 ${n+1} 列" ${protect.includes(k)?'disabled':''}>${columnOptions(k)}</select></label>`
  }).join('')
 }
 async function suggest(){
  const box=$('sheetMap'),info=sessions.get(box),heads=info.heads
  if(info.rows[info.start].invalid)throw Error('表头含公式或错误，请重新选择')
  $('sheetStatus').textContent='';$('form-error').textContent=''
  const data=await personalAI.assist('sheet',JSON.stringify({dictionary:labels,headers:heads.map((v,i)=>[i+1,v.slice(0,80)])}))
  if(!data||info.heads!==heads||!box.isConnected)return
  const selects=[...box.querySelectorAll('select')],used=new Set(selects.map(s=>s.value))
  let count=0
  selects.forEach((sel,i)=>{
   const key=data.columns?.[i+1]
   if(!sel.value&&heads[i]&&typeof key==='string'&&Object.hasOwn(labels,key)&&!used.has(key)){
    sel.value=key;used.add(key);count++
   }
  })
  $('sheetStatus').textContent=`AI 补充 ${count} 列，请核对下拉选项。`
 }
 function mappedRow(r,keys,heads){
  const raw={}
  keys.forEach((k,i)=>{if(k)raw[k]=r.values[i]||''})
  if(r.invalid||raw.borrower||['借出中','已归档','归档'].includes(raw.status)||raw.count&&raw.count!=='1'||raw.archived&&!['否','0'].includes(raw.archived))raw.invalid=true
  const pos=raw.location?.normalize('NFKC').match(/^\s*([^/|，,]+?)\s*[/|，,]\s*([^/|，,]+?)\s*[/|，,]\s*第?\s*(\d+)\s*层?\s*$/)
  if(pos)[,raw.room,raw.cabinet,raw.floor]=pos
  else if(raw.location){
   const parts=raw.location.normalize('NFKC').match(/^\s*([A-Za-z0-9]+)\s*室\s*([A-Za-z0-9_-]+)\s*柜\s*第?\s*(\d+)\s*层\s*$/)
   if(parts)[,raw.room,raw.cabinet,raw.floor]=parts
  }
  if(raw.floor)raw.floor=raw.floor.replace(/^第?\s*(\d+)\s*层?$/,'$1')
  let unit=unitOf(raw.unit||'')
  if(raw.unit&&!unit)raw.invalid=true
  for(const key of ['cap','amount']){
   if(!raw[key])continue
   const match=raw[key].normalize('NFKC').match(/^(\d+(?:\.\d+)?)\s*([a-zA-Zμ克毫升微千]*)$/)
   if(!match)continue
   const suffix=unitOf(match[2]),header=headerUnit(heads[keys.indexOf(key)])
   if((match[2]&&!suffix)||new Set([unit,suffix,header].filter(Boolean)).size>1)raw.invalid=true
   raw[key]=match[1]
   if(key==='cap')unit=unit||suffix||header
  }
  raw.unit=unit
  if(raw.exp)raw.exp=raw.exp.replace(/^(\d{4})[年/.-](\d{1,2})[月/.-](\d{1,2})日?$/,(_,y,m,d)=>y+'-'+m.padStart(2,'0')+'-'+d.padStart(2,'0'))
  return {row:r.row,raw}
 }
 async function sheetPreview(){
  const box=$('sheetMap'),{rows,heads,start,name}=sessions.get(box)
  const keys=[...box.querySelectorAll('select')].map(s=>s.value)
  const used=keys.filter(Boolean)
  if(rows[start].invalid)throw Error('表头行无效，请检查')
  if(new Set(used).size!==used.length)throw Error('多个列对应同一字段，请将多余列设为忽略')
  if(used.includes('location')&&used.some(k=>['room','cabinet','floor'].includes(k)))throw Error('组合位置与房间、柜号、层位分列请二选一')
  const missing=['name','cap',...(used.includes('location')?[]:['room','cabinet','floor'])].filter(k=>!used.includes(k))
  if(missing.length)throw Error('请匹配 '+missing.map(k=>labels[k]).join('、'))
  const items=rows.slice(start+1).map(r=>mappedRow(r,keys,heads))
  if(!items.length||items.length>2000)throw Error('请选择 1–2000 行数据')
  if(!items.some(x=>x.raw.unit))throw Error('缺少单位，请匹配单位列或为规格标明单位')
  const result=await api('preview',{rows:items})
  if(!box.isConnected)return
  preview={...result,pg:0,mode:'all',name}
  closeModal();render()
 }
 function relatedSources(){
  const el=$('sdsRelated')
  if(!el)return
  const form=el.closest('form'),field=k=>form.elements.namedItem(k)
  const same=(a,b)=>String(a??'').trim()===String(b??'').trim()
  const read=k=>field(k).value.trim()
  el.replaceChildren()
  if(!read('cas')||!read('name'))return
  const matches=db.bottles.filter(b=>{
   if(b.id===read('id')||b.cas!==read('cas')||!same(b.name,read('name')))return false
   const extra=db.extra[b.id]||{}
   return same(b.brand,read('brand'))&&same(b.grade,read('grade'))&&same(extra.concentration,read('concentration'))&&
    Object.keys(propKeys).some(k=>extra[k]&&extra[k+'Ref'])
  })
  if(!matches.length)return
  const keys=Object.keys(propKeys)
  const unique=new Map()
  for(const b of matches){
   const extra=db.extra[b.id]
   const key=JSON.stringify(keys.map(k=>[extra[k],extra[k+'Ref']]))
   if(!unique.has(key))unique.set(key,b)
  }
  const list=[...unique.values()]
  el.innerHTML=`<strong>台账中有 ${list.length} 组相同登记信息的资料</strong>
   <p>名称、CAS、厂家、纯度和浓度字段相同，可能有空项。请核对具体产品和资料版本，不能据此认定适用。</p>
   <select aria-label="查看已有资料">${list.map((b,i)=>opt(i,'来源瓶号 '+b.id,0)).join('')}</select><div></div>`
  const select=el.querySelector('select'),out=el.querySelector('div')
  select.onchange=()=>{
   const b=list[+select.value],extra=db.extra[b.id]
   out.innerHTML=keys.filter(k=>extra[k]&&extra[k+'Ref']).map(k=>`<p><b>${propKeys[k]}</b> · ${esc(extra[k])}<small>${esc(extra[k+'Ref'])}</small></p>`).join('')
  }
  select.onchange()
 }
 document.addEventListener('toggle',e=>{
  if(e.target.id==='sdsPanel'&&e.target.open)relatedSources()
 },true)
 function sdsPanel(){
  return `<details id="sdsPanel"><summary>${ic('book-open',17)} 从 SDS 提取化学性质</summary>
   <div id="sdsRelated"></div><p>粘贴同一产品、同一浓度的安全技术说明书原文。候选值保留整行原文，需核对后逐项选用。</p>
   <label class="field">资料名称、版本及页码<input id="sdsRef" maxlength="145" placeholder="厂家 · 产品名称 · 修订日期 · 页码"></label>
   <label class="field">SDS 原文摘录<textarea id="sdsText" rows="5" maxlength="5400" placeholder="粘贴危险性分类、理化特性等相关段落，每条性质单独一行"></textarea></label>
   <div class="assistButtons">${btn('assist:localSds','本地查找','search')}${btn('assist:aiSds','AI 选取原文','scan')}</div>
   <div id="sdsResult" role="status"></div></details>`
 }
 const matchers={acid:/酸碱性|酸性|碱性|酸度|碱度|\bpH\b/i,redox:/氧化性|还原性|氧化能力|还原能力|oxidiz|oxidis|reducing propert/i,hazard:/危险性分类|危害分类|危险性类别|危险类别|GHS|危险性概述|hazard class|classification/i}
 function identity(){
  const form=$('sdsPanel').closest('form')
  return ['name','cas','brand','grade','concentration'].map(k=>form.elements.namedItem(k).value.trim()).join('|')
 }
 async function findSds(ai){
  const el=$('sdsResult'),source=$('sdsRef').value.trim(),text=$('sdsText').value
  el.innerHTML='';sessions.delete(el)
  const lines=text.split(/\r?\n/).map(l=>l.trim())
  const cas=$('sdsPanel').closest('form').elements.namedItem('cas').value.trim()
  const found=text.match(/\b\d{2,7}-\d\d-\d\b/g)||[]
  if(cas&&found.length&&!found.includes(cas))throw Error('摘录中的 CAS 与表单不符，请核对产品')
  if(!source||!text.trim())throw Error('请填写 SDS 来源、版本及原文摘录')
  const snapshot={source,text,identity:identity(),items:[]}
  const numbered=lines.map((s,i)=>s?(i+1)+'. '+s:'').filter(Boolean).join('\n')
  let picks
  if(ai){
   picks=await personalAI.assist('sds',numbered)
   if(!picks||!el.isConnected)return
  }
  for(const k of Object.keys(propKeys)){
   lines.forEach((value,i)=>{
    if(ai&&picks[k]!==i+1)return
    if(!value||value.length>200||/[\x00-\x1f]/.test(value)||!matchers[k].test(value))return
    if(/暂无|无数据|无资料|不详|未确定|未提供|not available|no data/i.test(value)||value.replace(matchers[k],'').replace(/[\s:：.(）()\-0-9]/g,'')===''&&!/\d/.test(value))return
    if(snapshot.items.filter(x=>x.k===k).length<5)snapshot.items.push({k,value,n:i+1})
   })
  }
  if(!snapshot.items.length){el.textContent='未找到可引用的明确陈述。请检查摘录，每行最多 200 字，也可按资料手动填写。';return}
  sessions.set(el,snapshot)
  el.innerHTML=`<p>核对适用条件后选择，每项最多一条。</p>${snapshot.items.map(({k,n,value},i)=>`<label class="sdsChoice"><input type="checkbox" value="${i}"><span>${propKeys[k]} · 原文第 ${n} 行<strong>${esc(value)}</strong></span></label>`).join('')}
   <label class="check"><input id="sdsChecked" type="checkbox"> 已核对产品、浓度及来源</label>${btn('assist:applySds','填入勾选项及来源','check','primary')}`
 }
 function applySds(){
  const el=$('sdsResult'),snap=sessions.get(el)
  if(!snap||snap.text!==$('sdsText').value||snap.source!==$('sdsRef').value.trim()||snap.identity!==identity())throw Error('原文或产品有变动，请重新查找')
  const chosen=[...el.querySelectorAll('.sdsChoice input:checked')].map(x=>snap.items[+x.value])
  if(!chosen.length||!$('sdsChecked').checked)throw Error('请勾选原文并核对产品信息')
  if(new Set(chosen.map(x=>x.k)).size!==chosen.length)throw Error('每项性质请只勾选一条')
  const form=el.closest('form'),field=k=>form.elements.namedItem(k)
  if(chosen.some(x=>field(x.k).value||field(x.k+'Ref').value)&&!confirm('所选项已有内容，是否替换原值与来源？'))return
  for(const {k,n,value} of chosen){
   field(k).value=value;field(k+'Ref').value=snap.source+' · 摘录第 '+n+' 行'
   field(k).dispatchEvent(new Event('input',{bubbles:true}))
  }
  $('sdsPanel').open=false
  $('form-error').textContent=''
  toast('已填入 '+chosen.length+' 项，保存表单后生效')
 }
 document.addEventListener('input',e=>{
  if($('sdsPanel')?.open&&['id','name','cas','brand','grade','concentration'].includes(e.target.name))relatedSources()
  if(['sdsText','sdsRef'].includes(e.target.id)&&$('sdsResult'))$('sdsResult').replaceChildren()
 })
 function batch(){
  if(!tray.length)return toast('请先上传标签照片')
  openModal('multiScan','批量复核与入库',`<div class="aiHead">${ic('clipboard-check',22)}<div><b>待复核 ${tray.length} 瓶</b><p>选中最多 20 瓶。AI 只读取每瓶首张标签，已有内容保留。逐瓶核对后才可入库。</p></div></div>
   <div class="batchPlace">${positions({room:'',cabinet:'',floor:''})}</div>
   <div class="assistButtons">${btn('assist:fill','填入空白位置','map-pin')}${btn('assist:group','AI 批量整理','scan')}${btn('assist:toggle','全不选')}</div>
   <p id="multiStatus" role="status"></p>${errorLine}<div id="multiRows"></div>`,
   btn('close','关闭')+btn('assist:commit','确认选中入库','check','primary'),true)
  const box=$('multiRows')
  const rows=tray.map((draft,i)=>{
   const b={room:'',cabinet:'',floor:'',...draft.fields}
   const card=document.createElement('section')
   card.className='multiItem'
   card.innerHTML=`<div class="multiHead"><label class="check"><input type="checkbox" class="multiPick" ${i<20?'checked':''}>第 ${i+1} 瓶</label><small>${esc(draft.photos[0].name)}</small></div>
    <div class="multiPictures">${draft.photos.map(p=>`<a class="fullLabel" href="${imgPath(p)}" target="_blank" rel="noopener"><img loading="lazy" src="${imgPath(p)}" alt="查看瓶身标签"><span>原图</span></a>`).join('')}</div>
    <p class="multiInfo" role="status"></p><div class="multiSuggestions"></div>
    <form><div class="inputs">${bottleInputs(b,null,true)}
     <label class="field">浓度<input name="concentration" maxlength="200" value="${esc(b.concentration)}"></label></div></form>
    <div class="multiWarning"></div>
    <label class="check"><input type="checkbox" class="multiOK">已对照实物核实此瓶信息与位置</label>`
   for(const list of card.querySelectorAll('datalist'))list.remove()
   box.append(card)
   const form=card.querySelector('form'),pick=card.querySelector('.multiPick'),ok=card.querySelector('.multiOK')
   const field=k=>form.elements.namedItem(k),read=()=>({...draft.fields,...Object.fromEntries(new FormData(form))})
   const info=card.querySelector('.multiInfo')
   const edit=()=>{ok.checked=false;card.dataset.dirty='1';box.dataset.dirty='1'}
   const warning=card.querySelector('.multiWarning')
   const row={draft,card,form,pick,ok,field,read,info,edit,warning,
    error(message){info.textContent=message;info.classList.add('warnText')},
    accept(result){
     const target=card.querySelector('.multiSuggestions')
     target.replaceChildren()
     const data=result.fields
     const adopt=k=>{
      field(k).value=data[k]
      if(k==='cap')field('unit').value=data.unit
      edit();if(!busy)recheck(box)
     }
     for(const [k,title] of Object.entries(scanKeys)){
      if(!data[k])continue
      if(!field(k).value&&!(k==='cap'&&field('unit').value&&field('unit').value!==data.unit))adopt(k)
      else if(field(k).value!==data[k]||k==='cap'&&field('unit').value!==data.unit){
       const choice=document.createElement('button')
       choice.type='button';choice.className='btn link'
       choice.textContent=`采用${title} · ${data[k]} ${k==='cap'?data.unit:''}`
       choice.onclick=()=>{adopt(k);choice.remove()}
       target.append(choice)
      }
     }
     ok.checked=false
     info.classList.remove('warnText')
     info.textContent=[result.engine,...result.warnings,target.childElementCount?'存在差异，点选候选值可替换。':'已保留原有填写。'].join(' ')
    }}
   form.addEventListener('submit',e=>{e.preventDefault();e.stopPropagation()})
   form.addEventListener('input',e=>{edit();if(['name','cas'].includes(e.target.name))recheck(box)})
   pick.onchange=()=>recheck(box)
   return row
  })
  sessions.set(box,rows)
  recheck(box)
 }
 function recheck(box){
  const rows=sessions.get(box),selected=rows.filter(r=>r.pick.checked)
  const names=new Map(),codes=new Map()
  for(const b of [...db.bottles,...selected.map(r=>r.read())]){
   const name=b.name?.trim(),cas=b.cas?.trim()
   if(name)names.set(name,(names.get(name)||0)+1)
   if(cas)codes.set(cas,(codes.get(cas)||0)+1)
  }
  for(const r of rows){
   const b=r.read()
   const dup=r.pick.checked&&(names.get(b.name?.trim())>1||codes.get(b.cas?.trim())>1)
   const key=dup?JSON.stringify([b.name,b.cas]):''
   if(r.warning.dataset.key!==key){
    r.warning.dataset.key=key
    r.warning.innerHTML=dup?'<label class="check"><input type="checkbox"> 同批或在库有同名 / 同 CAS 记录，确认是另一瓶</label>':''
   }
  }
  if(!box.inert)$('multiStatus').textContent=`已选 ${selected.length} 瓶 · 余量留空按待核实登记`
  box.closest('.dialog').querySelector('[data-do="assist:toggle"]').textContent=selected.length?'全不选':'选前 20 瓶'
 }
 async function bulk(op){
  const box=$('multiRows'),rows=sessions.get(box),picked=rows.filter(r=>r.pick.checked)
  if(op==='toggle'){
   rows.forEach((r,i)=>r.pick.checked=!picked.length&&i<20);recheck(box);return
  }
  if(!picked.length||picked.length>20)throw Error('请勾选 1–20 瓶')
  if(op==='fill'){
   const common=box.closest('.dialog').querySelector('.batchPlace')
   for(const k of ['room','cabinet','floor']){
    const v=common.querySelector('[name="'+k+'"]').value.trim()
    if(v)for(const r of picked)if(!r.field(k).value){r.field(k).value=v;r.edit()}
   }
   $('multiStatus').textContent='已为选中项补充空白位置，请逐瓶核对'
   return
  }
  const status=$('multiStatus')
  status.scrollIntoView({block:'nearest'})
  if(op==='group'){
   let stopped=false
   const stop=document.createElement('button')
   stop.className='btn link';stop.textContent='停止后续调用'
   stop.onclick=()=>{stopped=true;stop.disabled=true}
   box.inert=true
   try{
    await personalAI.group(picked,i=>{
     if(stopped||!box.isConnected)return false
     status.textContent=`正在整理 ${i+1} / ${picked.length}　`;status.append(stop)
     return true
    })
   }finally{box.inert=false;if(box.isConnected){recheck(box);if(stopped)status.textContent='已停止，已完成的结果仍可核对'}}
   return
  }
  const invalid=(r,msg)=>{
   r.error(msg);r.card.scrollIntoView({block:'start'});throw Error(msg)
  }
  for(const r of picked){
   if(!r.form.reportValidity())return
   if(!r.ok.checked)return invalid(r,'请逐瓶核对标签和位置并勾选确认')
   if(r.warning.querySelector('input:not(:checked)'))return invalid(r,'请确认重复项为不同的瓶子')
  }
  if(!confirm(`确认将已核对的 ${picked.length} 瓶逐瓶入库？成功项立即生效，失败项留在队列。`))return
  let count=0
  box.inert=true
  try{for(const [i,r] of picked.entries()){
   status.textContent=`正在入库 ${i+1} / ${picked.length}`
   try{
    const res=await api('scan/edit',{op:'confirm',token:r.draft.token,rev:r.draft.rev,fields:r.read(),checked:true,distinct:!!r.warning.querySelector('input:checked')})
    loadTray(res);r.card.remove();rows.splice(rows.indexOf(r),1);count++
   }catch(e){if(!db)return;r.error(e.message)}
  }}finally{box.inert=false}
  if(!await refresh())return
  render()
  if(!rows.length)closeModal()
  else{
   recheck(box)
   status.textContent=`本次入库 ${count} 瓶，失败 ${picked.length-count} 瓶。请查看逐瓶提示。`
   if(!rows.some(r=>r.card.dataset.dirty))delete box.dataset.dirty
  }
  toast(`已入库 ${count} 瓶，剩余 ${rows.length} 瓶`)
 }
 async function run(op){
  if(!admin)throw Error('仅管理员可操作')
  if($('form-error'))$('form-error').textContent=''
  switch(op){
   case 'pick':return $('smartFile').click()
   case 'suggest':return suggest()
   case 'preview':return sheetPreview()
   case 'localSds':case 'aiSds':return findSds(op==='aiSds')
   case 'applySds':return applySds()
   case 'batch':return batch()
   case 'fill':case 'toggle':case 'group':case 'commit':return bulk(op)
  }
 }
 return {matchSheet,run,sdsPanel}
})()
