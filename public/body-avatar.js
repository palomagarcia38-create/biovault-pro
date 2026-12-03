/* Local photo-to-illustration renderer. No photo, mask, or avatar leaves the device. */
(() => {
  const asset = new URL('assets/avatar/', document.currentScript.src);
  let model;
  let queue = Promise.resolve();
  function segmenter() {
    if (!model) model = (async () => {
      const {FilesetResolver, ImageSegmenter} = await import(new URL('vision_bundle.mjs', asset));
      const wasm = await FilesetResolver.forVisionTasks(new URL('wasm', asset).href);
      return ImageSegmenter.createFromOptions(wasm, {
        baseOptions: {modelAssetPath: new URL('selfie_segmenter.tflite', asset).href, delegate: 'CPU'},
        outputConfidenceMasks: true, outputCategoryMask: false, runningMode: 'IMAGE'
      });
    })().catch(error => { model = null; throw error; });
    return model;
  }
  function canvas(w, h) {
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    return c;
  }
  const luma = (data, i) => .2126 * data[i] + .7152 * data[i + 1] + .0722 * data[i + 2];
  const clamp = v => Math.max(0, Math.min(1, v));
  // Shadow to highlight: espresso, bronze and champagne. Paint only source pixels.
  const palette = [[35,27,29],[70,46,44],[114,70,53],[163,111,72],[210,159,109],[241,202,151],[255,232,192]];
  function illustrate(input, mask) {
    const w = input.width, h = input.height;
    let left = w, right = -1, top = h, bottom = -1, count = 0;
    const src = input.getContext('2d').getImageData(0, 0, w, h).data;
    const maskPixels = mask.getAsFloat32Array();
    const maskValue = (x,y) => {
      const mx=(x+.5)*mask.width/w-.5, my=(y+.5)*mask.height/h-.5;
      const nx=Math.max(0,Math.floor(mx)), ny=Math.max(0,Math.floor(my));
      const ex=Math.min(mask.width-1,nx+1), ey=Math.min(mask.height-1,ny+1);
      const u=clamp(mx-nx), v=clamp(my-ny);
      return (maskPixels[ny*mask.width+nx]*(1-u)+maskPixels[ny*mask.width+ex]*u)*(1-v)+
             (maskPixels[ey*mask.width+nx]*(1-u)+maskPixels[ey*mask.width+ex]*u)*v;
    };
    const alpha = new Uint8Array(w*h);
    let solid = 0;
    for(let y=0;y<h;y++) for(let x=0;x<w;x++) {
      const p = maskValue(x,y);
      if (p>.75) solid++;
      if(p<.52) continue;
      alpha[y*w+x] = Math.round(255*clamp((p-.52)/.33));
      left=Math.min(left,x);right=Math.max(right,x);top=Math.min(top,y);bottom=Math.max(bottom,y);
      count++;
    }
    if (solid < w*h*.035 || count > w*h*.95 || right-left < 20 || bottom-top < 40) throw new Error('AVATAR_SUBJECT');
    const layer = canvas(w,h), ctx = layer.getContext('2d'), painted = ctx.createImageData(w,h);
    for(let y=0;y<h;y++) for(let x=0;x<w;x++) {
      const px=y*w+x,a=alpha[px];
      if(!a) continue;
      const i=px*4, lum=luma(src,i);
      const side=x+1<w && alpha[px+1]>200 ? luma(src,i+4) : lum;
      const down=y+1<h && alpha[px+w]>200 ? luma(src,i+w*4) : lum;
      const edges=1-.34*clamp((Math.abs(side-lum)+Math.abs(down-lum)-16)/55);
      const tone=Math.round(Math.pow((2*lum+side+down)/1020,.85)*18)/18*(palette.length-1);
      const step=Math.min(palette.length-2,Math.floor(tone)), t=tone-step;
      for(let c=0;c<3;c++) painted.data[i+c]=(palette[step][c]*(1-t)+palette[step+1][c]*t)*edges;
      painted.data[i+3]=a;
    }
    ctx.putImageData(painted,0,0);
    const pad=Math.round(Math.max(right-left,bottom-top)*.065)+3;
    const out=canvas(right-left+1+2*pad,bottom-top+1+2*pad);
    const result=out.getContext('2d');
    result.shadowColor='#f6c78190';
    result.shadowBlur=Math.max(2, Math.round(pad*.22));
    result.drawImage(layer,pad-left,pad-top);
    return out;
  }
  async function render(photo) {
    const url = URL.createObjectURL(photo);
    try {
      const img = new Image();
      img.src = url;
      await img.decode();
      const scale = Math.min(1,720 / Math.max(img.naturalWidth,img.naturalHeight));
      const input=canvas(Math.max(1,Math.round(img.naturalWidth*scale)),Math.max(1,Math.round(img.naturalHeight*scale)));
      input.getContext('2d',{willReadFrequently:true}).drawImage(img,0,0,input.width,input.height);
      const tool = await segmenter();
      let out;
      tool.segment(input, result => {
        const masks=result.confidenceMasks;
        const labels=tool.getLabels();
        const person=labels.findIndex(label=>/person|foreground/i.test(label));
        const mask=masks?.[person>=0?person:masks.length-1];
        if (!mask) throw new Error('AVATAR_SUBJECT');
        out=illustrate(input,mask);
      });
      if (!out) throw new Error('AVATAR_SUBJECT');
      return await new Promise((resolve,reject)=>out.toBlob(blob=>blob?resolve(blob):reject(new Error()), 'image/webp',.94));
    } finally { URL.revokeObjectURL(url); }
  }
  window.BodyAvatar = {create(photo) {
    const work=queue.then(()=>render(photo));
    queue=work.catch(()=>{});
    return work;
  }};
})();
