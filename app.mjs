/** @file app.mjs @brief Mermaid source editing, direct manipulation, persistence and export. */
import {TYPES,NODE_TYPES,EDGE_TYPES,parse,serialize,example,newId,detectType} from "./model.mjs?v=2.0.1";
import {snap,size,autoLayout,route,midpoint} from "./layout.mjs?v=2.0.1";
const NS="http://www.w3.org/2000/svg";
const STORAGE_KEY="modelium.next.v1";
const PREVIEW_URL="./preview.html?v=2.0.1";
const MERMAID_URL="./vendor/mermaid-11.16.1/mermaid.min.js";
const MAX_HISTORY=50,MAX_SOURCE=100000,MAX_COORD=12000;
const $=id=>document.getElementById(id),canvas=$("canvas"),source=$("source"),surface=$("surface"),frame=$("official");
let state={source:example("flow"),positions:Object.create(null),labels:Object.create(null)},graph=null,selection=null,connection=null,drag=null;
let undo=[],redo=[],timer=null,official=false,ready=false,storageBlocked=false,copying=false,lastSaved="",lastTap=null;
let previewLoading=false,previewBundle=null;
/** @brief Safely create an SVG element.
 * @param [in] tag Element name.
 * @param [in] attrs Attributes.
 * @param [in] value Text.
 * @return SVG element.
 */
function svg(tag,attrs={},value=""){
  const element=document.createElementNS(NS,tag);
  for(const [key,val] of Object.entries(attrs)){element.setAttribute(key,String(val));}
  element.textContent=value;return element;
}
/** @brief Set a status message without interpreting user markup.
 * @param [in] id Status element ID.
 * @param [in] value Message.
 * @param [in] error Error state.
 */
function status(id,value,error=false){$(id).textContent=value;$(id).classList.toggle("error",error);}
/** @brief Validate layout coordinates from an imported project.
 * @param [in] value Coordinate map.
 * @return Safe coordinate map.
 */
function coordinates(value){
  const out=Object.create(null);
  if(!value||typeof value!=="object"||Array.isArray(value))return out;
  for(const [id,p] of Object.entries(value).slice(0,1000)){
    if(/^[A-Za-z_][A-Za-z0-9_]*$/.test(id)&&p&&Number.isFinite(p.x)&&Number.isFinite(p.y)&&Math.abs(p.x)<=MAX_COORD&&Math.abs(p.y)<=MAX_COORD){out[id]={x:p.x,y:p.y};}
  }
  return out;
}
/** @brief Validate an imported project without touching the old editor's data.
 * @param [in] value Imported object.
 * @return Next project.
 */
function project(value){
  if(!value||value.version!==3||typeof value.source!=="string"||value.source.length>MAX_SOURCE)throw Error("Ver.2形式のJSONではありません。旧版のJSONは旧版で開いてください。");
  return {source:value.source,positions:coordinates(value.positions),labels:coordinates(value.labels)};
}
/** @brief Serialize the working state for undo and persistence.
 * @return State snapshot.
 */
function snapshot(){return JSON.stringify({version:3,...state});}
/** @brief Retain changed snapshots only.
 * @param [in] before Previous project snapshot.
 */
function remember(before){
  if(before===snapshot())return;
  undo.push(before);if(undo.length>MAX_HISTORY){undo.shift();}redo=[];
}
/** @brief Persist only when the project changed.
 */
function persist(){
  if(storageBlocked)return;
  try{const value=snapshot();if(value!==lastSaved){localStorage.setItem(STORAGE_KEY,value);lastSaved=value;}}
  catch{status("status","自動保存できません。JSONで保存してください。",true);}
}
/** @brief Restore a history state and refresh the editor.
 * @param [in,out] from Source stack.
 * @param [in,out] to Destination stack.
 */
