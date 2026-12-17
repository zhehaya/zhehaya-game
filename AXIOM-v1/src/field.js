import * as T from 'three'
import {OrbitControls} from 'three/addons/controls/OrbitControls.js'
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js'
import {grid} from './study.js'
import {coordinateAxes} from './axes.js'
import {model} from './models.js'
import {offset,sample,normal} from './geometry.js'
import {coverage,frame,specs} from './battle.js'
import C from '../assets/palette.json' with {type:'json'}

const Y=new T.Vector3(0,1,0),V=a=>new T.Vector3(...a)
const colors={A:'#ff4c28',B:'#f69900',C:'#bb42bb',S:'#8756dc'}
const fleet={}
function unit(parent,type,at,dir=[0,1,0]){
  const m=(fleet[type]??=model(type)).clone()
  m.position.fromArray(at)
  m.quaternion.setFromUnitVectors(Y,V(dir))
  parent.add(m)
  return m
}
function clear(group){
  group.traverse(m=>{
    if(m.userData.disposable){
      m.geometry.dispose()
      m.material.dispose()
    }
    m.userData.label?.remove()
  })
  group.clear()
}
function add(g,m,at){
  if(at)m.position.fromArray(at)
  m.userData.disposable=true
  g.add(m)
  return m
}
function mesh(g,geometry,color,at,opacity=1){
  return add(g,new T.Mesh(geometry,new T.MeshBasicMaterial({color,transparent:opacity<1,opacity,depthWrite:opacity===1,side:T.DoubleSide})),at)
}
function dot(g,at,r,color){
  return mesh(g,new T.SphereGeometry(r,12,8),color,at)
}
function line(g,pts,color,dash=0,opacity=1){
  const props={color,transparent:true,depthWrite:false,opacity}
  const mat=dash?new T.LineDashedMaterial({...props,dashSize:dash,gapSize:dash*.68}):new T.LineBasicMaterial(props)
  const m=new T.Line(new T.BufferGeometry().setFromPoints(pts.map(V)),mat)
  m.computeLineDistances()
  return add(g,m)
}
function beam(m,a,b){
  const d=V(b).sub(V(a))
  m.position.lerpVectors(V(a),V(b),.5)
  m.scale.y=d.length()
  m.quaternion.setFromUnitVectors(Y,d.normalize())
}
function stick(g,a,b,r,col,opacity=1){
  const m=mesh(g,new T.CylinderGeometry(r,r,1,12),col,null,opacity)
  beam(m,a,b)
  return m
}
function tube(g,spans,color,w){
  if(!spans.length)return
  const parts=spans.map(([a,b])=>{
    const m=new T.Object3D()
    beam(m,a,b)
    m.updateMatrix()
    return new T.CylinderGeometry(w,w,1,10).applyMatrix4(m.matrix)
  })
  mesh(g,mergeGeometries(parts),color)
  for(const geo of parts)geo.dispose()
}
function circle(g,at,r,col,dash=0){
  const ring=line(g,Array.from({length:129},(_,i)=>[r*Math.cos(i*Math.PI/64),0,r*Math.sin(i*Math.PI/64)]),col,dash)
  ring.position.fromArray(at)
  return ring
}
function area(g,t,col){
  const {r,length}=specs[t.type],at=t.at
  if(t.type==='pulse'){
    mesh(g,new T.SphereGeometry(r,48,30),col,at,.045)
    circle(g,at,r,col)
    circle(g,at,r,col,.11).rotation.x=Math.PI/2
    circle(g,at,r,col,.11).rotation.z=Math.PI/2
    return circle(g,at,r,col)
  }
  const n=normal(t)
  if(!n.some(Boolean))return
  const end=offset(at,n,length||1.6)
  stick(g,at,end,.022,col)
  const tip=mesh(g,new T.ConeGeometry(.105,.34,12),col,end)
  tip.quaternion.setFromUnitVectors(Y,V(n))
  for(const pt of length?[at,end]:[at])circle(g,pt,r,col).quaternion.copy(tip.quaternion)
  stick(g,at,offset(at,n,length||.025),r,col,.072)
}
function guide(g,pt){
  const [x,y,z]=pt
  const proj=[x,.015,z]
  line(g,[[x,.015,5],proj,[-6,.015,z]],C.blue,.09)
  stick(g,proj,[x,y,z],.016,C.deep)
  circle(g,proj,.17,C.blue)
  dot(g,proj,.07,C.blue)
  if(y>0){
    line(g,[[-6,y,z],[6,y,z]],C.blue,.1,.85)
    line(g,[[x,y,-5],[x,y,5]],C.blue,.1,.85)
  }
}
function ringEffect(g,color){
  return mesh(g,new T.RingGeometry(.91,1,32),color,null,.9)
}

