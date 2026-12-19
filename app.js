'use strict';
const $=id=>document.getElementById(id);
const colors=['#ffb455','#b18aff','#52ceff','#4ee6bc','#fff4c0'];
const names=['成语','诗词','科技','日常','我的输入'];
const state=[true,true,true,true];
const model=Space.model(corpus);
let seed=Number(new URL(location.href).searchParams.get('seed')??42);
if(!Number.isInteger(seed)||seed<0||seed>4294967295) seed=42;
const mobile=matchMedia('(max-width:800px),(max-height:540px)');
let W,H,D,scale,ox,oy,pca,groups3,points=[],edges=[],selected=null,hits=[],query=null,labels=[],hover=-1;
let yaw=0,pitch=0,zoom=1,drag=false,dirty=true;
const stage=$('space'),ctx=$('labels').getContext('2d'),dust=$('dust').getContext('2d');
const vec=(...args)=>new THREE.Vector3(...args);
const camera=new THREE.PerspectiveCamera(45,1,1,5000);
camera.position.z=1100;
const scene=new THREE.Scene(),root=new THREE.Group();
scene.add(root);
let renderer;
try{
  renderer=new THREE.WebGLRenderer({canvas:stage,alpha:true,antialias:true});
  renderer.setClearColor(0,0);
}catch(err){console.warn('无 WebGL，使用 Three.js 投影与 Canvas 绘制。')}
const starMat=new THREE.ShaderMaterial({
  transparent:true,depthWrite:false,depthTest:false,blending:THREE.AdditiveBlending,
  uniforms:{scale:{value:1}},
  vertexShader:`
    attribute float radius;
    attribute vec3 tint;
    varying vec3 col;
    uniform float scale;
    void main(){
      vec4 eye=modelViewMatrix*vec4(position,1.);
      gl_Position=projectionMatrix*eye;
      gl_PointSize=radius*scale*1100./(-eye.z);
      col=tint;
    }`,
  fragmentShader:`
    varying vec3 col;
    void main(){
      float r=length(gl_PointCoord-.5)*2.;
      float a=.12*exp(-4.*r*r)+.27*exp(-22.*r*r)+.76*exp(-130.*r*r);
      float core=1.-smoothstep(.115,.158,r);
      gl_FragColor=vec4((col*(a+core)+vec3(.52)*exp(-170.*r*r)),1.);
    }`
});
const lineMat=new THREE.LineBasicMaterial({transparent:true,opacity:.21,vertexColors:true,blending:THREE.AdditiveBlending,depthTest:false,depthWrite:false});
const stars=new THREE.Points(new THREE.BufferGeometry(),starMat);
const filaments=new THREE.LineSegments(new THREE.BufferGeometry(),lineMat);
root.add(filaments,stars);
const RGB=colors.map(hex=>[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16)/255));
function fillBuffer(mesh,pos,col,sizes) {
  mesh.geometry.dispose();
  const geo=mesh.geometry=new THREE.BufferGeometry();
  geo.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
  geo.setAttribute(sizes?'tint':'color',new THREE.Float32BufferAttribute(col,3));
  if(sizes) geo.setAttribute('radius',new THREE.Float32BufferAttribute(sizes,1));
}
function makeBuffers(){
  const pos=[],col=[],sizes=[],ends=[],tints=[];
  for(const p of points) if(state[p.cat]) {
    pos.push(...p.v.toArray());col.push(...RGB[p.cat]);sizes.push(p.r*14);
  }
  for(const [a,b] of edges) if(state[a.cat]) {
    ends.push(...a.v.toArray(),...b.v.toArray());
    tints.push(...RGB[a.cat],...RGB[a.cat]);
  }
  fillBuffer(stars,pos,col,sizes);
  fillBuffer(filaments,ends,tints);
  dirty=true;
}
// 渐变噪声仅绘制背景。微小星尘不参与命中测试。
function background(){
  const rnd=Space.random(seed+100);
  const grid=Float32Array.from({length:65536},()=>rnd());
  const smooth=t=>t*t*(3-2*t);
  function noise(x,y){
    const i=Math.floor(x),j=Math.floor(y),u=smooth(x-i),v=smooth(y-j),k=(i+256*j)&65535;
    return (1-v)*((1-u)*grid[k]+u*grid[(k+1)&65535])+v*((1-u)*grid[(k+256)&65535]+u*grid[(k+257)&65535]);
  }
  const temp=document.createElement('canvas'),w=temp.width=Math.min(W,1200),h=temp.height=Math.round(w*H/W);
  const t=temp.getContext('2d'),img=t.createImageData(w,h);
  for(let j=0,k=0;j<h;j++) for(let i=0;i<w;i++){
    const x=i/w,y=j/h;
    let n=0,u=x*6,v=y*5;
    for(let a=.56;a>.007;a*=.56){n+=a*(noise(u,v)-.47);u=u*2.05+7;v=v*2.07+8}
    const b=(y-.52+(x-.5)*.52+n*.27);
    const neb=(.11+Math.max(0,n+.11)*1.9)*Math.exp(-b*b*18);
    const l=Math.max(0,1-2*((x-.52)**2+(y-.47)**2));
    const d=rnd()*1.7;
    img.data[k++]=4+l*4+neb*(20-13*x)+d;
    img.data[k++]=7+l*6+neb*(8+13*x)+d;
    img.data[k++]=17+l*14+neb*55+d;
    img.data[k++]=255;
  }
  t.putImageData(img,0,0);
  dust.drawImage(temp,0,0,W,H);
  dust.globalCompositeOperation='lighter';
  for(let i=0;i<W*H/132;i++){
    const x=rnd()*W, y=i%3?rnd()*H:H*(.5-(x/W-.5)*.5+(rnd()+rnd()-1)*.38);
    const r=.18+Math.pow(rnd(),6)*.9;
    const a=(.1+rnd()*.63)*(.33+r*.64);
    dust.fillStyle='rgba(171,195,255,'+a+')';
    dust.beginPath();dust.arc(x,y,r,0,Math.PI*2);dust.fill();
    if(r>1&&a>.46) {
      glow(dust,x,y,6,'#759aff',.29);
      if(rnd()<.19) cross(dust,x,y,3+rnd()*3,'#b6cdff88');
    }
  }
  dust.globalCompositeOperation='source-over';
}
function glow(c,x,y,r,color,alpha){
  const g=c.createRadialGradient(x,y,0,x,y,r);
  g.addColorStop(0,color);g.addColorStop(.3,color+'55');g.addColorStop(1,color+'00');
  c.fillStyle=g;c.globalAlpha=alpha;c.fillRect(x-r,y-r,r*2,r*2);c.globalAlpha=1;
}
function cross(c,x,y,r,color){
  c.beginPath();c.moveTo(x-r,y);c.lineTo(x+r,y);c.moveTo(x,y-r);c.lineTo(x,y+r);c.strokeStyle=color;c.lineWidth=.8;c.stroke();
}
function fit(){
  W=innerWidth;H=innerHeight;D=Math.min(devicePixelRatio,2);
  $('sentence').placeholder=W<450?'输入中文，探索星图…':'输入一句中文，探索它在星图中的位置…';
  for(const c of [dust,ctx]) {
    c.canvas.width=W*D;c.canvas.height=H*D;c.setTransform(D,0,0,D,0,0);
  }
  renderer?.setPixelRatio(D);renderer?.setSize(W,H,false);
  background();layout();
}
function layout(){
  const small=mobile.matches,portrait=W/H<.9 || (W<=500&&W<H*1.15);
  const opened=selected!==null;
  const side=small?0:W>1080?193:165;
  const right=opened&&!small?(W>1080?344:292):opened&&H<=540&&W>540?268:0;
  const bottom=opened&&small&&(H>540||W<=540)?Math.min(H*.39,$('detail').offsetHeight):0;
  const room=W-side-right;
  scale=portrait?Math.min((W-22)/596,(H-155-bottom)/770):Math.min(room/960,(H-(small?89:153))/584);
  scale=Math.max(.22,scale);
  ox=side+room*.5-(opened?0:side*.1);oy=(H-bottom)*.5-(H>540?20:0);
  camera.aspect=W/H;
  camera.fov=THREE.MathUtils.radToDeg(2*Math.atan(H/(2200*scale*zoom)));
  camera.setViewOffset(W,H,W/2-ox,H/2-oy,W,H);
  camera.updateProjectionMatrix();camera.updateMatrixWorld();
  const centers=portrait?[[-131,35,40],[45,225,-35],[134,-46,20],[-53,-218,-30]]:
    [[-240,34,35],[-23,145,-50],[221,37,32],[0,-123,0]];
  const rng=Space.random(seed+59);
  const clustered=$('cluster').checked;
  groups3=centers.map(v=>vec(...v));
  function locate(coords,catWeights) {
    const a=vec(...coords);
    if(!clustered) return a.multiplyScalar(pca.factor);
    const center=vec(),mean=vec();
    for(let k=0;k<4;k++) {
      center.addScaledVector(groups3[k],catWeights[k]);
      mean.addScaledVector(pca.means[k],catWeights[k]);
    }
    a.sub(mean);
    // 逐轴使用平滑压缩，以便同时显示主簇与离群点。
    const shape=portrait?[138,154,166]:[207,139,177];
    a.fromArray(a.toArray().map((v,k)=>shape[k]*Math.tanh(.65*v/pca.sd[k])));
    return center.add(a);
  }
  points=corpus.map(item=>{
    const v=locate(pca.points[item.id],state.map((_,i)=>+(i===item.cat)));
    return {...item,v,r:1.54+Math.pow(rng(),2.1)*2.75};
  });
  if(query) query.v=locate(query.coords,query.weights);
  edges=[];
  if($('links').checked){
    const used=new Set();
    for(const p of points) {
      const candidates=p.local;
      if(!candidates) continue;
      const near=candidates.map(n=>({p:points[n.id],d:p.v.distanceTo(points[n.id].v),s:n.score}))
        .sort((a,b)=>(a.d-155*a.s)-(b.d-155*b.s));
      for(const n of near.slice(0,3)){
        const q=n.p,key=Math.min(p.id,q.id)*1000+Math.max(p.id,q.id);
        if(!used.has(key)&&n.d<135&&n.s>0) {edges.push([p,q]);used.add(key)}
      }
    }
  }
  makeBuffers();
}
function project(p) {
  const v=p.v.clone().applyQuaternion(root.quaternion);
  p.depth=1100/(1100-v.z);
  v.project(camera);p.x=(v.x+1)*W/2;p.y=(1-v.y)*H/2;
  return p;
}
function ring(x,y,r,color,dashed=false){
  ctx.beginPath();ctx.arc(x,y,r,0,Math.PI*2);
  ctx.lineWidth=1.25;ctx.strokeStyle=color;
  if(dashed) ctx.setLineDash([3,4]);ctx.stroke();ctx.setLineDash([]);
}
function segment(a,b,color,width=1,c=ctx) {
  c.strokeStyle=color;c.lineWidth=width;c.beginPath();c.moveTo(a.x,a.y);c.lineTo(b.x,b.y);c.stroke();
}
function orbit(){
  ctx.save();ctx.translate(ox,oy);ctx.scale(scale*zoom,scale*zoom);
  ctx.rotate(-.18);
  for(const [w,h,alpha] of [[465,188,.24],[470,190,.21],[346,140,.16]]){
    ctx.strokeStyle='rgba(159,176,255,'+alpha+')';ctx.lineWidth=.75;
    if(w===470)ctx.setLineDash([1,6]);
    ctx.beginPath();ctx.ellipse(0,0,w,h,0,0,2*Math.PI);ctx.stroke();ctx.setLineDash([]);
    if(w===465)for(let i=0;i<12;i++) cross(ctx,w*Math.cos(i*Math.PI/6),h*Math.sin(i*Math.PI/6),3.5,'#b7c4ff75');
  }
  ctx.restore();
}
function drawStar(p,r,c) {
  const {x,y}=p;
  glow(ctx,x,y,6*r,c,.29);glow(ctx,x,y,r*2,c,.75);
  ctx.beginPath();ctx.arc(x,y,r,0,Math.PI*2);ctx.fillStyle=c;ctx.fill();
  ctx.beginPath();ctx.arc(x,y,r*.58,0,Math.PI*2);ctx.fillStyle='#ffffffd0';ctx.fill();
}
function draw(){
  dirty=false;
  root.rotation.set(pitch,yaw,0,'YXZ');root.updateMatrixWorld();
  const factor=Math.max(.74,Math.min(scale**.44,1.4))*zoom**.36;
  starMat.uniforms.scale.value=D*factor;
  renderer?.render(scene,camera);
  ctx.clearRect(0,0,W,H);
  orbit();
  ctx.globalCompositeOperation='lighter';
  if($('cluster').checked)groups3.forEach((v,i)=>{
    if(state[i]){
      const p=project({v});glow(ctx,p.x,p.y,245*scale*zoom,colors[i],.16);
    }
  });
  const visible=points.filter(p=>state[p.cat]).map(project);
  if(!renderer) {
    for(const [a,b] of edges) if(state[a.cat]) segment(a,b,colors[a.cat]+'42',.9);
    for(const p of visible)drawStar(p,p.r*factor*p.depth,colors[p.cat]);
  }
  for(const p of visible) if(p.r>4.02){
    const r=p.r*p.depth*factor;
    ctx.save();ctx.translate(p.x,p.y);
    for(let j=0;j<4;j++){
      ctx.rotate(Math.PI/2);
      const a=ctx.createLinearGradient(0,0,r*3.8,0);
      a.addColorStop(0,'white');a.addColorStop(.42,colors[p.cat]+'b8');a.addColorStop(1,colors[p.cat]+'00');
      ctx.fillStyle=a;ctx.beginPath();ctx.moveTo(0,-1.6);ctx.lineTo(r*3.8,0);ctx.lineTo(0,1.6);ctx.fill();
    }
    ctx.restore();
    glow(ctx,p.x,p.y,7*r,colors[p.cat],.22);
  }
  ctx.globalCompositeOperation='source-over';
  const pick=query?project(query):points[selected];
  if(pick){
    for(const n of hits){
      const p=points[n.id];
      segment(p,pick,'#f5efffb8',1.25);
      ring(p.x,p.y,8,colors[p.cat]);
    }
    glow(ctx,pick.x,pick.y,35,colors[pick.cat],.4);
    drawStar(pick,5,colors[pick.cat]);
    ring(pick.x,pick.y,12,'white');
    ring(pick.x,pick.y,18,'#ffffffaa',true);
  }
  if(hover>=0 && state[points[hover].cat]) ring(points[hover].x,points[hover].y,10,'white');
  annotate(visible,pick);
  drawAxis();
}
function drawAxis(){
  const c=$('axis').firstElementChild.getContext('2d');
  c.setTransform(2,0,0,2,90,80);c.clearRect(-45,-40,90,80);
  const base=new THREE.Quaternion().setFromEuler(new THREE.Euler(.44,-.59,.02));
  ['X','Y','Z'].forEach((s,i)=>{
    const v=vec(...[0,1,2].map(j=>+(i===j))).applyQuaternion(root.quaternion).applyQuaternion(base);
    const color=['#fd92ad','#73e6c3','#88b8ff'][i];
    segment({x:0,y:0},{x:v.x*29,y:-v.y*29},color,1.4,c);
    c.fillStyle=color;c.font='12px monospace';c.textAlign='center';c.fillText(s,v.x*38,4-v.y*38);
  });
  c.fillStyle='white';c.beginPath();c.arc(0,0,2.7,0,7);c.fill();
}
const short=t=>t.replace(/[，。！？、].*$/,'').slice(0,10);
function annotate(visible,pick) {
  const tiny=mobile.matches;
  const limit=pick&&!tiny?$('detail').getBoundingClientRect().left-8:W-15;
  labels=[];
  ctx.font=(tiny?'12':'14')+'px "PingFang SC","Microsoft YaHei",sans-serif';
  ctx.textBaseline='middle';
  function tag(p,str,side,dy=0,force=false) {
    const w=ctx.measureText(str).width;
    const x=p.x+(side>0?16:-w-16),y=p.y+dy;
    if(!force&&(x<12||x+w>limit||y<92||y>H-130||
      (!tiny && x<(W>1080?235:200)&&y<475)||
      visible.some(q=>q!==p&&Math.abs(q.y-y)<10&&q.x>x-3&&q.x<x+w+3)||
      labels.some(l=>Math.abs(l.y-y)<32 && x<l.x+l.w+22 && x+w>l.x-22)))return false;
    ctx.shadowColor='#040615';ctx.shadowBlur=6;
    ctx.strokeStyle='#080c1be6';ctx.lineWidth=4;ctx.lineJoin='round';ctx.strokeText(str,x,y);
    ctx.fillStyle=force?'white':'#e2e8ff';ctx.fillText(str,x,y);ctx.shadowBlur=0;
    labels.push({x,y,w,p});return true;
  }
  if(pick){
    tag(pick,query?'我的输入':short(pick.text),pick.x>ox?-1:1,-21,true);
    if(!tiny)for(const h of hits) {
      const p=points[h.id],side=p.x>pick.x?1:-1;
      if(!tag(p,short(p.text),side,12))tag(p,short(p.text),-side,-14);
    }
    return;
  }
  const captionSets=[
    [0,8,10,17,31,39,42,54,56,67,70,76],
    [0,1,2,3,5,11,21,30,38,40,50,51,60,72],
    [0,2,3,10,11,13,15,20,22,30,50,55,63,65,72],
    [0,4,9,14,20,30,31,39,41,50,68,70,73,79]
  ];
  const titles={160:'人工智能',162:'机器学习',163:'神经网络',170:'自然语言处理',171:'语言模型',173:'向量空间',175:'余弦相似度',180:'量子计算',182:'量子计算机',190:'云计算',210:'天文望远镜',215:'黑洞引力',223:'电动汽车',225:'自动驾驶',232:'虚拟现实'};
  for(let i=0;i<4;i++){
    if(!state[i])continue;
    const group=visible.filter(p=>p.cat===i);
    const cx=group.reduce((s,p)=>s+p.x,0)/group.length,cy=group.reduce((s,p)=>s+p.y,0)/group.length;
    const pool=captionSets[i].map(j=>points[80*i+j]);
    for(let k=0;k<(tiny?1:2);k++){
      const dir=(i<2?-1:1)*(k===0?1:-1);
      const a=pool.slice().sort((p,q)=>dir*((p.y-q.y)+.34*(p.x-q.x)));
      for(const p of a){
        if(labels.some(l=>l.p===p))continue;
        const side=p.x>cx?1:-1;
        const str=titles[p.id]||short(p.text),dy=p.y<cy?-11:11;
        if(tag(p,str,side,dy)||tag(p,str,-side,dy))break;
      }
    }
  }
}
function inform(msg){
  $('notice').textContent=msg;$('notice').hidden=false;
  clearTimeout(inform.timer);inform.timer=setTimeout(()=>$('notice').hidden=true,2400);
}
function useSeed(){
  const url=new URL(location.href);
  if(location.protocol==='file:') url.hash='seed='+seed;
  else url.searchParams.set('seed',seed);
  try{history.replaceState(null,'',url)}catch{location.hash='seed='+seed}
  $('seed').querySelector('b').textContent=seed;
  pca=Space.pca(model.vectors,seed);
  pca.means=state.map((_,i)=>pca.points.slice(i*80,i*80+80).reduce((v,a)=>v.add(vec(...a)),vec()).divideScalar(80));
  pca.sd=pca.variance.map(Math.sqrt);
  pca.factor=265/Math.max(...pca.points.map(a=>Math.hypot(...a)));
  $('ratio').textContent=(100*pca.variance.reduce((a,b)=>a+b)/pca.total).toFixed(2)+'%';
  if(query)query.coords=pca.project(query.vector);
  yaw=pitch=0;zoom=1;fit();
}
function neighborList(v,id=-1){
  return model.nearest(v,5,id,item=>state[item.cat]);
}
function display(){
  const item=query||corpus[selected];
  $('detail').hidden=!item;
  $('panel').classList.remove('open');
  hover=-1;$('tip').hidden=true;
  if(item){
    hits=neighborList(query?query.vector:model.vectors[item.id],item.id);
    const cat=$('category');
    cat.style.setProperty('--c',colors[item.cat]);
    cat.innerHTML='<i class="dot"></i>'+names[item.cat];
    $('number').textContent=query?'':'#'+String(item.id+1).padStart(3,'0');
    $('original').textContent=item.text;
    $('neighbors').replaceChildren(...hits.map(n=>{
      const b=document.createElement('button');
      b.style.setProperty('--c',colors[n.cat]);
      b.title=names[n.cat]+' · '+n.text;
      b.innerHTML='<i class="dot"></i><span></span><b>'+n.score.toFixed(3)+'</b>';
      b.querySelector('span').textContent=n.text;
      b.onclick=()=>select(n.id);
      return b;
    }));
    $('detail').scrollTop=0;
  }
  layout();
}
function select(id){
  clearTimeout(timer);selected=id;query=null;
  $('sentence').value='';$('clear').hidden=true;
  if(id!==null){$('spin').checked=false;zoom=Math.min(zoom,1.05)}
  display();
}
function submit(){
  const text=$('sentence').value.trim();
  if(!text){if(!$('sentence').value)select(null);return}
  $('clear').hidden=false;
  const vector=model.encode(text);
  if(!Space.dot(vector,vector)){
    selected=null;query=null;display();inform('请输入汉字、字母或数字');return;
  }
  const weights=[0,0,0,0];
  for(const n of model.nearest(vector,5))weights[n.cat]+=Math.max(0,n.score)**4;
  const sum=weights.reduce((a,b)=>a+b);
  query={id:-1,text,cat:4,vector,coords:pca.project(vector),weights:weights.map(v=>sum?v/sum:.25)};
  selected=-1;zoom=Math.min(zoom,1);$('spin').checked=false;display();
}
let timer;
$('sentence').oninput=e=>{
  clearTimeout(timer);$('clear').hidden=!e.target.value;
  if(!e.isComposing)timer=setTimeout(submit,140);
};
$('sentence').oncompositionend=()=>{clearTimeout(timer);timer=setTimeout(submit,140)};
$('query').onsubmit=e=>{
  e.preventDefault();clearTimeout(timer);
  if(!$('sentence').value.trim()){inform('先输入想探索的文字');$('sentence').focus();return}
  submit();$('sentence').blur();
};
$('clear').onclick=$('dismiss').onclick=()=>{clearTimeout(timer);select(null)};
function updateCount(){
  const n=state.filter(Boolean).length*80;
  $('count').textContent=n;$('mobileMenu').querySelector('span').textContent=n;
}
state.forEach((_,i)=>{
  const button=document.createElement('button');
  button.setAttribute('aria-pressed','true');
  button.style.setProperty('--c',colors[i]);
  button.innerHTML='<i class="dot"></i>'+names[i]+'<b>80</b><svg><use href="#check"/></svg>';
  button.onclick=()=>{
    if(state[i]&&state.filter(Boolean).length===1){inform('请至少保留一个分类');return}
    state[i]=!state[i];
    button.setAttribute('aria-pressed',String(state[i]));updateCount();
    const open=$('panel').classList.contains('open');
    if(selected!==null&&!query&&!state[corpus[selected].cat])select(null);
    else display();
    $('panel').classList.toggle('open',open);
  };
  $('filters').append(button);
});
$('mobileMenu').onclick=()=>{
  if(selected!==null)select(null);
  $('panel').classList.toggle('open');
};
$('cluster').onchange=$('links').onchange=layout;
function magnify(s){
  zoom=THREE.MathUtils.clamp(zoom*s,.42,5);
  camera.fov=THREE.MathUtils.radToDeg(2*Math.atan(H/(2200*scale*zoom)));camera.updateProjectionMatrix();dirty=true;
}
$('bigger').onclick=()=>magnify(1.2);
$('smaller').onclick=()=>magnify(1/1.2);
$('reset').onclick=()=>{yaw=pitch=0;zoom=1;$('spin').checked=false;magnify(1)};
$('full').onclick=async()=>{
  try{if(document.fullscreenElement)await document.exitFullscreen();else await document.documentElement.requestFullscreen()}
  catch{inform('当前浏览器不支持全屏')}
};
if(!document.fullscreenEnabled)$('full').hidden=true;
document.onfullscreenchange=()=>{$('full').title=document.fullscreenElement?'退出全屏':'全屏';$('full').setAttribute('aria-label',$('full').title)};
$('guide').onclick=()=>$('info').showModal();
const seedInput=$('setSeed').querySelector('input');
$('seed').onclick=()=>{seedInput.value=seed;$('seedBox').showModal()};
$('shuffle').onclick=()=>seedInput.value=Math.floor(Math.random()*1000000);
$('setSeed').onsubmit=e=>{e.preventDefault();seed=+seedInput.value;$('seedBox').close();useSeed()};
document.querySelectorAll('.exit').forEach(b=>b.onclick=()=>b.parentElement.close());
document.addEventListener('keydown',e=>{
  if(e.key==='Escape'&&!document.querySelector('dialog[open]')){clearTimeout(timer);select(null)}
});
stage.onkeydown=e=>{
  if(e.key==='ArrowLeft')yaw-=.1;
  if(e.key==='ArrowRight')yaw+=.1;
  if(e.key==='ArrowUp')pitch-=.1;
  if(e.key==='ArrowDown')pitch+=.1;
  if(e.key==='+'||e.key==='=')magnify(1.15);if(e.key==='-')magnify(1/1.15);
  dirty=true;
};
const touches=new Map();
let moved=false,origin,span;
const gap=()=>{const [a,b]=touches.values();return Math.hypot(a.x-b.x,a.y-b.y)};
function hit(x,y,touch){
  let r=touch?17:10,id=-1;
  for(const p of points){
    if(!state[p.cat])continue;
    const d=Math.hypot(x-p.x,y-p.y);
    if(d<r){r=d;id=p.id}
  }
  if(id<0) for(const l of labels)if(x>=l.x&&x<=l.x+l.w&&Math.abs(l.y-y)<12)id=l.p.id;
  return id;
}
stage.onpointerdown=e=>{
  if(dirty)draw();
  $('panel').classList.remove('open');
  stage.setPointerCapture(e.pointerId);
  touches.set(e.pointerId,{x:e.clientX,y:e.clientY});
  if(touches.size===1){moved=false;origin={x:e.clientX,y:e.clientY}}
  else {moved=true;span=gap()}
  hover=-1;$('tip').hidden=true;drag=dirty=true;stage.style.cursor='grabbing';
};
stage.onpointermove=e=>{
  const x=e.clientX,y=e.clientY,last=touches.get(e.pointerId);
  if(last){
    touches.set(e.pointerId,{x,y});
    if(touches.size>=2){
      const d=gap();if(span>0)magnify(d/span);span=d;
    }else{
      if(Math.hypot(x-origin.x,y-origin.y)>4)moved=true;
      if(moved){yaw+=(x-last.x)*.006;pitch+=(y-last.y)*.006;dirty=true}
    }
  }else if(e.pointerType==='mouse'){
    const id=hit(x,y,false);
    if(id!==hover)dirty=true;
    hover=id;stage.style.cursor=id>=0?'pointer':'grab';
    const tip=$('tip');tip.hidden=id<0;
    if(id>=0){
      tip.textContent=points[id].text;
      tip.style.left=Math.min(W-tip.offsetWidth-12,x+18)+'px';
      tip.style.top=Math.max(65,y-53)+'px';
    }
  }
};
stage.onpointerleave=()=>{hover=-1;$('tip').hidden=true;dirty=true};
stage.onpointerup=stage.onpointercancel=e=>{
  touches.delete(e.pointerId);drag=!!touches.size;
  if(!drag)stage.style.cursor='grab';
  if(!moved&&e.type==='pointerup'){
    const id=hit(e.clientX,e.clientY,e.pointerType!=='mouse');
    if(id>=0)select(id);else if(selected!==null)select(null);
  }
};
stage.addEventListener('wheel',e=>{e.preventDefault();magnify(Math.exp(-e.deltaY*.001));$('tip').hidden=true;hover=-1},{passive:false});
let lastTime=0;
function tick(now){
  if($('spin').checked&&!drag&&hover===-1&&!document.querySelector('dialog[open]')){
    yaw+=Math.min(50,now-lastTime)*.000115;dirty=true;
  }
  lastTime=now;
  if(dirty)draw();
  requestAnimationFrame(tick);
}
for(const p of corpus) p.local=model.nearest(model.vectors[p.id],14,p.id,q=>q.cat===p.cat).map(n=>({id:n.id,score:n.score}));
if(location.protocol==='file:'&&/^#seed=\d+$/.test(location.hash))seed=Number(location.hash.slice(6))>>>0;
updateCount();useSeed();requestAnimationFrame(tick);
window.addEventListener('resize',fit);
