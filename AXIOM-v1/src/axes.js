import * as T from 'three'

const axes=[
  ['X','#c62550',5.5],
  ['Y','#007956',5.2],
  ['Z','#2056c9',3.35]
]

// Keep shafts in world space for depth testing, and size tips and labels in pixels.
export function coordinateAxes(parent,host){
  const root=document.createElementNS('http://www.w3.org/2000/svg','svg')
  root.style.cssText='position:absolute;inset:0;width:100%;height:100%;pointer-events:none;overflow:hidden'
  root.setAttribute('aria-label','原点 (0, 0, 0) 与 X、Y、Z 轴正方向')
  root.innerHTML='<g text-anchor="middle" font-family="Consolas, monospace" font-weight="bold" stroke="white" stroke-width="4" paint-order="stroke" stroke-linejoin="round">'+
    axes.map(([name,color])=>'<g fill="'+color+'"><line stroke="'+color+'" stroke-width="2" stroke-dasharray="6 4"/><path stroke-width="2" d="M0 0 L-15 -6 L-12 0 L-15 6Z"/><text dy=".33em">+'+name+'</text></g>').join('')+
    '<g fill="#142236"><circle r="5.5" stroke-width="2"/><circle r="2" fill="white" stroke="none"/><text dy=".33em">O</text></g></g>'
  host.append(root)
  const labels=root.firstElementChild.children
  const origin=new T.Vector3(),up=new T.Vector3(0,1,0)
  const shafts=axes.map(([name,color],i)=>{
    document.documentElement.style.setProperty('--axis-'+name,color)
    const dir=new T.Vector3().setComponent(i,1)
    const shaft=new T.Mesh(new T.CylinderGeometry(1,1,1,10),new T.MeshBasicMaterial({color}))
    shaft.quaternion.setFromUnitVectors(up,dir)
    parent.add(shaft)
    return {dir,shaft}
  })
  return (camera,w,h)=>{
    root.style.display=parent.visible?'':'none'
    if(!parent.visible||!w||!h)return
    const px=h*camera.zoom/(camera.top-camera.bottom)
    const compact=w<540||h<360
    root.setAttribute('font-size',compact?15:18)
    const o=origin.clone().project(camera)
    const x=(1+o.x)*w/2,y=(1-o.y)*h/2
    labels[3].setAttribute('transform','translate('+x+' '+y+')')
    labels[3].lastChild.setAttribute('transform','translate(-15 -13)')
    const facing=camera.getWorldDirection(new T.Vector3()).toArray().map(Math.abs)
    const aligned=Math.max(...facing)>.999
    for(const [i,{dir,shaft}] of shafts.entries()){
      const [name,,length]=axes[i]
      const tip=dir.clone().multiplyScalar(length).project(camera)
      const dx=(tip.x-o.x)*w/2,dy=(o.y-tip.y)*h/2
      const dist=Math.hypot(dx,dy),flat=facing[i]>.98
      const [dash,head,text]=labels[i].children
      shaft.visible=!flat
      head.style.display=flat?'none':''
      dash.style.display=aligned&&!flat?'':'none'
      let tx,ty,caption='+'+name
      if(flat){
        // Positive axis facing the viewer, or pointing into the screen.
        caption=(tip.z<o.z?'⊙ ':'⊗ ')+caption
        tx=x+36
        ty=y-19
      }else{
        const ux=dx/dist,uy=dy/dist
        const edge=Math.min(ux?(ux>0?w-20-x:18-x)/ux:Infinity,uy?(uy>0?h-18-y:18-y)/uy:Infinity)
        const d=Math.min(Math.max(28,dist),Math.max(28,edge-17))
        const len=length*(d-8)/dist
        shaft.position.copy(dir).multiplyScalar(len/2)
        shaft.scale.set(1.22/px,len,1.22/px)
        head.setAttribute('transform','translate('+(x+d*ux)+' '+(y+d*uy)+') rotate('+Math.atan2(dy,dx)*180/Math.PI+')')
        if(aligned) {
          dash.setAttribute('x1',x)
          dash.setAttribute('y1',y)
          dash.setAttribute('x2',x+(d-9)*ux)
          dash.setAttribute('y2',y+(d-9)*uy)
        }
        tx=x+(d+17)*ux
        ty=y+(d+17)*uy
        if(name==='Z'&&dy>0){
          const side=ux>0?-1:1
          tx=x+d*ux+18*uy*side
          ty=y+d*uy-18*ux*side
        }
      }
      if(text.textContent!==caption)text.textContent=caption
      text.setAttribute('x',tx)
      text.setAttribute('y',ty)
    }
  }
}
