import * as T from 'three'
import palette from '../assets/palette.json' with {type:'json'}
const tau=2*Math.PI
export function model(id){
  const root=new T.Group(),materials={}
  root.name=id
  function add(geometry,key,x=0,y=0,z=0){
    const mat=materials[key]??=new T.MeshStandardMaterial({
      name:key,color:palette[key],roughness:.52,metalness:.08,
      emissive:palette[key],emissiveIntensity:['ice','mint'].includes(key)?.65:.075
    })
    const part=new T.Mesh(geometry,mat)
    part.name=id+'_'+key+'_'+root.children.length
    root.add(part)
    part.position.set(x,y,z)
    return part
  }
  const ring=(r,w,k,y=0,sweep=tau)=>add(new T.TorusGeometry(r,w,8,56,sweep),k,0,y)
  const band=(r,w,k,y)=>{const m=ring(r,w,k,y);m.rotation.x=Math.PI/2;return m}
  const oct=(r,k,y=0)=>add(new T.OctahedronGeometry(r),k,0,y)
  const box=(a,b,c,k,x,y,z)=>add(new T.BoxGeometry(a,b,c),k,x,y,z)
  const drum=(a,b,h,k,y,n=16)=>add(new T.CylinderGeometry(a,b,h,n),k,0,y)
  const radial=(n,r,y,f)=>{
    for(let i=0;i<n;i++){
      const t=i*tau/n
      const m=f(i)
      m.position.set(Math.sin(t)*r,y,Math.cos(t)*r)
      m.rotation.y=t
    }
  }
  if(id==='pulse'){
    drum(.37,.23,.16,'deep',-.31,8)
    drum(.42,.36,.09,'white',-.205,8)
    drum(.32,.32,.055,'graphite',-.13,8)
    oct(.27,'blue',.17).scale.y=1.44
    band(.385,.028,'ice',.065)
    band(.46,.038,'blue',.04)
    radial(4,.43,.04,()=>box(.115,.12,.115,'deep'))
    band(.25,.016,'blue',.41)
    oct(.073,'ice',.65)
  }else if(id==='axis'){
    drum(.31,.22,.23,'graphite',-.37,6)
    drum(.32,.32,.055,'white',-.24,6)
    band(.33,.022,'ice',-.24)
    drum(.047,.047,.94,'ice',.13)
    radial(3,.2,.12,()=>box(.16,.8,.16,'blue'))
    radial(3,.2,.45,()=>box(.17,.055,.17,'white'))
    oct(.094,'deep',.69)
  }else if(id==='plane'){
    band(.52,.035,'deep',0)
    band(.45,.015,'ice',0)
    radial(6,.5,0,()=>box(.09,.16,.14,'blue'))
    for(const s of [-1,1]){
      const q=drum(.01,.24,.34,'blue',s*.25,6)
      if(s===-1)q.rotation.z=Math.PI
      band(.235,.024,'white',s*.105)
    }
    drum(.12,.12,.2,'ice',0)
  }else if(id==='dart'){
    drum(0,.232,.61,'red',.1,4)
    drum(.23,.12,.105,'rust',-.27,4)
    drum(.115,.085,.08,'gold',-.36,4)
    radial(4,.154,-.14,()=>drum(0,.079,.31,'red',0,4))
  }else if(id==='shard'){
    oct(.265,'ochre')
    for(const s of [-1,1]){
      const q=drum(.065,.318,.285,'gold',s*.21,6)
      if(s===-1)q.rotation.z=Math.PI
      drum(.304,.304,.044,'graphite',s*.059,6)
    }
    band(.27,.025,'white',0)
  }else if(id==='twins'){
    for(const s of [-1,1]){
      oct(.2,s>0?'red':'gold').position.x=.22*s
      root.children.at(-1).scale.y=1.72
    }
    ring(.34,.026,'ink').scale.x=1.4
  }else if(id==='core'){
    add(new T.IcosahedronGeometry(.46),'graphite')
    const shell=new T.IcosahedronGeometry(.48)
    for(let i=0;i<shell.attributes.position.count;i+=3){
      const pts=[0,1,2].map(j=>new T.Vector3().fromBufferAttribute(shell.attributes.position,i+j))
      const mid=pts.reduce((sum,p)=>sum.add(p),new T.Vector3()).multiplyScalar(1/3)
      const face=new T.BufferGeometry().setFromPoints(pts.map(p=>p.sub(mid).multiplyScalar(.82).addScaledVector(mid,1.07)))
      face.computeVertexNormals()
      add(face,i%12===0?'mint':'white')
    }
    band(.68,.046,'ink',0).rotation.z=.58
    ring(.615,.027,'mint').rotation.y=.58
    for(const s of [-1,1])oct(.084,'mint',s*.76)
  }else if(id==='gate'){
    band(.44,.039,'ink',0)
    band(.355,.019,'steel',0)
    radial(4,.44,0,()=>box(.12,.165,.095,'graphite'))
  }else throw Error(id)
  return root
}
