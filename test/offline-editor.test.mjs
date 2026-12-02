/** @file offline-editor.test.mjs @brief Verify offline editing and source preservation. */
import assert from "node:assert/strict";
import {chromium} from "playwright";

const browser=await chromium.launch({headless:true});
try{
  const context=await browser.newContext({serviceWorkers:"allow"});
  const page=await context.newPage();
  const errors=[];
  page.on("pageerror",error=>errors.push(error.message));
  await page.goto("http://127.0.0.1:8765/");
  await page.evaluate(()=>navigator.serviceWorker.ready);
  await page.reload();
  await page.waitForFunction(()=>!!navigator.serviceWorker.controller);
  const cache=await page.evaluate(async()=>({
    keys:await caches.keys(),
    entries:(await (await caches.open("modelium-shell-2.1.0")).keys()).map(request=>request.url)
  }));
  assert.ok(cache.keys.includes("modelium-shell-2.1.0"));
  assert.equal(cache.entries.length,8);
  assert.ok(cache.entries.every(url=>!url.includes("/vendor/")&&!url.includes("/preview.html")));
  assert.equal(await page.locator("iframe,#officialView,#editView").count(),0);
  await context.setOffline(true);
  await page.reload({waitUntil:"load"});
  const diagrams=[
    ["flowchart TD\n A[OfflineFlow] --> B[Finish]","OfflineFlow"],
    ["classDiagram\n class OfflineClass\n OfflineClass : +run()","OfflineClass"],
    ["stateDiagram-v2\n [*] --> OfflineState\n OfflineState --> [*]","OfflineState"],
    ["sequenceDiagram\n participant A\n participant B\n A->>B: OfflineMessage","OfflineMessage"]
  ];
  for(const [source,expected] of diagrams){
    await page.locator("#source").fill(source);
    await page.locator("#canvas").getByText(expected,{exact:true}).first().waitFor({timeout:10000});
    assert.equal(await page.locator("#palette button").first().isEnabled(),true);
    console.log("PASS offline "+expected);
  }
  const unsupported="sequenceDiagram\n participant A\n participant B\n loop repeat\n A->>B: OfflineLoop\n end";
  await page.locator("#source").fill(unsupported);
  await page.locator("#invalidDrawing").waitFor({state:"visible"});
  assert.equal(await page.locator("#canvas").isVisible(),false);
  assert.equal(await page.locator("#palette button").first().isEnabled(),false);
  assert.equal(await page.locator("#svgSave").isEnabled(),false);
  assert.equal(await page.locator("#pngCopy").isEnabled(),false);
  assert.equal(await page.locator("#sourceSave").isEnabled(),true);
  assert.equal(await page.locator("#save").isEnabled(),true);
  assert.equal(await page.locator("#source").inputValue(),unsupported);
  await page.waitForFunction(value=>JSON.parse(localStorage.getItem("modelium.next.v1")).source===value,unsupported);
  await page.reload();
  await page.locator("#invalidDrawing").waitFor({state:"visible"});
  assert.equal(await page.locator("#source").inputValue(),unsupported);
  await page.locator("#source").fill(diagrams[0][0]);
  await page.locator("#canvas").getByText("OfflineFlow",{exact:true}).waitFor();
  await page.locator("#palette button[data-kind=process]").click();
  assert.equal(await page.locator("#canvas [data-node]").count(),3);
  assert.match(await page.locator("#source").inputValue(),/N1\["処理"\]/);
  await page.locator("#undo").click();
  assert.equal(await page.locator("#canvas [data-node]").count(),2);
  assert.deepEqual(errors,[]);
  console.log("PASS source preservation, recovery, GUI edit and undo");
}finally{
  await browser.close();
}
