import * as T from 'three'
import {OrbitControls} from 'three/addons/controls/OrbitControls.js'
import {createElement,Orbit,Boxes,AudioLines,Box,SquareDashed,PanelBottom,Plus,Minus,Scan,Radar,RotateCcw,Play,Pause} from 'lucide'
import catalog from '../assets/catalog.json'
import level from '../assets/levels/01-skew.json'
import {study} from './study.js'
import {coordinateAxes} from './axes.js'
import {model} from './models.js'
const $=s=>document.querySelector(s),all=s=>[...document.querySelectorAll(s)]
const glyph={Orbit,Boxes,AudioLines,Box,SquareDashed,PanelBottom,Plus,Minus,Scan,Radar,RotateCcw,Play,Pause}
const icon=k=>createElement(glyph[k])
all('[data-i]').forEach(e=>e.replaceWith(icon(e.dataset.i)))
const world=$('#world'),camera=new T.OrthographicCamera(-1,1,1,-1,.1,140)
const scene=new T.Scene(),renderer=new T.WebGLRenderer({antialias:true,alpha:true})
renderer.setPixelRatio(Math.min(devicePixelRatio,2))
world.append(renderer.domElement)
const controls=new OrbitControls(camera,renderer.domElement)
controls.minZoom=.55
controls.maxZoom=3
controls.maxPolarAngle=Math.PI*.87
controls.enablePan=false
const light=new T.DirectionalLight(0xfffaff,2.15)
light.position.set(4,9,5)
const map=study(),gallery=catalog.map(([id])=>model(id))
const drawAxes=coordinateAxes(map.group,world)
scene.add(new T.HemisphereLight(0xffffff,0xd8e3ff,1.98),light,map.group,...gallery)
let tab='map',view='iso',active=0,paused=matchMedia('(prefers-reduced-motion: reduce)').matches
let c=[...level.origin],speed=1,t=0,last=performance.now(),w,h
const tags=all('#labels span')
function resize(){
  w=world.clientWidth
  h=world.clientHeight
  const mobile=innerWidth<=760
  const mapWidth=mobile?w/16.4:Math.min(w/17.8,(w-390)/13.5)
  const unit=tab==='map'?Math.min(mapWidth,(h-(mobile?135:0))/(view==='front'?8.5:13.8)):Math.min(w/2.2,h/(mobile?2.8:2.15))
  const halfW=w/(2*Math.max(unit,1)),halfH=h/(2*Math.max(unit,1))
  Object.assign(camera,{left:-halfW,right:halfW,top:halfH,bottom:-halfH})
  camera.updateProjectionMatrix()
  renderer.setSize(w,h)
}
function setView(id){
  view=id
  const target=tab==='map'?[0,2.45,0]:[0,0,0]
  controls.target.fromArray(target)
  camera.position.fromArray(({iso:[13,15,23],front:[0,0,30],top:[0,30,.0005]})[id]).add(controls.target)
  camera.zoom=1
  resize()
  controls.update()
  all('#views button').forEach(b=>b.classList.toggle('on',b.id===id))
}
renderer.domElement.addEventListener('pointermove',e=>{
  if(e.buttons)all('#views button').forEach(b=>b.classList.remove('on'))
})
all('#views button').forEach(b=>b.onclick=()=>setView(b.id))
$('#reset').onclick=()=>setView('iso')
function zoom(n){
  camera.zoom=T.MathUtils.clamp(camera.zoom*n,controls.minZoom,controls.maxZoom)
  camera.updateProjectionMatrix()
}
$('#less').onclick=()=>zoom(1/1.2)
$('#more').onclick=()=>zoom(1.2)
$('#range').onclick=e=>map.toggle(e.currentTarget.classList.toggle('on'))
window.addEventListener('resize',resize)
$('#pulse').innerHTML=GLYPHS.pulse
const axes=['X','Y','Z']
function place(){
  const hits=map.place(c)
  all('output').forEach((o,i)=>o.textContent=hits[i].seconds.toFixed(2)+' s')
  $('#note').textContent=hits.some(h=>h.distance<level.clearance)?'航线净空不足，无法部署':''
  all('.step').forEach((e,i)=>{
    e.querySelector('b').innerHTML='<span>'+axes[i]+'</span>'+c[i]
    e.firstChild.disabled=c[i]===level.bounds[i][0]
    e.lastChild.disabled=c[i]===level.bounds[i][1]
  })
}
for(const [i,a] of axes.entries()){
  const step=document.createElement('div')
  step.className='step'
  step.append(document.createElement('b'))
  for(const n of [-1,1]){
    const b=document.createElement('button')
    b.title=a+(n>0?' 增加':' 减少')
    b.append(icon(n>0?'Plus':'Minus'))
    b.onclick=()=>{c[i]+=n;place()}
    if(n>0)step.append(b)
    else step.prepend(b)
  }
  $('#position').append(step)
}
$('#home').onclick=()=>{c=[...level.origin];place()}
place()
function playback(){
  $('#play').replaceChildren(icon(paused?'Play':'Pause'))
  $('#play').title=paused?'播放':'暂停'
}
playback()
$('#play').onclick=()=>{paused=!paused;playback()}
$('#speed').onclick=e=>{
  speed=speed===2?.5:speed*2
  e.currentTarget.textContent=speed+'×'
}
function choose(i){
  active=i
  const [,name,type,desc]=catalog[i]
  $('#num').textContent='0'+(i+1)+' / 08  ·  '+type
  $('#name').textContent=name
  $('#caption').textContent=desc
  all('#modelsList button').forEach((b,j)=>b.classList.toggle('on',j===i))
  gallery.forEach((m,j)=>m.visible=tab==='models'&&j===i)
}
catalog.forEach(([id,title],i)=>{
  const b=document.createElement('button')
  b.innerHTML=GLYPHS[id]+title
  b.onclick=()=>choose(i)
  $('#modelsList').append(b)
})
choose(0)
let current
function stop(){
  current?.pause()
  current=null
  for(const b of all('#tracks button.on')){
    b.classList.remove('on')
    b.firstChild.replaceWith(icon('Play'))
  }
}
for(const {url,title,d} of SOUNDS){
  const b=document.createElement('button'),wave=document.createElement('canvas')
  b.innerHTML='<b>'+title+'</b><small>'+d.toFixed(2)+' s</small>'
  b.prepend(icon('Play'))
  b.lastChild.before(wave)
  wave.width=800
  wave.height=90
  const samples=new Int16Array(Uint8Array.from(atob(url.split(',')[1]),x=>x.charCodeAt(0)).buffer,44)
  const ctx=wave.getContext('2d')
  ctx.fillStyle='#205dff'
  for(let x=0;x<100;x++){
    let amplitude=0
    for(let i=Math.floor(x*samples.length/100);i<(x+1)*samples.length/100;i++) amplitude=Math.max(amplitude,Math.abs(samples[i]))
    const bar=Math.max(2,amplitude/260)
    ctx.fillRect(x*8,45-bar/2,4,bar)
  }
  b.onclick=()=>{
    const wasPlaying=b.classList.contains('on')
    stop()
    if(wasPlaying)return
    current=new Audio(url)
    b.classList.add('on')
    b.firstChild.replaceWith(icon('Pause'))
    const sound=current
    sound.onended=()=>{if(current===sound)stop()}
    sound.play().catch(sound.onended)
  }
  $('#tracks').append(b)
}
all('nav button').forEach(b=>b.onclick=()=>{
  stop()
  tab=b.dataset.tab
  all('nav button').forEach(el=>el.classList.toggle('on',b===el))
  all('section').forEach(s=>s.hidden=s.id!==tab)
  world.hidden=tab==='audio'
  map.group.visible=tab==='map'
  choose(active)
  if(!world.hidden)setView('iso')
})
setView('iso')
function draw(now){
  const dt=Math.min(.1,(now-last)/1000)
  last=now
  if(world.hidden)return
  controls.update()
  camera.updateMatrixWorld()
  drawAxes(camera,w,h)
  if(tab==='map'){
    if(!paused)t+=dt*speed
    map.animate(camera,t)
    tags.forEach((e,i)=>{
      const p=map.labels[i].clone().project(camera)
      const x=(p.x+1)*w/2,y=(1-p.y)*h/2
      e.style.left=x+'px'
      const offset=Math.min(60,14+(i===2?1:.82)*h*camera.zoom/(camera.top-camera.bottom))
      e.style.top=(y-(i===1?-1:1)*offset)+'px'
      e.hidden=Math.abs(p.x)>.92||Math.abs(p.y)>.84
    })
  }
  renderer.render(scene,camera)
}
renderer.setAnimationLoop(draw)
