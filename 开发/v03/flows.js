function openModal(id,heading,body,foot='',wide=false){
 $('toast').classList.remove('show');modal=id;document.body.classList.add('modal-open');
 $('layer').innerHTML=`<div class="shade"><section role="dialog" aria-modal="true" aria-label="${heading}" class="dialog ${wide?'wide':''}"><div class="section-title"><h2>${heading}</h2>${btn('close','','x','iconbtn','aria-label="关闭"')}</div><div class="dialog-body">${body}</div>${foot?`<div class="dialog-foot">${foot}</div>`:''}</section></div>`;
 $('app').inert=true;
 ($('layer').querySelector('[autofocus]')||$('layer').querySelector('button')).focus({preventScroll:true})
}
function closeModal(){releaseCamera();modal='';$('app').inert=false;$('layer').innerHTML='';document.body.classList.remove('modal-open')}
const infoBox=text=>`<div class="info">${ic('info',17)}<span>${text}</span></div>`;
function summary(b){return `<div class="summary"><div>${bottle(b)}</div><section><h2>${esc(b.name)} ${b.archived?badge('已归档','orange'):status(b)}</h2><p>${b.id} · ${loc(b)}</p><p>当前余量 <b>${remain(b)}</b></p></section></div>`}
function detail(id){
 const b=get(id);active=id;
 const entries=[['厂家',b.brand],['批号',b.batch],['英文名',b.en],['CAS 号',b.cas],['分子式',b.formula],['规格',b.cap+' '+b.unit],['纯度 / 等级',b.grade],['有效期',b.exp],['数据来源',b.source],['备注',b.note]];
 openModal('detail','试剂详情',summary(b)+
 (admin&&!b.archived&&!b.loan?'<div class="actions editTools">'+btn('edit:'+b.id,'编辑档案','pencil','link')+btn('archive:'+b.id,'归档','archive','link')+'</div>':'')+
 (b.loan?infoBox(`${esc(b.loan.by)} 于 ${timeText(b.loan.at)} 借出此瓶`):'')+`<dl>${entries.map(([k,v])=>`<div><dt>${k}</dt><dd>${esc(v||'待核实')}</dd></div>`).join('')}</dl>
 ${propertyDetail(b)}<h3>最近记录</h3>${activity(db.events.filter(e=>e.id===id))}`,
 bottleActions(b));
}
function take(id,mode){
 const b=get(id);active=id;
 if(!b||!!b.loan!==(mode==='return'))return toast('瓶子状态已变化，请重新选择');
 const ret=mode==='return',borrow=mode==='borrow',check=mode==='reconcile';
 openModal(mode,check?'核实余量':ret?'登记归还':borrow?'整瓶借出':'现场取用',
 summary(b)+(check?'':ret?infoBox(`借用人 ${esc(b.loan.by)}，归还到 ${loc(b)}。`):tabs([['use:'+id,'现场取用'],['borrow:'+id,'整瓶借出']],mode+':'+id,'mode'))+
 (borrow?infoBox('借出后标记为使用中，归还时再核对余量。'):`<label class="field">${check?'当前实际余量':ret?'归还后实际余量':'本次使用量'}（${b.unit}）<input id="amount" inputmode="decimal" type="number" min="0" step="any" placeholder="请输入数量" autofocus></label>
 ${ret?`<label class="check"><input type="checkbox" id="unknown"> 暂时无法核实余量</label>`:''}
 <p id="math">${pending(b)?'上次余量待核实':`账面余量 ${remain(b)}`}</p>`)+`<p class="error" id="form-error"></p>`,
 btn('close','取消')+btn('commit:'+mode,check?'确认余量':ret?'确认归还':borrow?'确认借出':'确认取用','check','primary'))
}
function err(text){
 const el=$('form-error');
 if(!el)return toast(text);
 el.textContent=text;
 el.scrollIntoView({block:'nearest'})
}
function found(q){
 return findBottles(q).slice(0,8).map(b=>`<button class="match" data-do="detail:${b.id}"><span class="mini">${bottle(b)}</span><div><strong>${esc(b.name)}</strong><small>${b.id} · ${loc(b)}</small></div>${status(b)}${ic('chevron-right',15)}</button>`).join('')||empty('没有匹配的瓶号或试剂')
}
function finder(){
 openModal('search','查找试剂',`<label class="search">${ic('search')}<input autofocus id="query" aria-label="查找试剂" placeholder="输入试剂名、瓶号、CAS 号或位置"></label><div id="matches">${found('')}</div>`)
}

