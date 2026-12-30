// 与旧字库隔离。只保存归一化的单字蒙版、测量值和当前参数。
const localStyle=(()=>{
 'use strict';
 const forms=new Map(), limit=300;
 const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
 const bounds={width:[0,1],density:[0,1],lean:[-.3,.3],tone:[0,1],aspect:[.65,1.5],
  scale:[.85,1.1],baseline:[-.08,.08],spread:[0,.12],drift:[0,.08]};
 let samples=[],pending=[],profile=null,busy=false;
 const message=s=>$('localMsg').textContent=s;

 async function measure(file){
  if(!/^image\/(png|jpeg|webp)$/.test(file.type))throw Error();
  const image=await createImageBitmap(file);
  const f=Math.min(1,384/Math.max(image.width,image.height));
  const w=Math.max(1,Math.round(image.width*f)),h=Math.max(1,Math.round(image.height*f));
  const c=canvas(w,h),g=c.getContext('2d');
  g.fillStyle='white';g.fillRect(0,0,w,h);
  try{g.drawImage(image,0,0,w,h)}finally{image.close()}
  const rgb=g.getImageData(0,0,w,h),gray=new Uint8Array(w*h),hist=new Uint32Array(256);
  for(let i=0;i<gray.length;i++){
   const p=i*4,d=rgb.data;
   hist[gray[i]=Math.round(.299*d[p]+.587*d[p+1]+.114*d[p+2])]++;
  }
  function percentile(q){
   let n=q*w*h;
   return hist.findIndex(count=>(n-=count)<=0)
  }
  const white=percentile(.9),contrast=white-percentile(.005);
  if(contrast<30)throw Error();
  const mask=new Uint8Array(w*h);
  let left=w,right=0,top=h,bottom=0,n=0,dark=0,edge=0;
  for(let i=0;i<gray.length;i++){
   const diff=white-gray[i],x=i%w,y=Math.floor(i/w);
   const hit=diff>=Math.max(26,contrast*.35);
   rgb.data.fill(0,i*4,i*4+3);
   rgb.data[i*4+3]=hit?Math.min(255,diff*1.12):0;
   if(!hit)continue;
   mask[i]=1;n++;dark+=diff;
   left=Math.min(left,x);right=Math.max(right,x);top=Math.min(top,y);bottom=Math.max(bottom,y);
   // 每条共享边从两块像素的周长中各减一次。
   edge+=4-2*((x?mask[i-1]:0)+(y?mask[i-w]:0));
  }
  const a=right-left+1,b=bottom-top+1,span=Math.max(a,b);
  if(n<20||n>w*h*.78||span<8)throw Error();
  const lean=projection(mask,w,h,left,right,top,bottom);
  g.putImageData(rgb,0,0);
  const t=canvas(112).getContext('2d'),s=84/span;
  t.imageSmoothingQuality='high';
  t.drawImage(c,left,top,a,b,56-a*s/2,56-b*s/2,a*s,b*s);
  return {data:t.getImageData(0,0,112,112).data,width:clamp(2*n/(edge*span),0,1),
   density:n/(a*b),tone:dark/(255*n),lean,aspect:a/b,extent:span/Math.max(w,h),foot:(bottom+1)/h}
 }

 function projection(mask,w,h,left,right,top,bottom){
  const a=right-left+1,b=bottom-top+1;
  // 消去候选倾斜，竖笔越对齐，列投影平方和越大。
  let lean=0,best=0;
  if(b>=a*.5)for(let k=-15;k<=15;k++){
   const cols=new Uint16Array(w+2*h);
   let score=0;
   for(let y=top;y<=bottom;y++){
    const offset=h+Math.round((y-top)*k/50);
    for(let x=left;x<=right;x++)if(mask[y*w+x])score+=2*(cols[x+offset]++)+1;
   }
   score*=1-.06*(k/15)**2;
   if(score>best){best=score;lean=k/50}
  }
  return lean
 }

 // 与样本共用竖笔投影。优先测同一批字，避免文本构成造成系统偏差。
 let reference;
 function baseline(){
  const key=$('font').value;
  if(reference?.key===key)return reference;
  let chars=[...forms.keys()].filter(ch=>/\p{Script=Han}/u.test(ch)).slice(0,48);
  if(chars.length<12)chars=[...'春风明月山河天地花开日出城市道路学习生活工作时间文字中国人民'];
  const rows=[];
  for(const ch of chars){
   let src;
   try{src=fontGlyph(ch,2)}catch{continue}
   const mask=new Uint8Array(112*112);
   let l=112,r=-1,t=112,b=-1;
   for(let i=0;i<mask.length;i++)if(src[i*4+3]>=90){
    const x=i%112,y=Math.floor(i/112);
    mask[i]=1;l=Math.min(l,x);r=Math.max(r,x);t=Math.min(t,y);b=Math.max(b,y)
   }
   const aspect=(r-l+1)/(b-t+1);
   if(r>=l&&aspect>.45&&aspect<2)rows.push({aspect,lean:projection(mask,112,112,l,r,t,b)})
  }
  function typical(field,fallback){
   return median(rows.map(row=>row[field]),fallback)
  }
  return reference={key,aspect:typical('aspect',1),lean:typical('lean',0)}
 }

 function median(values,fallback){
  if(!values.length)return fallback;
  values.sort((a,b)=>a-b);
  const m=values.length>>1;
  return (values[m]+values[values.length-1-m])/2
 }
 function estimate(rows){
  // 同字配对消除字形构成差异，空白或无法绘制的骨架不参与估计。
  const ratios=[];
  for(const {ch,aspect} of rows){
   let box;
   try{box=region(fontGlyph(ch,2))}catch{continue}
   if(box)ratios.push(aspect*box.h/box.w)
  }
  const typical=rows.filter(o=>o.aspect>.45&&o.aspect<2);
  const group=typical.length?typical:rows;
  const mean=fn=>group.reduce((sum,o)=>sum+fn(o),0)/group.length;
  const average=key=>mean(o=>o[key]);
  function deviation(key){
   const m=average(key);
   return Math.sqrt(mean(o=>(o[key]-m)**2))
  }
  return {width:median(rows.map(o=>o.width),0),density:average('density'),lean:clamp(average('lean'),-.3,.3),tone:average('tone'),
   paired:true,aspect:clamp(median(ratios,1),.65,1.5),scale:clamp(1+(average('extent')-.8)*.5,.85,1.1),
   baseline:clamp((average('foot')-.9)*.5,-.08,.08),
   spread:Math.min(.12,deviation('extent')),drift:Math.min(.08,deviation('foot'))}
 }

 function storage(action,value){
  return new Promise((resolve,reject)=>{
   const req=indexedDB.open('EiunesLocalStyle',1);
   req.onupgradeneeded=()=>req.result.createObjectStore('style');
   req.onerror=req.onblocked=()=>reject(Error());
   req.onsuccess=()=>{
    const db=req.result;
    try{
     const tx=db.transaction('style',action==='get'?'readonly':'readwrite');
     const store=tx.objectStore('style');
     const op=action==='get'?store.get(1):action==='clear'?store.clear():store.put(value,1);
     tx.oncomplete=()=>resolve(op.result);
     tx.onabort=()=>reject(Error());
    }catch(e){reject(e)}finally{db.close()}
   }
  })
 }

 function show(){
  forms.clear();reference=null;donors.clear();
  for(const {ch,data} of samples){
   if(!forms.has(ch))forms.set(ch,[]);
   forms.get(ch).push(data)
  }
  progress();
  $('localOn').disabled=$('localOut').disabled=!profile;
  const box=$('localStats');
  box.hidden=!profile;
  box.textContent='';
  if(!profile){$('localOn').checked=false;return}
  const p=profile,angle=Math.atan(p.lean)*180/Math.PI,pct=v=>Math.round(v*100)+'%';
  box.textContent=[
   '本地 '+forms.size+' 字 · '+samples.length+' 张'+(samples.length<5?' · '+(samples.length?'样本较少':'仅参数'):''),
   '典型笔宽 '+(p.width<.027?'偏细':p.width>.045?'偏粗':'适中')+'（字幅的 '+pct(p.width)+'） · 占墨 '+pct(p.density),
   '倾斜 '+(Math.abs(angle)<.5?'近直立':(angle>0?'右':'左')+'倾约 '+Math.abs(angle).toFixed(1)+'°')+' · 墨色 '+(p.tone>.72?'深':p.tone<.48?'浅':'适中')+' '+pct(p.tone),
   (p.paired?'相对宽高比 ':'宽高比 ')+p.aspect.toFixed(2)+' · 字号倍率 '+p.scale.toFixed(2),
   '基线偏移 '+pct(p.baseline)+' · 大小波动 '+pct(p.spread)+' · 基线波动 '+pct(p.drift)
  ].join('\n')
 }
 function controls(){
  for(const id of ['localPick','localIn','localClear','guideAdd','guidePhoto'])$(id).disabled=busy;
  for(const button of $('guideList').children)button.disabled=busy;
  $('localApply').disabled=busy||!pending.length;
  for(const el of $('localDraft').querySelectorAll('input,button'))el.disabled=busy
 }
 async function run(fn){
  if(busy)return;
  busy=true;controls();
  try{await fn()}catch{message('本机存储操作失败，请检查浏览器权限和可用空间后重试。')}
  finally{busy=false;controls()}
 }
 function discard(){
  pending=[];$('localDraft').replaceChildren()
 }
 function preview(file,item,label){
  const row=document.createElement('div'),name=document.createElement('small');
  const input=document.createElement('input'),del=document.createElement('button');
  const thumb=canvas(112);
  thumb.getContext('2d').putImageData(new ImageData(item.data,112),0,0);
  name.textContent=file.name;
  input.placeholder='单字';input.setAttribute('aria-label',file.name+' 对应文字');
  const stem=label||file.name.replace(/\.[^.]+$/,'').trim();
  if([...stem].length===1)input.value=stem;
  const entry={input,item};
  pending.push(entry);
  del.className='link';del.textContent='移除';
  del.onclick=()=>{pending.splice(pending.indexOf(entry),1);row.remove();controls()};
  row.className='row';row.append(thumb,name,input,del);$('localDraft').append(row)
 }
 async function pick(files,label){
  let failed=0;
  for(const file of files){
   if(samples.length+pending.length>=limit){message('最多保存 300 张，余下文件未加入。');return}
   message('正在提取 '+file.name);
   try{preview(file,await measure(file),label)}catch{failed++}
  }
  message('待确认 '+pending.length+' 张。'+(failed?'已跳过 '+failed+' 张，需清晰的浅底深字图片。':'')+'保存时将合并样本并重新估算档案。')
 }
 async function save(rows,p){
  await storage('put',{samples:rows,profile:p});
  samples=rows;profile=p;show();render()
 }
 async function apply(){
  const rows=samples.slice();
  for(const {input,item} of pending){
   const ch=input.value.trim();
   if([...ch].length!==1){message('请为每张图填写一个字，或移除该图。');return}
   rows.push({...item,ch})
  }
  await save(rows,estimate(rows));discard();
  message('已保存。切换「启用本地风格」即可对比手稿。')
 }
 function download(){
  const link=document.createElement('a');
  link.href=URL.createObjectURL(new Blob([JSON.stringify({format:'EiunesStyle1',profile},null,2)],{type:'application/json'}));
  link.download='墨迹风格.json';link.click();setTimeout(()=>URL.revokeObjectURL(link.href),5000)
 }
 async function load(file){
  const next={};
  try{
   if(file.size>16384)throw Error();
   const obj=JSON.parse(await file.text());
   if(obj.format!=='EiunesStyle1')throw Error();
   if(obj.profile.paired===true)next.paired=true;
   for(const [k,[min,max]] of Object.entries(bounds)){
    const v=obj.profile[k];
    if(!Number.isFinite(v)||v<min||v>max)throw Error();
    next[k]=v
   }
  }catch{message('档案无效，请选择本地笔迹导出的 JSON。');return}
  await save(samples,next);message('已导入参数，保留现有单字。再次分析将重算参数。')
 }
 function coverage(ch){
  return [...new Set([ch,...(parts.get(ch)?.ids||[])].filter(id=>id!=='*'))]
 }
 function progress(){
  const covered=new Set([...forms.keys()].flatMap(coverage));
  let done=0;
  for(const button of $('guideList').children){
   const ch=button.value,saved=forms.has(ch);
   if(saved)done++;
   button.firstChild.textContent=(saved?'✓ ':'')+ch;
   button.classList.toggle('saved',saved)
  }
  $('guideCount').textContent=done+'/'+guideRows.join('').length;
  const missing=[...guideTargets].filter(id=>!covered.has(id));
  $('guideMissing').textContent=missing.length?'已保存字形还缺 '+missing.join(' '):'已覆盖全部目标偏旁。'
 }
 function setupGuide(){
  let selected;
  for(const ch of guideRows.join('')){
   const button=document.createElement('button'),info=document.createElement('small');
   button.value=ch;
   info.textContent=coverage(ch).filter(id=>id!==ch).join('')||ch;
   button.append(document.createElement('strong'),info);
   button.onclick=()=>{selected=ch;$('guideFile').click()};
   $('guideList').append(button)
  }
  progress();
  $('guideFile').onchange=({target})=>{
   const file=target.files[0];target.value='';
   if(file)run(()=>pick([file],selected))
  };
  $('guidePhoto').onclick=()=>{
   if($('editor').hidden)$('toggle').click();
   if(!$('transcript').value.trim()){
    $('transcript').value=guideRows.join('\n');extract()
   }
   $('choose').scrollIntoView({block:'center'});
   $('choose').click()
  };
  $('guideAdd').onclick=()=>run(async()=>{
   const kept=draft.filter(o=>!o.ignore);
   if(!kept.length){$('report').textContent='请先切字并保留要导入的字。';return}
   const files=[];
   for(const {ch,c} of kept){
    const side=Math.ceil(Math.max(c.width,c.height)*1.25),g=canvas(side).getContext('2d');
    g.drawImage(c,Math.floor((side-c.width)/2),Math.floor((side-c.height)/2));
    const blob=await new Promise(resolve=>g.canvas.toBlob(resolve));
    files.push(new File([blob],ch+'.png',{type:'image/png'}))
   }
   await pick(files);
   $('localDraft').scrollIntoView({block:'center'})
  })
 }
 function init(){
  setupGuide();
  $('localOn').checked=false;
  $('localOn').onchange=render;
  $('localPick').onclick=()=>$('localFiles').click();
  $('localIn').onclick=()=>$('localJson').click();
  $('localFiles').onchange=({target})=>{
   const files=[...target.files];target.value='';
   if(files.length)run(()=>pick(files))
  };
  $('localApply').onclick=()=>run(apply);
  $('localOut').onclick=download;
  $('localJson').onchange=({target})=>{
   const file=target.files[0];target.value='';
   if(file)run(()=>load(file))
  };
  $('localClear').onclick=()=>run(async()=>{
   if(!confirm('清除本机此站点的单字、待确认图片和风格档案？'))return;
   await storage('clear');samples=[];profile=null;discard();show();render();message('已清除本地笔迹。')
  });
  run(async()=>{
   const saved=await storage('get');
   if(saved){samples=saved.samples;profile=saved.profile;show();message('已恢复档案，勾选后启用。')}
  })
 }

 // 按归一化字幅换算目标宽度。字形缓存随字体蒙版回收，档案变化时重算。
 const adjusted=new WeakMap();
 function adjust(src){
  const entry=adjusted.get(src);
  if(entry?.profile===profile)return entry.data;
  const target=clamp(profile.width*84,1.35,6);
  let data=src.slice(),area=0,edge=0;
  const stride=112*4;
  for(let i=3;i<data.length;i+=4){
   if(data[i]<128)continue;
   area++;
   edge+=4-2*((i%stride>3&&data[i-4]>=128)+(data[i-stride]>=128))
  }
  if(!edge)return src;
  // 同字号下半周长近似总笔长。密字保留更多笔间留白。
  const delta=target-2*area/edge;
  const gain=delta>0?clamp((680-edge/2)/280,.15,1):1;
  const radius=clamp(delta*(delta>0 ? .62 : .55)*gain,-1.75,1.65);
  const extreme=radius>0?Math.max:Math.min;
  for(let left=Math.abs(radius);left>0;left--){
   const next=data.slice(),t=Math.min(left,1);
   // 分数步围绕半透明点增加对比，避免插值产生灰边。
   for(let y=1;y<111;y++)for(let x=1;x<111;x++){
    const i=y*stride+4*x+3;
    const v=extreme(data[i],data[i-4],data[i+4],data[i-stride],data[i+stride]);
    const alpha=data[i]+t*(v-data[i]);
    next[i]=Math.max(src[i]*.3,alpha+(alpha-127.5)*t*(1-t)*1.6)
   }
   data=next
  }
  adjusted.set(src,{profile,data});
  return data
 }
 // 坐标区间左闭右开。先求实际墨框，再在分界附近找低墨量的两列/行。
 function region(data,x=0,y=0,w=112,h=112){
  let l=112,t=112,r=0,b=0,n=0,ink=0,edge=0;
  for(let j=y;j<y+h;j++)for(let i=x;i<x+w;i++){
   const p=(j*112+i)*4+3;
   if(data[p]<90)continue;
   n++;ink+=data[p];
   edge+=4-2*((i>x&&data[p-4]>=90)+(j>y&&data[p-448]>=90));
   l=Math.min(l,i);r=Math.max(r,i+1);t=Math.min(t,j);b=Math.max(b,j+1)
  }
  if(n<20||r-l<3||b-t<3)return null;
  return {data,x:l,y:t,w:r-l,h:b-t,n,tone:ink/n,width:2*n/edge}
 }
 function split(box,layout){
  if(!box||!layout||layout.axis==='whole')return [];
  const {data,x,y,w,h}=box,{axis,fraction,ids}=layout;
  function valley(horizontal,f,from,to){
   const span=horizontal?w:h,start=horizontal?x:y;
   let best=Infinity,cut;
   // 左右、上下只迁移轮廓边缘，允许切线穿过少量连笔。包围框仍从严。
   const simple=axis==='x'||axis==='y';
   const range=Math.min(simple ? .14:.09,f*.38,(1-f)*.38);
   for(let k=Math.ceil(span*(f-range));k<=span*(f+range);k++){
    if(k<4||k>span-4)continue;
    let ink=0;
    for(let i=from;i<to;i++){
     const p=(horizontal?112*i+start+k:112*(start+k)+i)*4+3;
     ink+=Math.min(data[p],data[p-(horizontal?4:448)])/255
    }
    const loss=ink/(to-from)+Math.abs(k/span-f)*.42;
    if(loss<best){best=loss;cut=start+k}
   }
   // 密字允许更多交叉，但切线损失仍要低于局部平均墨量的约七成。
   const limit=simple?clamp(.7*box.n/(w*h),.08,.24):.08;
   return best<limit?cut:null
  }
  let a,b;
  if(axis==='x'||axis==='y'){
   const lr=axis==='x';
   const k=lr?valley(true,fraction,y,y+h):valley(false,fraction,x,x+w);
   if(!k)return [];
   a=lr?region(data,x,y,k-x,h):region(data,x,y,w,k-y);
   b=lr?region(data,k,y,x+w-k,h):region(data,x,k,w,y+h-k);
   if(!a||!b||Math.min(a.n,b.n)<box.n*.07)return []
  }else{
   // 半包围、全包围只切内框，避开贯穿分界的外框笔画。
   const full=axis==='box',bottom=full||axis==='walk';
   const mid=(lo,len)=>lo+Math.round(len*.3);
   const left=valley(true,fraction,mid(y,h),y+h-Math.round(h*.3));
   const right=full?valley(true,1-fraction,mid(y,h),y+h-Math.round(h*.3)):x+w;
   if(!left||!right)return [];
   const top=axis==='walk'?y:valley(false,fraction,left,right);
   const end=bottom?valley(false,1-fraction,left,right):y+h;
   if(top===null||!end)return [];
   b=region(data,left,top,right-left,end-top);
   if(!b||b.n<box.n*.15||b.n>box.n*.85)return []
  }
  return [a,b].map((part,i)=>part&&ids[i]!=='*'?{...part,id:ids[i],slot:axis+i}:null).filter(Boolean)
 }
 const donors=new Map(),composites=new WeakMap();
 const maxDepth=3;
 function indexParts(){
  function add(part,depth){
   const key=componentKey(part.id,part.slot);
   if(!key)return;
   if(!donors.has(key))donors.set(key,[]);
   donors.get(key).push(part);
   if(depth<maxDepth){
    for(const child of split(part,parts.get(part.id)))add(child,depth+1)
   }
  }
  for(const {data,ch} of samples){
   const box=region(data);
   if(box)add({...box,id:ch,slot:'whole'},0)
  }
 }
 function choosePart(dst,trace){
  let best=Infinity,chosen;
  const candidates=donors.get(componentKey(dst.id,dst.slot))||[];
  if(!candidates.length)trace?.(dst.id,'无供体');
  for(const part of candidates){
   const item=normalizePart(part,dst);
   if(item.reason){trace?.(dst.id,item.reason);continue}
   if(item.score<best){chosen=item;best=item.score}
  }
  return chosen
 }
 function compose(ch,src,trace){
  const layout=parts.get(ch);
  if(!layout||layout.axis==='whole'||!samples.length)return src;
  const cached=composites.get(src);
  if(!trace&&cached?.profile===profile)return cached.data;
  if(!donors.size)indexParts();
  let data=src;
  function assemble(box,structure,depth){
   const targets=split(box,structure);
   if(!targets.length&&structure&&structure.axis!=='whole')trace?.(box?.id||ch,'未切出');
   for(const dst of targets){
    const chosen=choosePart(dst,trace);
    if(!chosen){
     if(depth<maxDepth)assemble(dst,parts.get(dst.id),depth+1);
     continue
    }
    trace?.(dst.id,'采用');
    const {x,y,w,h}=dst,{patch,blend}=chosen;
    if(data===src)data=src.slice();
    for(let j=0;j<h;j++)for(let i=0;i<w;i++){
     const alpha=patch[j*w+i],q=((y+j)*112+x+i)*4+3;
     // 样本可在骨架边缘内外移动一像素，避免两套不重合的笔画产生重影。
     if(x+i===0||x+i===111||y+j===0||y+j===111)continue;
     const low=Math.min(src[q],src[q-4],src[q+4],src[q-448],src[q+448]);
     const high=Math.max(src[q],src[q-4],src[q+4],src[q-448],src[q+448]);
     data[q]=(1-blend)*src[q]+blend*clamp(alpha,low,high)
    }
   }
  }
  assemble(region(src),layout,1);
  composites.set(src,{profile,data});
  return data
 }
 function transform(ctx,ch,i,size){
  const p=profile,r=random(i+490307),sample=forms.has(ch);
  const base=sample?null:baseline();
  // 旧档案保存绝对值。实测横拉 15% 已明显失真，真实风格差较小，
  // 将宽高比变化限制在 ±6%，两轴分担并保持面积。
  const ratio=sample?1:Math.sqrt(clamp(p.paired?p.aspect:p.aspect/base.aspect,.94,1.06));
  const scale=p.scale*(1+(r()-.5)*(.04+p.spread));
  ctx.translate(0,size*(p.baseline+(r()-.5)*(.025+p.drift)));
  ctx.transform(scale*ratio,0,-scale*((sample?0:p.lean-base.lean)+(r()-.5)*.035),scale/ratio,0,0)
 }
 return {init,forms,get active(){return !!profile&&$('localOn').checked},
  adjust,baseline,compose,
  opacity:ch=>forms.has(ch)?1:clamp(profile.tone*1.12,.25,1),transform}
})();