export function field(host,callbacks){
  const scene=new T.Scene(),renderer=new T.WebGLRenderer({antialias:true,alpha:true})
  renderer.setPixelRatio(Math.min(devicePixelRatio,2))
  const canvas=renderer.domElement
  host.append(canvas)
  const camera=new T.OrthographicCamera(-1,1,1,-1,.1,140)
  const controls=new OrbitControls(camera,canvas)
  controls.minZoom=.5
  controls.maxZoom=3
  controls.maxPolarAngle=Math.PI*.89
  controls.enablePan=false
  const light=new T.DirectionalLight(0xfffaff,2.12)
  light.position.set(4,9,5)
  scene.add(new T.HemisphereLight(0xffffff,0xd8e3ff,1.9),light)
  const [ground,routes,projections,markers,turrets,zone,units,fx]=Array.from({length:8},()=>new T.Group())
  scene.add(ground,routes,projections,markers,turrets,zone,units,fx)
  grid(ground)
  let w,h,view='iso',level,core,outline,posts=[],ghosts=[],mob=[],shots=[],blasts=[]
  let selected,aimMode,towers,plan=true
  const cursor=mesh(scene,new T.OctahedronGeometry(.135),C.blue)
  cursor.visible=false
  const tagList=[]
  function tag(parent,pt,cls,str){
    const label=document.createElement('span')
    label.className='pin '+cls
    label.innerHTML=str
    host.append(label)
    const anchor=new T.Object3D()
    anchor.position.fromArray(pt)
    anchor.userData.label=label
    parent.add(anchor)
    tagList.push(anchor)
    return label
  }
  const axes=coordinateAxes(ground,host)
  function resize(){
    w=host.clientWidth
    h=host.clientHeight
    const scale=Math.max(1,Math.min(w/(view==='iso'?16.9:14.9),h/(view==='front'?8.4:view==='top'?12:13.65)))
    Object.assign(camera,{left:-w/(2*scale),right:w/(2*scale),top:h/(2*scale),bottom:-h/(2*scale)})
    camera.updateProjectionMatrix()
    renderer.setSize(w,h)
  }
  function setView(id){
    view=id
    controls.target.set(0,2.45,0)
    camera.position.fromArray(({iso:[14,15,23],front:[0,0,30],top:[0,30,.0005]})[id]).add(controls.target)
    camera.zoom=1
    controls.update()
    resize()
    callbacks.view(id)
  }
  function zoom(factor){
    camera.zoom=T.MathUtils.clamp(camera.zoom*factor,.5,3)
    camera.updateProjectionMatrix()
  }
  function rebuild(next){
    level=next
    clear(routes)
    clear(projections)
    ghostClear()
    core=unit(routes,'core',level.core)
    tag(routes,level.core,'goal','域心')
    const shadow=pt=>[pt[0],.01,pt[2]]
    line(projections,[level.core,shadow(level.core)],'#526781',.1)
    for(const p of level.paths){
      const color=colors[p.id]
      const [a]=p.points,branch=level.index===4&&p.id!=='S'
      if(!branch)unit(routes,'gate',a,p.segments[0].u)
      const label=tag(routes,branch?p.points[1]:a,'lane '+p.id,p.id)
      label.style.backgroundColor=color
      tube(routes,p.segments.map(s=>[s.a,s.b]),color,.044)
      line(projections,p.points.map(shadow),color,.15)
      for(const [i,{a,b,u}] of p.segments.entries()){
        if(p.segments.length>10&&i%12!==0)continue
        dot(routes,a,.078,color)
        line(projections,[shadow(a),a],'#516781',.11)
        const m=mesh(routes,new T.ConeGeometry(.114,.28,10),color)
        m.position.lerpVectors(V(a),V(b),.68)
        m.quaternion.setFromUnitVectors(Y,V(u))
      }
    }
    setView('iso')
  }
  function ghostClear(){clear(units);clear(fx);ghosts=[];mob=[];shots=[];blasts=[]}
  function preview(wave){
    ghostClear()
    plan=true
    for(const p of level.paths){
      const count=level.waves[wave].filter(e=>e.route===p.id).length
      for(let i=0;i<Math.min(count,3);i++){
        const {position,direction}=sample(p,(1.04+i*.82)/p.speed)
        const m=unit(units,p.model,position,direction)
        ghosts.push({m,base:position[1]})
      }
    }
  }
  function place(list,index,aim,error){
    clear(turrets)
    clear(zone)
    clear(markers)
    towers=list
    selected=index
    aimMode=aim
    cursor.visible=false
    outline=null
    posts=list.map((t,i)=>{
      const m=unit(turrets,t.type,t.at,t.type==='pulse'?[0,1,0]:normal(t))
      if(list.length>1)tag(turrets,t.at,'number'+(i===index?' focus':''),String(i+1))
      return m
    })
    const t=list[index]
    if(!t)return []
    const color=error?'#dc3726':C.blue
    const data=level.paths.map(p=>coverage(t,p))
    outline=area(zone,t,color)
    if(plan){
      guide(markers,aim?t.aim:t.at)
      if(t.type!=='pulse'){
        line(markers,[t.at,t.aim],C.deep,.11)
        dot(markers,t.aim,.12,C.blue)
        tag(markers,t.aim,'aim',t.type==='axis'?'瞄准点':'法向点')
      }
    }
    for(const a of data){
      tube(zone,a.spans,color,.073)
      for(const c of a.cuts||[])dot(zone,c.pos,.12,C.blue)
      if(a.spans.length<10)for(const s of a.spans)for(const pt of s)dot(zone,pt,.09,color)
    }
    return data
  }
  function play(result){
    plan=false
    ghostClear()
    clear(markers)
    cursor.visible=false
    mob=result.enemies.map(e=>{
      const m=unit(units,e.p.model,e.p.points[0],e.p.segments[0].u)
      const label=tag(units,[0,0,0],'bar','<i></i>')
      const marker=tagList.at(-1)
      return {e,m,label,marker}
    })
    shots=towers.map(()=>({
      ray:stick(fx,[0,0,0],[0,1,0],.053,C.ice),
      light:dot(fx,[0,0,0],.145,C.ice)
    }))
    blasts=result.events.filter(ev=>['kill','leak','split','plane','axis'].includes(ev.state)).map(ev=>{
      const pos=ev.e?frame(ev.e,ev.t).position:towers[ev.i].at
      const color=ev.state==='leak'?C.red:ev.state==='plane'?C.blue:C.mint
      const m=ringEffect(fx,color)
      m.position.fromArray(pos)
      return {m,ev}
    })
  }
  function battle(t){
    for(const {ray,light} of shots)ray.visible=light.visible=false
    for(const {e,m,label,marker} of mob){
      m.visible=t>=e.start&&t<e.end
      marker.visible=m.visible
      if(!m.visible)continue
      const f=frame(e,t)
      m.position.fromArray(f.position)
      marker.position.copy(m.position)
      m.quaternion.setFromUnitVectors(Y,V(f.direction))
      label.firstChild.style.width=100*f.hp/e.max+'%'
      label.classList.toggle('cold',f.slow)
      for(const hit of e.hits){
        if(hit.start>t||hit.end<=t)continue
        const {ray,light}=shots[hit.i]
        ray.visible=light.visible=true
        beam(ray,towers[hit.i].at,f.position)
        light.position.copy(m.position)
      }
    }
    for(const {m,ev} of blasts){
      const dt=t-ev.t
      m.visible=dt>=0&&dt<.46
      if(!m.visible)continue
      m.quaternion.copy(camera.quaternion)
      m.material.opacity=1-dt/.46
      m.scale.setScalar(.23+dt*(ev.state==='leak'?3.5:2.1))
      if(ev.state==='axis'&&dt<.18){
        const tower=towers[ev.i],{ray}=shots[ev.i]
        ray.visible=true
        beam(ray,tower.at,offset(tower.at,normal(tower),8))
      }
    }
  }
  function draw(t){
    controls.update()
    camera.updateMatrixWorld()
    axes(camera,w,h)
    if(outline){
      outline.quaternion.copy(camera.quaternion)
      outline.rotateX(Math.PI/2)
    }
    core.rotation.y=t*.29
    for(const [i,m] of posts.entries())if(towers[i].type==='pulse')m.rotation.y=t*.61
    if(plan){
      for(const {m,base} of ghosts)m.position.y=base+.074*Math.sin(t*2.8)
    }else battle(t)
    const px=h*camera.zoom/(camera.top-camera.bottom)
    const occupied=[]
    for(let i=tagList.length-1;i>=0;i--){
      const a=tagList[i],el=a.userData.label
      if(!a.parent){tagList.splice(i,1);continue}
      const p=a.position.clone().project(camera)
      let x=(p.x+1)*w/2,y=(1-p.y)*h/2
      const cls=el.classList
      const dy=cls.contains('bar')?-Math.max(13,px*.46):cls.contains('number')?(px*.53+11):cls.contains('B')?(px*.61+12):-(px*(cls.contains('goal')?.82:.6)+13)
      y+=dy
      el.hidden=!a.visible||!a.parent.visible||x<10||x>w-10||y<9||y>h-9||occupied.some(v=>Math.abs(v[0]-x)<29&&Math.abs(v[1]-y)<19)
      if(el.hidden)continue
      occupied.push([x,y])
      el.style.transform='translate(-50%,-50%) translate('+x+'px,'+y+'px)'
    }
    renderer.render(scene,camera)
  }
  const picker=new T.Raycaster()
  let down
  function pick(e,commit=false){
    cursor.visible=false
    if(!plan)return
    const rect=canvas.getBoundingClientRect()
    picker.setFromCamera({x:2*(e.clientX-rect.left)/w-1,y:1-2*(e.clientY-rect.top)/h},camera)
    if(commit&&!aimMode){
      const hit=picker.intersectObjects(posts)[0]
      const index=posts.findIndex(m=>m===hit?.object.parent)
      if(index!==-1){callbacks.select(index);return}
    }
    const t=towers[selected]
    if(!t)return
    const point=aimMode?t.aim:t.at
    const dir=picker.ray.direction.toArray().map(Math.abs)
    const axis=dir[1]>.23?1:dir[0]>dir[2]?0:2
    const plane=new T.Plane(new T.Vector3().setComponent(axis,1),-point[axis])
    const pos=picker.ray.intersectPlane(plane,new T.Vector3())?.round().toArray()
    if(!pos||pos.some((x,i)=>x<level.bounds[i][0]||x>level.bounds[i][1]))return
    if(commit)callbacks.move(pos)
    else{
      cursor.position.fromArray(pos)
      cursor.visible=true
    }
  }
  canvas.addEventListener('pointerdown',e=>{
    cursor.visible=false
    down=e.isPrimary&&e.button===0?[e.clientX,e.clientY]:null
  })
  canvas.addEventListener('pointermove',e=>{
    if(e.buttons){
      if(down&&Math.hypot(e.clientX-down[0],e.clientY-down[1])>4){
        down=null
        callbacks.view('')
      }
    }else pick(e)
  })
  canvas.addEventListener('pointerup',e=>{
    if(down&&Math.hypot(e.clientX-down[0],e.clientY-down[1])<=4)pick(e,true)
    down=null
  })
  canvas.addEventListener('pointerleave',()=>{cursor.visible=false})
  canvas.addEventListener('pointercancel',()=>{down=null})
  new ResizeObserver(resize).observe(host)
  function guides(show){ground.visible=projections.visible=markers.visible=show}
  function range(show){zone.visible=show}
  return {rebuild,place,preview,play,draw,setView,zoom,guides,range}
}
