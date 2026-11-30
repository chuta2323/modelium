/** @file app.mjs @brief SVG rendering, direct manipulation and local file operations. */
import {SHAPES, PALETTE_GROUPS, EDGES, createDocument, normalizeDocument, importLegacyDrawing, deleteItems, nodeTextField, nodeTextBounds, edgePath, nodePorts, nearestPort, edgeLabelPosition, rasterSize} from "./core.mjs?v=1.1.0";

const NS = "http://www.w3.org/2000/svg";
const STORAGE_KEY = "modelium.document.v2";
const LEGACY_STORAGE_KEY = "modelium.document.v1";
const GRID_SIZE = 20;
const HISTORY_LIMIT = 100;
const HISTORY_CHAR_LIMIT = 16000000;
const $ = id => document.getElementById(id);
const canvas = $("canvas");
let doc = createDocument();
let deferredMigration = false, storageBlocked = false, lastSaved = null;
let selection = new Set();
let undo = [], redo = [];
let source = null, gesture = null;
let view = {x:0,y:0,scale:1};
let inlineEdit = null, lastTap = null, tapStart = null;
let targetPort = null, hoverNode = null;
const nodeElements=new Map(), edgeElements=new Map(), labelElements=new Map(), routeCache=new Map();

/** @brief Create a safe SVG element.
 * @param [in] tag Element name.
 * @param [in] attrs SVG attributes.
 * @param [in] content Text content.
 * @return SVG element.
 */
function svg(tag, attrs={}, content="") {
  const el=document.createElementNS(NS,tag);
  for (const [key,value] of Object.entries(attrs)) { el.setAttribute(key,String(value)); }
  el.textContent=content;
  return el;
}
/** @brief Serialize the document.
 * @return JSON.
 */
function snapshot() { return JSON.stringify(doc); }
/** @brief Retain bounded history, including one large snapshot when necessary.
 * @param [in,out] stack History stack.
 * @param [in] state Serialized drawing.
 */
function pushHistory(stack,state) {
  stack.push(state);
  let chars=stack.reduce((total,value)=>total+value.length,0);
  while (stack.length>1&&(stack.length>HISTORY_LIMIT||chars>HISTORY_CHAR_LIMIT)) { chars-=stack.shift().length; }
}

/** @brief Record only actual document changes.
 * @param [in] before Previous document snapshot.
 */
function history(before) {
  if (before===snapshot()) return;
  pushHistory(undo,before);
  redo=[];
}

/** @brief Persist changed data without overwriting an unreadable autosave. */
function persist() {
  const state=snapshot(),status=$("status");
  if (storageBlocked) {
    status.textContent="旧自動保存を保護中：JSON保存してください";
    status.classList.add("error");
  } else {
    try {
      if (deferredMigration&&state===JSON.stringify(createDocument())) {
        status.textContent="旧図面は保持済み・未移行";
      } else {
        if (state!==lastSaved) { localStorage.setItem(STORAGE_KEY,state);lastSaved=state; }
        deferredMigration=false;
        status.textContent="ブラウザ内保存済み";
      }
      status.classList.remove("error");
    } catch {
      status.textContent="自動保存不可：JSON保存してください";
      status.classList.add("error");
    }
  }
  $("undo").disabled=!undo.length;
  $("redo").disabled=!redo.length;
  $("delete").disabled=!selection.size;
  $("duplicate").disabled=!doc.nodes.some(n=>selection.has(n.id))&&!doc.edges.some(e=>selection.has(e.id)&&e.from===null&&e.to===null);
}
/** @brief Apply a document edit and refresh the editor.
 * @param [in] change Mutation callback.
 */
function edit(change) {
  const before=snapshot();
  change();
  history(before);
  refresh();
}
/** @brief Restore the most recent history entry.
 * @param [in,out] from Source stack.
 * @param [in,out] to Destination stack.
 */
function restore(from,to) {
  if (!from.length) return;
  pushHistory(to,snapshot());
  doc=JSON.parse(from.pop());
  selection.clear();clearConnectionState();
  refresh();
}
/** @brief Create reusable SVG definitions. */
function definitions() {
  const pattern=svg("pattern",{id:"dots",width:GRID_SIZE,height:GRID_SIZE,patternUnits:"userSpaceOnUse"});
  pattern.append(svg("circle",{cx:1,cy:1,r:.85,fill:"#d5d5d5"}));
  $("defs").append(pattern);
  const marks={arrow:["M1 1 L11 6 L1 11","none"],triangle:["M1 1 L11 6 L1 11 Z","white"],diamond:["M1 6 L6 1 L11 6 L6 11 Z","white"],filled:["M1 6 L6 1 L11 6 L6 11 Z","#333"]};
  for (const [id,[d,fill]] of Object.entries(marks)) {
    const marker=svg("marker",{id,viewBox:"0 0 12 12",refX:11,refY:6,markerWidth:12,markerHeight:12,orient:"auto-start-reverse",markerUnits:"userSpaceOnUse"});
    marker.append(svg("path",{d,fill,stroke:"#333","stroke-width":1.2}));
    $("defs").append(marker);
  }
}
/** @brief Draw a UML shape in local coordinates.
 * @param [in] n Node.
 * @return SVG group.
 */
