export const diff=(a,b)=>a.map((v,i)=>v-b[i])
const dot=(a,b)=>a.reduce((sum,x,i)=>sum+x*b[i],0)
export const offset=(o,u,t)=>o.map((v,i)=>v+u[i]*t)
export function path(route){
  let length=0
  const segments=route.points.slice(1).map((b,i)=>{
    const a=route.points[i],d=diff(b,a),size=Math.hypot(...d)
    if(!size) throw Error('Duplicate waypoint')
    const start=length
    length+=size
    return {a,b,size,start,u:d.map(v=>v/size)}
  })
  return {...route,length,segments}
}
export function sample(p,t){
  const s=Math.max(0,Math.min(p.length,t*p.speed))
  const seg=p.segments.find(k=>k.start+k.size>=s)??p.segments.at(-1)
  return {position:offset(seg.a,seg.u,s-seg.start),direction:seg.u}
}
// Work in arc length. Segment intervals that touch at a corner form one firing window.
export function intersect(p,center,r){
  const spans=[],windows=[]
  let distance=Infinity,total=0
  for(const {a,u,start,size} of p.segments){
    const v=diff(center,a),along=dot(v,u)
    const d2=Math.max(0,dot(v,v)-along*along)
    distance=Math.min(distance,Math.sqrt(d2+Math.max(-along,along-size,0)**2))
    if(d2>=r*r) continue
    const h=Math.sqrt(r*r-d2),lo=Math.max(0,along-h),hi=Math.min(size,along+h)
    if(hi-lo<1e-8) continue
    spans.push([offset(a,u,lo),offset(a,u,hi)])
    total+=hi-lo
    const inTime=(start+lo)/p.speed,outTime=(start+hi)/p.speed
    if(windows.length && inTime-windows.at(-1)[1]<1e-8) windows.at(-1)[1]=outTime
    else windows.push([inTime,outTime])
  }
  return {distance,spans,windows,total,seconds:total/p.speed}
}

export function normal({at,aim}){
  const d=diff(aim,at)
  return d.map(x=>x/(Math.hypot(...d)||1))
}
const eps=1e-8
// Intersect the axial slab and the infinite tube, then clip to the segment.
export function cylinder(path,at,n,r,length){
  const spans=[],windows=[]
  let seconds=0
  for(const {a,u,size,start} of path.segments){
    const v=diff(a,at),q=dot(v,n),d=dot(u,n)
    let lo=0,hi=size
    if(Math.abs(d)<eps){
      if(q<0||q>length)continue
    }else{
      const a0=-q/d,a1=(length-q)/d
      lo=Math.max(lo,Math.min(a0,a1))
      hi=Math.min(hi,Math.max(a0,a1))
    }
    const v0=offset(v,n,-q),u0=offset(u,n,-d)
    const A=dot(u0,u0),B=dot(u0,v0),C=dot(v0,v0)-r*r
    if(A<eps){
      if(C>eps)continue
    }else{
      const delta=B*B-A*C
      if(delta<=0)continue
      lo=Math.max(lo,(-B-Math.sqrt(delta))/A)
      hi=Math.min(hi,(-B+Math.sqrt(delta))/A)
    }
    if(hi-lo<eps)continue
    spans.push([offset(a,u,lo),offset(a,u,hi)])
    windows.push([(start+lo)/path.speed,(start+hi)/path.speed])
    seconds+=(hi-lo)/path.speed
  }
  return {spans,windows,seconds}
}

export function disk(path,at,n,r){
  const cuts=[]
  const heights=path.points.map(p=>dot(diff(p,at),n))
  for(const [i,{a,u,start,size}] of path.segments.entries()){
    const h=heights[i],end=heights[i+1]
    if(Math.abs(h)<eps)continue
    if(Math.abs(end)<eps){
      // A vertex on the plane counts only when its neighbours are on opposite sides.
      if(!(h*heights[i+2]<-eps))continue
    }else if(h*end>0)continue
    const s=size*h/(h-end),pos=offset(a,u,s)
    if(Math.hypot(...diff(pos,at))<=r+eps)cuts.push({pos,time:(start+s)/path.speed})
  }
  return {cuts,spans:[],windows:[],seconds:0}
}
