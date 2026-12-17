import {chromium} from 'playwright'
import {PNG} from 'pngjs'
import assert from 'node:assert/strict'
import {mkdirSync} from 'node:fs'
import {levels} from '../src/levels.js'
import {solutions} from './solutions.mjs'
mkdirSync('.review',{recursive:true})
const browser=await chromium.launch({channel:process.platform==='win32'?'msedge':undefined,args:['--enable-unsafe-swiftshader']})
try{
  const p=await browser.newPage()
  p.setDefaultTimeout(4800)
  const errors=[]
  p.on('pageerror',e=>{errors.push(e.message);console.log(e.message)})
  p.on('console',m=>{if(m.type()==='error')errors.push(m.text())})
  await p.goto(new URL('../index.html',import.meta.url).href)
  const click=s=>p.click(s),txt=s=>p.innerText(s),shot=async id=>{
    await p.mouse.move(0,0)
    await p.waitForTimeout(180)
    await p.screenshot({path:'.review/'+id+'.png'})
  }
  const saved=()=>p.evaluate(()=>JSON.parse(localStorage.getItem('axiom:c1')))
  const coords=()=>p.locator('.step output').allTextContents()
  const changed=async()=>{
    const pixels=async()=>PNG.sync.read(await p.locator('canvas').screenshot()).data
    const a=await pixels()
    await p.waitForTimeout(340)
    const b=await pixels()
    let colors=0,moved=0
    for(let i=0;i<a.length;i+=4){
      if(Math.abs(a[i]-a[i+2])>100)colors++
      if(Math.abs(a[i]-b[i])>12)moved++
    }
    console.log('canvas',{colors,moved})
    assert.ok(colors>400&&moved>60)
  }
  async function finish(){
    await p.locator('#time').evaluate(e=>{e.value=e.max;e.dispatchEvent(new Event('input'))})
    await click('#start')
    await p.waitForSelector('#next')
    return txt('h2')
  }
  for(const [width,height] of [[1440,900],[390,844],[812,375],[1024,768],[320,620]]){
    await p.setViewportSize({width,height})
    await shot('field'+width)
    assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth),width)
    const axes=p.locator('#field>svg')
    assert.deepEqual(await axes.locator('text').allTextContents(),['+X','+Y','+Z','O'])
    await click('#grid')
    await axes.waitFor({state:'hidden'})
    await click('#grid')
    await axes.waitFor({state:'visible'})
    await click('#front')
    await axes.locator('text').filter({hasText:'⊙ +Z'}).waitFor()
    await click('#top')
    await axes.locator('text').filter({hasText:'⊙ +Y'}).waitFor()
    await click('#iso')
    await click('#start')
    await changed()
    await click('#start')
    const time=await txt('#clock')
    await p.waitForTimeout(220)
    assert.equal(await txt('#clock'),time)
    await click('#retry')
  }
  await p.setViewportSize({width:1440,height:900})
  await click('[title="Y 增加"]')
  assert.ok(await p.isDisabled('#start'))
  await click('#undo')
  await click('[title="Y 减少"]')
  await click('#start')
  assert.equal(await finish(),'域心失守')
  await shot('fail')
  await click('#watch')
  assert.equal(await txt('#state'),'已暂停')
  await click('#retry')
  await click('#sell')
  await click('#buy')
  await click('[data-build=pulse]')
  await click('#undo')
  await click('#undo')
  await click('#levels')
  await click('#restart')
  await click('#speed')
  await click('#speed')
  await click('#start')
  await p.waitForSelector('#next')
  assert.equal(await txt('h2'),'防守成功')
  await click('#again')
  assert.equal(await txt('#wave'),'波次 01 / 03')
  await click('#start')
  assert.equal(await finish(),'防守成功')
  await click('#next')
  await p.reload()
  assert.match(await txt('#wave'),/02/)
  await click('#intel')
  assert.ok(await p.isDisabled('[data-wave="2"]'))
  await click('[data-wave="0"]')
  assert.equal(await txt('#wave'),'重玩 01 / 03')
  await click('[title="Y 减少"]')
  await click('#start')
  assert.equal(await finish(),'域心失守')
  await click('#next')
  assert.equal(await txt('#wave'),'波次 02 / 03')
  assert.deepEqual(await coords(),['-2','3','0'])
  for(const [i,l] of levels.entries()){
    assert.equal(await txt('h1'),l.name)
    for(let w=i===0?1:0;w<3;w++){
      const ts=solutions[i][w]
      if(i||w===1){
        await p.evaluate(ts=>{
          const tap=q=>document.querySelector(q).click()
          while(document.querySelectorAll('#slots button').length)tap('#sell')
          function set(point){
            for(const [i,el] of [...document.querySelectorAll('.step')].entries()){
              const delta=point[i]-Number(el.querySelector('output').textContent)
              for(let j=0;j<Math.abs(delta);j++)(delta>0?el.lastChild:el.firstChild).click()
            }
          }
          for(const t of ts){
            tap('#buy')
            tap('[data-build='+t.type+']')
            set(t.at)
            if(t.type!=='pulse'){tap('#aim');set(t.aim);tap('#at')}
          }
        },ts)
      }else await click('[title="Y 减少"]')
      if(i===0&&w===2){
        const progress=await saved()
        await p.reload()
        await p.setViewportSize({width:320,height:620})
        await click('#waveMenu')
        await shot('replay-menu')
        await click('[data-wave="1"]')
        assert.deepEqual(await coords(),['0','3','0'])
        await click('#start')
        assert.equal(await finish(),'防守成功')
        await click('#again')
        assert.equal(await txt('#wave'),'重玩 02 / 03')
        await click('#start')
        await finish()
        await click('#next')
        assert.deepEqual(await coords(),['0','2','0'])
        assert.deepEqual(await saved(),progress)
        await p.setViewportSize({width:1440,height:900})
      }
      if(w===2)await shot('level'+i)
      assert.ok(await p.isEnabled('#start'),await txt('#notice'))
      await click('#start')
      assert.equal(await finish(),w===2?'关卡完成':'防守成功')
      if(w===2)assert.equal(await p.locator('.earned').count(),3)
      await click('#next')
    }
    console.log(l.name,'OK')
  }
  await shot('campaign')
  assert.equal(await p.locator('.earned').count(),18)
  // Two leaks in the first wave of level 3 leave one life for wave 2.
  await click('[data-level="2"]')
  await click('#levels')
  await click('#restart')
  await click('#start')
  assert.equal(await finish(),'防守成功')
  await click('#next')
  assert.match(await txt('#life'),/^1/)
  const progress=await saved()
  await click('#levels')
  await click('#pickWave')
  await click('[data-wave="0"]')
  assert.match(await txt('#life'),/^3/)
  await click('#sell')
  await p.reload()
  assert.equal(await txt('#wave'),'波次 02 / 03')
  assert.match(await txt('#life'),/^1/)
  assert.deepEqual(await saved(),progress)
  // Pre-update saves do not have per-wave layouts.
  await p.evaluate(()=>{
    const data=JSON.parse(localStorage.getItem('axiom:c1'))
    delete data.missions[0].history
    data.current=0
    localStorage.setItem('axiom:c1',JSON.stringify(data))
  })
  await p.reload()
  await click('#intel')
  await click('[data-wave="1"]')
  assert.deepEqual(await coords(),['-2','3','0'])
  await click('#intel')
  await click('[data-wave="2"]')
  assert.deepEqual(await coords(),['0','2','0'])
  assert.deepEqual((await saved()).score,progress.score)
  console.log('Wave replay, checkpoints, life and old saves OK')
  assert.deepEqual(errors,[])
}finally{await browser.close()}
