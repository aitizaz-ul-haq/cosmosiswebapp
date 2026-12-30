// Actual document reader browser checks with invented, fully intercepted APIs.
// Start an isolated localhost copy with the dummy secret below; never use port3000.
// NODE_PATH=/tmp/cosmosis-logo-tools/node_modules BASE=http://127.0.0.1:3118 node scripts/check-document-viewer-browser.cjs
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const jwt = require('jsonwebtoken');
const { chromium } = require('playwright-core');
const BASE = process.env.BASE || 'http://127.0.0.1:3118';
const parsed = new URL(BASE);
assert(['localhost','127.0.0.1','[::1]'].includes(parsed.hostname) && parsed.port && parsed.port !== '3000', 'Use an isolated localhost copy on a different port.');
const OUT = process.env.OUT || '/tmp/cosmosis-document-viewer-checks';
const SECRET = process.env.BROWSER_FIXTURE_JWT_SECRET || 'isolated-completion-fixture-secret-20261221';
const baseline = process.env.BASELINE === '1';
const only = process.env.ONLY;
const oid = number => number.toString(16).padStart(24,'0');
const PDF = fs.readFileSync(path.resolve('artifacts/onboarding-redesign/Filled-Onboarding-Form-Sample.pdf'));
const PNG = fs.readFileSync(path.resolve('public/images/login_logo.png'));
fs.mkdirSync(OUT,{recursive:true});
const measurements=[], results=[];
async function check(name, run) { await run();results.push({name,pass:true});console.log('PASS',name); }
const viewer = page => page.locator('.submitted-documents-viewer-overlay .mk-card');
const readerItems = page => viewer(page).locator('[data-document-reader-id]');
const readerDetail = page => viewer(page).locator('.submitted-documents-reader-detail');
const readerSearch = page => viewer(page).locator('.submitted-documents-reader-sidebar input[type="search"]');

