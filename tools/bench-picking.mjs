import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import vm from 'node:vm';
import * as THREE from 'three';
const root=new URL('../',import.meta.url);
const base=process.argv[2]||'ea833f8becc42092b14187f6aecc4dd1b9f9708a';
const before=execFileSync('git',['show',base+':src/main.js'],{cwd:root,encoding:'utf8'});
const after=readFileSync(new URL('src/main.js',root),'utf8');
const G={level:{entities:[]}};
function extract(src){
 const method=src.slice(src.indexOf('  pick() {'),src.indexOf('  click(fresh) {'));
 return vm.runInNewContext('({'+method+'}).pick',{THREE,G});
}
const a=extract(before), b=extract(after), ray=new THREE.Ray();
const context={raycaster:{ray,setFromCamera(){}}};
function entity(type,x,y,z,r=1,visible=true,dead=false){
 return {type,pos:new THREE.Vector3(x,y,z),pickH:y,pickR:r,root:{visible},dead};
}
const fixed=[entity('enemy',-4,0,-1),entity('enemy',2,0,1.15),entity('enemy',2,0,1.149),entity('loot',2,0,0),entity('interact',2,0,-1.0),entity('enemy',-10,0,0,1,false),entity('enemy',-11,0,0,1,true,true)];
ray.set(new THREE.Vector3(),new THREE.Vector3(1,0,0));
for(const [members,want] of [[fixed,fixed[0]],[fixed.slice(1,5),fixed[2]],[[fixed[1]],null],[fixed.slice(4),null],[[],null]]){
 G.level.entities=members;assert.equal(a.call(context),want);assert.equal(b.call(context),want);
}
let n=78317;
const rng=()=>{n=(Math.imul(n,1664525)+1013904223)>>>0;return n/4294967296;};
const signed=m=>(rng()*2-1)*m;
const types=['enemy','loot','interact','ally'];
let hits=0,comparisons=0;
for(let j=0;j<100;j++){
 G.level.entities=Array.from({length:220},()=>entity(types[(rng()*4)|0],signed(18),rng()*3,signed(18),rng()*2.5,rng()>.13,rng()<.08));
 for(let k=0;k<200;k++){
  ray.set(new THREE.Vector3(signed(18),rng()*7,signed(18)),new THREE.Vector3(signed(1),signed(1),signed(1)).normalize());
  const original=a.call(context), updated=b.call(context);
  assert.equal(updated,original);
  if(original)hits++;comparisons++;
 }
}
console.log(JSON.stringify({comparisons,hits,edgeCases:5,notes:'Identical targeting semantics, including strict radius and tie order.'},null,2));
