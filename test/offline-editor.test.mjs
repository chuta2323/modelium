/** @file offline-editor.test.mjs @brief Verify independent workspaces, offline official rendering and data preservation. */
import assert from "node:assert/strict";
import {chromium} from "playwright";

const browser=await chromium.launch({headless:true});
try{
  const context=await browser.newContext({serviceWorkers:"allow",viewport:{width:1280,height:800}});
  const page=await context.newPage(),errors=[],requests=[];
  page.on("pageerror",error=>errors.push(error.message));
  page.on("request",request=>requests.push(request.url()));
  await page.goto("http://127.0.0.1:8765/");
  await page.evaluate(()=>navigator.serviceWorker.ready);
  await page.reload();
  await page.waitForFunction(()=>!!navigator.serviceWorker.controller);
  const cache=await page.evaluate(async()=>({
    keys:await caches.keys(),
    entries:(await (await caches.open("modelium-shell-2.2.2")).keys()).map(request=>request.url)
  }));
  assert.ok(cache.keys.includes("modelium-shell-2.2.2"));
  assert.equal(cache.entries.length,11);
  assert.ok(cache.entries.some(url=>url.endsWith("/vendor/mermaid-11.16.1/mermaid.min.js")));
  assert.ok(cache.entries.some(url=>url.endsWith("/preview.html?v=2.2.2")));
  await context.setOffline(true);
  requests.length=0;
  await page.reload({waitUntil:"load"});
  await page.locator("#canvas").waitFor({state:"visible"});
  assert.equal(await page.locator("#source").isVisible(),false);
  assert.equal(await page.locator("#official").getAttribute("srcdoc"),null);
  assert.equal(requests.some(url=>url.includes("mermaid.min.js")||url.includes("preview.html")),false);
  const diagramWidth=(await page.locator("#surface").boundingBox()).width;
  assert.ok(diagramWidth>1000,"drawing canvas should occupy most of the window");
  const grid=await page.locator("#canvas").evaluate(el=>({image:getComputedStyle(el).backgroundImage,size:getComputedStyle(el).backgroundSize}));
  assert.equal((grid.image.match(/linear-gradient/g)??[]).length,2);
  assert.equal(grid.size,"20px 20px");
  const frame=page.frameLocator("#official"),source=page.locator("#source");
  const diagrams=[
    ["flowchart TD\n A[OfflineFlow] --> B[Finish]","OfflineFlow"],
    ["classDiagram\n class OfflineClass\n OfflineClass : +run()","OfflineClass"],
    ["stateDiagram-v2\n [*] --> OfflineState\n OfflineState --> [*]","OfflineState"],
    ["sequenceDiagram\n participant A\n participant B\n A->>B: OfflineMessage","OfflineMessage"]
  ];
  await page.locator("#mermaidMode").click();
  await frame.locator("#diagram svg").waitFor({timeout:30000});
  assert.equal(await page.locator("#workspace").isVisible(),false);
  assert.equal(await page.locator("#drawingTools").isVisible(),false);
  for(const [code,expected] of diagrams){
    await source.fill(code);
    await frame.locator("#diagram svg").getByText(expected,{exact:true}).first().waitFor({timeout:30000});
    assert.equal(await frame.locator("#error").textContent(),"");
    await page.locator("#diagramMode").click();
    await page.locator("#canvas").getByText(expected,{exact:true}).first().waitFor({timeout:10000});
    assert.equal(await page.locator("#palette button").first().isEnabled(),true);
    assert.equal(await source.isVisible(),false);
    await page.locator("#mermaidMode").click();
    assert.equal(await source.inputValue(),code);
    console.log("PASS offline bidirectional workspace "+expected);
  }
  const wide="flowchart LR\n"+Array.from({length:12},(_,i)=>"W"+i+"[Wide preview node "+i+"]").join(" --> ");
  await source.fill(wide);
  const wideSvg=frame.locator("#diagram > svg");
  await wideSvg.getByText("Wide preview node 11",{exact:true}).first().waitFor({timeout:30000});
  const measure=()=>wideSvg.evaluate(el=>({width:el.getBoundingClientRect().width,height:el.getBoundingClientRect().height,natural:el.viewBox.baseVal.width,naturalHeight:el.viewBox.baseVal.height,available:el.parentElement.clientWidth}));
  const desktop=await measure();
  assert.ok(desktop.natural>desktop.available);
  assert.ok(desktop.width<=desktop.available+1&&desktop.width>=desktop.available-1);
  assert.ok(Math.abs(desktop.height/desktop.width-desktop.naturalHeight/desktop.natural)<.01);
  await page.setViewportSize({width:390,height:844});
  const mobile=await measure();
  assert.ok(mobile.width<=mobile.available+1&&mobile.width<desktop.width);
  await page.setViewportSize({width:1280,height:800});
  await source.fill("flowchart TD\n S[Small preview]");
  await frame.locator("#diagram > svg").getByText("Small preview",{exact:true}).waitFor({timeout:30000});
  const small=await measure();
  assert.ok(small.width<=small.natural+1);
  console.log("PASS grid lines and responsive preview width");
  const unsupported="sequenceDiagram\n participant A\n participant B\n loop repeat\n A->>B: OfflineLoop\n end";
  await source.fill(unsupported);
  await frame.locator("#diagram svg").getByText("OfflineLoop",{exact:true}).first().waitFor({timeout:30000});
  await page.locator("#diagramMode").click();
  await page.locator("#invalidDrawing").waitFor({state:"visible"});
  assert.equal(await page.locator("#canvas").isVisible(),false);
  assert.equal(await page.locator("#palette button").first().isEnabled(),false);
  assert.equal(await page.locator("#svgSave").isEnabled(),false);
  assert.equal(await page.locator("#pngCopy").isEnabled(),false);
  assert.equal(await page.locator("#sourceSave").isEnabled(),true);
  assert.equal(await page.locator("#save").isEnabled(),true);
  assert.equal(await source.inputValue(),unsupported);
  await page.waitForFunction(value=>JSON.parse(localStorage.getItem("modelium.next.v1")).source===value,unsupported);
  await page.reload();
  await source.waitFor({state:"visible"});
  assert.equal(await source.inputValue(),unsupported);
  await frame.locator("#diagram svg").getByText("OfflineLoop",{exact:true}).first().waitFor({timeout:30000});
  await source.fill(diagrams[0][0]);
  await page.locator("#diagramMode").click();
  await page.locator("#canvas").getByText("OfflineFlow",{exact:true}).waitFor();
  await page.locator("#palette button[data-kind=process]").click();
  assert.equal(await page.locator("#canvas [data-node]").count(),3);
  assert.match(await source.inputValue(),/N1\["処理"\]/);
  const readState=()=>page.evaluate(()=>JSON.parse(localStorage.getItem("modelium.next.v1")));
  const edited=await readState();
  await page.locator("#mermaidMode").click();
  await frame.locator("#diagram svg").getByText("処理",{exact:true}).first().waitFor({timeout:30000});
  await page.locator("#diagramMode").click();
  assert.deepEqual(await readState(),edited);
  await page.locator("#undo").click();
  assert.equal(await page.locator("#canvas [data-node]").count(),2);
  await page.locator("#redo").click();
  assert.equal(await page.locator("#canvas [data-node]").count(),3);
  assert.deepEqual(await readState(),edited);
  assert.equal(await page.locator("#edgePalette button").count(),4);
  await page.locator('#edgePalette button[data-op="-.->"]').click();
  assert.equal(await page.locator('#edgePalette button[data-op="-.->"]').getAttribute("aria-pressed"),"true");
  assert.equal(await page.locator('#edgePalette button[aria-pressed=true]').count(),1);
  const port=page.locator('#canvas [data-node="A"] [data-port-id="e"]');
  const dest=page.locator('#canvas [data-node="B"]');
  const start=await port.boundingBox(),end=await dest.boundingBox();
  await page.mouse.move(start.x+start.width/2,start.y+start.height/2);
  await page.mouse.down();
  await page.mouse.move(end.x+end.width/2,end.y+end.height/2,{steps:12});
  await page.mouse.up();
  assert.match(await source.inputValue(),/A -\.-> B/);
  assert.equal(await page.locator('#canvas [data-edge="e1"] polyline[stroke-dasharray="6 4"]').count(),1);
  const endpoint=page.locator('#canvas [data-endpoint="e1"][data-side="to"]');
  const third=page.locator('#canvas [data-node="N1"]');
  const ep=await endpoint.boundingBox(),target=await third.boundingBox();
  await page.mouse.move(ep.x+ep.width/2,ep.y+ep.height/2);
  await page.mouse.down();
  await page.mouse.move(target.x+target.width/2,target.y+target.height/2,{steps:12});
  await page.mouse.up();
  assert.match(await source.inputValue(),/A -\.-> N1/);
  await page.locator("#undo").click();
  assert.match(await source.inputValue(),/A -\.-> B/);
  await page.locator("#mermaidMode").click();
  await source.fill(diagrams[1][0]);
  await page.locator("#diagramMode").click();
  assert.equal(await page.locator("#edgePalette button").count(),9);
  assert.equal(await page.locator('#edgePalette button[aria-pressed=true]').count(),1);
  assert.equal(await page.locator('#edgePalette button[data-op="o--"] svg line').getAttribute("marker-start"),"url(#edge-palette-5-diamond)");
  assert.deepEqual(errors,[]);
  console.log("PASS source preservation, lazy preview, recovery, GUI edit, mode switch and history");
}finally{
  await browser.close();
}