function graphic(n) {
  const g=svg("g");
  const w=n.w,h=n.h;
  const style={fill:"white",stroke:"#333","stroke-width":1.4};
  const rect=(x,y,width,height,rx=0)=>svg("rect",{x,y,width,height,rx,...style});
  const line=(x1,y1,x2,y2)=>svg("line",{x1,y1,x2,y2,stroke:"#333","stroke-width":1.4});
  const label=(x,y,content,anchor="middle",bold=false)=>svg("text",{x,y,"text-anchor":anchor,"font-family":"system-ui,sans-serif","font-size":12,fill:"#252525","font-weight":bold?600:400,"pointer-events":"none"},content);
  const lines=(content,x,y,count)=>String(content||"").split("\n").slice(0,Math.max(0,count)).forEach((s,i)=>g.append(label(x,y+15*i,s,"start")));
  if (n.type==="class"||n.type==="interface") {
    const head=n.type==="interface"?40:26,mid=head+(h-head)/2;
    g.append(rect(0,0,w,h),line(0,head,w,head),line(0,mid,w,mid));
    if (n.type==="interface") { g.append(label(w/2,14,"«interface»")); }
    g.append(label(w/2,head-8,n.label,"middle",true));
    lines(n.attributes,7,head+15,Math.floor((mid-head-3)/15));
    lines(n.operations,7,mid+15,Math.floor((h-mid-3)/15));
  } else if (n.type==="usecase") {
    g.append(svg("ellipse",{cx:w/2,cy:h/2,rx:w/2,ry:h/2,...style}),label(w/2,h/2+4,n.label));
  } else if (n.type==="decision") {
    g.append(svg("polygon",{points:[w/2,0,w,h/2,w/2,h,0,h/2].join(" "),...style}),label(w/2,h/2+4,n.label));
  } else if (n.type==="actor") {
    g.append(svg("rect",{width:w,height:h,fill:"transparent"}),svg("circle",{cx:w/2,cy:h*.15,r:Math.min(w,h)*.13,...style}),line(w/2,h*.28,w/2,h*.62),line(w*.18,h*.42,w*.82,h*.42),line(w/2,h*.62,w*.2,h*.82),line(w/2,h*.62,w*.8,h*.82),label(w/2,h-2,n.label));
  } else if (n.type==="start"||n.type==="end") {
    g.append(svg("ellipse",{cx:w/2,cy:h/2,rx:w/2-1,ry:h/2-1,...style,fill:n.type==="start"?"#333":"white"}));
    if (n.type==="end") { g.append(svg("ellipse",{cx:w/2,cy:h/2,rx:w/2-5,ry:h/2-5,fill:"#333"})); }
  } else if (n.type==="fork") {
    g.append(svg("rect",{width:w,height:h,fill:"#333"}));
  } else if (n.type==="package") {
    g.append(svg("path",{d:"M0 14 V0 H"+w*.43+" L"+w*.5+" 14 H"+w+" V"+h+" H0 Z",...style}),line(0,14,w,14),label(w/2,h/2+8,n.label));
  } else if (n.type==="note") {
    g.append(svg("path",{d:"M0 0 H"+(w-15)+" L"+w+" 15 V"+h+" H0 Z",...style}),svg("path",{d:"M"+(w-15)+" 0 V15 H"+w,fill:"none",stroke:"#333"}));
    lines(n.label,8,19,Math.floor((h-4)/15));
  } else if (n.type==="terminal") {
    g.append(rect(0,0,w,h,Math.min(w,h)/2),label(w/2,h/2+4,n.label));
  } else if (n.type==="process"||n.type==="subprocess") {
    g.append(rect(0,0,w,h),label(w/2,h/2+4,n.label));
    if (n.type==="subprocess") { const inset=Math.min(12,w/4);g.append(line(inset,0,inset,h),line(w-inset,0,w-inset,h)); }
  } else if (n.type==="io") {
    const slant=Math.min(20,w/4);
    g.append(svg("polygon",{points:[slant,0,w,0,w-slant,h,0,h].join(" "),...style}),label(w/2,h/2+4,n.label));
  } else if (n.type==="component") {
    g.append(rect(0,0,w,h),rect(w-30,8,20,24),rect(w-34,12,8,5),rect(w-34,22,8,5),label(w/2,h/2+8,n.label));
  } else {
    g.append(rect(0,0,w,h,12),label(w/2,h/2+4,n.label));
  }
  return g;
}
/** @brief Render an edge using node geometry.
 * @param [in] e Edge.
 * @param [in] nodes Node lookup map.
 * @param [in] interactive Include selection and hit area.
 * @param [in] points Optional precomputed route.
 * @return SVG group.
 */
function edgeGraphic(e,nodes,interactive,points=edgePath(e,nodes)) {
  const g=svg("g",interactive?{"data-id":e.id,class:"edge"}:{});
  const coords={points:points.map(p=>p.x+","+p.y).join(" ")};
  const selected=interactive&&selection.has(e.id);
  const stroke={...coords,stroke:selected?"#f97316":"#333","stroke-width":selected?2.5:1.5,fill:"none"};
  if (["dependency","realization"].includes(e.type)) { stroke["stroke-dasharray"]="6 4"; }
  if (["directed","dependency","flow"].includes(e.type)) { stroke["marker-end"]="url(#arrow)"; }
  if (["generalization","realization"].includes(e.type)) { stroke["marker-end"]="url(#triangle)"; }
  if (e.type==="aggregation"||e.type==="composition") { stroke["marker-start"]="url(#"+(e.type==="aggregation"?"diamond":"filled")+")"; }
  if (interactive) { g.append(svg("polyline",{...coords,fill:"none",stroke:"transparent","stroke-width":16})); }
  g.append(svg("polyline",{...stroke,"stroke-linejoin":"round","stroke-linecap":"round"}));
  return g;
}

/** @brief Render connector labels above the shapes and below editing handles.
 * @param [in] e Edge.
 * @param [in] nodes Node lookup.
 * @param [in] interactive Include editing targets.
 * @param [in] points Optional precomputed route.
 * @return SVG group.
 */
function edgeLabels(e,nodes,interactive,points=edgePath(e,nodes)) {
  const g=svg("g",interactive?{"data-id":e.id,class:"edge"}:{});
  for (const key of ["fromLabel","label","toLabel"]) {
    const t=e[key];
    if (!t) continue;
    const p=edgeLabelPosition(e,key,points);
    g.append(svg("text",{...(interactive?{"data-text-key":key,class:"edge-label"}:{}),x:p.x,y:p.y,"text-anchor":"middle","font-size":12,"font-family":"system-ui,sans-serif",fill:"#252525",stroke:"white","stroke-width":3,"paint-order":"stroke"},t));
  }
  return g;
}
/** @brief Show draggable endpoints, bends and segment insertion handles.
 * @param [in] e Edge.
 * @param [in] nodes Node lookup.
 * @param [in] path Optional precomputed route.
 */
function renderEdgeHandles(e,nodes,path=edgePath(e,nodes)) {
  const r=5/view.scale,g=$("overlay");
  for (let i=0;i<path.length;i++) {
    const p=path[i],endpoint=i===0||i===path.length-1;
    g.append(svg("rect",{x:p.x-r,y:p.y-r,width:r*2,height:r*2,rx:endpoint?0:r*.4,fill:"white",stroke:"#f97316","stroke-width":1.5/view.scale,class:"edge-handle","data-edge-handle":e.id,"data-index":i,"data-kind":endpoint?"endpoint":"bend"}));
  }
  for (let i=0;i<path.length-1;i++) {
    const a=path[i],b=path[i+1];
    if (Math.hypot(b.x-a.x,b.y-a.y)*view.scale<24) continue;
    g.append(svg("circle",{cx:(a.x+b.x)/2,cy:(a.y+b.y)/2,r:r*.75,fill:"#f97316",stroke:"white","stroke-width":1/view.scale,class:"edge-handle","data-edge-handle":e.id,"data-index":i,"data-kind":"insert"}));
  }
}

/** @brief Snap a free point to the editing grid.
 * @param [in] p Document point.
 * @return Snapped point.
 */
function snapPoint(p) { return {x:grid(p.x),y:grid(p.y)}; }

/** @brief Resolve a pointer to a visible port or the nearest port on a hit node.
 * @param [in] event Pointer event.
 * @param [in] allowInterior Whether to accept clicks inside the node.
 * @param [in] radius Hit tolerance in screen pixels.
 * @return Node and port identifiers, or null.
 */
function portUnderPointer(event,allowInterior=true,radius=12) {
  const p=point(event),hits=document.elementsFromPoint(event.clientX,event.clientY);
  for (const el of hits) {
    const handle=el.closest?.("[data-port]");
    if (handle) return {id:handle.dataset.port,port:handle.dataset.anchor};
  }
  let best=null,distance=radius/view.scale;
  for (let i=doc.nodes.length-1;i>=0;i--) {
    const n=doc.nodes[i];
    if (p.x<n.x-distance||p.x>n.x+n.w+distance||p.y<n.y-distance||p.y>n.y+n.h+distance) continue;
    const candidate=nearestPort(n,p),d=Math.hypot(candidate.x-p.x,candidate.y-p.y);
    if (d<distance) { best={id:n.id,port:candidate.id};distance=d; }
  }
  if (best||!allowInterior) return best;
  const id=hits.map(el=>el.closest?.(".node")?.dataset.id).find(Boolean);
  const n=doc.nodes.find(n=>n.id===id);
  return n?{id,port:nearestPort(n,p).id}:null;
}