async function fixture(browser, role, viewport, theme='light', extraDocuments=0) {
  const actor = { id:oid(role==='client'?4:role==='rm'?5:6), role, companyId:oid(1), companyName:'Invented Fixture Company', username:`fixture.${role}`, fullName:`Fixture ${role}`, isActive:true,
    preferences:{language:'en',theme,headingSize:'default',textSize:'default'} };
  const docs=[
    {id:`${oid(3)}:document:filled`,name:'Filled Onboarding Form.pdf',kind:'filled_onboarding_form',mimeType:'application/pdf',previewType:'pdf',sizeBytes:PDF.length,uploadedAt:'2026-12-18T09:05:47.000Z',url:`/api/client-onboarding/pdf?profileId=${oid(3)}`},
    {id:`${oid(3)}:document:pdf`,name:'Fixture identity.pdf',mimeType:'application/pdf',previewType:'pdf',sizeBytes:PDF.length,uploadedAt:'2026-12-18T09:05:47.000Z',url:`/api/client-documents/file/${oid(44)}`},
    {id:`${oid(3)}:document:image`,name:'Fixture image.png',mimeType:'image/png',previewType:'image',sizeBytes:PNG.length,uploadedAt:'2026-12-18T09:05:47.000Z',url:`/api/client-documents/file/${oid(45)}`},
    {id:`${oid(3)}:document:text`,name:'Fixture notes.txt',mimeType:'text/plain',previewType:'text',sizeBytes:125,uploadedAt:'2026-12-18T09:05:47.000Z',url:`/api/client-documents/file/${oid(46)}`},
    {id:`${oid(3)}:document:unsupported`,name:'Fixture archive.zip',mimeType:'application/zip',previewType:'unsupported',sizeBytes:25,uploadedAt:'2026-12-18T09:05:47.000Z',url:`/api/client-documents/file/${oid(47)}`},
    {id:`${oid(3)}:document:missing`,name:'Unavailable fixture document',mimeType:'',previewType:'unsupported',sizeBytes:null,uploadedAt:null,url:'javascript:alert("fixture")'},
    ...Array.from({length:extraDocuments},(_,index)=>({id:`${oid(3)}:document:extra-${index}`,name:`Additional invented supporting document ${index+1}.txt`,mimeType:'text/plain',previewType:'text',sizeBytes:125,uploadedAt:'2026-12-18T09:05:47.000Z',url:`/api/client-documents/file/${oid(46)}`})),
  ];
  const client={_id:oid(3),profileId:oid(3),userId:oid(4),fullName:'Invented Viewer Client',username:'fixture.client',documents:docs,documentCount:docs.length,knownSizeBytes:PDF.length*2+PNG.length+125,totalSizeBytes:PDF.length*2+PNG.length+125,unknownSizeCount:0};
  const state={requests:[],errors:[],unexpected:[],failHead:0,delayText:null};
  const context=await browser.newContext({viewport,deviceScaleFactor:1,reducedMotion:'reduce'});
  await context.addCookies([{name:'token',value:jwt.sign({id:actor.id,companyId:actor.companyId,role,username:actor.username},SECRET,{expiresIn:'1h'}),url:BASE,httpOnly:true,sameSite:'Lax'}]);
  await context.addInitScript(()=>window.addEventListener('unhandledrejection',event=>{(window.__unhandledViewerErrors||=[]).push(String(event.reason));}));
  const json=(route,body,status=200)=>route.fulfill({status,contentType:'application/json',body:JSON.stringify(body)});
  await context.route('**/api/**', async route=>{
    const request=route.request(),url=new URL(request.url()),pathname=url.pathname,method=request.method();
    state.requests.push(`${method} ${pathname}`);
    if(pathname==='/api/me'&&method==='GET')return json(route,{success:true,user:actor});
    if(pathname==='/api/notifications'&&method==='GET')return json(route,{clients:[],notifications:[],pendingPhaseReports:[],reads:[]});
    if(pathname==='/api/me/preferences'&&method==='GET')return json(route,{success:true,preferences:actor.preferences});
    if(pathname==='/api/me/passkeys'&&method==='GET')return json(route,{success:true,sections:{information:{isDefault:false},documents:{isDefault:false}}});
    if(pathname==='/api/me/passkeys/verify'&&method==='POST')return json(route,{success:true});
    if(pathname==='/api/teams'&&method==='GET')return json(route,{success:true,teams:[]});
    if(['/api/log','/api/log/batch'].includes(pathname)&&method==='POST')return json(route,{success:true});
    if(pathname==='/api/client-documents'&&method==='GET')return json(route,{success:true,clients:[client]});
    if(pathname==='/api/client-documents/mine'&&method==='GET')return json(route,{success:true,documents:docs,documentCount:client.documentCount,knownSizeBytes:client.knownSizeBytes,totalSizeBytes:client.totalSizeBytes,unknownSizeCount:0,canUpload:false});
    if(pathname==='/api/clients/me'&&method==='GET')return json(route,{success:true,status:'completed',profile:{_id:oid(3),status:'completed',onboardingType:'individual'},onboarding:{status:'approved',progress:100},assignedRm:{name:'Fixture Investment Manager',email:'manager@example.test'}});
    if((pathname==='/api/client-onboarding/pdf'||pathname===`/api/client-documents/file/${oid(44)}`)&&['GET','HEAD'].includes(method)){
      if(method==='HEAD'&&state.failHead)return json(route,{error:'Fixture PDF temporarily unavailable'},503);
      return route.fulfill({status:200,contentType:'application/pdf',headers:{'Content-Length':String(PDF.length),'Cache-Control':'private, no-store'},body:method==='HEAD'?'':PDF});
    }
    if(pathname===`/api/client-documents/file/${oid(45)}`&&method==='GET')return route.fulfill({status:200,contentType:'image/png',body:PNG});
    if(pathname===`/api/client-documents/file/${oid(46)}`&&method==='GET'){
      if(state.delayText)await state.delayText;
      return route.fulfill({status:200,contentType:'text/plain',body:'Invented document contents.\n'.repeat(100)});
    }
    state.unexpected.push(`${method} ${pathname}`);return json(route,{error:'Unexpected fixture request'},501);
  });
  const page=await context.newPage();page.on('pageerror',error=>state.errors.push(error.message));
  await page.goto(`${BASE}/dashboard?menu=documents`,{waitUntil:'domcontentloaded',timeout:120000});
  if(role!=='client'){
    const pad=page.locator('[data-passkey-pad]');await pad.waitFor();for (const digit of '1234') await pad.getByRole('button',{name:digit,exact:true}).click();await page.locator('.sub-gate-overlay').getByRole('button',{name:'Enter',exact:true}).click();
    try { await page.locator('[data-document-client-id]').first().waitFor(); } catch(error) { await page.screenshot({path:path.join(OUT,'fixture-failure.png')}); fs.writeFileSync(path.join(OUT,'fixture-failure.json'),JSON.stringify({state,text:await page.locator('body').innerText()},null,2)); throw error; }
  } else await page.locator('[data-document-option-id]').first().waitFor();
  async function open(name) {
    if(!await viewer(page).count()) {
      if(role==='client')await page.locator('[data-document-option-id]').filter({hasText:name}).click();
      else await page.locator('[data-document-client-id]').first().click();
      await viewer(page).waitFor();
    }
    await readerItems(page).filter({hasText:name}).click();
  }
  async function clean(){assert.deepEqual(state.unexpected,[]);assert.deepEqual(state.errors,[]);assert.deepEqual(await page.evaluate(()=>window.__unhandledViewerErrors||[]),[]);assert.equal(state.requests.filter(request=>/^(POST|PATCH|PUT|DELETE) \/api\/(client-documents|client-onboarding)/.test(request)).length,0,'The reader must not mutate submitted data');}
  return {context,page,state,docs,open,clean};
}
async function measure(page,label) {
  const dimensions=await viewer(page).evaluate(card=>{
    const box=element=>{const r=element.getBoundingClientRect();return {x:r.x,y:r.y,width:r.width,height:r.height,right:r.right,bottom:r.bottom};};
    const body=card.querySelector('.mk-body'),frame=card.querySelector('iframe'),preview=card.querySelector('.submitted-documents-preview'),sidebar=card.querySelector('.submitted-documents-reader-sidebar'),detail=card.querySelector('.submitted-documents-reader-detail'),list=card.querySelector('.submitted-documents-reader-list');
    return {viewport:{width:innerWidth,height:innerHeight,scale:visualViewport?.scale||1},card:box(card),header:box(card.querySelector('.mk-header')),footer:box(card.querySelector('.mk-footer')),body:{...box(body),scrollHeight:body.scrollHeight,clientHeight:body.clientHeight,scrollWidth:body.scrollWidth,clientWidth:body.clientWidth},sidebar:sidebar&&box(sidebar),detail:detail&&box(detail),list:list&&{...box(list),scrollHeight:list.scrollHeight,clientHeight:list.clientHeight},preview:preview&&box(preview),iframe:frame&&box(frame),src:frame?.getAttribute('src'),bodyMeta:!!card.querySelector('.mk-body > .submitted-documents-file-meta'),bodyHelp:!!card.querySelector('.mk-body > .submitted-documents-help')};
  });
  measurements.push({label,...dimensions});return dimensions;
}
function geometry(m) {
  assert.equal(m.viewport.scale,1,'Browser viewport must use 100% zoom');
  assert(m.card.x>=-1&&m.card.right<=m.viewport.width+1&&m.card.y>=-1&&m.card.bottom<=m.viewport.height+1,'Modal escaped viewport');
  assert(Math.abs(m.card.width-Math.min(1440,m.viewport.width-24))<=2,'Reader retains Reports width');
  assert(Math.abs(m.card.height-(m.viewport.height-24))<=2,'Reader retains Reports height');
  assert(m.header.bottom<=m.body.y+1&&m.body.bottom<=m.footer.y+1,'Header/body/footer overlap');
  assert(m.body.scrollWidth<=m.body.clientWidth+1,'Modal has horizontal overflow');
  assert(m.preview&&m.preview.height>=m.viewport.height*(m.viewport.width<641?.28:.60),'Preview did not receive sufficient viewport height');
  assert(m.preview.y>=m.detail.y-1&&m.preview.bottom<=m.detail.bottom+1,'Preview escapes its detail pane');
  if(m.viewport.width>640)assert(m.sidebar.right<=m.detail.x+1,'Desktop titles sit beside the preview');
  else assert(m.sidebar.bottom<=m.detail.y+1,'Mobile titles stack above the preview');
  assert(m.body.scrollHeight<=m.body.clientHeight+1,'Modal body adds an outer vertical scrollbar');
  assert(!m.bodyMeta&&!m.bodyHelp,'Standalone metadata or fallback row still consumes reading area');
  const hash=new URL(m.src,BASE).hash;
  assert(/(?:^#|&)view=Fit(?:&|$)/.test(hash),'PDF should initially fit one complete page');
  assert(/(?:^#|&)navpanes=0(?:&|$)/.test(hash),'PDF thumbnail pane should be hidden initially');
}
async function interactionChecks(browser,theme,mobile){
 const h=await fixture(browser,'supervisor',mobile?{width:390,height:844}:{width:1440,height:900},theme,20);
 const {page,state}=h,label=`${theme}/${mobile?'mobile':'desktop'}`;
 try{
  await h.open('Filled Onboarding Form.pdf');
  await check(`${label}: sidebar titles include file metadata and switch PDF, image and text in one reader`,async()=>{
   assert.equal(await readerItems(page).count(),h.docs.length);
   const filled=readerItems(page).filter({hasText:'Filled Onboarding Form.pdf'}),text=await filled.innerText();
   assert.equal(await filled.getAttribute('aria-pressed'),'true');
   assert(text.includes('application/pdf'));assert(/(?:KB|MB|bytes)/i.test(text),'Title includes file size');
   assert(text.includes(await page.evaluate(value=>new Date(value).toLocaleString('en-GB'),'2026-12-18T09:05:47.000Z')),'Title includes original upload date and time');
   assert.equal(await viewer(page).getByRole('link',{name:'Open Document in New Tab',exact:true}).getAttribute('href'),`/api/client-onboarding/pdf?profileId=${oid(3)}`);
   await viewer(page).evaluate(element=>element.dataset.fixtureIdentity='same-reader');
   await h.open('Fixture image.png');await readerDetail(page).locator('img').waitFor();
   assert.equal(await readerDetail(page).locator('img').getAttribute('alt'),'Fixture image.png');
   await h.open('Fixture notes.txt');await readerDetail(page).locator('pre').filter({hasText:'Invented document contents.'}).waitFor();
   assert.equal(await viewer(page).getAttribute('data-fixture-identity'),'same-reader');
   assert.equal(await page.locator('.submitted-documents-review-overlay').count(),0);
   assert.equal(await viewer(page).getByRole('button',{name:'View Doc',exact:true}).count(),0);
   assert.equal(await viewer(page).getByRole('link',{name:'Open Document in New Tab',exact:true}).getAttribute('href'),`/api/client-documents/file/${oid(46)}`);
  });
  await check(`${label}: title search handles no matches and restores the complete list`,async()=>{
   await readerSearch(page).fill('Fixture image.png');assert.equal(await readerItems(page).count(),1);
   await readerItems(page).first().click();await readerDetail(page).locator('img').waitFor();
   await readerSearch(page).fill('No invented document matches this');assert.equal(await readerItems(page).count(),0);
   assert((await viewer(page).locator('.submitted-documents-reader-sidebar').innerText()).includes('No documents match'));
   await readerSearch(page).fill('');assert.equal(await readerItems(page).count(),h.docs.length);
  });
  await check(`${label}: arrow, Home and End keys select titles and keep focus inside the dialog`,async()=>{
   await h.open('Filled Onboarding Form.pdf');await readerItems(page).first().focus();await page.keyboard.press('ArrowDown');
   assert.equal(await readerItems(page).nth(1).getAttribute('aria-pressed'),'true');assert(await readerItems(page).nth(1).evaluate(element=>element===document.activeElement));
   await page.keyboard.press('End');assert.equal(await readerItems(page).last().getAttribute('aria-pressed'),'true');
   await page.keyboard.press('Home');assert.equal(await readerItems(page).first().getAttribute('aria-pressed'),'true');
   await page.keyboard.press('Shift+Tab');assert(await viewer(page).evaluate(element=>element.contains(document.activeElement)));
  });
  await check(`${label}: unsupported and unsafe links display a fallback without loading active content`,async()=>{
   await h.open('Fixture archive.zip');await readerDetail(page).getByText('An inline preview is not available for this file type.',{exact:false}).waitFor();
   assert.equal(await readerDetail(page).locator('iframe,img,pre').count(),0);
   await h.open('Unavailable fixture document');assert.equal(await readerDetail(page).locator('iframe,img,pre').count(),0);
   assert.equal(await viewer(page).locator('a[href^="javascript:"]').count(),0);
   assert(await viewer(page).getByRole('button',{name:'Open Document in New Tab',exact:true}).isDisabled());
   assert((await readerDetail(page).innerText()).includes('unavailable'));
  });
  await check(`${label}: PDF HEAD failures preserve selection and retry restores the selected preview`,async()=>{
   state.failHead=1;await h.open('Fixture identity.pdf');await readerDetail(page).getByRole('button',{name:'Retry Preview',exact:true}).waitFor();
   assert.equal(await readerItems(page).filter({hasText:'Fixture identity.pdf'}).getAttribute('aria-pressed'),'true');
   assert.equal(await readerDetail(page).locator('iframe').count(),0);state.failHead=0;
   await readerDetail(page).getByRole('button',{name:'Retry Preview',exact:true}).click();await readerDetail(page).locator('iframe').waitFor();geometry(await measure(page,`${label}-retry`));
  });
  await check(`${label}: late text responses cannot replace a newer PDF selection`,async()=>{
   let release;state.delayText=new Promise(resolve=>{release=resolve;});
   try{
    await h.open('Fixture notes.txt');await readerDetail(page).getByText('Loading document…',{exact:true}).waitFor();
    await h.open('Filled Onboarding Form.pdf');await readerDetail(page).locator('iframe').waitFor();
    release();state.delayText=null;await page.waitForTimeout(150);
    assert.equal(await readerDetail(page).locator('pre').count(),0);assert.equal(await readerItems(page).first().getAttribute('aria-pressed'),'true');
   }finally{release();state.delayText=null;}
  });
  await check(`${label}: long lists scroll inside the sidebar while preview and fixed controls stay visible`,async()=>{
   const m=await measure(page,`${label}-long-list`);geometry(m);assert(m.list.scrollHeight>m.list.clientHeight,'Long document lists scroll inside the sidebar');
   const bodyBefore=await viewer(page).locator('.mk-body').evaluate(element=>element.scrollTop);
   await viewer(page).locator('.submitted-documents-reader-list').evaluate(element=>element.scrollTop=element.scrollHeight);
   assert.equal(await viewer(page).locator('.mk-body').evaluate(element=>element.scrollTop),bodyBefore);
   await page.screenshot({path:path.join(OUT,`${theme}-${mobile?'mobile':'desktop'}-reader.png`)});
  });
  await check(`${label}: Back to Documents closes directly to the staff list and restores focus`,async()=>{
   await viewer(page).getByRole('button',{name:'Back to Documents',exact:true}).click();await viewer(page).waitFor({state:'detached'});
   assert.equal(await page.locator('.submitted-documents-overlay').count(),0);await page.waitForTimeout(100);
   assert(await page.locator('[data-document-client-id]').first().evaluate(element=>element===document.activeElement));
  });
  await h.clean();
 }finally{await h.context.close();}
}
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_PATH||'/usr/bin/google-chrome',args:['--no-sandbox','--disable-dev-shm-usage']});
 try {
  for(const role of ['supervisor','rm','client'])for(const viewport of [{width:1920,height:1080},{width:1440,height:900},{width:1104,height:792},{width:390,height:844}]){
   const label=`${role}-${viewport.width}x${viewport.height}`;if(only&&only!==label)continue;
   const h=await fixture(browser,role,viewport);
   try{await check(`${label}: document reader retains Reports dimensions with fixed controls`,async()=>{
    await h.open('Filled Onboarding Form.pdf');await viewer(h.page).locator('iframe').waitFor();await h.page.evaluate(()=>document.fonts.ready);await h.page.waitForTimeout(700);
    const m=await measure(h.page,label);if(!baseline)geometry(m);
    assert.equal(await readerItems(h.page).count(),h.docs.length);
    await h.page.screenshot({path:path.join(OUT,`${label}.png`)});
    await h.page.keyboard.press('Escape');await viewer(h.page).waitFor({state:'detached'});
    assert.equal(await h.page.locator('.submitted-documents-overlay').count(),0);await h.clean();
   });}finally{await h.context.close();}
  }
  if(!baseline&&!only){
   await interactionChecks(browser,'light',false);await interactionChecks(browser,'dark',true);
  }
  fs.writeFileSync(path.join(OUT,baseline?'baseline.json':'results.json'),JSON.stringify({groups:results.length,results,measurements,fixturesOnly:true,liveRequests:0},null,2));if(!baseline&&!only) for(const name of ['failure.json','fixture-failure.json','open-failure.json'])fs.rmSync(path.join(OUT,name),{force:true});console.log(`Completed ${results.length} isolated document reader browser groups.`);
 }finally{await browser.close();}
})().catch(error=>{console.error(error);fs.writeFileSync(path.join(OUT,'failure.json'),JSON.stringify({error:error.stack,results,measurements},null,2));process.exitCode=1;});
