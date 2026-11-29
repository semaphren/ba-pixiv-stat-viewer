/* Group chart presentation; numerical series stay in the shared Worker. */
(function(root,factory){'use strict';const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;root.CharacterGroupChart=api;})(typeof globalThis!=='undefined'?globalThis:this,function(){
  'use strict';
  const DAY=86400,COLORS=['#1468c4','#c45a15','#00876c','#8c4ba5','#ba314d','#7a6b00','#008a99','#785447','#5868a9','#5e7c32'];
  const finite=v=>v!=null&&Number.isFinite(v),stamp=day=>Date.parse(day+'T00:00:00+09:00')/1000,date=ts=>new Date((ts+32400)*1000).toISOString().slice(0,10);
  function memberMarkers(catalog,ids,{first=true,release=false,label,firstLabel,releaseLabel}){
    const entities=new Map(catalog.entities.map(e=>[e.id,e])),chars=new Map(catalog.characters.map(c=>[c.id,c])),days=new Map();
    function add(day,kind,id){if(!day||!Number.isFinite(stamp(day)))return;if(!days.has(day))days.set(day,new Map());const kinds=days.get(day);if(!kinds.has(kind))kinds.set(kind,new Map());kinds.get(kind).set(id,label(id));}
    for(const id of new Set(ids)){const entity=entities.get(id),c=chars.get(entity?.characterId||id);if(!entity||!c)continue;
      const source=entity.first||(id===c.id?c.first:null),day=source?.date||(source?.timestamp!=null?date(source.timestamp):null);
      if(first)add(day,'first',id);if(release)add(entity.release||c.release,'release',id);
    }
    return [...days].sort(([a],[b])=>a.localeCompare(b)).map(([day,kinds])=>{
      const label=[...kinds].map(([kind,names])=>(kind==='first'?firstLabel:releaseLabel)+': '+[...new Set(names.values())].join(', ')).join(' / ');
      return {date:day,ts:stamp(day),kind:[...kinds.keys()].join(' '),label,fullLabel:label};
    });
  }
  function create({container,readout,legend,zoomButton,I,label,onRangeChange,onSelectDate,getPoint}){
    const UI=globalThis.CharacterUI,Plot=globalThis.CharacterOverview,Timeline=globalThis.CharacterTimeline,t=(key,p)=>I.t(key,p),esc=UI.esc,fmt=(v,d=1,minimum=0)=>I.number(v,d,minimum);
    let response=null,options=null,layout=null,hover=null,pinned=null,timeline=null,pointKey=null,pointEpoch=0,pointFlight=null,pendingPoint=null,pointDisplay=null,disposed=false;
    const pointCache=new Map();
    function range(){const start=response.ts[0],length=response.ts.length;return Timeline.limit(Math.round((stamp(options.from)-start)/DAY),Math.round((stamp(options.to)-start)/DAY),length);}
    function color(id){return id==='$group'?'#171b20':options.colors[id];}
    function updateRange(first,last){const next=Timeline.limit(first,last,response.ts.length);onRangeChange(date(response.ts[0]+next.first*DAY),date(response.ts[0]+next.last*DAY));}
    function draw(imageOptions=null){
      if(!response||!options)return;
      const {first,last}=range(),width=imageOptions?.width||UI.chartSize(container).width,left=width<420?54:72,right=20,
        events=Timeline.eventLabels((options.markers||[]).filter(event=>event.ts>=response.ts[0]+first*DAY&&event.ts<=response.ts[0]+last*DAY),{width,left,right,from:response.ts[0]+first*DAY,to:response.ts[0]+Math.max(first+1,last)*DAY}),
        lanes=events.length?Math.max(...events.map(event=>event.lane+event.lines.length)):0,height=imageOptions?(imageOptions.height||300)+lanes*16:Math.max(148+lanes*16,timeline.height(214+lanes*16)),top=34+lanes*16,bottom=34,pw=width-left-right,ph=height-top-bottom,pin=imageOptions&&!options.daySelected?null:pinned;
      const percentage=options.metric==='ipShare',lines=response.lines.map(line=>({...line,values:line[options.metric].map((value,index)=>percentage&&response.ipDenominators[index]<100?null:value)})),values=lines.flatMap(line=>line.values).filter(finite),
        scale=Plot.scale(values.length?Math.max(...values):1,!['rollingMean','ipShare'].includes(options.metric)),x=i=>left+(i-first)/Math.max(1,last-first)*pw,y=v=>top+ph-v/scale.top*ph,
        digits=percentage?Math.max(1,Math.min(6,-Math.floor(Math.log10(scale.ticks[1]-scale.ticks[0]||1)))):options.metric==='rollingMean'?1:0;
      const axes=scale.ticks.map(v=>`<line x1="${left}" x2="${width-right}" y1="${y(v)}" y2="${y(v)}" class="overview-grid timeline-grid" stroke="#e7edf4" stroke-width="1" vector-effect="non-scaling-stroke"/><text x="${left-8}" y="${y(v)+4}" text-anchor="end">${esc((v>=1000?fmt(v/1000,1,options.metric==='rollingMean'?1:0)+'k':fmt(v,digits,options.metric==='rollingMean'?1:0))+(percentage?'%':''))}</text>`).join('');
      const indices=Timeline.ticks({first,last},response.ts.length,width<480?3:6);
      const dateAxis=Timeline.dateAxis({values:indices,x,top,bottom:height-bottom,label:i=>date(response.ts[i]).slice(2),labelY:height-11}),ticks=dateAxis.grid+dateAxis.ticks,
        markers=Timeline.eventMarkers(events,{x:ts=>x((ts-response.ts[0])/DAY),top,bottom:height-bottom});
      const computedFrom=response.context.from+(['cumulative','ipShare'].includes(options.metric)?0:(response.context.nDays-1)*DAY),computedTo=response.context.to-DAY;
      const shade=(a,b)=>b>a?`<rect class="group-uncomputed" x="${a}" y="${top}" width="${b-a}" height="${ph}"/>`:'';
      const shades=shade(left,Math.min(width-right,Math.max(left,x((computedFrom-response.ts[0])/DAY))))+shade(Math.max(left,Math.min(width-right,x((computedTo-response.ts[0])/DAY))),width-right);
      const paths=lines.map(line=>`<path d="${Plot.linePath(line.values,0,response.ts.length-1,x,y)}" fill="none" stroke="${esc(color(line.id))}" stroke-width="${line.id==='$group'?1.9:1.5}"/>`).join('');
      let maxima='';
      if(options.metric==='rolling')for(const line of lines){const valid=line.values.slice(Math.max(0,first),Math.min(response.ts.length,last+1)).filter(finite);if(!valid.length)continue;const max=Math.max(...valid);
        for(let index=Math.max(0,first);index<=Math.min(response.ts.length-1,last);index++)if(finite(line.values[index])&&Math.abs(line.values[index]-max)<1e-8)maxima+=`<line x1="${x(index)}" x2="${x(index)}" y1="${top}" y2="${top+ph}" class="group-maximum-line"/><rect x="${x(index)-5}" y="${y(max)-5}" width="10" height="10" class="group-maximum-point"/>`;
      }
      const metricLabel=t({cumulative:'series.cumulative',ipShare:'groups.chart_ip_share',rolling:'series.n',rollingMean:'series.mean'}[options.metric])+' ('+t('rating.short.'+response.context.rating)+')',selectedVisible=pin!=null&&pin>=first&&pin<=last;
      const background=`${shades}${Timeline.layers({id:'group',x,top,bottom:top+ph,first,last,dataFirst:-1,dataLast:response.ts.length-1,selected:pin,window:['rolling','rollingMean'].includes(options.metric)?response.context.nDays:0,label:esc(t('series.no_data'))})}`;
      const source=`<svg id="group-timeline-svg" data-timeline-plot="" data-plot-left="${left}" data-plot-right="${right}" data-ymax="${scale.top}" data-xfirst="${first}" data-xlast="${last}" class="overview-svg group-series-svg" viewBox="0 0 ${width} ${height}" role="img" aria-label="${esc(t('groups.chart_title'))}"><defs><clipPath id="group-series-clip"><rect x="${left}" y="${top}" width="${pw}" height="${ph}"/></clipPath></defs><text class="overview-ylabel" x="8" y="17">${esc(metricLabel)}</text>${background}${axes}<path d="M${left},${top}V${top+ph}H${width-right}V${top}" class="overview-axis"/>${ticks}${markers}<g clip-path="url(#group-series-clip)">${paths}${maxima}<line class="overview-selected-line group-pin-line" x1="${selectedVisible?x(pin):0}" x2="${selectedVisible?x(pin):0}" y1="${top}" y2="${top+ph}" visibility="${imageOptions&&selectedVisible?'visible':'hidden'}"/><line class="overview-hover-line" y1="${top}" y2="${top+ph}" visibility="hidden"/><g class="group-hover-points">${imageOptions&&selectedVisible?lines.filter(line=>finite(line.values[pin])).map(line=>`<circle cx="${x(pin)}" cy="${y(line.values[pin])}" r="3" fill="${esc(color(line.id))}"/>`).join(''):''}</g></g><text class="overview-selected-label" x="${selectedVisible?Math.max(left+4,Math.min(width-right-4,x(pin))):left}" y="${top-7}" text-anchor="${selectedVisible&&x(pin)>(left+width-right)/2?'end':'start'}"${selectedVisible?'':' visibility="hidden"'}>${pin==null?'':esc(date(response.ts[pin]))}</text></svg>`;
      if(imageOptions)return source;container.innerHTML=source;
      legend.innerHTML=(lines.length?lines.map(line=>`<span><i style="border-color:${esc(color(line.id))}"></i>${esc(label(line.id))}</span>`).join(''):`<span>${esc(t('groups.choose_lines'))}</span>`)+`<span><i class="group-shade-key"></i>${esc(t('groups.uncomputed'))}</span>`+(options.metric==='rolling'&&lines.length?`<span><i class="group-maximum-key"></i>${esc(t('series.maximum'))}</span>`:'');
      layout={width,left,right,first,last,x,y,lines};
      inspect();
    }
    function inspect(){
      if(!layout)return;const {first,last,x,y,lines}=layout,index=hover??pinned??last,visible=index>=first&&index<=last,svg=container.querySelector('svg');
      for(const [selector,selected] of [['.overview-hover-line',hover],['.group-pin-line',pinned]]){const line=svg.querySelector(selector),show=selected!=null&&selected>=first&&selected<=last;line.setAttribute('visibility',show?'visible':'hidden');if(show){line.setAttribute('x1',x(selected));line.setAttribute('x2',x(selected));}}
      svg.querySelector('.group-hover-points').innerHTML=visible?lines.filter(line=>finite(line.values[index])).map(line=>`<circle cx="${x(index)}" cy="${y(line.values[index])}" r="3" fill="${esc(color(line.id))}" stroke="white"/>`).join(''):'';
      inspectValues(index);
    }
    // Hover may cross hundreds of dates before one Worker result arrives. Keep
    // only the active request and the latest desired point, never a FIFO backlog.
    function requestPoint(job){
      pendingPoint=job;if(pointFlight||disposed)return;
      const request=pendingPoint;pendingPoint=null;pointFlight=request;
      Promise.resolve().then(()=>disposed||request.epoch!==pointEpoch?null:getPoint(request.day,request.metric)).then(value=>{
        if(disposed||request.epoch!==pointEpoch||value==null)return;
        if(pointCache.size>=128)pointCache.delete(pointCache.keys().next().value);pointCache.set(request.key,value);
        if(pointDisplay?.key===request.key&&response)pointDisplay.show(value);
      }).catch(error=>{
        if(!disposed&&request.epoch===pointEpoch&&pointDisplay?.key===request.key&&response)UI.failure(readout,{I,error,retry:()=>{pointKey=null;inspect();},id:'group-point-retry'});
      }).finally(()=>{pointFlight=null;if(!disposed&&pendingPoint)requestPoint(pendingPoint);});
    }
    function inspectValues(index){
      if(index<0||index>=response.ts.length){pointKey=null;pointDisplay=null;pendingPoint=null;readout.innerHTML='<strong>'+esc(date(response.ts[0]+index*DAY))+'</strong> <span>'+esc(t('series.no_data'))+'</span>';return;}
      const key=JSON.stringify([response.context,options.metric,response.ts[index]]);if(key===pointKey)return;pointKey=key;
      const day=date(response.ts[0]+index*DAY),metric=options.metric,metricLabel=t({cumulative:'series.cumulative',ipShare:'groups.chart_ip_share',rolling:'series.n',rollingMean:'series.mean'}[metric])+' ('+t('rating.short.'+response.context.rating)+')';
      const show=value=>{const rows=[value.total,...value.members.slice().sort((a,b)=>(b.value??-1)-(a.value??-1)||a.id.localeCompare(b.id))];readout.innerHTML=`<strong>${esc(day)}</strong><span class="group-readout-metric">${esc(metricLabel)}</span>`+(metric==='ipShare'?`<span data-group-denominator><b>${esc(t('groups.ip_post_count'))}</b> ${finite(value.ipDenominator)?esc(fmt(value.ipDenominator,0)):'—'}</span>`:'')+rows.map(row=>`<span data-group-readout="${esc(row.id)}"><b>${esc(label(row.id))}</b> ${finite(row.value)?esc(fmt(row.value,['rollingMean','ipShare'].includes(metric)?1:0,metric==='rollingMean'?1:0))+(metric==='ipShare'?'%':''):'—'}</span>`).join('')+(metric==='ipShare'&&finite(value.ipDenominator)&&value.ipDenominator<100?`<span class="small muted" data-group-excluded>${esc(t('groups.ip_share_excluded'))}</span>`:'');};
      pointDisplay={key,show};pendingPoint=null;
      if(pointCache.has(key)){show(pointCache.get(key));return;}
      readout.innerHTML=`<strong>${esc(day)}</strong>`+globalThis.CharacterUI.state({kind:'loading',message:t('loading.label'),compact:true});
      if(pointFlight?.key!==key||pointFlight.epoch!==pointEpoch)requestPoint({key,day,metric,epoch:pointEpoch});
    }
    function point(event){const svg=container.querySelector('svg');if(!layout||!svg)return null;let xx;if(svg.createSVGPoint&&svg.getScreenCTM?.()){const p=svg.createSVGPoint();p.x=event.clientX;p.y=event.clientY;xx=p.matrixTransform(svg.getScreenCTM().inverse()).x;}else{const rect=svg.getBoundingClientRect();xx=(event.clientX-rect.left)*layout.width/rect.width;}if(xx<layout.left||xx>layout.width-layout.right)return null;return Math.max(layout.first,Math.min(layout.last,Math.round(layout.first+(xx-layout.left)/(layout.width-layout.left-layout.right)*Math.max(1,layout.last-layout.first))));}
    function zoom(factor){if(!response)return;const next=Timeline.zoom(range(),factor,.5,response.ts.length);updateRange(next.first,next.last);}
    timeline=Timeline.create({zoomLock:UI.bindZoomLock(zoomButton,{I,container}),frame:container.parentElement,container,getView:range,getLength:()=>response?.ts.length||1,onRange:next=>updateRange(next.first,next.last),onResize:draw,onHover:event=>{hover=point(event);inspect();},onLeave:()=>{hover=null;inspect();},onSelect:event=>{const index=point(event);if(index!=null&&index>=0&&index<response.ts.length){hover=null;onSelectDate(date(response.ts[index]));}}});
    return {render(value,settings){if(disposed)return;response=value;options=settings;pinned=Math.max(0,Math.min(response.ts.length-1,Math.round((stamp(options.day)-response.ts[0])/DAY)));draw();},exportSVG:()=>draw({width:1232,height:300}),clear(){++pointEpoch;pointKey=null;pointDisplay=null;pendingPoint=null;pointCache.clear();response=null;options=null;layout=null;hover=null;container.innerHTML='';readout.innerHTML='';legend.innerHTML='';},resize:()=>draw(),zoom,reset(){if(response)updateRange(0,response.ts.length-1);},resetSize:()=>timeline.resetSize(),dispose(){disposed=true;timeline.dispose();++pointEpoch;pointCache.clear();pointKey=null;pointDisplay=null;pendingPoint=null;response=null;options=null;layout=null;hover=null;}};
  }
  return {create,COLORS,memberMarkers};
});
