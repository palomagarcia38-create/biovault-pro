/* Local appearance sampling; stores no biometric template or photo pixels. */
(() => {
  const assets=new URL('assets/avatar/',document.currentScript.src);
  let detector;
  async function getModel() {
    return detector ||= (async()=>{
      const {FilesetResolver,FaceDetector}=await import(new URL('vision_bundle.mjs',assets));
      return FaceDetector.createFromOptions(await FilesetResolver.forVisionTasks(new URL('wasm',assets).href),{
        baseOptions:{modelAssetPath:new URL('blaze_face_short_range.tflite',assets).href,delegate:'CPU'},runningMode:'IMAGE',minDetectionConfidence:.58
      });
    })().catch(error=>{detector=null;throw error;});
  }
  const rgb=h=>[1,3,5].map(i=>parseInt(h.slice(i,i+2),16));
  const nearest=(color,choices)=>choices.map(hex=>rgb(hex).reduce((d,v,i)=>d+(v-color[i])**2,0)).reduce((idx,d,i,a)=>d<a[idx]?i:idx,0);
  const lum=c=>c[0]*.2126+c[1]*.7152+c[2]*.0722;
  function sample(ctx,x,y,r,prior) {
    const x0=Math.max(0,Math.floor(x-r)),y0=Math.max(0,Math.floor(y-r));
    const w=Math.min(ctx.canvas.width-x0,Math.ceil(r*2+1)),h=Math.min(ctx.canvas.height-y0,Math.ceil(r*2+1));
    if(w<2||h<2)return prior;
    const pixels=ctx.getImageData(x0,y0,w,h).data,a=[];
    for(let i=0;i<pixels.length;i+=4)if(pixels[i+3]>220)a.push([pixels[i],pixels[i+1],pixels[i+2]]);
    if(!a.length)return prior;
    a.sort((x,y)=>lum(x)-lum(y));
    return a[Math.floor(a.length*.43)];
  }
  let queue=Promise.resolve();
  async function traits(photo) {
    const url=URL.createObjectURL(photo);
    try {
      const image=new Image();image.src=url;await image.decode();
      const scale=Math.min(1,1000/Math.max(image.naturalWidth,image.naturalHeight));
      const c=document.createElement('canvas');c.width=Math.max(1,Math.round(image.naturalWidth*scale));c.height=Math.max(1,Math.round(image.naturalHeight*scale));
      let source=c,ctx=c.getContext('2d',{willReadFrequently:true});
      ctx.drawImage(image,0,0,c.width,c.height);
      const tool=await getModel();
      let faces=tool.detect(c).detections;
      if(!faces.length){
        // A full-body photo can make a face too small even in a sharp image.
        // Retry on upper central crops; the person's pixels still never leave the device.
        for(const [fx,fy,fw,fh] of [[.25,.02,.50,.43],[.20,.18,.60,.52]]){
          source=document.createElement('canvas');
          source.width=Math.round(c.width*fw);source.height=Math.round(c.height*fh);
          ctx=source.getContext('2d',{willReadFrequently:true});
          ctx.drawImage(c,c.width*fx,c.height*fy,c.width*fw,c.height*fh,0,0,source.width,source.height);
          faces=tool.detect(source).detections;if(faces.length)break;
        }
      }
      if(faces.length>1)throw new Error('AVATAR_MULTI');
      const face=faces[0],b=face?.boundingBox;
      if(!b||Math.min(b.width,b.height)<24)throw new Error('AVATAR_FACE');
      const x=b.originX,y=b.originY,w=b.width,h=b.height;
      const dots=face.keypoints||[];
      const nose=dots[2], eye1=dots[0],eye2=dots[1],mouth=dots[3];
      const center=nose?nose.x*source.width:x+w*.5;
      const eyeY=eye1&&eye2?(eye1.y+eye2.y)*source.height/2:y+h*.43;
      const cheekY=mouth?eyeY+(mouth.y*source.height-eyeY)*.66:y+h*.64;
      const cheeks=[sample(ctx,center-w*.19,cheekY,w*.035,[219,164,134]),sample(ctx,center+w*.19,cheekY,w*.035,[219,164,134])];
      // Median luminance from the brighter cheek avoids a dark cast shadow.
      const skin=cheeks.sort((a,b)=>lum(b)-lum(a))[0];
      const hairSamples=[-.16,-.09,-.02,.04].map(d=>sample(ctx,center,y+h*d,w*.055,skin));
      const candidates=hairSamples.filter(color=>lum(color)<lum(skin)-12).sort((a,b)=>lum(a)-lum(b));
      const hair=candidates[0]||hairSamples[1];
      const eyeGap=eye1&&eye2?Math.hypot((eye1.x-eye2.x)*source.width,(eye1.y-eye2.y)*source.height)/w:.45;
      return window.AvatarMap.style({
        skin:nearest(skin,window.AvatarMap.shades.skin),
        hair:lum(hair)>lum(skin)+15?0:nearest(hair,window.AvatarMap.shades.hair),
        face:w/h*.73,eyes:eyeGap,cut:'curto',glasses:false
      });
    } finally {URL.revokeObjectURL(url);}
  }
  window.BodyAvatar={traits(photo) {
    const work=queue.then(()=>traits(photo));
    queue=work.catch(()=>{});
    return work;
  }};
})();
