/** @file core.mjs @brief Document schema and geometry for modelium. */
export const SHAPES = {
  "class": [
    "クラス",
    190,
    120
  ],
  "interface": [
    "インターフェース",
    190,
    135
  ],
  "actor": [
    "アクター",
    90,
    115
  ],
  "usecase": [
    "ユースケース",
    160,
    72
  ],
  "action": [
    "アクション",
    160,
    64
  ],
  "decision": [
    "分岐",
    110,
    90
  ],
  "start": [
    "開始",
    36,
    36
  ],
  "end": [
    "終了",
    36,
    36
  ],
  "state": [
    "状態",
    160,
    68
  ],
  "package": [
    "パッケージ",
    190,
    100
  ],
  "component": [
    "コンポーネント",
    190,
    90
  ],
  "note": [
    "注記",
    160,
    100
  ],
  "fork": [
    "フォーク / ジョイン",
    140,
    20
  ],
  "terminal": [
    "開始／終了",
    150,
    48
  ],
  "process": [
    "処理",
    160,
    64
  ],
  "io": [
    "入出力",
    160,
    64
  ],
  "subprocess": [
    "定義済み処理",
    180,
    64
  ]
};

/** @brief Diagram-specific shape collections; shared shape IDs are reused across palettes. */
export const PALETTE_GROUPS = [
  {
    "category": "構造図",
    "items": [
      {
        "id": "class",
        "label": "クラス図",
        "shapes": [
          "class",
          "interface",
          "package",
          "note"
        ],
        "partial": false
      },
      {
        "id": "object",
        "label": "オブジェクト図",
        "shapes": [
          "class",
          "note"
        ],
        "partial": true
      },
      {
        "id": "package",
        "label": "パッケージ図",
        "shapes": [
          "package",
          "class",
          "note"
        ],
        "partial": false
      },
      {
        "id": "component",
        "label": "コンポーネント図",
        "shapes": [
          "component",
          "interface",
          "package",
          "note"
        ],
        "partial": false
      },
      {
        "id": "composite",
        "label": "コンポジット構造図",
        "shapes": [
          "class",
          "component",
          "interface",
          "note"
        ],
        "partial": true
      },
      {
        "id": "deployment",
        "label": "配置図",
        "shapes": [
          "component",
          "package",
          "note"
        ],
        "partial": true
      },
      {
        "id": "profile",
        "label": "プロファイル図",
        "shapes": [
          "class",
          "package",
          "note"
        ],
        "partial": true
      }
    ]
  },
  {
    "category": "振る舞い図",
    "items": [
      {
        "id": "usecase",
        "label": "ユースケース図",
        "shapes": [
          "actor",
          "usecase",
          "package",
          "note"
        ],
        "partial": false
      },
      {
        "id": "activity",
        "label": "アクティビティ図",
        "shapes": [
          "start",
          "end",
          "action",
          "decision",
          "fork",
          "note"
        ],
        "partial": false
      },
      {
        "id": "state",
        "label": "ステートマシン図",
        "shapes": [
          "start",
          "end",
          "state",
          "decision",
          "fork",
          "note"
        ],
        "partial": true
      }
    ]
  },
  {
    "category": "相互作用図（振る舞い図）",
    "items": [
      {
        "id": "sequence",
        "label": "シーケンス図",
        "shapes": [
          "actor",
          "note"
        ],
        "partial": true
      },
      {
        "id": "communication",
        "label": "コミュニケーション図",
        "shapes": [
          "actor",
          "class",
          "note"
        ],
        "partial": true
      },
      {
        "id": "timing",
        "label": "タイミング図",
        "shapes": [
          "note"
        ],
        "partial": true
      },
      {
        "id": "interaction",
        "label": "相互作用概要図",
        "shapes": [
          "start",
          "end",
          "action",
          "decision",
          "fork",
          "note"
        ],
        "partial": true
      }
    ]
  },
  {
    "category": "その他",
    "items": [
      {
        "id": "flowchart",
        "label": "フローチャート",
        "shapes": [
          "terminal",
          "process",
          "decision",
          "io",
          "subprocess",
          "note"
        ],
        "partial": false
      }
    ]
  }
];
export const EDGES = {
  "association": "関連",
  "directed": "有向関連",
  "dependency": "依存",
  "generalization": "汎化",
  "realization": "実現",
  "aggregation": "集約",
  "composition": "合成",
  "flow": "フロー"
};

/** @brief Create a blank document.
 * @return Editable document.
 */
