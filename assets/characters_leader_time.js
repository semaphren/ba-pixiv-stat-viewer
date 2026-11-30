/* Exact integer-second rolling leadership. Period changes integrate cached runs. */
(function(root,factory){'use strict';const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;root.CharacterLeaderTime=api;})(typeof globalThis!=='undefined'?globalThis:this,function(){
  'use strict';
  const DAY=86400,EPS=1e-8;
  function lower(a,x){let lo=0,hi=a.length;while(lo<hi){const m=(lo+hi)>>>1;if(a[m]<x)lo=m+1;else hi=m;}return lo;}
  function runs(){return {starts:[],ends:[],prefix:[0]};}
  function append(r,a,b){if(b<=a)return;const last=r.ends.length-1;if(last>=0&&r.ends[last]===a){r.ends[last]=b;r.prefix[last+1]+=b-a;}else{r.starts.push(a);r.ends.push(b);r.prefix.push(r.prefix.at(-1)+b-a);}}
  function elapsed(r,t){const i=lower(r.ends,t);return r.prefix[i]+(i<r.starts.length?Math.max(0,t-r.starts[i]):0);}
  function compact(r){return {starts:Uint32Array.from(r.starts),ends:Uint32Array.from(r.ends),prefix:Float64Array.from(r.prefix)};}
  function sweep(records,{from,to,duration}){
    const n=records.length,values=new Float64Array(n),compensation=new Float64Array(n),active=new Uint8Array(n),heap=[],out=records.map(runs),opened=new Float64Array(n).fill(-1);
    let size=1;while(size<n)size*=2;
    const all=new Float64Array(size*2),base=new Float64Array(size*2),maxTimes=[],maxValues=[];all.fill(-Infinity);base.fill(-Infinity);
    function push(e){if(e.at>=to)return;let i=heap.length;heap.push(e);while(i){const p=(i-1)>>>1;if(heap[p].at<=e.at)break;heap[i]=heap[p];i=p;}heap[i]=e;}
    function pop(){const first=heap[0],last=heap.pop();if(heap.length){let i=0;while(true){let c=2*i+1;if(c>=heap.length)break;if(c+1<heap.length&&heap[c+1].at<heap[c].at)c++;if(heap[c].at>=last.at)break;heap[i]=heap[c];i=c;}heap[i]=last;}return first;}
    function update(i){let p=size+i;all[p]=active[i]?values[i]:-Infinity;base[p]=records[i].baseline?all[p]:-Infinity;while(p>1){p>>=1;all[p]=Math.max(all[p*2],all[p*2+1]);base[p]=Math.max(base[p*2],base[p*2+1]);}}
    function collect(p,maximum,list){if(all[p]<maximum-EPS)return;if(p>=size){list.push(p-size);return;}collect(p*2,maximum,list);collect(p*2+1,maximum,list);}
    for(let i=0;i<n;i++){
      const r=records[i],s=r.stream;values[i]=s.sum(from-duration-1,from-1);
      for(let kind=0;kind<2;kind++){const offset=kind===0?1:duration+1,index=s.lower(from-offset);if(index<s.length)push({at:s.at(index)+offset,i,kind,index});}
      if(r.activeFrom<r.activeTo){push({at:Math.max(from,r.activeFrom),i,kind:2});push({at:r.activeTo,i,kind:3});}
    }
    let leaders=[],lastMaximum=NaN;
    maxTimes.push(from);maxValues.push(0);
    while(heap.length){const at=heap[0].at;
      while(heap.length&&heap[0].at===at){const e=pop(),{i,kind}=e,r=records[i];
        if(kind<2){const delta=(kind===0?1:-1)*r.stream.between(e.index,e.index+1),increment=delta-compensation[i],next=values[i]+increment;compensation[i]=(next-values[i])-increment;values[i]=next;e.index++;if(e.index<r.stream.length){e.at=r.stream.at(e.index)+(kind===0?1:duration+1);push(e);}}
        else active[i]=kind===2?1:0;update(i);
      }
      const maximum=Math.max(0,base[1]),next=[];if(maximum>EPS)collect(1,maximum,next);
      if(maximum!==lastMaximum){if(maxTimes.at(-1)===at)maxValues[maxValues.length-1]=maximum;else{maxTimes.push(at);maxValues.push(maximum);}lastMaximum=maximum;}
      let a=0,b=0;while(a<leaders.length||b<next.length){const old=leaders[a]??Infinity,fresh=next[b]??Infinity;if(old===fresh){a++;b++;}else if(old<fresh){append(out[old],opened[old],at);opened[old]=-1;a++;}else{opened[fresh]=at;b++;}}leaders=next;
    }
    for(const i of leaders)append(out[i],opened[i],to);
    return {rows:new Map(records.map((r,i)=>[r.id,compact(out[i])])),times:Uint32Array.from(maxTimes),values:Float64Array.from(maxValues)};
  }
  function create(engine,catalog){
    const cache=new Map(),metadata=new Map(catalog.characters.map(c=>[c.id,c]));let builds=0;
    function record(id,source,baseline,n){const [lo,hi]=source.observationBounds(id),first=source.first(id);return {id,baseline,stream:source.stream(id,n.rating),activeFrom:first==null?engine.bounds[1]:Math.max(engine.bounds[0],lo+n.nDays*DAY,first+1),activeTo:Math.min(engine.bounds[1],hi+1)};}
    function timeline(input,includeNPC){const c=engine.context(input),key=[c.nDays,c.rating,!!includeNPC].join('|');if(cache.has(key)){const hit=cache.get(key);cache.delete(key);cache.set(key,hit);return hit;}
      const records=catalog.entities.filter(e=>metadata.get(e.characterId||e.id)?.enabled!==false).map(e=>record(e.id,engine,!e.costumeId&&(includeNPC||metadata.get(e.id)?.playable),c));
      const result=sweep(records,{from:engine.bounds[0],to:engine.bounds[1],duration:c.nDays*DAY});result.extras=new Map();builds++;
      if(cache.size>=3)cache.delete(cache.keys().next().value);cache.set(key,result);return result;
    }
    function extra(id,source,c,table,key){if(table.extras.has(key))return table.extras.get(key);const r=record(id,source,false,c),s=r.stream,d=c.nDays*DAY,out=runs(),lo=r.activeFrom,hi=r.activeTo;
      if(lo<hi){let at=lo,entry=s.lower(at-1),expiry=s.lower(at-d-1),mi=Math.max(0,lower(table.times,at+1)-1);
        while(at<hi){while(entry<s.length&&s.at(entry)+1<=at)entry++;while(expiry<s.length&&s.at(expiry)+d+1<=at)expiry++;while(mi+1<table.times.length&&table.times[mi+1]<=at)mi++;
          const end=Math.min(hi,entry<s.length?s.at(entry)+1:hi,expiry<s.length?s.at(expiry)+d+1:hi,mi+1<table.times.length?table.times[mi+1]:hi),maximum=table.values[mi];
          if(maximum>EPS&&s.between(expiry,entry)>=maximum-EPS)append(out,at,end);at=end;
        }
      }
      const value=compact(out);if(table.extras.size>=16)table.extras.delete(table.extras.keys().next().value);table.extras.set(key,value);return value;
    }
    function metric(id,input,includeNPC,{source=engine,key=id}={}){const c=engine.context(input),[lo,hi]=source.observationBounds(id),first=source.first(id),start=Math.max(c.from,lo,first??Infinity),end=Math.min(c.to,hi);
      if(!(start<end))return {raw:null,value:null,eligible:false,reason:'not_started',unit:'second',start:null,end:null};
      const table=timeline(c,includeNPC),r=source===engine?table.rows.get(id):extra(id,source,c,table,key);if(!r)throw Error('Unknown leadership identity');
      const raw=elapsed(r,end)-elapsed(r,start);return {raw,value:raw,eligible:true,start,end,unit:'second',nDays:c.nDays};
    }
    return {metric,stats:()=>({builds,entries:cache.size,extraEntries:[...cache.values()].reduce((s,t)=>s+t.extras.size,0)})};
  }
  return {create,sweep,elapsed};
});