function restore(from,to){
  flush();if(!from.length)return;
  to.push(snapshot());state=project(JSON.parse(from.pop()));source.value=state.source;selection=null;connection=null;rebuild();
}
/** @brief Populate an option list without unnecessarily replacing it.
 * @param [in] id Select element ID.
 * @param [in] values Value-to-label mapping.
 */
function options(id,values){
  const el=$(id),key=JSON.stringify(values);
  if(el.dataset.key===key)return;
  const previous=el.value;
  el.replaceChildren(...Object.entries(values).map(([value,name])=>{const o=document.createElement("option");o.value=value;o.textContent=name;return o;}));
  el.dataset.key=key;if(Object.hasOwn(values,previous)){el.value=previous;}
}
/** @brief Build diagram rectangles from persisted or generated positions.
 * @return Map of node geometry.
 */
function rectangles(){
  const layout=autoLayout(graph),map=new Map();
  for(const n of graph.nodes){
    const p=Object.hasOwn(state.positions,n.id)?state.positions[n.id]:layout.get(n.id);
    map.set(n.id,{...p,...size(n,graph.type),node:n,y:graph.type==="sequence"?40:p.y});
  }
  return map;
}
/** @brief Draw a label using SVG text, not HTML.
 * @param [in] parent Parent SVG group.
 * @param [in] x Horizontal center.
 * @param [in] y Baseline.
 * @param [in] value Label.
 * @param [in] attrs Extra attributes.
 */
function write(parent,x,y,value,attrs={}){
  parent.append(svg("text",{x,y,fill:"#252525","font-size":13,"font-family":"system-ui,sans-serif","text-anchor":"middle",...attrs},value));
}
/** @brief Build a clean marker definition.
 * @param [in] parent SVG root.
 */
function definitions(parent){
  const defs=svg("defs");
  for(const [id,d,fill,ref] of [["arrow","M1 1 L11 6 L1 11","none",11],["triangle","M1 1 L11 6 L1 11 Z","white",11],["diamond","M1 6 L6 1 L11 6 L6 11 Z","white",11],["filled","M1 6 L6 1 L11 6 L6 11 Z","#333",11]]){
    const marker=svg("marker",{id,viewBox:"0 0 12 12",refX:ref,refY:6,markerWidth:12,markerHeight:12,orient:"auto-start-reverse",markerUnits:"userSpaceOnUse"});
    marker.append(svg("path",{d,fill,stroke:"#333","stroke-width":1.2}));defs.append(marker);
  }
  parent.append(defs);
}
/** @brief Render a graphical node, including an optional connection port.
 * @param [in] r Node rectangle.
 * @param [in] interactive Whether to show editing controls.
 * @return SVG group.
 */
