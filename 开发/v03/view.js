const title=(heading,desc='',actions='')=>`<div class="page-title"><div><h1>${heading}</h1>${desc?`<p>${desc}</p>`:''}</div><div class="actions">${actions}</div></div>`;
const tabs=(pairs,val,cmd)=>`<div class="tabs">${pairs.map(([k,v])=>btn(cmd+':'+k,v,'',k===val?'chosen':'')).join('')}</div>`;
const more=(cmd,text='查看全部')=>btn(cmd,text+ic('chevron-right',15),'','link');
const coverActions=()=>admin?btn('go:scan','拍照建账','camera')+btn('new','新增试剂','plus','primary'):btn('search','查找试剂','search','primary');
function shell(){
 const navItem=k=>btn('go:'+k,nav[k][0]+(k==='alerts'?`<small class="count">${db.bottles.filter(warn).length}</small>`:''),nav[k][1],state.page===k?'active':'');

 return `${artDefs()}<aside>${logo()}
 <div class="side-nav">${navItem('home')}<h5>试剂管理</h5>${['inventory','cabinets','records',...(admin?['scan','review']:[])].map(navItem).join('')}
 <h5>统计与提醒</h5>${navItem('alerts')}${navItem('reports')}</div>
 <div class="side-bottom"><div class="motto"><span>博学而笃志</span><span>切问而近思</span></div>${btn('help','使用帮助','circle-help')}
 <div class="demo"><span><i></i>本地台账</span><small>V0.4</small><button data-do="reload" title="刷新台账" aria-label="刷新台账">${ic('refresh-cw',15)}</button></div></div></aside>
 <div class="workspace"><header>
 <div class="lab">${ic('building-2',19)}<strong>复旦大学药学院</strong><span class="separator"></span>试剂管理</div>
 <div class="small-brand">${logo()}<small>V0.4</small></div>
 <button class="quick" data-do="search" aria-label="全局搜索">${ic('search',17)}<span>搜索试剂、CAS 号或位置</span><kbd>Ctrl K</kbd></button>
 <button class="round device" data-do="device" title="切换手机预览" aria-label="切换手机预览">${ic('smartphone',20)}</button>
 <button class="round notif" data-do="go:alerts" title="预警中心" aria-label="预警中心">${ic('bell',20)}${db.bottles.some(warn)?'<i></i>':''}</button>
 <button class="profile" data-do="go:profile" title="我的"><span class="avatar">${esc(Array.from(person)[0])}</span><span>${esc(person)}</span>${ic('chevron-right',15)}</button>
 </header><main>${pages[state.page]()}</main></div>
 <nav>${[['home','工作台','layout-dashboard'],['inventory','台账','flask-conical'],['capture',admin?'新增':'搜索',admin?'plus':'search'],['records','借还','arrow-left-right'],['profile','我的','user-round']].map(([k,l,i])=>
  btn(k==='capture'?k:'go:'+k,l,i,k==='capture'?'shutter':k===state.page?'active':'',k===state.page?'aria-current="page"':'')).join('')}</nav>
 <button class="exit-device" data-do="device">${ic('monitor',18)} 返回电脑视图</button>`;
}
function metrics(){
 const data=[
 ['试剂种类',new Set(db.bottles.map(b=>b.cas||b.name)).size,'种','list:all'],
 ['库存总数',db.bottles.length,'瓶','go:cabinets'],
 ['借出中',db.bottles.filter(b=>b.loan).length,'瓶','go:records'],
 ['库存预警',db.bottles.filter(warn).length,'项','go:alerts']];
 return `<div class="metrics">${data.map(([t,v,u,cmd],i)=>`<button class="card metric" data-do="${cmd}"><div>${t}</div><strong>${v}</strong> ${u}${engraving(i)}</button>`).join('')}</div>`;
}
function shelving(cab,full=false){
 return `<div class="rack ${full?'big':''}">${levels(cab).map(n=>{
 const bs=findBottles('','all',cab,n);
 return `<div class="shelf"><button class="tier" title="查看第 ${n} 层" data-do="floor:${n}">${n} 层</button><div class="row-bottles">
 ${bs.map(b=>`<button class="slot ${b.loan?'away':''}" data-do="detail:${b.id}" title="${esc(b.name+' · '+b.id+' · '+(b.loan?b.loan.by+'借出':remain(b)))}" aria-label="${esc(b.name+' '+b.id)}">${bottle(b)}<i class="${b.loan?'blue':low(b)?'orange':pending(b)?'purple':'green'}"></i></button>`).join('')}</div></div>`
 }).join('')}</div>`;
}
function cupboard(full=false){
 if(!cabinets.length)return gettingStarted();
 return `<section class="card cupboard"><div class="section-title"><h2>${full?'柜内分布':'试剂柜概览'}</h2><div class="actions"><select class="compact" aria-label="选择试剂柜" id="cab">${cabOpts(state.cab,false)}</select>${!full?btn('go:cabinets','','expand','iconbtn','title="展开试剂柜" aria-label="展开试剂柜"'):''}</div></div>
 ${shelving(state.cab,full)}<div class="legend"><span><i class="green"></i>在柜</span><span><i class="blue"></i>借出中</span><span><i class="orange"></i>低库存</span>${db.bottles.some(pending)?'<span><i class="purple"></i>待核实</span>':''}<em>点击试剂瓶查看详情</em></div></section>`
}
function activity(events,home=false){
 return `<div class="activity ${home?'feed':''}">${events.map(e=>{
 const b=get(e.id),[c,i]=({'编辑':['blue','pencil'],'归档':['orange','archive'],'恢复':['green','undo-2'],'入库':['green','package-check'],'借出':['blue','arrow-up-right'],'归还':['purple','undo-2'],'取用':['orange','pipette'],'核实':['green','check-check']})[e.act];
 return `<button data-do="detail:${b.id}"><span class="tile ${c}">${ic(i,18)}</span><div><strong>${esc(e.by)} <span>${e.act}了</span> ${esc(b.name)}</strong><small>${b.id}　·　${esc(home?loc(b):e.note)}</small></div><time>${home?when(e.t):timeText(e.t)}</time></button>`
 }).join('')||empty('暂无使用记录')}</div>`
}
const empty=(text='没有符合条件的试剂')=>`<div class="empty">${ic('inbox',32)}<p>${text}</p></div>`;
function table(bs,mode=''){
 if(!bs.length)return empty();
 return `<div class="table-wrap"><table class="stock"><thead><tr>${['试剂名称','瓶号','存放位置','当前余量 / 规格',mode==='alert'?'预警原因':mode==='loan'?'借用人':'状态','操作'].map(t=>`<th>${t}</th>`).join('')}</tr></thead>
 <tbody>${bs.map(b=>`<tr data-do="detail:${b.id}"><td><button data-do="detail:${b.id}" class="entry"><span class="mini">${bottle(b)}</span><div><strong>${esc(b.name)}</strong><small>${esc(b.cas||'CAS 待核实')}</small><small class="mob">${esc(b.id)} · ${loc(b)}</small></div></button></td>
 <td>${b.id}</td><td>${loc(b)}</td><td><b>${remain(b)}</b> <small>/ ${b.cap} ${b.unit}</small></td>
 <td>${b.archived?badge('已归档','orange'):mode==='alert'?flags(b):mode==='loan'?esc(b.loan.by)+`<small class="loan-date">${when(b.loan.at)}</small>`:status(b)}</td>
 <td>${operationBtn(b)}</td></tr>`).join('')}</tbody></table></div>`
}
function home(){
 const d=new Date();
 return `<section class="overview"><div class="campus"></div>${molecule()}<div class="lead"><h1>实验室概览</h1><time>${d.getFullYear()} 年 ${d.getMonth()+1} 月 ${d.getDate()} 日　星期${'日一二三四五六'[d.getDay()]}</time></div><div class="actions">${coverActions()}</div></section>
 ${metrics()}<div class="mid">${cupboard()}<section class="card recent"><div class="section-title"><h2>最近动态</h2>${more('history')}</div>${activity(db.events.slice(0,5),true)}</section></div>
 <section class="card peek"><div class="section-title"><h2>试剂台账</h2>${tabs([['all','全部'],['out','借出中'],['low','低库存']],state.preview,'peek')}${more('list:'+state.preview)}</div>${table(findBottles('',state.preview).slice(0,5))}</section>`
}
function inventory(){
 const alert=state.page==='alerts';
 return title(alert?'预警中心':'试剂台账',alert?'低库存阈值为标称规格的 15% · 临期范围为 30 天':'按瓶管理库存，查看位置、余量与借还状态',alert?btn('go:reports','报表导出','file-spreadsheet'):coverActions())+`<section class="card ledger">
 <div class="toolbar"><label class="search">${ic('search',17)}<input id="term" aria-label="搜索试剂" placeholder="名称、CAS 号、瓶号或位置" value="${esc(state.term)}"></label>
 <select id="ledgerCab" aria-label="筛选柜号">${cabOpts(state.ledgerCab)}</select><select id="floor" aria-label="筛选层位">${floorOpts(state.floor)}</select>
 <select id="filter" aria-label="筛选状态">${(alert?['warn','low','near','uncertain']:['all','in','out','low','near','uncertain','archived']).map(f=>opt(f,allFilters[f][0],state.filter)).join('')}</select>${btn('clear','重置','','link')}</div>
 <div id="result">${results()}</div></section>`;
}
function results(){
 const list=findBottles(state.term,state.filter,state.ledgerCab,state.floor), n=Math.max(1,Math.ceil(list.length/10));state.pg=Math.min(n,state.pg);
 return table(list.slice((state.pg-1)*10,state.pg*10),state.page==='alerts'?'alert':'')+`<div class="pagination"><span>共 ${list.length} 瓶</span>${btn('pg:-1','','chevron-left','iconbtn',`aria-label="上一页" ${state.pg===1?'disabled':''}`)}${state.pg} / ${n}${btn('pg:1','','chevron-right','iconbtn',`aria-label="下一页" ${state.pg===n?'disabled':''}`)}</div>`
}
function cabinetsPage(){
 if(!cabinets.length)return gettingStarted();
 const rows=findBottles('','all',state.cab,state.floor);
 return title('试剂柜','按房间、柜号及层位管理 · 共 '+cabinets.length+' 个试剂柜',admin?btn('cabinet','新增或扩展柜层','archive')+btn('new','新增试剂','plus','primary'):'')+cupboard(true)+`<section class="card peek"><div class="section-title"><h2>${state.cab} 号柜 · ${rows.length} 瓶</h2><select id="floor" aria-label="筛选层位">${floorOpts(state.floor)}</select></div>${table(rows)}</section>`
}
function records(){
 return title('借还记录','查看借出中的试剂与全部操作流水',btn('search','按瓶号查找','search','primary'))+`<section class="card"><div class="section-title">${tabs([['out','借出中'],['mine','我借出的'],['track','全部动态']],state.history,'history')}</div>${state.history==='track'?activity(db.events):table(findBottles('','out').filter(b=>state.history==='out'||b.loan.by===person),'loan')}</section>`
}
function profilePage(){
 const loans=db.bottles.filter(b=>b.loan?.by===person).length;
 const alerts=db.bottles.filter(warn).length;
 const tools=[
  ['go:cabinets',...nav.cabinets],
  ...(admin?[['go:scan',...nav.scan],['go:review',...nav.review]]:[]),
  ['go:alerts',...nav.alerts,alerts],['go:reports',...nav.reports],
  ...(admin?[['users','成员管理','user-round']]:[])
 ];
 const row=(action,label,icon,value='')=>`<button type="button" class="accountRow" data-do="${action}">${ic(icon,19)}<span>${label}</span>${value}${ic('chevron-right',16)}</button>`;
 return `<div class="accountPage">
 <div class="accountTitle"><h1>我的</h1>${btn('reload','刷新台账','refresh-cw','link')}</div>
 <section class="card accountIdentity" aria-label="个人信息">
  <div class="accountBanner"><div class="campus" aria-hidden="true"></div>
   <span class="accountAvatar" aria-hidden="true">${esc(Array.from(person)[0])}</span>
   <div class="accountName"><h2>${esc(person)}</h2>
    <p><span>${roles[db.user.role]}</span>${document.body.hasAttribute('data-windows')?'本地台账':'共享台账'}</p></div>
  </div>
  ${row('mine','我借出的试剂','arrow-left-right',`<strong>${loans} 瓶</strong>`)}
 </section>
 <section class="card accountTools"><h2>实验室管理</h2><div>
  ${tools.map(([action,label,icon,count])=>`<button type="button" data-do="${action}">
   <span>${ic(icon,22)}${count?`<small>${count>99?'99+':count}</small>`:''}</span>${label}
  </button>`).join('')}
 </div></section>
 <div class="accountGroups">
  <section class="card"><h2>AI 助手</h2>
   ${row('ai:open','个人大模型 API','settings-2')}
   ${row('ai:paste','整理标签文字','scan')}
  </section>
  <section class="card"><h2>账号与帮助</h2>
   ${row('password','更改密码','shield-check')}
   ${row('help','使用帮助','circle-help')}
  </section>
 </div>
 <button type="button" class="card accountExit" data-do="logout">${ic('log-out',17)}退出登录</button>
 </div>`
}
const pages={profile:profilePage,scan:()=>scanPage(),home,inventory,cabinets:cabinetsPage,records,alerts:inventory,reports:()=>reports(),review:()=>reviewPage()};
function render(){ $('app').innerHTML=shell() }
function go(page,params={}){
 closeModal();
 Object.assign(state,{page,pg:1,term:'',filter:page==='alerts'?'warn':'all',ledgerCab:'',floor:'',history:'out'},params);
 render();document.querySelector('.workspace').scrollTop=0;window.scrollTo(0,0);
}


