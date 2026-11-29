/* Coupled two-dimensional scatter viewport. Centers are normalized to the
   full padded data extents; both axes always share one zoom scale. */
(function(root,factory){'use strict';const api=factory(root);if(typeof module==='object'&&module.exports)module.exports=api;root.CharacterRelationsView=api;})(typeof globalThis!=='undefined'?globalThis:this,function(root){
  'use strict';
  const MIN_SCALE=1/3,MAX_SCALE=1000,clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
  const finite=(v,fallback)=>Number.isFinite(v)?v:fallback;
  function normalize(view){
    view=view||{};const scale=clamp(finite(view.scale,1),MIN_SCALE,MAX_SCALE),span=1/scale;
    // Keep at least one third of the visible span overlapping the data extent.
    return {scale,x:clamp(finite(view.x,.5),-span/6,1+span/6),y:clamp(finite(view.y,.5),-span/6,1+span/6)};
  }
  function reset(){return {scale:1,x:.5,y:.5};}
  function extent(value){
    if(!Array.isArray(value)||!Number.isFinite(value[0])||!Number.isFinite(value[1]))return [0,1];
    const a=Math.min(value[0],value[1]),b=Math.max(value[0],value[1]);
    if(a!==b)return [a,b];const pad=Math.max(Math.abs(a)*.1,1);return [a-pad,b+pad];
  }
  function ranges(xExtent,yExtent,view){
    const v=normalize(view),span=1/v.scale;
    const range=(source,center)=>{const [lo,hi]=extent(source),width=hi-lo;return [lo+(center-span/2)*width,lo+(center+span/2)*width];};
    return {x:range(xExtent,v.x),y:range(yExtent,v.y)};
  }
  function zoom(view,factor,anchorX=.5,anchorY=.5){
    const v=normalize(view);if(!Number.isFinite(factor)||factor<=0)return v;
    const scale=clamp(v.scale*factor,MIN_SCALE,MAX_SCALE),delta=1/v.scale-1/scale;
    return normalize({scale,x:v.x+(clamp(finite(anchorX,.5),0,1)-.5)*delta,y:v.y+(clamp(finite(anchorY,.5),0,1)-.5)*delta});
  }
  function pan(view,dx,dy){const v=normalize(view);return normalize({scale:v.scale,x:v.x+finite(dx,0)/v.scale,y:v.y+finite(dy,0)/v.scale});}
  function create({container,getView,onChange,onEnd,zoomLock=null}){
    const pointers=new Map(),listeners=[],captures=new Set();let disposed=false,frame=0,timer=0,pending=null,drag=null,pinch=null,suppressClick=false;
    const current=()=>pending||normalize(getView?.());
    function geometry(){
      const svg=container.querySelector('svg[data-scatter-plot]');if(!svg)return null;
      const rect=svg.getBoundingClientRect(),box=svg.viewBox?.baseVal;
      if(!box||!(box.width>0)||!(box.height>0)||!(rect.width>0)||!(rect.height>0))return null;
      const read=key=>{const raw=svg.getAttribute('data-plot-'+key);return raw==null?NaN:Number(raw);};
      const left=read('left'),right=read('right'),top=read('top'),bottom=read('bottom');
      if(![left,right,top,bottom].every(Number.isFinite)||right<=left||bottom<=top)return null;
      return {left:rect.left+(left-box.x)*rect.width/box.width,top:rect.top+(top-box.y)*rect.height/box.height,width:(right-left)*rect.width/box.width,height:(bottom-top)*rect.height/box.height};
    }
    function anchor(point,g){return {x:clamp((point.x-g.left)/g.width,0,1),y:clamp(1-(point.y-g.top)/g.height,0,1)};}
    function flush(){if(frame){root.cancelAnimationFrame(frame);frame=0;}if(disposed||!pending)return;const value=pending;pending=null;onChange?.(value);}
    function change(value){if(disposed)return;pending=normalize(value);if(!frame)frame=root.requestAnimationFrame(()=>{frame=0;flush();});}
    function finish(){if(timer){root.clearTimeout(timer);timer=0;}flush();if(!disposed)onEnd?.(normalize(current()));}
    function capture(id){try{container.setPointerCapture(id);captures.add(id);}catch(_){} }
    function release(id){try{if(captures.has(id))container.releasePointerCapture(id);}catch(_){}captures.delete(id);}
    function pair(){const [a,b]=[...pointers.values()];return {x:(a.x+b.x)/2,y:(a.y+b.y)/2,distance:Math.hypot(a.x-b.x,a.y-b.y)};}
    function beginPinch(){const g=geometry();if(!g)return;pinch={...pair(),view:normalize(current()),geometry:g};drag=null;suppressClick=true;for(const id of pointers.keys())capture(id);}
    function down(event){
      if(disposed||(event.button!=null&&event.button!==0)||!Number.isFinite(event.clientX)||!Number.isFinite(event.clientY)||!geometry())return;
      if(!pointers.size)suppressClick=false;
      pointers.set(event.pointerId,{x:event.clientX,y:event.clientY});
      if(pointers.size===1)drag={x:event.clientX,y:event.clientY,view:normalize(current()),active:false};
      else if(pointers.size===2)beginPinch();
    }
    function move(event){
      if(disposed||!pointers.has(event.pointerId)||!Number.isFinite(event.clientX)||!Number.isFinite(event.clientY))return;
      pointers.set(event.pointerId,{x:event.clientX,y:event.clientY});const g=geometry();if(!g)return;
      if(pinch&&pointers.size>=2){
        if(!zoomLock?.allowed)return;
        event.preventDefault();const now=pair(),at=anchor(pinch,pinch.geometry),factor=pinch.distance>0?now.distance/pinch.distance:1;
        change(pan(zoom(pinch.view,factor,at.x,at.y),-(now.x-pinch.x)/g.width,(now.y-pinch.y)/g.height));return;
      }
      if(!drag)return;const dx=event.clientX-drag.x,dy=event.clientY-drag.y;
      if(!drag.active&&Math.hypot(dx,dy)<=4)return;
      if(!drag.active){drag.active=true;suppressClick=true;capture(event.pointerId);}
      event.preventDefault();change(pan(drag.view,-dx/g.width,dy/g.height));
    }
    function up(event){
      if(disposed||!pointers.has(event.pointerId))return;const active=!!pinch||drag?.active;
      pointers.delete(event.pointerId);release(event.pointerId);pinch=null;
      if(pointers.size>=2)beginPinch();
      else if(pointers.size===1){const [point]=pointers.values();drag={...point,view:normalize(current()),active:!!active};}
      else{drag=null;if(active)finish();}
    }
    // A click-sized press has no explicit capture. If it leaves the plot and
    // releases elsewhere, discard it here so a missing pointerup cannot block
    // later wheel gestures. Captured drags and pinches continue off the plot.
    function leave(event){if(!captures.has(event.pointerId))up(event);}
    function wheel(event){
      if(disposed||!zoomLock?.allowed||pointers.size||!Number.isFinite(event.deltaY)||!Number.isFinite(event.clientX)||!Number.isFinite(event.clientY))return;
      const g=geometry();if(!g)return;event.preventDefault();const at=anchor({x:event.clientX,y:event.clientY},g),delta=event.deltaY*(event.deltaMode===1?16:event.deltaMode===2?g.height:1);
      change(zoom(current(),Math.exp(clamp(-delta*.001,-.1,.1)),at.x,at.y));
      if(timer)root.clearTimeout(timer);timer=root.setTimeout(()=>{timer=0;finish();},160);
    }
    function click(event){if(suppressClick){suppressClick=false;event.preventDefault();event.stopImmediatePropagation();}}
    function add(type,fn,options){container.addEventListener(type,fn,options);listeners.push([type,fn,options]);}
    add('wheel',wheel,{passive:false});add('pointerdown',down);add('pointermove',move,{passive:false});add('pointerup',up);add('pointercancel',up);add('pointerleave',leave);add('lostpointercapture',up);add('click',click,true);
    return {dispose(){if(disposed)return;disposed=true;if(frame)root.cancelAnimationFrame(frame);if(timer)root.clearTimeout(timer);frame=timer=0;pending=null;for(const id of [...captures])release(id);pointers.clear();drag=pinch=null;for(const args of listeners)container.removeEventListener(...args);listeners.length=0;}};
  }
  return Object.freeze({normalize,ranges,zoom,pan,reset,create});
});