function nodeGraphic(r,interactive){
  const {x,y,w,h,node:n}=r,chosen=interactive&&selection?.kind==="node"&&selection.id===n.id;
  const g=svg("g",interactive?{class:"node","data-node":n.id}:{});
  const style={fill:"white",stroke:chosen?"#f97316":"#333","stroke-width":chosen?2.5:1.5};
  if(n.kind==="decision"){
    g.append(svg("polygon",{points:[x+w/2,y,x+w,y+h/2,x+w/2,y+h,x,y+h/2].join(" "),...style}));
  }else if(n.kind==="io"){
    g.append(svg("polygon",{points:[x+20,y,x+w,y,x+w-20,y+h,x,y+h].join(" "),...style}));
  }else if(["start","end"].includes(n.kind)){
    g.append(svg("circle",{cx:x+w/2,cy:y+h/2,r:15,stroke:style.stroke,"stroke-width":style["stroke-width"],fill:n.kind==="start"?"#333":"white"}));
    if(n.kind==="end"){g.append(svg("circle",{cx:x+w/2,cy:y+h/2,r:10,fill:"#333"}));}
  }else{
    g.append(svg("rect",{x,y,width:w,height:h,rx:["terminal","state"].includes(n.kind)?Math.min(18,h/2):0,...style}));
    if(graph.type==="class"){
      write(g,x+w/2,y+25,n.label,{"font-weight":"600"});
      g.append(svg("line",{x1:x,y1:y+36,x2:x+w,y2:y+36,stroke:"#333"}));
      n.members.forEach((m,i)=>write(g,x+10,y+54+i*18,m,{"text-anchor":"start","font-size":12}));
    }else if(graph.type==="sequence"&&n.kind==="actor"){
      g.append(svg("circle",{cx:x+w/2,cy:y+12,r:5,fill:"none",stroke:"#333"}),svg("path",{d:"M"+(x+w/2)+" "+(y+17)+"v12 m-10 -6 h20 m-10 6 l-8 9 m8 -9 l8 9",fill:"none",stroke:"#333"}));write(g,x+w/2,y+53,n.label);
    }else{
      write(g,x+w/2,y+h/2+5,n.label);
    }
  }
  if(n.kind==="decision"||n.kind==="io"){write(g,x+w/2,y+h/2+5,n.label);}
  if(interactive){
    const port=svg("circle",{cx:x+w+8,cy:y+h/2,r:6,fill:"white",stroke:"#f97316","stroke-width":2,class:"port","data-port":n.id});
    g.append(port);
  }
  return g;
}
/** @brief Render diagram content and optionally interaction affordances.
 * @param [in] parent SVG root.
 * @param [in] interactive Include hit targets and selection.
 * @return Drawing content group.
 */
function draw(parent,interactive){
  parent.replaceChildren();definitions(parent);
  const content=svg("g"),map=rectangles(),sequence=graph.type==="sequence";
  if(sequence){
    for(const r of map.values()){content.append(svg("line",{x1:r.x+r.w/2,x2:r.x+r.w/2,y1:r.y+r.h,y2:Math.max(220,190+graph.edges.length*60),stroke:"#777","stroke-dasharray":"6 4"}));}
  }
  const labels=[];
  graph.edges.forEach((e,i)=>{
    const a=map.get(e.from),b=map.get(e.to);if(!a||!b)return;
    const points=route(a,b,sequence,i),coords=points.map(p=>p.x+","+p.y).join(" "),chosen=interactive&&selection?.kind==="edge"&&selection.id===e.id;
    const attrs={points:coords,fill:"none",stroke:chosen?"#f97316":"#333","stroke-width":chosen?2.5:e.op==="==>"?3:1.5,"stroke-linejoin":"round"};
    if(e.op.includes("..")||e.op==="-.->"||e.op==="-->>"||e.op==="--)"){attrs["stroke-dasharray"]="6 4";}
    if(e.op.includes("<|")){attrs["marker-start"]="url(#triangle)";}
    else if(e.op.includes("|>")){attrs["marker-end"]="url(#triangle)";}
    else if(e.op.startsWith("o--")){attrs["marker-start"]="url(#diamond)";}
    else if(e.op.startsWith("*--")){attrs["marker-start"]="url(#filled)";}
    else if(e.op.endsWith(">")||e.op.endsWith(")")){attrs["marker-end"]="url(#arrow)";}
    const g=svg("g",interactive?{class:"edge","data-edge":e.id}:{});
    if(interactive){g.append(svg("polyline",{points:coords,fill:"none",stroke:"transparent","stroke-width":16}));}
    g.append(svg("polyline",attrs));content.append(g);
    if(e.label){
      const p=midpoint(points),offset=Object.hasOwn(state.labels,e.id)?state.labels[e.id]:{x:0,y:0};
      const text=svg("text",{x:p.x+offset.x,y:p.y-9+offset.y,fill:"#252525","font-size":13,"text-anchor":"middle","font-family":"system-ui,sans-serif",stroke:"white","stroke-width":4,"paint-order":"stroke",...(interactive?{"data-edge":e.id,"data-label":e.id,class:"edge-label"}:{})},e.label);
      labels.push(text);
    }
  });
  for(const r of map.values()){content.append(nodeGraphic(r,interactive));}
  content.append(...labels);parent.append(content);return content;
}
/** @brief Redraw the editable canvas and keep its full bounds reachable.
 */