/** @brief Clear transient connection and hover state. */
function clearConnectionState() { source=null;targetPort=null;hoverNode=null; }

/** @brief Insert or move an edge handle as one undoable gesture.
 * @param [in] handle SVG handle.
 * @param [in] event Pointer event.
 */
function beginEdgeHandle(handle,event) {
  const e=doc.edges.find(item=>item.id===handle.dataset.edgeHandle);
  const path=edgePath(e,new Map(doc.nodes.map(n=>[n.id,n])));
  const kind=handle.dataset.kind,index=Number(handle.dataset.index);
  if (kind==="bend"&&event.altKey) {
    edit(()=>{e.points=path.slice(1,-1);e.points.splice(index-1,1);e.route="straight";});
    return;
  }
  if (kind==="insert"&&path.length>=202) return;
  gesture={type:"edgeHandle",id:e.id,kind,index,start:point(event),path,before:snapshot(),moved:false,pointerId:event.pointerId};
  canvas.setPointerCapture(event.pointerId);
}

/** @brief Render only connection ports; hovering must not rebuild diagram objects. */
function renderPorts() {
  const layer=$("connectionPorts");
  layer.replaceChildren();
  if (gesture?.type==="pan"||gesture?.type==="move"||gesture?.type==="resize") return;
  for (const n of doc.nodes) {
    const selected=selection.size===1&&selection.has(n.id);
    if (!selected&&hoverNode!==n.id&&source!==n.id&&targetPort?.id!==n.id) continue;
    for (const anchor of nodePorts(n)) {
      const active=targetPort?.id===n.id&&targetPort.port===anchor.id;
      layer.append(svg("circle",{cx:anchor.x,cy:anchor.y,r:(active?5.5:4)/view.scale,fill:active?"#f97316":"white",stroke:"#f97316","stroke-width":1.5/view.scale,class:"port","data-port":n.id,"data-anchor":anchor.id}));
    }
  }
}

/** @brief Reveal ports on hover, retaining the current selection.
 * @param [in] event Pointer event.
 */
function updateHoverPorts(event) {
  if (event.pointerType==="touch") return;
  const near=portUnderPointer(event,false,9);
  const hit=document.elementsFromPoint(event.clientX,event.clientY).map(el=>el.closest?.(".node")?.dataset.id).find(Boolean);
  const next=near?.id??hit??null;
  const changed=next!==hoverNode||near?.id!==targetPort?.id||near?.port!==targetPort?.port;
  if (!changed) return;
  hoverNode=next;targetPort=near;
  renderPorts();
}

/** @brief Clear hover-only connection affordances. */
function clearHoverPorts() {
  if (hoverNode===null&&targetPort===null) return;
  hoverNode=null;targetPort=null;
  renderPorts();
}

/** @brief Update one SVG layer while retaining unchanged elements and order.
 * @param [in] layer SVG group.
 * @param [in,out] cache Element records by item ID.
 * @param [in] items Ordered items.
 * @param [in] signature Content signature function.
 * @param [in] create Element factory.
 */
function syncLayer(layer,cache,items,signature,create) {
  const keep=new Set();
  for (let i=0;i<items.length;i++) {
    const item=items[i],key=signature(item);
    keep.add(item.id);
    let entry=cache.get(item.id);
    if (!entry||entry.key!==key) {
      const element=create(item);
      if (entry) { entry.element.replaceWith(element); }
      entry={key,element};cache.set(item.id,entry);
    }
    const current=layer.children[i];
    if (current!==entry.element) { layer.insertBefore(entry.element,current??null); }
  }
  for (const [id,entry] of cache) {
    if (!keep.has(id)) { entry.element.remove();cache.delete(id); }
  }
}

/** @brief Identify route-relevant geometry independently of text and selection.
 * @param [in] edge Connector.
 * @param [in] nodes Node lookup.
 * @return Geometry signature.
 */
function routeKey(edge,nodes) {
  const geometry=id=>{
    const n=nodes.get(id);
    return n?[n.id,n.type,n.x,n.y,n.w,n.h]:null;
  };
  return JSON.stringify([geometry(edge.from),geometry(edge.to),edge.fromPort,edge.toPort,edge.start,edge.end,edge.route,edge.points]);
}

/** @brief Recalculate changed paths and synchronize only changed SVG elements.
 * @param [in] nodes Node lookup.
 */
function renderDocument(nodes) {
  const keep=new Set();
  for (const e of doc.edges) {
    keep.add(e.id);
    const key=routeKey(e,nodes);
    if (routeCache.get(e.id)?.key!==key) { routeCache.set(e.id,{key,points:edgePath(e,nodes)}); }
  }
  for (const id of routeCache.keys()) { if (!keep.has(id)) { routeCache.delete(id); } }
  syncLayer($("edges"),edgeElements,doc.edges,e=>JSON.stringify([routeCache.get(e.id).key,e.type,selection.has(e.id)]),e=>edgeGraphic(e,nodes,true,routeCache.get(e.id).points));
  syncLayer($("nodes"),nodeElements,doc.nodes,n=>JSON.stringify(n),n=>{
    const g=svg("g",{transform:"translate("+n.x+" "+n.y+")",class:"node","data-id":n.id});
    g.append(graphic(n));return g;
  });
  syncLayer($("edgeLabels"),labelElements,doc.edges.filter(e=>e.label||e.fromLabel||e.toLabel),e=>JSON.stringify([routeCache.get(e.id).key,e.label,e.fromLabel,e.toLabel,e.labelOffsets]),e=>edgeLabels(e,nodes,true,routeCache.get(e.id).points));
}

/** @brief Update viewport transforms without rebuilding diagram geometry. */
function renderViewport() {
  $("world").setAttribute("transform","translate("+view.x+" "+view.y+") scale("+view.scale+")");
  $("dots").setAttribute("patternTransform","translate("+view.x+" "+view.y+") scale("+view.scale+")");
  $("zoom").textContent=Math.round(view.scale*100)+"%";
}

/** @brief Draw temporary editing handles and connection previews.
 * @param [in] map Node lookup.
 */