function bottleActions(b){
 if(b.archived)return admin?btn('restore:'+b.id,'恢复在柜','undo-2','primary'):btn('close','关闭');
 if(!canUse||b.loan&&!admin&&b.loan.by!==person)return btn('close','关闭');
 if(b.loan)return btn('return:'+b.id,'登记归还','undo-2','primary');
 return btn('borrow:'+b.id,'整瓶借出','arrow-up-right')+(pending(b)?(admin?btn('reconcile:'+b.id,'核实余量','check-check','primary'):''):btn('use:'+b.id,'现场取用','pipette','primary'));
}
function gettingStarted(){
 return `<section class="card start"><span class="tile green">${ic('archive',29)}</span><h2>${admin?'从第一瓶试剂开始':'尚未建立试剂柜'}</h2><p>${admin?'登记第一瓶时填写房间、柜号与层位，系统会自动建立对应位置。已有台账也可以批量导入。':'管理员登记后，即可按试剂名称或存放位置查询。'}</p><div class="actions">${admin?btn('cabinet','设置试剂柜','archive')+btn('new','登记第一瓶','plus','primary'):''}</div></section>`
}
const input=(key,title,value='',extra='',type='text')=>`<label class="field">${title}<input name="${key}" type="${type}" value="${esc(value)}" ${extra}></label>`;
const formEnd='<p class="error" id="form-error" role="alert"></p></form>';
const formStart=(id='editor')=>`<form id="${id}">`;
const submit=(title,id='editor')=>`<button class="btn primary" form="${id}">${ic('check',17)}${title}</button>`;
const fields=(data,html)=>formStart()+`<input type="hidden" name="op" value="${data}"><div class="inputs">${html}</div>`+formEnd;
const errorLine='<p class="error" id="form-error" role="alert"></p>';
function positions(b,cabinet=false){
 const [room='',cab='']=state.cab.split(' / ');
 return input('room','房间 *',b.room??room,'list="rooms" required maxlength="24" placeholder="如 302"')+input('cabinet','柜号 *',b.cabinet??cab,'list="cabs" required maxlength="24" placeholder="如 A01"')+
 `<datalist id="rooms">${[...new Set(db.locations.map(x=>x.room))].map(t=>opt(t,t,null)).join('')}</datalist><datalist id="cabs">${[...new Set(db.locations.map(x=>x.cabinet))].map(t=>opt(t,t,null)).join('')}</datalist>`+
 input(cabinet?'levels':'floor',cabinet?'总层数 *':'层位 *',b.floor??(cabinet?3:state.floor||1),'required min="1" max="30" step="1"','number')
}
function editBottle(id){
 const b=get(id)||{};active=id;
 const html=fields(id?'edit':'new',bottleInputs(b,id)+propertyInputs(db.extra[id]||{}));
 openModal('bottle',id?'编辑试剂档案':'新增试剂',html,btn('close','取消')+submit(id?'保存更改':'确认入库'),true)
}
function bottleInputs(b,id,photo=false){
 return input('name','试剂名称 *',b.name,(photo?'':'autofocus ')+'required maxlength="100" placeholder="中文名或标签名称"')+
 input('id','独立瓶号',b.id,id?'readonly':'maxlength="40" placeholder="留空自动生成"')+
 input('cas','CAS 号',b.cas,'placeholder="可留空，填写时校验"')+input('en','英文名',b.en)+
 input('cap','标称规格 *',b.cap,'required min="0.000001" step="0.000001"','number')+
 `<label class="field">单位<select name="unit" required>${photo?opt("","请选择单位",b.unit):""}${['mg','g','kg','μL','mL','L'].map(t=>opt(t,t,b.unit||(photo?'':'g'))).join('')}</select></label>`+
 input('amount','实际余量',b.amount,'placeholder="留空标为待核实" min="0" step="0.000001"','number')+
 input('exp','有效期',b.exp,'','date')+positions(b)+input('grade','纯度 / 等级',b.grade)+
 input('formula','分子式',b.formula)+input('brand','厂家',b.brand)+input('batch','批号',b.batch)+input('note','备注',b.note,'maxlength="400"')
}
function archiveAction(id,op){
 active=id;
 const label=op==='restore'?'恢复':'归档';
 openModal('bottle',label+'试剂',summary(get(id))+infoBox('归档保留瓶号和全部流水，可从试剂台账的「已归档」筛选中恢复。')+
 fields(op,input('reason',label+'原因 *','','required maxlength="80" autofocus')),btn('close','取消')+submit('确认'+label))
}
function cabinetForm(){
 openModal('cabinet','设置试剂柜',infoBox('新建试剂柜，或输入相同房间和柜号扩展层数。')+fields('cabinet',positions({room:'',cabinet:''},true)),btn('close','取消')+submit('保存柜层'))
}
function profile(){
 openModal('profile','我的实验室',`<div class="summary"><span class="avatar">${esc(person[0])}</span><section><h2>${esc(person)}</h2><p>${roles[db.user.role]} · 本地台账 V0.3</p></section></div>
 <div class="menu-links">${btn('mine','我借出的试剂','arrow-left-right')}${admin?btn('users','成员管理','user-round'):''}${btn('ai:open','个人大模型 API','settings-2')}${btn('ai:paste','整理标签文字','scan')}${btn('password','更改密码','settings-2')}${btn('reload','刷新台账','refresh-cw')}${btn('help','使用帮助','circle-help')}${btn('logout','退出登录','log-out')}</div>`)
}
function users(){
 openModal('users','成员管理',`<div class="users">${db.accounts.map((u,i)=>`<div><strong>${esc(u.name)}</strong>${badge(roles[u.role],u.active?'blue':'orange')}${u.name===person?'当前账号':btn('toggle:'+i,u.active?'停用':'启用','','link')}</div>`).join('')}</div><h3>添加成员</h3>`+fields('add',
 input('name','登录名','','maxlength="24" required autocomplete="off"')+input('password','初始密码','','minlength="8" required autocomplete="new-password"','password')+
 '<label class="field">角色<select name="role"><option value="member">成员</option><option value="viewer">只读</option><option value="admin">管理员</option></select></label>')+
 infoBox('管理员可维护库存、导入和管理账号。成员可取用和借还自己的试剂。只读账号可查看和导出。'),submit('添加成员'))
}
function help(){
 openModal('help','使用帮助',`<h3>新增与盘点</h3><p>管理员可在台账新增、编辑和归档。新增时瓶号留空自动生成。余量不明请留空，由管理员核实。</p><h3>批量整理旧表</h3><p>下载 Excel 模板，逐瓶填写。预览时检查重复和错误行，确认入库后可从报表下载含独立瓶号的台账。</p><h3>借还和取用</h3><p>按 Ctrl K 搜索瓶号，现场取用填写消耗量，整瓶归还填写剩余量。</p><h3>拍照建账</h3><p>管理员可上传单瓶标签。每张新建一条草稿，同一瓶的背标请在草稿内补拍。核对原图后确认入库。</p>${infoBox('本地单机版 · 非学校官方系统。数据保存到本机 SQLite，切换账户前请退出登录。')}</p>`,btn('close','知道了','','primary'))
}
