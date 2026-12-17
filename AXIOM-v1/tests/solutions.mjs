import {tower} from '../src/levels.js'
const p=(...at)=>tower('pulse',at),a=(at,aim)=>tower('axis',at,aim),d=(at,aim)=>tower('plane',at,aim)
export const solutions=[
  [[p(-2,3,0)],[p(0,3,0)],[p(0,2,0)]],
  Array(3).fill([a([-6,0,3],[-2,2,1]),a([-6,5,-3],[-2,3,-1])]),
  Array(3).fill([p(0,2,0),d([-2,2,0],[0,2,0])]),
  Array(3).fill([p(-2,2,0),p(0,2,0),d([-3,2,0],[0,2,0])]),
  Array(3).fill([a([-1,4,2],[4,4,2]),a([-1,0,-2],[4,0,-2])]),
  Array(3).fill([p(-4,2,0),p(-1,3,0),p(1,2,0),p(4,3,0)])
]
