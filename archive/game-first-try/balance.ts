import { engine, need, health } from './engine.ts'
for (const duo of [false,true]) for (const [name,loud,pace] of [['ballad',.2,1.2],['pop',.4,2],['metal',.6,2.6]] as const) {
  const save={depth:1,kills:0,bosses:0,team:{} as any,heard:0}, g=engine(save); g.team([{id:'',name:'L',sings:true,x:-220,y:34},...(duo?[{id:'d',name:'D',sings:false,x:-320,y:90}]:[])])
  let t=0,b=0,downs=0,wasd=0,max=0; const out:string[]=[]
  for(let i=0;i<60*60*60;i++){t+=1/60;b+=pace/60;const beat=b>=1;if(beat)b--;const song=t%220,drop=[70,150].map(d=>song-d),dim=drop.some(d=>d<0&&d>-4)?1:0,hit=Math.max(0,...drop.map(d=>d>=0?Math.exp(-d*.9):0))
   g.step(1/60,{beat,pace,loud:loud*(song<20?.5:1),bands:[loud,loud,loud,loud,loud*.8,loud*.6,loud*.5,loud*.4],dim,hit,on:true});g.news.length=0;max=Math.max(max,g.foes.length)
   if(g.down&&!wasd)downs++;wasd=g.down;const m=t/60;if([1,4,10,30,60].some(x=>Math.abs(m-x)<1/7200))out.push(`${Math.round(m)}m lv${save.team[''].lv} d${save.depth} k${save.kills} ko${downs}`)}
  console.log(duo?'duo ':'solo',name,out.join(' | '),'most',max)}
