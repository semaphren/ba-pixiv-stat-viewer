/* Corrected group unions, co-appearance, means and exact timestamp peak windows. */
(function(root,factory){'use strict';const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;root.CharacterGroupMetrics=api;})(typeof globalThis!=='undefined'?globalThis:this,function(){
  'use strict';
  const EPS=1e-8,DAY=86400,OFFSET=9*3600,halfUp=value=>Math.floor(value+.5+EPS),midnight=value=>Math.floor((value+OFFSET)/DAY)*DAY-OFFSET;
  function normalize(catalog,ids){
    if(!Array.isArray(ids)||!ids.length||ids.length>catalog.entities.length)throw Error('Invalid group selection');
    const entities=new Map(catalog.entities.map(e=>[e.id,e])),chars=new Map(catalog.characters.map(c=>[c.id,c])),members=new Map();
    for(const id of new Set(ids)){const e=entities.get(id);if(!e||chars.get(e.characterId)?.enabled===false)throw Error('Unknown or disabled group member: '+id);if(!members.has(e.characterId))members.set(e.characterId,new Set());members.get(e.characterId).add(id);}
    for(const [cid,scopes] of members){if(cid==='kei'){if(scopes.has('kei_whole')||(scopes.has('kei')&&scopes.has('kei_past')))members.set(cid,new Set(['kei_whole']));}else if(scopes.has(cid))members.set(cid,new Set([cid]));}
    return [...members].sort(([a],[b])=>a.localeCompare(b)).map(([id,scopes])=>({id,scopes:[...scopes].sort()}));
  }
  function create(engine,catalog){
    let jointValidated=false;const cache=new Map(),preparedCache=new Map(),characters=new Map(catalog.characters.map(c=>[c.id,c])),entities=new Map(catalog.entities.map(e=>[e.id,e]));
    function elapsedMetrics(member,context){
      const age=(source,reason)=>{const days=source==null?null:Math.max(0,Math.ceil((context.to-midnight(source))/DAY));return {raw:days,value:days,days,eligible:days!=null,reason:days==null?reason:null,referenceTimestamp:source,end:context.to,unit:'day'};},character=characters.get(member.id),releases=member.scopes.map(id=>entities.get(id)?.release||character?.release).filter(Boolean).map(day=>Date.parse(day+'T00:00:00+09:00')/1000).filter(Number.isFinite),release=character?.playable?(releases.length?age(Math.min(...releases),'release_date_missing'):age(null,'release_date_missing')):{raw:0,value:0,days:0,eligible:true,reason:null,referenceTimestamp:null,end:context.to,unit:'day'};
      return {pixivDays:age(member.firstTimestamp,'not_started'),releaseDays:release};
    }
    function elapsedTotals(members,key){const valid=members.map(member=>member[key]).filter(metric=>metric.eligible&&Number.isFinite(metric.raw)),raw=valid.length?valid.reduce((sum,metric)=>sum+metric.raw,0):null;return {raw,value:raw,days:raw,eligible:raw!=null,reason:raw==null?'no_members':null,included:valid.length,total:members.length,unit:'day'};}
    function validateJoint(){if(jointValidated)return;const a=engine.entities.get('shiroko'),b=engine.entities.get('shiroko_terror');if(!a||!b)throw Error('Missing joint correction');let i=0,j=0;while(i<a.indices.length||j<b.indices.length){const x=i<a.indices.length?a.indices[i]:Infinity,y=j<b.indices.length?b.indices[j]:Infinity;let weight=0;if(x<=y){weight+=a.weights?a.weights[i]:1;i++;}if(y<=x){weight+=b.weights?b.weights[j]:1;j++;}if(weight<1-EPS)throw Error('Shiroko/Terror joint-union invariant failed');}jointValidated=true;}
    function counts(ids,input){
      const context=engine.context({...input,nDays:1}),members=normalize(catalog,ids),key=JSON.stringify([members,context]);
      if(cache.has(key))return cache.get(key);
      if(members.some(m=>['shiroko','shiroko_terror'].includes(m.id)))validateJoint();
      const union=new Map(),rows=[];let corrected=false;
      for(const member of members){const own=new Map();
        for(const id of member.scopes){const stream=engine.stream(id,context.rating),bounds=engine.observationBounds(id),start=Math.max(context.from,bounds[0]),end=Math.min(context.to,bounds[1]);if(start>=end)continue;
          for(let i=stream.lower(start),stop=stream.lower(end);i<stop;i++){const event=stream.indices?stream.indices[i]:i,weight=stream.prefix?stream.prefix[i+1]-stream.prefix[i]:1,old=own.get(event);if(old!=null&&Math.abs(old-weight)>EPS)throw Error('Inconsistent same-student form weights');own.set(event,weight);}
        }
        let sum=0;for(const [event,weight] of own){sum+=weight;const old=union.get(event);if(old==null)union.set(event,{weight,parent:member.id});else if(old.weight===1||weight===1)union.set(event,{weight:1,parent:null});else if(new Set([old.parent,member.id]).size===2&&['shiroko','shiroko_terror'].includes(old.parent)&&['shiroko','shiroko_terror'].includes(member.id))union.set(event,{weight:1,parent:null});else throw Error('Unsupported joint membership');}
        corrected ||= ['shiroko','shiroko_terror'].includes(member.id);
        rows.push({id:member.id,scopes:member.scopes,raw:sum,value:Math.floor(sum+.5+EPS)});
      }
      let raw=0;for(const event of union.values())raw+=event.weight;
      const result={total:{raw,value:Math.floor(raw+.5+EPS)},members:rows.sort((a,b)=>b.raw-a.raw||a.id.localeCompare(b.id)),context,corrected};
      if(cache.size>=4)cache.delete(cache.keys().next().value);cache.set(key,result);return result;
    }
    function prepare(ids){
      const members=normalize(catalog,ids),key=JSON.stringify(members);
      if(preparedCache.has(key))return preparedCache.get(key);
      if(members.some(m=>['shiroko','shiroko_terror'].includes(m.id)))validateJoint();
      const events=new Map(),records=[];
      for(const member of members){
        const own=new Map(),firsts=[],starts=[],ends=[];
        for(const id of member.scopes){
          const stream=engine.stream(id,'all'),[start,end]=engine.observationBounds(id),first=engine.first(id);
          if(first!=null)firsts.push(first);starts.push(start);ends.push(end);
          for(let i=stream.lower(start),stop=stream.lower(end);i<stop;i++){
            const event=stream.indices?stream.indices[i]:i,weight=stream.prefix?stream.between(i,i+1):1,old=own.get(event);
            if(old!=null&&Math.abs(old-weight)>EPS)throw Error('Inconsistent same-student form weights');
            if(weight>EPS)own.set(event,weight);
          }
        }
        const indices=[...own.keys()].sort((a,b)=>a-b),weights=indices.map(index=>own.get(index));
        records.push({id:member.id,scopes:member.scopes,indices:Uint32Array.from(indices),weights:weights.some(w=>Math.abs(w-1)>EPS)?Float64Array.from(weights):null,
          firstTimestamp:firsts.length?Math.min(...firsts):null,observationStart:Math.min(...starts),observationEnd:Math.max(...ends)});
        for(const [index,weight] of own){if(!events.has(index))events.set(index,[]);events.get(index).push({id:member.id,weight});}
      }
      const indices=[...events.keys()].sort((a,b)=>a-b),unionWeights=[],overlapWeights=[];
      for(const index of indices){
        const links=events.get(index),certain=links.filter(link=>link.weight>=1-EPS),uncertain=links.filter(link=>link.weight<1-EPS);
        // The only probabilistic identities are the jointly validated Shiroko pair.
        if(uncertain.some(link=>!['shiroko','shiroko_terror'].includes(link.id)))throw Error('Unsupported joint membership');
        const uncertainUnion=uncertain.length===2?1:uncertain[0]?.weight||0;
        const union=certain.length?1:uncertainUnion;
        const overlap=certain.length>=2?1:certain.length===1?uncertainUnion:uncertain.length===2?Math.max(0,uncertain[0].weight+uncertain[1].weight-1):0;
        unionWeights.push(union);overlapWeights.push(Math.min(union,overlap));
      }
      // The two virtual streams have identical immutable event indices.
      const sharedIndices=Uint32Array.from(indices),record=(id,weights)=>({id,indices:sharedIndices,weights:weights.every(weight=>weight===1)?null:Float64Array.from(weights)});
      const virtual=globalThis.CharacterMetrics.create({times:engine.times,ratings:engine.ratings,isGame:engine.isGame,origin:engine.origin,bounds:engine.bounds,
        entities:[...records,record('$group',unionWeights),record('$overlap',overlapWeights)]});
      const result={members:records,engine:virtual,first:Math.min(...records.filter(r=>r.firstTimestamp!=null).map(r=>r.firstTimestamp))};
      if(!Number.isFinite(result.first))result.first=null;
      if(preparedCache.size>=2)preparedCache.delete(preparedCache.keys().next().value);preparedCache.set(key,result);return result;
    }
    function mean(raw,first,context,end=context.to){
      const start=first==null?null:Math.max(context.from,midnight(first)),days=start!=null&&start<end?Math.ceil((end-start)/DAY):0;
      return {raw:days?raw/days:null,value:days?raw/days:null,days,start,end,eligible:days>0};
    }
    function profile(ids,input){
      const context=engine.context(input),prepared=prepare(ids),base=counts(ids,context),stream=prepared.engine.stream('$group',context.rating),
        total=stream.sum(context.from,context.to),overlap=prepared.engine.stream('$overlap',context.rating).sum(context.from,context.to),
        game=engine.game(context.rating).sum(context.from,context.to),average=mean(total,prepared.first,context);
      if(Math.abs(total-base.total.raw)>1e-6)throw Error('Group union/count invariant failed');
      const members=base.members.map(row=>{
        const record=prepared.members.find(r=>r.id===row.id),end=Math.min(context.to,record.observationEnd),individual=mean(row.raw,record.firstTimestamp,context,end);
        return {...row,firstTimestamp:record.firstTimestamp,...elapsedMetrics(record,context),mean:individual,commonMean:{raw:average.days?row.raw/average.days:null,value:average.days?row.raw/average.days:null,days:average.days},
          shortObservation:record.firstTimestamp!=null&&end>record.firstTimestamp&&end-record.firstTimestamp<30*DAY};
      });
      return {...base,context,members,mean:average,ipShare:{raw:game?100*total/game:null,value:game?100*total/game:null,numerator:total,denominator:game},
        overlap:{raw:total?100*overlap/total:null,value:total?100*overlap/total:null,numerator:overlap,denominator:total},firstTimestamp:prepared.first};
    }
    function series(ids,input,lineIds=[]){
      const context=engine.context(input),prepared=prepare(ids),available=new Set(prepared.members.map(r=>r.id));
      if(!Array.isArray(lineIds)||new Set(lineIds).size!==lineIds.length||lineIds.some(id=>id!=='$group'&&!available.has(id))||lineIds.filter(id=>id!=='$group').length>10)throw Error('Invalid group chart selection');
      const length=Math.ceil((engine.bounds[1]-midnight(engine.bounds[0]))/DAY),ts=Float64Array.from({length},(_,i)=>midnight(engine.bounds[0])+i*DAY),duration=context.nDays*DAY,
        game=engine.game(context.rating),denominators=Array.from(ts,day=>{const end=Math.min(day+DAY,engine.bounds[1]);return day>=context.from&&end<=context.to?game.sum(context.from,end):0;});
      const lines=lineIds.map(id=>{
        const stream=prepared.engine.stream(id,context.rating),cumulative=[],ipShare=[],rolling=[],rollingMean=[];
        for(let index=0;index<ts.length;index++){const day=ts[index],end=Math.min(day+DAY,engine.bounds[1]),observed=day>=context.from&&end<=context.to,complete=observed&&end-duration>=context.from;
          const raw=observed?stream.sum(context.from,end):null,value=complete?stream.sum(end-duration,end):null;
          cumulative.push(raw==null?null:halfUp(raw));ipShare.push(observed&&denominators[index]>0?100*raw/denominators[index]:null);rolling.push(value==null?null:halfUp(value));rollingMean.push(value==null?null:value/context.nDays);
        }
        return {id,cumulative,ipShare,rolling,rollingMean};
      });
      return {context,ts,lines,ipDenominators:denominators,sampleConvention:'UTC+9 day-end exclusive; complete windows within aggregation bounds'};
    }
    function point(ids,input,options){
      const context=engine.context(input),prepared=prepare(ids),{timestamp,metric}=options||{};
      if(!Number.isFinite(timestamp)||timestamp!==midnight(timestamp)||timestamp<midnight(engine.bounds[0])||timestamp>=engine.bounds[1]||!['cumulative','ipShare','rolling','rollingMean'].includes(metric))throw Error('Invalid group inspection sample');
      const end=Math.min(timestamp+DAY,engine.bounds[1]),start=['cumulative','ipShare'].includes(metric)?context.from:end-context.nDays*DAY,
        available=timestamp>=context.from&&end<=context.to&&start>=context.from,
         denominator=available&&metric==='ipShare'?engine.game(context.rating).sum(start,end):null,
         value=id=>{if(!available)return null;const raw=prepared.engine.stream(id,context.rating).sum(start,end);return metric==='ipShare'?(denominator>0?100*raw/denominator:null):metric==='rollingMean'?raw/context.nDays:halfUp(raw);};
      return {context,timestamp,metric,ipDenominator:denominator,total:{id:'$group',value:value('$group')},members:prepared.members.map(member=>({id:member.id,scopes:member.scopes,value:value(member.id)}))};
    }
    function peaks(ids,input){
      const context=engine.context(input),prepared=prepare(ids),stream=prepared.engine.stream('$group',context.rating),duration=context.nDays*DAY,lower=context.from,upper=context.to-duration;
      if(lower>upper)return {context,windows:[],reason:'insufficient_coverage'};
      const best=prepared.engine.maximum(stream,duration,lower,upper,null).raw;
      let leave=stream.lower(lower-1),enter=stream.lower(lower+duration-1),left=stream.lower(lower),right=stream.lower(lower+duration),start=lower,windows=[];
      while(start<=upper){
        while(leave<stream.length&&stream.at(leave)+1<=start)leave++;
        while(enter<stream.length&&stream.at(enter)-duration+1<=start)enter++;
        while(left<stream.length&&stream.at(left)<start)left++;
        while(right<stream.length&&stream.at(right)<start+duration)right++;
        const next=Math.min(leave<stream.length?stream.at(leave)+1:Infinity,enter<stream.length?stream.at(enter)-duration+1:Infinity,upper+1),raw=stream.between(left,right);
        if(Math.abs(raw-best)<=EPS&&raw>EPS){
          const members=prepared.members.map(member=>{const count=prepared.engine.stream(member.id,context.rating).sum(start,start+duration);return {id:member.id,scopes:member.scopes,raw:count,value:halfUp(count)};});
          const previous=windows.at(-1);
          if(previous&&previous.startThrough+1===start&&members.every((m,i)=>Math.abs(m.raw-previous.members[i].raw)<=EPS))previous.startThrough=next-1;
          else windows.push({start,end:start+duration,startThrough:next-1,raw,value:halfUp(raw),members});
        }
        start=next;
      }
      // Equal-duration intervals: earliest-first keeps the maximum number of
      // representative peaks with at least one day between their end/start.
      const separated=[];let nextAllowed=lower;
      for(const run of windows){let at=Math.max(run.start,nextAllowed);while(at<=run.startThrough){separated.push({...run,start:at,end:at+duration,startThrough:at});nextAllowed=at+duration+DAY;at=nextAllowed;}}
      return {context,windows:separated,raw:Math.max(0,best),value:halfUp(Math.max(0,best)),minimumGapSeconds:DAY,reason:separated.length?null:'no_posts'};
    }
    // Descriptive comparisons reuse the same deduplicated streams and exact
    // timestamp maxima. Member scopes remain one observation per student.
    function comparison(ids,input,{meanMinimumDays=0,adultMinimumPosts=100}={}){
      const context=engine.context(input),prepared=prepare(ids),missing=reason=>({raw:null,value:null,eligible:false,reason});
      function scalar(id,first,start,end){
        const from=Math.max(context.from,start),to=Math.min(context.to,end),observed=first!=null&&first<to&&from<to;
        if(!observed)return {total:missing('not_started'),mean:missing('not_started'),peak:missing('not_started'),adultShare:missing('not_started')};
        const stream=prepared.engine.stream(id,context.rating),raw=stream.sum(from,to),average=mean(raw,first,{...context,from,to}),
          shortObservation=to-first<30*DAY,lower=Math.max(from,first),upper=to-context.nDays*DAY,
          peak=lower<=upper?prepared.engine.maximum(stream,context.nDays*DAY,lower,upper,null):missing('insufficient_coverage'),
          denominator=prepared.engine.stream(id,'all').sum(from,to),numerator=prepared.engine.stream(id,'adult').sum(from,to),
          adultShare=denominator>0&&denominator>=adultMinimumPosts?{raw:100*numerator/denominator,value:100*numerator/denominator,eligible:true,numerator,denominator,start:from,end:to}:
            {...missing(denominator>0?'insufficient_adult_posts':'empty_denominator'),numerator,denominator};
        const averageMetric=meanMinimumDays&&to-first<meanMinimumDays*DAY?{...average,...missing('insufficient_mean_age')}:average;
        return {total:{raw,value:halfUp(raw),eligible:true,start:from,end:to},mean:{...averageMetric,shortObservation},peak,adultShare,firstTimestamp:first};
      }
      const members=prepared.members.map(member=>({id:member.id,scopes:member.scopes,...scalar(member.id,member.firstTimestamp,member.observationStart,member.observationEnd),...elapsedMetrics(member,context)})),
        group=scalar('$group',prepared.first,Math.min(...prepared.members.map(member=>member.observationStart)),Math.max(...prepared.members.map(member=>member.observationEnd)));
      for(const key of ['pixivDays','releaseDays'])group[key]=elapsedTotals(members,key);
      return {context,group,members};
    }
    function comparisonSeries(ids,input,calculation='group'){
      if(!['group','members'].includes(calculation))throw Error('Invalid comparison calculation');
      const context=engine.context(input),prepared=prepare(ids),start=midnight(engine.bounds[0]),length=Math.ceil((engine.bounds[1]-start)/DAY),ts=Float64Array.from({length},(_,i)=>start+i*DAY),duration=context.nDays*DAY,
        cumulative=Array(length).fill(null),rolling=Array(length).fill(null),rollingMean=Array(length).fill(null),cumulativeN=Array(length).fill(0),rollingN=Array(length).fill(0),
        records=calculation==='members'?prepared.members:[{id:'$group',firstTimestamp:prepared.first,observationStart:Math.min(...prepared.members.map(m=>m.observationStart)),observationEnd:Math.max(...prepared.members.map(m=>m.observationEnd))}];
      const streams=records.map(record=>({record,stream:prepared.engine.stream(record.id,context.rating)}));
      for(let i=0;i<length;i++){
        const day=ts[i],sampleEnd=Math.min(day+DAY,engine.bounds[1]);if(day<context.from||sampleEnd>context.to)continue;
        let total=0,windowTotal=0;
        for(const {record,stream} of streams){
          const from=Math.max(context.from,record.observationStart),end=Math.min(sampleEnd,record.observationEnd),first=record.firstTimestamp;
          if(first==null||first>=end||sampleEnd>record.observationEnd||from>=end)continue;
          total+=stream.sum(from,end);cumulativeN[i]++;
          if(end-duration>=Math.max(from,first)){windowTotal+=stream.sum(end-duration,end);rollingN[i]++;}
        }
        if(cumulativeN[i])cumulative[i]=total/(calculation==='members'?cumulativeN[i]:1);
        if(rollingN[i]){rolling[i]=windowTotal/(calculation==='members'?rollingN[i]:1);rollingMean[i]=rolling[i]/context.nDays;}
      }
      return {context,calculation,ts,cumulative,rolling,rollingMean,cumulativeN,rollingN,sampleConvention:'UTC+9 day-end exclusive within observation bounds; full rolling windows after first post; raw estimates retained'};
    }
    return {counts,profile,series,point,peaks,comparison,comparisonSeries,prepare};
  }
  return {normalize,create};
});
