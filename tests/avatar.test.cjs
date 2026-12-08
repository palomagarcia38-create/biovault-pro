const {chromium}=require('playwright');
const http=require('node:http'),fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const root=path.resolve('public');
const fixture=path.join(root,'assets/photo-posture-f.webp');
const mime={html:'text/html',js:'application/javascript',mjs:'application/javascript',wasm:'application/wasm',webp:'image/webp',css:'text/css',json:'application/json'};
(async()=>{
 const server=http.createServer((req,res)=>{
   const url=new URL(req.url,'http://localhost'), file=path.resolve(root,'.'+url.pathname+(url.pathname==='/'?'index.html':''));
   try{if(!file.startsWith(root+'/'))throw Error();res.setHeader('Content-Type',mime[path.extname(file).slice(1)]||'application/octet-stream');res.end(fs.readFileSync(file));}
   catch{res.writeHead(404).end();}
 });
 let browser;
 try{
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  const origin='http://127.0.0.1:'+server.address().port+'/';
  browser=await chromium.launch({executablePath:process.env.BIOVAULT_CHROMIUM_PATH||(fs.existsSync('/usr/bin/chromium')?'/usr/bin/chromium':undefined),args:['--no-sandbox','--use-gl=angle','--use-angle=swiftshader']});
  const page=await browser.newPage({viewport:{width:393,height:852}});
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  page.setDefaultTimeout(12000);
  const avatarResources=[];const bodyPhotos=[];page.on('request',r=>{if(/sport-(female|male)\.webp/.test(r.url()))bodyPhotos.push(r.url());});page.on('request',r=>{if(/\/assets\/avatar\/|\/(body-avatar|body-photos|avatar-map)\.js/.test(r.url()))avatarResources.push(r.url());});
  await page.route('**/*',route=>{
   if(route.request().url().startsWith(origin))return route.continue();
   return route.abort();
  });
  await page.goto(origin);
  const local=()=>page.getByRole('button',{name:'Continuar somente neste aparelho'}).click();
  await local();
  async function weighing(values){
    await page.locator('#homeAddWeighing').click();
    await page.locator('#bioCheckIn [data-bio=skip]').click();
    await page.locator('#bioCheckIn [data-bio=advanced]').click();
    const tape=page.locator('#weighingTapeSection');
    await page.locator('#weighingProfileDetails').evaluate(d=>{d.open=true});
    if('mVisc' in values)await page.locator('#weighingExtraDetails').evaluate(d=>{d.open=true});
    assert(await tape.isVisible());
    for(const [id,value] of Object.entries({mPersonName:'Pessoa de teste',mAge:'28',mHeight:'165',mWeight:'92',...values}))await page.locator('#'+id).fill(value);
    await page.locator('#mSex').selectOption('F');
    await page.locator('#btnSaveWeighing').click();
    const later=page.getByRole('button',{name:'Definir mais tarde',exact:true});
    if(await later.isVisible())await later.click();
    await page.locator('#newWeighingModal').waitFor({state:'hidden'});
  }
  await weighing({mDate:'2026-11-01',mWaist:'108',mHip:'117',mArmLeft:'34',mArmRight:'36',mThighLeft:'60',mThighRight:'64'});
  await weighing({mDate:'2026-11-15',mWaist:'110',mHip:'119',mArmLeft:'33',mArmRight:'40',mThighLeft:'60',mVisc:'16'});
  const go=()=>page.locator('#bottomNav').getByText('Corpo',{exact:true}).click();
  // Início uses the actual source order, including at narrow Android widths.
  await page.locator('#bottomNav [data-app-nav="home"]').click();
  await page.waitForFunction(()=>window.scrollY<2);
  const checkHomeOrder=async()=>{
    for(const id of ['homeSummary','biometricGrid','subView-alerts'])
      assert(await page.locator('#'+id).isVisible(),id+' should remain visible');
    const positions=await page.evaluate(()=>['homeSummary','biometricGrid','inspectionDock','subView-alerts','referenceTools'].map(id=>document.getElementById(id).getBoundingClientRect().top+window.scrollY));
    assert(positions[0]<240,'home summary should start in the first viewport');
    assert(positions.every((y,i)=>!i||y>positions[i-1]),'summary, body, alerts, then profile tools');
  };
  await checkHomeOrder();
  await page.setViewportSize({width:360,height:800});
  await checkHomeOrder();
  await page.setViewportSize({width:393,height:852});
  assert(!(await page.locator('#sportCanvas').isVisible()));
  await go();
  const body=page.locator('#sportAnalysisBody');
  await page.locator('#sportAnalysisBody[data-ready="true"][data-mode="reference"]').waitFor({timeout:30000});
  const assertSingle = async (canvas) => {
    const info=await canvas.evaluate(c=>{const d=c.getContext('2d').getImageData(0,0,c.width,c.height);
      let lo=c.width,hi=0;
      for(let y=0;y<c.height;y++)for(let x=0;x<c.width;x++)if(d.data[(y*c.width+x)*4+3]>32){lo=Math.min(lo,x);hi=Math.max(hi,x);}
      return {width:c.width,height:c.height,center:(lo+hi)/2,span:hi-lo};});
    assert(info.span>30);
    assert(Math.abs(info.center-info.width/2)<info.width*.13);
    assert(info.width/info.height<=.67);
  };
  await assertSingle(body);
  assert(await page.locator('#sportAnalysis').getAttribute('open')!==null);
  assert.equal(await page.locator('#leftCardsColumn [data-metric]').count(),4);
  assert.equal(await page.locator('#rightCardsColumn [data-metric]').count(),4);
  const layout=await page.evaluate(()=>{
    const box=id=>document.getElementById(id).getBoundingClientRect();
    const a=box('leftCardsColumn'),b=box('holoStage'),c=box('rightCardsColumn');
    return {sides:Math.abs(a.top-c.top)<2&&a.right<=b.left+2&&c.left>=b.right-2,below:box('inspectionDock').top>=box('biometricGrid').bottom};
  });
  assert(layout.sides&&layout.below);
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
  assert.equal(await body.getAttribute('data-visceral-tone'),'very-high');
  assert.equal(await page.locator('#sportCanvas').getAttribute('data-visceral-tone'),'very-high');
  const colors=await page.evaluate(async()=>{
    const fixed={sex:'F',height:165,weight:92,waist:110,hip:119};
    const counts=[];
    for(const tone of ['neutral','very-high']){
      const c=document.createElement('canvas');
      await SportBody.draw(c,fixed,false,null,tone);
      const color=c.getContext('2d').getImageData(0,0,c.width,c.height).data;
      let blue=0,warm=0;
      for(let i=0;i<color.length;i+=4){
        const [r,g,b,a]=[color[i],color[i+1],color[i+2],color[i+3]];
        if(a>180&&b>r+30)blue++;
        if(a>180&&r>b+40&&r>g+8)warm++;
      }
      counts.push({blue,warm});
    }
    return counts;
  });
  assert(colors.every(i=>i.blue>10000));
  assert(colors[0].warm<100);
  assert(colors[1].warm>100);
  const isFixed=await page.evaluate(async()=>{
    const c=document.createElement('canvas'), base={sex:'M',height:175,weight:68,waist:79,hip:94};
    await SportBody.draw(c,base);const first=c.toDataURL();
    await SportBody.draw(c,{...base,sex:'F',height:152,weight:140,waist:163,hip:174,armLeft:50,thighRight:80});
    return first===c.toDataURL();
  });
  assert(isFixed);

  assert.equal(await page.locator('#analysisPhoto,#avatarStyleEditor,#homePhoto').count(),0);
  assert(await page.locator('#biometricLinks').isVisible());
  const read=await page.evaluate(()=>localStorage.getItem('biovault_local_readings'));
  const tape=page.locator('#holoTapePanel');
  await tape.waitFor();
  assert.match(await tape.locator('[data-holo-measure="armRight"]').textContent(),/40 cm\+4 cm vs. 01\/11\/2026/);
  assert.match(await tape.locator('[data-holo-measure="armLeft"]').textContent(),/33 cm−1 cm/);
  assert.equal(await tape.locator('[data-holo-measure="thighRight"] b').textContent(),'64 cm');
  assert.equal(await tape.locator('[data-holo-measure="thighRight"] small').textContent(),'01/11/2026');
  const bare=await body.evaluate(e=>e.toDataURL());
  await tape.locator('[data-holo-measure="armRight"]').click();
  await page.waitForFunction(s=>document.querySelector('#sportAnalysisBody').dataset.ready==='true'&&document.querySelector('#sportAnalysisBody').toDataURL()!==s,bare);
  assert.match(await tape.locator('#holoTapeDetail').textContent(),/Braço direito: 40 cm. Anterior: 36 cm/);
  await tape.locator('[data-holo-measure="thighRight"]').click();
  assert.equal(await tape.locator('#holoTapeDetail').textContent(),'Coxa direita: 64 cm.');
  await page.locator('#holoViewToggle').click();
  await page.locator('#sportAnalysisBody[data-ready="true"][data-mode="mesh"]').waitFor();
  await tape.locator('[data-holo-measure="waist"]').click();
  await page.locator('#sportAnalysisBody[data-ready="true"][data-mode="reference"]').waitFor();
  assert.equal(await page.evaluate(()=>localStorage.getItem('biovault_local_readings')),read);
  await tape.getByRole('button',{name:'Preencher medidas'}).click();
  assert.equal(await page.locator('#mArmRight').inputValue(),'40');
  assert.equal(await page.locator('#mThighRight').inputValue(),'');
  await page.keyboard.press('Escape');
  fs.mkdirSync('build',{recursive:true});
  await page.evaluate(()=>window.scrollTo({top:0,behavior:'instant'}));
  await page.screenshot({path:'build/reference-dashboard.png'});
  assert.deepEqual(errors,[]);
  assert.deepEqual(avatarResources,[]);
  assert.deepEqual(bodyPhotos,[]);
  console.log('The single anatomical hologram rendered offline in Home and Body; no person art was loaded. Reference layout, profile, cyan color, data-driven amber glow, region highlights and history verified.');
 }finally{await browser?.close();await new Promise(resolve=>server.close(resolve));}
})().catch(error=>{console.error(error);process.exitCode=1;});