function renderOverlay(map) {
  const p=doc;
  $("overlay").replaceChildren();
  for (const n of p.nodes) {
    if (selection.has(n.id)||source===n.id) {
      const overlay=svg("g",{transform:"translate("+n.x+" "+n.y+")"});
      const color="#f97316",r=5/view.scale;
      overlay.append(svg("rect",{x:-2,y:-2,width:n.w+4,height:n.h+4,fill:"none",stroke:color,"stroke-width":1.5/view.scale,"pointer-events":"none"}));
      if (selection.size===1) {
        overlay.append(svg("rect",{x:n.w+9/view.scale,y:n.h+9/view.scale,width:r*2,height:r*2,fill:"white",stroke:color,class:"resize","data-resize":n.id}));
      }
      $("overlay").append(overlay);
    }
  }
  if (selection.size===1) {
    const e=p.edges.find(e=>selection.has(e.id));
    if (e) { renderEdgeHandles(e,map,routeCache.get(e.id)?.points); }
  }
  renderPorts();
  if (gesture?.type==="connect") {
    const n=map.get(gesture.id),q=gesture.current;
    if (n&&q) {
      const points=edgePath({from:n.id,fromPort:gesture.port,to:targetPort?.id??null,toPort:targetPort?.port,end:q,route:$("edgeRoute").value},map);
      $("overlay").append(svg("polyline",{points:points.map(p=>p.x+","+p.y).join(" "),fill:"none",stroke:"#f97316","stroke-width":2/view.scale,"stroke-dasharray":"5 4","pointer-events":"none"}));
    }
  }
  positionInlineEditor();
}

/** @brief Refresh drawing layers and viewport.
 * @param [in] viewOnly Whether document geometry remains unchanged.
 */
function render(viewOnly=false) {
  renderViewport();
  const map=new Map(doc.nodes.map(n=>[n.id,n]));
  if (!viewOnly) { renderDocument(map); }
  renderOverlay(map);
  $("delete").disabled=!selection.size;
  $("duplicate").disabled=!doc.nodes.some(n=>selection.has(n.id))&&!doc.edges.some(e=>selection.has(e.id)&&e.from===null&&e.to===null);
}

/** @brief Determine the text editor geometry for a selected item.
 * @param [in] item Node or edge.
 * @param [in] key Text field.
 * @return Document-space bounds.
 */
function textBounds(item,key) {
  if (Object.hasOwn(item,"from")) {
    const points=edgePath(item,new Map(doc.nodes.map(n=>[n.id,n])));
    const pos=edgeLabelPosition(item,key,points),width=key==="label"?180:90;
    return {x:pos.x-width/2,y:pos.y-16,w:width,h:24,multiline:false,align:"center"};
  }
  return nodeTextBounds(item,key);
}

/** @brief Place the HTML text input over its SVG text compartment. */
function positionInlineEditor() {
  if (!inlineEdit) return;
  const {input,item,key}=inlineEdit,b=textBounds(item,key);
  const width=Math.max(48,b.w*view.scale),height=Math.max(b.multiline?44:26,b.h*view.scale);
  const left=b.x*view.scale+view.x+(b.w*view.scale-width)/2;
  const top=b.y*view.scale+view.y+(b.h*view.scale-height)/2;
  Object.assign(input.style,{left:left+"px",top:top+"px",width:width+"px",height:height+"px",fontSize:Math.max(12,12*view.scale)+"px",lineHeight:Math.max(15,15*view.scale)+"px",textAlign:b.align});
}

/** @brief Finish a text edit, recording only one undo step.
 * @param [in] commit Whether to apply the edited value.
 */
function finishInlineEdit(commit) {
  if (!inlineEdit) return;
  const {input,item,key}=inlineEdit;
  inlineEdit=null;
  const before=snapshot(),value=input.value;
  input.remove();
  if (commit) {
    item[key]=value;
    history(before);
  }
  render();persist();
  // Keep an already visible property field synchronized without replacing controls.
  const field=$("properties").querySelector('[data-property="'+key+'"]');
  if (field) { field.value=item[key]??""; }
}

/** @brief Start direct editing on a node compartment or edge label.
 * @param [in] id Selected item identifier.
 * @param [in] key Text field to edit.
 */
function startInlineEdit(id,key) {
  if (!key) return;
  finishInlineEdit(true);
  const p=doc,item=p.nodes.find(n=>n.id===id)||p.edges.find(e=>e.id===id);
  if (!item) return;
  const b=textBounds(item,key);
  const input=document.createElement(b.multiline?"textarea":"input");
  input.className="inline-editor";
  input.setAttribute("aria-label",({label:"テキスト",attributes:"属性",operations:"操作",fromLabel:"接続元の多重度",toLabel:"接続先の多重度"})[key]);
  input.maxLength=key==="attributes"||key==="operations"?4000:key.endsWith("Label")?100:1000;
  input.value=item[key]??"";
  if (b.multiline) { input.wrap="off"; }
  selection=new Set([id]);source=null;render();properties();
  inlineEdit={input,item,key};
  $("surface").append(input);positionInlineEditor();
  input.addEventListener("keydown",e=>{
    if (e.isComposing||e.keyCode===229) return;
    if (e.key==="Escape") { e.preventDefault();e.stopPropagation();finishInlineEdit(false);canvas.focus(); }
    else if (e.key==="Enter"&&(!b.multiline||e.ctrlKey||e.metaKey)) {
      e.preventDefault();e.stopPropagation();finishInlineEdit(true);canvas.focus();
    }
  });
  input.addEventListener("blur",()=>finishInlineEdit(true));
  input.focus({preventScroll:true});input.select();
}

/** @brief Recognize a stationary second tap without relying on replaced SVG nodes.
 * @param [in] e Pointer release event.
 * @param [in] tap Original pointer target.
 */
function handleTextTap(e,tap) {
  if (!tap||tap.pointerId!==e.pointerId||Math.hypot(e.clientX-tap.x,e.clientY-tap.y)>6) {
    lastTap=null;return;
  }
  const now=performance.now();
  if (lastTap&&lastTap.id===tap.id&&lastTap.key===tap.key&&now-lastTap.time<420&&Math.hypot(lastTap.x-tap.x,lastTap.y-tap.y)<18) {
    lastTap=null;startInlineEdit(tap.id,tap.key);
  } else {
    lastTap={...tap,time:now};
  }
}

/** @brief Build the property editor for the selected item. */
function properties() {
  const box=$("properties");box.replaceChildren();
  if (selection.size!==1) { box.textContent=selection.size?selection.size+" 個の要素を選択中":"図形または接続線を選択してください。";return; }
  const id=[...selection][0];
  const n=doc.nodes.find(n=>n.id===id),e=doc.edges.find(e=>e.id===id),item=n||e;
  if (!item) return;
  const field=(key,title,kind="input",options=null)=>{
    const label=document.createElement("label"),input=document.createElement(kind);
    label.textContent=title;
    if (options) { for (const [value,name] of Object.entries(options)) { const o=document.createElement("option");o.value=value;o.textContent=name;input.append(o); } }
    input.value=item[key]??"";
    input.dataset.property=key;
    if (!options) { input.maxLength=key==="attributes"||key==="operations"?4000:key.endsWith("Label")?100:1000; }
    input.addEventListener("change",()=>{const before=snapshot();item[key]=input.value;history(before);render();persist();});
    label.append(input);box.append(label);
  };
  if (n) {
    field("label","名前 / テキスト",n.type==="note"?"textarea":"input");
    if (["class","interface"].includes(n.type)) { field("attributes","属性","textarea");field("operations","操作","textarea"); }
  } else {
    field("type","接続線","select",EDGES);
    const route=document.createElement("button");route.textContent="経路をリセット";route.type="button";route.onclick=()=>edit(()=>{e.points=[];e.route=$("edgeRoute").value;});box.append(route);
    field("label","ラベル");field("fromLabel","接続元の多重度");field("toLabel","接続先の多重度");
    if (e.labelOffsets&&Object.keys(e.labelOffsets).length) {
      const reset=document.createElement("button");reset.type="button";reset.textContent="ラベル位置をリセット";
      reset.onclick=()=>edit(()=>{delete e.labelOffsets;});box.append(reset);
    }
  }
}
/** @brief Refresh all UI after a document change. */
function refresh() { render();properties();syncPanelButtons();persist(); }
/** @brief Convert screen coordinates to document coordinates.
 * @param [in] e Pointer event.
 * @return Document point.
 */
