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
  function fit(mesh,record) {
    const {refs,xyz,arms}=mesh.shapes[record.sex==='M'?'M':'F'];
    const height=Number(record.height), mass=Math.sqrt(record.weight/(22*(height/100)**2));
    const bulk=clamp(mass,.65,1.8);
    const scaleFor=(key,ref)=>record[key]>0 ? record[key]/(height*refs[ref*3]) : bulk;
    const waist=scaleFor('waist',0), hip=scaleFor('hip',1);
    const arm=[scaleFor('armRight',2),scaleFor('armLeft',2)];
    const thigh=[scaleFor('thighRight',3),scaleFor('thighLeft',3)];
    const positions=new Float32Array(xyz.length);
    const trunk=[[0,1],[.43,hip],[.54,hip],[.63,waist],[.74,bulk],[.80,blend(1,bulk,.58)],[.855,1]];
    for(let i=0;i<mesh.count;i++){
      const j=i*3, x=xyz[j]/24000,y=xyz[j+1]/24000,z=xyz[j+2]/24000;
      const side=x<0?-1:1, k=x<0?0:1, limb=arms[i]/255;
      const width=interpolate(y,trunk), center=interpolate(y,[[.54,refs[5]],[.63,refs[2]]]);
      let nx=x*width,nz=center+(z-center)*width;
      if(y<.53){
        const t=clamp((.53-y)/.055,0,1), size=interpolate(y,[[0,1],[.07,1],[.24,blend(1,bulk,.50)],[.42,thigh[k]],[.49,thigh[k]]]);
        const cx=refs[10]*side,cz=refs[11];
        nx=blend(nx,cx*hip+(x-cx)*size,t); nz=blend(nz,cz+(z-cz)*size,t);
      }
      if(limb>0){
        const size=interpolate(y,[[.48,1],[.59,blend(1,arm[k],.35)],[.735,arm[k]],[.81,blend(1,arm[k],.35)]]);
        const cx=side*(refs[7]+(.735-y)*.16),cz=refs[8];
        const room=Math.max(0,Math.max(bulk,waist,hip)-1)*.10;
        nx=blend(nx,cx+(x-cx)*size+side*room*clamp((.83-y)/.10,0,1),limb);
        nz=blend(nz,cz+(z-cz)*size,limb);
      }
      positions[j]=nx;positions[j+1]=y;positions[j+2]=nz;
    }
    return {positions,xyz,arms};
  }
  function render(canvas,mesh,record,profile){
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
    function view(angle,centerX,scale,top,ghost){
      const co=Math.cos(angle),si=Math.sin(angle),screen=new Float32Array(positions.length),lights=new Float32Array(mesh.count);
      for(let i=0;i<mesh.count;i++){
        const j=i*3,x=positions[j],y=positions[j+1],z=positions[j+2];
        screen[j]=centerX+(x*co+z*si)*scale;screen[j+1]=top+(1-y)*scale;
        screen[j+2]=z*co-x*si;
        const n=Math.hypot(normals[j],normals[j+1],normals[j+2])||1;
        const nx=(normals[j]*co+normals[j+2]*si)/n,ny=normals[j+1]/n,nz=(normals[j+2]*co-normals[j]*si)/n;
        lights[i]=.41+.62*Math.max(0,-.52*nx+.38*ny+.76*nz)+.24*Math.max(0,.86*nx+.18*ny-.35*nz)+.14*(1-Math.abs(nz))**3;
      }
      const hairTone=ghost?[79,67,49]:[67,47,35], goldTone=[196,158,88];
      const fabric=ghost?[94,85,68]:[59,58,57], skin=ghost?[207,177,124]:[225,185,149];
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
            const index=sy*width+sx, d=u*screen[a+2]+v*screen[b+2]+w*screen[c+2]+(ghost?0:2);
            if(d<=depth[index])continue;
            depth[index]=d;
            const light=u*lights[ia]+v*lights[ib]+w*lights[ic], n=index*4;
            const y=(u*xyz[a+1]+v*xyz[b+1]+w*xyz[c+1])/24000;
            const x=Math.abs((u*xyz[a]+v*xyz[b]+w*xyz[c])/24000);
            const z=(u*xyz[a+2]+v*xyz[b+2]+w*xyz[c+2])/24000;
            const limb=(u*arms[ia]+v*arms[ib]+w*arms[ic])/255;
            const neckline=.788+.045*Math.min(1,(x/.048)**2);
            const jersey=limb<.55 && y>.665 && y<neckline;
            const shorts=y>.377 && y<.597 && limb<.5;
            const trim=(shorts && (y>.588 || y<.380)) || (jersey && (y<.672 || y>neckline-.003));
            const hairline=.948+.014*Math.min(1,z/.070)-.010*Math.min(1,x/.050);
            const hair=y>hairline || (y>.897 && z<.008+(y-.90)*.60);
            // Right-hand view is an anatomical-style illustration, not a regional tissue measurement.
            const tissue=limb>.5||y<.49?[175,103,88]:y>.55&&y<.73?[215,164,76]:[168,98,82];
            const colors=ghost?(hair?[124,121,115]:y>.885?[183,174,160]:tissue):hair?hairTone:trim?goldTone:(shorts||jersey)?fabric:skin;
            for(let h=0;h<3;h++)pixels.data[n+h]=colors[h]*light;
            pixels.data[n+3]=ghost?226:255;
          }
        }
      }
    }
    let span=.17;for(let i=0;i<positions.length;i+=3)span=Math.max(span,Math.abs(positions[i]));
    const scale=Math.min(height*.95,width*.235/span);
    const top=(height-scale)*.55;
    view(profile?1.42:-.04,width*.75,scale,top,true);
    view(profile?1.42:-.04,width*.25,scale,top,false);
    ctx.putImageData(pixels,0,0);
  }
  window.SportBody={
    async draw(canvas,record,profile=false){
      const key=record?JSON.stringify([profile,...['sex','height','weight','waist','hip','armLeft','armRight','thighLeft','thighRight'].map(k=>record[k])]):'';
      if(key===rendered.get(canvas))return;
      rendered.set(canvas,key);canvas.width=420;canvas.height=440;
      if(!record?.height||!record?.weight){canvas.dataset.ready='false';return;}
      try{
        meshPromise??=loadMesh();
        const mesh=await meshPromise;
        if(rendered.get(canvas)!==key)return;
        render(canvas,mesh,record,profile);canvas.dataset.ready='true';
      }catch{meshPromise=null;rendered.delete(canvas);canvas.dataset.ready='false';}
    }
  };
})();
