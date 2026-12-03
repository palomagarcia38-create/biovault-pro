/* Local, measurement-driven rendering of the CC0 MakeHuman mesh. Both views use
   the same deformed vertices. A depth buffer works on WebViews without WebGL. */
(() => {
  let meshPromise;
  const rendered = new WeakMap();
  const clamp = (n, low, high) => Math.max(low, Math.min(high, n));
  const blend = (a,b,t) => a+(b-a)*t;
  function interpolate(y, points) {
    for (let i=1;i<points.length;i++) {
      const [end,b]=points[i], [start,a]=points[i-1];
      if(y<=end) return blend(a,b,clamp((y-start)/(end-start),0,1));
    }
    return points.at(-1)[1];
  }
  async function loadMesh() {
    const response = await fetch('assets/sport-body.bin');
    if(!response.ok) throw new Error('Modelo corporal indisponível');
    const data=await response.arrayBuffer(), header=new Uint32Array(data,0,2);
    const [count,triangles]=header, shapes={}; let at=8;
    for(const sex of ['F','M']){
      const refs=new Float32Array(data,at,12); at+=48;
      const xyz=new Int16Array(data,at,3*count); at+=6*count;
      const arms=new Uint8Array(data,at,count); at+=count;
      shapes[sex]={refs,xyz,arms};
    }
    return {count,shapes,faces:new Uint16Array(data,at,triangles*3)};
  }
  // Rest-pose outlines in planes perpendicular to the vertical body axis.
  // Calibrate the mesh once, so the profile uses the same centimetres as the front.
  function restSections(shape,faces){
    if(shape.sections)return shape.sections;
    const {xyz,arms}=shape;
    const sections=[[.63,'trunk'],[.54,'trunk'],[.735,'arm'],[.42,'leg']].map(([level,part])=>{
      const points=[];
      for(let i=0;i<faces.length;i+=3)for(let j=0;j<3;j++){
        const a=faces[i+j],b=faces[i+(j+1)%3],ya=xyz[3*a+1]/24000,yb=xyz[3*b+1]/24000;
        if((ya<level)===(yb<level))continue;
        const t=(level-ya)/(yb-ya),arm=blend(arms[a],arms[b],t)/255;
        const x=blend(xyz[3*a],xyz[3*b],t)/24000,z=blend(xyz[3*a+2],xyz[3*b+2],t)/24000;
        if(part==='arm'?(x>0&&arm>.85):(arm<.1&&(part!=='leg'||x>0)))points.push([x,z]);
      }
      points.sort((a,b)=>a[0]-b[0]||a[1]-b[1]);
      function half(list){
        const hull=[];
        for(const p of list){
          while(hull.length>=2){
            const a=hull.at(-2),b=hull.at(-1);
            if((b[0]-a[0])*(p[1]-a[1])>(b[1]-a[1])*(p[0]-a[0]))break;
            hull.pop();
          }
          hull.push(p);
        }
        return hull.slice(0,-1);
      }
      const hull=[...half(points),...half([...points].reverse())];
      return {radius:(points.at(-1)[0]-points[0][0])/2,
        edges:hull.map((a,i)=>{const b=hull[(i+1)%hull.length];return [a[0]-b[0],a[1]-b[1]];})};
    });
    shape.sections=sections;return sections;
  }
  function fit(mesh,record){
    const shape=mesh.shapes[record.sex==='M'?'M':'F'],{xyz,arms,refs}=shape;
    const sections=restSections(shape,mesh.faces),body=dimensions(record,shape),mass=body.mass;
    function tune(key,index,radius,influence){
      const rest=sections[index],sx=clamp(radius/rest.radius,.46,2.5);
      const perimeter=record[key]>0?record[key]/record.height:refs[3*index]*blend(1,mass,influence);
      let lo=.38,hi=3.5;
      for(let i=0;i<21;i++){
        const mid=(lo+hi)/2;
        const length=rest.edges.reduce((sum,[x,z])=>sum+Math.hypot(x*sx,z*mid),0);
        if(length<perimeter)lo=mid;else hi=mid;
      }
      return [sx,(lo+hi)/2];
    }
    const waist=tune('waist',0,body.waist,.85),hip=tune('hip',1,body.hip,.60);
    const armsFit=['armRight','armLeft'].map((k,i)=>tune(k,2,body.arm[i],.28));
    const legsFit=['thighRight','thighLeft'].map((k,i)=>tune(k,3,body.leg[i],.52));
    const angles=body.arm.map(r=>clamp(Math.atan(Math.max(0,
      (body.waist+r+.005-refs[7])/.19,(body.hip+.019-refs[7])/.29)),0,.25));
    const positions=new Float32Array(xyz.length);
    const trunk=[0,1].map(k=>[[.42,hip[k]],[.54,hip[k]],[.63,waist[k]],[.73,blend(1,mass,.77)],[.80,blend(1,mass,.26)],[.86,1]]);
    for(let i=0;i<mesh.count;i++){
      const j=i*3,x=xyz[j]/24000,y=xyz[j+1]/24000,z=xyz[j+2]/24000;
      const sign=x<0?-1:1,k=x<0?0:1,arm=arms[i]/255,leg=1-smooth(.445,.505,y);
      const cz=interpolate(y,[[.54,refs[5]],[.63,refs[2]]]);
      let nx=x*curve(y,trunk[0]),nz=cz+(z-cz)*curve(y,trunk[1]),ny=y;
      if(leg>0){
        const cx=refs[10]*sign, s=legsFit[k];
        const width=curve(y,[[.065,1],[.17,blend(1,s[0],.25)],[.265,1],[.42,s[0]],[.49,s[0]]]);
        const depth=curve(y,[[.065,1],[.17,blend(1,s[1],.25)],[.265,1],[.42,s[1]],[.49,s[1]]]);
        const gap=sign*Math.max(0,body.leg[k]-sections[3].radius)*.65;
        nx=blend(nx,cx+gap+(x-cx)*width,leg);nz=blend(nz,refs[11]+(z-refs[11])*depth,leg);
      }
      if(arm>0){
        const t=clamp((y-.665)/.14,0,1),envelope=Math.sin(Math.PI*t)**2;
        const cx=refs[7]+(.735-y)*.19,px=Math.abs(x)+(Math.abs(x)-cx)*(armsFit[k][0]-1)*envelope-.099,py=y-.805;
        const co=Math.cos(angles[k]),si=Math.sin(angles[k]);
        nx=blend(nx,sign*(.099+px*co-py*si),arm);
        ny=blend(y,.805+px*si+py*co,arm);
        nz=blend(nz,z+(z-refs[8])*(armsFit[k][1]-1)*envelope,arm);
      }
      positions[j]=nx;positions[j+1]=ny;positions[j+2]=nz;
    }
    return {positions,xyz,arms};
  }
  // Tint the existing measured silhouette, not a photo. The visceral glow is a symbolic
  // indication of the reported level, never a claim about the position or amount of fat.
  function applyHologram(ctx,pixels,tone,coreX,coreY,wholeHeight) {
    const {data,width,height}=pixels;
    const heat=tone==='high'||tone==='very-high';
    const radius=Math.max(10,wholeHeight*.115),power=tone==='very-high'?1:.79;
    const lim=(x,a,b)=>Math.max(a,Math.min(b,x));
    for(let y=1;y<height-1;y++){
      const rows=(y%7===0?.80:1), ny=(y-coreY)/radius;
      for(let x=1;x<width-1;x++){
        const i=(y*width+x)*4,a=data[i+3];
        if(!a)continue;
        const l=(.2126*data[i]+.7152*data[i+1]+.0722*data[i+2])/255;
        const rim=(a-Math.min(a,data[i-4+3],data[i+4+3],data[i-width*4+3],data[i+width*4+3]))/255;
        const light=lim(Math.pow(Math.max(.025,l),1.34)*rows+rim*.66,0,1);
        // Translucent teal mid-tones and thin, near-white borders.
        let red=9+light*107,green=42+light*209,blue=68+light*185;
        if(heat&&Math.abs(ny)<1.7&&Math.abs(x-coreX)<radius*1.16){
          const nx=(x-coreX)/(radius*.73);
          const dist=Math.hypot(nx,ny),g=Math.exp(-dist*dist*3.3)*power;
          const ring=Math.exp(-((dist-.59)**2)*76)*power;
          const warm=lim(.92*g+.76*ring,0,1);
          const hot=dist<.09?[255,215,220]:dist<.36?[255,56+25*g,78+35*g]:[255,123+57*ring,40+26*l];
          red+=(hot[0]-red)*warm;green+=(hot[1]-green)*warm;blue+=(hot[2]-blue)*warm;
        }
        data[i]=red;data[i+1]=green;data[i+2]=blue;
        data[i+3]=lim(a*(.76+light*.25),0,255);
      }
    }
    ctx.putImageData(pixels,0,0);
  }

  function render(canvas,mesh,record,profile,tone){
    const ctx=canvas.getContext('2d');
    const {positions,xyz,arms}=fit(mesh,record), normals=new Float32Array(positions.length);
    const faces=mesh.faces;
    for(let k=0;k<faces.length;k+=3){
      const a=faces[k]*3,b=faces[k+1]*3,c=faces[k+2]*3;
      const x=positions[b]-positions[a],y=positions[b+1]-positions[a+1],z=positions[b+2]-positions[a+2];
      const u=positions[c]-positions[a],v=positions[c+1]-positions[a+1],w=positions[c+2]-positions[a+2];
      const nx=y*w-z*v,ny=z*u-x*w,nz=x*v-y*u;
      for(const j of [a,b,c]){normals[j]+=nx;normals[j+1]+=ny;normals[j+2]+=nz;}
    }
    const width=canvas.width,height=canvas.height;
    const pixels=ctx.createImageData(width,height),depth=new Float32Array(width*height).fill(-Infinity);
    function view(angle,centerX,scale,top){
      const co=Math.cos(angle),si=Math.sin(angle),screen=new Float32Array(positions.length),lights=new Float32Array(mesh.count);
      for(let i=0;i<mesh.count;i++){
        const j=i*3,x=positions[j],y=positions[j+1],z=positions[j+2];
        screen[j]=centerX+(x*co+z*si)*scale;screen[j+1]=top+(1-y)*scale;
        screen[j+2]=z*co-x*si;
        const n=Math.hypot(normals[j],normals[j+1],normals[j+2])||1;
        const nx=(normals[j]*co+normals[j+2]*si)/n,ny=normals[j+1]/n,nz=(normals[j+2]*co-normals[j]*si)/n;
        lights[i]=.41+.62*Math.max(0,-.52*nx+.38*ny+.76*nz)+.24*Math.max(0,.86*nx+.18*ny-.35*nz)+.14*(1-Math.abs(nz))**3;
      }
      for(let k=0;k<faces.length;k+=3){
        const ia=faces[k],ib=faces[k+1],ic=faces[k+2],a=ia*3,b=ib*3,c=ic*3;
        const ax=screen[a],ay=screen[a+1],bx=screen[b],by=screen[b+1],cx=screen[c],cy=screen[c+1];
        const den=(by-cy)*(ax-cx)+(cx-bx)*(ay-cy);
        if(Math.abs(den)<.004)continue;
        for(let sy=Math.max(0,Math.floor(Math.min(ay,by,cy)));sy<=Math.min(height-1,Math.ceil(Math.max(ay,by,cy)));sy++){
          for(let sx=Math.max(0,Math.floor(Math.min(ax,bx,cx)));sx<=Math.min(width-1,Math.ceil(Math.max(ax,bx,cx)));sx++){
            const u=((by-cy)*(sx+.5-cx)+(cx-bx)*(sy+.5-cy))/den;
            const v=((cy-ay)*(sx+.5-cx)+(ax-cx)*(sy+.5-cy))/den,w=1-u-v;
            if(u<0||v<0||w<0)continue;
            const index=sy*width+sx, d=u*screen[a+2]+v*screen[b+2]+w*screen[c+2];
            if(d<=depth[index])continue;
            depth[index]=d;
            const light=u*lights[ia]+v*lights[ib]+w*lights[ic], n=index*4;
            const y=(u*xyz[a+1]+v*xyz[b+1]+w*xyz[c+1])/24000;
            const x=Math.abs((u*xyz[a]+v*xyz[b]+w*xyz[c])/24000);
            const z=(u*xyz[a+2]+v*xyz[b+2]+w*xyz[c+2])/24000;
            const limb=(u*arms[ia]+v*arms[ib]+w*arms[ic])/255;
            // Keep the old right-side anatomical coloring, never the dressed figure.
            const hairline=.948+.014*Math.min(1,z/.070)-.010*Math.min(1,x/.050);
            const hair=y>hairline || (y>.897 && z<.008+(y-.90)*.60);
            const tissue=limb>.5||y<.49?[175,103,88]:y>.55&&y<.73?[215,164,76]:[168,98,82];
            const colors=hair?[124,121,115]:y>.885?[183,174,160]:tissue;
            for(let h=0;h<3;h++)pixels.data[n+h]=colors[h]*light;
            pixels.data[n+3]=226;
          }
        }
      }
    }
    let span=.17;for(let i=0;i<positions.length;i+=3)span=Math.max(span,Math.abs(positions[i]));
    const scale=Math.min(height*.95,width*.46/span);
    const top=(height-scale)*.55;
    view(profile?1.42:-.04,width*.5,scale,top);
    applyHologram(ctx,pixels,tone,width*.51,top+scale*.41,scale);
  }
  const smooth = (a,b,x) => {
    const t=clamp((x-a)/(b-a),0,1);
    return t*t*(3-2*t);
  };
  // Coordinates are in units of standing height, measured on each source asset.
  // x is the distance from its midline. Arm pivots are independent of the torso.
  const rigs={
    anatomy:{shoulder:[.093,.185],elbow:[.119,.324],wrist:[.157,.455],end:.567,
      armBorder:[[.15,.081],[.20,.079],[.25,.080],[.30,.079],[.36,.089],[.42,.118],[.49,.133],[.56,.134]],upperWidth:.022,
      waist:[.341,.064],hip:[.455,.108],thigh:[.555,.047],knee:.668,legCenter:.057}
  };
  function ellipseRadius(circumference,depthRatio){
    // Semi-width of an ellipse with this perimeter. Front-to-back depth is estimated.
    return circumference/(Math.PI*(3*(1+depthRatio)-Math.sqrt((3+depthRatio)*(1+3*depthRatio))));
  }
  function dimensions(record,shape){
    const mass=clamp(Math.sqrt(record.weight/(22*(record.height/100)**2)),.65,1.8);
    const refs=shape.refs;
    function radius(key,ref,ratio,influence){
      const measured=Number(record[key]);
      const circumference=measured>0?measured/record.height:refs[3*ref]*blend(1,mass,influence);
      return ellipseRadius(circumference,ratio);
    }
    const depth=clamp(.76+.22*(mass-1),.65,.98);
    return {mass,
      waist:radius('waist',0,depth,.85),hip:radius('hip',1,.77,.6),
      arm:[radius('armRight',2,.91,.28),radius('armLeft',2,.91,.28)],
      leg:[radius('thighRight',3,.88,.52),radius('thighLeft',3,.88,.52)]};
  }
  function curve(y,points){
    for(let i=1;i<points.length;i++){
      if(y<=points[i][0])return blend(points[i-1][1],points[i][1],smooth(points[i-1][0],points[i][0],y));
    }
    return points.at(-1)[1];
  }
  function pose(rig,body){
    const [sx,sy]=rig.shoulder,[ex,ey]=rig.elbow,[wx,wy]=rig.wrist;
    const waistScale=clamp(body.waist/rig.waist[1],.55,2.35);
    const hipScale=clamp(body.hip/rig.hip[1],.60,2.15);
    const chest=clamp(blend(1,body.mass,.73),.74,1.58);
    const torso=[[0,1],[sy-.055,1],[sy,blend(1,chest,.22)],[sy+.083,chest],
      [rig.waist[0],waistScale],[rig.hip[0],hipScale],[rig.thigh[0],hipScale],[rig.knee,1]];
    const armScale=body.arm.map(v=>clamp(v/rig.upperWidth,.58,1.95));
    const thighScale=body.leg.map(v=>clamp(v/rig.thigh[1],.58,2.0));
    const angles=armScale.map(a=>{
      // A single shoulder rotation gives the entire arm clearance, including its hand.
      const upperGap=(body.waist+.007+a*rig.upperWidth-ex)/(rig.waist[0]-sy);
      const lowerGap=(body.hip+.006+.014-wx)/(rig.hip[0]-sy);
      return clamp(Math.atan(Math.max(0,upperGap,lowerGap)),0,.25);
    });
    function vertex(x,y,armLayer){
      const sign=x<0?-1:1,k=x<0?0:1,ax=Math.abs(x);
      let X=ax*curve(y,torso),Y=y;
      const legBlend=smooth(rig.hip[0]-.012,rig.thigh[0]+.005,y);
      if(legBlend>0){
        const legWidth=curve(y,[[rig.thigh[0],thighScale[k]],[rig.knee,1],
          [rig.knee+.075,blend(1,thighScale[k],.25)],[.925,1]]);
        const center=rig.legCenter+(y-rig.thigh[0])*.052;
        const clearance=Math.max(0,body.leg[k]-rig.thigh[1])*.65;
        X=blend(X,center+clearance+(ax-center)*legWidth,legBlend);
      }
      const armWeight=smooth(sy-.044,sy+.024,y)*(1-smooth(rig.end,rig.end+.012,y))*
        (armLayer ? 1 : (1-smooth(sy+.045,ey-.025,y))*smooth(-.015,.015,ax-interpolate(y,rig.armBorder)));
      if(armWeight>0){
        const upper=y<=ey;
        const a=upper?rig.shoulder:rig.elbow,b=upper?rig.elbow:rig.wrist;
        const dx=b[0]-a[0],dy=b[1]-a[1],len=Math.hypot(dx,dy);
        const t=((ax-a[0])*dx+(y-a[1])*dy)/(len*len);
        const n=((ax-a[0])*dy-(y-a[1])*dx)/len;
        const envelope=Math.sin(Math.PI*clamp(t,0,1))**2;
        const radiusChange=upper?armScale[k]-1:clamp((body.mass-1)*.16,-.12,.12);
        const off=n*envelope*radiusChange;
        const px=ax+off*dy/len-sx,py=y-off*dx/len-sy;
        const co=Math.cos(angles[k]),si=Math.sin(angles[k]);
        X=blend(X,sx+px*co+py*si,armWeight);
        Y=blend(Y,sy+py*co-px*si,armWeight);
      }
      return [sign*X,Y];
    }
    return vertex;
  }
  const illustrations=new Map();
  function artwork(name){
    if(!illustrations.has(name)){
      const pending=(async()=>{
        const img=new Image();img.src='assets/sport-'+name+'.webp';await img.decode();
        const temp=document.createElement('canvas');temp.width=img.width;temp.height=img.height;
        const ctx=temp.getContext('2d');ctx.drawImage(img,0,0);
        return {width:img.width,height:img.height,rgba:ctx.getImageData(0,0,img.width,img.height).data,rig:rigs[name]};
      })().catch(err=>{illustrations.delete(name);throw err;});illustrations.set(name,pending);
    }
    return illustrations.get(name);
  }
  function shapedPortrait(source,body){
    const {width,height,rgba,rig}=source, transform=pose(rig,body);
    const columns=Math.ceil(width/6),rows=Math.ceil(height/6),layers=[[],[]];
    let half=width/2;
    const labels=new Uint8Array(width*height);
    for(let y=0;y<height;y++){
      const level=y/height,border=height*interpolate(level,rig.armBorder);
      if(level<rig.shoulder[1]-.025 || level>rig.end)continue;
      for(let x=0;x<width;x++)if(Math.abs(x+.5-width/2)>border)labels[y*width+x]=1;
    }
    for(let layer=0;layer<2;layer++){
      const vertices=layers[layer];
      for(let row=0;row<=rows;row++)for(let col=0;col<=columns;col++){
        const u=width*col/columns,v=height*row/rows;
        const [nx,ny]=transform((u-width/2)/height,v/height,layer===1);
        const x=nx*height,y=ny*height;
        vertices.push([x,y,u,v]);half=Math.max(half,Math.abs(x));
      }
    }
    const dest=document.createElement('canvas');dest.width=2*Math.ceil(half)+4;dest.height=height;
    const ctx=dest.getContext('2d'),pixels=ctx.createImageData(dest.width,height),buf=pixels.data;
    for(const layer of layers)for(const p of layer)p[0]+=dest.width/2;
    // Sample a continuous triangular texture surface. Shared vertices prevent seams
    // when the hand overlaps the hip or the arm touches the torso in the artwork.
    function triangle(a,b,c,layer){
      const den=(b[1]-c[1])*(a[0]-c[0])+(c[0]-b[0])*(a[1]-c[1]);
      if(Math.abs(den)<.001)return;
      const left=Math.max(0,Math.floor(Math.min(a[0],b[0],c[0]))),right=Math.min(dest.width-1,Math.ceil(Math.max(a[0],b[0],c[0])));
      const top=Math.max(0,Math.floor(Math.min(a[1],b[1],c[1]))),bottom=Math.min(height-1,Math.ceil(Math.max(a[1],b[1],c[1])));
      for(let y=top;y<=bottom;y++)for(let x=left;x<=right;x++){
        const p=((b[1]-c[1])*(x+.5-c[0])+(c[0]-b[0])*(y+.5-c[1]))/den;
        const q=((c[1]-a[1])*(x+.5-c[0])+(a[0]-c[0])*(y+.5-c[1]))/den,r=1-p-q;
        if(Math.min(p,q,r)<-.00001)continue;
        const u=clamp(Math.floor(a[2]*p+b[2]*q+c[2]*r),0,width-1),v=clamp(Math.floor(a[3]*p+b[3]*q+c[3]*r),0,height-1);
        const i=4*(v*width+u),j=4*(y*dest.width+x);
        if(rgba[i+3]===0 || labels[v*width+u]!==layer)continue;
        buf[j]=rgba[i];buf[j+1]=rgba[i+1];buf[j+2]=rgba[i+2];buf[j+3]=rgba[i+3];
      }
    }
    for(let layer=0;layer<2;layer++){
      const vertices=layers[layer];
      for(let row=0;row<rows;row++)for(let col=0;col<columns;col++){
        const i=row*(columns+1)+col,a=vertices[i],b=vertices[i+1],c=vertices[i+columns+1],d=vertices[i+columns+2];
        triangle(a,b,c,layer);triangle(b,d,c,layer);
      }
    }
    ctx.putImageData(pixels,0,0);
    let radius=1;
    for(let y=0;y<height;y++)for(let x=0;x<dest.width;x++){
      if(buf[4*(y*dest.width+x)+3]>20)radius=Math.max(radius,Math.abs(x-dest.width/2));
    }
    const crop=document.createElement('canvas');crop.width=Math.ceil(radius)*2+4;crop.height=height;
    crop.getContext('2d').drawImage(dest,(crop.width-dest.width)/2,0);
    function anchors(left,right,y,onArm=false){
      return [left,right].map(x=>{const [px,py]=transform(x,y,onArm);return [crop.width/2+px*height,py*height];});
    }
    const bands={waist:anchors(-rig.waist[1],rig.waist[1],rig.waist[0]),hip:anchors(-rig.hip[1],rig.hip[1],rig.hip[0])};
    for(const [k,sign] of [['Left',1],['Right',-1]]){
      const mid=(rig.shoulder[0]+rig.elbow[0])/2*sign,y=(rig.shoulder[1]+rig.elbow[1])/2;
      bands['arm'+k]=anchors(mid-rig.upperWidth,mid+rig.upperWidth,y,true);
      const tx=rig.legCenter*sign;bands['thigh'+k]=anchors(tx-rig.thigh[1],tx+rig.thigh[1],rig.thigh[0]);
    }
    return {crop,bands};
  }
  const frontCache=new WeakMap();
  const touchBands=new WeakMap();
  function renderFront(canvas,mesh,record,source,geometryKey,tape,tone){
    let cache=frontCache.get(canvas);
    if(cache?.key!==geometryKey){
      const shape=mesh.shapes[record.sex==='M'?'M':'F'];
      cache={key:geometryKey,view:shapedPortrait(source,dimensions(record,shape))};
      frontCache.set(canvas,cache);
    }
    const view=cache.view,height=640,pad=5,scale=height/view.crop.height;
    const width=view.crop.width*scale;
    canvas.width=Math.ceil(width+2*pad);canvas.height=height+2*pad;
    const ctx=canvas.getContext('2d');ctx.imageSmoothingQuality='high';
    ctx.drawImage(view.crop,pad,pad,width,height);
    const project=ends=>ends.map(([x,y])=>[pad+x*scale,pad+y*scale]);
    const [waistLeft,waistRight]=project(view.bands.waist),[hipLeft]=project(view.bands.hip);
    applyHologram(ctx,ctx.getImageData(0,0,canvas.width,canvas.height),tone,
      (waistLeft[0]+waistRight[0])/2,waistLeft[1]+(hipLeft[1]-waistLeft[1])*.42,height);
    touchBands.set(canvas,Object.entries(view.bands).map(([key,ends])=>({key,ends:project(ends)})));
    if(tape&&view.bands[tape]&&record[tape]>0){
      const [[x1,y1],[x2,y2]]=project(view.bands[tape]);
      ctx.save();ctx.lineCap='round';ctx.lineWidth=3.5;ctx.strokeStyle='#e0ffff';ctx.shadowColor='#075979';ctx.shadowBlur=4;
      ctx.beginPath();ctx.moveTo(x1,y1);ctx.quadraticCurveTo((x1+x2)/2,(y1+y2)/2+7,x2,y2);ctx.stroke();
      ctx.fillStyle='#edffff';for(const [x,y] of [[x1,y1],[x2,y2]]){ctx.beginPath();ctx.arc(x,y,4,0,Math.PI*2);ctx.fill();}ctx.restore();
    }
  }
  // The reference hologram is a fixed illustration. Measurements never stretch it.
  let referenceArt;
  function loadReference(){
    if(!referenceArt)referenceArt=(async()=>{
      const image=new Image();
      image.src='assets/hologram-neutral-cyan-v44.webp';
      await image.decode();return image;
    })().catch(error=>{referenceArt=null;throw error;});
    return referenceArt;
  }
  const referenceBands={
    waist:[[.390,.318],[.610,.318]],hip:[[.373,.410],[.627,.410]],
    armRight:[[.270,.276],[.352,.276]],armLeft:[[.648,.276],[.730,.276]],
    thighRight:[[.382,.497],[.488,.497]],thighLeft:[[.512,.497],[.618,.497]]
  };
  function renderReference(canvas,image,record,tape,tone){
    canvas.height=720;canvas.width=Math.round(canvas.height*image.naturalWidth/image.naturalHeight);
    const ctx=canvas.getContext('2d'),w=canvas.width,h=canvas.height;
    ctx.drawImage(image,0,0,w,h);
    if(tone==='high'||tone==='very-high'){
      const x=w*.5,y=h*.386,rx=w*.17,ry=h*.105;
      ctx.save();
      ctx.translate(x,y);ctx.scale(rx,ry);
      ctx.globalCompositeOperation='screen';
      const outer=ctx.createRadialGradient(0,0,.06,0,0,1.2);
      outer.addColorStop(0,'rgba(246,36,83,.86)');outer.addColorStop(.32,'rgba(255,52,24,.64)');
      outer.addColorStop(.53,'rgba(216,66,0,.38)');outer.addColorStop(.66,'rgba(255,164,34,.93)');
      outer.addColorStop(.81,'rgba(255,142,0,.4)');outer.addColorStop(1,'rgba(255,119,0,0)');
      ctx.fillStyle=outer;ctx.fillRect(-1.2,-1.2,2.4,2.4);
      const core=ctx.createRadialGradient(0,0,0,0,0,.26);
      core.addColorStop(0,'rgba(255,238,240,1)');core.addColorStop(.28,'rgba(255,143,157,.96)');
      core.addColorStop(.7,'rgba(255,38,69,.7)');core.addColorStop(1,'rgba(255,38,69,0)');
      ctx.fillStyle=core;ctx.fillRect(-.3,-.3,.6,.6);
      ctx.restore();
    }
    const project=p=>p.map(([x,y])=>[x*w,y*h]);
    touchBands.set(canvas,Object.entries(referenceBands).map(([key,ends])=>({key,ends:project(ends)})));
    if(tape&&referenceBands[tape]&&record[tape]>0){
      const [[x1,y],[x2]]=project(referenceBands[tape]);
      ctx.save();ctx.strokeStyle='#b8fcff';ctx.fillStyle='#e7ffff';ctx.lineWidth=2;
      ctx.shadowColor='#45d8ff';ctx.shadowBlur=8;ctx.beginPath();
      ctx.moveTo(x1,y);ctx.lineTo(x2,y);ctx.stroke();
      for(const x of [x1,x2]){ctx.beginPath();ctx.arc(x,y,3,0,Math.PI*2);ctx.fill();}
      ctx.restore();
    }
  }
  window.SportBody={
    regionAt(canvas,clientX,clientY){
      const regions=touchBands.get(canvas);
      if(!regions)return null;
      // The canvas uses object-fit: contain. Exclude its letterbox margins.
      const box=canvas.getBoundingClientRect();
      const scale=Math.min(box.width/canvas.width,box.height/canvas.height);
      if(!scale)return null;
      const x=(clientX-box.left-(box.width-canvas.width*scale)/2)/scale;
      const y=(clientY-box.top-(box.height-canvas.height*scale)/2)/scale;
      let nearest=null,limit=Math.min(20/scale,canvas.height*.065);
      for(const {key,ends:[[ax,ay],[bx,by]]} of regions){
        const dx=bx-ax,dy=by-ay;
        const t=clamp(((x-ax)*dx+(y-ay)*dy)/(dx*dx+dy*dy||1),0,1);
        const distance=Math.hypot(x-ax-t*dx,y-ay-t*dy);
        if(distance<limit){nearest=key;limit=distance;}
      }
      return nearest;
    },
    async draw(canvas,record,profile=false,tape=null,tone='neutral'){
      const hasRecord=Boolean(record), measuredTape=record?.[tape]>0?tape:null;
      const key=JSON.stringify([hasRecord,profile,measuredTape,tone]);
      if(key===rendered.get(canvas))return;
      touchBands.delete(canvas);
      canvas.dataset.ready='false';
      rendered.set(canvas,key);canvas.width=420;canvas.height=440;
      if(!hasRecord)return;
      try{
        let image;
        if(!profile)try{image=await loadReference();}catch{}
        if(rendered.get(canvas)!==key)return;
        if(image)renderReference(canvas,image,record,measuredTape,tone);
        else{
          meshPromise??=loadMesh();
          const mesh=await meshPromise;
          if(rendered.get(canvas)!==key)return;
          // A matching neutral silhouette for profile, not the person's measurements.
          render(canvas,mesh,{sex:'M',height:174,weight:66},profile,tone);
        }
        canvas.dataset.mode=image?'reference':'mesh';
        canvas.dataset.visceralTone=tone;
        canvas.dataset.ready='true';
      }catch{meshPromise=null;rendered.delete(canvas);canvas.dataset.ready='false';}
    }
  };
})();
