/** @file core.test.mjs @brief Regression tests for schema and geometry. */
import test from "node:test";
import assert from "node:assert/strict";
import {SHAPES,PALETTE_GROUPS,createDocument,normalizeDocument,importLegacyDrawing,deleteItems,boundary,nodeTextField,nodeTextBounds,edgePath,pointOnPath,nodePorts,getPort,nearestPort,edgeLabelPosition,rasterSize} from "../core.mjs";

const fixture=()=>({version:2,nodes:[{id:"a",type:"class",x:0,y:0,w:100,h:100},{id:"b",type:"usecase",x:200,y:0,w:100,h:100}],edges:[{id:"e",from:"a",to:"b",type:"association"}]});
test("empty document round trips",()=>assert.deepEqual(normalizeDocument(createDocument()),createDocument()));
test("valid document and unknown fields",()=>{const data=fixture();data.nodes[0].unknown=123;const n=normalizeDocument(data);assert.equal(n.nodes.length,2);assert.equal(n.nodes[0].unknown,undefined);});
test("dangling edge rejected",()=>{const data=fixture();data.edges[0].to="missing";assert.throws(()=>normalizeDocument(data));});
test("duplicate node identifiers rejected",()=>{const data=fixture();data.nodes[1].id="a";assert.throws(()=>normalizeDocument(data));});
test("invalid dimensions rejected",()=>{const data=fixture();data.nodes[0].w=0;assert.throws(()=>normalizeDocument(data));});
test("node deletion cascades to edges",()=>{const p=fixture();deleteItems(p,["a"]);assert.equal(p.nodes.length,1);assert.equal(p.edges.length,0);});
test("edge-only deletion preserves nodes",()=>{const p=fixture();deleteItems(p,["e"]);assert.equal(p.nodes.length,2);assert.equal(p.edges.length,0);});
test("rectangle and ellipse boundaries",()=>{const [a,b]=fixture().nodes;assert.deepEqual(boundary(a,b),{x:100,y:50});assert.deepEqual(boundary(b,a),{x:200,y:50});});
test("decision boundary",()=>{const a={type:"decision",x:0,y:0,w:100,h:100};assert.deepEqual(boundary(a,{x:100,y:100,w:100,h:100}),{x:75,y:75});});

test("15 unique diagram palettes reference available shapes",()=>{const items=PALETTE_GROUPS.flatMap(group=>group.items);assert.equal(items.length,15);assert.equal(new Set(items.map(item=>item.id)).size,15);for(const item of items){assert.ok(item.shapes.length);assert.ok(item.shapes.every(type=>Object.hasOwn(SHAPES,type)));}});
test("flowchart shape types survive normalization",()=>{const d=createDocument();d.nodes=["terminal","process","io","subprocess"].map((type,i)=>({id:String(i),type,x:0,y:0,w:160,h:64}));assert.deepEqual(normalizeDocument(d).nodes.map(n=>n.type),["terminal","process","io","subprocess"]);});
test("input output shape boundary follows slanted side",()=>{const a={type:"io",x:0,y:0,w:160,h:64};assert.deepEqual(boundary(a,{x:200,y:0,w:160,h:64}),{x:150,y:32});});

test("class text compartments select the intended field",()=>{const n={type:"class",x:20,y:40,w:190,h:120};assert.equal(nodeTextField(n,10),"label");assert.equal(nodeTextField(n,40),"attributes");assert.equal(nodeTextField(n,100),"operations");assert.equal(nodeTextBounds(n,"attributes").multiline,true);assert.equal(nodeTextBounds(n,"label").align,"center");});
test("interface header and note bounds",()=>{const n={type:"interface",x:0,y:0,w:190,h:135};assert.equal(nodeTextField(n,35),"label");assert.equal(nodeTextField(n,42),"attributes");assert.equal(nodeTextBounds(n,"label").y,22);assert.equal(nodeTextField({type:"start"},0),null);assert.equal(nodeTextBounds({type:"note",x:0,y:0,w:160,h:100},"label").multiline,true);});

test("legacy import selects one drawing and preserves source",()=>{const source={version:1,pages:[{name:"First",nodes:[],edges:[]},{name:"Second",...fixture()}],active:1};const original=JSON.stringify(source);assert.equal(importLegacyDrawing(source,0).nodes.length,0);assert.equal(importLegacyDrawing(source,1).nodes.length,2);assert.equal(importLegacyDrawing(source,1).version,2);assert.equal(JSON.stringify(source),original);assert.throws(()=>importLegacyDrawing(source,2));});
test("single drawing format contains no page state",()=>{assert.deepEqual(createDocument(),{version:2,nodes:[],edges:[]});assert.throws(()=>normalizeDocument({version:1,pages:[]}));});

