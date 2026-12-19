let preview=null,busy=false;
function login(setup){
 personalAI.clear();
 closeModal();clearScans();db=null;person='';preview=null;admin=canUse=false;
 document.body.classList.remove('phone');
 $('app').innerHTML=`<div class="gate"><div class="access">
 <div class="gate-art"><div class="campus"></div>${molecule()}<div class="intro"><span>FDU　 /　 LABORATORY</span><h1>实验室试剂管理</h1><p>博学而笃志　切问而近思</p></div></div>
 <section>${logo()}<h2>${setup?'创建首位管理员':'登录本地台账'}</h2>
 <p>${setup?'请设置本机账号，首次进入为空白台账。':'使用本机管理员创建的账户登录。'}</p>
 <form id="login"><input type="hidden" name="op" value="${setup?'setup':'login'}">
 ${input('name','用户名','','required maxlength="24" autocomplete="username" autofocus')}
 ${input('password','密码','','required minlength="8" maxlength="128" placeholder="至少 8 位" autocomplete="'+(setup?'new-password':'current-password')+'"','password')}
 ${setup?input('repeat','确认密码','','required minlength="8" autocomplete="new-password"','password'):''}
 ${errorLine}<button class="btn primary">${setup?'创建并进入台账':'登录'}${ic('arrow-right')}</button></form>
 <small>V0.4　·　本机 SQLite　·　非学校官方系统</small></section></div></div>`;
}
async function api(path,data){
 const upload=data instanceof FormData;
 const res=await fetch('/api/'+path,{method:data?'POST':'GET',headers:{'X-Lab':'2',...(upload?{}:{'Content-Type':'application/json'})},body:data?(upload?data:JSON.stringify(data)):undefined});
 const obj=await res.json();
 if(!res.ok){if(res.status===401)login(false);throw new Error(obj.error||'操作失败')}
 return obj
}
async function refresh(){
 const r=await api('state');
 if(!r.user){login(r.setup);return false}
 if(person!==r.user.name)personalAI.clear();
 person=r.user.name;admin=r.user.role==='admin';canUse=r.user.role!=='viewer';
 cabinets=r.locations.map(c=>c.room+' / '+c.cabinet);
 db={...r,map:new Map(r.bottles.map(b=>[b.id,b])),archived:r.bottles.filter(b=>b.archived),bottles:r.bottles.filter(b=>!b.archived)};
 if(!cabinets.includes(state.cab))state.cab=cabinets[0]||'';
 if(!admin&&['review','scan'].includes(state.page))state.page='home';
 return true
}
async function guarded(fn){
 if(busy)return;
 busy=true;document.body.classList.add('waiting');
 try{await fn()}catch(e){
  const message=e.message==='Failed to fetch'?'无法连接本地服务，请重新启动并刷新核对库存。':e.message;
  if(!$('app').innerHTML)$('app').innerHTML='<div class="empty">无法连接服务，请刷新页面。</div>';
  err(message)
 }finally{busy=false;document.body.classList.remove('waiting')}
}
async function save(path,data,message,after){
 const result=await api(path,data);
 closeModal();
 if(await refresh()){
  if(after)after(result);else render();
  toast(message+(result.id?' · '+result.id:''))
 }
}
function commit(op){
 if(op!==modal)return;
 const b=get(active);
 return save('bottle',{id:active,version:b.version,op,amount:$('amount')?.value,unknown:$('unknown')?.checked},'已更新 '+b.name)
}
function fileLink(kind,text,icon,cls=''){
 const args=new URLSearchParams({kind});
 if(kind==='errors')args.set('token',preview.token);
 if(['inventory','events'].includes(kind)){args.set('cab',state.reportCab);args.set('floor',state.reportFloor)}
 return `<a class="btn ${cls}" href="/api/export?${args}" download>${ic(icon,17)}${text}</a>`
}
function reports(){
 const list=findBottles('','all',state.reportCab,state.reportFloor);
 const data=state.report==='inventory'?
  list.map(b=>[b.id,b.name,b.cas,loc(b),b.cap+' '+b.unit,remain(b),b.loan?'借出中':'在柜',b.loan?.by||'',b.exp]):
  db.events.filter(e=>{const b=get(e.id);return (!state.reportCab||b.cab===state.reportCab)&&(!state.reportFloor||b.floor==state.reportFloor)})
  .map(e=>[timeText(e.t),e.id,get(e.id).name,e.act,e.by,e.note]);
 const heads=state.report==='inventory'?['瓶号','名称','CAS 号','位置','规格','余量','状态','借用人','有效期']:['时间','瓶号','名称','操作','经办人','说明'];
 return title('报表导出','预览主要字段的前 15 条，下载全部筛选结果',fileLink(state.report,'导出 Excel','download','primary'))+
 `<section class="card"><div class="toolbar">${tabs([['inventory','库存台账'],['events','操作流水']],state.report,'report')}<select id="reportCab" aria-label="导出柜号">${cabOpts(state.reportCab)}</select><select id="reportFloor" aria-label="导出层位">${floorOpts(state.reportFloor)}</select><span>共 ${data.length} 条</span></div>${grid(heads,data.slice(0,15))}</section>`+infoBox('库存表排除已归档记录。流水保留历史操作，位置筛选和名称按当前档案展示。')
}
function grid(heads,rows){
 return `<div class="table-wrap"><table class="excel"><thead><tr>${heads.map(h=>`<th>${h}</th>`).join('')}</tr></thead><tbody>${rows.map(r=>`<tr>${r.map(v=>`<td>${esc(v)}</td>`).join('')}</tr>`).join('')}</tbody></table>${!rows.length?empty('暂无记录'):''}</div>`
}
function reviewPage(){
 const t=title('Excel 导入','一行一瓶 · 预览并确认后才会写入库存',fileLink('template','下载空白模板','file-down'));
 if(!preview)return t+`<section class="card importer">
 <div class="upload"><span class="tile green">${ic('file-spreadsheet',32)}</span><h2>导入旧台账</h2><p>拖入 .xlsx 工作簿，或选择本机文件</p>
 <div class="assistButtons">${btn('pick','按模板导入','image-up')}${btn('assist:pick','智能匹配旧表','file-spreadsheet','primary')}</div>
 <input id="smartFile" type="file" accept=".xlsx" hidden><input id="xlsx" type="file" accept=".xlsx" hidden><small>只读取第一张表，最多 2,000 行数据、5 MB</small></div>
 <h3>填写规则</h3><p>必填试剂名称、规格、单位、房间、柜号和层位。规格只填数值，余量不明时留空。</p><p>有原瓶号请务必保留。无瓶号时自动分配，按整行内容和相同行的出现次数识别重复。不同批次若完全相同，请提供独立瓶号。</p></section>`;
 const valid=preview.rows.filter(r=>!r.error).length,dup=preview.rows.filter(r=>r.duplicate).length;
 const bad=preview.rows.length-valid-dup;
 const rows=preview.rows.filter(r=>preview.mode==='all'||(preview.mode==='error'?!!r.error:!r.error));
 const start=preview.pg*20;
 return t+`<section class="card import-list"><div class="toolbar"><strong>${esc(preview.name)}</strong><span>可入库 ${valid}　重复 ${dup}　错误 ${bad}</span></div>
 <div class="toolbar">${tabs([['all','全部'],['ok','可入库'],['error','重复和错误']],preview.mode,'subset')}${dup+bad?fileLink('errors','下载问题行','download'):''}</div>
 ${grid(['原行号','检查结果','瓶号','名称','规格','余量','单位','房间','柜号','层位','CAS 号','有效期'],rows.slice(start,start+20).map(r=>[r.row,r.error||'可入库',r.raw.id||'自动分配',r.raw.name,r.raw.cap,r.raw.amount||'待核实',r.raw.unit,r.raw.room,r.raw.cabinet,r.raw.floor,r.raw.cas,r.raw.exp]))}
 <div class="pagination"><span>共 ${rows.length} 行</span>${btn('batchpg:-1','','chevron-left','iconbtn',start?'':'disabled')}${preview.pg+1} / ${Math.max(1,Math.ceil(rows.length/20))}${btn('batchpg:1','','chevron-right','iconbtn',start+20>=rows.length?'disabled':'')}</div>
 <div class="toolbar">${btn('cancelBatch','撤回整批','undo-2')}${btn('confirmBatch',`确认入库 ${valid} 瓶`,'check','primary',valid?'':'disabled')}</div></section>`+
 infoBox('确认时只写入本批所有可入库行，重复和错误行会跳过。请先下载问题行。预览 1 小时内有效，刷新后需重新选择文件。')
}
async function upload(file){
 if(!file)return;
 try{
 const fd=new FormData();fd.append('file',file);
 preview={...await api('preview',fd),pg:0,mode:'all',name:file.name};
 }catch(e){
  if(/缺少必填列|首张表缺少列|重复表头/.test(e.message))return labAssist.matchSheet(file)
  throw e
 }
 $('toast').classList.remove('show');
 render()
}
