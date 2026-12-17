import {intersect,cylinder,disk,normal,sample} from './geometry.js'
export const specs={
  pulse:{name:'弦波塔',cost:3,r:2.4,damage:10,desc:'半径 2.4 格的球域，每秒对一个目标造成 10 点伤害。'},
  axis:{name:'贯轴塔',cost:4,r:.45,length:8,period:.8,damage:9,desc:'沿瞄准方向贯穿 8 格，半径 0.45 格。每 0.8 秒对束内所有目标造成 9 点伤害。'},
  plane:{name:'截面塔',cost:2,r:2.8,desc:'垂直于法向的圆盘，半径 2.8 格。敌人穿过时减速 40%，持续 2 秒。重复触发刷新时长。'}
}
const eps=1e-8
export const spent=towers=>towers.reduce((sum,t)=>sum+specs[t.type].cost,0)
export function coverage(t,p){
  const {r,length}=specs[t.type]
  if(t.type==='pulse')return intersect(p,t.at,r)
  const n=normal(t)
  if(!n.some(Boolean))return {spans:[],windows:[],seconds:0,cuts:[]}
  return t.type==='axis'?cylinder(p,t.at,n,r,length):disk(p,t.at,n,r)
}
export function valid(level,towers){
  const errors=[]
  if(!towers.length)errors.push('尚未部署防御塔')
  if(spent(towers)>level.budget)errors.push('能量不足')
  for(const [i,t] of towers.entries()){
    if(!level.types.includes(t.type))errors.push('本关不可用')
    if(![t.at,t.aim].every(a=>a.every((v,j)=>Number.isInteger(v)&&v>=level.bounds[j][0]&&v<=level.bounds[j][1])))errors.push('超过部署边界')
    if(level.paths.some(p=>intersect(p,t.at,0).distance<level.clearance))errors.push('塔位与航线过近')
    if(towers.some((q,j)=>j!==i&&String(q.at)===String(t.at)))errors.push('塔位重叠')
    if(t.type!=='pulse'&&String(t.aim)===String(t.at))errors.push('方向点与塔心重合')
  }
  return errors[0]||''
}

// Map time along an unimpeded path to combat time, including repeated slow fields.
function motion(p,areas,start){
  const cuts=areas.flatMap((a,i)=>(a.cuts||[]).map(c=>({...c,i}))).sort((a,b)=>a.time-b.time)
  const pieces=[]
  let t=start,s=0,until=0
  function advance(to){
    while(to-s>eps){
      const rate=t<until-eps?.6:1
      const dt=Math.min((to-s)/rate,rate<1?until-t:Infinity)
      pieces.push({t,s,rate,end:t+dt})
      t+=dt
      s+=dt*rate
    }
  }
  for(const c of cuts){
    advance(c.time)
    c.t=t
    until=t+2
  }
  advance(p.length/p.speed)
  function world(time){
    const k=pieces.find(k=>k.s+(k.end-k.t)*k.rate>=time-eps)||pieces.at(-1)
    return k.t+(time-k.s)/k.rate
  }
  const ranges=areas.map(a=>a.windows.map(([a,b])=>[world(a),world(b)]))
  return {pieces,arrival:t,ranges,cuts}
}
export function frame(e,t){
  const k=e.pieces.find(k=>k.end>t)||e.pieces.at(-1)
  const move=sample(e.p,k.s+Math.max(0,t-k.t)*k.rate)
  let hp=e.max
  for(const hit of e.hits){
    if(hit.start>t)break
    hp-=hit.damage*(hit.end===hit.start?1:Math.min(1,(t-hit.start)/(hit.end-hit.start)))
  }
  return {...move,hp:Math.max(0,hp),slow:k.rate<1}
}

// Resolve changes of range, salvos, arrivals and deaths in chronological order.
// Between adjacent events the set of targets is constant and HP is linear.
export function simulate(level,wave,towers,hp=level.life){
  const invalid=valid(level,towers)
  if(invalid)throw Error(invalid)
  const zones=level.paths.map(p=>towers.map(t=>coverage(t,p)))
  const enemies=[],events=[],pulses=[],axes=[]
  towers.forEach((t,i)=>(t.type==='pulse'?pulses:t.type==='axis'?axes:[]).push(i))
  const times=new Set()
  function spawn({route,hp:startHP,time,children}){
    const j=level.paths.findIndex(p=>p.id===route),p=level.paths[j]
    const e={id:enemies.length,p,max:startHP,hp:startHP,start:time,children,hits:[],busy:0,
      ...motion(p,zones[j],time),state:'alive',end:Infinity}
    enemies.push(e)
    times.add(time)
    times.add(e.arrival)
    for(const [a,b] of e.ranges.flat()) { times.add(a);times.add(b) }
    for(const c of e.cuts)times.add(c.t)
  }
  level.waves[wave].forEach(spawn)
  let now=0,salvo=0,life=hp
  const active=e=>e.start<=now+eps&&e.state==='alive'
  const inside=(e,i)=>e.ranges[i].some(([a,b])=>a<=now+eps&&b>now+eps)
  function finish(e,state){
    e.state=state
    e.end=now
    events.push({t:now,e,state})
  }
  function damage(e,i,start,amount){
    const hit={start,end:now,damage:Math.min(e.hp,amount),i}
    e.hits.push(hit)
    e.hp-=hit.damage
    if(e.hp<eps){
      e.hp=0
      finish(e,'kill')
    }
  }
  while(life>0&&enemies.some(e=>e.state==='alive')){
    for(const e of enemies.filter(active)){
      if(e.arrival>now+eps)continue
      if(e.children){
        finish(e,'split')
        for(const child of e.children)spawn({...child,time:now})
      }else{
        finish(e,'leak')
        if(--life===0)break
      }
    }
    if(!life)break
    const live=enemies.filter(active)
    for(const e of live){
      for(const cut of e.cuts)if(Math.abs(cut.t-now)<eps)events.push({t:now,e,state:'plane',i:cut.i})
    }
    if(axes.length&&salvo*specs.axis.period<=now+eps){
      salvo++
      for(const i of axes){
        const targets=live.filter(e=>active(e)&&inside(e,i))
        if(targets.length)events.push({t:now,i,state:'axis'})
        for(const e of targets)damage(e,i,now,specs.axis.damage)
      }
    }
    if(!enemies.some(e=>e.state==='alive'))break
    for(const v of times)if(v<=now+eps)times.delete(v)
    let next=Math.min(...times,axes.length?salvo*specs.axis.period:Infinity)
    const targets=new Map(),waiting=new Set()
    for(const i of pulses){
      const list=live.filter(e=>active(e)&&inside(e,i))
      list.sort((a,b)=>(towers[i].heavy?b.max-a.max:0)||a.arrival-b.arrival||a.start-b.start||a.id-b.id)
      if(!list.length)continue
      const target=list.shift()
      for(const other of list)waiting.add(other)
      if(!targets.has(target))targets.set(target,[])
      targets.get(target).push(i)
    }
    for(const [e,ids] of targets)next=Math.min(next,now+e.hp/(specs.pulse.damage*ids.length))
    if(!Number.isFinite(next)||next<=now)throw Error('Non-advancing battle clock')
    const from=now
    now=next
    for(const e of waiting)if(!targets.has(e))e.busy+=now-from
    for(const [e,ids] of targets){
      for(const i of ids)if(active(e))damage(e,i,from,(now-from)*specs.pulse.damage)
    }
  }
  return {enemies,events,life,won:life>0,duration:now,kills:events.filter(a=>a.state==='kill').length,
    leaks:events.filter(a=>a.state==='leak').map(a=>a.e)}
}
