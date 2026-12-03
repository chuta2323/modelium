/** @file layout.mjs @brief Diagram-specific automatic layout and connector geometry. */
const GRID_SIZE=20;
/** @brief Snap a coordinate to the drawing grid.
 * @param [in] value Coordinate.
 * @return Snapped coordinate.
 */
export function snap(value){return Math.round(value/GRID_SIZE)*GRID_SIZE;}
/** @brief Calculate a node's drawing dimensions.
 * @param [in] node Node.
 * @param [in] type Diagram family.
 * @return Dimensions.
 */
export function size(node,type){
  if(node.kind==="start"||node.kind==="end")return {w:40,h:40};
  if(type==="class")return {w:Math.max(180,snap(Math.max(node.label.length,...node.members.map(m=>m.length))*8+40)),h:Math.max(80,snap(55+node.members.length*18))};
  return {w:Math.min(400,Math.max(140,snap(node.label.length*14+40))),h:node.kind==="decision"?100:60};
}
/** @brief Compute deterministic initial positions, respecting direction and sequence order.
 * @param [in] graph Graph model.
 * @return Map from node ID to coordinates.
 */
export function autoLayout(graph){
  const result=new Map();
  if(graph.type==="sequence"){
    let x=60;
    for(const n of graph.nodes){result.set(n.id,{x,y:40});x+=size(n,graph.type).w+80;}
    return result;
  }
  const indegree=new Map(graph.nodes.map(n=>[n.id,0])),out=new Map(graph.nodes.map(n=>[n.id,[]]));
  for(const e of graph.edges){
    if(e.from===e.to||!out.has(e.from)||!indegree.has(e.to))continue;
    out.get(e.from).push(e.to);indegree.set(e.to,indegree.get(e.to)+1);
  }
  const levels=new Map(),queue=graph.nodes.filter(n=>indegree.get(n.id)===0).map(n=>n.id);
  for(const id of queue){levels.set(id,0);}
  for(let i=0;i<queue.length;i++){
    const id=queue[i];
    for(const to of out.get(id)){
      levels.set(to,Math.max(levels.get(to)??0,(levels.get(id)??0)+1));
      indegree.set(to,indegree.get(to)-1);
      if(indegree.get(to)===0){queue.push(to);}
    }
  }
  // Cycles are assigned stable levels without repeated graph traversal.
  for(const n of graph.nodes){if(!levels.has(n.id)){levels.set(n.id,0);}}
  const rows=new Map();
  for(const n of graph.nodes){const level=levels.get(n.id);if(!rows.has(level)){rows.set(level,[]);}rows.get(level).push(n);}
  const horizontal=["LR","RL"].includes(graph.direction),reverse=["BT","RL"].includes(graph.direction);
  const ordered=[...rows.entries()].sort((a,b)=>reverse?b[0]-a[0]:a[0]-b[0]);
  let major=60;
  for(const [,nodes] of ordered){
    let minor=60,extent=0;
    for(const n of nodes){
      const {w,h}=size(n,graph.type);
      result.set(n.id,horizontal?{x:major,y:minor}:{x:minor,y:major});
      minor+=horizontal?h+60:w+60;extent=Math.max(extent,horizontal?w:h);
    }
    major+=extent+80;
  }
  return result;
}

/** @brief Return vertex and midpoint ports on the actual outline.
 * @param [in] r Node rectangle.
 * @return Map of stable port names and positions.
 */
export function ports(r){
  const {x,y,w,h}=r,cx=x+w/2,cy=y+h/2,k=r.node?.kind;
  const polygon=k==="decision"?[[cx,y],[x+w,cy],[cx,y+h],[x,cy]]:k==="io"?[[x+20,y],[x+w,y],[x+w-20,y+h],[x,y+h]]:null;
  const p={};
  if(polygon){
    for(let i=0;i<4;i++){
      const a=polygon[i],b=polygon[(i+1)%4];
      p["v"+i]={x:a[0],y:a[1]};
      p["m"+i]={x:(a[0]+b[0])/2,y:(a[1]+b[1])/2};
    }
    return p;
  }
  for(const [id,dx,dy] of [["nw",-1,-1],["n",0,-1],["ne",1,-1],["e",1,0],["se",1,1],["s",0,1],["sw",-1,1],["w",-1,0]]){
    let px=cx+dx*w/2,py=cy+dy*h/2;
    if(k==="start"||k==="end"){
      const d=Math.hypot(dx,dy);px=cx+15*dx/d;py=cy+15*dy/d;
    }else if((k==="terminal"||k==="state")&&dx&&dy){
      const inset=Math.min(18,h/2)*(1-Math.SQRT1_2);px-=dx*inset;py-=dy*inset;
    }
    p[id]={x:px,y:py};
  }
  return p;
}
/** @brief Find the nearest outline port to a position.
 * @param [in] r Node rectangle.
 * @param [in] target Target point.
 * @return Port name.
 */
export function nearestPort(r,target){
  return Object.entries(ports(r)).reduce((best,[id,p])=>Math.hypot(p.x-target.x,p.y-target.y)<best.d?{id,d:Math.hypot(p.x-target.x,p.y-target.y)}:best,{id:"",d:Infinity}).id;
}
/** @brief Extend a fixed endpoint outside its outline along the dominant outward axis.
 * @param [in] r Node rectangle.
 * @param [in] p Port location.
 * @return Escape point.
 */
