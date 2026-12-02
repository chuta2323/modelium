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
/** @brief Generate a polyline between two node rectangles or lifelines.
 * @param [in] a Source rectangle.
 * @param [in] b Target rectangle.
 * @param [in] sequence Whether this is a sequence diagram.
 * @param [in] index Message order.
 * @return Array of points.
 */
export function route(a,b,sequence,index){
  const ax=a.x+a.w/2,ay=a.y+a.h/2,bx=b.x+b.w/2,by=b.y+b.h/2;
  if(sequence){
    const y=150+index*60;
    return ax===bx?[{x:ax,y},{x:ax+48,y},{x:ax+48,y:y+24},{x:ax,y:y+24}]:[{x:ax,y},{x:bx,y}];
  }
  if(a===b)return [{x:a.x+a.w,y:ay},{x:a.x+a.w+40,y:ay},{x:a.x+a.w+40,y:a.y-30},{x:ax,y:a.y-30},{x:ax,y:a.y}];
  if(Math.abs(bx-ax)>Math.abs(by-ay)){
    const start={x:bx>=ax?a.x+a.w:a.x,y:ay},end={x:bx>=ax?b.x:b.x+b.w,y:by};
    return [start,{x:(start.x+end.x)/2,y:ay},{x:(start.x+end.x)/2,y:by},end];
  }
  const start={x:ax,y:by>=ay?a.y+a.h:a.y},end={x:bx,y:by>=ay?b.y:b.y+b.h};
  return [start,{x:ax,y:(start.y+end.y)/2},{x:bx,y:(start.y+end.y)/2},end];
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
