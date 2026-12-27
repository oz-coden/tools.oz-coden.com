'use strict';
// Original prompts. No weights or priors are transferred from the SPI models.
const decisions=(()=>{
  const axes=['小さく試す速さ','大事な決断の前の確認'];
  const items=[
    {axis:0,scene:'道具',reverse:false,text:'気になるアプリを無料で試せるとき、時間があればその場で触ってみる。'},
    {axis:1,scene:'活動',reverse:true, text:'半年間の役割を引き受けるとき、毎週どれだけ時間が必要かは、返事をしてから確かめる。'},
    {axis:0,scene:'活動',reverse:true, text:'興味のある活動を今すぐ短時間だけ体験できても、試すのは別の日にする。'},
    {axis:1,scene:'道具',reverse:false,text:'返金できない高額なアプリを買う前に、必要な機能が使えるか確かめる。'},
    {axis:0,scene:'やり方',reverse:false,text:'すぐ元に戻せる新しいやり方を思いつくと、手元の作業でさっそく試す。'},
    {axis:1,scene:'やり方',reverse:false,text:'チームの作業方法を大きく変えるとき、決める前に、どんな負担が生じるか確かめる。'}
  ];
  function read(id,pair){
    const item=items[id];
    const valid=v=>Number.isInteger(v)&&v>=0&&v<=5;
    if(!item||!Array.isArray(pair)||!valid(pair[0])||pair.length>2||
      (pair[1]!=null&&(!valid(pair[1])||Math.abs(pair[0]-pair[1])!==1)))throw Error('Invalid answer');
    const side=v=>+(item.reverse?v<3:v>=3);
    const [v,alt]=pair,yes=side(v),other=alt==null?yes:side(alt);
    return {...item,id,v,alt,yes,low:Math.min(yes,other),high:Math.max(yes,other)};
  }
  function describe(rows){
    return axes.map((label,axis)=>{
      const parts=rows.filter(d=>d.axis===axis);
      const count=key=>parts.reduce((sum,r)=>sum+r[key],0);
      const n=parts.length,yes=count('yes'),low=count('low'),high=count('high');
      const state=low===n?'yes':high===0?'no':low!==high?'uncertain':'mixed';
      return {label,axis,parts,n,yes,low,high,state};
    });
  }
  function inspect(base,extra=[]){
    if(base.length!==4)throw Error('Need four core items');
    const first=base.map((pair,id)=>read(id,pair));
    // Fix the optional branch before seeing any follow-up answers.
    const next=describe(first).filter(a=>a.state==='uncertain'||a.state==='mixed').map(a=>4+a.axis);
    if(extra.length>next.length)throw Error('Unexpected follow-up');
    const rows=first.concat(extra.map((pair,i)=>read(next[i],pair)));
    return {base,extra,next,axes:describe(rows),rows};
  }
  return {axes,items,inspect};
})();
if(typeof module!=='undefined'&&module.exports)module.exports=decisions;