function point(e) {
  const r=canvas.getBoundingClientRect();
  return {x:(e.clientX-r.left-view.x)/view.scale,y:(e.clientY-r.top-view.y)/view.scale};
}
/** @brief Apply mandatory grid snapping.
 * @param [in] value Coordinate.
 * @return Snapped coordinate.
 */
function grid(value) { return Math.round(value/GRID_SIZE)*GRID_SIZE; }
/** @brief Add a node.
 * @param [in] type Node type.
 * @param [in] pos Document position.
 */
function addNode(type,pos) {
  if (!Object.hasOwn(SHAPES,type)) return;
  const [name,width,height]=SHAPES[type],id=crypto.randomUUID();
  const w=Math.max(20,grid(width)),h=Math.max(20,grid(height));
  if (doc.nodes.length>=3000) { alert("図形数の上限です。");return; }
  edit(()=>{
    doc.nodes.push({id,type,x:grid(pos.x-w/2),y:grid(pos.y-h/2),w,h,label:["start","end","fork"].includes(type)?"":name,attributes:"",operations:""});
    selection=new Set([id]);source=null;
  });
  if (matchMedia("(max-width:760px)").matches) { setSidebarVisible(false); }
}
/** @brief Create a connected or free line.
 * @param [in] from Source node identifier or null.
 * @param [in] to Target node identifier or null.
 * @param [in] start Free start point.
 * @param [in] end Free end point.
 * @param [in] points Intermediate bends.
 * @param [in] route Automatic routing mode.
 * @param [in] fromPort Source port identifier.
 * @param [in] toPort Target port identifier.
 */
function connect(from,to,start=null,end=null,points=[],route=$("edgeRoute").value,fromPort,toPort) {
  if ((from!==null&&!doc.nodes.some(n=>n.id===from))||(to!==null&&!doc.nodes.some(n=>n.id===to))) return;
  if (from===null&&!start||to===null&&!end) return;
  if (from===null&&to===null&&!points.length&&start.x===end.x&&start.y===end.y) return;
  if (doc.edges.length>=6000) { alert("接続線数の上限です。");return; }
  const id=crypto.randomUUID();
  const edge={id,from,to,type:$("edgeType").value,label:"",fromLabel:"",toLabel:"",route:points.length?"straight":route,points:points.map(p=>({...p}))};
  if (from===null) { edge.start={...start}; }
  if (to===null) { edge.end={...end}; }
  if (from!==null&&fromPort) { edge.fromPort=fromPort; }
  if (to!==null&&toPort) { edge.toPort=toPort; }
  edit(()=>{doc.edges.push(edge);selection=new Set([id]);clearConnectionState();});
}
/** @brief Zoom about a viewport coordinate.
 * @param [in] scale Requested scale.
 * @param [in] x Viewport x.
 * @param [in] y Viewport y.
 */
function zoom(scale,x=canvas.clientWidth/2,y=canvas.clientHeight/2) {
  const next=Math.max(.2,Math.min(4,scale)),ratio=next/view.scale;
  view.x=x-(x-view.x)*ratio;view.y=y-(y-view.y)*ratio;view.scale=next;render(true);
}
/** @brief Duplicate selected nodes and their internal edges. */
function duplicate() {
  const p=doc,selected=p.nodes.filter(n=>selection.has(n.id)),map=new Map(selected.map(n=>[n.id,crypto.randomUUID()]));
  const links=p.edges.filter(e=>(map.has(e.from)&&map.has(e.to))||(selection.has(e.id)&&e.from===null&&e.to===null));
  if (p.nodes.length+selected.length>3000||p.edges.length+links.length>6000) { alert("図形または接続線数の上限です。");return; }
  edit(()=>{
    p.nodes.push(...selected.map(n=>({...n,id:map.get(n.id),x:n.x+GRID_SIZE,y:n.y+GRID_SIZE})));
    const offset=q=>({x:q.x+GRID_SIZE,y:q.y+GRID_SIZE});
    const copies=links.map(e=>({...e,id:crypto.randomUUID(),from:map.get(e.from)??null,to:map.get(e.to)??null,points:(e.points??[]).map(offset),...(e.start?{start:offset(e.start)}:{}),...(e.end?{end:offset(e.end)}:{})}));
    p.edges.push(...copies);
    selection=new Set([...map.values(),...copies.filter(e=>e.from===null&&e.to===null).map(e=>e.id)]);
  });
}
/** @brief Download an application-generated file.
 * @param [in] name Filename.
 * @param [in] type MIME type.
 * @param [in] content File contents.
 */
function download(name,type,content) {
  const url=URL.createObjectURL(new Blob([content],{type})),a=document.createElement("a");
  a.href=url;a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);
}
/** @brief Build one clean SVG drawing shared by SVG export and PNG copy.
 * @return Serialized SVG and its document-space dimensions.
 */
function buildExport() {
  const p=doc;
  if (!p.nodes.length&&!p.edges.length) throw Error("出力する図形がありません。");
  const nodes=new Map(p.nodes.map(n=>[n.id,n]));
  let left=Infinity,top=Infinity,right=-Infinity,bottom=-Infinity;
  const include=q=>{left=Math.min(left,q.x);top=Math.min(top,q.y);right=Math.max(right,q.x);bottom=Math.max(bottom,q.y);};
  for (const n of p.nodes) { include(n);include({x:n.x+n.w,y:n.y+n.h}); }
  for (const element of $("nodes").children) {
    const n=nodes.get(element.dataset.id);
    if (!n) continue;
    const box=element.getBBox();
    include({x:n.x+box.x,y:n.y+box.y});include({x:n.x+box.x+box.width,y:n.y+box.y+box.height});
  }
  const paths=new Map(p.edges.map(e=>[e.id,edgePath(e,nodes)]));
  for (const path of paths.values()) { for (const q of path) { include(q); } }
  for (const label of $("edgeLabels").querySelectorAll("text")) {
    const box=label.getBBox();
    include({x:box.x,y:box.y});include({x:box.x+box.width,y:box.y+box.height});
  }
  const x=left-50,y=top-50,w=right-left+100,h=bottom-top+100;
  const out=svg("svg",{viewBox:[x,y,w,h].join(" "),width:w,height:h});
  const defs=$("defs").cloneNode(true);defs.removeAttribute("id");defs.querySelector("#dots").remove();
  out.append(defs,svg("rect",{x,y,width:w,height:h,fill:"white"}));
  for (const e of p.edges) { out.append(edgeGraphic(e,nodes,false,paths.get(e.id))); }
  for (const n of p.nodes) { const g=graphic(n);g.setAttribute("transform","translate("+n.x+" "+n.y+")");out.append(g); }
  for (const e of p.edges) { if (e.label||e.fromLabel||e.toLabel) { out.append(edgeLabels(e,nodes,false,paths.get(e.id))); } }
  return {source:new XMLSerializer().serializeToString(out),width:w,height:h};
}