export function createDocument() {
  return {version:2,nodes:[],edges:[]};
}

/** @brief Validate and normalize untrusted JSON without retaining unknown properties.
 * @param [in] data Parsed JSON data.
 * @return Valid editable document.
 */
function normalizeLegacyDocument(data) {
  if (!data || data.version!==1 || !Array.isArray(data.pages) || !data.pages.length || data.pages.length>100) throw new Error("未対応または不正なファイル形式です。");
  const string = (value, max) => typeof value==="string" ? value.slice(0,max) : "";
  const pages = data.pages.map(p => {
    if (!p || !Array.isArray(p.nodes) || !Array.isArray(p.edges) || p.nodes.length>3000 || p.edges.length>6000) throw new Error("図面の形式が不正です。");
    const ids=new Set();
    const nodes=p.nodes.map(n=>{
      if (!n || typeof n.id!=="string" || !n.id || ids.has(n.id) || !Object.hasOwn(SHAPES,n.type) || ![n.x,n.y,n.w,n.h].every(v=>Number.isFinite(v)&&Math.abs(v)<=1000000) || n.w<20 || n.h<20) throw new Error("図形の形式が不正です。");
      ids.add(n.id);
      return {id:n.id,type:n.type,x:n.x,y:n.y,w:n.w,h:n.h,label:string(n.label,1000),attributes:string(n.attributes,4000),operations:string(n.operations,4000)};
    });
    const nodeIds=new Set(ids);
    const edges=p.edges.map(e=>{
      if (!e || typeof e.id!=="string" || !e.id || ids.has(e.id) || (e.from!==null&&!nodeIds.has(e.from)) || (e.to!==null&&!nodeIds.has(e.to)) || !Object.hasOwn(EDGES,e.type)) throw new Error("接続線の形式が不正です。");
      ids.add(e.id);
      const result={id:e.id,from:e.from,to:e.to,type:e.type,label:string(e.label,1000),fromLabel:string(e.fromLabel,100),toLabel:string(e.toLabel,100)};
      if (e.from===null) { result.start=copyPoint(e.start); }
      if (e.to===null) { result.end=copyPoint(e.end); }
      for (const [side,key] of [["from","fromPort"],["to","toPort"]]) {
        if (e[key]!==undefined) {
          const n=nodes.find(n=>n.id===e[side]);
          if (!getPort(n,e[key])) throw Error("接続ポートが不正です。");
          result[key]=e[key];
        }
      }
      if (e.labelOffsets!==undefined) {
        if (!e.labelOffsets||typeof e.labelOffsets!=="object"||Array.isArray(e.labelOffsets)) throw Error("ラベル位置が不正です。");
        result.labelOffsets={};
        for (const key of ["label","fromLabel","toLabel"]) {
          if (Object.hasOwn(e.labelOffsets,key)) { result.labelOffsets[key]=copyPoint(e.labelOffsets[key]); }
        }
      }
      if (e.route!==undefined&&!(["straight","orthogonal"].includes(e.route))) throw Error("接続線の経路設定が不正です。");
      if (e.route!==undefined) { result.route=e.route; }
      if (e.points!==undefined) {
        if (!Array.isArray(e.points)||e.points.length>200) throw Error("接続線の中継点が不正です。");
        result.points=e.points.map(copyPoint);
      }
      return result;
    });
    return {name:string(p.name,100)||"図面",nodes,edges};
  });
  return {version:1,pages,active:Number.isInteger(data.active)&&data.active>=0&&data.active<pages.length?data.active:0};
}

/** @brief Validate a single drawing document.
 * @param [in] data Parsed document.
 * @return Normalized drawing.
 */
export function normalizeDocument(data) {
  if (!data||data.version!==2) throw new Error("未対応または不正なファイル形式です。");
  const p=normalizeLegacyDocument({version:1,pages:[data]}).pages[0];
  return {version:2,nodes:p.nodes,edges:p.edges};
}

/** @brief Extract one drawing from a version-1 file without modifying it.
 * @param [in] data Legacy document.
 * @param [in] index Selected drawing index.
 * @return Normalized drawing.
 */
export function importLegacyDrawing(data,index) {
  if (!data||data.version!==1||!Array.isArray(data.pages)||data.pages.length>100||!Number.isInteger(index)||index<0||index>=data.pages.length) throw new Error("旧形式の図面が不正です。");
  const p=data.pages[index];
  if (!p||typeof p!=="object") throw new Error("旧形式の図面が不正です。");
  return normalizeDocument({version:2,nodes:p.nodes,edges:p.edges});
}