test("free endpoints and waypoints round trip",()=>{const d=createDocument();d.edges=[{id:"e",type:"flow",from:null,to:null,start:{x:0,y:0},end:{x:100,y:100},points:[{x:100,y:0}],route:"straight"}];const e=normalizeDocument(d).edges[0];assert.deepEqual(edgePath(e,new Map()),[{x:0,y:0},{x:100,y:0},{x:100,y:100}]);assert.throws(()=>normalizeDocument({...d,edges:[{...d.edges[0],start:{x:Infinity,y:0}}]}));});
test("automatic orthogonal path and length-based label",()=>{const a={id:"a",type:"process",x:0,y:0,w:100,h:60},b={id:"b",type:"process",x:200,y:100,w:100,h:60};const path=edgePath({from:"a",to:"b",route:"orthogonal"},new Map([[a.id,a],[b.id,b]]));assert.deepEqual(path,[{x:100,y:30},{x:150,y:30},{x:150,y:130},{x:200,y:130}]);assert.deepEqual(pointOnPath(path,.5),{x:150,y:80});});
test("self connection leaves and returns to different sides",()=>{const a={id:"a",type:"state",x:0,y:0,w:100,h:60};const path=edgePath({from:"a",to:"a"},new Map([[a.id,a]]));assert.deepEqual(path[0],{x:100,y:30});assert.deepEqual(path.at(-1),{x:50,y:0});assert.ok(path.length>2);});
test("deleting nodes preserves unrelated free line",()=>{const d=fixture();d.edges.push({id:"free",type:"flow",from:null,to:null,start:{x:0,y:0},end:{x:50,y:50}});deleteItems(d,["a"]);assert.deepEqual(d.edges.map(e=>e.id),["free"]);});

test("rectangle corners and side midpoints",()=>{const n={type:"process",x:10,y:20,w:100,h:60};assert.equal(nodePorts(n).length,8);assert.deepEqual(getPort(n,"nw"),{id:"nw",x:10,y:20});assert.deepEqual(getPort(n,"e"),{id:"e",x:110,y:50});assert.equal(nearestPort(n,{x:111,y:49}).id,"e");});
test("diamond ports lie on vertices and edge midpoints",()=>{const n={type:"decision",x:0,y:0,w:100,h:80};assert.deepEqual(getPort(n,"v1"),{id:"v1",x:100,y:40});assert.deepEqual(getPort(n,"m0"),{id:"m0",x:75,y:20});});
test("fixed port attachment follows resized and moved node",()=>{const a={id:"a",type:"process",x:0,y:0,w:100,h:60},b={id:"b",type:"process",x:200,y:100,w:100,h:60},map=new Map([["a",a],["b",b]]),e={from:"a",fromPort:"e",to:"b",toPort:"n",route:"orthogonal"};let path=edgePath(e,map);assert.deepEqual(path[0],{x:100,y:30});assert.deepEqual(path.at(-1),{x:250,y:100});assert.ok(path.slice(1).every((p,i)=>p.x===path[i].x||p.y===path[i].y));a.x=20;a.w=140;path=edgePath(e,map);assert.deepEqual(path[0],{x:160,y:30});});
test("port IDs survive JSON and reject unknown ports",()=>{const d=fixture();d.edges[0].fromPort="se";d.edges[0].toPort="w";assert.equal(normalizeDocument(d).edges[0].fromPort,"se");d.edges[0].toPort="invalid";assert.throws(()=>normalizeDocument(d));});
test("self connection with fixed ports stays outside node",()=>{const n={id:"a",type:"process",x:0,y:0,w:100,h:60};const p=edgePath({from:"a",to:"a",fromPort:"e",toPort:"n",route:"orthogonal"},new Map([["a",n]]));assert.deepEqual(p[0],{x:100,y:30});assert.deepEqual(p.at(-1),{x:50,y:0});assert.ok(p.slice(1,-1).every(q=>q.x<0||q.x>100||q.y<0||q.y>60));});

test("edge labels retain independent relative offsets",()=>{const points=[{x:0,y:0},{x:100,y:0},{x:100,y:100}],edge={labelOffsets:{label:{x:20,y:28},fromLabel:{x:-4,y:8}}};assert.deepEqual(edgeLabelPosition(edge,"label",points),{x:120,y:20});assert.deepEqual(edgeLabelPosition(edge,"fromLabel",points),{x:20,y:0});assert.deepEqual(edgeLabelPosition(edge,"toLabel",points),{x:100,y:68});const moved=points.map(p=>({x:p.x+40,y:p.y-20}));assert.deepEqual(edgeLabelPosition(edge,"label",moved),{x:160,y:0});});
test("label offsets round trip and reject invalid positions",()=>{const d=fixture();d.edges[0].labelOffsets={label:{x:20,y:-40},toLabel:{x:0,y:20}};assert.deepEqual(normalizeDocument(d).edges[0].labelOffsets,d.edges[0].labelOffsets);d.edges[0].labelOffsets.label.x=Infinity;assert.throws(()=>normalizeDocument(d));});

test("fractional label offsets survive normalization and placement",()=>{const d=fixture();d.edges[0].labelOffsets={label:{x:3.25,y:-7.5},fromLabel:{x:-1.5,y:2.75}};const e=normalizeDocument(d).edges[0];assert.deepEqual(e.labelOffsets,d.edges[0].labelOffsets);assert.deepEqual(edgeLabelPosition(e,"label",[{x:0,y:0},{x:100,y:0}]),{x:53.25,y:-15.5});});

test("PNG raster size doubles normal drawings and limits large ones",()=>{assert.deepEqual(rasterSize(640,480),{width:1280,height:960});const big=rasterSize(10000,10000);assert.ok(big.width*big.height<=16000000);const wide=rasterSize(100000,2);assert.ok(wide.width<=8192&&wide.height>=1);assert.throws(()=>rasterSize(0,100));});
