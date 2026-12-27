'use strict';
// Centered ridge for the mean score of two unseen items per theme.
function createThemes(data,questions) {
  const solve=typeof module!=='undefined'&&module.exports?require('./profile.js').solvePositive:solvePositive;
  const {mean,sd,A,themes}=data;
  const ids=questions.ids.flat().concat(themes.flatMap(t=>t.ids.slice(0,2)));
  const key=(id,v)=>id<0?5-v:v;
  const check=(v,alt)=>{
    const valid=x=>Number.isInteger(x)&&x>=0&&x<=5;
    if(!valid(v)||(alt!=null&&(!valid(alt)||Math.abs(v-alt)!==1)))throw Error('Bad response');
  };
  const bound=x=>Math.max(0,Math.min(100,x));
  function add(acc,id,v,alt,b,offset=0) {
    check(v,alt);
    const val=key(id,v);
    const part=(val-offset)*b;
    const delta=alt==null?0:(key(id,alt)-val)*b;
    acc.point+=part;
    acc.low+=part+Math.min(delta,0);
    acc.high+=part+Math.max(delta,0);
    acc.marked+=+(alt!=null);
  }
  const start=(p=0)=>({point:p,low:p,high:p,marked:0});
  // Only three partial sums and the remaining slopes are needed per fit.
  function prepare(ix=[],values=[],alt=[]) {
    if(values.length!==ix.length||new Set(ix).size!==ix.length||
      ix.some(i=>!Number.isInteger(i)||i<0||i>=50))throw Error('Bad main items');
    return themes.map((t,j)=>[1,2].map(n=>{
      const extra=Array.from({length:n},(_,k)=>50+2*j+k);
      const slots=ix.concat(extra);
      const b=solve(slots.map(i=>slots.map(k=>A[i][k])),slots.map(i=>t.rhs[i])).map((v,k)=>v/sd[slots[k]]);
      const base=start(t.center);
      ix.forEach((i,k)=>add(base,ids[i],values[k],alt[k],b[k],mean[i]));
      const slopes=b.slice(ix.length);
      return {base,slopes,means:extra.map(i=>mean[i])};
    }));
  }
  function predict(context,j,answers) {
    if(!themes[j]||![1,2].includes(answers.length))throw Error('Need one or two inputs');
    const {base,slopes,means}=context[j][answers.length-1];
    const sum={...base};
    answers.forEach(([v,a],k)=>add(sum,themes[j].ids[k],v,a,slopes[k],means[k]));
    return {point:bound(sum.point),low:bound(sum.low),high:bound(sum.high),marked:sum.marked};
  }
  function observe(j,answers) {
    if(!themes[j]||answers.length!==2)throw Error('Two check items required');
    const r=start();
    answers.forEach(([v,a],k)=>add(r,themes[j].ids[2+k],v,a,10));
    return r;
  }
  return {prepare,predict,observe,key};
}
if(typeof module!=='undefined'&&module.exports)module.exports=createThemes;