/** @brief Save the clean drawing as an SVG file. */
function exportSvg() {
  try {
    finishInlineEdit(true);
    const image=buildExport();
    download("modelium.svg","image/svg+xml",image.source);
  } catch (error) { alert(error.message); }
}

/** @brief Rasterize the clean SVG as a PNG blob.
 * @param [in] drawing Serialized SVG and dimensions.
 * @return Promise resolving to the PNG blob.
 */
async function drawingPng(drawing) {
  const size=rasterSize(drawing.width,drawing.height);
  const url=URL.createObjectURL(new Blob([drawing.source],{type:"image/svg+xml;charset=utf-8"}));
  try {
    const image=new Image();
    await new Promise((resolve,reject)=>{
      image.onload=resolve;
      image.onerror=()=>reject(Error("図面の画像化に失敗しました。"));
      image.src=url;
    });
    const output=document.createElement("canvas");
    output.width=size.width;output.height=size.height;
    const context=output.getContext("2d");
    if (!context) throw Error("画像の描画に失敗しました。");
    context.fillStyle="#fff";context.fillRect(0,0,size.width,size.height);
    context.drawImage(image,0,0,size.width,size.height);
    return await new Promise((resolve,reject)=>output.toBlob(blob=>{
      if (blob) { resolve(blob); }
      else { reject(Error("PNGの生成に失敗しました。")); }
    },"image/png"));
  } finally { URL.revokeObjectURL(url); }
}

/** @brief Copy the entire diagram as a PNG image using the browser clipboard. */
async function copyPng() {
  const button=$("copyPng"),message=$("copyStatus");
  if (button.disabled) return;
  button.disabled=true;
  message.textContent="";
  try {
    finishInlineEdit(true);
    const drawing=buildExport();
    if (!navigator.clipboard?.write||typeof ClipboardItem!=="function"||(ClipboardItem.supports&&!ClipboardItem.supports("image/png"))) {
      throw Error("このブラウザではPNGのクリップボードコピーに対応していません。");
    }
    // Initiate the clipboard write during the original user activation.
    // The item accepts a promise so rasterization may finish asynchronously.
    const png=drawingPng(drawing);
    png.catch(()=>{});
    await navigator.clipboard.write([new ClipboardItem({"image/png":png})]);
    message.textContent="PNGをコピーしました";
  } catch (error) {
    message.textContent="PNGコピーに失敗しました";
    alert("PNGコピー失敗: "+(error?.message||"クリップボードへの書き込みを許可してください。"));
  } finally {
    button.disabled=false;
  }
}

/** @brief Add a free connector centered at a canvas position.
 * @param [in] pos Position in document coordinates.
 */
function addFreeLine(pos) {
  const a=snapPoint({x:pos.x-60,y:pos.y}),b={x:a.x+120,y:a.y};
  connect(null,null,a,b,[],$("edgeRoute").value);
  if (matchMedia("(max-width:760px)").matches) { setSidebarVisible(false); }
}

/** @brief Render the selected diagram palette without changing the drawing. */
function renderPalette() {
  const selected=PALETTE_GROUPS.flatMap(group=>group.items).find(item=>item.id===$("paletteType").value);
  const types=selected?selected.shapes:Object.keys(SHAPES);
  if (selected?.id==="flowchart"||selected?.id==="activity"||selected?.id==="state") { $("edgeType").value="flow";$("edgeRoute").value="orthogonal"; }
  $("palette").replaceChildren();
  const free=document.createElement("button");free.type="button";free.draggable=true;free.title="自由線を追加";free.setAttribute("aria-label","自由線を追加");
  const preview=svg("svg",{viewBox:"0 0 48 32","aria-hidden":"true"});preview.append(svg("path",{d:"M5 24 L43 8",fill:"none",stroke:"#333","stroke-width":1.5}));
  free.append(preview,document.createTextNode("自由線"));
  free.onclick=()=>addFreeLine({x:(canvas.clientWidth/2-view.x)/view.scale,y:(canvas.clientHeight/2-view.y)/view.scale});
  free.ondragstart=e=>e.dataTransfer.setData("application/x-modelium-shape","free-line");
  $("palette").append(free);
  $("paletteNotice").textContent=selected?.partial?"専用図形・操作は順次対応予定。":"";
  for (const type of types) {
    const [name,w,h]=SHAPES[type];
    const button=document.createElement("button");button.draggable=true;button.title=name;button.setAttribute("aria-label",name);
    const icon=svg("svg",{viewBox:"-5 -5 "+(w+10)+" "+(h+10),"aria-hidden":"true"});
    icon.append(graphic({type,w,h,label:"",attributes:"",operations:""}));
    button.append(icon,document.createTextNode(name));
    button.onclick=()=>addNode(type,{x:(canvas.clientWidth/2-view.x)/view.scale,y:(canvas.clientHeight/2-view.y)/view.scale});
    button.ondragstart=e=>e.dataTransfer.setData("application/x-modelium-shape",type);
    $("palette").append(button);
  }
}

/** @brief Initialize diagram categories and palette switching. */
function initPalette() {
  const select=$("paletteType");
  for (const group of PALETTE_GROUPS) {
    const category=document.createElement("optgroup");category.label=group.category;
    for (const item of group.items) {
      const option=document.createElement("option");option.value=item.id;option.textContent=item.label;
      category.append(option);
    }
    select.append(category);
  }
  select.addEventListener("change",renderPalette);
  renderPalette();
}

