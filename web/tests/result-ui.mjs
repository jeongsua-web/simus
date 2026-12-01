// Run against a built web server; API fixtures never touch the database.
// TEST_API_URL=http://127.0.0.1:3100 TEST_PLAYWRIGHT_MODULE=/path/to/playwright/index.mjs node tests/result-ui.mjs
import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
import { readFile } from 'node:fs/promises';
const { chromium } = await import(pathToFileURL(process.env.TEST_PLAYWRIGHT_MODULE).href);
const browser = await chromium.launch({headless:true, executablePath:process.env.TEST_CHROMIUM_EXECUTABLE || undefined});
const base=process.env.TEST_API_URL;
const token='a'.repeat(64);
const footage = process.env.TEST_RESULT_VIDEO ? await readFile(process.env.TEST_RESULT_VIDEO) : null;
const payload={session:{id:'test',name:'결과 테스트',situation_count:30},result_kind:'SCORED',response_count:2,profile:{nickname:'긴학과테스트',department_name:'아주 긴 학과 이름도 자연스럽게 표시되는 테스트학과',mbti:'INFP',citizen_no:'01-0001',character_id:'npc_04',glasses_id:'round'},result:{alignment_code:'TRUE_NEUTRAL',interpretation:('긴 성향 해석입니다.\n').repeat(100),response_count:'2',x_score:'1',y_score:'-1'},city_state:{version:'2',happiness:63,safety:48,cleanliness:71,overall_pollution:32},initial_city_state:{happiness:50,safety:50,cleanliness:50,overall_pollution:40}};
try {
  const page=await browser.newPage({viewport:{width:320,height:640}});
  const errors=[]; page.on('pageerror',e=>errors.push(e.message));
  await page.addInitScript(()=>Object.defineProperty(navigator,'clipboard',{value:{writeText:async()=>{throw new Error('denied');}},configurable:true}));
  let status='RUNNING',kind='SCORED',reads=0,issues=0,mode='ok',sharedMode='pending',videoStatus=202,brokenVideo=false;
  await page.route('**/api/**',async route=>{
    const path=new URL(route.request().url()).pathname;
    const json=(data,status=200)=>route.fulfill({status,json:data});
    if(path.endsWith('/responses')){reads++;return json({session:{...payload.session,status}});}
    if(path.endsWith('/result')) return json({...payload,result_kind:kind,result:kind==='SCORED'?payload.result:null});
    if(path.endsWith('/result-video/2')){
      if(route.request().method()==='HEAD') return route.fulfill({status:videoStatus});
      const video = !brokenVideo && footage || Buffer.from('broken video');
      const range = /^bytes=(\d+)-(\d*)$/.exec(route.request().headers().range ?? '');
      if(!range) return route.fulfill({status:200,contentType:'video/mp4',body:video});
      const start = Number(range[1]), end = Math.min(Number(range[2] || video.length-1),video.length-1);
      if(start>end) return route.fulfill({status:416,headers:{'content-range':`bytes */${video.length}`}});
      return route.fulfill({status:206,contentType:'video/mp4',body:video.subarray(start,end+1),
        headers:{'accept-ranges':'bytes','content-range':`bytes ${start}-${end}/${video.length}`}});
    }
    if(path.endsWith('/result-link')){
      issues++;
      if(mode==='offline') return route.abort('connectionfailed');
      if(mode==='server') return route.fulfill({status:503,body:'unavailable'});
      await new Promise(r=>setTimeout(r,250)); return json({token},201);
    }
    if(path==='/api/shared-result'){
      assert.equal(route.request().postDataJSON().token,token);
      if(sharedMode==='offline') return route.abort('connectionfailed');
      if(sharedMode==='server') return route.fulfill({status:502,body:'bad gateway'});
      if(sharedMode==='pending') return json({error:{code:'RESULT_NOT_FINALIZED'}},409);
      if(sharedMode==='expired') return json({error:{code:'LINK_NOT_FOUND'}},404);
      const {profile,...sharedPayload}=payload;
      return json(sharedPayload);
    }
    return json({});
  });
  await page.goto(base+'/result/test');
  await page.getByText('회차 진행 중',{exact:true}).waitFor();
  assert.equal(await page.getByText('나의 도시 성향',{exact:true}).count(),0);
  status='CLOSING'; await page.getByRole('button',{name:'상태 새로고침'}).click();
  await page.getByText('결과 준비 중',{exact:true}).waitFor();
  status='FINALIZED'; await page.getByRole('button',{name:'상태 새로고침'}).click();
  await page.getByRole('heading',{name:'완전 중립'}).waitFor();
  await page.getByRole('heading',{name:'긴학과테스트'}).waitFor();
  await page.getByRole('img',{name:/질서·혼돈 축 1/}).waitFor();
  await page.getByText('긍정적 변화',{exact:false}).first().waitFor();
  const settledReads=reads;
  const baseVideo=page.locator('video[src="/videos/city-background.mp4"]');
  const roundVideo=page.locator('video[src$="/result-video/2"]');
  await baseVideo.waitFor();
  await page.waitForFunction(()=>document.querySelector('video[src="/videos/city-background.mp4"]')?.currentTime > 0);
  await page.getByText('회차 영상 준비 중 · 기본 도시',{exact:true}).waitFor();
  const citizen=page.getByRole('region',{name:'긴학과테스트'});
  const dimensions=await citizen.boundingBox();
  const cityDimensions=await page.getByRole('region',{name:'이 회차의 최종 도시'}).boundingBox();
  assert.ok(Math.abs(dimensions.width-cityDimensions.width)<1 && Math.abs(dimensions.x-cityDimensions.x)<1,
    'citizen ID and city stats share the same width and alignment');
  assert.ok(Math.abs(dimensions.width/dimensions.height-85.6/53.98)<.03,
    `portrait layout preserves citizen ID proportions (${dimensions.width} × ${dimensions.height})`);
  const heading=await page.getByRole('heading',{name:'나의 도시 결과 리포트'}).boundingBox();
  assert.ok(Math.abs(heading.x+heading.width/2-160)<2,'report is centered on mobile');
  assert.ok(await page.getByRole('heading',{name:'완전 중립'}).evaluate(node=>parseFloat(getComputedStyle(node).fontSize))<=28);
  if(footage){
    videoStatus=200;
    await page.waitForFunction(()=>document.querySelector('video[src$="/result-video/2"]')?.currentTime > 0, undefined, {timeout:20000});
    assert.equal(await roundVideo.evaluate(v=>v.muted&&v.loop&&v.playsInline),true);
    await baseVideo.waitFor({state:'detached'});
    assert.equal(await page.getByRole('button',{name:/일시정지|배경 영상 멈추기/}).count(),0);
    if(process.env.TEST_RESULT_VIDEO_SCREENSHOT) {
      await roundVideo.evaluate(async video=>{
        const seeked=new Promise(resolve=>video.addEventListener('seeked',resolve,{once:true}));
        video.currentTime=2.5;
        await seeked;
        await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
      });
      await page.screenshot({path:process.env.TEST_RESULT_VIDEO_SCREENSHOT});
    }
    await page.setViewportSize({width:1280,height:800});
    const desktopHeading=await page.getByRole('heading',{name:'나의 도시 결과 리포트'}).boundingBox();
    assert.ok(Math.abs(desktopHeading.x+desktopHeading.width/2-640)<2,'report is centered on desktop');
    const desktopId=await citizen.boundingBox();
    const desktopCity=await page.getByRole('region',{name:'이 회차의 최종 도시'}).boundingBox();
    assert.ok(Math.abs(desktopId.width-desktopCity.width)<1 && Math.abs(desktopId.x-desktopCity.x)<1,
      'citizen ID and city stats share the same desktop width');
    await page.setViewportSize({width:320,height:640});
    await page.emulateMedia({reducedMotion:'reduce'});
    await roundVideo.waitFor({state:'detached'});
    await baseVideo.waitFor({state:'detached'});
    await page.getByRole('heading',{name:'나의 도시 결과 리포트'}).waitFor();
  }
  await page.waitForTimeout(5500); assert.equal(reads,settledReads,'finalized polling stops');
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'320px page does not overflow');
  if(footage){
    brokenVideo=true;
    await page.emulateMedia({reducedMotion:'no-preference'});
    const attempted=page.waitForResponse(r=>r.url().endsWith('/result-video/2')&&r.request().method()==='GET');
    await page.reload();
    await attempted;
    await roundVideo.waitFor({state:'detached'});
    await baseVideo.waitFor();
    await page.getByRole('heading',{name:'나의 도시 결과 리포트'}).waitFor();
  }
  await page.getByText('결과 링크 만들기',{exact:true}).first().click();
  await page.getByRole('button',{name:'결과 링크 만들기',exact:true}).evaluate(b=>{b.click();b.click();});
  await page.getByLabel('다른 기기용 결과 링크').waitFor(); assert.equal(issues,1);
  await page.getByRole('button',{name:'링크 복사'}).click();
  await page.getByRole('status').filter({hasText:'복사하지 못했습니다'}).waitFor(); assert.equal(issues,1);
  await page.evaluate(()=>Object.defineProperty(navigator,'clipboard',{value:{writeText:async text=>{window.copied=text;}},configurable:true}));
  await page.getByRole('button',{name:'링크 복사'}).click();
  await page.getByRole('status').filter({hasText:'결과 링크를 복사했습니다'}).waitFor();
  assert.equal(await page.evaluate(()=>window.copied),base+'/shared-result#'+token);
  for(const failure of ['offline','server']){
    mode=failure;
    await page.getByRole('button',{name:/새 링크 만들기|결과 링크 만들기/}).click();
    await page.getByRole('status').filter({hasText:'발급 여부를 확인할 수 없어'}).waitFor();
    assert.equal(await page.getByLabel('다른 기기용 결과 링크').count(),0);
  }
  mode='ok'; await page.getByRole('button',{name:'결과 링크 만들기'}).click(); await page.getByLabel('다른 기기용 결과 링크').waitFor();
  for(const nextKind of ['NO_RESPONSE','NOT_JOINED']){
    kind=nextKind; await page.reload();
    await page.getByText(nextKind==='NO_RESPONSE'?'참여한 선택 없음':'이 회차의 참여 기록이 없습니다',{exact:true}).waitFor();
    assert.equal(await page.getByText('나의 도시 성향',{exact:true}).count(),0);
    assert.equal(await page.locator('summary').filter({hasText:'결과 링크 만들기'}).count(),nextKind==='NO_RESPONSE'?1:0);
  }
  await page.goto(base+'/shared-result#'+token);
  await page.getByRole('heading',{name:'결과 준비 중'}).waitFor();
  sharedMode='offline'; await page.getByRole('button',{name:'결과 다시 확인'}).click();
  await page.getByRole('alert').filter({hasText:'네트워크'}).waitFor();
  sharedMode='server'; await page.getByRole('button',{name:'다시 시도',exact:true}).click();
  await page.getByRole('alert').filter({hasText:'서버'}).waitFor();
  sharedMode='ok'; await page.getByRole('button',{name:'다시 시도',exact:true}).click();
  await page.getByRole('heading',{name:'완전 중립'}).waitFor();
  assert.equal(await page.getByText('긴학과테스트',{exact:true}).count(),0,'shared result hides profile');
  sharedMode='expired'; await page.reload(); await page.getByRole('alert').filter({hasText:'만료'}).waitFor();
  await page.goto(base+'/shared-result'); await page.getByRole('alert').filter({hasText:'형식'}).waitFor();
  assert.deepEqual(errors,[]);
  console.log('PASS: result privacy/states, finalized polling, mobile wrapping, single issuance, failed rotation recovery, copy-only retry, shared pending/network/server/expired/missing link');
} finally {await browser.close();}
