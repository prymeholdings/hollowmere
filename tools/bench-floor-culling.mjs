import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import * as T from 'three';
const repo=new URL('../',import.meta.url);
const base=execFileSync('git',['show',(process.argv[2] || '91658af9402bc6ec0ef8a4e8b8ff90db87c64702')+':src/level.js'], {cwd:repo,encoding:'utf8'});
const cand=fs.readFileSync(new URL('src/level.js',repo),'utf8');
const models=new Map();
const propMesh=name=>{
 if(models.has(name))return models.get(name);
 const b=fs.readFileSync(new URL('app/assets/dungeon/'+name+'.glb',repo));
 const j=JSON.parse(b.subarray(20,20+b.readUInt32LE(12)));
 const n=j.nodes.find(x=>x.mesh!==undefined), p=j.meshes[n.mesh].primitives[0], a=j.accessors[p.attributes.POSITION];
 const geo=new T.BufferGeometry();
 geo.boundingBox=new T.Box3(new T.Vector3(...a.min),new T.Vector3(...a.max));
 geo.boundingSphere=geo.boundingBox.getBoundingSphere(new T.Sphere());
 geo.userData.name=name;
 const mat=new T.MeshStandardMaterial();
 const obj=new T.Mesh(geo,mat);
 if(n.matrix)n.matrix.length===16&&obj.applyMatrix4(new T.Matrix4().fromArray(n.matrix));
 else {if(n.translation)obj.position.fromArray(n.translation);if(n.rotation)obj.quaternion.fromArray(n.rotation);if(n.scale)obj.scale.fromArray(n.scale);}
 models.set(name,obj);return obj;
};
function build(source,seed,floor){
 let x=seed;
 const math=Object.create(Math);
 math.random=()=>{x=(Math.imul(x,1664525)+1013904223)>>>0;return x/2**32;};
 const random=math.random;
 const slice=(a,b)=>source.slice(source.indexOf(a),source.indexOf(b,source.indexOf(a)));
 const cls=vm.runInNewContext('(class L{'+slice('  idx(x, y)', '  genTown()')+slice('  instancedProp(name','  placeProp(name')+slice('  buildDungeonVisuals()', '    // walls along floor/solid edges')+'\n}})',{THREE:T,CELL:2,floorChunking:source===cand,Math:math,propMesh,randi:(a,b)=>Math.floor(a+random()*(b-a+1)),pick:a=>a[Math.floor(random()*a.length)]});
 const L=new cls();
 L.root=new T.Group();L.floor=floor;L.genDungeon();L.buildDungeonVisuals();L.root.updateMatrixWorld(true);
 return L;
}
function signatures(L) {
 const out=[]; const m=new T.Matrix4(), c=new T.Color();
 for(const b of L.root.children){
  assert.equal(b.castShadow,false);assert.equal(b.receiveShadow,true);
  for(let i=0;i<b.count;i++){
   b.getMatrixAt(i,m);b.getColorAt(i,c);out.push([b.geometry.userData.name,...m.elements,c.r,c.g,c.b].join(','));
  }
 }
 return out.sort();
}
let bases=0,cands=0,draw0=0,draw1=0,views=0;
for(let f=1;f<=100;f++){
 const A=build(base,102545+f*97,f), B=build(cand,102545+f*97,f);
 assert.deepEqual(signatures(A),signatures(B));
 for(const at of [A.startPos,A.downPos,...A.rooms.slice(1,3).map(r=>A.toWorld(...A.center(r)))]){
  const cam=new T.PerspectiveCamera(40,1.6,.5,260);
  cam.position.copy(at).add(new T.Vector3(0,17.22,11.48));
  cam.lookAt(at.clone().add(new T.Vector3(0,.8,0)));
  cam.updateMatrixWorld(true);
  const F=new T.Frustum().setFromProjectionMatrix(new T.Matrix4().multiplyMatrices(cam.projectionMatrix,cam.matrixWorldInverse));
  const AOn=A.root.children.filter(o=>F.intersectsObject(o)), BOn=B.root.children.filter(o=>F.intersectsObject(o));
  for (const b of B.root.children.filter(o=>!BOn.includes(o))){
   const m=new T.Matrix4();
   for(let j=0;j<b.count;j++){b.getMatrixAt(j,m);assert.equal(F.intersectsSphere(b.geometry.boundingSphere.clone().applyMatrix4(m)),false);}
  }
  bases+=AOn.reduce((n,o)=>n+o.count,0); cands+=BOn.reduce((n,o)=>n+o.count,0);
  draw0+=AOn.length;draw1+=BOn.length;views++;
 }
}
assert(cands<bases*.67);
console.log(JSON.stringify({floors:100,views,visibleBatchTileInstances:{baseline:bases,candidate:cands,reductionPercent:(100*(1-cands/bases)).toFixed(1)},floorDrawBatches:{baseline:draw0,candidate:draw1},tested:'seeded game-generated layouts, actual GLB bounds, Three.js frustum math; not rendered FPS'},null,2));
