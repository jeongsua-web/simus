// Uses real WebGL and isolated result API fixtures. Start the web server first.
import assert from "node:assert/strict";
import { setTimeout as delay } from "node:timers/promises";
import { pathToFileURL } from "node:url";

const { chromium } = await import(pathToFileURL(process.env.TEST_PLAYWRIGHT_MODULE).href);
const browser = await chromium.launch({
  executablePath: process.env.TEST_CHROMIUM_EXECUTABLE || undefined,
  args: ["--enable-webgl", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"],
});
const base = process.env.TEST_API_URL;
const map = "city-masterplan-v003-local-v1";
const mock = process.env.TEST_CITY_MOCK === "1";

async function waitForCommand(messages, predicate) {
  for (let attempt = 0; attempt < 300; attempt++) {
    if (messages.some(predicate)) return;
    await delay(25);
  }
  assert.fail("Expected camera command was not delivered");
}

async function run(id, stats, mobile, shared = false) {
  const page = await browser.newPage({
    viewport: mobile ? { width: 390, height: 700 } : { width: 1100, height: 700 },
    hasTouch: mobile, deviceScaleFactor: 1,
    reducedMotion: mobile ? "reduce" : "no-preference",
  });
  const observed = [];
  let statsFailed = false;
  const cityAttempts = new Set();
  await page.exposeFunction("observeResultCommand", value => observed.push(value));
  await page.addInitScript(() => {
    if (window.parent !== window) {
      window.addEventListener("message", event => {
        if (event.origin === location.origin && event.source === window.parent)
          void window.observeResultCommand(event.data);
      });
    }
  });
  const session = { id, name: "결과 도시 검증", situation_count: 30, status: "FINALIZED", map_version: map };
  const result = {
      session, result: {alignment_code:"TRUE_NEUTRAL",interpretation:"검증용 성향 설명",x_score:"0",y_score:"0"},
      result_kind: "SCORED", response_count: 1,
      city_state: { version: id.endsWith("1") ? "1" : "2", ...stats },
      initial_city_state: { happiness: 50, safety: 50, cleanliness: 50, overall_pollution: 0 },
  };
  await page.route("**/api/sessions/**", async route => {
    const url = new URL(route.request().url());
    if (url.pathname.endsWith("/responses")) return route.fulfill({ json: { session } });
    if (url.pathname.endsWith("/department-statistics")) {
      if (statsFailed) return route.fulfill({status:503,json:{error:{message:"검증용 오류"}}});
      return route.fulfill({json:{status:"FINALIZED",minimum_public_group:5,departments:[{
        id:"dept-1",faculty:"검증 계열",name:"검증 학과",participant_count:1,response_count:1,
        situations:[{id:"s1",title:"검증 상황",respondent_count:1,suppressed:true,choices:null}],
        alignment:{respondent_count:1,no_response_count:0,suppressed:true,distribution:null},
        choice_ranking:null,
        city_rankings:{
          happiness:{average:-.1,response_count:1,rank:10,tied:false},
          safety:{average:0,response_count:1,rank:10,tied:false},
          cleanliness:{average:.2,response_count:1,rank:1,tied:false},
          pollution:{average:-.3,response_count:1,rank:10,tied:false},
        },
      }, ...["디자인학과","건축학과","컴퓨터학과","조경학과","경영학과","사진학과","식품학과","보건학과","무역학과"].map((name, index) => ({
        id:`ranked-${index}`,faculty:"검증 계열",name,participant_count:5,response_count:6,situations:[],alignment:null,
        choice_ranking:{response_count:6,good_ratio:4/6,evil_ratio:1/6,good_rank:1,evil_rank:1,good_tied:true,evil_tied:true},
        city_rankings:Object.fromEntries(["happiness","safety","cleanliness","pollution"].map(metric => [
          metric, {average:metric === "cleanliness" ? -.1 : 1 - Math.max(1,index)/10,response_count:6,
            rank:metric === "cleanliness" ? 2 : index < 2 ? 1 : index+1,tied:metric === "cleanliness" || index < 2},
        ])),
      }))]}});
    }
    assert.equal(shared,false,"shared result must not call authenticated participant endpoints");
    return route.fulfill({ json: { ...result, profile: null } });
  });
  if (shared) await page.route("**/api/shared-result", route => {
    assert.equal(route.request().postDataJSON().token,"b".repeat(64));
    assert.equal(route.request().headers().cookie,undefined);
    return route.fulfill({ json: { ...result, citizen: {
      nickname: "민지", citizen_no: "12-0001", department_name: "디자인학과",
      mbti: "INFP", character_id: "npc_04", glasses_id: "round",
    } } });
  });
  await page.route(`**/unity/${map}/index.html?*`, async route => {
    const bridgeId = new URL(route.request().url()).searchParams.get("bridge_id");
    cityAttempts.add(bridgeId);
    if (mobile && bridgeId === cityAttempts.values().next().value) return route.fulfill({ contentType: "text/html", body: `<script>
      parent.postMessage({type:"ERROR",channel:"simus-city",version:1,bridge_id:new URLSearchParams(location.search).get("bridge_id")},location.origin);
    </script>` });
    if (mock) return route.fulfill({ contentType: "text/html", body: `<canvas></canvas><script>
      const send = (type, fields) => parent.postMessage({type,channel:"simus-city",version:1,
        bridge_id:new URLSearchParams(location.search).get("bridge_id"),...fields},location.origin);
      addEventListener("message", ({data}) => {
        if(data.type === "SET_RESULT_CITY")
          setTimeout(() => send("RESULT_FRAME", {result_version:data.payload.version}), 300);
      });
      send("READY", {map_version:"${map}",result_view:true});
    </script>` });
    return route.continue();
  });
  const name = shared ? "민지님의 도시 결과 리포트" : "나의 도시 결과 리포트";
  await page.goto(shared ? `${base}/shared-result#${"b".repeat(64)}` : `${base}/result/${id}`, { waitUntil: "domcontentloaded" });
  if (mobile) {
    await page.getByText("도시를 불러오지 못했습니다", { exact: true }).waitFor({ timeout: 90_000 });
    await page.getByRole("button", { name: "다시 시도", exact: true }).click();
  }
  await page.getByText("결과 리포트 준비 중", { exact: true }).waitFor();
  assert.equal(await page.getByRole("heading", { name }).count(), 0);
  assert.equal(await page.locator("video").count(), 0);
  await page.getByRole("heading", { name }).waitFor({ timeout: 195_000 });
  const canvas = page.frameLocator('iframe[title="회차 최종 3D 도시"]').locator("canvas");
  await canvas.waitFor();
  const src = await page.locator('iframe[title="회차 최종 3D 도시"]').getAttribute("src");
  const applied = observed.find(message => message.type === "SET_RESULT_CITY");
  assert.equal(applied.payload.pollution, stats.overall_pollution);
  assert.equal(applied.payload.happiness, stats.happiness);
  if (shared) {
    await page.getByRole("heading",{name:"완전 중립"}).waitFor();
    await page.getByRole("region",{name:"이 회차의 최종 도시"}).waitFor();
    const card = page.getByRole("region",{name:"SIM:US 시민증"});
    await card.getByRole("img").waitFor();
    for(const value of ["민지","12-0001","디자인학과","INFP"])
      await card.getByText(value,{exact:true}).waitFor();
    await page.getByRole("heading",{name:"민지님의 위치"}).waitFor();
    for(const action of ["결과 링크 만들기","학과별 통계","참여 화면으로"])
      assert.equal(await page.getByText(action,{exact:true}).count(),0,action);
    await page.getByRole("button",{name:"리포트 접기"}).click();
    await page.getByRole("button",{name:"리포트 다시 열기"}).click();
    await page.getByRole("heading",{name}).waitFor();
    assert.equal(cityAttempts.size,1);
    await page.close();
    console.log(`PASS shared: ${mock ? "bridge fixture" : "real WebGL"}, separate context and public-only content`);
    return;
  }
  const touch = mobile ? await page.context().newCDPSession(page) : null;
  const point = (x, y, id = 1) => ({ x, y, id });
  const touchEvent = (type, touchPoints) => touch.send("Input.dispatchTouchEvent", { type, touchPoints });
  if (mobile) {
    await touchEvent("touchStart", [point(8, 160)]);
    await touchEvent("touchMove", [point(8, 230)]);
    await touchEvent("touchEnd", []);
  } else {
    await page.mouse.move(100, 160);
    await page.mouse.down();
    await page.mouse.move(150, 190, { steps: 5 });
    await page.mouse.up();
  }
  await waitForCommand(observed, message => message.type === "RESULT_CAMERA" && message.payload.orbitY);
  const scroller = page.locator("#result-report-panel");
  const foldButton = page.getByRole("button", { name: "리포트 접기", exact: true });
  const reopenButton = page.getByRole("button", { name: "리포트 다시 열기", exact: true });
  assert.equal(await page.getByRole("button", { name: "시점 초기화", exact: true }).count(), 0);
  assert.equal(await foldButton.evaluate(node => {
    const bounds = node.getBoundingClientRect();
    return bounds.top >= innerHeight && bounds.height >= 44 && bounds.width >= 44 && node.closest("footer") !== null;
  }), true, "fold icon is inside the report footer below the initial viewport");
  const cameraMessages = observed.filter(message => message.type === "RESULT_CAMERA").length;
  if (mobile) {
    await touchEvent("touchStart", [point(190, 400)]);
    await touchEvent("touchMove", [point(190, 310)]);
    await touchEvent("touchEnd", []);
  } else {
    await page.mouse.move(550, 360);
    await page.mouse.wheel(0, 170);
  }
  await page.waitForFunction(() => document.getElementById("result-report-panel")?.scrollTop > 0);
  assert.equal(observed.filter(message => message.type === "RESULT_CAMERA").length, cameraMessages,
    "input on the report scrolls without changing the city camera");
  const before = await scroller.evaluate(element => new Promise(resolve => {
    let last = element.scrollTop, stableFrames = 0;
    function settle() {
      const next = element.scrollTop;
      stableFrames = next === last ? stableFrames + 1 : 0;
      last = next;
      if (stableFrames >= 8) {
        element.scrollTop = element.scrollHeight - element.clientHeight;
        resolve(element.scrollTop);
      } else requestAnimationFrame(settle);
    }
    requestAnimationFrame(settle);
  }));
  assert.ok(before > 0);
  const statisticsButton = page.getByRole("button",{name:"학과별 통계",exact:true});
  await statisticsButton.scrollIntoViewIfNeeded();
  const reportTop = await scroller.evaluate(element=>element.scrollTop);
  await statisticsButton.click();
  await page.getByRole("heading",{name:"학과별 순위",exact:true}).waitFor();
  await page.getByRole("heading",{name:"행복도 개선 기여",exact:true}).waitFor();
  const ranking = page.getByRole("tabpanel");
  assert.equal(await ranking.getByText("공동 1위",{exact:true}).count(),2);
  assert.equal(await page.getByRole("heading",{name:"상황별 선택",exact:true}).count(),0);
  assert.equal(await scroller.evaluate(element=>element.scrollTop),0);
  await page.getByRole("tab",{name:"치안",exact:true}).click();
  await ranking.getByText("0점",{exact:true}).waitFor();
  await page.getByRole("tab",{name:"청결도",exact:true}).click();
  assert.match(await ranking.locator("li").first().innerText(),/검증 학과/);
  const pollution = page.getByRole("tab",{name:"오염도",exact:true});
  await pollution.click();
  const details = page.getByRole("button",{name:"검증 학과 자세히 보기",exact:true});
  await details.scrollIntoViewIfNeeded();
  const rankingsTop = await scroller.evaluate(element=>element.scrollTop);
  assert.ok(rankingsTop > 0);
  await ranking.getByText("-0.3점",{exact:true}).waitFor();
  await details.click();
  await page.getByRole("heading",{name:"검증 학과",exact:true}).waitFor();
  await page.getByText("5명 미만이어서 상세 선택은 표시하지 않습니다.",{exact:true}).waitFor();
  await page.getByText("5명 미만이어서 성향 상세는 표시하지 않습니다.",{exact:true}).waitFor();
  assert.equal(await scroller.evaluate(element=>element.scrollTop),0);
  await page.getByRole("button",{name:"순위로 돌아가기",exact:true}).click();
  assert.equal(await pollution.getAttribute("aria-selected"),"true");
  assert.ok(Math.abs((await scroller.evaluate(element=>element.scrollTop))-rankingsTop)<=1);
  assert.equal(await page.locator('iframe[title="회차 최종 3D 도시"]').getAttribute("src"),src);
  await page.getByRole("button",{name:"결과 리포트로 돌아가기"}).click();
  await page.getByRole("heading",{name}).waitFor();
  assert.ok(Math.abs((await scroller.evaluate(element=>element.scrollTop))-reportTop)<=1);
  statsFailed = true;
  await statisticsButton.click();
  await page.getByRole("alert").filter({hasText:"서버에서 요청을 처리하지"}).waitFor();
  await page.getByRole("button",{name:"결과 리포트로 돌아가기"}).click();
  await scroller.evaluate(element=>{element.scrollTop=element.scrollHeight;});
  const foldTop = await scroller.evaluate(element=>element.scrollTop);
  await foldButton.click();
  assert.equal(await scroller.isVisible(), false);
  assert.equal(await reopenButton.evaluate(node => {
    const bounds = node.getBoundingClientRect();
    return bounds.top < innerHeight / 4 && bounds.height >= 44 && bounds.width >= 44 && document.activeElement === node;
  }), true, "reopen icon is at the top of the former report and receives focus");
  if (mobile) {
    await touchEvent("touchStart", [point(85, 170), point(170, 230, 2)]);
    await touchEvent("touchMove", [point(72, 153), point(220, 245, 2)]);
    await touchEvent("touchEnd", []);
  } else {
    await page.mouse.move(400, 250);
    await page.mouse.down({ button: "right" });
    await page.mouse.move(445, 290, { steps: 4 });
    await page.mouse.up({ button: "right" });
    await page.mouse.wheel(0, -95);
  }
  await waitForCommand(observed, message => message.type === "RESULT_CAMERA" && message.payload.panX);
  await waitForCommand(observed, message => message.type === "RESULT_CAMERA" && message.payload.zoom);
  const cameraBeforeReopen = observed.filter(message => message.type === "RESULT_CAMERA").length;
  await reopenButton.click();
  await page.waitForFunction(value => document.getElementById("result-report-panel")?.scrollTop === value, foldTop);
  assert.equal(await page.locator('iframe[title="회차 최종 3D 도시"]').getAttribute("src"), src);
  assert.equal(cityAttempts.size, mobile ? 2 : 1);
  assert.equal(await foldButton.evaluate(node => document.activeElement === node), true);
  assert.equal(observed.filter(message => message.type === "RESULT_CAMERA").length, cameraBeforeReopen);
  assert.equal(observed.some(message => message.type === "RESULT_CAMERA" && message.payload.reset), false);
  if (process.env.TEST_CITY_SCREENSHOTS) {
    await page.screenshot({ path: `${process.env.TEST_CITY_SCREENSHOTS}/${id}.png` });
    await foldButton.click();
    await page.screenshot({ path: `${process.env.TEST_CITY_SCREENSHOTS}/${id}-city.png` });
  }
  console.log(`PASS ${mobile ? "touch/retry" : "desktop"}: ${mock ? "bridge fixture" : "real WebGL"}, camera, collapse and scroll restoration`);
  await page.close();
}

try {
  const target = process.env.TEST_CITY_CASE;
  if (!target || target === "desktop") await run("00000000-0000-4000-8000-000000000001", { happiness: 92, safety: 15, cleanliness: 14, overall_pollution: 94 }, false);
  if (!target || target === "mobile") await run("00000000-0000-4000-8000-000000000002", { happiness: 18, safety: 94, cleanliness: 95, overall_pollution: null }, true);
  if (!target || target === "shared") await run("00000000-0000-4000-8000-000000000003", { happiness: 72, safety: 45, cleanliness: 30, overall_pollution: 30 }, false, true);
} finally {
  await browser.close();
}
