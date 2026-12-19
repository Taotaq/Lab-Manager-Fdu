// Android startup and a local worksheet for locations without cloud connectivity.
const handheldStyle=document.createElement('style');
handheldStyle.textContent=`
#companion{height:100dvh;overflow:auto;padding:18px;background:#f2f6fb}
#companion section{padding:18px;margin-bottom:16px}
#companion .inputs{gap:12px}
#companion .field{margin:0;min-width:0}
#companion .actions,#connect .actions{flex-wrap:wrap;gap:10px;margin-top:16px}
#companion h2,#connect h2{margin-bottom:10px}
#companion p,#connect p{font-size:14px;color:#52698b;line-height:1.7}
#companion img{width:100%;object-fit:contain;max-height:240px;margin:12px 0;background:#f0f4fa;border-radius:10px}
#companion img[hidden]{display:none}
#companion .item{padding:12px 0;display:flex;justify-content:space-between;align-items:center;gap:10px;border-bottom:1px solid #dde6f2;overflow-wrap:anywhere}
#companion input,#companion select{min-width:0;font-size:15px}
#mobile-options{display:flex;flex-wrap:wrap;justify-content:space-between;gap:6px;margin-top:14px}
#mobile-options .btn{min-height:42px}
#connect .btn{width:100%}
#connect{padding:28px}
`;
document.head.append(handheldStyle);
let sheetRows=[],draftImage='',changed=false;
const onlineUpload=uploadPhotos;
uploadPhotos=async(files,append)=>{
 if(!$('companion'))return onlineUpload(files,append);
 if(!files[0])return;
 if(changed&&!confirm('当前这一行还没有加入清单，重新识别会替换输入内容。继续吗？'))return;
 const file=files[0];
 if(file.size>12*1024**2)return toast('照片超过 12 MB');
 if(draftImage)URL.revokeObjectURL(draftImage);
 draftImage=URL.createObjectURL(file);
 $('labelPreview').src=draftImage;
 $('labelPreview').hidden=false;
 $('hint').textContent='正在用手机识别标签…';
 $('localRow').inert=true;
 try{
  const r=await readLabel(file);
  for(const k of ['name','cas','cap','unit','batch','en','brand','exp','grade']){
   $('localRow').elements.namedItem(k).value=r.fields[k]||'';
  }
  $('hint').textContent=r.rows.length?'请核对原图，尤其是名称、CAS 和规格。':'未读到文字，请手填或重新拍摄。';
  changed=true;
 }finally{$('localRow').inert=false;}
};
function mobileButton(text,fn,cls=''){
 const el=document.createElement('button');
 el.type='button';el.textContent=text;el.className='btn '+cls;el.onclick=fn;return el;
}
function connect(){
 $('app').innerHTML=`<div class="gate"><div class="access"><div class="gate-art"><div class="campus"></div>${molecule()}<div class="intro"><span>FDU　 /　 LABORATORY</span><h1>实验室试剂管理</h1></div></div>
 <section id="connect">${logo()}<h2>正在连接共享台账</h2><p>请稍候…</p><div class="actions"></div></section></div></div>`;
 const timeout=new Promise((_,reject)=>setTimeout(()=>reject(Error()),13000));
 guarded(async()=>{
  try{
   const result=await Promise.race([api('state'),timeout]);
   if(result.user){
    if(await refresh())render();
   }else login(result.setup);
  }catch{
   if(!$('connect'))return;
   $('connect').querySelector('h2').textContent='暂时无法连接共享台账';
   $('connect').querySelector('p').textContent='请检查网络，或改用系统浏览器登录。也可以先在手机上拍照制表，稍后通过 Excel 导入。';
   $('connect').querySelector('.actions').append(
    mobileButton('重新连接',connect,'primary'),
    mobileButton('在系统浏览器登录',()=>window.LabMobile?.browser()),
    mobileButton('离线拍照制表',companion));
  }
 });
}
const originalLogin=login;
login=setup=>{
 originalLogin(setup);
 const links=document.createElement('div');
 links.id='mobile-options';
 links.append(mobileButton('离线拍照制表',companion,'link'),
              mobileButton('浏览器登录',()=>window.LabMobile?.browser(),'link'));
 $('login').after(links);
};
function exitCompanion(){
 if((changed||sheetRows.length)&&!confirm('离开将清除手机上的临时清单。请确认已保存 Excel。'))return;
 if(draftImage)URL.revokeObjectURL(draftImage);
 sheetRows=[];changed=false;draftImage='';connect();
}
function companion(){
 $('app').innerHTML=`<div id="companion">
 <section class="card"><div class="section-title">${logo()}<button type="button" class="btn link" id="exitLocal">返回</button></div>
 <h2>离线拍照制表</h2><p>识别只在手机上进行。清单不会自动入库，退出前请导出 Excel。</p>
 <div class="actions">${btn('photo:camera','拍照','camera','primary')}<button type="button" class="btn" id="selectPhoto">选择照片</button></div>
 ${fileInput('camera','capture="environment"')}${fileInput('photos')}
 <img id="labelPreview" hidden alt="标签原图"><p id="hint">单瓶单张，也可直接手填。</p></section>
 <section class="card"><form id="localRow"><div class="inputs">
 ${input('name','试剂名称 *','','required maxlength="100"')}${input('cas','CAS 号')}
 ${input('cap','规格 *','','required min="0.000001" step="0.000001"','number')}
 <label class="field">单位 *<select name="unit" required><option value="">选择单位</option>${['mg','g','kg','μL','mL','L'].map(u=>opt(u,u,null)).join('')}</select></label>
 ${input('room','房间 *','','required maxlength="24"')}${input('cabinet','柜号 *','','required maxlength="24"')}
 ${input('floor','层位 *','','required min="1" max="30"','number')}${input('batch','批号')}
 ${input('en','英文名')}${input('grade','纯度 / 等级')}${input('brand','厂家')}${input('exp','有效期','','','date')}
 </div><div class="actions"><button class="btn primary">核对并加入清单</button></div></form></section>
 <section class="card"><h2 id="rowCount">清单 · 0 瓶</h2><p>余量统一留空，入库后再核实。</p><div id="localList"></div><div class="actions"><button id="saveRows" class="btn primary" disabled>保存 Excel</button></div></section></div>`;
 $('exitLocal').onclick=exitCompanion;
 $('selectPhoto').onclick=()=>$('photos').click();
 $('localRow').oninput=()=>{changed=true;};
 $('localRow').onsubmit=e=>{
  e.preventDefault();e.stopPropagation();
  if(busy)return;
  const row=Object.fromEntries(new FormData(e.target));
  if(!row.name.trim()||!row.room.trim()||!row.cabinet.trim())return toast('请填写名称和位置');
  const digits=row.cas.replaceAll('-','').split('').reverse();
  if(row.cas&&(!/^\d{2,7}-\d\d-\d$/.test(row.cas)||digits.reduce((n,x,i)=>n+i*Number(x),0)%10!==Number(digits[0])))return toast('请核对 CAS 号，无法确认可留空');
  sheetRows.push(row);changed=false;
  e.target.reset();
  for(const k of ['room','cabinet','floor'])e.target.elements.namedItem(k).value=row[k];
  if(draftImage)URL.revokeObjectURL(draftImage);
  draftImage='';$('labelPreview').hidden=true;
  $('hint').textContent='已加入临时清单，可继续拍下一瓶。';
  displayRows();$('companion').scrollTop=0;toast('已加入，共 '+sheetRows.length+' 瓶');
 };
 $('saveRows').onclick=()=>guarded(async()=>{
  if(changed&&!confirm('当前表单尚未加入清单，仅导出下方清单？'))return;
  await loadLib('exceljs');
  const book=new ExcelJS.Workbook(),ws=book.addWorksheet('拍照建账');
  ws.addRow(Object.values(columns));
  for(const row of sheetRows)ws.addRow(Object.keys(columns).map(k=>row[k]||''));
  ws.columns.forEach(c=>c.width=19);
  ws.getRow(1).font={bold:true,color:{argb:'FF0A3282'}};
  const a=document.createElement('a');
  a.href=URL.createObjectURL(new Blob([await book.xlsx.writeBuffer()]));
  a.download='Lab Manager Fdu-'+dateText(Date.now())+'.xlsx';
  a.click();setTimeout(()=>URL.revokeObjectURL(a.href),30000);
 });
}
function displayRows(){
 $('rowCount').textContent='清单 · '+sheetRows.length+' 瓶';
 $('saveRows').disabled=!sheetRows.length;
 $('localList').replaceChildren();
 sheetRows.forEach((row,i)=>{
  const item=document.createElement('div');item.className='item';
  item.textContent=row.name+' · '+row.cap+' '+row.unit+' · '+row.room+' / '+row.cabinet+' / '+row.floor;
  item.append(mobileButton('移除',()=>{if(confirm('移除这瓶试剂？')){sheetRows.splice(i,1);displayRows();}},'link'));
  $('localList').append(item);
 });
}
connect();
