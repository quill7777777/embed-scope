const test=require('node:test');
const assert=require('node:assert/strict');
const corpus=require('../corpus.js');
const {model,dot,pca}=require('../math.js');
const m=model(corpus);
function approx(x,y,tol=1e-9){assert.ok(Math.abs(x-y)<tol,`${x} vs ${y}`)}
test('320 条唯一文本，四类各 80 条，编号连续',()=>{
  assert.equal(new Set(corpus.map(c=>c.text)).size,320);
  assert.ok(corpus.every((item,i)=>item.id===i&&item.text.trim()));
  for(let i=0;i<4;i++)assert.equal(corpus.filter(c=>c.cat===i).length,80);
});
test('语料和新词的 L2 范数为 1，空输入和标点不产生 NaN',()=>{
  for(const v of [...m.vectors,m.encode('𠮷野家 和新词'),m.encode('汉字'.repeat(400))]) approx(dot(v,v),1);
  for(const t of ['','，。！'])approx(dot(m.encode(t),m.encode(t)),0);
});
test('近邻可复现，相同文本首先命中，排除自身与类别过滤有效',()=>{
  const q=m.encode('海上生明月，天涯共此时。');
  const a=m.nearest(q),copy=model(corpus);
  assert.deepEqual(a,copy.nearest(copy.encode(corpus[82].text)));
  assert.equal(a[0].id,82);approx(a[0].score,1);
  assert.ok(m.nearest(q,5,82,t=>t.cat===1).every(t=>t.id!==82&&t.cat===1));
  assert.deepEqual(m.nearest(m.encode(''),3).map(t=>t.id),[0,1,2]);
  assert.equal(m.nearest(m.encode('量子计算'),1)[0].cat,2);
});
test('可解析的四维样本，前三个方向按方差递减并保留 29/30',()=>{
  const rows=[4,3,2,1].flatMap((v,i)=>[-1,1].map(sign=>[0,1,2,3].map(j=>10+(i===j?v*sign:0))));
  const p=pca(rows,13);
  [16,9,4].forEach((v,i)=>approx(p.variance[i],v*2/7));
  approx(p.variance.reduce((a,b)=>a+b)/p.total,29/30);
});
test('真实语料的 PCA 居中、正交、同种子复现，新句复用相同变换',()=>{
  const p=pca(m.vectors,42);
  assert.deepEqual(p.points,pca(m.vectors,42).points);
  assert.deepEqual(p.project(m.encode(corpus[63].text)),p.points[63]);
  const ratio=p.variance.reduce((a,b)=>a+b)/p.total;
  assert.ok(ratio>3/m.vectors.length&&ratio<=1);
  p.axes.forEach((axis,i)=>{
    approx(p.points.reduce((s,p)=>s+p[i],0),0);
    p.axes.forEach((b,j)=>approx(dot(axis,b),+(i===j)));
    approx(p.points.reduce((s,v)=>s+v[i]**2,0)/(corpus.length-1),p.variance[i]);
  });
});
test('无方差的常量样本投影到原点',()=>{
  const p=pca([[1,2,3],[1,2,3],[1,2,3]],1);
  assert.deepEqual(p.variance,[0,0,0]);approx(p.total,0);
});
