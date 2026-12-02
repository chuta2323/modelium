/** @file offline-preview.test.mjs @brief Verify the installed app renders all supported diagrams offline. */
import assert from "node:assert/strict";
import {chromium} from "playwright";
const browser=await chromium.launch({headless:true});
const context=await browser.newContext({serviceWorkers:"allow"});
const page=await context.newPage();
const errors=[];
page.on("pageerror",error=>errors.push(error.message));
try{
  await page.goto("http://127.0.0.1:8765/");
  await page.evaluate(()=>navigator.serviceWorker.ready);
  await page.reload();
  await page.waitForFunction(()=>!!navigator.serviceWorker.controller);
  const cache=await page.evaluate(async()=>({keys:await caches.keys(),bundle:!!(await caches.match("./vendor/mermaid-11.16.1/mermaid.min.js"))}));
  assert.ok(cache.keys.includes("modelium-shell-2.0.1"));
  assert.ok(cache.bundle);
  await context.setOffline(true);
  await page.reload({waitUntil:"load"});
  await page.locator("#officialView").click();
  const frame=page.frameLocator("#official");
  await frame.locator("#diagram svg").waitFor({timeout:30000});
  const diagrams=[
    ["flowchart TD\n A[OfflineFlow] --> B[Finish]","OfflineFlow"],
    ["classDiagram\n class OfflineClass\n OfflineClass : +run()","OfflineClass"],
    ["stateDiagram-v2\n [*] --> OfflineState\n OfflineState --> [*]","OfflineState"],
    ["sequenceDiagram\n participant A\n participant B\n A->>B: OfflineMessage","OfflineMessage"],
    ["sequenceDiagram\n participant A\n participant B\n loop repeat\n A->>B: OfflineLoop\n end","OfflineLoop"]
  ];
  for(const [source,expected] of diagrams){
    await page.locator("#source").fill(source);
    await frame.locator("#diagram svg").getByText(expected,{exact:true}).first().waitFor({timeout:30000});
    assert.equal(await frame.locator("#error").textContent(),"");
    console.log("PASS",expected);
  }
  assert.deepEqual(errors,[]);
  console.log("PASS cold offline start and first official preview");
}finally{
  await browser.close();
}
