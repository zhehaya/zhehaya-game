import {readFileSync as read,writeFileSync as write,mkdirSync} from 'node:fs'
import {build} from 'esbuild'
import {GLTFExporter} from 'three/addons/exporters/GLTFExporter.js'
import validator from 'gltf-validator'
import {model} from '../src/models.js'
import catalog from '../assets/catalog.json' with {type:'json'}
import sounds from './sound.mjs'
for(const dir of ['models','icons','audio']) mkdirSync('assets/'+dir,{recursive:true})
globalThis.FileReader=class{
  async readAsArrayBuffer(blob){
    this.result=await blob.arrayBuffer()
    this.onloadend()
  }
}
const glyphs={
  pulse:'<circle cx="16" cy="16" r="12"/><ellipse cx="16" cy="16" rx="12" ry="4"/><path d="M16 8l4 8-4 8-4-8z"/>',
  axis:'<path d="M16 29V3m-5 5 5-5 5 5M4 23l6-4V9l-6 4zm24 0-6-4V9l6 4z"/>',
  plane:'<path d="M2 16l14-6 14 6-14 6zM9 9l7-6 7 6M9 23l7 6 7-6"/>',
  dart:'<path d="M16 3 5 27l11-5 11 5zM16 3v19"/>',
  shard:'<path d="M16 3 5 10v12l11 7 11-7V10zM5 10l11 7 11-7M16 17v12M5 15l11 7 11-7"/>',
  twins:'<path d="M10 4 3 16l7 12 6-12zm12 0-6 12 6 12 7-12z"/>',
  core:'<path d="M16 2 3 12l5 14 16 2 5-15zM3 12l18-1 3 17L11 18l5-16 5 9 8 2-18 5-3 8"/>',
  gate:'<circle cx="16" cy="16" r="11"/><path d="M2 16h7m14 0h7M16 2v7m0 14v7"/>'
}
const icons={}
for(const [id] of catalog){
  const glb=new Uint8Array(await new GLTFExporter().parseAsync(model(id),{binary:true}))
  const result=await validator.validateBytes(glb)
  if(result.issues.numErrors||result.issues.numWarnings) throw Error(JSON.stringify(result.issues))
  console.log(id, result.info.totalTriangleCount,'triangles',glb.length,'bytes')
  write('assets/models/'+id+'.glb',glb)
  icons[id]='<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32" width="32" height="32" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round">'+glyphs[id]+'</svg>'
  write('assets/icons/'+id+'.svg',icons[id])
}
const audio=sounds.map(({id,title,d,data})=>{
  write('assets/audio/'+id+'.wav',data)
  return {id,title,d,url:'data:audio/wav;base64,'+data.toString('base64')}
})
const license=['three','lucide'].map(k=>k+'\n'+read('node_modules/'+k+'/LICENSE','utf8')).join('\n')
write('NOTICE.txt',license)
for(const [name,style,output] of [['review','style','study'],['game','game','index']]){
  const js=await build({entryPoints:['src/'+name+'.js'],define:{SOUNDS:JSON.stringify(audio),GLYPHS:JSON.stringify(icons)},bundle:true,format:'iife',minify:true,write:false})
  const page=read('src/'+name+'.html','utf8').replace('/*css*/',()=>read('src/'+style+'.css','utf8')).replace('/*js*/',()=>js.outputFiles[0].text)
  write(output+'.html',page+'\n<!--\n'+license+'\n-->')
}