/** @brief Delete selected items and their incident edges.
 * @param [in,out] page Current page.
 * @param [in] ids Selected item identifiers.
 */
export function deleteItems(page, ids) {
  const selected=new Set(ids);
  page.nodes=page.nodes.filter(n=>!selected.has(n.id));
  page.edges=page.edges.filter(e=>!selected.has(e.id)&&!selected.has(e.from)&&!selected.has(e.to));
}

/** @brief Calculate intersection of a node outline with the direction to another node.
 * @param [in] a Source node.
 * @param [in] b Target node.
 * @return Intersection point.
 */
export function boundary(a,b) {
  const x=a.x+a.w/2,y=a.y+a.h/2;
  const dx=b.x+b.w/2-x,dy=b.y+b.h/2-y;
  if (!dx&&!dy) return {x:x+a.w/2,y};
  const rx=a.w/2,ry=a.h/2;
  let t;
  if (["usecase","start","end"].includes(a.type)) {
    t=1/Math.hypot(dx/rx,dy/ry);
  } else if (a.type==="decision") {
    t=1/(Math.abs(dx)/rx+Math.abs(dy)/ry);
  } else if (a.type==="io") {
    const slant=Math.min(20,a.w/4);
    t=1/Math.max(Math.abs(dx+slant*dy/a.h)/((a.w-slant)/2),Math.abs(dy)/ry);
  } else {
    t=1/Math.max(Math.abs(dx)/rx,Math.abs(dy)/ry);
  }
  return {x:x+dx*t,y:y+dy*t};
}

/** @brief Return the editable text compartment at a node-local vertical coordinate.
 * @param [in] node Diagram node.
 * @param [in] y Node-local vertical coordinate.
 * @return Editable field, or null for unlabeled UML symbols.
 */
export function nodeTextField(node,y) {
  if (["start","end","fork"].includes(node.type)) return null;
  if (!["class","interface"].includes(node.type)) return "label";
  const head=node.type==="interface"?40:26,mid=head+(node.h-head)/2;
  return y<head?"label":y<mid?"attributes":"operations";
}

/** @brief Compute the document-space bounds for a node text editor.
 * @param [in] node Diagram node.
 * @param [in] key Editable text field.
 * @return Editor bounds and alignment.
 */
export function nodeTextBounds(node,key) {
  const {x,y,w,h,type}=node;
  if (["class","interface"].includes(type)) {
    const head=type==="interface"?40:26,mid=head+(h-head)/2;
    const top=key==="attributes"?head:key==="operations"?mid:type==="interface"?20:0;
    const bottom=key==="attributes"?mid:key==="operations"?h:head;
    return {x:x+4,y:y+top+2,w:w-8,h:Math.max(20,bottom-top-4),multiline:key!=="label",align:key==="label"?"center":"left"};
  }
  if (type==="note") return {x:x+5,y:y+3,w:w-10,h:h-6,multiline:true,align:"left"};
  const center=type==="actor"?h-8:type==="package"||type==="component"?h/2+4:h/2;
  const inset=type==="decision"?w*.23:type==="io"?Math.min(20,w/4):5;
  return {x:x+inset,y:y+center-11,w:w-inset*2,h:24,multiline:false,align:"center"};
}

/** @brief Validate a document-space coordinate.
 * @param [in] p Candidate coordinate.
 * @return True for a finite bounded point.
 */
function validPoint(p) {
  return !!p&&[p.x,p.y].every(v=>Number.isFinite(v)&&Math.abs(v)<=1000000);
}

/** @brief Copy a validated coordinate.
 * @param [in] p Coordinate.
 * @return Point without extra properties.
 */
function copyPoint(p) {
  if (!validPoint(p)) throw Error("接続線の座標が不正です。");
  return {x:p.x,y:p.y};
}

/** @brief Return stable outline connection ports.
 * @param [in] n Diagram node.
 * @return Port IDs and document-space coordinates.
 */