definitions();
for (const [value,name] of Object.entries(EDGES)) {
  const o=document.createElement("option");o.value=value;o.textContent=name;$("edgeType").append(o);
}
initPalette();
canvas.addEventListener("dragover",e=>e.preventDefault());
canvas.addEventListener("drop",e=>{
  e.preventDefault();
  const type=e.dataTransfer.getData("application/x-modelium-shape"),pos=point(e);
  if (type==="free-line") { addFreeLine(pos); }
  else { addNode(type,pos); }
});
canvas.setAttribute("tabindex","0");
document.addEventListener("pointerdown",e=>{
  if (inlineEdit&&e.target!==inlineEdit.input) { finishInlineEdit(true); }
},true);
canvas.addEventListener("pointerdown",e=>{
  if (gesture||![0,1].includes(e.button)) return;
  tapStart=null;
  const handle=e.target.closest("[data-edge-handle]");
  if (handle&&e.button===0) {
    lastTap=null;beginEdgeHandle(handle,e);return;
  }
  const id=e.target.closest("[data-id]")?.dataset.id;
  const portHandle=e.target.closest("[data-port]"),resize=e.target.closest("[data-resize]")?.dataset.resize;
  const n=doc.nodes.find(n=>n.id===id);
  const p=point(e),labelKey=e.target.closest("[data-text-key]")?.dataset.textKey;
  // A visible port or a small hit area allows connection directly, including on touch screens.
  const sourcePort=e.button===0&&!e.shiftKey&&!resize
    ?portHandle?{id:portHandle.dataset.port,port:portHandle.dataset.anchor}
      :e.target.closest(".edge")?null:portUnderPointer(e,false,e.pointerType==="touch"?12:7)
    :null;
  if (e.button===0&&!e.shiftKey&&!sourcePort&&!resize&&id) {
    const key=n?nodeTextField(n,p.y-n.y):e.target.closest("[data-text-key]")?.dataset.textKey||"label";
    if (key) { tapStart={id,key,x:e.clientX,y:e.clientY,pointerId:e.pointerId}; }
  }
  if (!tapStart) { lastTap=null; }
  if (e.button===1) {
    gesture={type:"pan",x:e.clientX,y:e.clientY,vx:view.x,vy:view.y};
  } else if (sourcePort) {
    selection=new Set([sourcePort.id]);
    gesture={type:"connect",id:sourcePort.id,port:sourcePort.port,current:p,start:p};source=sourcePort.id;targetPort=null;hoverNode=null;
  } else if (resize) {
    const item=doc.nodes.find(n=>n.id===resize);
    gesture={type:"resize",id:resize,start:p,w:item.w,h:item.h,before:snapshot()};
  } else if (id) {
    if (e.shiftKey) {
      if (selection.has(id)) { selection.delete(id); } else { selection.add(id); }
    } else if (!selection.has(id)) { selection=new Set([id]); }
    if (n&&selection.has(id)) {
      gesture={type:"move",start:p,before:snapshot(),nodes:doc.nodes.filter(n=>selection.has(n.id)).map(n=>({id:n.id,x:n.x,y:n.y}))};
    } else if (labelKey&&!e.shiftKey&&selection.has(id)) {
      const edge=doc.edges.find(item=>item.id===id);
      if (edge) {
        const offset=edge.labelOffsets?.[labelKey]??{x:0,y:0};
        gesture={type:"labelMove",id,key:labelKey,start:p,offset:{...offset},before:snapshot(),moved:false};
      }
    }
  } else {
    selection.clear();
    gesture={type:"pan",x:e.clientX,y:e.clientY,vx:view.x,vy:view.y};
  }
  if (gesture) { gesture.pointerId=e.pointerId;canvas.setPointerCapture(e.pointerId); }
  render();properties();
});
/** @brief Apply a captured gesture at the latest pointer position.
 * @param [in] e Pointer event.
 */
function applyGesture(e) {
  const p=point(e),g=gesture;
  if (g.type==="pan") {
    view.x=g.vx+e.clientX-g.x;view.y=g.vy+e.clientY-g.y;
  } else if (g.type==="connect") { g.current=p;targetPort=portUnderPointer(e); }
  else if (g.type==="labelMove") {
    const dx=p.x-g.start.x,dy=p.y-g.start.y;
    if (!g.moved&&Math.hypot(dx,dy)*view.scale<6) return;
    g.moved=true;tapStart=null;lastTap=null;
    const edge=doc.edges.find(item=>item.id===g.id);
    // Independent text follows the pointer without grid quantization.
    edge.labelOffsets={...edge.labelOffsets,[g.key]:{x:g.offset.x+dx,y:g.offset.y+dy}};
  }
  else if (g.type==="edgeHandle") {
    if (!g.moved&&Math.hypot(p.x-g.start.x,p.y-g.start.y)*view.scale<3) return;
    g.moved=true;
    const edge=doc.edges.find(item=>item.id===g.id),q=snapPoint(p);
    edge.points=g.path.slice(1,-1).map(p=>({...p}));edge.route="straight";
    if (g.kind==="insert") { edge.points.splice(g.index,0,q); }
    else if (g.kind==="bend") { edge.points[g.index-1]=q; }
    else if (g.index===0) { edge.from=null;delete edge.fromPort;edge.start=q;targetPort=portUnderPointer(e); }
    else { edge.to=null;delete edge.toPort;edge.end=q;targetPort=portUnderPointer(e); }
  }
  else if (g.type==="resize") {
    if (!g.moved&&Math.hypot(p.x-g.start.x,p.y-g.start.y)*view.scale<4) return;
    g.moved=true;
    const n=doc.nodes.find(n=>n.id===g.id),minH=["class","interface"].includes(n.type)?80:20;
    n.w=Math.max(20,grid(g.w+p.x-g.start.x));n.h=Math.max(minH,grid(g.h+p.y-g.start.y));
  } else if (g.type==="move") {
    if (!g.moved&&Math.hypot(p.x-g.start.x,p.y-g.start.y)*view.scale<4) return;
    g.moved=true;
    const dx=grid(p.x-g.start.x),dy=grid(p.y-g.start.y);
    for (const original of g.nodes) {
      const n=doc.nodes.find(n=>n.id===original.id);
      n.x=dx?grid(original.x+dx):original.x;n.y=dy?grid(original.y+dy):original.y;
    }
  }
  render(g.type==="pan"||g.type==="connect");
}

canvas.addEventListener("pointermove",e=>{
  if (gesture&&gesture.pointerId!==e.pointerId) return;
  if (tapStart&&Math.hypot(e.clientX-tapStart.x,e.clientY-tapStart.y)>6) { tapStart=null;lastTap=null; }
  if (!gesture) { updateHoverPorts(e);return; }
  applyGesture(e);
});
canvas.addEventListener("pointerup",e=>{
  if (gesture&&gesture.pointerId!==e.pointerId) return;
  if (gesture) { applyGesture(e); }
  const tap=tapStart;tapStart=null;
  if (!gesture) { handleTextTap(e,tap);return; }
  const g=gesture;gesture=null;
  if (g.type==="connect") {
    const target=portUnderPointer(e);
    source=null;targetPort=null;hoverNode=null;
    if (Math.hypot(point(e).x-g.start.x,point(e).y-g.start.y)*view.scale>=4) {
      if (target) { connect(g.id,target.id,null,null,[],$("edgeRoute").value,g.port,target.port); }
      else { connect(g.id,null,null,snapPoint(point(e)),[],$("edgeRoute").value,g.port); }
      lastTap=null;return;
    }
  } else if (g.type==="edgeHandle"&&g.moved) {
    const edge=doc.edges.find(item=>item.id===g.id);
    if (g.kind==="endpoint") {
      const target=portUnderPointer(e),q=snapPoint(point(e));
      if (g.index===0) {
        edge.from=target?.id??null;
        if (target) { edge.fromPort=target.port;delete edge.start; }
        else { delete edge.fromPort;edge.start=q; }
      } else {
        edge.to=target?.id??null;
        if (target) { edge.toPort=target.port;delete edge.end; }
        else { delete edge.toPort;edge.end=q; }
      }
      targetPort=null;
    }
    history(g.before);
  } else if (g.before) { history(g.before); }
  refresh();handleTextTap(e,tap);
});
canvas.addEventListener("pointerleave",()=>{if (!gesture) { clearHoverPorts(); }});
/** @brief Cancel a captured gesture and restore its original drawing state. */
function cancelGesture() {
  tapStart=null;lastTap=null;
  const id=gesture?.pointerId;
  if (gesture?.before) { doc=JSON.parse(gesture.before); }
  gesture=null;clearConnectionState();
  if (id!==undefined&&canvas.hasPointerCapture(id)) { canvas.releasePointerCapture(id); }
  refresh();
}

