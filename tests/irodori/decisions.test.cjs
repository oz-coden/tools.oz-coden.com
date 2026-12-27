'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const D=require('../../tools/irodori/core/decisions.js');
const stats=require('../../tools/irodori/core/decision-stats.js');
const pairs=(...v)=>v.map(x=>[x,null]);
test('both directions can be endorsed simultaneously; checks and speed stay independent',()=>{
  for(const a of [0,1])for(const b of [0,1]){
    const r=D.inspect(pairs(5*a,5-5*b,5-5*a,5*b));
    assert.deepEqual(r.axes.map(s=>s.yes),[2*a,2*b]);
    assert.deepEqual(r.next,[]);
  }
});
test('all 1,296 patterns use one extra prompt only on each axis with opposing answers',()=>{
  const counts=[0,0,0];
  for(let i=0;i<1296;i++){
    const [a,b,c,d]=[1,6,36,216].map(p=>Math.floor(i/p)%6);
    const x=+(a>=3)+ +(c<3),y=+(b<3)+ +(d>=3);
    const list=[...(x===1?[4]:[]),...(y===1?[5]:[])];
    const orig=pairs(a,b,c,d),r=D.inspect(orig);
    assert.deepEqual(r.next,list);
    assert.deepEqual(r.axes.map(s=>s.yes),[x,y]);
    counts[list.length]++;
    for(let bits=0;bits<2**list.length;bits++){
      const extra=list.map((id,j)=>[(bits>>j&1)*5,null]);
      const later=D.inspect(orig,extra);
      assert.deepEqual(later.rows.slice(0,4),r.rows);
      assert.deepEqual(later.axes.map(s=>s.yes),[x,y].map((n,j)=>n+(extra[list.indexOf(4+j)]?.[0]?1:0)));
      for(const id of list)assert.equal(later.axes[id-4].state,'mixed');
    }
  }
  assert.deepEqual(counts,[324,648,324]);
});
test('uncertainty bounds agree with enumerating alternatives, including reversed prompts',()=>{
  const samples=[[[3,2],[1,2],[2,1],[4,5]],[[4,5],[2,3],[2,3],[3,2]],[[2,1],[4,3],[4,5],[0,1]]];
  for(const p of samples){
    const r=D.inspect(p);
    const extra=r.next.map(()=>[2,3]);
    const result=D.inspect(p,extra);
    for(const axis of result.axes){
      const counts=[];
      for(let mask=0;mask<2**axis.n;mask++){
        counts.push(axis.parts.reduce((n,row,i)=>{
          const v=(mask>>i)&1?row.alt:row.v;
          return n+Number([1,2].includes(row.id)?v<=2:v>=3);
        },0));
      }
      assert.deepEqual([axis.low,axis.high],[Math.min(...counts),Math.max(...counts)]);
    }
  }
  assert.deepEqual(D.inspect(samples[0]).next,[4]);
  assert.deepEqual(D.inspect(samples[1]).next,[4,5]);
  assert.deepEqual(D.inspect(samples[2]).next,[]);
  assert.deepEqual(D.inspect([[4,3],[2,3],[1,2],[5,4]]).next,[5]);
});
test('invalid records and unnecessary follow-ups are rejected',()=>{
  assert.throws(()=>D.inspect(pairs(0)));
  for(const a of [[5,3],[0,0],[-1],[0.25],[5,6],['3'],[null]]){
    assert.throws(()=>D.inspect([a,...pairs(1,2,3)]));
  }
  assert.throws(()=>D.inspect(pairs(5,0,0,5),pairs(1)));
});
test('group data use all and only the public responses for each score',()=>{
  assert.deepEqual(stats.targets,[1303,1744]);
  assert.equal(stats.rows.length,11);
  assert.equal(stats.rows.reduce((s,r)=>s+r.n,0),4000);
  stats.rows.forEach(({score,n,hist,both},i)=>{
    assert.equal(score,i*10);
    assert.equal(hist.length,2);
    for(const h of hist){
      assert.equal(h.length,6);
      assert.equal(h.reduce((a,b)=>a+b,0),n);
      assert(both<=h[3]+h[4]+h[5]);
    }
    assert(n+both>=hist.reduce((a,h)=>a+h[3]+h[4]+h[5],0));
  });
});
