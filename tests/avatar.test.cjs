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
  let externalAvatarRequests=0, generating=false;
  await page.route('**/*',route=>{
   if(route.request().url().startsWith(origin))return route.continue();
   if(generating)externalAvatarRequests++;
   return route.abort();
  });
  await page.goto(origin);
  const local=()=>page.getByRole('button',{name:'Continuar somente neste aparelho'}).click();
  await local();
  async function weighing(values){
    await page.locator('#homeAddWeighing').click();
    const tape=page.locator('#weighingTapeSection');
    await page.locator('#weighingProfileDetails').evaluate(d=>{d.open=true});
    assert(await tape.isVisible());
    for(const [id,value] of Object.entries({mPersonName:'Pessoa de teste',mAge:'28',mHeight:'165',mWeight:'92',...values}))await page.locator('#'+id).fill(value);
    await page.locator('#mSex').selectOption('F');
    await page.locator('#btnSaveWeighing').click();
    const later=page.getByRole('button',{name:'Definir mais tarde',exact:true});
    if(await later.isVisible())await later.click();
    await page.locator('#newWeighingModal').waitFor({state:'hidden'});
  }
  await weighing({mDate:'2026-11-01',mWaist:'108',mHip:'117',mArmLeft:'34',mArmRight:'36',mThighLeft:'60',mThighRight:'64'});
  const go=()=>page.locator('#bottomNav').getByText('Corpo',{exact:true}).click();
  await go();await page.locator('#analysisPhoto').waitFor();
  const before=await page.locator('#analysisPhoto [data-map-arrow="armRight"] .avatar-pin').getAttribute('cx');
  await weighing({mDate:'2026-11-15',mWaist:'110',mHip:'119',mArmLeft:'33',mArmRight:'40',mThighLeft:'60'});
  await go();
  const map=page.locator('#analysisPhoto');
  await map.getByText('5 de 6 medidas').waitFor();
  assert.equal(await map.locator('[data-map-arrow]').count(),5);
  assert.equal(await map.locator('[data-map-arrow="thighRight"]').count(),0);
  assert.equal(await map.locator('img').count(),0);
  assert(!(await page.locator('#biometricLinks').isVisible()));
  assert.match(await map.locator('[data-map-row="armRight"]').textContent(),/40 cm\+4 cm vs. 01\/11\/2026/);
  assert.match(await map.locator('[data-map-row="armLeft"]').textContent(),/33 cm−1 cm/);
  assert.match(await map.locator('[data-map-row="thighRight"]').textContent(),/Não medida/);
  await map.locator('[data-map-row="thighRight"]').click();
  assert.match(await map.locator('[data-map-detail]').textContent(),/não medida/);
  const arm=map.locator('[data-map-arrow="armRight"]');
  assert(Number(await arm.locator('.avatar-pin').getAttribute('cx'))<180);
  assert(Number(await map.locator('[data-map-arrow="armLeft"] .avatar-pin').getAttribute('cx'))>180);
  assert.notEqual(await arm.locator('.avatar-pin').getAttribute('cx'),before);
  await arm.focus();await page.keyboard.press('Enter');
  assert.match(await map.locator('[data-map-detail]').textContent(),/Aumentou 4 cm/);
  assert(await map.getByRole('button',{name:'Cintura/quadril acima do corte usado no app'}).isVisible());
  // Preserve the previous photo format and convert it through the local face detector.
  await page.evaluate(async()=>{
    const image=await fetch('assets/photo-posture-f.webp').then(r=>r.blob());
    const key=JSON.stringify(['biovault_local_readings',JSON.parse(localStorage.getItem('biovault_local_readings')).at(-1).id]);
    const req=indexedDB.open('bioshape-reading-photos',1);
    const db=await new Promise((resolve,reject)=>{req.onsuccess=()=>resolve(req.result);req.onerror=reject;});
    await new Promise((resolve,reject)=>{const tx=db.transaction('photos','readwrite');tx.objectStore('photos').put({photo:image,avatar:image},key);tx.oncomplete=resolve;tx.onerror=reject;});db.close();
  });
  await page.reload();await local();await go();
  generating=true;
  await map.getByRole('button',{name:'Usar foto salva'}).click();
  const edit=page.locator('#avatarStyleEditor');
  await edit.waitFor({timeout:30000});
  console.log('Face detector: '+await edit.locator('[data-avatar-editor-status]').textContent());
  await edit.getByText('Confira os traços sugeridos.',{exact:false}).waitFor({timeout:5000});
  await edit.locator('[name=avatarCut]').selectOption('preso');
  await edit.getByRole('checkbox',{name:'Com óculos'}).check();
  await edit.getByRole('button',{name:'Salvar meu avatar'}).click();
  await map.getByText('Meu avatar de corpo inteiro').waitFor();
  generating=false;
  assert.equal(externalAvatarRequests,0);
  assert.equal(await map.locator('img').count(),0);
  await page.reload();await local();await go();
  await map.getByText('Meu avatar de corpo inteiro').waitFor();
  await map.getByRole('button',{name:'Personalizar'}).click();
  assert(await edit.getByRole('checkbox',{name:'Com óculos'}).isChecked());
  assert.equal(await edit.locator('[name=avatarCut]').inputValue(),'preso');
  await edit.getByRole('button',{name:'Cancelar personalização'}).click();
  fs.mkdirSync('build',{recursive:true});
  await map.screenshot({path:'build/full-avatar-map.png'});
  for(const width of [360,393,768]){
    await page.setViewportSize({width,height:852});
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
  }
  assert.deepEqual(errors,[]);
  console.log('Avatar: standalone full body, photo traits offline, legacy preservation, correct region anchors, deltas, absent values and controls verified.');
 }finally{await browser?.close();await new Promise(resolve=>server.close(resolve));}
})().catch(error=>{console.error(error);process.exitCode=1;});
