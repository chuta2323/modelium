/** @file layout.test.mjs @brief Regression tests for direct manipulation geometry. */
import test from "node:test";
import assert from "node:assert/strict";
import {ports,nearestPort,route,snap} from "../layout.mjs";
const a={x:100,y:100,w:140,h:60,node:{kind:"process"}};
const b={x:400,y:300,w:140,h:60,node:{kind:"decision"}};
test("rectangle and diamond expose eight outline ports",()=>{
  assert.equal(Object.keys(ports(a)).length,8);
  assert.equal(Object.keys(ports(b)).length,8);
  assert.deepEqual(ports(a).e,{x:240,y:130});
  assert.deepEqual(ports(b).v0,{x:470,y:300});
  assert.equal(nearestPort(b,{x:470,y:299}),"v0");
});
test("fixed endpoints follow the node outline",()=>{
  const p=route(a,b,false,0,{fromPort:"e",toPort:"v0"});
  assert.deepEqual(p[0],ports(a).e);
  assert.deepEqual(p.at(-1),ports(b).v0);
});
test("straight and manually bent routes preserve endpoints",()=>{
  assert.equal(route(a,b,false,0,{mode:"straight"}).length,2);
  assert.deepEqual(route(a,b,false,0,{fromPort:"e",toPort:"v0",points:[{x:320,y:200}]})[1],{x:320,y:200});
});
test("sequence messages retain ordered horizontal positions",()=>{
  assert.equal(route(a,b,true,2,{points:[{x:0,y:0}]})[0].y,270);
  assert.equal(snap(53),60);
});

test("fixed ports facing away route around node interiors",()=>{
  const left={x:100,y:100,w:140,h:60,node:{kind:"process"}};
  const right={x:400,y:100,w:140,h:60,node:{kind:"process"}};
  const p=route(left,right,false,0,{fromPort:"w",toPort:"e"});
  assert.deepEqual(p[0],ports(left).w);
  assert.deepEqual(p.at(-1),ports(right).e);
  assert.ok(p.some(q=>q.y<=80||q.y>=180));
  for(let i=1;i<p.length;i++){
    assert.ok(p[i-1].x===p[i].x||p[i-1].y===p[i].y);
  }
});
test("automatic path avoids duplicate points and honors polygon boundary",()=>{
  const p=route(a,b,false,0);
  assert.ok(Object.values(ports(a)).some(q=>q.x===p[0].x&&q.y===p[0].y));
  assert.ok(Object.values(ports(b)).some(q=>q.x===p.at(-1).x&&q.y===p.at(-1).y));
  assert.ok(p.slice(1).every((q,i)=>q.x!==p[i].x||q.y!==p[i].y));
});