export function nodePorts(n) {
  const {x,y,w,h,type}=n;
  let vertices;
  if (type==="decision") {
    vertices=[[w/2,0],[w,h/2],[w/2,h],[0,h/2]];
  } else if (type==="io") {
    const s=Math.min(20,w/4);
    vertices=[[s,0],[w,0],[w-s,h],[0,h]];
  } else if (type==="note") {
    vertices=[[0,0],[w-15,0],[w,15],[w,h],[0,h]];
  } else if (type==="package") {
    vertices=[[0,0],[w*.43,0],[w*.5,14],[w,14],[w,h],[0,h]];
  }
  if (vertices) {
    return vertices.flatMap(([vx,vy],i)=>{
      const [nx,ny]=vertices[(i+1)%vertices.length];
      return [{id:"v"+i,x:x+vx,y:y+vy},{id:"m"+i,x:x+(vx+nx)/2,y:y+(vy+ny)/2}];
    });
  }
  const positions=[["nw",0,0],["n",.5,0],["ne",1,0],["e",1,.5],["se",1,1],["s",.5,1],["sw",0,1],["w",0,.5]];
  return positions.map(([id,u,v])=>{
    let px=u*w,py=v*h;
    if (["usecase","start","end"].includes(type)) {
      const rx=w/2-(type==="usecase"?0:1),ry=h/2-(type==="usecase"?0:1);
      const dx=u-.5,dy=v-.5,length=Math.hypot(dx,dy);
      px=w/2+rx*dx/length;py=h/2+ry*dy/length;
    } else if (["terminal","state","action"].includes(type)&&u!==.5&&v!==.5) {
      const r=Math.min(type==="terminal"?Infinity:12,w/2,h/2),d=r*(1-Math.SQRT1_2);
      px+=u===0?d:-d;py+=v===0?d:-d;
    }
    return {id,x:x+px,y:y+py};
  });
}

/** @brief Find a saved connection port on a node.
 * @param [in] node Diagram node.
 * @param [in] id Port identifier.
 * @return Port or undefined for an automatic attachment.
 */
export function getPort(node,id) {
  return node&&id?nodePorts(node).find(p=>p.id===id):undefined;
}

/** @brief Find the nearest fixed connection point on a node.
 * @param [in] node Diagram node.
 * @param [in] point Pointer in document coordinates.
 * @return Nearest port.
 */
export function nearestPort(node,point) {
  return nodePorts(node).reduce((best,p)=>Math.hypot(p.x-point.x,p.y-point.y)<Math.hypot(best.x-point.x,best.y-point.y)?p:best);
}

/** @brief Compute an outward axis-aligned escape point.
 * @param [in] node Diagram node.
 * @param [in] p Port.
 * @param [in] gap Distance outside the bounding box.
 * @return Escape point and perimeter side.
 */
function portEscape(node,p,gap) {
  const dx=(p.x-node.x-node.w/2)/(node.w/2),dy=(p.y-node.y-node.h/2)/(node.h/2);
  if (Math.abs(dx)>=Math.abs(dy)) {
    return {x:dx>=0?node.x+node.w+gap:node.x-gap,y:p.y,side:dx>=0?1:3};
  }
  return {x:p.x,y:dy>=0?node.y+node.h+gap:node.y-gap,side:dy>=0?2:0};
}

/** @brief Route a self-connection outside its node.
 * @param [in] node Diagram node.
 * @param [in] a Start port.
 * @param [in] b End port.
 * @return Intermediate route points.
 */
function selfPortBends(node,a,b) {
  const gap=40,s=portEscape(node,a,gap),t=portEscape(node,b,gap);
  const x=node.x-gap,y=node.y-gap,w=node.w+gap*2,h=node.h+gap*2;
  const corners=[{x:x+w,y},{x:x+w,y:y+h},{x,y:y+h},{x,y}];
  const along=(p)=>[p.x-x,p.y-y,x+w-p.x,y+h-p.y][p.side];
  const points=[{x:s.x,y:s.y}];
  let side=s.side;
  if (side!==t.side||along(t)<=along(s)) {
    do {
      points.push(corners[side]);side=(side+1)%4;
    } while (side!==t.side);
  }
  points.push({x:t.x,y:t.y});
  return points;
}

/** @brief Compute a routed connector with optional fixed outline ports.
 * @param [in] e Edge.
 * @param [in] nodes Node lookup.
 * @return Ordered path points.
 */
