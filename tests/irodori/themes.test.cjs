'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {model,questions,follow}=require('../../tools/irodori/core/edition');
const data=require('../../tools/irodori/core/theme-data');
const m=require('../../tools/irodori/core/themes')(data,questions);
const profile=require('../../tools/irodori/core/profile')(questions,follow,model);

test('All 32 theme items are disjoint from both earlier pools',()=>{
  const original=new Set(questions.ids.flat().map(Math.abs).concat(Object.keys(follow).map(Number)));
  const pool=data.themes.flatMap(t=>t.ids.map(Math.abs));
  assert.equal(new Set(pool).size,32);
  assert.ok(!pool.some(v=>original.has(v)));
  assert.ok(data.themes.every(t=>t.items.length===4&&t.ids.length===4));
  const reference=require('./theme-metrics.json');
  for(const [i,t] of data.themes.entries()){
    for(const mode of ['joint','short','solo'])assert.deepEqual(data.metrics[mode][i],reference[t.name][mode]);
  }
});
const bounds=(r,values)=>{
  assert.ok(Math.abs(Math.min(...values)-r.low)<1e-8);
  assert.ok(Math.abs(Math.max(...values)-r.high)<1e-8);
  assert.ok(r.low>=0 && r.high<=100 && r.low<=r.point+1e-10 && r.high+1e-10>=r.point);
};
const variants=p=>p.reduce((rows,[v,a])=>rows.flatMap(row=>a==null?[[...row,v]]:[[...row,v],[...row,a]]),[[]]);
test('Theme ranges are exact for joint, short and direct entry with uncertain responses',()=>{
  for(const mode of ['joint','short','solo']){
    const ix=[],v=[],alt=[];
    if(mode!=='solo'){
      const s=profile.session(mode);
      assert.throws(()=>s.topicContext(m.prepare));
      let q;
      while((q=s.snapshot()).stage==='main'){
        const x=(q.n*7+4)%6,a=q.n%7===0?(x===0?1:x-1):null;
        ix.push(q.index);v.push(x);alt.push(a);s.take(x,a);
      }
      s.choose('preview');
      assert.deepEqual(s.topicContext(m.prepare),m.prepare(ix,v,alt));
    }
    const all=variants(v.map((x,i)=>[x,alt[i]])).map(x=>m.prepare(ix,x));
    const ctx=m.prepare(ix,v,alt);
    data.themes.forEach((t,i)=>{
      for(const k of [1,2]){
        const p=[[0,1],[4,3]].slice(0,k);
        const values=all.flatMap(c=>variants(p).map(w=>m.predict(c,i,w.map(a=>[a])).point));
        const r=m.predict(ctx,i,p);
        bounds(r,values);
        assert.equal(r.point,m.predict(m.prepare(ix,v),i,p.map(a=>[a[0]])).point);
      }
      for(let a=0;a<=5;a++)for(let b=0;b<=5;b++){
        const p=[[a,a? a-1:1],[b,b<5?b+1:4]];
        bounds(m.observe(i,p),variants(p).map(([x,y])=>10*((t.ids[2]<0?5-x:x)+(t.ids[3]<0?5-y:y))));
      }
    });
  }
  assert.throws(()=>m.predict(m.prepare(),0,[[3,0]]));
  assert.throws(()=>m.observe(0,[[2]]));
});
