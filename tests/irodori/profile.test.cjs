'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const {createHash} = require('node:crypto');
const edition = require('../../tools/irodori/core/edition.js');
const {questions,follow,model} = edition;
const app = require('../../tools/irodori/core/profile.js')(questions,follow,model);
const mainIDs = new Set(questions.ids.flat().map(Math.abs));
const held = new Set(model.meta.flatMap(m=>m.held.map(Math.abs)));

test('edition 09 preserves all questions, keys and coefficients',()=>{
  assert.equal(createHash('sha256').update(JSON.stringify(edition)).digest('hex'),
    'bee9752d780e21da3a826028443aa6be439edacb86a952bac6a5240ddf157b16');
  assert.equal(mainIDs.size,50);
  assert.equal(held.size,31);
  assert.equal(model.pairs.length,18);
  assert.deepEqual(held,new Set(Object.keys(follow).map(Number)));
  assert.ok([...held].every(k=>!mainIDs.has(k)));
});

function verify(run,answer) {
  const used=new Set();
  let s;
  while((s=run.snapshot()).stage==='verify'){
    assert.ok(held.has(s.id) && !used.has(s.id));
    used.add(s.id);
    run.take(answer(s.count));
  }
  const r=run.result();
  assert.equal(used.size,r.extra);
  return r;
}

for (const [mode,seq,scores,picks,deltas] of [
  ['joint','200552315502310323043025253033054255',[56,58,72,64,50],[14,3,0],[-2.41906224,1.24375651,-1.10293543]],
  ['short','0154',null,[13,2,17],[-2.16531309,1.09123553,0.99641647]]
]) test(mode+' synthetic full and partial verification',()=>{
  const newSession=act=>app.session(mode,[...seq].map(Number),act);
  const cut=newSession(null);
  const view=cut.snapshot();
  assert.deepEqual(Object.keys(view).sort(),['all','first','n','nc','stage']);
  assert.equal(view.nc,3);
  assert.throws(()=>cut.result());
  const a=verify(newSession('all'),n=>n%6);
  const b=verify(newSession('all'),n=>5-n%6);
  assert.equal(view.all,a.extra);
  assert.deepEqual(a.scores,scores);
  assert.deepEqual(b.scores,scores);
  assert.deepEqual(a.entries.map(t=>t.pick),picks);
  a.entries.forEach((entry,i)=>{
    assert.ok(Math.abs(entry.delta-deltas[i])<1e-7);
    assert.equal(entry.delta,b.entries[i].delta);
    assert.ok(Number.isFinite(entry.observed));
  });
  const first=verify(newSession('first'),()=>0);
  assert.equal(first.entries.length,1);
  assert.equal(view.first,first.extra);
  const preview=newSession('preview').result();
  assert.equal(preview.entries.length,1);
  assert.equal(preview.extra,0);
  assert.equal(preview.entries[0].observed,null);
  assert.equal(preview.entries[0].delta,a.entries[0].delta);
});
for(const mode of ['short','joint'])test(mode+' abstention and all 18 choices',()=>{
  const main=app.session(mode);
  const answers=[];
  while(main.snapshot().stage==='main'){
    main.take(3);
    answers.push(3);
  }
  assert.equal(main.snapshot().nc,0);
  assert.throws(()=>main.choose('all'));
  assert.deepEqual(app.session(mode,answers,'preview').result().entries,[]);
  model.pairs.forEach((_,i)=>{
    const result=verify(app.session(mode,answers,i),n=>n%6);
    assert.equal(result.entries.length,1);
    assert.equal(result.entries[0].delta,null);
    assert.equal(result.entries[0].pick,i);
    assert.ok(result.extra>=3 && result.extra<=6);
  });
});
test('limits, ordering and deduplication over 2,000 synthetic sessions',()=>{
  let seed=758194;
  const random=()=>Math.floor(6*((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296));
  for (const mode of ['joint','short']){
    const sizes=new Set();
    for(let j=0;j<1000;j++){
      const p=app.session(mode),seen=new Set();
      let s;
      while((s=p.snapshot()).stage==='main'){
        assert.ok(!seen.has(s.id) && mainIDs.has(s.id));
        seen.add(s.id);
        p.take(j%2?random():2+random()%2);
      }
      assert.ok(mode==='joint' ? s.n>=24 && s.n<=36 : s.n>=4 && s.n<=20);
      sizes.add(s.nc);
      p.choose(s.nc?'all':'preview');
      const r=verify(p,random);
      assert.equal(new Set(r.entries.map(e=>e.axis)).size,s.nc);
      if (r.scores) assert.ok(r.scores.every(v=>v>=0 && v<=100 && v%2===0));
      let peak=Infinity;
      for(const e of r.entries){
        const gap=Math.abs(e.delta);
        assert.ok(gap<=peak && gap>model.cuts[mode].select10);
        peak=gap;
      }
    }
    assert.deepEqual(sizes,new Set([0,1,2,3]));
  }
});
