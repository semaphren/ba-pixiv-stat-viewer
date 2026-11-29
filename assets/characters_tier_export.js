/* Local canvas export: existing same-origin portraits, no service or upload. */
(function(root,factory){
  'use strict';
  const api=factory(root);
  if(typeof module==='object'&&module.exports)module.exports=api;
  root.CharacterTierExport=api;
})(typeof globalThis!=='undefined'?globalThis:this,function(root){
  'use strict';
  const WIDTH=1280,MAX_PIXELS=16000000,MAX_HEIGHT=16000,PAD=16,LABEL=104,GAP=8,PORTRAIT=76;
  const FONT='system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
  const str=value=>value==null?'':String(value);
  function snapshot(options={}){
    return {title:str(options.title),subtitle:str(options.subtitle),comparisonNote:str(options.comparisonNote),
      filename:str(options.filename)||'rankings.png',tiers:(options.tiers||[]).map(tier=>({label:str(tier.label),
        rows:(tier.rows||[]).map(row=>({rank:str(row.rank),label:str(row.label),value:str(row.value),
          portrait:str(row.portrait),comparison:!!row.comparison}))}))};
  }
  function wrap(text,width,size,weight,measure){
    const lines=[];let line='';
    for(const char of Array.from(text)){
      if(char==='\n'){lines.push(line.trim());line='';continue;}
      if(line&&measure(line+char,size,weight)>width){lines.push(line.trim());line='';}
      line+=char;
    }
    if(line.trim()||!lines.length)lines.push(line.trim());
    return lines;
  }
  function planLayout(options={},measure=(text,size)=>Array.from(text).reduce((sum,char)=>sum+(char.charCodeAt(0)>255?size:size*.56),0)){
    const input=snapshot(options),available=WIDTH-2*PAD-LABEL-GAP,columns=8,cardWidth=(available-(columns-1)*GAP)/columns;
    let y=PAD;
    const titleLines=input.title?wrap(input.title,WIDTH-2*PAD,22,'bold',measure):[];
    y+=titleLines.length*29;
    const subtitleLines=input.subtitle?wrap(input.subtitle,WIDTH-2*PAD,14,'normal',measure):[];
    y+=subtitleLines.length*21+12;
    const tiers=[];let count=0;
    for(const tier of input.tiers){
      if(!tier.rows.length)continue;
      const cards=tier.rows.map(row=>{
        const rank=/^[—–-]$/.test(row.rank)?'—':row.rank.startsWith('#')?row.rank:'#'+row.rank;
        const marked=rank+(row.comparison&&!rank.endsWith('*')?'*':'');
        const nameLines=wrap(marked+' '+row.label,cardWidth-4,14,'bold',measure);
        const valueLines=wrap(row.value,cardWidth-4,14,'normal',measure);
        return {...row,nameLines,valueLines,width:cardWidth,height:PORTRAIT+10+nameLines.length*18+valueLines.length*19+12};
      });
      const start=y,labelLines=wrap(tier.label,LABEL-16,16,'bold',measure);
      for(let index=0;index<cards.length;index+=columns){
        const band=cards.slice(index,index+columns),height=Math.max(...band.map(card=>card.height));
        for(let column=0;column<band.length;column++)Object.assign(band[column],{x:PAD+LABEL+GAP+column*(cardWidth+GAP),y});
        y+=height+GAP;
      }
      y=Math.max(y,start+labelLines.length*22+24);
      tiers.push({label:tier.label,labelLines,x:PAD,y:start,width:WIDTH-2*PAD,height:y-start,cards});
      y+=4;count+=cards.length;
    }
    if(!count)throw new RangeError('No ranking rows to export');
    const noteLines=input.comparisonNote?wrap(input.comparisonNote,WIDTH-2*PAD,13,'normal',measure):[],noteY=y+10;
    const height=Math.ceil(noteY+noteLines.length*19+PAD);
    if(height>MAX_HEIGHT||height*WIDTH>MAX_PIXELS)throw new RangeError('Tier image exceeds the canvas size limit');
    return {width:WIDTH,height,columns,cardWidth,titleLines,subtitleLines,tiers,noteLines,noteY,count,filename:input.filename};
  }
  function abortCheck(signal){
    if(signal?.aborted){const error=new Error('Export aborted');error.name='AbortError';throw error;}
  }
  function portraitURL(path){
    if(!path)return null;
    try{
      const base=root.document?.baseURI||root.location?.href,url=new URL(path,base),assets=new URL('assets/',base);
      return /^(https?):$/.test(url.protocol)&&url.origin===assets.origin&&url.pathname.startsWith(assets.pathname)&&
        /\.webp$/i.test(url.pathname)&&!url.username&&!url.password?url.href:null;
    }catch(_){return null;}
  }
  function loadImage(url,signal){
    return new Promise((resolve,reject)=>{
      abortCheck(signal);
      const image=new root.Image();let finished=false;
      const clear=()=>{root.clearTimeout(timer);image.onload=null;image.onerror=null;signal?.removeEventListener('abort',cancel);};
      const finish=value=>{if(finished)return;finished=true;clear();resolve(value);};
      const cancel=()=>{if(finished)return;finished=true;clear();image.src='';const error=new Error('Export aborted');error.name='AbortError';reject(error);};
      const timer=root.setTimeout(()=>{image.src='';finish(null);},10000);
      image.onload=()=>finish(image.naturalWidth&&image.naturalHeight?image:null);
      image.onerror=()=>finish(null);signal?.addEventListener('abort',cancel,{once:true});image.decoding='async';image.src=url;
    });
  }
  function font(ctx,size,weight='normal'){ctx.font=weight+' '+size+'px '+FONT;}
  function drawLines(ctx,lines,x,y,size,weight='normal',lineHeight=size+5){
    font(ctx,size,weight);for(const line of lines){ctx.fillText(line,x,y);y+=lineHeight;}
  }
  function drawPortrait(ctx,image,card){
    const x=card.x+(card.width-PORTRAIT)/2,y=card.y+6;
    if(image){
      const scale=Math.min(PORTRAIT/image.naturalWidth,PORTRAIT/image.naturalHeight),width=image.naturalWidth*scale,height=image.naturalHeight*scale;
      ctx.drawImage(image,x+(PORTRAIT-width)/2,y+(PORTRAIT-height)/2,width,height);
    }else{
      ctx.fillStyle='#f0f0f0';ctx.fillRect(x,y,PORTRAIT,PORTRAIT);ctx.strokeStyle='#a0a0a0';ctx.lineWidth=1;
      ctx.strokeRect(x+.5,y+.5,PORTRAIT-1,PORTRAIT-1);ctx.beginPath();ctx.moveTo(x+20,y+20);ctx.lineTo(x+56,y+56);
      ctx.moveTo(x+56,y+20);ctx.lineTo(x+20,y+56);ctx.stroke();ctx.fillStyle='#111111';
    }
  }
  async function exportPNG(options={}){
    // Copy before the first await: UI/router changes cannot alter this export.
    const input=snapshot(options),signal=options.signal;abortCheck(signal);
    if(root.document?.fonts?.ready)await root.document.fonts.ready;
    abortCheck(signal);
    const canvas=root.document.createElement('canvas'),ctx=canvas.getContext('2d');let workers=[],failed=false;
    try{
    if(!ctx)throw new Error('Canvas is unavailable');
    const layout=planLayout(input,(text,size,weight)=>{font(ctx,size,weight);return ctx.measureText(text).width;});
    canvas.width=layout.width;canvas.height=layout.height;ctx.fillStyle='#ffffff';ctx.fillRect(0,0,canvas.width,canvas.height);
    ctx.textBaseline='top';ctx.textAlign='left';ctx.fillStyle='#111111';
    drawLines(ctx,layout.titleLines,PAD,PAD,22,'bold',29);
    drawLines(ctx,layout.subtitleLines,PAD,PAD+layout.titleLines.length*29,14,'normal',21);
    const images=new Map();
    for(const tier of layout.tiers){
      ctx.fillStyle='#eeeeee';ctx.fillRect(tier.x,tier.y,LABEL,tier.height);ctx.fillStyle='#111111';ctx.textAlign='center';
      drawLines(ctx,tier.labelLines,PAD+LABEL/2,tier.y+(tier.height-tier.labelLines.length*22)/2,16,'bold',22);
      for(const card of tier.cards){
        drawLines(ctx,card.nameLines,card.x+card.width/2,card.y+PORTRAIT+16,14,'bold',18);
        drawLines(ctx,card.valueLines,card.x+card.width/2,card.y+PORTRAIT+16+card.nameLines.length*18,14,'normal',19);
        const url=portraitURL(card.portrait);
        if(url){if(!images.has(url))images.set(url,[]);images.get(url).push(card);}else drawPortrait(ctx,null,card);
      }
      ctx.strokeStyle='#111111';ctx.lineWidth=3;ctx.beginPath();ctx.moveTo(PAD,tier.y+tier.height+1.5);ctx.lineTo(WIDTH-PAD,tier.y+tier.height+1.5);ctx.stroke();
    }
    ctx.textAlign='left';drawLines(ctx,layout.noteLines,PAD,layout.noteY,13,'normal',19);
    const queue=[...images];let next=0;
    const drawNext=async()=>{
      while(!failed&&next<queue.length){
        abortCheck(signal);const [url,cards]=queue[next++],image=await loadImage(url,signal);
        try{abortCheck(signal);for(const card of cards)drawPortrait(ctx,image,card);}
        finally{if(image)image.src='';}
      }
    };
    workers=Array.from({length:Math.min(4,queue.length)},()=>drawNext().catch(error=>{failed=true;throw error;}));
    await Promise.all(workers);abortCheck(signal);
    const blob=await new Promise((resolve,reject)=>canvas.toBlob(value=>value?resolve(value):reject(new Error('PNG encoding failed')),'image/png'));
    abortCheck(signal);
    const filename=(layout.filename.replace(/[\\/\u0000-\u001f]/g,'_').replace(/\.png$/i,'')||'rankings')+'.png';
    const url=root.URL.createObjectURL(blob),link=root.document.createElement('a');
    try{link.href=url;link.download=filename;root.document.body.appendChild(link);link.click();}
    finally{link.remove();root.setTimeout(()=>root.URL.revokeObjectURL(url),1000);}
    return {width:layout.width,height:layout.height,blob};
    }finally{failed=true;await Promise.allSettled(workers);canvas.width=canvas.height=0;}
  }
  return Object.freeze({planLayout,exportPNG});
});
