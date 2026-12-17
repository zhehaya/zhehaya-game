import first from '../assets/levels/01-skew.json' with {type:'json'}
import {path} from './geometry.js'
const route=(id,name,model,speed,...points)=>({id,name,model,speed,points})
const pack=(route,hp,count,delay=0,gap=2)=>Array.from({length:count},(_,i)=>({route,hp,time:delay+gap*i}))
export const tower=(type,at,aim=[0,2,0])=>({type,at,aim})
const helix=phase=>Array.from({length:65},(_,i)=>{
  const t=phase+i*Math.PI/16
  return [-5+10*i/64,2.5+1.7*Math.cos(t),2*Math.sin(t)]
})
const all=['pulse','axis','plane']
const fork=[-2,2,0]
const atlas=[
  {
    ...first,english:'SKEW LINES',life:1,budget:3,par:3,types:['pulse'],
    initial:[tower('pulse',[-2,3,0])],waves:first.training.waves,
    hints:['矢锋有 28 点生命。弦波塔每秒造成 10 点伤害，至少要覆盖高轨 2.80 秒。','两轨俯视相交，实际相隔三格。高轨需要 3.20 秒，低轨需要 2.50 秒。','棱甲需要 4 秒，矢锋只需 2 秒。把球心向低轨靠近一格。']
  },
  {
    name:'斜贯',english:'DIAGONAL',core:[6,2,0],budget:8,par:8,types:['axis','pulse'],
    routes:[
      route('A','斜升','dart',1.6,[-4,1,2],[4,5,-2],[6,2,0]),
      route('B','俯冲','shard',1.3,[-4,4,-2],[4,0,2],[6,2,0])
    ],
    initial:[tower('axis',[-6,0,3],[-2,2,1])],
    waves:[pack('A',24,5,0,.7),[...pack('B',28,5,0,.9),...pack('A',24,3,2,.8)],
      [...pack('A',36,7,0,.64),...pack('B',36,7,.2,.73)]],
    hints:['斜升轨每向右 2 格，便上升 1 格、向负 Z 移动 1 格。共线时能连续贯穿整队。','两条直线交叉，斜率相反。俯冲轨入口在 (−4, 4, −2)，延长线通向战场边界。','每个目标至少需要 4 次贯穿。把两座塔对准各自轨道的延长线。']
  },
  {
    name:'共面',english:'COPLANAR',core:[6,2,0],budget:5,par:5,types:['pulse','plane'],
    routes:[
      route('A','上弦','dart',1,[-5,5,3],[-3,3,0],[3,3,0],[6,2,0]),
      route('B','下弦','shard',1,[-5,0,-3],[-3,1,0],[3,1,0],[6,2,0]),
      route('C','侧弦','dart',1,[-5,0,4],[-3,2,1],[3,2,1],[6,2,0])
    ],
    initial:[tower('pulse',[0,2,0])],
    waves:[pack('A',48,2,0,5.6),[...pack('A',49,2,0,12),...pack('B',49,2,6,12)],
      [...pack('A',51,2,0,18),...pack('B',51,2,6,18),...pack('C',51,2,12,18)]],
    hints:['弦波的照射时间略短。截面塔的圆盘与法向垂直，入球后立即减速最有效。','上、下两弦在中段平行。圆盘法向沿 X 轴时可以同时截住两条线。','三条弦到球心的距离可以相等。一张横切三条航线的圆盘，能为每个目标多争取 0.8 秒。']
  },
  {
    name:'错峰',english:'PHASE SHIFT',core:[5,2,-4],budget:8,par:8,types:['pulse','plane'],
    routes:[
      route('A','快线','dart',1.45,[-6,5,1],[-4,3,0],[3,3,0],[5,2,-4]),
      route('B','慢线','shard',1.08,[1,0,5],[0,1,3],[0,1,-3],[5,2,-4])
    ],
    initial:[tower('pulse',[0,2,0])],
    waves:[[...pack('A',28,4,0,3.6),...pack('B',32,4,1,3.6)],
      [...pack('A',31,4,0,3.8),...pack('B',36,4,1,3.8)],
      [...pack('A',42,5,0,4),...pack('B',38,5,1.6,4)]],
    hints:['单塔无法同时照射两体。两座球塔各守一段，能给交点减压。','快线更需要延长照射。减速盘应穿过快线入球后的第一小段。','让快线先减速，慢线晚一点接火。两座塔既要分担目标，也要能共同覆盖一段快线。']
  },
  {
    name:'分形',english:'BIFURCATION',core:[6,2,0],budget:10,par:8,types:all,
    routes:[
      route('S','母轨','twins',1.25,[-6,4,2],fork),
      route('A','上支','dart',1.38,fork,[0,4,2],[4,4,2],[6,2,0]),
      route('B','下支','shard',1.15,fork,[0,0,-2],[4,0,-2],[6,2,0])
    ],
    initial:[tower('pulse',[0,3,1])],
    waves:[...Array.from({length:3},(_,i)=>pack('S',140,3+i,0,3.8-i*.36).map(e=>({...e,children:[{route:'A',hp:20+6*i},{route:'B',hp:22+6*i}]})))],
    hints:['母体到分岔点后分裂成两个满血子体。上支和下支各需要一道防线。','两支的中段均平行于 X 轴，沿直线延长线布置贯轴塔。','两个子体都要承受四次贯穿。将第三座塔放在分岔附近或终点补伤害。']
  },
  {
    name:'回环',english:'DOUBLE HELIX',core:[6,2.5,0],budget:12,par:12,types:all,
    routes:[
      route('A','上环','dart',2,...helix(0),[6,2.5,0]),
      route('B','下环','shard',1.7,...helix(Math.PI),[6,2.5,0])
    ],
    initial:[tower('pulse',[-3,2,0]),tower('pulse',[2,3,0])],
    waves:[[...pack('A',41,4,0,3.4),...pack('B',42,4,1.6,3.4)],
      [...pack('A',47,5,0,3),...pack('B',53,5,.4,3.3)],
      [...pack('A',52,6,0,3.15),...pack('B',60,6,.6,3.15)]],
    hints:['两条螺旋围绕同一根轴。塔心靠近轴线，可以在不同时间照射两条航线。','沿 X 轴分散塔心，让各塔分段接力。上下交错一格会改变再次入域的时机。','两队的生命与速度不同。比较每座塔在两条轨道内的覆盖时长，并留意目标占用。']
  }
]
export const levels=atlas.map((l,index)=>({
  life:3,bounds:first.bounds,clearance:first.clearance,index,...l,
  paths:l.routes.map(path),waves:l.waves.map(w=>w.slice().sort((a,b)=>a.time-b.time))
}))
