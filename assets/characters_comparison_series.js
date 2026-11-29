/* Two-item signed differences; viewport gestures reuse the common timeline. */
(function(root,factory){'use strict';const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;root.CharacterComparisonSeries=api;})(typeof globalThis!=='undefined'?globalThis:this,function(){
  'use strict';
  const DAY=86400,COLORS=['#176bc0','#b6531a'],KEYS={cumulative:'series.cumulative',rolling:'series.n',rollingMean:'series.mean'},finite=v=>v!=null&&Number.isFinite(v),stamp=d=>Date.parse(d+'T00:00:00+09:00')/1000,date=t=>new Date((t+32400)*1000).toISOString().slice(0,10);
  function values(response,metric){
    if(!KEYS[metric]||response.items.length!==2)throw Error('Invalid comparison series');
    const a=response.items[0][metric],b=response.items[1][metric];
    return {a,b,difference:a.map((v,i)=>finite(v)&&finite(b[i])?v-b[i]:null)};
  }
  function leadDays(difference){
    let total=0,first=0,second=0,draw=0;
    for(const value of difference){if(!finite(value))continue;total++;if(Math.abs(value)<=1e-8)draw++;else if(value>0)first++;else second++;}
    return {total,first,second,draw};
  }
  function exportRows(response,settings){
    const {a,b,difference}=values(response,settings.metric),leaders=leadDays(difference),context=response.context,nKey=settings.metric==='cumulative'?'cumulativeN':'rollingN',rows=[['date','interval_start_timestamp','interval_end_exclusive_timestamp','item_1_id','item_1_name','item_1_scopes','item_1_value','item_1_eligible_members','item_2_id','item_2_name','item_2_scopes','item_2_value','item_2_eligible_members','difference','both_available','metric','n_days','rating','calculation','aggregation_start','aggregation_end','display_start','display_end','selected_date','show_originals','include_npc','lead_days_item_1','lead_days_item_2','draw_days','comparable_days','timezone']];
    for(let i=0;i<response.ts.length;i++){
      const day=date(response.ts[i]);if(day<settings.from||day>settings.to)continue;
      const end=response.ts[i]+DAY,start=settings.metric==='cumulative'?context.from:end-context.nDays*DAY;
      rows.push([day,start,end,response.items[0].id,settings.names[0],settings.scopes[0].join('|'),a[i],response.items[0][nKey][i],response.items[1].id,settings.names[1],settings.scopes[1].join('|'),b[i],response.items[1][nKey][i],difference[i],finite(difference[i]),settings.metric,context.nDays,context.rating,response.calculation,date(context.from),date(context.to-DAY),settings.from,settings.to,settings.daySelected?settings.day:'',settings.showOriginals,settings.includeNPC,leaders.first,leaders.second,leaders.draw,leaders.total,'UTC+9']);
    }
    return rows;
  }
  function create({container,readout,legend,summary,zoomButton,I,onRangeChange,onSelectDate}){
    const UI=globalThis.CharacterUI,T=globalThis.CharacterTimeline,P=globalThis.CharacterOverview,t=(key,p)=>I.t(key,p),esc=UI.esc;
    let response=null,options=null,series=null,geometry=null,timeline=null,hover=null,disposed=false,cacheSource=null;const valueCache=new Map();
    const view=()=>T.limit(Math.round((stamp(options.from)-response.ts[0])/DAY),Math.round((stamp(options.to)-response.ts[0])/DAY),response.ts.length);
    const change=next=>onRangeChange(date(response.ts[0]+next.first*DAY),date(response.ts[0]+next.last*DAY));
    const show=v=>finite(v)?I.number(v,options.metric==='rollingMean'||response.calculation==='members'?1:0,options.metric==='rollingMean'||response.calculation==='members'?1:0):'—';
    function draw(imageOptions=null){
      if(disposed||!response||!options)return;
      if(cacheSource!==response){valueCache.clear();cacheSource=response;}
      if(!valueCache.has(options.metric)){const value=values(response,options.metric);valueCache.set(options.metric,{...value,leaders:leadDays(value.difference)});}
      series=valueCache.get(options.metric);
      const {first,last}=view(),width=imageOptions?.width||UI.chartSize(container).width,baseHeight=imageOptions?330:timeline.height(330),left=width<480?60:78,right=20,
        canvas=document.createElement('canvas'),context=canvas.getContext('2d');context.font='600 13px Arial,"Noto Sans KR",Meiryo,sans-serif';
      const wrap=text=>{const lines=[];let line='';for(const c of text){if(line&&context.measureText(line+c).width>width-42){lines.push(line);line='';}line+=c;}if(line)lines.push(line);return lines;},
        names=options.names.map(name=>wrap(t('compare.series.leads',{name}))),height=Math.max(baseHeight,202+(names[0].length+names[1].length)*16),top=24+names[0].length*16,bottom=height-18-names[1].length*16,middle=(top+bottom)/2,pw=width-left-right,ph=bottom-top,
        maximum=Math.max(0,...(options.showOriginals?[...series.a.filter(finite),...series.b.filter(finite)]:[]),...series.difference.filter(finite).map(Math.abs)),scale=P.scale(maximum,options.metric!=='rollingMean'&&response.calculation==='group'),
        x=i=>left+(i-first)/Math.max(1,last-first)*pw,y=v=>middle-v/scale.top*ph/2,selected=options.daySelected?Math.round((stamp(options.day)-response.ts[0])/DAY):null;
      const ticks=[...scale.ticks.slice(1).reverse().map(v=>-v),...scale.ticks],tick=v=>Math.abs(v)>=1000?I.number(v/1000,1)+'k':show(v),axes=ticks.map(v=>`<line x1="${left}" x2="${width-right}" y1="${y(v)}" y2="${y(v)}" class="timeline-grid" stroke="#e7edf4" stroke-width="1"/><text x="${left-8}" y="${y(v)+4}" text-anchor="end">${esc((v>0?'+':'')+tick(v))}</text>`).join(''),
        dates=T.dateAxis({values:T.ticks({first,last},response.ts.length,width<480?3:6),x,top,bottom:middle,label:i=>date(response.ts[i]).slice(2),labelY:middle+19});
      // Date grids extend over the whole plot, while their ticks sit at zero.
      const dateGrid=dates.grid.replaceAll('y2="'+middle+'"','y2="'+bottom+'"'),path=P.linePath(series.difference,0,response.ts.length-1,x,y),raw1=P.linePath(series.a,0,response.ts.length-1,x,y),raw2=P.linePath(series.b.map(v=>finite(v)?-v:null),0,response.ts.length-1,x,y),
        edgeFrom=response.context.from+(['rolling','rollingMean'].includes(options.metric)?response.context.nDays-1:0)*DAY,edgeTo=response.context.to-DAY,
        shade=(a,b)=>b>a?`<rect class="group-uncomputed" x="${a}" y="${top}" width="${b-a}" height="${ph}"/>`:'',clamp=v=>Math.max(left,Math.min(width-right,v)),
        background=shade(left,clamp(x((edgeFrom-response.ts[0])/DAY)))+shade(clamp(x((edgeTo-response.ts[0])/DAY)),width-right)+T.layers({id:'comparison',x,top,bottom,first,last,dataFirst:-1,dataLast:response.ts.length-1,selected,window:options.metric==='cumulative'?0:response.context.nDays,label:esc(t('series.no_data'))});
      const directionLabels=names.map((lines,i)=>{const firstY=i?height-10-(lines.length-1)*16:16,lastY=firstY+(lines.length-1)*16,arrowX=8+context.measureText(lines.at(-1)).width+7,arrowY=lastY-5;return `<g class="comparison-direction-label" data-direction="${i?'lower':'upper'}" fill="${COLORS[i]}"><text x="8" y="${firstY}">${lines.map((line,j)=>`<tspan x="8" y="${firstY+j*16}">${esc(line)}</tspan>`).join('')}</text><path d="M${arrowX} ${arrowY+5}v-10m-4 4l4-4 4 4" transform="${i?'rotate(180 '+arrowX+' '+arrowY+')':''}" fill="none" stroke="${COLORS[i]}" stroke-width="1.7" aria-hidden="true"/></g>`;}).join(''),
        originals=options.showOriginals?`<path d="${raw1}" class="comparison-original" stroke="${COLORS[0]}"/><path d="${raw2}" class="comparison-original" stroke="${COLORS[1]}"/>`:'';
      const pin=imageOptions&&selected!=null&&selected>=first&&selected<=last?`<line class="series-selected-line" x1="${x(selected)}" x2="${x(selected)}" y1="${top}" y2="${bottom}"/>${points(selected,x,y)}`:'',style=imageOptions?'<style>.comparison-series-svg text{font-size:12px;fill:#182a3b}.comparison-direction-label text{font-size:13px;font-weight:600;fill:inherit}.overview-axis{fill:none;stroke:#9aa7b4;stroke-width:1}.comparison-original{fill:none;stroke-width:1.4;opacity:.28}.comparison-difference{fill:none;stroke-width:2.5;stroke-linejoin:round}.comparison-zero-axis{stroke:#354354;stroke-width:1.2}.timeline-date-tick{paint-order:stroke;stroke:white;stroke-width:4;stroke-linejoin:round}</style>':'',source=`<svg id="comparison-timeline-svg" data-timeline-plot="" data-plot-left="${left}" data-plot-right="${right}" data-xfirst="${first}" data-xlast="${last}" data-ymax="${scale.top}" data-zero-y="${middle}" class="overview-svg comparison-series-svg" viewBox="0 0 ${width} ${height}" role="img" aria-label="${esc(t('compare.series.title'))}">${style}<defs><clipPath id="comparison-series-clip"><rect x="${left}" y="${top}" width="${pw}" height="${ph}"/></clipPath><clipPath id="comparison-positive"><rect x="${left}" y="${top}" width="${pw}" height="${ph/2}"/></clipPath><clipPath id="comparison-negative"><rect x="${left}" y="${middle}" width="${pw}" height="${ph/2}"/></clipPath></defs>${directionLabels}${background}${axes}${dateGrid}<path d="M${left},${top}V${bottom}M${width-right},${top}V${bottom}" class="overview-axis"/><g clip-path="url(#comparison-series-clip)">${originals}<path d="${path}" class="comparison-difference" stroke="${COLORS[0]}" clip-path="url(#comparison-positive)"/><path d="${path}" class="comparison-difference" stroke="${COLORS[1]}" clip-path="url(#comparison-negative)"/>${pin}<line class="overview-selected-line comparison-series-pin" y1="${top}" y2="${bottom}" visibility="hidden"/><line class="overview-hover-line comparison-series-hover" y1="${top}" y2="${bottom}" visibility="hidden"/><g class="comparison-series-points"></g></g><line class="comparison-zero-axis" x1="${left}" x2="${width-right}" y1="${middle}" y2="${middle}"/>${dates.ticks}</svg>`;
      if(imageOptions)return source;
      container.innerHTML=source;
      legend.hidden=!options.showOriginals;legend.innerHTML=options.showOriginals?`<span class="comparison-original-key">${esc(t('compare.series.original_legend'))}</span>`:'';
      if(summary){const result=series.leaders,part=(key,name,count)=>esc(t(key,{name,days:I.number(count,0),percent:I.number(100*count/result.total,1,1)}));summary.innerHTML=result.total?`<span>${esc(t('compare.series.lead_scope',{days:I.number(result.total,0)}))}</span> <span>${part('compare.series.lead_item',options.names[0],result.first)}</span> · <span>${part('compare.series.lead_item',options.names[1],result.second)}</span> · <span>${part('compare.series.draw_days','',result.draw)}</span>`:esc(t('compare.series.no_joint_days'));}
      geometry={first,last,x,y,left,right,width,top,bottom,selected};inspect();
    }
    function points(index,x,y){return index>=0&&index<response.ts.length?[...(options.showOriginals?[[series.a[index],COLORS[0],2.7],[finite(series.b[index])?-series.b[index]:null,COLORS[1],2.7]]:[]),[series.difference[index],'#151f2a',4]].filter(([v])=>finite(v)).map(([v,color,r])=>`<circle cx="${x(index)}" cy="${y(v)}" r="${r}" fill="${color}" stroke="white"/>`).join(''):'';}
    function inspect(){
      if(!geometry)return;
      const {first,last,x,y,selected}=geometry,index=hover??selected??Math.max(0,Math.min(response.ts.length-1,last)),svg=container.querySelector('svg'),inside=index>=0&&index<response.ts.length,visible=index>=first&&index<=last;
      for(const [selector,at] of [['.comparison-series-hover',hover],['.comparison-series-pin',selected]]){const line=svg.querySelector(selector),show=at!=null&&at>=first&&at<=last;line.setAttribute('visibility',show?'visible':'hidden');if(show){line.setAttribute('x1',x(at));line.setAttribute('x2',x(at));}}
      T.updateWindow(svg,x,selected,options.metric==='cumulative'?0:response.context.nDays,first,last,-1,response.ts.length-1);
      svg.querySelector('.comparison-series-points').innerHTML=inside&&visible?points(index,x,y):'';
      const day=date(response.ts[0]+index*DAY),a=inside?series.a[index]:null,b=inside?series.b[index]:null,d=inside?series.difference[index]:null,nKey=options.metric==='cumulative'?'cumulativeN':'rollingN';
      readout.innerHTML=`<strong>${esc(day)}</strong>`+(inside?`<span>${esc(options.names[0])}: ${esc(show(a))}${response.calculation==='members'?' (n='+response.items[0][nKey][index]+')':''}</span><span>${esc(options.names[1])}: ${esc(show(b))}${response.calculation==='members'?' (n='+response.items[1][nKey][index]+')':''}</span><span><b>${esc(t('compare.series.difference'))}: ${esc(finite(d)?(d>0?'+':'')+show(d):'—')}</b></span>`:`<span>${esc(t('series.no_data'))}</span>`);
    }
    function point(event){const svg=container.querySelector('svg');if(!geometry||!svg)return null;const p=svg.createSVGPoint();p.x=event.clientX;p.y=event.clientY;const px=p.matrixTransform(svg.getScreenCTM().inverse()).x;if(px<geometry.left||px>geometry.width-geometry.right)return null;return Math.round(geometry.first+(px-geometry.left)/(geometry.width-geometry.left-geometry.right)*Math.max(1,geometry.last-geometry.first));}
    timeline=T.create({zoomLock:UI.bindZoomLock(zoomButton,{I,container}),frame:container.parentElement,container,getView:view,getLength:()=>response?.ts.length||1,onRange:change,onResize:draw,onHover:event=>{hover=point(event);inspect();},onLeave:()=>{hover=null;inspect();},onSelect:event=>{const index=point(event);if(index!=null&&index>=0&&index<response.ts.length)onSelectDate(date(response.ts[index]));}});
    return {render(value,settings){response=value;options=settings;hover=null;draw();},exportSVG:()=>draw({width:1232}),zoom(factor){if(response)change(T.zoom(view(),factor,.5,response.ts.length));},reset(){if(response)change({first:0,last:response.ts.length-1});},resetSize:()=>timeline.resetSize(),clear(){response=null;options=null;series=null;geometry=null;hover=null;cacheSource=null;valueCache.clear();container.innerHTML='';readout.innerHTML='';legend.innerHTML='';if(summary)summary.innerHTML='';},dispose(){disposed=true;timeline.dispose();response=null;options=null;series=null;geometry=null;cacheSource=null;valueCache.clear();}};
  }
  return {create,values,leadDays,exportRows,KEYS,COLORS};
});
