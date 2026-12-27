'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {questions:q,follow:h,model:f}=require('../../tools/irodori/core/edition');
const p=require('../../tools/irodori/core/profile')(q,h,f), engine=require('../../tools/irodori/core/engine')(q,f.joint);

function variants(a) {
  return a.reduce((rows,[v,w])=>rows.flatMap(r=>w==null?[[...r,v]]:[[...r,v],[...r,w]]),[[]]);
}
function extremes(a){return [Math.min(...a),Math.max(...a)]}
function equalRange(actual,a) {
  extremes(a).forEach((v,i)=>assert.ok(Math.abs(v-actual[i])<1e-8,JSON.stringify({actual,expected:extremes(a)})));
}
const other=v=>v<3?v+1:v-1;

test('fixed main questions match exhaustive combinations for all five scores and selected predictions',()=>{
  let seed=888, checked=0;
  const next=()=>((seed=Math.imul(1664525,seed)+1013904223>>>0)>>>12)%6;
  for(let k=0;k<12;k++){
    const ses=p.session('joint'), ix=[],a=[];
    let s;
    while((s=ses.snapshot()).stage==='main'){
      const v=next(),w=(ix.length+k)%4===0?other(v):null;
      ix.push(s.index);a.push([v,w]);ses.take(v,w);
    }
    ses.choose(s.nc?'all':'preview');
    while(ses.snapshot().stage==='verify')ses.take(next());
    const r=ses.result(),primary=a.map(([v])=>v);
    assert.deepEqual(r.scores,engine.fixedScores(ix,primary));
    const all=variants(a),scores=all.map(v=>engine.fixedScores(ix,v));
    r.bounds.forEach((b,i)=>assert.deepEqual(b,extremes(scores.map(row=>row[i]))));
    const diffs=all.map(v=>p.fixedDifferences(ix,v));
    for (const e of r.entries) {
      equalRange(e.range,diffs.map(d=>d[e.pick]));
      checked++;
    }
  }
  assert.ok(checked>0);
});

test('all 18 manual comparisons match exhaustive marked and single-step verification',()=>{
  const main=Array(20).fill(3);
  for(let k=0;k<18;k++){
    const run=p.session('short',main,k),a=[];
    while(run.snapshot().stage==='verify'){
      const v=(a.length*5+k)%6;
      a.push([v,other(v)]);run.take(v,other(v));
    }
    const e=run.result().entries[0];
    function observe(v){return p.session('short',main.concat(v),k).result().entries[0].observed}
    equalRange(e.observedRange,variants(a).map(observe));
    const primary=a.map(([v])=>v),values=[observe(primary)];
    primary.forEach((v,i)=>{
      for(const w of [v-1,v+1]) if(w>=0 && w<=5){
        const row=primary.slice();row[i]=w;values.push(observe(row));
      }
    });
    equalRange(e.oneStep,values);
  }
});

test('adjacent answers only, with no silent changes to the selected pair order',()=>{
  const seed=p.session('short');
  for(const a of [[0,-1],[5,6],[3,3],[3,1],[2,2.5]])assert.throws(()=>seed.take(...a));
  assert.equal(seed.snapshot().n,0);
  const run=p.session('short',[0,1,5,4].map(v=>[v,other(v)]));
  const {sensitive,nc,focus}=run.snapshot();
  assert.deepEqual([sensitive,nc,focus],[2,3,8]);
  run.choose('focus');
  while(run.snapshot().stage==='verify')run.take(3);
  assert.deepEqual(run.result().entries.map(e=>e.pick),[2,17]);
});
