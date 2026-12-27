'use strict';
function solvePositive(M, rhs) {
  // Cholesky factorization. Every principal submatrix is positive definite.
  const n=M.length,L=M.map(row=>row.slice()),b=rhs.slice();
  for (let i=0;i<n;i++) {
    for (let j=0;j<=i;j++) {
      let t=M[i][j];
      for (let k=0;k<j;k++) t-=L[i][k]*L[j][k];
      if (i===j && !(t>0)) throw Error('Matrix must be positive definite');
      L[i][j]=i===j?Math.sqrt(t):t/L[j][j];
    }
    for(let k=0;k<i;k++) b[i]-=L[i][k]*b[k];
    b[i]/=L[i][i];
  }
  for(let i=n-1;i>=0;i--){
    for(let k=i+1;k<n;k++) b[i]-=L[k][i]*b[k];
    b[i]/=L[i][i];
  }
  return b;
}
function createProfile(Q, H, F) {
  const Engine=typeof module!=='undefined'&&module.exports?require('./engine.js'):createEngine;
  const joint = Engine(Q, F.joint);
  const [mean, sd, A, B, center] = F.coef;
  const ids = Q.ids.flat(), items = Q.items.flat();
  function fixedDifferences(ix, values) {
    const g=ix.map((j,i)=>((ids[j]>0 ? values[i] : 5-values[i])-mean[j])/sd[j]);
    const w=solvePositive(ix.map(i=>ix.map(j=>A[i][j])),g);
    const z=center.map((b,k)=>ix.reduce((s,j,i)=>s+w[i]*B[j][k],b));
    return F.pairs.map(([a,b])=>z[a]-z[b]);
  }
  function forecast(ix, values, mode) {
    const d=fixedDifferences(ix,values);
    const groups=Q.labels.map((_,a)=>{
      const pool=d.map((v,k)=>({k,v,axis:F.meta[F.pairs[k][0]].axis})).filter(t=>t.axis===a);
      return pool.reduce((p,t)=>Math.abs(t.v)>Math.abs(p.v)?t:p);
    }).sort((a,b)=>Math.abs(b.v)-Math.abs(a.v)||a.axis-b.axis);
    const gate=F.cuts[mode].select10;
    return {
      peak:Math.abs(groups[0].v),
      entries:groups.slice(0,3).filter(t=>Math.abs(t.v)>gate)
         .map(t=>({pick:t.k,pair:F.pairs[t.k],delta:t.v,axis:t.axis}))
    };
  }
  function extra(entries){
    const a=[];
    for(let row=0;row<3;row++)for(const e of entries)for(const k of e.pair){
      const id=F.meta[k].held[row];
      if(id)a.push({facet:k,id});
    }
    return a;
  }
  // Only the selected pair and actual question set are assessed. The linear
  // coefficients are fixed, so the per-answer extrema add exactly.
  function assess(entries,ix,values,alternates,mode) {
    const ranges=entries.map(e=>[e.delta,e.delta]);
    alternates.forEach((a,i)=>{
      if(a==null)return;
      const other=values.slice();other[i]=a;
      const changed=fixedDifferences(ix,other);
      entries.forEach((e,j)=>{
        const step=changed[e.pick]-e.delta;
        ranges[j][step>0?1:0]+=step;
      });
    });
    return entries.map((e,j)=>{
      const range=ranges[j];
      const nearest=e.delta>0?range[0]:-range[1];
      return {...e,range,fragile:nearest<=F.cuts[mode].select10};
    });
  }

  function verification(e,follow,touch,alternates){
    const raw=e.pair.map(k=>{
      let sum=0;
      follow.forEach((p,i)=>{if(p.facet===k)sum+=p.id<0?5-touch[i]:touch[i]});
      const avg=sum/F.meta[k].held.length;
      return (F.meta[k].reverse?5-avg:avg)*20;
    });
    const values=e.pair.map((k,j)=>(raw[j]-F.center[k])/F.scale[k]);
    const observed=values[0]-values[1];
    let lo=observed,hi=observed,oneLo=observed,oneHi=observed,marked=0;
    follow.forEach(({id,facet},i)=>{
      const j=e.pair.indexOf(facet);
      if(j<0)return;
      const meta=F.meta[facet];
      const unit=(j===0?1:-1)*Math.sign(id)*(meta.reverse?-1:1)*20/(meta.held.length*F.scale[facet]);
      const v=touch[i],a=alternates[i];
      if(a!=null){
        marked++;
        lo+=Math.min(0,unit*(a-v));
        hi+=Math.max(0,unit*(a-v));
      }
      // Separate hypothetical stress test. Even unmarked answers can move
      // one step, but not beyond the ends, and only one at a time.
      if(v>0){oneLo=Math.min(oneLo,observed-unit);oneHi=Math.max(oneHi,observed-unit)}
      if(v<5){oneLo=Math.min(oneLo,observed+unit);oneHi=Math.max(oneHi,observed+unit)}
    });
    return {...e,raw,values,observed,observedRange:[lo,hi],oneStep:[oneLo,oneHi],marked};
  }

  function session(mode,values=[],action=null) {
    if(!['short','joint'].includes(mode))throw Error('Unknown mode');
    const full=mode==='joint', run=full?joint.begin():null;
    const ix=[],main=[],touch=[],mainAlt=[],touchAlt=[];
    let sensitive=[];
    let frozen=null, state=null, selection=null, follow=[], choice=null;
    function snapshot(){
      if(frozen){
        if(selection===null){
          const marked=mainAlt.filter(a=>a!=null).length;
          const info=marked?{marked,sensitive:sensitive.length,focus:extra(sensitive).length,sameFirst:sensitive.length===1 && sensitive[0]===frozen.entries[0]}:{};
          return {stage:'choose',n:main.length,nc:frozen.entries.length,...info,
            first:extra(frozen.entries.slice(0,1)).length,all:extra(frozen.entries).length};
        }
        if(touch.length<follow.length){
          const id=follow[touch.length].id;
          return {stage:'verify',n:main.length,count:touch.length,total:follow.length,item:H[Math.abs(id)],id:Math.abs(id)};
        }
        return {stage:'done',n:main.length};
      }
      const next=full?run.next():null, j=full?10*next.axis+next.item:F.order[ix.length];
      return {stage:'main',n:main.length,index:j,item:items[j],id:Math.abs(ids[j])};
    }
    function choose(opt){
      if(snapshot().stage!=='choose')throw Error('No decision needed');
      if(opt==='preview')selection=frozen.entries.slice(0,1);
      else if(opt==='focus' && sensitive.length)selection=sensitive;
      else if(opt==='first'&&frozen.entries.length)selection=frozen.entries.slice(0,1);
      else if(opt==='all'&&frozen.entries.length)selection=frozen.entries;
      else if(Number.isInteger(opt)&&!frozen.entries.length&&opt>=0&&opt<18){
        selection=[{pick:opt,pair:F.pairs[opt],delta:null,axis:F.meta[F.pairs[opt][0]].axis}];
      }else throw Error('Invalid decision');
      choice=opt;
      follow=opt==='preview'?[]:extra(selection);
    }
    function take(v,alt=null) {
      if(!Number.isInteger(v)||v<0||v>5)throw Error('Invalid response');
      if(alt!=null && (!Number.isInteger(alt)||alt<0||alt>5||Math.abs(alt-v)!==1))throw Error('Alternative must be adjacent');
      const s=snapshot();
      if(s.stage==='verify'){touch.push(v);touchAlt.push(alt);return}
      if(s.stage!=='main')throw Error('Decision required or complete');
      ix.push(s.index);main.push(v);mainAlt.push(alt);
      if(full){
        run.take(v);state=run.snapshot();
        if(state.n>=24 && joint.stop(state,'auto'))frozen=forecast(ix,main,mode);
      }else if(ix.length>=4){
        const p=forecast(ix,main,mode);
        if(ix.length>=20||p.peak>=F.thresholds['10'])frozen=p;
      }
      if(frozen) {
        frozen.entries=assess(frozen.entries,ix,main,mainAlt,mode);
        sensitive=frozen.entries.filter(e=>e.fragile);
      }
    }
    function result(){
      if(snapshot().stage!=='done')throw Error('Incomplete');
      const entries=selection.map(e=>follow.length?verification(e,follow,touch,touchAlt):{...e,observed:null});
      const marked=mainAlt.filter(a=>a!=null).length;
      return {q:main.length,extra:touch.length,nc:frozen.entries.length,choice,entries,marked,
        verifyMarked:touchAlt.filter(a=>a!=null).length,
        bounds:full && marked?joint.scoreBounds(ix,main,mainAlt):null,
        scores:full?state.status.map(s=>s.score):null};
    }
    for(const v of values){
      if(snapshot().stage==='choose'&&action!==null)choose(action);
      if(Array.isArray(v))take(v[0],v[1]);else take(v);
    }
    if(snapshot().stage==='choose'&&action!==null)choose(action);
    function topicContext(prepare) {
      if(snapshot().stage!=='done')throw Error('Incomplete');
      return prepare(ix,main,mainAlt);
    }
    return {snapshot,take,choose,result,topicContext};
  }
  return {session,fixedDifferences};
}
if(typeof module!=='undefined'&&module.exports)module.exports=Object.assign(createProfile,{solvePositive});
