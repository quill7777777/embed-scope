// 纯 JS，浏览器和 Node 共用。特征散列固定，用户种子只控制投影与绘制。
const Space = (() => {
  function random(seed) {
    let x = seed >>> 0;
    return () => {
      x = (x + 0x6D2B79F5) >>> 0;
      let z = Math.imul(x ^ x >>> 15, x | 1);
      z ^= z + Math.imul(z ^ z >>> 7, z | 61);
      return ((z ^ z >>> 14) >>> 0) / 4294967296;
    };
  }
  function dot(a,b) {
    let sum=0;
    for(let i=0;i<a.length;i++) sum += a[i]*b[i];
    return sum;
  }
  function normalize(v) {
    const length=Math.sqrt(dot(v,v));
    if(length) for(let j=0;j<v.length;j++) v[j]/=length;
    return v;
  }
  function grams(text) {
    const freq=new Map();
    for(const word of text.normalize('NFKC').toLowerCase().match(/[\p{L}\p{N}]+/gu)||[]) {
      const chars=Array.from(word);
      for(let i=0;i<chars.length;i++) {
        for(let n=1;n<=2 && i+n<=chars.length;n++){
          const term=chars.slice(i,i+n).join('');
          freq.set(term,(freq.get(term)||0)+1);
        }
      }
    }
    return freq;
  }
  function hash(k) {
    let h=2166136261;
    for(let i=0;i<k.length;i++) h=Math.imul(h^k.charCodeAt(i),16777619);
    h=Math.imul(h^h>>>16,0x7feb352d);
    h=Math.imul(h^h>>>15,0x846ca68b);
    return (h^h>>>16)>>>0;
  }
  function model(items,dim=4096) {
    const df=new Map();
    for(const item of items) for(const k of grams(item.text).keys()) df.set(k,(df.get(k)||0)+1);
    function encode(text) {
      const v=new Float64Array(dim);
      for(const [k,count] of grams(text)) {
        const h=hash(k);
        const idf=1+Math.log((items.length+1)/(1+(df.get(k)||0)));
        const weight=Array.from(k).length===1?1:0.92;
        v[h%dim]+=(h>>>31?-1:1)*weight*(1+Math.log(count))*idf;
      }
      return normalize(v);
    }
    const vectors=items.map(t=>encode(t.text));
    function nearest(v,k=5,exclude=-1,accept=()=>true) {
      return items.filter(item=>item.id!==exclude && accept(item))
        .map(item=>({...item,score:Math.min(1,Math.max(-1,dot(v,vectors[item.id])))}))
        .sort((a,b)=>b.score-a.score || a.id-b.id).slice(0,k);
    }
    return {vectors,encode,nearest};
  }
  // 中心化协方差的幂迭代。利用 X 稀疏性直接计算 Xc' (Xc u)，避免构造 D×D 稠密矩阵。
  function pca(rows,seed=42,num=3,iterations=60) {
    const m=rows.length,d=rows[0].length,rng=random(seed);
    const mean=new Float64Array(d);
    const data=rows.map(row=>{
      const nz=[];
      for(let j=0;j<d;j++) if(row[j]) {mean[j]+=row[j]/m;nz.push(j)}
      return nz;
    });
    const axes=[],variance=[];
    let total=0;
    for(const r of rows) total+=dot(r,r);
    total=Math.max(0,(total-m*dot(mean,mean))/(m-1));
    for(let a=0;a<num;a++){
      let v=normalize(Float64Array.from(mean,()=>rng()-0.5));
      for(let iter=0;iter<iterations;iter++){
        const u=new Float64Array(d),offset=dot(mean,v);
        let sum=0;
        for(let i=0;i<m;i++) {
          const row=rows[i],nz=data[i];
          let s=-offset;
          for(const j of nz) s+=row[j]*v[j];
          sum+=s;
          for(const j of nz) u[j]+=s*row[j];
        }
        for(let j=0;j<d;j++) u[j]-=sum*mean[j];
        for(const axis of axes) {
          const coeff=dot(u,axis);
          for(let j=0;j<d;j++) u[j]-=coeff*axis[j];
        }
        if(dot(u,u)<1e-22){v.fill(0);break}
        v=normalize(u);
      }
      const offset=dot(mean,v);
      variance.push(rows.reduce((s,row)=>s+(dot(row,v)-offset)**2,0)/(m-1));
      axes.push(v);
    }
    const offsets=axes.map(a=>dot(a,mean));
    const project=v=>axes.map((a,i)=>dot(a,v)-offsets[i]);
    return {axes,variance,total,project,points:rows.map(project)};
  }
  return {random,dot,normalize,grams,model,pca};
})();
if(typeof module!=='undefined') module.exports=Space;
