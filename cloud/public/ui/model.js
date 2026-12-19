const $=id=>document.getElementById(id);
const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const ic=(name,size=18)=>`<svg class="icon" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${icons[name]||''}</svg>`;
const pad=x=>String(x).padStart(2,'0');
const dateText=t=>{const d=new Date(t);return `${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}`};
const timeText=t=>dateText(t)+' '+new Date(t).toTimeString().slice(0,5);
const day=86400000;
let db,person,cabinets,admin,canUse;
const roles={admin:'管理员',member:'成员',viewer:'只读'};
const loc=b=>b.cab+' 柜 · 第 '+b.floor+' 层';
const get=id=>db.map.get(id);
const low=b=>b.amount!=null&&b.amount<=b.cap*.15;
const near=b=>b.exp&&b.exp<=dateText(Date.now()+30*day);
const pending=b=>b.amount==null;
const warn=b=>low(b)||near(b)||pending(b);
const remain=b=>pending(b)?'待核实':b.amount+' '+b.unit;
const allFilters={archived:['已归档',()=>true],all:['全部',()=>true],out:['借出中',b=>!!b.loan],in:['在柜',b=>!b.loan],low:['低库存',low],near:['临期或过期',near],uncertain:['余量待核实',pending],warn:['全部预警',warn]};
const findBottles=(q='',filter='all',cab='',floor='')=>(filter==='archived'?db.archived:db.bottles).filter(b=>(!cab||b.cab===cab)&&(!floor||b.floor==floor)&&allFilters[filter][1](b)&&
 [b.name,b.en,b.cas,b.formula,b.id,b.id.slice(4),b.batch,b.brand,b.cab,loc(b),b.loan?.by].join(' ').toLowerCase().replace(/\s/g,'').includes(q.trim().toLowerCase().replace(/\s/g,'')));
const state={page:'home',cab:'',floor:'',term:'',filter:'all',ledgerCab:'',pg:1,preview:'all',history:'out',report:'inventory',reportCab:'',reportFloor:'',scan:'',review:0};
let drafts=[],modal='',active='',backPage='',noticeTimer;
const nav={scan:['拍照建账','scan-text'],home:['工作台','layout-dashboard'],inventory:['试剂台账','flask-conical'],cabinets:['试剂柜','archive'],records:['借还记录','arrow-left-right'],review:['Excel 导入','file-down'],alerts:['预警中心','bell'],reports:['报表导出','file-spreadsheet']};
function when(t){const m=Math.floor((Date.now()-t)/60000);return m<1?'刚刚':m<60?m+' 分钟前':m<1440?Math.floor(m/60)+' 小时前':dateText(t).slice(5)}
function toast(text){$('toast').textContent=text;$('toast').classList.add('show');clearTimeout(noticeTimer);noticeTimer=setTimeout(()=>$('toast').classList.remove('show'),3000)}
function selected(a,b){return String(a)===String(b)?'selected':''}
function opt(v,t,current){return `<option value="${esc(v)}" ${selected(v,current)}>${esc(t)}</option>`}
const cabOpts=(v,all=true)=>(all?opt('','全部试剂柜',v):'')+cabinets.map(c=>opt(c,c+' 号柜',v)).join('');
const floorOpts=(v,all=true)=>(all?opt('','全部层位',v):'')+levels(state.page==='reports'?state.reportCab:state.page==='cabinets'?state.cab:state.ledgerCab).map(n=>opt(n,`第 ${n} 层`,v)).join('');
function btn(id,text,icon='',cls='',attr=''){return `<button type="button" class="btn ${cls}" data-do="${id}" ${attr}>${icon?ic(icon,17):''}${text}</button>`}
function badge(label,color='green'){return `<span class="pill ${color}">${label}</span>`}
function status(b){return b.loan?badge('借出中','blue'):pending(b)?badge('待核实','purple'):low(b)?badge('低库存','orange'):badge('在柜','green')}
function flags(b){return (low(b)?badge('低库存','orange'):'')+(near(b)?badge(b.exp<dateText(Date.now())?'已过期':'即将到期','orange'):'')+(pending(b)?badge('余量待核实','purple'):'')}


function levels(cab){
 const max=Math.max(1,...db.locations.filter(c=>!cab||c.room+' / '+c.cabinet===cab).map(c=>c.levels));
 return Array.from({length:max},(_,i)=>i+1)
}
function operation(b){
 if(b.archived)return 'detail';
 if(!canUse||b.loan&&!admin&&b.loan.by!==person||!b.loan&&pending(b)&&!admin)return 'detail';
 return b.loan?'return':pending(b)?'reconcile':'use'
}
function operationBtn(b){
 const op=operation(b);
 return btn(op+':'+b.id,({detail:'详情',return:'归还',reconcile:'核实',use:'取用'})[op],'','link')
}

