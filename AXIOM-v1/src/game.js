import {createElement,LayoutGrid,BookOpen,ListOrdered,Lightbulb,Box,SquareDashed,PanelBottom,Plus,Minus,Scan,Radar,Grid3x3,Zap,Trash2,Undo2,MapPin,RotateCcw,X,Volume2,VolumeX,Heart,Play,Pause,ArrowRight,Crosshair,Target,Star,ChevronRight,Timer,Check} from 'lucide'
import {field} from './field.js'
import {simulate,specs,valid,spent,frame} from './battle.js'
import {levels,tower} from './levels.js'
import catalog from '../assets/catalog.json'

const $=q=>document.querySelector(q),all=q=>[...document.querySelectorAll(q)]
const icons={LayoutGrid,BookOpen,ListOrdered,Lightbulb,Box,SquareDashed,PanelBottom,Plus,Minus,Scan,Radar,Grid3x3,Zap,Trash2,Undo2,MapPin,RotateCcw,X,Volume2,VolumeX,Heart,Play,Pause,ArrowRight,Crosshair,Target,Star,ChevronRight,Timer,Check}
const icon=k=>createElement(icons[k]).outerHTML
all('[data-i]').forEach(el=>el.outerHTML=icon(el.dataset.i))
const pad=i=>String(i).padStart(2,'0')
const key='axiom:c1'
let save={current:0,missions:{},score:{},muted:false,volume:80,speed:1}
try{Object.assign(save,JSON.parse(localStorage.getItem(key)||'{}'))}catch{}
function store(){
  try{localStorage.setItem(key,JSON.stringify(save))}catch{}
}
const dlg=$('dialog')
const sounds=Object.fromEntries(SOUNDS.map(({id,url})=>[id,new Audio(url)]))
const mix={select:.34,deploy:.65,axis:.44,pulse:.36,plane:.54,clear:.81,breach:1}
function updateVolume(){
  for(const [id,a] of Object.entries(sounds))a.volume=save.muted?0:save.volume*mix[id]/100
  $('#mute').innerHTML=icon(save.muted||!save.volume?'VolumeX':'Volume2')
  $('#mute').title=save.muted?'取消静音':'静音'
  store()
}
function sound(id){
  if(save.muted||!save.volume)return
  const a=sounds[id]
  a.currentTime=0
  a.play().catch(()=>{})
}
$('#mute').onclick=()=>{save.muted=!save.muted;if(!save.volume)save.volume=80;updateVolume();sound('select')}
updateVolume()
let level,wave,life,slots,index,aim,undo=[],run,elapsed,paused,ended,previous=0,animation=0
let clock=performance.now(),nextHum=0
const reduced=matchMedia('(prefers-reduced-motion: reduce)')
const board=field($('#field'),{
  select:i=>select(i),
  move:p=>move(p),
  view:id=>all('#views button').forEach(b=>b.classList.toggle('on',b.id===id))
})
all('#views button').forEach(b=>b.onclick=()=>board.setView(b.id))
$('#reset').onclick=()=>board.setView('iso')
$('#more').onclick=()=>board.zoom(1.2)
$('#less').onclick=()=>board.zoom(1/1.2)
$('#range').onclick=e=>board.range(e.currentTarget.classList.toggle('on'))
$('#grid').onclick=e=>board.guides(e.currentTarget.classList.toggle('on'))
function close(){dlg.close()}
function pause(){
  if(run&&!ended){paused=true;buttons()}
}
function panel(title,subtitle,html,closable=true){
  pause()
  $('#close').hidden=!closable
  $('#content').innerHTML='<small>'+subtitle+'</small><h2>'+title+'</h2>'+html
  if(!dlg.open)dlg.showModal()
  dlg.scrollTop=0
}
$('#close').onclick=close
dlg.oncancel=e=>{if($('#close').hidden)e.preventDefault()}
dlg.onclick=e=>{
  const b=dlg.getBoundingClientRect()
  if(!$('#close').hidden&&(e.clientX<b.left||e.clientX>b.right||e.clientY<b.top||e.clientY>b.bottom))close()
}
document.addEventListener('visibilitychange',()=>{if(document.hidden)pause()})
function load(i,restart=false){
  close()
  level=levels[i]
  save.current=i
  if(restart)delete save.missions[i]
  board.rebuild(level)
  $('#chapter').textContent=pad(i+1)+'  /  '+level.english
  $('h1').textContent=level.name
  openWave(save.missions[i]?.wave??0)
}
function replaying(){
  return wave<(save.missions[level.index]?.wave??0)
}
function openWave(target){
  const progress=save.missions[level.index]
  if(target<0||target>(progress?.wave??0))return
  wave=target
  // Old saves only contain the current wave. Missing checkpoints use level defaults.
  const checkpoint=replaying()?progress.history?.[wave]:progress
  life=checkpoint?.life??level.life
  slots=structuredClone(checkpoint?.slots??level.initial)
  plan()
}
function plan(){
  close()
  run=null
  elapsed=previous=0
  paused=ended=aim=false
  index=slots.length?0:-1
  undo=[]
  board.preview(wave)
  $('#wave').textContent=(replaying()?'重玩 ':'波次 ')+pad(wave+1)+' / '+pad(level.waves.length)
  const reached=Math.max(wave,save.missions[level.index]?.wave??0)
  $('#segments').innerHTML=level.waves.map((_,i)=>'<i class="'+(i===wave?'on':i<reached?'done':'')+'"></i>').join('')
  hearts(life)
  render()
}
function hearts(count){
  $('#life').innerHTML=icon('Heart')+count+'<span> / '+level.life+'</span>'
}
function edit(fn){
  if(run)return
  undo.push({slots:structuredClone(slots),index,aim})
  if(undo.length>90)undo.shift()
  fn()
  render()
  sound('select')
}
function select(i,mode=false){
  if(run)return
  index=i
  aim=mode
  render()
}
function move(pt){
  if(run||!slots[index])return
  edit(()=>{slots[index][aim?'aim':'at']=pt})
}
function step(i,by){
  if(run||!slots[index])return
  const pt=slots[index][aim?'aim':'at'].slice()
  pt[i]+=by
  if(pt[i]>=level.bounds[i][0]&&pt[i]<=level.bounds[i][1])move(pt)
}
for(const [i,a] of ['X','Y','Z'].entries()){
  const block=document.createElement('div')
  block.className='step'
  block.innerHTML='<button title="'+a+' 减少">'+icon('Minus')+'</button><b><span>'+a+'</span><output></output></b><button title="'+a+' 增加">'+icon('Plus')+'</button>'
  block.firstChild.onclick=()=>step(i,-1)
  block.lastChild.onclick=()=>step(i,1)
  $('#coords').append(block)
}
$('#at').onclick=()=>select(index)
$('#aim').onclick=()=>select(index,true)
$('#sell').onclick=()=>edit(()=>{slots.splice(index,1);index=slots.length-1;aim=false})
$('#priority').onclick=()=>edit(()=>{slots[index].heavy=!slots[index].heavy})
$('#undo').onclick=()=>{
  if(!undo.length||run)return
  const old=undo.pop()
  slots=old.slots
  index=old.index
  aim=old.aim
  render()
}
function build(type){
  close()
  edit(()=>{
    const options=[[0,2,0],[-2,2,0],[2,2,0],[0,3,2],[-3,1,-2],[3,1,2]]
    const choices=options.map(pt=>tower(type,pt,[pt[0]+1,pt[1],pt[2]]))
    slots.push(choices.find(t=>!valid(level,[...slots,t]))||choices[0])
    index=slots.length-1
    aim=false
  })
  sound('deploy')
}
$('#buy').onclick=()=>{
  panel('建造防御塔','可用能量  '+(level.budget-spent(slots)),level.types.map(type=>{
    const s=specs[type]
    return '<button class="entry" data-build="'+type+'" '+(spent(slots)+s.cost>level.budget?'disabled':'')+'>'+GLYPHS[type]+'<div><b>'+s.name+'</b><p>'+s.desc+'</p></div><strong>'+icon('Zap')+s.cost+'</strong></button>'
  }).join(''))
  all('[data-build]').forEach(b=>b.onclick=()=>build(b.dataset.build))
}
function render(){
  const error=valid(level,slots),t=slots[index],energy=level.budget-spent(slots)
  const readings=board.place(slots,index,aim,error)
  $('#energy').textContent=energy+' / '+level.budget
  $('#edit').hidden=!t
  $('#slots').innerHTML=slots.map(({type},i)=>'<button title="'+(i+1)+' · '+specs[type].name+'" class="'+(i===index?'on':'')+'">'+GLYPHS[type]+'<span>'+specs[type].name+'</span><b>'+(i+1)+'</b></button>').join('')
  all('#slots button').forEach((b,i)=>b.onclick=()=>select(i))
  $('#buy').disabled=!level.types.some(k=>specs[k].cost<=energy)
  $('#undo').disabled=!undo.length
  $('#sell').disabled=!t
  $('#priority').hidden=t?.type!=='pulse'
  $('#priority').innerHTML=icon('Target')+(t?.heavy?'高血优先':'先到优先')
  if(t){
    $('#at').classList.toggle('on',!aim)
    $('#aim').hidden=t.type==='pulse'
    $('#aim').classList.toggle('on',aim)
    $('#aim').innerHTML=icon('Crosshair')+(t.type==='axis'?'瞄准':'法向')
    const point=aim?t.aim:t.at
    all('.step').forEach((el,i)=>{
      el.querySelector('output').textContent=point[i]
      el.firstChild.disabled=point[i]===level.bounds[i][0]
      el.lastChild.disabled=point[i]===level.bounds[i][1]
    })
  }
  $('#notice').textContent=error
  const count=level.waves[wave]
  $('#forecast').innerHTML='<div class="legend"><span>航线 · 数量</span><span>'+(t?.type==='plane'?'穿越次数':'基础覆盖')+'</span></div>'+level.paths.map((p,j)=>{
    const n=count.filter(e=>e.route===p.id||e.children?.some(c=>c.route===p.id)).length
    const r=readings[j]
    return '<div class="stat '+(n?'':'dim')+'"><b class="'+p.id+'">'+p.id+'</b><span>'+p.name+' ×'+n+'</span><strong>'+(!r?'—':t.type==='plane'?r.cuts.length+' 次':r.seconds.toFixed(2)+' s')+'</strong></div>'
  }).join('')
  buttons()
  if(replaying())return
  const progress=save.missions[level.index]??={under:true}
  Object.assign(progress,{wave,life,slots:structuredClone(slots)})
  store()
}
function buttons(){
  $('#state').textContent=!run?'部署中':ended?'结算':paused?'已暂停':'交战中'
  $('#fight').hidden=!run
  $('#loadout').hidden=!!run
  $('#live').hidden=!run
  $('#edit').hidden=!!run||!slots.length
  $('#start').disabled=!run&&!!valid(level,slots)
  $('#speed').textContent=save.speed+'×'
  $('#start').innerHTML=!run?icon('Play')+'开始波次':ended?icon('Check')+'结算':paused?icon('Play')+'继续':icon('Pause')+'暂停'
}

