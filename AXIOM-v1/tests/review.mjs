import {chromium} from 'playwright'
import {PNG} from 'pngjs'
import assert from 'node:assert/strict'
import {mkdirSync} from 'node:fs'
mkdirSync('.review',{recursive:true})
const browser=await chromium.launch({channel:process.platform==='win32'?'msedge':undefined,args:['--enable-unsafe-swiftshader']})
try{
  const page=await browser.newPage()
  page.setDefaultTimeout(6000)
  const errors=[]
  page.on('pageerror',e=>{errors.push(e);console.error(e)})
  for(const [width,height] of [[1440,900],[390,844],[1024,768]]){
    await page.setViewportSize({width,height})
    await page.goto(new URL('../study.html',import.meta.url).href)
    const snap=async name=>{
      await page.mouse.move(0,0)
      await page.waitForTimeout(160)
      await page.screenshot({path:'.review/'+width+'-'+name+'.png'})
    }
    await page.waitForSelector('#world canvas')
    const shot=async()=>PNG.sync.read(await page.locator('#world canvas').screenshot()).data
    const a=await shot()
    await page.waitForTimeout(320)
    const b=await shot()
    let colors=0,moved=0
    for(let i=0;i<a.length;i+=4){
      if(Math.abs(a[i]-a[i+2])>100)colors++
      if(Math.abs(a[i]-b[i])>12)moved++
    }
    console.log(width,{colors,moved})
    assert.ok(colors>300&&moved>50)
    await page.click('#play')
    await page.mouse.move(0,0)
    await snap('map')
    await page.click('[title="Y 减少"]')
    assert.deepEqual(await page.locator('output').allTextContents(),['2.12 s','4.36 s'])
    await page.click('#front')
    await snap('front')
    await page.click('#home')
    await page.click('[title="Y 增加"]')
    assert.ok(await page.locator('#note').innerText())
    await page.click('#home')
    await page.click('#top')
    await snap('top')
    await page.click('[data-tab=models]')
    await snap('model')
    await page.locator('#modelsList button').nth(6).click()
    await snap('core')
    await page.click('[data-tab=audio]')
    await page.locator('#tracks button').last().click()
    await page.waitForTimeout(140)
    assert.equal(await page.locator('#tracks button.on').count(),1)
    await snap('audio')
    await page.click('[data-tab=map]')
    assert.equal(await page.locator('#tracks button.on').count(),0)
  }
  assert.deepEqual(errors,[])
}finally{await browser.close()}