function escapePort(r,p){
  const dx=(p.x-r.x-r.w/2)/r.w,dy=(p.y-r.y-r.h/2)/r.h;
  return Math.abs(dx)>=Math.abs(dy)?{x:dx>=0?r.x+r.w+20:r.x-20,y:p.y}:{x:p.x,y:dy>=0?r.y+r.h+20:r.y-20};
}

/** @brief Detect intersection with the open interior of a rectangle.
 * @param [in] a Segment start.
 * @param [in] b Segment end.
 * @param [in] r Node bounds.
 * @retval true Segment crosses the interior.
 * @retval false Segment stays outside.
 */
function crossesInterior(a,b,r){
  if(a.x===b.x)return a.x>r.x&&a.x<r.x+r.w&&Math.max(a.y,b.y)>r.y&&Math.min(a.y,b.y)<r.y+r.h;
  if(a.y===b.y)return a.y>r.y&&a.y<r.y+r.h&&Math.max(a.x,b.x)>r.x&&Math.min(a.x,b.x)<r.x+r.w;
  return true;
}
/** @brief Remove duplicate and redundant collinear points from automatic paths.
 * @param [in] path Candidate route.
 * @return Compact route.
 */
function compactPath(path){
  const out=[];
  for(const p of path){
    const b=out.at(-1),a=out.at(-2);
    if(b&&p.x===b.x&&p.y===b.y)continue;
    if(a&&b&&((a.x===b.x&&b.x===p.x&&(b.y-a.y)*(p.y-b.y)>=0)||(a.y===b.y&&b.y===p.y&&(b.x-a.x)*(p.x-b.x)>=0))){
      out.pop();
    }
    out.push(p);
  }
  return out;
}
/** @brief Generate a polyline between two node rectangles or lifelines.
 * @param [in] a Source rectangle.
 * @param [in] b Target rectangle.
 * @param [in] sequence Whether this is a sequence diagram.
 * @param [in] index Message order.
 * @param [in] geometry Optional fixed endpoints, route and bends.
 * @return Array of points.
 */
export function route(a,b,sequence,index,geometry={}){
  const ax=a.x+a.w/2,ay=a.y+a.h/2,bx=b.x+b.w/2,by=b.y+b.h/2;
  if(sequence){
    const y=150+index*60;
    return ax===bx?[{x:ax,y},{x:ax+48,y},{x:ax+48,y:y+24},{x:ax,y:y+24}]:[{x:ax,y},{x:bx,y}];
  }
  const ap=ports(a),bp=ports(b),manual=geometry.points??[];
  const start=ap[geometry.fromPort]??ap[nearestPort(a,manual[0]??(a===b?{x:a.x+a.w,y:ay}:{x:bx,y:by}))];
  const end=bp[geometry.toPort]??bp[nearestPort(b,manual.at(-1)??(a===b?{x:ax,y:a.y}:{x:ax,y:ay}))];
  if(manual.length)return [start,...manual,end];
  if(geometry.mode==="straight"&&a!==b)return [start,end];
  const first=escapePort(a,start),last=escapePort(b,end),gap=20;
  const xs=[(first.x+last.x)/2,Math.min(a.x,b.x)-gap,Math.max(a.x+a.w,b.x+b.w)+gap];
  const ys=[(first.y+last.y)/2,Math.min(a.y,b.y)-gap,Math.max(a.y+a.h,b.y+b.h)+gap];
  const candidates=[
    [first,{x:last.x,y:first.y},last],
    [first,{x:first.x,y:last.y},last],
    ...xs.map(x=>[first,{x,y:first.y},{x,y:last.y},last]),
    ...ys.map(y=>[first,{x:first.x,y},{x:last.x,y},last])
  ];
  for(const x of xs.slice(1)){
    for(const y of ys.slice(1)){
      candidates.push([first,{x,y:first.y},{x,y},{x:last.x,y},last]);
      candidates.push([first,{x:first.x,y},{x,y},{x,y:last.y},last]);
    }
  }
  const valid=candidates.filter(path=>path.slice(1).every((p,i)=>!crossesInterior(path[i],p,a)&&!crossesInterior(path[i],p,b)));
  const cost=path=>path.slice(1).reduce((sum,p,i)=>sum+Math.hypot(p.x-path[i].x,p.y-path[i].y),0)+path.length*2;
  const chosen=(valid.length?valid:candidates).reduce((best,path)=>cost(path)<cost(best)?path:best);
  // Preserve a visible loop when both endpoints share a port.
  if(a===b&&start.x===end.x&&start.y===end.y){
    const x=a.x+a.w+gap,y=a.y-gap,outerX=a.x-gap;
    const side=first.x< a.x?outerX:x;
    return compactPath([start,first,{x:side,y:first.y},{x:side,y},{x:side===x?outerX:x,y},{x:side===x?outerX:x,y:first.y},first,start]);
  }
  return compactPath([start,...chosen,end]);
}
/** @brief Locate the midpoint along a connector.
 * @param [in] points Polyline.
 * @return Midpoint.
 */
export function midpoint(points){
  const lengths=points.slice(1).map((p,i)=>Math.hypot(p.x-points[i].x,p.y-points[i].y));
  let d=lengths.reduce((sum,n)=>sum+n,0)/2;
  for(let i=0;i<lengths.length;i++){
    if(lengths[i]&&d<=lengths[i]){const a=points[i],b=points[i+1],t=d/lengths[i];return {x:a.x+(b.x-a.x)*t,y:a.y+(b.y-a.y)*t};}
    d-=lengths[i];
  }
  return points[0];
}