export function edgePath(e,nodes) {
  const a=nodes.get(e.from),b=nodes.get(e.to);
  const center=n=>({x:n.x+n.w/2,y:n.y+n.h/2});
  const ap=getPort(a,e.fromPort),bp=getPort(b,e.toPort);
  const ac=ap??(a?center(a):e.start),bc=bp??(b?center(b):e.end);
  const target=p=>({x:p.x,y:p.y,w:0,h:0});
  let bends=e.points??[];
  if (!bends.length&&a&&b&&a===b&&(ap||bp)) {
    const start=ap??getPort(a,nodePorts(a).reduce((best,p)=>p.x>best.x?p:best).id);
    const end=bp??getPort(b,nodePorts(b).reduce((best,p)=>p.y<best.y?p:best).id);
    return [start,...selfPortBends(a,start,end),end].map(p=>({x:p.x,y:p.y}));
  }
  if (a&&b&&a===b&&!bends.length) {
    bends=[{x:a.x+a.w+40,y:ac.y},{x:a.x+a.w+40,y:a.y-40},{x:ac.x,y:a.y-40}];
  } else if (!bends.length&&e.route==="orthogonal"&&(ap||bp)) {
    const start=ap?portEscape(a,ap,20):ac,end=bp?portEscape(b,bp,20):bc;
    const horizontal=p=>p.side===1||p.side===3;
    const sH=ap?horizontal(start):bp?!horizontal(end):true;
    const tH=bp?horizontal(end):!sH;
    bends=[{x:start.x,y:start.y}];
    if (sH===tH) {
      if (sH) {
        const x=(start.x+end.x)/2;
        bends.push({x,y:start.y},{x,y:end.y});
      } else {
        const y=(start.y+end.y)/2;
        bends.push({x:start.x,y},{x:end.x,y});
      }
    } else {
      bends.push(sH?{x:end.x,y:start.y}:{x:start.x,y:end.y});
    }
    bends.push({x:end.x,y:end.y});
    // For legacy automatic ends, the adjacent point must lie outside the node.
    if (a&&!ap) { bends.shift(); }
    if (b&&!bp) { bends.pop(); }
    if (!a&&!ap) { bends.shift(); }
    if (!b&&!bp) { bends.pop(); }
  } else if (!bends.length&&e.route==="orthogonal"&&ac.x!==bc.x&&ac.y!==bc.y) {
    if (Math.abs(bc.x-ac.x)>Math.abs(bc.y-ac.y)) {
      const x=(ac.x+bc.x)/2;
      bends=[{x,y:ac.y},{x,y:bc.y}];
    } else {
      const y=(ac.y+bc.y)/2;
      bends=[{x:ac.x,y},{x:bc.x,y}];
    }
  }
  const first=ap??(a?boundary(a,target(bends[0]??bc)):ac);
  const last=bp??(b?boundary(b,target(bends[bends.length-1]??ac)):bc);
  return [first,...bends,last].map(p=>({x:p.x,y:p.y}));
}

/** @brief Locate a label along a polyline by distance.
 * @param [in] points Path points.
 * @param [in] ratio Fraction of total length.
 * @return Interpolated position.
 */
export function pointOnPath(points,ratio) {
  const lengths=points.slice(1).map((p,i)=>Math.hypot(p.x-points[i].x,p.y-points[i].y));
  const total=lengths.reduce((sum,n)=>sum+n,0);
  let distance=Math.max(0,Math.min(1,ratio))*total;
  for (let i=0;i<lengths.length;i++) {
    if (lengths[i]&&distance<=lengths[i]) {
      const t=distance/lengths[i];
      return {x:points[i].x+(points[i+1].x-points[i].x)*t,y:points[i].y+(points[i+1].y-points[i].y)*t};
    }
    distance-=lengths[i];
  }
  return {...points[points.length-1]};
}

/** @brief Compute a movable edge label baseline relative to its routed path.
 * @param [in] edge Connector.
 * @param [in] key Label field.
 * @param [in] points Ordered path points.
 * @return Label baseline coordinates.
 */
export function edgeLabelPosition(edge,key,points) {
  const ratio=key==="fromLabel"?.12:key==="toLabel"?.88:.5;
  const p=pointOnPath(points,ratio),offset=edge.labelOffsets?.[key];
  return {x:p.x+(offset?.x??0),y:p.y-8+(offset?.y??0)};
}

/** @brief Choose a high-resolution raster size within browser memory limits.
 * @param [in] width SVG width.
 * @param [in] height SVG height.
 * @return Raster dimensions.
 */
export function rasterSize(width,height) {
  if (![width,height].every(v=>Number.isFinite(v)&&v>0)) throw Error("画像サイズが不正です。");
  const scale=Math.min(2,8192/width,8192/height,Math.sqrt(16000000/(width*height)));
  return {width:Math.max(1,Math.floor(width*scale)),height:Math.max(1,Math.floor(height*scale))};
}
