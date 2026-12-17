import test from 'node:test'
import assert from 'node:assert/strict'
import level from '../assets/levels/01-skew.json' with {type:'json'}
import {path,sample,intersect} from '../src/geometry.js'
const [A,B]=level.routes.map(path)
const hits=c=>[A,B].map(p=>intersect(p,c,level.radius))
test('both paths traverse each axis and meet the core',()=>{
  for(const p of [A,B]){
    for(let i=0;i<3;i++) assert.ok(p.segments.some(s=>s.u[i]!==0))
    assert.deepEqual(sample(p,0).position,p.points[0])
    assert.ok(sample(p,p.length/p.speed).position.every((v,i)=>Math.abs(v-level.core[i])<1e-8))
  }
})
test('height changes which lane gets the long chord',()=>{
  const round=c=>hits(c).map(x=>+x.seconds.toFixed(2))
  assert.deepEqual(round([0,3,0]),[3.49,2.65])
  assert.deepEqual(round([0,2,0]),[2.12,4.36])
  assert.deepEqual(round([0,5,0]),[3.49,0])
})
test('corner clipping, tangent and clearance',()=>{
  const p=path({points:[[-2,0,0],[0,0,0],[0,2,0]],speed:2})
  assert.deepEqual(intersect(p,[0,0,0],1).windows,[[.5,1.5]])
  assert.equal(intersect(p,[0,0,1],1).total,0)
  assert.equal(intersect(p,[0,3,0],2).distance,1)
  assert.ok(hits([0,4,0])[0].distance<level.clearance)
})
test('training waves have certified solutions across the whole lattice',()=>{
  const {waves,damagePerSecond}=level.training
  const routes={A,B}
  for(const wave of waves){
    for(let i=1;i<wave.length;i++){
      const prev=wave[i-1],p=routes[prev.route]
      assert.ok(prev.time+p.length/p.speed<wave[i].time)
    }
  }
  const results=waves.map(()=>[])
  let legal=0,dual=0
  const values=level.bounds.map(([a,b])=>Array.from({length:b-a+1},(_,i)=>a+i))
  for(const x of values[0])for(const y of values[1])for(const z of values[2]){
    const c=[x,y,z], [a,b]=hits(c)
    if(Math.min(a.distance,b.distance)<level.clearance)continue
    legal++
    if(a.seconds&&b.seconds)dual++
    const times={A:a.seconds,B:b.seconds}
    waves.forEach((wave,i)=>{
      if(wave.every(e=>times[e.route]*damagePerSecond>=e.hp))results[i].push(c)
    })
  }
  console.log('training solutions',results.map(r=>r.length))
  assert.deepEqual([legal,dual],[828,79])
  assert.ok(results[0].length>2)
  assert.deepEqual(results[1],[[0,3,0],[4,3,-3]])
  assert.deepEqual(results[2],[[0,2,0]])
})
