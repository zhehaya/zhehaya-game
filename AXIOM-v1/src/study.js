import * as T from 'three'
import level from '../assets/levels/01-skew.json' with {type:'json'}
import C from '../assets/palette.json' with {type:'json'}
import {model} from './models.js'
import {path,sample,intersect} from './geometry.js'
const Y=new T.Vector3(0,1,0),V=p=>new T.Vector3(...p)
function line(parent,pts,color,alpha=1,dash=0){
  const props={color,transparent:true,opacity:alpha,depthWrite:false}
  const mat=dash?new T.LineDashedMaterial({...props,dashSize:dash,gapSize:dash*.74}):new T.LineBasicMaterial(props)
  const l=new T.Line(new T.BufferGeometry().setFromPoints(pts.map(V)),mat)
  l.computeLineDistances()
  parent.add(l)
  return l
}
function rod(parent,a,b,r,color){
  const d=V(b).sub(V(a))
  const m=new T.Mesh(new T.CylinderGeometry(r,r,d.length(),12),new T.MeshBasicMaterial({color}))
  m.position.lerpVectors(V(a),V(b),.5)
  m.quaternion.setFromUnitVectors(Y,d.normalize())
  parent.add(m)
}
export function grid(parent){
  const dots=[]
  for(let x=-6;x<=6;x++){
    line(parent,[[x,0,-5],[x,0,5]],C.grid,x%6===0?1:.84)
    for(let z=-5;z<=5;z++) dots.push(x,0,z)
  }
  for(let z=-5;z<=5;z++) line(parent,[[-6,0,z],[6,0,z]],C.grid,z%5===0?1:.84)
  const geo=new T.BufferGeometry()
  geo.setAttribute('position',new T.Float32BufferAttribute(dots,3))
  parent.add(new T.Points(geo,new T.PointsMaterial({color:'#687f9c',size:.056})))
  for(const [x,z] of [[-6,-5],[6,-5],[-6,5],[6,5]]){
    line(parent,[[x,0,z],[x,5,z]],'#6c82a0',.96,.11)
    for(let i=0;i<6;i++)line(parent,[[x-.08,i,z],[x+.08,i,z]],'#8192a7')
    line(parent,[[x*.9,5,z],[x,5,z],[x,5,z*.88]],'#647b99')
  }
}
export function study(){
  const group=new T.Group(),routes=level.routes.map(path)
  const labels=[],traffic=[],field=new T.Group(),marks=new T.Group()
  const core=model('core'),tower=model('pulse')
  grid(group)
  group.add(core,tower,field,marks)
  core.position.fromArray(level.core)
  for(const [i,p] of routes.entries()){
    const color=i?C.gold:C.red,gate=model('gate')
    group.add(gate)
    gate.position.fromArray(p.points[0])
    gate.quaternion.setFromUnitVectors(Y,V(p.segments[0].u))
    labels.push(gate.position)
    for(const {a,b,u} of p.segments){
      rod(group,a,b,.037,color)
      const joint=new T.Mesh(new T.SphereGeometry(.078,12,8),new T.MeshBasicMaterial({color}))
      joint.position.fromArray(a)
      group.add(joint)
      const tip=new T.Mesh(new T.ConeGeometry(.095,.26,10),new T.MeshBasicMaterial({color}))
      tip.position.lerpVectors(V(a),V(b),.73)
      tip.quaternion.setFromUnitVectors(Y,V(u))
      group.add(tip)
      line(group,[a,[a[0],0,a[2]]],C.graphite,.85,.1)
    }
    line(group,p.points.map(([x,y,z])=>[x,.01,z]),color,.95,.14)
    for(let j=0;j<4;j++){
      const m=model(p.model)
      m.scale.setScalar(i?.93:1.06)
      group.add(m)
      traffic.push({m,p,offset:(j+(i?.42:.23))*.25*p.length})
    }
  }
  labels.push(core.position)
  line(group,[level.core,[5,0,-4]],C.graphite,.9,.1)
  const r=level.radius
  const shell=new T.Mesh(new T.SphereGeometry(r,72,48),new T.MeshBasicMaterial({color:C.blue,transparent:true,opacity:.084,depthWrite:false}))
  field.add(shell)
  const circle=Array.from({length:129},(_,i)=>[r*Math.cos(i*Math.PI/64),0,r*Math.sin(i*Math.PI/64)])
  line(field,circle,C.blue,.67)
  line(field,circle,C.blue,.72,.102).rotation.x=Math.PI/2
  line(field,circle,C.blue,.72,.102).rotation.z=Math.PI/2
  const edge=line(field,circle,C.blue,.8)
  edge.rotation.x=Math.PI/2
  function place(c){
    const readings=routes.map(p=>intersect(p,c,r))
    tower.position.fromArray(c)
    field.position.fromArray(c)
    for(const obj of [...marks.children]){
      obj.geometry.dispose()
      obj.material.dispose()
      marks.remove(obj)
    }
    line(marks,[c,[c[0],0,c[2]]],C.blue,.92,.1)
    for(const h of readings){
      for(const [a,b] of h.spans){
        rod(marks,a,b,.068,C.blue)
        for(const pt of [a,b]){
          const node=new T.Mesh(new T.SphereGeometry(.093,16,12),new T.MeshBasicMaterial({color:C.deep}))
          node.position.fromArray(pt)
          marks.add(node)
        }
      }
    }
    return readings
  }
  function animate(camera,t){
    edge.quaternion.copy(camera.quaternion)
    edge.rotateX(Math.PI/2)
    tower.rotation.y=t*.53
    core.rotation.y=-t*.21
    for(const {m,p,offset} of traffic){
      const {position,direction}=sample(p,((t*p.speed+offset)%p.length)/p.speed)
      m.position.fromArray(position)
      m.quaternion.setFromUnitVectors(Y,V(direction))
    }
  }
  return {group,labels,animate,place,toggle(show){marks.visible=field.visible=show}}
}