function stars(n){
  return '<span class="stars">'+[1,2,3].map(i=>'<i class="'+(n>=i?'earned':'')+'">'+icon('Star')+'</i>').join('')+'</span>'
}
function levelPicker(){
  panel('选择关卡','AXIOM  /  '+Object.keys(save.score).length+' OF 06',
    levels.map((l,i)=>'<button data-level="'+i+'" class="entry '+(i===level.index?'on':'')+'"><small>'+pad(i+1)+'</small><b>'+l.name+'</b><em>第 '+((save.missions[i]?.wave||0)+1)+' 波</em>'+stars(save.score[i]||0)+icon('ChevronRight')+'</button>').join('')+
    '<div class="mission-actions">'+(save.missions[level.index].wave?'<button id="pickWave">'+icon('ListOrdered')+'选择波次重玩</button>':'')+'<button id="restart">'+icon('RotateCcw')+'从第一波重开本关</button></div>')
  all('[data-level]').forEach(b=>b.onclick=()=>{const i=Number(b.dataset.level);if(i===level.index&&!ended&&!replaying())close();else load(i)})
  if($('#pickWave'))$('#pickWave').onclick=waveMenu
  $('#restart').onclick=()=>load(level.index,true)
}
$('#levels').onclick=levelPicker
$('#hint').onclick=()=>panel(level.name,'第 '+(wave+1)+' 波 · 几何提示','<p class="clue">'+level.hints[wave]+'</p>')
$('#waveMenu').onclick=$('#intel').onclick=waveMenu
function waveMenu(){
  const progress=save.missions[level.index]
  const choices=level.waves.map((_,i)=>{
    const current=i===wave,locked=i>progress.wave
    const action=current?'当前':locked?'未解锁':i===progress.wave?'返回进度':'重玩'
    return '<button data-wave="'+i+'" '+(current?'class="on" aria-current="step" disabled':locked?'disabled':'')+'><b>第 '+(i+1)+' 波</b><span>'+action+'</span></button>'
  }).join('')
  const rows=level.waves[wave].map(e=>{
    const p=level.paths.find(p=>p.id===e.route)
    const name=catalog.find(([id])=>id===p.model)[1]
    return '<tr><td>'+e.time.toFixed(2)+' s</td><td><b class="'+p.id+'">'+p.id+'</b> '+name+'</td><td>'+p.speed+'</td><td>'+e.hp+'</td></tr>'
  }).join('')
  const children=level.waves[wave][0].children
  panel('波次情报','第 '+(wave+1)+' 波 · '+level.waves[wave].length+' 个入侵体',
    '<div class="wave-choices">'+choices+'</div>'+
    (progress.wave?'<p>重玩不会改变第 '+(progress.wave+1)+' 波的进度和部署。'+(replaying()&&!progress.history?.[wave]?'旧存档缺少这波的记录，已使用初始塔位和满耐久。':'')+'</p>':'')+
    '<table><thead><tr><th>出发</th><th>航线</th><th>格 / 秒</th><th>生命</th></tr></thead><tbody>'+rows+'</tbody></table>'+
    (children?'<p>分裂后，'+children.map(c=>c.route+' 支生命 '+c.hp).join('，')+'。</p>':'')+
    '<p>域心耐久 '+life+'，每漏一体损失 1 点。'+(level.index===0?'本关要求零漏防。':replaying()?'':'剩余耐久带入下一波。')+'</p>')
  all('[data-wave]').forEach(b=>b.onclick=()=>openWave(Number(b.dataset.wave)))
}
$('#book').onclick=()=>{
  panel('防御手册','AXIOM  /  01',
    '<p>域心耐久归零即失守。每波共享 '+level.budget+' 点能量，波间可全额回收。塔心距航线至少 0.55 格。每格只容一塔。</p>'+
    level.types.map(k=>'<div class="entry">'+GLYPHS[k]+'<div><b>'+specs[k].name+' · '+specs[k].cost+' 能量</b><p>'+specs[k].desc+'</p></div></div>').join('')+
    '<p>通关获得一星。全程无漏防再得一星。每波用能不超过 '+level.par+' 点且无漏防，获得三星。</p>'+
    '<label>音量<input type="range" min="0" max="100" value="'+(save.muted?0:save.volume)+'"></label><a href="study.html" target="_blank" rel="noopener">模型与音效图鉴 '+icon('ArrowRight')+'</a>')
  const vol=$('#content input')
  vol.oninput=()=>{save.muted=false;save.volume=Number(vol.value);updateVolume()}
  vol.onchange=()=>sound('select')
}
function start(){
  if(run){
    if(ended){result();return}
    paused=!paused
    buttons()
    return
  }
  if(valid(level,slots))return
  run=simulate(level,wave,slots,life)
  sound('deploy')
  $('#time').max=run.duration+.48
  previous=-1
  nextHum=elapsed=0
  paused=false
  board.play(run)
  buttons()
  tick()
}
$('#start').onclick=start
$('#retry').onclick=plan
$('#speed').onclick=()=>{
  const speeds=[.5,1,2,4]
  save.speed=speeds[(speeds.indexOf(save.speed)+1)%speeds.length]
  buttons()
  store()
}
$('#time').oninput=e=>{
  ended=false
  paused=true
  elapsed=previous=Number(e.target.value)
  nextHum=elapsed
  tick()
  buttons()
}
function tick(){
  const events=run.events.filter(ev=>ev.t<=elapsed)
  const leaks=events.filter(ev=>ev.state==='leak').length
  const kills=events.filter(ev=>ev.state==='kill').length
  for(const ev of events){
    if(ev.t<=previous)continue
    if(ev.state==='leak')sound('breach')
    if(ev.state==='axis'||ev.state==='plane')sound(ev.state)
    if(ev.state==='kill'||ev.state==='split')sound('select')
  }
  if(elapsed>=nextHum&&elapsed>previous&&run.enemies.some(e=>e.hits.some(h=>h.start<=elapsed&&h.end>elapsed))){
    sound('pulse')
    nextHum=elapsed+.59*save.speed
  }
  previous=elapsed
  hearts(life-leaks)
  const active=run.enemies.filter(e=>e.start<=elapsed&&elapsed<e.end)
  const next=level.waves[wave].find(e=>e.time>elapsed)
  $('#active').textContent=active.length
  $('#health').textContent=Math.ceil(active.reduce((sum,e)=>sum+frame(e,elapsed).hp,0))
  $('#incoming').textContent=next?next.route+' · '+(next.time-elapsed).toFixed(1)+'s':'—'
  $('#kills').textContent='击破 '+kills
  $('#clock').textContent=elapsed.toFixed(1)+' s'
  $('#time').value=elapsed
  if(!ended&&!paused&&elapsed>=run.duration+.48){
    ended=true
    paused=true
    if(run.won)sound('clear')
    buttons()
    result()
  }
}
function result(){
  const replay=replaying()
  const last=run.won&&wave===level.waves.length-1
  const first=run.leaks[0]
  const under=(save.missions[level.index]?.under??true)&&spent(slots)<=level.par
  const score=run.life===level.life?under?3:2:1
  if(last){
    save.score[level.index]=Math.max(save.score[level.index]||0,score)
    store()
  }
  const advice=first?'<p class="warn">'+first.p.id+' 轨在 '+first.end.toFixed(2)+' 秒突破，剩余 '+first.hp.toFixed(2)+' 点生命。'+(first.busy>.01?'其他目标占用了 '+first.busy.toFixed(2)+' 秒照射时间。':'')+'</p>':''
  const more=replay?'返回第 '+(save.missions[level.index].wave+1)+' 波':last?(level.index<levels.length-1?'下一关':'关卡总览'):run.won?'下一波':'重新部署'
  panel(last?'关卡完成':run.won?'防守成功':'域心失守',level.name+'  /  第 '+(wave+1)+' 波',
    (last?stars(score):'')+
    '<div class="summary"><div>击破<b>'+run.kills+'</b></div><div>漏防<b>'+run.leaks.length+'</b></div><div>耐久<b>'+run.life+' / '+level.life+'</b></div></div>'+
    advice+(run.won?'':'<p>'+level.hints[wave]+'</p>')+
    '<div class="outcome"><button id="watch">'+icon('Timer')+'回看</button>'+(run.won||replay?'<button id="again">'+icon('RotateCcw')+'重玩本波</button>':'')+'<button class="primary" id="next">'+more+icon('ArrowRight')+'</button></div>',false)
  $('#watch').onclick=()=>{
    close()
    ended=false
    paused=true
    previous=elapsed=Math.max(0,(first?.end??run.duration)-3)
    nextHum=elapsed
    tick()
    buttons()
  }
  if(run.won||replay)$('#again').onclick=plan
  $('#next').onclick=()=>{
    const progress=save.missions[level.index]
    if(replay){openWave(progress.wave);return}
    if(!run.won){plan();return}
    if(last){
      if(level.index===levels.length-1)levelPicker()
      else load(level.index+1)
      return
    }
    // Keep the winning layout and the life available before this wave, not after it.
    progress.history??={}
    progress.history[wave]={life,slots:progress.slots}
    life=run.life
    wave++
    progress.under=under
    plan()
  }
}
document.addEventListener('keydown',e=>{
  if(dlg.open||e.target.matches('input')||e.metaKey||e.altKey)return
  if(e.code==='Space'){e.preventDefault();if(!e.repeat)start();return}
  if(e.ctrlKey&&e.code==='KeyZ'){e.preventDefault();$('#undo').click();return}
  if(e.ctrlKey)return
  const directions={ArrowLeft:[0,-1],ArrowRight:[0,1],ArrowDown:[2,1],ArrowUp:[2,-1],PageUp:[1,1],PageDown:[1,-1]}
  if(directions[e.code]){e.preventDefault();step(...directions[e.code])}
  if(e.code==='Escape')pause()
})
load(save.current)
function draw(time){
  const dt=Math.min(.15,(time-clock)/1000)
  clock=time
  if(!reduced.matches&&!dlg.open)animation+=dt
  if(run&&!paused){
    elapsed=Math.min(run.duration+.48,elapsed+dt*save.speed)
    tick()
  }
  board.draw(run?elapsed:animation)
  requestAnimationFrame(draw)
}
requestAnimationFrame(draw)