function render(){
  if(!graph)return;
  const content=draw(canvas,true),box=content.getBBox();
  const left=Math.min(0,box.x-40),top=Math.min(0,box.y-40),w=Math.max(surface.clientWidth,box.x+box.width+60-left,360),h=Math.max(surface.clientHeight,box.y+box.height+60-top,300);
  canvas.setAttribute("viewBox",[left,top,w,h].join(" "));canvas.setAttribute("width",w);canvas.setAttribute("height",h);
}
/** @brief Synchronize editing affordances and current selection.
 */
function controls(){
  const editable=!!graph&&!official,type=detectType(state.source);
  if(type){$("type").value=type;options("nodeType",NODE_TYPES[type]);options("edgeType",EDGE_TYPES[type]);}
  for(const id of ["add","connect","reset"]){$(id).disabled=!editable;}
  $("remove").disabled=!editable||!selection;
  $("svgSave").disabled=!graph||!graph.nodes.length;$("pngCopy").disabled=!graph||!graph.nodes.length||copying;
  $("undo").disabled=!undo.length;$("redo").disabled=!redo.length;
  $("connect").setAttribute("aria-pressed",String(connection!==null));
  $("editView").disabled=!graph;
  $("editView").setAttribute("aria-pressed",String(!official));$("officialView").setAttribute("aria-pressed",String(official));
  canvas.hidden=official;frame.hidden=!official;
  const item=selection&&graph?(selection.kind==="node"?graph.nodes:graph.edges).find(n=>n.id===selection.id):null;
  $("inspector").hidden=!editable||!item;
  if(item){
    $("label").value=item.label;$("label").disabled=["start","end"].includes(item.kind);
    $("membersBox").hidden=!(graph.type==="class"&&selection.kind==="node");
    $("members").value=(item.members??[]).join("\n");
  }
}
/** @brief Send current source to the isolated official renderer.
 */
function preview(){
  if(!official)return;
  if(ready){
    frame.contentWindow.postMessage({kind:"render",source:detectType(state.source)?state.source:""},"*");
  }else if(!previewLoading){
    loadPreview();
  }
}
/** @brief Fetch the local preview shell and renderer through the PWA's controlled page.
 * @note The sandbox remains opaque; its renderer receives bytes by message, not by a network request.
 */
async function loadPreview(){
  previewLoading=true;
  status("status","Mermaidを読み込み中…");
  try{
    const responses=await Promise.all([fetch(PREVIEW_URL),fetch(MERMAID_URL)]);
    if(responses.some(response=>!response.ok))throw Error("同梱ファイルがありません。");
    const [html,bundle]=await Promise.all(responses.map(response=>response.text()));
    if(!bundle.trim())throw Error("Mermaid本体が空です。");
    previewBundle=bundle;
    frame.srcdoc=html;
  }catch(error){
    previewLoading=false;previewBundle=null;
    status("status","Mermaid読み込み失敗: "+error.message+" 再度プレビューを開いてください。",true);
  }
}
/** @brief Reparse without dropping unsupported Mermaid constructs.
 */
function rebuild(){
  try{
    graph=parse(state.source);
    if(selection&&!(selection.kind==="node"?graph.nodes:graph.edges).some(n=>n.id===selection.id)){selection=null;}
    if(!official){canvas.hidden=false;render();}
    status("codeStatus","双方向同期 · 基本構文");
  }catch(error){
    graph=null;selection=null;connection=null;official=true;status("codeStatus",error.message+" コードは保持されます。",true);
  }
  controls();preview();persist();
}
/** @brief Commit pending text editing before another operation.
 */
