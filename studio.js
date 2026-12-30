'use strict';
const demoText="清晨推开窗，远处传来鸟鸣。\n微风吹过校园里的梧桐树。\n\n把今天的想法写下来，\n明天再翻开看看。\n\n工程热力学课程笔记\n测量进口和出口的温度，\n记录每次实验的压力变化。\n\n春风吹过，春风又吹过。";
function probs(){
 let m=$('base').selectedIndex;
 if(!$('vary').checked)return [0,1,2,3,4].map(i=>m===i?100:0);
 return [[80,18,2,0,0],[18,62,18,2,0],[2,18,60,18,2],[0,2,18,62,18],[0,0,2,18,80]][m]
}
function choose(i){
 let p=random(i+918273)()*100;return probs().findIndex(w=>(p-=w)<0)
}
const tuned=new WeakMap();
function tune(a,k){
 if(k===2)return a;
 if(!tuned.has(a))tuned.set(a,[]);
 let v=tuned.get(a);if(v[k])return v[k];
 let b=a.slice(),t=Math.abs(k-2)*(k<2?.36:.5),fn=k>2?Math.max:Math.min;
 for(let i=451;i<a.length-448;i+=4)b[i]=a[i]*(1-t)+t*fn(a[i],a[i+4],a[i-4],a[i+448],a[i-448]);
 return v[k]=b
}
const $=id=>document.getElementById(id),paper=$('paper'),W=paper.width,H=paper.height,ctx=paper.getContext('2d');
const num=id=>+$(id).value;
let seed=1729,page=0,pages=[],ink='#222832',bg=0,background,bank=new Map(),draft=[],style={w:1,h:1,lean:0},cache=new Map();
function canvas(w,h=w){let c=document.createElement('canvas');c.width=w;c.height=h;return c}
function slider(parent,id,title,min,max,v){
 $(parent).insertAdjacentHTML('beforeend','<label class="control">'+title+'<input id="'+id+'" type="range" min="'+min+'" max="'+max+'" value="'+v+'"><output></output></label>');
 $(id).oninput=()=>{if(parent==='weights'&&!sum())$(id).value=1;render()};
}
slider('sliders','size','字号',32,104,68);
slider('sliders','gap','字间距',-6,40,6);
slider('sliders','leading','额外行距',4,90,38);
slider('sliders','margin','左右留白',40,360,155);
slider('sliders','top','顶部留白',40,500,170);
slider('sliders','jitter','自然变化',0,100,57);
['原形','舒展','收紧','右倾'].forEach((name,i)=>slider('weights','p'+i,name,0,100,[45,20,20,15][i]));
const weights=()=>[0,1,2,3].map(i=>num('p'+i)),sum=()=>weights().reduce((a,b)=>a+b);
function random(n){let a=(seed+Math.imul(n,2654435761))|0;return ()=>{a=a+0x6D2B79F5|0;let t=Math.imul(a^a>>>15,1|a);t^=t+Math.imul(t^t>>>7,61|t);return ((t^t>>>14)>>>0)/4294967296}}
function glyph(ch,r,i){
 const forms=(localStyle.active?localStyle.forms:bank).get(ch);
 const k=choose(i);
 if(forms)return tune(forms[Math.floor(r()*forms.length)],k);
 const src=fontGlyph(ch);
 return tune(localStyle.active?localStyle.compose(ch,localStyle.adjust(src)):src,k)
}
function fontGlyph(ch){
 if(cache.has(ch))return cache.get(ch);
 const g=canvas(112).getContext('2d');
 g.font='96px '+$('font').value;
 g.textAlign='center';g.textBaseline='middle';g.fillText(ch,56,59);
 const data=g.getImageData(0,0,112,112).data;
 if(cache.size>1500)cache.clear();cache.set(ch,data);return data
}
const stamp=canvas(112),pen=stamp.getContext('2d'),pixels=pen.createImageData(112,112);
function write(ch,x,y,i,size){
 let r=random(i),src=glyph(ch,r,i),v=r()*sum(),k=weights().findIndex(w=>(v-=w)<0),j=num('jitter')/100;
 let sx=[1,1.085,.91,.98][k],sy=[1,.965,1.035,1][k],slant=[0,-.045,.04,.16][k];
 let original=localStyle.active||bank.has(ch),s=size/96*(1+(r()-.5)*.15*j);
 ctx.save();ctx.translate(x+(r()-.5)*size*.065*j,y+(r()-.5)*size*.14*j);
 if(localStyle.active)localStyle.transform(ctx,ch,i,size);
 ctx.rotate((r()-.5)*.17*j);ctx.transform(s*sx*(original?1:style.w),0,-s*(slant+(original?0:style.lean)+(r()-.5)*.13*j),s*sy*(original?1:style.h),0,0);
 let amp=[0,2,-1.9,1.6][k]+(r()-.5)*4*j,b=(r()-.5)*4*j+[0,-1.5,1.3,1][k];
 let red=parseInt(ink.slice(1,3),16),green=parseInt(ink.slice(3,5),16),blue=parseInt(ink.slice(5),16),dst=pixels.data;
 // Smooth local displacements preserve connected strokes. Bilinear sampling keeps edges soft.
 for(let row=0,t=0;row<112;row++){
  let shift=amp*Math.sin((row-56)*.067);
  for(let col=0;col<112;col++,t+=4){
   let u=col+shift,h=row+b*Math.sin((col-56)*.074),a=Math.floor(u),d=Math.floor(h),p=(d*112+a)*4+3;
   dst[t]=red;dst[t+1]=green;dst[t+2]=blue;
   if(a<0||d<0||a>=111||d>=111){dst[t+3]=0;continue}
   u-=a;h-=d;dst[t+3]=(1-h)*((1-u)*src[p]+u*src[p+4])+h*((1-u)*src[p+448]+u*src[p+452]);
  }
 }
 pen.putImageData(pixels,0,0);ctx.globalAlpha=1-r()*.055*j;if(localStyle.active)ctx.globalAlpha*=localStyle.opacity(ch);ctx.drawImage(stamp,-56,-56);ctx.restore();
}
function draw(){
 $('ratio').textContent='从细到粗的概率为 '+probs().map(x=>x+'%').join(' · ');
 $('savebank').hidden=!bank.size;
 let size=num('size'),step=size+num('gap'),line=size+num('leading'),left=num('margin'),top=num('top'),cols=Math.floor((W-left*2)/step),rows=Math.floor((H-top-95)/line);
 let body=Array.from($('content').value),x=0,y=0,covered=0,total=0;pages=[[]];
 body.forEach((ch,i)=>{
  if(ch==='\n'){x=0;y++;return}
  let width=bg!==1&&/[\x20-\x7e]/.test(ch)?.58:(bg!==1&&'αβΔλμπρδ×≈℃∫−'.includes(ch)?.71:1);
  if(x+width>cols){x=0;y++}
  while(y>=rows){pages.push([]);y-=rows}
  if(ch.trim()){pages.at(-1).push([ch,left+(x+width/2)*step,top+(y+.5)*line,i,size]);total++;if((localStyle.active?localStyle.forms:bank).has(ch))covered++;}
  x+=width;
 });
 page=Math.min(page,pages.length-1);
 $('count').textContent=total+' 字';$('coverage').textContent=(localStyle.active?'本地 ':'字库 ')+covered+' · 补字 '+(total-covered);
 $('page').textContent=(page+1)+' / '+pages.length;
 $('prev').disabled=!page;$('next').disabled=page===pages.length-1;
 document.querySelectorAll('.control input').forEach(el=>el.nextElementSibling.value=el.id.match(/^p\d/)?+(100*+el.value/sum()).toFixed(1)+'%':el.value+(el.id==='jitter'?'%':''));
 ctx.clearRect(0,0,W,H);
 if(bg!==3){ctx.fillStyle='#fffdf5';ctx.fillRect(0,0,W,H)}
 if(bg===4){
  let w=background.width,h=background.height,f=$('fit').selectedIndex;
  let scale=(f===1?Math.min:Math.max)(W/w,H/h);w=f===2?W:w*scale;h=f===2?H:h*scale;
  ctx.drawImage(background,(W-w)/2,(H-h)/2,w,h);
 }else if(bg<2){
  ctx.beginPath();ctx.strokeStyle=bg?'#e2afa3':'#afc2ca';ctx.lineWidth=1.6;
  for(let n=0;n<=rows;n++){ctx.moveTo(bg?left:left-45,top+n*line);ctx.lineTo(bg?left+cols*step:W-left+45,top+n*line)}
  if(bg)for(let n=0;n<=cols;n++){ctx.moveTo(left+n*step,top);ctx.lineTo(left+n*step,top+rows*line)}
  ctx.stroke();
 }
 for(let args of pages[page])write(...args);
}
let frame;function render(){cancelAnimationFrame(frame);frame=requestAnimationFrame(draw)}
$('content').oninput=()=>{page=0;render()};$('clear').onclick=()=>{$('content').value='';render();$('content').focus()};
$('shuffle').onclick=()=>{seed=Math.floor(Math.random()*2**32);render()};
$('font').onchange=()=>{cache.clear();render()};
$('zoom').onclick=()=>{let big=paper.style.width==='1000px';paper.style.width=big?'':'1000px';$('zoom').textContent=big?'放大':'适应'};
for(let id of ['prev','next'])$(id).onclick=()=>{page+=id==='prev'?-1:1;$('desk').scrollTop=0;draw()};
function select(id,i){Array.from($(id).children).forEach((el,n)=>el.classList.toggle('active',i===n))}
function setPaper(i){bg=i;select('papers',i);render()}
Array.from($('papers').children).forEach((el,i)=>el.onclick=()=>setPaper(i));
Array.from($('colors').children).forEach((el,i)=>el.onclick=()=>{select('colors',i);ink=['#222832','#183d78','#2549ac','#aa3427'][i];render()});
$('restore').onclick=()=>setPaper(4);$('fit').onchange=render;
for(let [id,target] of [['upload','bgfile'],['choose','photo'],['loadfont','fontfile']])$(id).onclick=()=>$(target).click();
$('fontfile').onchange=async e=>{
 let file=e.target.files[0];if(!file)return;
 try{let name='Local'+Date.now(),font=new FontFace(name,await file.arrayBuffer());document.fonts.add(await font.load());$('font').add(new Option(file.name,name+', KaiTi, STKaiti, serif',true,true));$('font').onchange()}catch{alert('字体加载失败，请使用有效的 TTF、OTF 或 WOFF 字体。')}
};
$('bgfile').onchange=async e=>{
 if(!e.target.files.length)return;
 try{let img=await createImageBitmap(e.target.files[0]);background?.close();background=img;$('bgopts').hidden=false;setPaper(4)}catch{alert('无法读取背景，请使用 PNG 或 JPG 图片。')}
};
$('save').onclick=()=>{draw();let name='墨迹-'+(page+1)+'.png';paper.toBlob(blob=>{let a=document.createElement('a');a.download=name;a.href=URL.createObjectURL(blob);a.click();setTimeout(()=>URL.revokeObjectURL(a.href),5000)})};
$('print').onclick=async()=>{
 draw();let old=page,box=$('prints');box.replaceChildren();
 try{for(page=0;page<pages.length;page++){draw();let img=new Image();img.src=paper.toDataURL();box.append(img);await img.decode()}window.print()}
 finally{page=old;draw();box.replaceChildren()}
};
let photo=null;
$('toggle').onclick=()=>{$('editor').hidden=!$('editor').hidden;$('toggle').textContent=$('editor').hidden?'＋ 导入样本':'收起'};
$('photo').onchange=async e=>{
 if(!e.target.files.length)return;
 try{
  let img=await createImageBitmap(e.target.files[0]),f=Math.min(1,2600/Math.max(img.width,img.height)),c=$('sample');
  c.width=Math.round(img.width*f);c.height=Math.round(img.height*f);c.hidden=false;
  let g=c.getContext('2d');g.fillStyle='white';g.fillRect(0,0,c.width,c.height);g.drawImage(img,0,0,c.width,c.height);img.close();
  let rgb=g.getImageData(0,0,c.width,c.height).data,gray=new Uint8Array(rgb.length/4),hist=new Uint32Array(256);
  for(let i=0;i<gray.length;i++)hist[gray[i]=Math.round((rgb[4*i]+rgb[4*i+1]+rgb[4*i+2])/3)]++;
  let white=255,n=0;while(white>0&&(n+=hist[white])<gray.length*.1)white--;
  photo={gray,white,w:c.width,h:c.height};extract();
 }catch{alert('图片读取失败，请换用清晰的 JPG 或 PNG。')}
};
function cuts(hist,count){
 let a=hist.findIndex(x=>x>0),b=hist.findLastIndex(x=>x>0)+1;
 if(a<0||b-a<count*2)throw Error('未能分出足够的字，请检查行数、字数或调节阈值。');
 let step=(b-a)/count,out=[a];
 for(let i=1;i<count;i++){
  let mid=a+i*step,best=Infinity,pos;
  for(let k=Math.ceil(mid-step*.42);k<=mid+step*.42;k++){
   let score=hist[k]+hist[k-1]+.9*Math.abs(k-mid)/step;
   if(score<best){best=score;pos=k}
  }
  out.push(pos);
 }
 return out.concat(b)
}
function extract(){
 draft=[];$('tiles').replaceChildren();$('use').disabled=true;
 let lines=$('transcript').value.split('\n').map(s=>Array.from(s.replace(/\s/g,''))).filter(a=>a.length);
 if(!photo||!lines.length){$('report').textContent='请同时提供照片和对应文字。';return}
 if(lines.flat().length>300){$('report').textContent='单次样本请控制在 300 字以内。';return}
 let {w,h,gray,white}=photo,limit=white-num('threshold'),mask=new Uint8ClampedArray(w*h),ys=new Uint32Array(h);
 for(let i=0;i<gray.length;i++)if(gray[i]<limit){mask[i]=Math.min(255,(limit-gray[i])*4);ys[Math.floor(i/w)]++}
 try{
  let rows=cuts(ys,lines.length);
  lines.forEach((line,l)=>{
   let xs=new Uint32Array(w);
   for(let y=rows[l];y<rows[l+1];y++)for(let x=0;x<w;x++)if(mask[y*w+x])xs[x]++;
   let cols=cuts(xs,line.length);
   line.forEach((ch,m)=>{
    let x0=w,x1=-1,y0=h,y1=-1,n=0,sx=0,sy=0,sxy=0,syy=0;
    for(let y=rows[l];y<rows[l+1];y++)for(let x=cols[m];x<cols[m+1];x++)if(mask[y*w+x]){
     x0=Math.min(x0,x);x1=Math.max(x1,x);y0=Math.min(y0,y);y1=Math.max(y1,y);n++;sx+=x;sy+=y;sxy+=x*y;syy+=y*y;
    }
    if(n<5)throw Error('“'+ch+'” 的位置没有足够墨迹，请检查抄录和阈值。');
    let cw=x1-x0+1,hh=y1-y0+1,c=canvas(cw,hh),g=c.getContext('2d'),im=g.createImageData(cw,hh);
    for(let y=0;y<hh;y++)for(let x=0;x<cw;x++)im.data[(y*cw+x)*4+3]=mask[(y0+y)*w+x0+x];
    g.putImageData(im,0,0);
    draft.push({ch,c,ratio:cw/hh,lean:(sx*sy-n*sxy)/(n*syy-sy*sy||1)});
   });
  });
  let typical=median(draft.map(o=>Math.max(o.c.width,o.c.height)));
  for(let o of draft){
   let thumb=canvas(112),g=thumb.getContext('2d'),f=86/Math.max(typical*.9,o.c.width,o.c.height),a=o.c.width*f,b=o.c.height*f;
   g.imageSmoothingQuality='high';g.drawImage(o.c,56-a/2,56-b/2,a,b);o.data=g.getImageData(0,0,112,112).data;
   let btn=document.createElement('button');btn.append(thumb,o.ch);btn.title='点击排除此字';btn.onclick=()=>{o.ignore=!o.ignore;btn.style.opacity=o.ignore?.25:1;$('use').disabled=draft.every(d=>d.ignore)};$('tiles').append(btn);
  }
  $('report').textContent='已切分 '+draft.length+' 字，点击可排除或恢复。';$('use').disabled=false;
 }catch(e){$('report').textContent=e.message;draft=[]}
}
function median(list){return list.sort((a,b)=>a-b)[Math.floor(list.length/2)]}
$('savebank').onclick=()=>{
 let chars=[];
 for(let [ch,forms] of bank)for(let form of forms){
  let alpha='';
  for(let p=3;p<form.length;p+=4)alpha+=String.fromCharCode(form[p]);
  chars.push([ch,btoa(alpha)]);
 }
 let link=document.createElement('a');
 link.href=URL.createObjectURL(new Blob([JSON.stringify({version:1,style,chars})],{type:'application/json'}));
 link.download='墨迹字库.json';link.click();setTimeout(()=>URL.revokeObjectURL(link.href),5000);
};
$('openbank').onclick=()=>$('bankfile').click();
$('bankfile').onchange=async e=>{
 let file=e.target.files[0];if(!file)return;e.target.value='';
 try{
  if(file.size>6000000)throw Error();
  loadInk(JSON.parse(await file.text()))
 }catch{alert('无法读取，请选择由墨迹保存的字库 JSON 文件。')}
};
function loadInk({version,style:s,chars}){
 let loaded=new Map();
  if(version!==1||!Array.isArray(chars)||!chars.length||chars.length>300||
    ![s.w,s.h,s.lean].every(Number.isFinite)||s.w<.7||s.w>1.3||s.h<.7||s.h>1.3||Math.abs(s.lean)>.3)throw Error();
  for(let [ch,encoded] of chars){
   let alpha=atob(encoded);
   if(typeof ch!=='string'||Array.from(ch).length!==1||alpha.length!==112*112)throw Error();
   let form=new Uint8ClampedArray(112*112*4);
   for(let i=0;i<alpha.length;i++)form[i*4+3]=alpha.charCodeAt(i);
   if(!loaded.has(ch))loaded.set(ch,[]);loaded.get(ch).push(form);
  }
  bank=loaded;style=s;$('status').textContent='已载入 '+bank.size+' 个不同的字，共 '+chars.length+' 种原形。';render();
}
$('transcript').oninput=extract;$('threshold').oninput=()=>{$('threshold').nextElementSibling.value=num('threshold');extract()};
$('use').onclick=()=>{
 let kept=draft.filter(o=>!o.ignore);if(!kept.length)return;
 bank=new Map();for(let o of kept){if(!bank.has(o.ch))bank.set(o.ch,[]);bank.get(o.ch).push(o.data)}
 let normal=kept.filter(o=>/\p{Script=Han}/u.test(o.ch)&&o.ratio>.45&&o.ratio<2);
 let ratio=normal.length?Math.max(.78,Math.min(1.22,median(normal.map(o=>o.ratio)))):1;
 style={w:Math.sqrt(ratio),h:1/Math.sqrt(ratio),lean:normal.length>=3?Math.max(-.17,Math.min(.17,median(normal.map(o=>o.lean)))):0};
 $('status').textContent='已应用 '+bank.size+' 个不同的字，共 '+kept.length+' 种原形。其余字用下方字体补齐。';
 $('toggle').click();render()
};
$('resetInk').onclick=$('remove').onclick=()=>{bank=new Map();style={w:1,h:1,lean:0};photo=null;$('photo').value='';$('transcript').value='';$('sample').hidden=true;extract();$('status').textContent='样本字库已清空。本地笔迹档案不受影响。';render()};


$('example').onclick=()=>{$('content').value=demoText;page=0;draw()};
$('base').onchange=render;$('vary').onchange=render;
$('jitter').value=46;$('gap').value=-2;$('size').value=80;$('top').value=70;$('example').click();
localStyle.init();
