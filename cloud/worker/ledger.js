const units=['mg','g','kg','μL','mL','L']
const validLocation=/^[\p{L}\p{N} .()（）_-]{1,24}$/u
export const props=['concentration','acid','redox','hazard','acidRef','redoxRef','hazardRef']
export function check(ok,msg='参数有误',status=400){
 if(!ok)throw Object.assign(new Error(msg),{status})
}
export const clean=(v,max=100)=>{
 const s=String(v??'').trim()
 check(s.length<=max&&!/[\x00-\x08\x0b-\x1f]/.test(s),'内容过长或含控制字符')
 return s
}
export function position(d){
 const room=clean(d.room),cabinet=clean(d.cabinet),floor=Number(d.floor)
 check(validLocation.test(room)&&validLocation.test(cabinet),'请检查房间、柜号')
 check(Number.isInteger(floor)&&floor>0&&floor<=30,'层数应为 1–30')
 return {room,cabinet,floor,cab:room+' / '+cabinet}
}
function amount(x){
 const s=clean(x)
 check(/^\d{1,10}(\.\d{1,6})?$/.test(s)&&Number(s)<=1e9,'数量须为非负数字，最多六位小数')
 return Number(s)
}
export function normalize(d){
 let b=position(d)
 for(const k of ['name','en','cas','formula','brand','grade','batch','note','exp','unit',...props]) b[k]=clean(d[k],k==='note'?400:props.includes(k)?200:100)
 b.id=clean(d.id,40).toUpperCase()
 check(!b.id||/^[\p{L}\p{N}_][\p{L}\p{N}_.-]*$/u.test(b.id),'瓶号格式有误')
 check(b.name,'缺少试剂名称')
 if(b.cas){
  const digits=b.cas.replaceAll('-','').split('').reverse()
  check(/^\d{2,7}-\d\d-\d$/.test(b.cas)&&digits.reduce((n,x,i)=>n+i*Number(x),0)%10===Number(digits[0]),'CAS 校验未通过')
 }
 if(b.exp)check(/^\d{4}-\d\d-\d\d$/.test(b.exp)&&Number.isFinite(Date.parse(b.exp))&&new Date(b.exp).toISOString().slice(0,10)===b.exp,'有效期格式有误')
 b.unit=units.find(u=>u.toLowerCase()===b.unit.toLowerCase().replace('u','μ'))
 check(b.unit,'请选择规格单位')
 b.cap=amount(d.cap)
 b.amount=['','待核实','未知','—'].includes(clean(d.amount))?null:amount(d.amount)
 check(b.cap>0&&b.amount<=b.cap,'请检查规格与余量')
 for(const k of ['acid','redox','hazard'])check(!b[k]||b[k+'Ref'],'请注明化学性质对应的资料来源及版本')
 return b
}
export function adjust(b,d,user){
 const admin=user.role==='admin', op=d.op
 check(user.role!=='viewer'&&(admin||['use','borrow','return'].includes(op)),'没有操作权限',403)
 check(b.version===d.version,'记录已更新，请刷新后重试',409)
 check(!b.archived||op==='restore','该试剂已归档')
 check(!b.loan||op==='return','请先归还试剂')
 let act,note=''
 if(op==='borrow'){
  check(b.amount!==0,'试剂已用尽')
  b.loan={by:user.name,at:Date.now()};act='借出';note='整瓶借出'
 }else if(op==='return'){
  check(b.loan&&(admin||b.loan.by===user.name),'仅允许归还本人借用的试剂',403)
  const n=d.unknown===true?null:amount(d.amount)
  check(n<=(b.amount??b.cap),'归还余量超过借出前数量')
  b.amount=n;act='归还';note=b.loan.by+' · '+(n===null?'余量待核实':'剩余 '+n+' '+b.unit);b.loan=null
 }else if(op==='use'){
  const n=amount(d.amount)
  check(n>0&&b.amount!=null&&n<=b.amount,'请核对取用数量')
  b.amount=Number((b.amount-n).toFixed(6));act='取用';note='使用 '+n+' '+b.unit
 }else if(op==='reconcile'){
  const n=amount(d.amount)
  check(b.amount==null&&n<=b.cap,'请核对实际余量')
  b.amount=n;act='核实';note='核实为 '+n+' '+b.unit
 }else if(op==='edit'){
  const next=normalize(d)
  check(next.id===b.id,'瓶号不能更改')
  note=Object.keys(next).filter(k=>b[k]!==next[k]).map(k=>k+' '+(b[k]??'')+' → '+(next[k]??'')).join('、')
  check(note,'没有修改任何字段')
  Object.assign(b,next);act='编辑'
 }else{
  check(['archive','restore'].includes(op)&&Boolean(b.archived)===(op==='restore'))
  note=clean(d.reason,80);check(note,'请填写原因')
  b.archived=op==='archive';act=b.archived?'归档':'恢复'
 }
 b.version++
 return {act,note}
}
