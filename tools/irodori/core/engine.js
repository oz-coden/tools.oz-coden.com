'use strict';
// All history values are the original answers, coded 0..5 before sign reversal.
function createEngine(questions, spec) {
  const {model, policies} = spec, axes = [0,1,2,3,4], turns = [1,4,3,0,2];
  const sum = a => a.reduce((s,x)=>s+x,0);
  const avg = a => sum(a)/a.length;
  const variance = a => {const m=avg(a); return avg(a.map(x=>(x-m)**2))};
  const ext = a => avg(a.map(x=>Math.abs(x-2.5)));
  const dot = (a,b) => a.reduce((s,x,i)=>s+x*b[i],0);
  const linear = (x,b) => x.reduce((s,v,i)=>s+v*b[i+1],b[0]);
  const clamp = (x,a,b) => Math.min(Math.max(a,x),b);
  function even(x) {
    const n=Math.floor(x/2);
    return x===2*n+1 ? 2*(n+n%2) : 2*Math.round(x/2);
  }
  function tail(v) {
    const x=11/Math.sqrt(v);
    if(x>9)return 0;
    let term=x,series=x;
    for(let k=1;k<180;k++){
      term*=x*x/(2*k+1); series+=term;
      if(term<1e-17*series)break;
    }
    return Math.max(0,1-Math.sqrt(2/Math.PI)*Math.exp(-x*x/2)*series);
  }
  function axisValue(j,answers,rawOnly=false) {
    const a=answers[j], m=a.length, lo=2*sum(a), hi=lo+10*(10-m);
    if (m<4 || m>8) return {m,lo,hi,score:m===10?lo:null};
    const c=model.models[j][m-4], level=avg(a)-2.5, spread=variance(a), e=ext(a);
    const f=[level,level**2,spread,e];
    let raw;
    if(model.score==='local') {
      raw=linear(a,c.b);
    } else {
      const rest=answers.filter((x,k)=>k!==j).map(x=>x.slice(0,4));
      const other=rest.flat(), g=ext(other), u=avg(rest.map(variance));
      const style=[g,u,g*level,spread*level,e*level,level**2];
      raw=lo+linear([...a,...other,...style],c.b);
      if(rawOnly)return raw;
      const offset=a.map((x,i)=>x-c.mu[i]);
      f.push(g,u,dot(offset,c.W.map(row=>dot(offset,row))));
    }
    if(rawOnly)return raw;
    const v=clamp(linear(f,c.w),.35*c.v,3*c.v);
    return {m,lo,hi,score:clamp(even(raw),lo,hi),v,priority:tail(v)};
  }
  // For each target, enumerate its own at most eight answers. With that
  // block fixed the other four blocks contribute independently to raw.
  // Evaluating possible block substitutions finds both extreme witnesses.
  function scoreBounds(ix,primary,alternative) {
    const base=axes.map(()=>[]), alt=axes.map(()=>[]);
    ix.forEach((slot,i)=>{
      const axis=Math.floor(slot/10), sign=questions.ids[axis][slot%10]>0;
      base[axis].push(sign?primary[i]:5-primary[i]);
      const value=alternative[i]??primary[i];
      alt[axis].push(sign?value:5-value);
    });
    function variants(j,limit){
      let rows=[[]];
      for(let i=0;i<limit;i++){
        const a=base[j][i],b=alt[j][i];
        rows=rows.flatMap(r=>a===b?[[...r,a]]:[[...r,a],[...r,b]]);
      }
      return rows;
    }
    const blocks=axes.map(i=>variants(i,4));
    return axes.map(j=>{
      let lo=Infinity,hi=-Infinity;
      const current=base.slice();
      for(const own of variants(j,base[j].length)){
        current[j]=own;
        const low=current.slice(),high=current.slice();
        for(const t of axes){
          if(t===j || blocks[t].length===1)continue;
          let min=Infinity,max=-Infinity;
          for(const row of blocks[t]){
            current[t]=row;
            const value=axisValue(j,current,true);
            if(value<min){min=value;low[t]=row}
            if(value>max){max=value;high[t]=row}
          }
          current[t]=base[t];
        }
        lo=Math.min(lo,axisValue(j,low).score);
        hi=Math.max(hi,axisValue(j,high).score);
      }
      return [lo,hi];
    });
  }
  function fixedScores(ix,values){
    const given=axes.map(()=>[]);
    ix.forEach((slot,i)=>{
      const a=Math.floor(slot/10);
      given[a].push(questions.ids[a][slot%10]>0?values[i]:5-values[i]);
    });
    return axes.map(j=>axisValue(j,given).score);
  }

  function begin() {
    const answers=axes.map(()=>[]);
    let n=0, status=[];
    function next() {
      if(n===50)return null;
      let axis=turns[n%5];
      if(n>=20 && n<40) {
        axis=-1;
        for(const i of axes) if(status[i].m<8 && (axis<0||status[i].v>status[axis].v))axis=i;
      }
      return {axis,item:model.order[axis][answers[axis].length]};
    }
    function take(value) {
      const q=next();
      if(!q || !Number.isInteger(value) || value<0 || value>5)throw Error('Invalid answer');
      const {axis,item}=q;
      answers[axis].push(questions.ids[axis][item]>0 ? value : 5-value);
      n++;
      if(n===20 || n===50)status=axes.map(i=>axisValue(i,answers));
      else if(n>20)status[axis]=axisValue(axis,answers);
    }
    function snapshot() {
      const risk=(n>=20 && n<=40) ? sum(status.map(s=>s.priority)) : null;
      return {n,status:status.slice(),risk,next:next()};
    }
    return {take,next,snapshot};
  }
  function fromValues(values) {
    const run=begin();
    for (const x of values)run.take(x);
    return run.snapshot();
  }
  function stop(s,key) {
    const p=policies[key];
    if(key==='pair')return (s.n===26 && s.risk<=p.threshold)||s.n===34;
    return (s.n>=p.low && s.n<=p.high && (s.risk<=p.threshold || s.n===p.high));
  }
  function result(s,key) {
    const p=policies[key];
    if(!p.multiplier)return s;
    return {...s,status:s.status.map(z=>{
      const d=2*Math.floor((p.multiplier*Math.sqrt(z.v)+1e-10)/2);
      return {...z,left:Math.max(z.lo,z.score-d),right:Math.min(z.hi,z.score+d)};
    })};
  }
  // A full response vector can be replayed in either order, without asking again.
  function replay(raw) {
    const seq=begin(), outcomes={}, ids=[], byQuestion={};
    while(seq.next()) {
      const {axis,item}=seq.next();
      const id=axis*10+item;
      ids.push(id);
      seq.take(raw[id]);
      const s=seq.snapshot();
      if(s.n>=24 && s.n<=36){
        byQuestion[s.n]=s;
        for(const key in policies)if(!outcomes[key]&&stop(s,key))outcomes[key]=result(s,key);
      }
    }
    return {outcomes,ids,byQuestion,full:seq.snapshot()};
  }
  return {begin,fromValues,stop,result,replay,scoreBounds,fixedScores};
}
if(typeof module!=='undefined'&&module.exports)module.exports=createEngine;