function flush(){
  if(timer!==null){clearTimeout(timer);timer=null;}
  if(source.value===state.source)return;
  const before=snapshot(),oldType=detectType(state.source),newType=detectType(source.value);
  if(source.value.length>MAX_SOURCE){status("codeStatus","コードは10万文字までです。",true);source.value=state.source;return;}
  state.source=source.value;
  if(oldType!==newType){state.positions=Object.create(null);state.labels=Object.create(null);}
  // Edge IDs are positional in Mermaid; retain offsets only for unchanged relations.
  try{
    const next=parse(state.source),old=graph;
    if(old){const mapped=Object.create(null),used=new Set();for(const e of next.edges){const match=old.edges.find(x=>!used.has(x.id)&&x.from===e.from&&x.to===e.to&&x.op===e.op&&x.label===e.label);if(match){used.add(match.id);if(Object.hasOwn(state.labels,match.id)){mapped[e.id]=state.labels[match.id];}}}state.labels=mapped;}
  }catch{}
  remember(before);rebuild();
}
/** @brief Apply a GUI operation transactionally and serialize its supported model.
 * @param [in] change Model mutation.
 */
function edit(change){
  flush();if(!graph||official)return;
  const before=snapshot(),next=structuredClone(graph);
  try{
    change(next);
    const code=serialize(next);parse(code);
    state.source=code;source.value=code;remember(before);rebuild();
  }catch(error){
    state=project(JSON.parse(before));source.value=state.source;rebuild();status("status",error.message,true);
  }
}
/** @brief Connect two nodes in the current diagram.
 * @param [in] from Source ID.
 * @param [in] to Destination ID.
 */
function connect(from,to){
  if(!from||!to||!graph)return;
  if(graph.type==="state"&&(from==="__end"||to==="__start")){status("status","開始へ入る線・終了から出る線は追加できません。",true);return;}
  edit(g=>{g.edges.push({id:"e"+g.edges.length,from,to,op:$("edgeType").value,label:g.type==="sequence"?"message":""});});
  connection=null;controls();
}
/** @brief Convert a screen pointer to SVG coordinates.
 * @param [in] event Pointer event.
 * @param [in] matrix Screen-to-document transform.
 * @return SVG point.
 */
function point(event,matrix=canvas.getScreenCTM().inverse()){
  const p=canvas.createSVGPoint();p.x=event.clientX;p.y=event.clientY;return p.matrixTransform(matrix);
}
/** @brief Clamp document coordinates for safe rendering and import.
 * @param [in] value Coordinate.
 * @return Bounded coordinate.
 */
function clamp(value){return Math.max(-MAX_COORD,Math.min(MAX_COORD,value));}
/** @brief Start inline editing of a label using the inspector.
 * @param [in] kind Selection kind.
 * @param [in] id Selected element.
 */
function select(kind,id){selection={kind,id};render();controls();}
/** @brief Remove a selected node or edge without leaving dangling relations.
 */
function remove(){
  if(!selection)return;
  const selected=selection;
  edit(g=>{
    if(selected.kind==="node"){
      g.nodes=g.nodes.filter(n=>n.id!==selected.id);g.edges=g.edges.filter(e=>e.from!==selected.id&&e.to!==selected.id);delete state.positions[selected.id];
    }else{g.edges=g.edges.filter(e=>e.id!==selected.id);}
    const offsets={};g.edges.forEach((e,i)=>{if(Object.hasOwn(state.labels,e.id)){offsets["e"+i]=state.labels[e.id];}e.id="e"+i;});state.labels=offsets;selection=null;
  });
}
/** @brief Download generated text without transmitting data.
 * @param [in] name Filename.
 * @param [in] mime Media type.
 * @param [in] value File content.
 */
function download(name,mime,value){
  const url=URL.createObjectURL(new Blob([value],{type:mime})),a=document.createElement("a");a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
}
/** @brief Export the editable diagram without grid or handles.
 * @return SVG source and dimensions.
 */
