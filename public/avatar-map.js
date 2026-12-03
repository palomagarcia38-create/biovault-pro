/* The portrait is an SVG drawing. Only detected appearance traits and real measurements
   are inputs. Photo pixels are never embedded in the resulting avatar. */
(() => {
  const labels={armRight:'Braço direito',armLeft:'Braço esquerdo',waist:'Cintura',hip:'Quadril',thighRight:'Coxa direita',thighLeft:'Coxa esquerda'};
  const short={armRight:'Braço D',armLeft:'Braço E',waist:'Cintura',hip:'Quadril',thighRight:'Coxa D',thighLeft:'Coxa E'};
  const shades={skin:['#f0c4aa','#dba486','#ba7c5c','#955b43','#6d4235','#4e312a'],hair:['#2e211e','#543326','#795039','#a87c43','#c5a46a','#766c64']};
  const defaults={skin:1,hair:0,cut:'curto',glasses:false,face:.7,eyes:.45};
  const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
  const val=(r,k)=>typeof r?.[k]==='number'&&Number.isFinite(r[k])&&r[k]>0?r[k]:null;
  const display=x=>x.toLocaleString('pt-BR',{maximumFractionDigits:1});
  const date=d=>/^\d{4}-\d{2}-\d{2}$/.test(d||'')?d.split('-').reverse().join('/'):'data não informada';
  function style(v) {
    return {skin:Number.isInteger(v?.skin)?clamp(v.skin,0,5):defaults.skin,hair:Number.isInteger(v?.hair)?clamp(v.hair,0,5):defaults.hair,
      cut:['curto','médio','longo','preso','raspado'].includes(v?.cut)?v.cut:defaults.cut,glasses:v?.glasses===true,
      face:typeof v?.face==='number'&&Number.isFinite(v.face)?clamp(v.face,.59,.84):defaults.face,
      eyes:typeof v?.eyes==='number'&&Number.isFinite(v.eyes)?clamp(v.eyes,.38,.55):defaults.eyes};
  }
  function dimensions(r) {
    const height=val(r,'height')||168, weight=val(r,'weight');
    const scale=clamp(168/height,.75,1.35);
    const general=weight?clamp(Math.sqrt((weight/((height/100)**2))/24),.78,1.4):1;
    const torso=(key,base,mul,lo,hi)=>clamp(val(r,key)?val(r,key)*scale*mul:base*general,lo,hi);
    const hip=torso('hip',58,.63,39,91),waist=torso('waist',49,.64,33,93),shoulder=clamp(57*general+(hip-58)*.23,48,83);
    return {hip,waist,shoulder,radii:{
      armRight:torso('armRight',15,.49,9,27),armLeft:torso('armLeft',15,.49,9,27),
      thighRight:torso('thighRight',24,.45,17,42),thighLeft:torso('thighLeft',24,.45,17,42)
    }};
  }
  function stats(r, history, ratioHigh=false) {
    const idx=history.findIndex(x=>x.id===r?.id);
    // Dates, person and account are scoped before coming here. Compare with the
    // most recent preceding reading that has a value for this specific region.
    return Object.entries(labels).map(([key,label])=>{
      const value=val(r,key);
      const before=idx>0?history.slice(0,idx).reverse().find(x=>val(x,key)!==null):null;
      const diff=value!==null&&before?Math.round((value-before[key])*10)/10:null;
      return {key,label,value,diff,before,ratio:(key==='waist'||key==='hip')&&ratioHigh,
        tone:value===null?'empty':diff>0?'up':diff<0?'down':'measured'};
    });
  }
  function art(record, traits, annotated, items, prefix, active='') {
    const {hip:h,waist:w,shoulder:s,radii}=dimensions(record),t=style(traits),C=180;
    const f=annotated?0:45, fw=annotated?360:270, shape=36*t.face/.7, eyes=t.eyes*shape;
    const skin=shades.skin[t.skin],hair=shades.hair[t.hair];
    const shade=(color,amount)=>'#'+[1,3,5].map(i=>Math.round(clamp(parseInt(color.slice(i,i+2),16)+amount,0,255)).toString(16).padStart(2,'0')).join('');
    const fill=name=>'url(#'+prefix+name+')', gradient=(name,c1,c2,c3)=>'<linearGradient id="'+prefix+name+'"><stop stop-color="'+c1+'"/><stop offset=".48" stop-color="'+c2+'"/><stop offset="1" stop-color="'+c3+'"/></linearGradient>';
    const p=(d,fill,stroke='')=>'<path d="'+d+'" fill="'+fill+'"'+(stroke?' stroke="'+stroke+'" stroke-width="1.2" stroke-linecap="round"':'')+'/>';
    const circle=(x,y,r,clr)=>'<circle cx="'+x+'" cy="'+y+'" r="'+r+'" fill="'+clr+'"/>';
    const flip=d=>d<0?'translate(360 0) scale(-1 1)':'';
    const dot={};
    let legs='',arms='';
    for(const [key,dir] of [['Right',-1],['Left',1]]){
      const a=radii['arm'+key], q=radii['thigh'+key];
      const armX=C+s+Math.max(13,(w-s)*.85,(h-s)*.45)+a*.23,elbow=armX+10,wrist=armX+17,knee=C+Math.max(23,q*.68,h*.29),ankle=knee+2;
      const thigh=C+Math.max(q*.76,h*.43),gap=C+s*.76;
      arms+='<g transform="'+flip(dir)+'">'+p('M'+gap+' 140 Q'+(armX+9)+' 136 '+(armX+a-2)+' 164 Q'+(armX+a+7)+' 184 '+(elbow+a*.63)+' 216 Q'+(wrist+13)+' 252 '+(wrist+8)+' 278 L'+(wrist+11)+' 291 Q'+(wrist+10)+' 308 '+(wrist+1)+' 309 Q'+(wrist-9)+' 303 '+(wrist-8)+' 288 L'+(wrist-7)+' 269 Q'+(elbow-11)+' 238 '+(elbow-a*.58)+' 217 Q'+(armX-a*.89)+' 191 '+(gap-2)+' 169Z',fill('skin'),shade(skin,-28))+
        p('M'+gap+' 137 Q'+(armX+8)+' 136 '+(armX+a-2)+' 163 L'+(armX+a+1)+' 174 Q'+(armX-1)+' 183 '+(armX-a)+' 179 L'+(gap-6)+' 161Z',fill('top'),'#8c704d')+'</g>';
      legs+='<g transform="'+flip(dir)+'">'+p('M'+(C+7)+' 269 Q'+(thigh+q-5)+' 263 '+(thigh+q)+' 287 Q'+(thigh+q+2)+' 309 '+(knee+q*.55)+' 356 Q'+(knee+q*.62)+' 377 '+(knee+q*.42)+' 402 L'+(ankle+8)+' 456 Q'+(ankle+14)+' 471 '+(ankle+18)+' 478 Q'+(ankle+18)+' 485 '+(ankle+8)+' 486 H'+(ankle-12)+' Q'+(ankle-20)+' 484 '+(ankle-16)+' 473 L'+(ankle-9)+' 458 L'+(knee-q*.43)+' 402 Q'+(knee-q*.53)+' 376 '+(knee-q*.46)+' 358 L'+(thigh-q*.90)+' 320 Q'+(C+3)+' 292 '+(C+7)+' 269Z',fill('bottom'),'#685039')+
        p('M'+(ankle-9)+' 454 Q'+(ankle)+' 459 '+(ankle+8)+' 454 Q'+(ankle+13)+' 470 '+(ankle+21)+' 477 Q'+(ankle+24)+' 486 '+(ankle+14)+' 488 L'+(ankle-12)+' 488 Q'+(ankle-22)+' 487 '+(ankle-17)+' 475Z',fill('top'),'#b68e55')+
        p('M'+(ankle-15)+' 483 Q'+ankle+' 487 '+(ankle+19)+' 482','none','#dab47b')+'</g>';
      dot['arm'+key]=[C+dir*(armX-C),184];
      dot['thigh'+key]=[C+dir*(thigh-C),312];
    }
    dot.waist=[C-0.47*w,225];dot.hip=[C+.58*h,263];
    const body=p('M160 114 Q'+(C-s+13)+' 120 '+(C-s)+' 140 Q'+(C-s+2)+' 165 '+(C-w-3)+' 200 Q'+(C-w-5)+' 221 '+(C-w)+' 232 Q'+(C-h-1)+' 250 '+(C-h)+' 270 Q'+(C-h+3)+' 289 180 294 Q'+(C+h-3)+' 289 '+(C+h)+' 270 Q'+(C+h+1)+' 250 '+(C+w)+' 232 Q'+(C+w+5)+' 221 '+(C+w+3)+' 200 Q'+(C+s-2)+' 165 '+(C+s)+' 140 Q'+(C+s-13)+' 120 200 114Z',fill('top'),'#a68459')+
      p('M'+(C-w)+' 230 Q180 244 '+(C+w)+' 230 M'+(C-h+5)+' 269 Q180 283 '+(C+h-5)+' 269','none','#aa835c')+
      p('M164 113 L165 92 H195 L196 113 Q203 121 211 124 Q180 147 149 124 Q158 119 164 113Z',fill('skin'),shade(skin,-25));
    const head='M'+(C-shape)+' 61 Q'+(C-shape)+' 34 180 28 Q'+(C+shape)+' 34 '+(C+shape)+' 61 Q'+(C+shape-1)+' 106 180 110 Q'+(C-shape+1)+' 106 '+(C-shape)+' 61Z';
    let headArt='';
    if(t.cut==='preso')headArt+=circle(204,30,15,hair);
    if(t.cut==='longo'||t.cut==='médio')headArt+=p('M'+(C-shape-5)+' 64 Q'+(C-shape-10)+' 24 180 22 Q'+(C+shape+11)+' 26 '+(C+shape+5)+' 67 L'+(C+shape+12)+' '+(t.cut==='longo'?139:106)+' Q180 127 '+(C-shape-13)+' '+(t.cut==='longo'?132:108)+'Z',fill('hair'));
    headArt+=circle(C-shape+1,77,8,skin)+circle(C+shape-1,77,8,skin)+p(head,fill('skin'),shade(skin,-33));
    if(t.cut!=='raspado')headArt+=p('M'+(C-shape)+' 70 Q'+(C-shape-11)+' 36 '+(C-shape+5)+' 27 Q182 7 '+(C+shape-6)+' 27 Q'+(C+shape+10)+' 38 '+(C+shape)+' 70 Q'+(C+shape-5)+' 50 193 44 Q168 57 '+(C-shape+5)+' 54Z',fill('hair'),shade(hair,14));
    else headArt+=p('M'+(C-shape)+' 58 Q'+(C-shape)+' 35 179 27 Q'+(C+shape)+' 34 '+(C+shape)+' 58 Q180 37 '+(C-shape)+' 58Z',fill('hair'));
    for(const x of [C-eyes,C+eyes]){
      headArt+=p('M'+(x-7)+' 65 Q'+x+' 61 '+(x+7)+' 65','none',shade(hair,6));
      headArt+='<ellipse cx="'+x+'" cy="72" rx="5.4" ry="3.8" fill="#fff2d8"/>'+circle(x,72,2.85,'#362821')+circle(x-1,71,1,'#fff7e6');
      if(t.glasses)headArt+='<rect x="'+(x-10)+'" y="65.6" width="20" height="13.8" rx="4" stroke="#342728" stroke-width="2.3" fill="none"/>';
    }
    if(t.glasses)headArt+=p('M'+(C-eyes+10)+' 70 Q180 67 '+(C+eyes-10)+' 70','none','#342728');
    headArt+=p('M180 73 Q178 82 176 84 Q180 87 185 84 M171 94 Q180 99 189 94','none',shade(skin,-56));
    const markup='<svg class="avatar-drawing" viewBox="'+f+' 8 '+fw+' 495" aria-label="Bonequinho ilustrado de frente e de corpo inteiro" '+(annotated?'':'role="img"')+' xmlns="http://www.w3.org/2000/svg"><defs>'+
      gradient('skin',shade(skin,-28),shade(skin,12),shade(skin,-18))+gradient('hair',shade(hair,-8),shade(hair,23),hair)+gradient('top','#423228','#71604a','#281f1c')+
      gradient('bottom','#282327','#443b39','#211c22')+'<marker id="'+prefix+'arrow" markerWidth="6" markerHeight="6" refX="5" refY="3" orient="auto"><path d="M0 0L6 3L0 6Z" fill="context-stroke"/></marker></defs>'+
      '<ellipse cx="180" cy="490" rx="87" ry="8" fill="#e9b974" opacity=".14"/>'+legs+arms+body+headArt;
    const callouts=annotated?items.filter(r=>r.value!==null).map(r=>{
      const [x,y]=dot[r.key],left=['armRight','waist','thighRight'].includes(r.key),start=left?62:298,end=x+(left?-7:7),ey=y+(['waist','hip'].includes(r.key)?5:-1),lx=left?4:356;
      return '<g data-map-arrow="'+r.key+'" role="button" tabindex="0" aria-pressed="'+(active===r.key)+'" aria-label="'+r.label+', '+display(r.value)+' centímetros" data-tone="'+r.tone+'"><path d="M'+start+' '+(ey-8)+' H'+(start+(left?8:-8))+' L'+end+' '+y+'" class="avatar-arrow" marker-end="url(#'+prefix+'arrow)"/><circle cx="'+x+'" cy="'+y+'" r="3.6" class="avatar-pin"/><rect x="'+(left?0:296)+'" y="'+(ey-23)+'" width="64" height="36" rx="7" class="avatar-tag-hit"/><text x="'+lx+'" y="'+(ey-10)+'" text-anchor="'+(left?'start':'end')+'" class="avatar-tag">'+short[r.key]+'</text><text x="'+lx+'" y="'+(ey+5)+'" text-anchor="'+(left?'start':'end')+'" class="avatar-val">'+display(r.value)+' cm</text></g>';
    }).join(''):'';
    return markup+callouts+'</svg>';
  }
  window.AvatarMap={art,style,stats,val,display,date,shades,labels};
})();
