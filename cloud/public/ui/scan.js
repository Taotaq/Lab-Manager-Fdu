let tray=[],visionModel='',editing=null,photoIndex=0,opened=0,scanMessages=[];
function cancelReview(){
 if(modal==='multiScan'&&$('multiRows')?.dataset.dirty&&!confirm('尚未提交的批量修改将丢失，原始草稿仍保留。关闭吗？'))return;
 if($('scanForm')?.dataset.dirty&&!confirm('未保存的修改会丢失。关闭复核窗口？'))return;
 closeModal()
}
function clearScans(){tray=[];editing=null;visionModel='';scanMessages=[]}
function loadTray(r){tray=r.items;visionModel=r.model}
async function enterScans(){
 clearScans();loadTray(await api('scan'));go('scan')
}
const propKeys={acid:'酸碱性',redox:'氧化还原性',hazard:'危险性分类'};
function propertyInputs(b){
 return `<details class="chem" ${Object.keys(propKeys).some(k=>b[k])?'open':''}><summary>浓度与化学性质 · SDS 提取</summary>
 <p>按当前产品及浓度核对厂家 SDS 或实验室核准资料。缺少依据请留空。</p>${labAssist.sdsPanel()}<div class="inputs">
 ${input('concentration','浓度',b.concentration,'placeholder="按标签原文填写" maxlength="200"')}<span></span>
 ${Object.entries(propKeys).map(([k,t])=>input(k,t,b[k],'maxlength="200" placeholder="待核实"')+input(k+'Ref',t+'来源',b[k+'Ref'],'maxlength="200" placeholder="产品、资料名、版本及页码"')).join('')}</div></details>`
}
function propertyDetail(b){
 const m=db.extra[b.id]||{};
 return `<h3>资料与来源</h3><dl>${[['名称来源',m.originalName===b.name?m.nameRef:m.evidence?'人工更新':b.source],['CAS 来源',!b.cas?'待核实':m.originalCas===b.cas?m.casRef:m.evidence?'人工更新':b.source],['浓度',m.concentration],...Object.entries(propKeys).map(([k,t])=>[t,m[k]?m[k]+' · '+m[k+'Ref']:''])].map(([k,v])=>`<div><dt>${k}</dt><dd>${esc(v||'待核实')}</dd></div>`).join('')}</dl>
 ${admin&&m.evidence?btn('photo:evidence:'+m.evidence,'查看入库原图和识别记录','image-up','link'):''}`
}
const fileInput=(id,attr='')=>`<input type="file" id="${id}" accept="image/jpeg,image/png,image/webp" ${attr} hidden>`;
const imgPath=p=>'/api/scan/image/'+p.token;
const scanKeys={concentration:'浓度',name:'名称',cas:'CAS',cap:'规格',grade:'纯度 / 等级',batch:'批号',exp:'有效期',en:'英文名',brand:'厂家',formula:'分子式'};
function scanPage(){
 return title('拍照建账','单瓶标签识别 · 复核确认后入库',btn('new','手动登记','pencil'))+
 `<section class="card scanIntro"><div class="captureArt">${bottle({style:3,formula:'NaCl'})}${ic('scan',110)}</div>
 <div><h2>上传试剂瓶标签</h2><p>照片将保存至云端。一张一瓶，可拖入多张并批量复核。正反面请在同一草稿中补拍。</p>
 <div class="actions">${btn('photo:photos','选择照片','image-up','primary')}${btn('photo:camera','拍照','camera')}</div>
 ${fileInput('photos','multiple')}${fileInput('camera','capture="environment"')}
 <small>JPG、PNG、WebP　·　每张 ≤ 12 MB　·　每批最多 20 张</small></div>
 <div class="localInfo">${ic('shield-check',23)}<strong>浏览器识别</strong><p>Tesseract · 中文 / English</p><small>${visionModel?'可对照 '+esc(visionModel):''}</small>${btn('ai:open','个人大模型 API','settings-2','link')}</div></section>
 <div id="scanProgress" role="status">${scanMessages.map(m=>`<p>${esc(m)}</p>`).join('')}</div>
 ${tray.length?`<section class="card batchEntry"><div><h2>批量复核</h2><p>逐瓶核对标签，统一填写位置，勾选后入库。</p></div>${btn('assist:batch','批量处理','clipboard-check','primary')}</section>`:''}
 <section class="card queue"><div class="section-title"><h2>待复核　${badge(tray.length+' 瓶','blue')}</h2>${btn('go:scan','刷新','refresh-cw','link')}</div>
 ${tray.map((d,i)=>{
 const f=d.fields,missing=['name','cas','cap'].filter(k=>!f[k]).map(k=>scanKeys[k]);
 return `<div class="draftRow"><button data-do="photo:open:${i}" class="labelThumb"><img loading="lazy" src="${imgPath(d.photos[0])}" alt="查看草稿"></button>
 <div><strong>${esc(f.name||'名称待核实')}</strong><small>${esc(f.cas||'CAS 待核实')}　·　${esc(f.cap?f.cap+' '+f.unit:'规格待核实')}</small></div>
 <div class="draftTime">${timeText(d.created)}<small>${d.photos.length} 张照片</small></div>
 ${missing.length?badge('待补 '+missing.join(' / '),'orange'):badge('待核对','blue')}
 ${btn('photo:open:'+i,'复核','chevron-right','link')}</div>`
 }).join('')||empty('还没有待复核的照片')}</section>`
}
async function uploadPhotos(files,append=false){
 if(!files.length)return;
 if(files.length>20)return toast('每批最多 20 张，请分批选择');
 if(append)await storeDraft();
 scanMessages=[];
 let first='';
 for(const [i,file] of files.entries()){
  const progress=$(append?'scanStatus':'scanProgress');
  progress.textContent=`正在本机识别 ${i+1} / ${files.length}　${file.name}`;
  try{
   if(file.size>12*1024**2)throw new Error('照片超过 12 MB');
   const fd=new FormData();fd.append('file',file);fd.append('ocr',JSON.stringify(await readLabel(file)));
   if(append){fd.append('draft',editing.token);fd.append('rev',editing.rev)}
   const r=await api('scan/upload',fd);loadTray(r);
   if(r.duplicate)scanMessages.push(file.name+' 已存在于'+r.duplicate+'，已跳过');
   else first=first||r.selected
  }catch(e){if(!db)throw e;scanMessages.push(file.name+' · '+e.message)}
 }
 render();
 if(append){
  const d=tray.find(x=>x.token===editing.token);
  if(!first){$('scanStatus').textContent=scanMessages.join(' ');return}
  reviewScan(d,d.photos.length-1);toast('已补拍，请对照原图核实差异')
 }else if(first&&files.length===1)reviewScan(tray.find(x=>x.token===first))
}
function photoPanel(photos,editable){
 const p=photos[photoIndex];
 return `<div class="photoNav">${photos.map((x,i)=>btn('photo:show:'+i,'图 '+(i+1),'',i===photoIndex?'primary':'')).join('')}
 ${editable?btn('photo:supplement','补拍背标','plus','link')+fileInput('supplement'):''}</div>
 <a class="fullLabel" href="${imgPath(p)}" target="_blank" rel="noopener" title="打开原图"><img src="${imgPath(p)}" alt="${esc(p.name)}"><span>${ic('maximize-2',15)} 原图</span></a>
 ${editable?`<div class="photoNav">${btn('photo:retry:ocr','重新识别','refresh-cw','link')}${personalAI.scanButton()}${visionModel?btn('photo:retry:vision','视觉模型对照','eye','link'):''}</div>`:''}
 <div id="scanStatus" role="status"></div>
 ${Object.entries(p.results).map(([engine,r])=>`<section class="readout"><b>${esc(r.engine)}</b>
 ${r.warnings.map(w=>`<p class="warnText">${esc(w)}</p>`).join('')}
 <div class="candidates">${Object.entries(scanKeys).map(([k,title])=>r.fields[k]?`<button type="button" ${editable?`data-do="photo:${engine}:${k}" title="填入${title}"`:'disabled'}>${title}　${esc(r.fields[k])}${k==='cap'?' '+esc(r.fields.unit):''}</button>`:'').join('')}</div>
 ${engine==='llm'?'<small>仅作候选，点选后请核对实物。</small>':`<details><summary>识别原文 · ${r.rows.length} 行</summary>${r.rows.map(([t,n])=>`<div>${esc(t)} <small>${n==null?'':Math.round(n*100)+'%'}</small></div>`).join('')}</details>`}</section>`).join('')}`
}
function reviewScan(d,index=0){
 editing=d;photoIndex=index;opened=Date.now();
 const b={room:'',cabinet:'',floor:'',...d.fields};
 openModal('scan','核对试剂标签',`<div class="reviewGrid"><div id="scanPhoto">${photoPanel(d.photos,true)}</div>
 <form id="scanForm"><h3>入库信息</h3><p>点选识别结果可填入对应字段。实际余量不明请留空。</p>
 <div class="inputs">${bottleInputs(b,null,true)}${propertyInputs(b)}</div>
 <div id="matchNotice"></div><label class="check"><input id="verified" type="checkbox" required> 已对照实物核实名称、规格和位置</label>${errorLine}</form></div>`,
 btn('photo:discard','丢弃','trash-2','link')+btn('photo:save','保存草稿')+submit('确认入库','scanForm'),true);
 $('scanForm').addEventListener('input',e=>{
  if(['verified','distinct'].includes(e.target.id))return;
  $('scanForm').dataset.dirty='1';$('verified').checked=false;
  if(['name','cas','cap','unit','concentration','acid','redox','hazard'].includes(e.target.name))matchNotice()
 });
 matchNotice()
}
function matchNotice(){
 const f=Object.fromEntries(new FormData($('scanForm')));
 const match=x=>f.cas.trim()&&x.cas===f.cas.trim()||f.name.trim()&&x.name===f.name.trim();
 const same=db.bottles.filter(match),other=tray.filter(x=>x.token!==editing.token&&match(x.fields));
 const diff=Object.entries({name:'名称',cas:'CAS',cap:'规格',unit:'单位'}).filter(([k])=>editing.photos.some(p=>Object.values(p.results).some(r=>r.fields[k]&&f[k]&&r.fields[k]!==f[k]))).map(x=>x[1]);
 const missing=[!f.cas&&'CAS',!f.concentration&&'浓度',!(f.acid&&f.redox&&f.hazard)&&'化学性质资料'].filter(Boolean);
 $('matchNotice').innerHTML=(missing.length?`<p>待查项　${missing.join('、')}</p>`:'')+
 (diff.length?`<p class="warnText">与识别候选有差异，请核对${diff.join('、')}</p>`:'')+
 (other.length?`<p class="warnText">还有 ${other.length} 条同名或同 CAS 草稿</p>`:'')+
 (same.length?`<p class="warnText">在库同款 ${same.length} 瓶 · ${same.slice(0,3).map(x=>esc(x.id)).join('、')}</p><label class="check"><input required id="distinct" type="checkbox"> 确认这是另一瓶</label>`:'')
}
async function storeDraft(op='save'){
 const r=await api('scan/edit',{op,token:editing.token,rev:editing.rev,seconds:Math.round((Date.now()-opened)/1000),
 fields:Object.fromEntries(new FormData($('scanForm'))),checked:$('verified').checked,distinct:!!$('distinct')?.checked});
 loadTray(r);opened=Date.now();
 delete $('scanForm').dataset.dirty;
 if(op==='save')editing=tray.find(d=>d.token===editing.token);
 return r
}
async function confirmScan(){
 const r=await storeDraft('confirm');
 if(await refresh()){go('scan');detail(r.id);toast('已入库 · '+r.id)}
}
async function photoAction(action,key){
 if(action==='camera')return startCamera();
 if(action==='snap')return snapLabel();
 if(['photos','supplement'].includes(action))return $(action).click();
 if(action==='open')return reviewScan(tray[key]);
 if(action==='save'||action==='discard'){
  if(action==='discard'&&!confirm('丢弃此草稿及其全部照片？库存不受影响。'))return;
  await storeDraft(action);closeModal();render();toast(action==='save'?'草稿已保存':'已丢弃草稿');return
 }
 if(action==='evidence'){
  editing=await api('scan/evidence/'+key);photoIndex=0;
  openModal('evidence','入库原始记录',`<p>${esc(editing.owner)} · ${timeText(editing.time)} · 复核用时约 ${editing.seconds} 秒</p>
  <p>${esc(editing.fields.name)}　${esc(editing.fields.cas)}　${esc(editing.fields.cap+editing.fields.unit)}</p><div id="scanPhoto">${photoPanel(editing.photos,false)}</div>`,btn('detail:'+active,'返回详情'),true);return
 }
 if(action==='show'){
  photoIndex=+key;$('scanPhoto').innerHTML=photoPanel(editing.photos,modal==='scan');return
 }
 if(action==='retry'){
  await storeDraft();
  $('scanStatus').textContent='正在识别，已有填写内容将保留…';
  const ocr=await readLabel(await (await fetch(imgPath(editing.photos[photoIndex]))).blob());
  const r=await api('scan/retry',{ocr,token:editing.token,rev:editing.rev,photo:editing.photos[photoIndex].token,mode:key});
  loadTray(r);editing=tray.find(d=>d.token===editing.token);
  $('scanPhoto').innerHTML=photoPanel(editing.photos,true);matchNotice();render();return
 }
 const values=editing.photos[photoIndex].results[action].fields;
 const form=$('scanForm').elements;
 if(key==='concentration')form[key].closest('details').open=true;
 form[key].value=values[key];if(key==='cap')form.unit.value=values.unit;
 form[key].dispatchEvent(new Event('input',{bubbles:true}));form[key].focus()
}
