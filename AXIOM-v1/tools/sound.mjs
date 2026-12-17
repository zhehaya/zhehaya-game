const cues=[
  ['select','定位',.16,[[0,880,.3,.041,1],[.034,1320,.22,.036,1]]],
  ['deploy','部署',.54,[[0,220,.38,.1,2],[.05,440,.26,.14,1],[.1,660,.27,.12,1],[.15,880,.14,.13,1]]],
  ['pulse','弦波',.29,[[0,720,.38,.066,.32],[0,205,.23,.064,.64]]],
  ['axis','贯穿',.41,[[0,1570,.28,.1,.055],[0,530,.28,.13,.18],[.014,110,.22,.08,.4]]],
  ['plane','截流',.65,[[0,440,.24,.16,.67],[.06,660,.25,.18,.67],[.12,880,.26,.18,.67]]],
  ['breach','失守',.92,[[0,196,.56,.19,.65],[0,99,.51,.18,.62],[0,588,.32,.16,.65],[.21,146,.65,.24,.7],[.21,73,.55,.22,.64],[.21,438,.4,.24,.7]]],
  ['clear','清场',1.22,[[0,330,.3,.25,1],[.09,495,.25,.23,1],[.18,660,.26,.28,1],[.29,990,.21,.29,1]]]
]
function wav(seconds,notes){
  const rate=44100,n=Math.round(seconds*rate),out=Buffer.alloc(n*2+44)
  out.write('RIFF')
  out.writeUInt32LE(out.length-8,4)
  out.write('WAVEfmt ',8)
  out.writeUInt32LE(16,16)
  out.writeUInt16LE(1,20)
  out.writeUInt16LE(1,22)
  out.writeUInt32LE(rate,24)
  out.writeUInt32LE(rate*2,28)
  out.writeUInt16LE(2,32)
  out.writeUInt16LE(16,34)
  out.write('data',36)
  out.writeUInt32LE(n*2,40)
  for(let i=0;i<n;i++){
    let signal=0
    for(const [at,hz,vol,decay,shift] of notes){
      const t=i/rate-at
      if(t<0) continue
      const phase=2*Math.PI*hz*(shift*t+(1-shift)*.053*(1-Math.exp(-t/.053)))
      signal+=vol*Math.min(1,t/.004)*Math.exp(-t/decay)*(Math.sin(phase)+.11*Math.sin(phase*2.01))
    }
    out.writeInt16LE(Math.round(27800*Math.tanh(signal)*Math.min(1,(n-i-1)/1600)),44+2*i)
  }
  return out
}
export default cues.map(([id,title,d,notes])=>({id,title,d,data:wav(d,notes)}))