function exportDrawing(){
  flush();if(!graph||!graph.nodes.length)throw Error("編集図面がありません。");
  const root=svg("svg",{width:1,height:1});
  root.style.position="absolute";root.style.left="-20000px";document.body.append(root);
  try{
    const content=draw(root,false),box=content.getBBox(),x=box.x-30,y=box.y-30,w=Math.ceil(box.width+60),h=Math.ceil(box.height+60);
    root.setAttribute("viewBox",[x,y,w,h].join(" "));root.setAttribute("width",w);root.setAttribute("height",h);
    const background=svg("rect",{x,y,width:w,height:h,fill:"white"});root.insertBefore(background,content);root.removeAttribute("style");
    return {source:new XMLSerializer().serializeToString(root),w,h};
  }finally{root.remove();}
}
/** @brief Rasterize a clean SVG to a bounded PNG.
 * @param [in] drawing SVG export.
 * @return PNG promise.
 */
async function png(drawing){
  const url=URL.createObjectURL(new Blob([drawing.source],{type:"image/svg+xml;charset=utf-8"}));
  try{
    const image=new Image();await new Promise((resolve,reject)=>{image.onload=resolve;image.onerror=reject;image.src=url;});
    const scale=Math.min(2,8192/drawing.w,8192/drawing.h,Math.sqrt(16000000/(drawing.w*drawing.h))),out=document.createElement("canvas");
    out.width=Math.max(1,Math.floor(drawing.w*scale));out.height=Math.max(1,Math.floor(drawing.h*scale));
    const ctx=out.getContext("2d");if(!ctx)throw Error("画像生成に失敗しました。");
    ctx.drawImage(image,0,0,out.width,out.height);
    return await new Promise((resolve,reject)=>out.toBlob(blob=>blob?resolve(blob):reject(Error("PNG生成失敗")),"image/png"));
  }finally{URL.revokeObjectURL(url);}
}
source.addEventListener("input",()=>{if(timer!==null){clearTimeout(timer);}timer=setTimeout(()=>{timer=null;flush();},220);});
options("type",Object.fromEntries(Object.entries(TYPES).map(([id,t])=>[id,t[0]])));
$("type").onchange=()=>{const type=$("type").value;flush();if(detectType(state.source)===type)return;if(!confirm("図種を変更して新規作成しますか？")){$("type").value=detectType(state.source)??"flow";return;}newDrawing(type);};
/** @brief Start a new drawing of the selected type.
 * @param [in] type Diagram type.
 */
