import test from 'node:test'
import assert from 'node:assert/strict'
import {path,cylinder,disk} from '../src/geometry.js'
import {levels,tower} from '../src/levels.js'
import {simulate,valid,spent,frame} from '../src/battle.js'
import {solutions} from './solutions.mjs'
import audio from '../tools/sound.mjs'
test('18 波零漏，结算与回看一致',()=>{
  for(const [i,l] of levels.entries()){
    let hp=l.life
    for(const w of l.waves.keys()){
      const ts=solutions[i][w]
      assert.ok(spent(ts)<=l.par)
      const result=simulate(l,w,ts,hp)
      assert.equal(result.leaks.length,0,l.name+' '+w)
      hp=result.life
      for(const e of result.enemies){
        assert.ok(Number.isFinite(e.end)&&e.end>=e.start)
        assert.ok(Math.abs(frame(e,e.end).hp-e.hp)<.000001)
        if(e.state==='kill')assert.equal(e.hp,0)
        else assert.equal(e.state,'split')
      }
      if(i===4)assert.equal(result.kills,l.waves[w].length*2)
    }
  }
})
test('首关实战遍历全部坐标，保持三波解数',()=>{
  const counts=[0,0,0]
  for(let x=-6;x<=6;x++)for(let y=0;y<=5;y++)for(let z=-5;z<=5;z++){
    const list=[tower('pulse',[x,y,z])]
    if(valid(levels[0],list))continue
    for(let i=0;i<3;i++)if(simulate(levels[0],i,list).won)counts[i]++
  }
  assert.deepEqual(counts,[93,2,1])
})
test('圆盘穿越、折返与有限圆柱',()=>{
  const create=points=>path({points,speed:1})
  const o=[0,0,0],n=[1,0,0],a=[-2,0,0],b=[2,0,0]
  assert.equal(disk(create([a,o,b]),o,n,1).cuts.length,1)
  assert.equal(disk(create([a,o,a]),o,n,1).cuts.length,0)
  assert.equal(disk(create([a,[0,2,0],b]),o,n,1).cuts.length,0)
  assert.equal(cylinder(create([a,b]),o,n,.45,1).seconds,1)
  assert.equal(cylinder(create([[0,-1,0],[0,1,0]]),o,n,.5,1).seconds,1)
})
test('净空、重叠、零向量与能量约束',()=>{
  assert.match(valid(levels[0],[tower('pulse',[0,4,0])]),/航线/)
  assert.match(valid(levels[1],[...levels[1].initial,...levels[1].initial]),/重叠/)
  assert.match(valid(levels[1],[tower('axis',[0,5,0],[0,5,0])]),/重合/)
  assert.match(valid(levels[0],[...levels[0].initial,...levels[0].initial]),/能量/)
})
test('减速改变末波，失守扣耐久',()=>{
  const ts=solutions[3][2]
  const fail=simulate(levels[3],2,ts.slice(0,2))
  assert.equal(fail.leaks.length,3)
  assert.equal(fail.life,0)
  assert.equal(fail.won,false)
  assert.ok(simulate(levels[3],2,ts).events.some(ev=>ev.state==='plane'))
})
test('失守波形无削顶且有足够电平',()=>{
  const buf=audio.find(s=>s.id==='breach').data
  let peak=0,sum=0
  for(let i=44;i<buf.length;i+=2){
    const amp=buf.readInt16LE(i)/32768
    peak=Math.max(peak,Math.abs(amp))
    sum+=amp*amp
  }
  const rms=Math.sqrt(sum/((buf.length-44)/2))
  console.log('Breach peak / RMS',peak,rms)
  assert.ok(peak<.95&&rms>.12)
})
