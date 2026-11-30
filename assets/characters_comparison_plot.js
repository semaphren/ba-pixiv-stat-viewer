/* Container-sized comparison plots. PNG uses its independent fixed renderer. */
(function(root){'use strict';root.CharacterComparisonPlot={render,summarize};
  function summarize(points){
    points=points.filter(p=>Number.isFinite(p.value));let mean=0;for(let i=0;i<points.length;i++)mean+=(points[i].value-mean)/(i+1);
    const sorted=points.map(p=>p.value).sort((a,b)=>a-b),quantile=p=>{if(!sorted.length)return null;const at=(sorted.length-1)*p,lo=Math.floor(at);return sorted[lo]+(at-lo)*(sorted[Math.min(lo+1,sorted.length-1)]-sorted[lo]);},q1=quantile(.25),q3=quantile(.75),iqr=q3-q1;
    return {points,n:points.length,mean:points.length?mean:null,median:quantile(.5),q1,q3,min:sorted[0]??null,max:sorted.at(-1)??null,low:sorted.find(v=>v>=q1-1.5*iqr)??null,high:sorted.findLast(v=>v<=q3+1.5*iqr)??null};
  }
  const jitter=id=>{let h=2166136261;for(const c of id)h=Math.imul(h^c.charCodeAt(0),16777619);return ((h>>>0)%1001/1000-.5);};
  function wrap(text,width){const lines=[];let line='',used=0;for(const c of text){const size=/[\u0020-\u007e]/.test(c)?7:12;if(used+size>width&&line){lines.push(line);line='';used=0;}line+=c;used+=size;}if(line)lines.push(line);return lines.length?lines:[''];}
  function render({entries,width,distribution,showBox=true,showScatter=false,format,formatTick=format,pointName,t,esc}){
    width=Math.max(240,Math.floor(width));const maximum=Math.max(0,...entries.map(e=>distribution?(e.summary?.max??0):(e.value??0)))||1,
      labelWidth=[...String(formatTick(maximum*1.5))].reduce((sum,c)=>sum+(/[\u0020-\u007e]/.test(c)?7:12),0),horizontal=width<entries.length*96+96,
      left=horizontal?Math.min(150,Math.max(95,width*.32)):Math.max(58,labelWidth+16),right=horizontal?Math.max(66,labelWidth/2+8):20,top=24,plotWidth=width-left-right;
    const tickCount=horizontal?Math.max(1,Math.min(4,Math.floor(plotWidth/75))):4,step=10**Math.floor(Math.log10(maximum/tickCount)),unit=[1,2,5,10].map(n=>n*step).find(n=>n>=maximum/tickCount)||step*10,limit=Math.ceil(maximum/unit)*unit;
    const text=(x,y,value,anchor='start',className='')=>`<text x="${x}" y="${y}" text-anchor="${anchor}" class="${className}">${esc(value)}</text>`,line=(x1,y1,x2,y2,cls='')=>`<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" class="${cls}"/>`;
    const names=entries.map(e=>wrap(e.label,horizontal?left-12:plotWidth/entries.length-8)),rowHeights=names.map(lines=>Math.max(58,lines.length*16+24)),plotHeight=horizontal?rowHeights.reduce((a,b)=>a+b,0):210,height=top+plotHeight+(horizontal?42:Math.max(...names.map(n=>n.length))*16+64);
    const coordinate=value=>horizontal?left+plotWidth*value/limit:top+plotHeight*(1-value/limit),parts=[];
    for(let i=0;i<=Math.round(limit/unit);i++){const value=i*unit,c=coordinate(value);parts.push(horizontal?line(c,top,c,top+plotHeight,'comparison-gridline'):line(left,c,width-right,c,'comparison-gridline'));parts.push(horizontal?text(c,top+plotHeight+22,formatTick(value),'middle','comparison-axis-label'):text(left-8,c+4,formatTick(value),'end','comparison-axis-label'));}
    parts.push(horizontal?line(left,top,left,top+plotHeight,'comparison-axis'):line(left,top+plotHeight,width-right,top+plotHeight,'comparison-axis'));
    let offset=top;
    entries.forEach((entry,i)=>{
      const summary=entry.summary,n=summary?.n||0,center=horizontal?offset+rowHeights[i]/2:left+plotWidth*(i+.5)/entries.length,band=horizontal?20:Math.min(38,plotWidth/entries.length*.4),dot=(value,shift,r,cls,tip)=>{const x=horizontal?coordinate(value):center+shift,y=horizontal?center+shift:coordinate(value);return `<circle cx="${x}" cy="${y}" r="${r}" class="${cls}" data-comparison-tip="${esc(tip)}"><title>${esc(tip)}</title></circle>`;};
      if(distribution){
        if(showBox&&n>=6){const q1=coordinate(summary.q1),q3=coordinate(summary.q3),median=coordinate(summary.median),low=coordinate(summary.low),high=coordinate(summary.high);
          parts.push(horizontal?line(low,center,high,center,'comparison-whisker'):line(center,low,center,high,'comparison-whisker'));
          for(const c of [low,high])parts.push(horizontal?line(c,center-band/3,c,center+band/3,'comparison-whisker'):line(center-band/3,c,center+band/3,c,'comparison-whisker'));
          parts.push(horizontal?`<rect x="${q1}" y="${center-band/2}" width="${Math.max(1,q3-q1)}" height="${band}" class="comparison-box"/>`:`<rect x="${center-band/2}" y="${q3}" width="${band}" height="${Math.max(1,q1-q3)}" class="comparison-box"/>`);
          parts.push(horizontal?line(median,center-band/2,median,center+band/2,'comparison-median'):line(center-band/2,median,center+band/2,median,'comparison-median'));
        }
        if(showScatter)for(const p of summary?.points||[])parts.push(dot(p.value,n===1?0:jitter(p.id)*band*.85,n===1?6:3.2,n===1?'comparison-single':'comparison-point',(p.label||pointName(p.id))+' · '+format(p.value)));
        if(n){const x=horizontal?coordinate(summary.mean):center,y=horizontal?center:coordinate(summary.mean),tip=entry.label+' · '+t('compare.plot.mean')+' · '+format(summary.mean),r=8;parts.push(`<path d="M${x} ${y-r}l${r} ${r}-${r} ${r}-${r}-${r}z" class="comparison-mean" data-comparison-tip="${esc(tip)}"><title>${esc(tip)}</title></path>`);}
      }else if(entry.value!=null){const c=coordinate(entry.value);parts.push(horizontal?`<rect x="${left}" y="${center-10}" width="${Math.max(0,c-left)}" height="20" class="comparison-bar"/>`:`<rect x="${center-band/2}" y="${c}" width="${band}" height="${top+plotHeight-c}" class="comparison-bar"/>`);parts.push(horizontal?text(c+6,center+4,format(entry.value),'start','comparison-number'):text(center,c-7,format(entry.value),'middle','comparison-number'));}
      const labelY=horizontal?center-(names[i].length-1)*8:top+plotHeight+22,labelX=horizontal?left-10:center;
      names[i].forEach((name,j)=>parts.push(text(labelX,labelY+j*16,name,horizontal?'end':'middle','comparison-group-label')));
      if(distribution){const caption=n?t('compare.plot.mean')+' '+format(summary.mean):'—';if(horizontal)parts.push(text(width-4,center+20,caption+' · n='+n,'end','comparison-sample'));else{parts.push(text(center,labelY+names[i].length*16+3,caption,'middle','comparison-sample'));parts.push(text(center,labelY+names[i].length*16+19,'n='+n,'middle','comparison-sample'));}}
      if(horizontal)offset+=rowHeights[i];
    });
    return {horizontal,html:`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" aria-label="${esc(t(distribution?'compare.plot.distribution':'compare.plot.bars'))}">${parts.join('')}</svg>`};
  }
})(typeof globalThis!=='undefined'?globalThis:this);