for (const type of ["pointercancel","lostpointercapture"]) {
  canvas.addEventListener(type,e=>{if (gesture?.pointerId===e.pointerId) { cancelGesture(); }});
}
canvas.addEventListener("wheel",e=>{
  e.preventDefault();
  if (gesture) return;
  finishInlineEdit(true);
  const r=canvas.getBoundingClientRect();
  if (e.ctrlKey||e.metaKey) { zoom(view.scale*Math.exp(-e.deltaY*.004),e.clientX-r.left,e.clientY-r.top); }
  else { view.x-=e.deltaX;view.y-=e.deltaY;render(true); }
},{passive:false});
$("undo").onclick=()=>restore(undo,redo);
$("redo").onclick=()=>restore(redo,undo);
$("delete").onclick=()=>edit(()=>{deleteItems(doc,selection);selection.clear();});
$("duplicate").onclick=duplicate;
$("minus").onclick=()=>zoom(view.scale/1.25);
$("plus").onclick=()=>zoom(view.scale*1.25);
$("zoom").onclick=()=>{view={x:0,y:0,scale:1};render(true);};
/** @brief Synchronize the single sidebar toggle with visibility. */
function syncPanelButtons() {
  $("paletteToggle").setAttribute("aria-pressed",String(!$("sidebar").hidden));
}

/** @brief Show or hide the combined sidebar.
 * @param [in] visible Requested visibility.
 */
function setSidebarVisible(visible) {
  $("sidebar").hidden=!visible;
  syncPanelButtons();
}

/** @brief Switch between shape and property views without changing selection.
 * @param [in] tab Sidebar view identifier.
 */
function setSidebarTab(tab) {
  const shapes=tab==="shapes";
  $("palettePanel").hidden=!shapes;
  $("propertiesPanel").hidden=shapes;
  $("shapesTab").setAttribute("aria-pressed",String(shapes));
  $("propertiesTab").setAttribute("aria-pressed",String(!shapes));
}

$("paletteToggle").onclick=()=>setSidebarVisible($("sidebar").hidden);
$("shapesTab").onclick=()=>setSidebarTab("shapes");
$("propertiesTab").onclick=()=>setSidebarTab("properties");

/** @brief Read a drawing, optionally selecting one from a legacy file.
 * @param [in] data Parsed file or browser storage.
 * @param [in] local Whether this is a legacy autosave.
 * @return Normalized drawing, or null when cancelled.
 */
function readDrawing(data,local=false) {
  if (data?.version!==1) return normalizeDocument(data);
  if (!Array.isArray(data.pages)||!data.pages.length||data.pages.length>100) throw Error("旧形式の図面が不正です。");
  if (data.pages.length===1) return importLegacyDrawing(data,0);
  if (local&&confirm("以前の自動保存には複数の図面があります。全図面を含む旧形式JSONをバックアップしますか？")) {
    download("modelium-legacy.json","application/json",JSON.stringify(data,null,2));
  }
  const names=data.pages.map((p,i)=>(i+1)+": "+String(p?.name??"図面").slice(0,100)).join("\n");
  const initial=Number.isInteger(data.active)&&data.active>=0&&data.active<data.pages.length?data.active+1:1;
  for (;;) {
    const choice=prompt("読み込む図面の番号を選択してください。元のデータは変更されません。\n"+names,String(initial));
    if (choice===null) return null;
    const value=choice.trim(),index=Number(value)-1;
    if (/^[0-9]+$/.test(value)&&Number.isInteger(index)&&index>=0&&index<data.pages.length) return importLegacyDrawing(data,index);
    alert("一覧にある図面番号を指定してください。");
  }
}

$("new").onclick=()=>{
  if (!confirm("新しいドキュメントを作成しますか？ 必要な場合は先にJSONを保存してください。")) return;
  storageBlocked=false;deferredMigration=false;
  edit(()=>{doc=createDocument();selection.clear();clearConnectionState();view={x:0,y:0,scale:1};});
};
$("save").onclick=()=>{finishInlineEdit(true);download("modelium.json","application/json",JSON.stringify(doc,null,2));};
$("export").onclick=exportSvg;
$("copyPng").onclick=copyPng;
$("open").onclick=()=>$("file").click();
$("file").onchange=async e=>{
  const file=e.target.files[0];e.target.value="";
  if (!file) return;
  try {
    if (file.size>20*1024*1024) throw Error("ファイルが大きすぎます。");
    const next=readDrawing(JSON.parse(await file.text()));
    if (!next) return;
    if (!confirm("現在のドキュメントを読み込んだファイルに置き換えますか？")) return;
    storageBlocked=false;deferredMigration=false;
    edit(()=>{doc=next;selection.clear();clearConnectionState();view={x:0,y:0,scale:1};});
  } catch (error) { alert("読み込み失敗: "+error.message); }
};
document.addEventListener("keydown",e=>{
  if (e.target.closest?.("input,textarea,select,[contenteditable]")) return;
  const mod=e.ctrlKey||e.metaKey,key=e.key.toLowerCase();
  if (gesture) { if (key==="escape") { e.preventDefault();cancelGesture(); }return; }
  if (mod&&key==="z") { e.preventDefault();restore(e.shiftKey?redo:undo,e.shiftKey?undo:redo); }
  else if (mod&&key==="y") { e.preventDefault();restore(redo,undo); }
  else if (mod&&key==="d") { e.preventDefault();duplicate(); }
  else if (mod&&e.shiftKey&&key==="c") { e.preventDefault();copyPng(); }
  else if (mod&&key==="s") { e.preventDefault();$("save").click(); }
  else if (mod&&key==="a") { e.preventDefault();selection=new Set([...doc.nodes,...doc.edges].map(n=>n.id));render();properties(); }
  else if (key==="f2"&&selection.size===1) {
    e.preventDefault();
    const id=[...selection][0],node=doc.nodes.find(n=>n.id===id);
    startInlineEdit(id,node?nodeTextField(node,0):"label");
  }
  else if (key==="delete") { e.preventDefault();$("delete").click(); }
  else if (key==="escape") { selection.clear();clearConnectionState();render();properties(); }
});
try {
  const saved=localStorage.getItem(STORAGE_KEY);
  if (saved) {
    doc=normalizeDocument(JSON.parse(saved));lastSaved=saved;
  } else {
    const legacy=localStorage.getItem(LEGACY_STORAGE_KEY);
    if (legacy) {
      deferredMigration=true;
      const migrated=readDrawing(JSON.parse(legacy),true);
      if (migrated) { doc=migrated;deferredMigration=false; }
    }
  }
} catch (error) { storageBlocked=true;alert("自動保存の読み込みに失敗しました。元のデータは上書きしません。必要ならJSON保存してください。\n"+error.message); }
if (matchMedia("(max-width:760px)").matches) { setSidebarVisible(false); }
refresh();

/** @brief Register offline support without blocking ordinary browser use. */
function registerOfflineSupport() {
  if (!("serviceWorker" in navigator)||!window.isSecureContext) return;
  navigator.serviceWorker.register("./sw.js",{scope:"./",updateViaCache:"none"}).catch(error=>console.warn("Offline support:",error));
}
registerOfflineSupport();
