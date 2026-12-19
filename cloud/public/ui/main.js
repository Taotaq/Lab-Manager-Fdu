async function handle(cmd){
 const [op,a,b]=cmd.split(':');
 switch(op){
 case 'ai':return personalAI.action(a);
 case 'book':return exportBook(a);
 case 'go':if(a==='scan')return enterScans();go(a);break;
 case 'photo':return photoAction(a,b);
 case 'device':closeModal();document.body.classList.toggle('phone');document.querySelector('.workspace').scrollTop=0;break;
 case 'close':cancelReview();break;
 case 'help':help();break;
 case 'profile':profile();break;
 case 'more':openModal('more','更多功能',`<div class="menu-links">${['cabinets',...(admin?['scan','review']:[]),'alerts','reports'].map(k=>btn('go:'+k,...nav[k])).join('')}${btn('profile','我的实验室','user-round')}${btn('help','使用帮助','circle-help')}</div>`);break;
 case 'list':go('inventory',{filter:a});break;
 case 'peek':state.preview=a;render();break;
 case 'floor':go('inventory',{ledgerCab:state.cab,floor:a});break;
 case 'history':go('records',{history:a||'track'});break;
 case 'mine':go('records',{history:'mine'});break;
 case 'clear':go(state.page);break;
 case 'pg':state.pg+=Number(a);render();document.querySelector('.workspace').scrollTop=0;break;
 case 'detail':detail(a);break;
 case 'mode':take(b,a);break;
 case 'reconcile':case 'use':case 'return':case 'borrow':take(a,op);break;
 case 'commit':return commit(a);

 case 'search':finder();break;
 case 'capture':if(admin)editBottle();else finder();break;
 case 'new':editBottle();break;
 case 'edit':editBottle(a);break;
 case 'archive':case 'restore':archiveAction(a,op);break;
 case 'cabinet':cabinetForm();break;
 case 'users':users();break;
 case 'password':openModal('users','更改密码',fields('password',input('old','当前密码','','required','password')+input('password','新密码','','required minlength="8" placeholder="至少 8 位"','password')),submit('保存密码'));break;
 case 'toggle':return save('users',{op:'toggle',name:db.accounts[a].name},'账号状态已更新',()=>{render();users()});
 case 'report':state.report=a;render();break;
 case 'pick':$('xlsx').click();break;
 case 'subset':preview.mode=a;preview.pg=0;render();break;
 case 'batchpg':preview.pg+=Number(a);render();break;
 case 'cancelBatch':case 'confirmBatch':{
  const cancel=op==='cancelBatch';
  const {count}=await api('import',{token:preview.token,cancel});
  preview=null;
  if(await refresh()){go(cancel?'review':'inventory');toast(cancel?'已撤回本批，库存未变':`已导入 ${count} 瓶试剂`)}
  break
 }
 case 'logout':await api('auth',{op:'logout'});login(false);break;
 case 'reload':if(state.page==='scan')return enterScans();closeModal();if(await refresh()){render();toast('已刷新台账')}break;
 }
}
document.addEventListener('submit',e=>{
 e.preventDefault();
 const form=e.target, data=Object.fromEntries(new FormData(form));
 guarded(async()=>{
  if(form.getAttribute('id')==='llmForm')return personalAI.action('save');
  if(form.getAttribute('id')==='scanForm')return confirmScan();
  if(form.id==='login'){
    if(data.op==='setup'&&data.password!==data.repeat)return err('两次输入的密码不一致');
    await api('auth',data);
    if(await refresh())go('home',{cab:cabinets[0]||'',preview:'all',reportCab:'',reportFloor:''});
  }else if(modal==='bottle'){
    if(active){data.id=active;data.version=get(active).version}
    await save('bottle',data,'台账已更新',r=>{
      const b=get(r.id||active);state.cab=b.cab;
      if(r.id)go('inventory');else render()
    })
  }else if(modal==='cabinet'){
    await save('cabinets',data,'已保存试剂柜',()=>go('cabinets',{cab:data.room.trim()+' / '+data.cabinet.trim()}))
  }else if(modal==='users'){
    await save('users',data,data.op==='password'?'密码已更新':'成员已添加',()=>{render();if(data.op!=='password')users()})
  }
 })
});
document.addEventListener('click',e=>{
 const button=e.target.closest('[data-do]');
 if(button&&!button.disabled){guarded(()=>handle(button.dataset.do));return}
 if(e.target.classList.contains('shade')&&!busy)cancelReview()
});
document.addEventListener('input',({target:el})=>{
 const {id,value}=el;
 if(id==='term'){state.term=value;state.pg=1;$('result').innerHTML=results()}
 if(id==='query')$('matches').innerHTML=found(value);
 if(id==='amount'){
   const b=get(active),n=+value;
   $('form-error').textContent='';
   $('math').textContent=!value||pending(b)?'原余量 '+remain(b):n<0||n>b.amount?'请核对数量':(modal==='return'?'本次减少 ':'取用后剩余 ')+Number((b.amount-n).toFixed(6))+' '+b.unit;
 }
});
document.addEventListener('change',({target:el})=>{
 const {id,value}=el;
 if(['ledgerCab','filter','floor','cab','reportCab','reportFloor'].includes(id)){
  state[id]=value;state.pg=1;if(id==='cab'||id==='ledgerCab')state.floor='';if(id==='reportCab')state.reportFloor='';render()
 }
 if(id==='photos'||id==='camera'||id==='supplement'){const files=[...el.files];el.value='';guarded(()=>uploadPhotos(files,id==='supplement'))}
 if(id==='xlsx'){const file=el.files[0];el.value='';guarded(()=>upload(file))}
 if(id==='unknown'){$('amount').disabled=el.checked;$('amount').value='';$('math').textContent=el.checked?'归还后余量标为待核实':'原余量 '+remain(get(active));$('form-error').textContent=''}
});
document.addEventListener('dragover',e=>e.preventDefault());
document.addEventListener('drop',e=>{
 e.preventDefault();if($('photos')&&!modal)guarded(()=>uploadPhotos([...e.dataTransfer.files]));
 if($('xlsx')&&!modal)guarded(()=>upload(e.dataTransfer.files[0]))
});
document.addEventListener('keydown',e=>{
 if(!db||busy)return;
 if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='k'){e.preventDefault();if(!modal)finder()}
 if(e.key==='Escape'){if(modal)cancelReview();else if(document.body.classList.contains('phone'))handle('device')}
 if(e.key==='Enter'&&!e.isComposing&&!e.repeat){
  if(e.target.id==='amount'){e.preventDefault();guarded(()=>commit(modal))}
  if(e.target.id==='query'){e.preventDefault();go('inventory',{term:e.target.value})}
 }
});
guarded(async()=>{if(await refresh())render()})