function newDrawing(type){
  const before=snapshot();state={source:example(type),positions:Object.create(null),labels:Object.create(null)};source.value=state.source;official=false;selection=null;connection=null;storageBlocked=false;remember(before);rebuild();
}
$("new").onclick=()=>{flush();if(confirm("新しい図面を作成しますか？")){newDrawing($("type").value);}};
$("editView").onclick=()=>{flush();if(graph){official=false;controls();render();}};
$("officialView").onclick=()=>{flush();official=true;controls();preview();};
window.addEventListener("message",event=>{
  if(event.source!==frame.contentWindow)return;
  if(event.data?.kind==="ready"&&previewLoading&&previewBundle!==null){
    frame.contentWindow.postMessage({kind:"initialize",bundle:previewBundle},"*");
    previewBundle=null;
  }else if(event.data?.kind==="renderer-ready"&&previewLoading){
    ready=true;previewLoading=false;
    status("status","Mermaid公式プレビュー");
    preview();
  }else if(event.data?.kind==="renderer-error"&&previewLoading){
    previewLoading=false;ready=false;previewBundle=null;
    status("status","Mermaid初期化失敗: "+String(event.data.message??"不明なエラー"),true);
  }
});
$("undo").onclick=()=>restore(undo,redo);$("redo").onclick=()=>restore(redo,undo);
$("add").onclick=()=>{
  edit(g=>{
    const kind=$("nodeType").value,id=newId(g,kind);
    if(["start","end"].includes(kind)){
      const other=g.nodes.find(n=>n.kind==="state");if(!other)throw Error("先に状態を追加してください。");
      g.nodes.push({id,kind,label:NODE_TYPES[g.type][kind],members:[]});
      g.edges.push({id:"e"+g.edges.length,from:kind==="start"?id:other.id,to:kind==="start"?other.id:id,op:"-->",label:""});
    }else{g.nodes.push({id,kind,label:NODE_TYPES[g.type][kind],members:[]});}
    selection={kind:"node",id};
  });
};
$("connect").onclick=()=>{flush();if(!graph||official)return;connection=connection===null?"":null;status("status",connection===null?"接続を終了":"接続元と接続先の図形を順にクリック");controls();};
$("remove").onclick=remove;
$("reset").onclick=()=>{flush();if(!graph)return;const before=snapshot();state.positions=Object.create(null);state.labels=Object.create(null);remember(before);render();controls();persist();};
$("apply").onclick=()=>{if(!selection)return;const selected=selection,value=$("label").value,members=$("members").value;edit(g=>{const item=(selected.kind==="node"?g.nodes:g.edges).find(n=>n.id===selected.id);if(!item)return;if(!["start","end"].includes(item.kind)){item.label=value;}if(g.type==="class"&&selected.kind==="node"){item.members=members.split(/\r?\n/).filter(Boolean);}});};
canvas.addEventListener("pointerdown",e=>{
  if(e.button!==0||drag)return;
  flush();if(!graph||official)return;
  const port=e.target.closest("[data-port]")?.dataset.port,node=e.target.closest("[data-node]")?.dataset.node,edge=e.target.closest("[data-edge]")?.dataset.edge,label=e.target.closest("[data-label]")?.dataset.label;
  if(connection!==null&&node){if(connection){connect(connection,node);}else{connection=node;select("node",node);status("status","接続先を選択");}return;}
  if(port){drag={kind:"connect",id:port,pointer:e.pointerId};canvas.setPointerCapture(e.pointerId);return;}
  if(node||edge){
    const matrix=canvas.getScreenCTM().inverse(),p=point(e,matrix),id=node??edge,kind=node?"node":"edge";
    selection={kind,id};
    if(node||label){
      const origin=node?rectangles().get(node):Object.hasOwn(state.labels,id)?state.labels[id]:{x:0,y:0};
      drag={kind:node?"node":"label",id,start:p,matrix,origin:{x:origin.x,y:origin.y},before:snapshot(),pointer:e.pointerId,moved:false};
      canvas.setPointerCapture(e.pointerId);
    }
    render();controls();
  }else{selection=null;render();controls();}
});
canvas.addEventListener("pointermove",e=>{
  if(!drag||drag.pointer!==e.pointerId||drag.kind==="connect")return;
  const p=point(e,drag.matrix),dx=p.x-drag.start.x,dy=p.y-drag.start.y;
  if(!drag.moved&&Math.hypot(dx,dy)<4)return;
  drag.moved=true;
  if(drag.kind==="node"){state.positions[drag.id]={x:Math.max(0,clamp(snap(drag.origin.x+dx))),y:graph.type==="sequence"?40:Math.max(0,clamp(snap(drag.origin.y+dy)))};}
  else{state.labels[drag.id]={x:clamp(drag.origin.x+dx),y:clamp(drag.origin.y+dy)};}
  render();
});
canvas.addEventListener("pointerup",e=>{
  if(!drag||drag.pointer!==e.pointerId)return;
  const d=drag;drag=null;
  if(d.kind==="connect"){const hit=document.elementsFromPoint(e.clientX,e.clientY).map(el=>el.closest("[data-node]")?.dataset.node).find(Boolean);if(hit){connect(d.id,hit);}}
  else if(d.moved){lastTap=null;remember(d.before);persist();controls();}
  else{const now=performance.now();if(lastTap?.id===d.id&&lastTap.kind===d.kind&&now-lastTap.time<420){lastTap=null;$("label").focus();$("label").select();}else{lastTap={id:d.id,kind:d.kind,time:now};}}
});
for(const type of ["pointercancel","lostpointercapture"]){canvas.addEventListener(type,e=>{if(drag?.pointer!==e.pointerId)return;const d=drag;drag=null;lastTap=null;if(d.before){state=project(JSON.parse(d.before));rebuild();}});}
canvas.addEventListener("dblclick",e=>{const n=e.target.closest("[data-node]")?.dataset.node,k=e.target.closest("[data-edge]")?.dataset.edge;if(n||k){select(n?"node":"edge",n??k);$("label").focus();$("label").select();}});
$("open").onclick=()=>$("file").click();
$("label").addEventListener("keydown",e=>{if(e.key==="Enter"&&!e.isComposing){e.preventDefault();$("apply").click();}});
$("file").onchange=async e=>{
  const file=e.target.files[0];e.target.value="";if(!file)return;
  try{
    if(file.size>2000000)throw Error("ファイルが大きすぎます。");
    const value=await file.text(),next=file.name.toLowerCase().endsWith(".json")?project(JSON.parse(value)):project({version:3,source:value});
    flush();if(!confirm("現在の図面を置き換えますか？"))return;
    const before=snapshot();state=next;source.value=next.source;selection=null;connection=null;official=false;storageBlocked=false;remember(before);rebuild();
  }catch(error){status("status",error.message,true);}
};
$("save").onclick=()=>{flush();download("modelium.json","application/json",JSON.stringify(JSON.parse(snapshot()),null,2));};
$("sourceSave").onclick=()=>{flush();download("modelium.mmd","text/plain;charset=utf-8",state.source);};
$("svgSave").onclick=()=>{try{download("modelium.svg","image/svg+xml",exportDrawing().source);}catch(error){status("status",error.message,true);}};
$("pngCopy").onclick=async()=>{
  if(copying)return;copying=true;controls();
  try{
    if(!navigator.clipboard?.write||typeof ClipboardItem!=="function")throw Error("PNGコピー非対応のブラウザです。");
    const blob=png(exportDrawing());blob.catch(()=>{});await navigator.clipboard.write([new ClipboardItem({"image/png":blob})]);status("status","PNGをコピーしました。");
  }catch(error){status("status","PNGコピー失敗: "+(error.message??"許可を確認してください。"),true);}
  finally{copying=false;controls();}
};
document.addEventListener("keydown",e=>{
  if(e.target.closest("input,textarea,select"))return;
  if(e.key==="Delete"){e.preventDefault();remove();}
  if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==="z"){e.preventDefault();restore(e.shiftKey?redo:undo,e.shiftKey?undo:redo);}
  if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==="s"){e.preventDefault();$("save").click();}
  if(e.key==="Escape"){if(drag){const d=drag;drag=null;if(d.before){state=project(JSON.parse(d.before));rebuild();}if(canvas.hasPointerCapture(d.pointer)){canvas.releasePointerCapture(d.pointer);}}connection=null;selection=null;render();controls();}
});
try{const saved=localStorage.getItem(STORAGE_KEY);if(saved){state=project(JSON.parse(saved));lastSaved=saved;}}
catch{storageBlocked=true;status("status","以前の自動保存を保護しています。JSON保存してください。",true);}
source.value=state.source;rebuild();
window.addEventListener("resize",()=>{if(graph&&!official){render();}});
window.addEventListener("pagehide",flush);

/** @brief Register the versioned offline shell on supported secure origins. */
function registerOfflineSupport(){
  if(!("serviceWorker" in navigator)||!window.isSecureContext)return;
  navigator.serviceWorker.register("./sw.js",{scope:"./",updateViaCache:"none"}).catch(error=>console.warn("Offline support:",error));
}
registerOfflineSupport();
