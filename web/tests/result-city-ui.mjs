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

async function run(id, stats, mobile) {
  const page = await browser.newPage({
    viewport: mobile ? { width: 390, height: 700 } : { width: 1100, height: 700 },
    hasTouch: mobile, deviceScaleFactor: 1,
  });
  const observed = [];
  let iframeLoads = 0;
  await page.exposeFunction("observeResultCommand", value => observed.push(value));
  await page.addInitScript(() => {
    if (window.parent !== window) {
      window.addEventListener("message", event => {
        if (event.origin === location.origin && event.source === window.parent)
          void window.observeResultCommand(event.data);
      });
    }
  });
  await page.route("**/api/sessions/**", async route => {
    const url = new URL(route.request().url());
    const session = { id, name: "결과 도시 검증", situation_count: 30, status: "FINALIZED", map_version: map };
    if (url.pathname.endsWith("/responses")) return route.fulfill({ json: { session } });
    return route.fulfill({ json: {
      session, result: null, profile: null, result_kind: "NO_RESPONSE", response_count: 0,
      city_state: { version: id.endsWith("1") ? "1" : "2", ...stats },
      initial_city_state: { happiness: 50, safety: 50, cleanliness: 50, overall_pollution: 0 },
    } });
  });
  await page.route(`**/unity/${map}/index.html?*`, async route => {
    iframeLoads++;
    if (mobile && iframeLoads === 1) return route.fulfill({ contentType: "text/html", body: `<script>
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
  await page.goto(`${base}/result/${id}`, { waitUntil: "domcontentloaded" });
  if (mobile) {
    await page.getByText("도시를 불러오지 못했습니다", { exact: true }).waitFor();
    await page.getByRole("button", { name: "다시 시도", exact: true }).click();
  }
  await page.getByText("결과 리포트 준비 중", { exact: true }).waitFor();
  assert.equal(await page.getByRole("heading", { name: "나의 도시 결과 리포트" }).count(), 0);
  assert.equal(await page.locator("video").count(), 0);
  await page.getByRole("heading", { name: "나의 도시 결과 리포트" }).waitFor({ timeout: 170_000 });
  const canvas = page.frameLocator('iframe[title="회차 최종 3D 도시"]').locator("canvas");
  await canvas.waitFor();
  const src = await page.locator('iframe[title="회차 최종 3D 도시"]').getAttribute("src");
  const applied = observed.find(message => message.type === "SET_RESULT_CITY");
  assert.equal(applied.payload.pollution, stats.overall_pollution);
  assert.equal(applied.payload.happiness, stats.happiness);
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
  await page.waitForFunction(value => document.getElementById("result-report-panel")?.scrollTop === value, before);
  assert.equal(await page.locator('iframe[title="회차 최종 3D 도시"]').getAttribute("src"), src);
  assert.equal(iframeLoads, mobile ? 2 : 1);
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
  await run("00000000-0000-4000-8000-000000000001", { happiness: 92, safety: 15, cleanliness: 14, overall_pollution: 94 }, false);
  await run("00000000-0000-4000-8000-000000000002", { happiness: 18, safety: 94, cleanliness: 95, overall_pollution: null }, true);
} finally {
  await browser.close();
}
