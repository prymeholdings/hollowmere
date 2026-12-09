import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import vm from 'node:vm';
const repo=new URL('../',import.meta.url);
const base=process.argv[2]||'6814258aaa93c8f762e1b3fa0ad491f31a8e839b';
const old=p=>execFileSync('git',['show',base+':'+p],{cwd:repo,encoding:'utf8'});
const current=p=>readFileSync(new URL(p,repo),'utf8');
function fn(src,name,next,scope){
 const start=src.indexOf('  '+name+'('),end=src.indexOf(next,start);
 assert(start>=0&&end>start);
 return vm.runInNewContext('({'+src.slice(start,end)+'}).'+name,scope);
}
function mapRun(src,safe,big,w,h,pcx,pcy,all){
 let reads=0,paint=0;
 const idx=(x,y)=>y*w+x,cellOf=p=>[p.x,p.y];
 const L={safe,w,h,idx,cellOf,explored:new Uint8Array(w*h),entities:[]};
 const cells=new Uint8Array(w*h);
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){
  cells[idx(x,y)]=(x*73+y*19+x*y)%17<10?1:0;
  L.explored[idx(x,y)]=Number(all||((x+y)%11)<8);
 }
 L.cells=new Proxy(cells,{get:(a,p)=>{reads++;return a[p];}});
 const p={pos:{x:pcx,y:pcy},root:{rotation:{y:0.1}}};
 L.entities=[{type:'enemy',pos:{x:pcx+1,y:pcy+1}},{type:'ally',pos:{x:pcx-1,y:pcy-1}},{type:'interact',kind:'portal',pos:{x:pcx+2,y:pcy}}];
 const size=big?560:208,commands=[],path=[];
 const intersects=(x,y,X,Y,pad=0)=>X+pad>0&&Y+pad>0&&x-pad<size&&y-pad<size;
 const ctx={fillStyle:'',strokeStyle:'',lineWidth:1,
  fillRect(x,y,w,h){paint++;if(intersects(x,y,x+w,y+h)) commands.push(['rect',this.fillStyle,x,y,w,h]);},
  beginPath(){path.length=0;},moveTo(x,y){path.push([x,y]);},lineTo(x,y){path.push([x,y]);},
  stroke(){paint++; const [a,b]=path;if(intersects(Math.min(a[0],b[0]),Math.min(a[1],b[1]),Math.max(a[0],b[0]),Math.max(a[1],b[1]),this.lineWidth/2))commands.push(['stroke',this.strokeStyle,...a,...b]);},
  arc(...a){commands.push(['arc',this.fillStyle,...a]);},fill(){},closePath(){},
  save(){},restore(){},rotate(...a){commands.push(['rotate',...a]);},translate(...a){commands.push(['translate',...a]);},
 };
 const canvas={width:208,height:208,getContext:()=>ctx};
 const $=s=>s==='#minimap'?canvas:{classList:{toggle(){}}};
 fn(src,'drawMinimap','  // ---------------- tooltip',{$,G:{level:L,player:p,pet:null}}).call({main:{bigMap:big}});
 return {reads,paint,commands};
}
const ba=old('src/ui.js'),ca=current('src/ui.js');let cases=0,smallBr=0,smallCr=0,smallBp=0,smallCp=0;
for(const [w,h,safe] of [[84,80,true],[58,58,false],[18,26,true],[17,14,false]]){
 for(const big of [false,true])for(const all of [false,true])for(const x of [0,1,7,Math.floor(w/2),w-1])for(const y of [0,1,6,Math.floor(h/2),h-1]){
  const a=mapRun(ba,safe,big,w,h,x,y,all), b=mapRun(ca,safe,big,w,h,x,y,all);
  assert.deepEqual(b.commands,a.commands,{w,h,safe,big,all,x,y});
  if(!big){smallBr+=a.reads;smallCr+=b.reads;smallBp+=a.paint;smallCp+=b.paint;}
  cases++;
 }
}
const A=fn(old('src/level.js'),'explore','  // ---------- visuals',{}),B=fn(current('src/level.js'),'explore','  // ---------- visuals',{});
function explore(f){
 const L={w:58,h:58,explored:new Uint8Array(58*58),calls:0,idx(x,y){this.calls++;return y*this.w+x;},cellOf(p){return p;}};
 for(let i=0;i<6000;i++){
  if(i===3000)L.explored=new Uint8Array(58*58);
  const x=Math.floor(i/17)%58,y=Math.floor(i/73)%58;
  f.call(L,[x,y],(i%501)<9?3:7);
 }
 return L;
}
const a=explore(A),b=explore(B);
assert.deepEqual(a.explored,b.explored);
assert(b.calls<a.calls*.2);
console.log(JSON.stringify({scenarios:cases,minimapSmall:{terrainReads:[smallBr,smallCr],paintCalls:[smallBp,smallCp]},explore:{frames:6000,tileWrites:[a.calls,b.calls]},limitations:'Visible draw commands and exploration cells compared, not rendered frame rate.'},null,2));
