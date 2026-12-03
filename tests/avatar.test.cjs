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
  let externalAvatarRequests=0, generating=false;
  await page.route('**/*',route=>{
   if(route.request().url().startsWith(origin))return route.continue();
   if(generating)externalAvatarRequests++;
   return route.abort();
  });
  await page.goto(origin);
  const local=()=>page.getByRole('button',{name:'Continuar somente neste aparelho'}).click();
  await local();
  await page.locator('#homeAddWeighing').click();
  for(const [id,value] of Object.entries({mPersonName:'Pessoa de teste',mAge:'28',mHeight:'165',mWeight:'65'}))await page.locator('#'+id).fill(value);
  await page.locator('#mSex').selectOption('F');
  await page.locator('#btnSaveWeighing').click();
  await page.getByRole('button',{name:'Definir mais tarde',exact:true}).click();
  const home=page.locator('#homePhoto');
  await home.getByRole('button',{name:'Criar com minha foto'}).waitFor();
  assert.equal(await home.locator('img').getAttribute('src'),null);
  // Simulate an existing v5.3.8 IndexedDB entry (a bare Blob).
  await page.evaluate(async()=>{
   const photo=await fetch('assets/photo-posture-f.webp').then(r=>r.blob());
   const key=JSON.stringify(['biovault_local_readings',JSON.parse(localStorage.getItem('biovault_local_readings'))[0].id]);
   const request=indexedDB.open('bioshape-reading-photos',1);
   const db=await new Promise((resolve,reject)=>{request.onsuccess=()=>resolve(request.result);request.onerror=reject;});
   await new Promise((resolve,reject)=>{const tx=db.transaction('photos','readwrite');tx.objectStore('photos').put(photo,key);tx.oncomplete=resolve;tx.onerror=reject;});
   db.close();
  });
  await page.reload();await local();
  await home.getByRole('button',{name:'Criar com foto salva'}).waitFor();
  generating=true;await home.getByRole('button',{name:'Criar com foto salva'}).click();
  await home.locator('[data-photo-caption]').filter({hasText:'Avatar desta pesagem'}).waitFor({timeout:30000});
  generating=false;
  assert.equal(externalAvatarRequests,0);
  const png=await home.locator('img').evaluate(async im=>{
   await im.decode();const c=document.createElement('canvas');c.width=im.naturalWidth;c.height=im.naturalHeight;
   const cx=c.getContext('2d');cx.drawImage(im,0,0);return {alpha:cx.getImageData(0,0,1,1).data[3],url:c.toDataURL()};
  });
  assert.equal(png.alpha,0);
  fs.mkdirSync('build',{recursive:true});fs.writeFileSync('build/demo-avatar.png',Buffer.from(png.url.split(',')[1],'base64'));
  await home.getByRole('button',{name:'Ver original'}).click();
  await page.locator('#photoViewer').getByText('Foto original · neste aparelho').waitFor();
  assert.notEqual(await page.locator('#photoViewer img').getAttribute('src'),await home.locator('img').getAttribute('src'));
  await page.locator('#photoViewer button').click();
  await page.reload();await local();
  await home.locator('[data-photo-caption]').filter({hasText:'Avatar desta pesagem'}).waitFor();
  await page.locator('#bottomNav [data-app-nav="hologram"], #bottomNav [data-app-nav="body"]').first().count().then(async n=>{
   if(n)await page.locator('#bottomNav [data-app-nav="hologram"], #bottomNav [data-app-nav="body"]').first().click();
   else await page.locator('#bottomNav').getByText('Corpo',{exact:true}).click();
  });
  await page.locator('#analysisPhoto [data-photo-caption]').filter({hasText:'Avatar desta pesagem'}).waitFor();
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
  await page.screenshot({path:'build/body-avatar-mobile.png',fullPage:true});
  await page.locator('#analysisPhoto input').setInputFiles(fixture);
  await page.waitForFunction(()=>document.querySelector('#analysisPhoto').getAttribute('aria-busy')==='false');
  await page.locator('#analysisPhoto [data-photo-caption]').filter({hasText:'Avatar desta pesagem'}).waitFor();
  page.once('dialog',d=>d.accept());
  await page.locator('#analysisPhoto [data-photo-remove]').click();
  await page.locator('#analysisPhoto [data-photo-caption]').filter({hasText:'Seu avatar corporal'}).waitFor();
  assert.deepEqual(errors,[]);
  console.log('Avatar: offline, crop transparency, legacy photo conversion, separate original, persistence, replace and remove passed.');
 }finally{await browser?.close();await new Promise(resolve=>server.close(resolve));}
})().catch(error=>{console.error(error);process.exitCode=1;});
