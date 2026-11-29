/* Pair scores over the existing event stream; raw k precedes joint correction. */
(function(root,factory){'use strict';const api=factory(typeof module==='object'&&module.exports?require('./characters_affiliations.js'):root.CharacterAffiliations);if(typeof module==='object'&&module.exports)module.exports=api;root.CharacterPairMetrics=api;})(typeof globalThis!=='undefined'?globalThis:this,function(A){
  'use strict';
  const EPS=1e-8,MODES=['split','count','jaccard'],PAGE_SIZE=100,MAX_ROWS=300;
  function decodeBasis(bytes){if(bytes.length<8||String.fromCharCode(...bytes.slice(0,4))!=='BPR1')throw Error('Invalid pair basis');const n=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength).getUint32(4,true);if(bytes.length!==n+8||bytes.slice(8).some(k=>k!==1&&k!==2))throw Error('Invalid pair cardinality');return bytes.slice(8);}
  function create(engine,catalog,rawSpecial){
    const baseChars=catalog.characters.filter(c=>c.enabled!==false),baseCount=baseChars.length,childScopes={shun:'shun_kid',rumi:'rumi_kid'},variants=baseChars.flatMap(c=>childScopes[c.id]&&engine.entities.has(childScopes[c.id])?[{...c,id:childScopes[c.id],characterId:c.id}]:[]),chars=[...baseChars,...variants],parents=chars.map(c=>c.characterId||c.id),n=chars.length,normal=chars.findIndex(c=>c.id==='shiroko'),terror=chars.findIndex(c=>c.id==='shiroko_terror'),records=chars.map(c=>engine.entities.get(c.id==='kei'?'kei_whole':c.id)),offsets=new Uint32Array(engine.times.length+1),special=[];
    if(normal<0||terror<0||records.some(row=>!row))throw Error('Incomplete pair population');
    for(const row of records.slice(0,baseCount))for(const event of row.indices)offsets[event+1]++;
    for(let i=1;i<offsets.length;i++)offsets[i]+=offsets[i-1];
    const MemberArray=n<=256?Uint8Array:Uint16Array,members=new MemberArray(offsets.at(-1)),cursor=offsets.slice(),aWeights=new Map(),bWeights=new Map();
    for(let id=0;id<baseCount;id++){const row=records[id];for(let j=0;j<row.indices.length;j++){const event=row.indices[j];members[cursor[event]++]=id;if(id===normal)aWeights.set(event,row.weights?row.weights[j]:1);if(id===terror)bWeights.set(event,row.weights?row.weights[j]:1);}}
    for(const event of new Set([...aWeights.keys(),...bWeights.keys()]))special.push(event);special.sort((a,b)=>a-b);
    if(rawSpecial.length!==special.length)throw Error('Pair basis cardinality mismatch');
    const specialEvents=Uint32Array.from(special),specialA=Float64Array.from(special.map(i=>aWeights.get(i)||0)),specialB=Float64Array.from(special.map(i=>bWeights.get(i)||0));
    for(let i=0;i<special.length;i++)if(specialA[i]+specialB[i]<1-EPS||specialA[i]>1+EPS||specialB[i]>1+EPS)throw Error('Invalid special joint union');
    aWeights.clear();bWeights.clear();
    // Child forms can satisfy the child filter, while whole students remain
    // available as partners. Keep the original student index/cardinality and
    // reject pairs of scopes belonging to the same parent.
    const childSlots=new Map(baseChars.flatMap((c,i)=>{const slot=chars.findIndex(row=>row.id===childScopes[c.id]);return slot<0?[]:[[i,slot]];}));
    const fullTotals=records.map(row=>row.weights?row.weights.reduce((sum,w)=>sum+w,0):row.indices.length);
    const pairSize=n*n,cache=new Map(),sameSchool=new Uint8Array(pairSize),sameClub=new Uint8Array(pairSize),clubs=chars.map(c=>new Set((c.clubs||[]).map(row=>row.id).filter(id=>id&&id!=='EmptyClub')));let pageCache=null;
    for(let a=0;a<n;a++)for(let b=a+1;b<n;b++){const school=A.schoolOf(chars[a])?.id;sameSchool[a*n+b]=!!school&&school===A.schoolOf(chars[b])?.id;sameClub[a*n+b]=[...clubs[a]].some(id=>clubs[b].has(id));}
    const lower=(array,x)=>{let a=0,b=array.length;while(a<b){const m=(a+b)>>>1;if(array[m]<x)a=m+1;else b=m;}return a;};
    function scores(input){const context=engine.context(input.context||{}),npc=!!input.npc,exactTwo=!!input.exactTwo,children=input.children==='yes',key=JSON.stringify([context.from,context.to,context.rating,npc,exactTwo,children]);if(cache.has(key))return cache.get(key);
      const split=new Float64Array(pairSize),count=new Float64Array(pairSize),totals=new Float64Array(n),estimatedTotals=new Uint8Array(n),support=new Uint32Array(pairSize),estimated=new Uint8Array(pairSize),begin=lower(engine.times,context.from),end=lower(engine.times,context.to);let position=lower(specialEvents,begin),posts=0;
      for(let event=begin;event<end;event++){
        const isSpecial=specialEvents[position]===event,a=isSpecial?specialA[position]:0,b=isSpecial?specialB[position]:0,rawCount=isSpecial?rawSpecial[position]:0;if(isSpecial)position++;
        if(context.rating==='safe'&&engine.ratings[event]!==0||context.rating==='adult'&&engine.ratings[event]===0)continue;
        const active=[];let rawActiveCount=0;for(let j=offsets[event];j<offsets[event+1];j++){const id=members[j];if(!npc&&!chars[id].playable)continue;rawActiveCount++;active.push(id);
          const slot=children?childSlots.get(id):null;if(slot!=null){const row=records[slot];if(row.indices[lower(row.indices,event)]===event)active.push(slot);}}
        // Original linked-student cardinality still governs exact-two and
        // split weights; a scope restriction does not redistribute a post.
        const k=rawActiveCount-(a>0?1:0)-(b>0?1:0)+rawCount;if(exactTwo&&k!==2)continue;
        for(const id of active){const weight=id===normal?a:id===terror?b:1;totals[id]+=weight;if(weight<1-EPS)estimatedTotals[id]=1;}
        if(rawActiveCount<2)continue;posts++;
        const divisor=k>=2?k*(k-1)/2:Infinity;
        for(let i=0;i<active.length;i++)for(let j=i+1;j<active.length;j++){
          const x=active[i],y=active[j];if(parents[x]===parents[y])continue;
          const weight=x===normal&&y===terror||x===terror&&y===normal?Math.max(0,a+b-1):(x===normal||y===normal?a:x===terror||y===terror?b:1);
          if(weight<=EPS)continue;const id=Math.min(x,y)*n+Math.max(x,y);count[id]+=weight;split[id]+=weight/divisor;support[id]++;if(weight<1-EPS)estimated[id]=1;
        }
      }
      const result={context,npc,exactTwo,children,split,count,totals,estimatedTotals,support,estimated,posts};if(cache.size>=4)cache.delete(cache.keys().next().value);cache.set(key,result);return result;
    }
    const order=(a,b)=>b.score-a.score||a.a.localeCompare(b.a)||a.b.localeCompare(b.b);
    function collect(input,limit=Infinity){
      const score=scores(input),mode=MODES.includes(input.mode)?input.mode:'split',matched=Array.isArray(input.matchedIds)?new Set(input.matchedIds):null,rows=[];let positivePairs=0,totalScore=0;
      for(let a=0;a<n;a++)for(let b=a+1;b<n;b++){
        const id=a*n+b;
        if(parents[a]===parents[b]||!score.children&&(a>=baseCount||b>=baseCount))continue;
        if(!score.npc&&(!chars[a].playable||!chars[b].playable)||(input.excludeSchool||input.excludeClub)&&sameSchool[id]||input.excludeClub&&sameClub[id])continue;
        if(matched&&(input.match==='both'?!(matched.has(chars[a].id)&&matched.has(chars[b].id)):!matched.has(chars[a].id)&&!matched.has(chars[b].id)))continue;
        const union=score.totals[a]+score.totals[b]-score.count[id],value=mode==='jaccard'?(union>EPS?100*score.count[id]/union:0):score[mode][id];
        if(value<=EPS)continue;
        positivePairs++;totalScore+=value;
        const left=fullTotals[a]+EPS>=fullTotals[b]?a:b,right=left===a?b:a;
        const row={a:chars[a].id,b:chars[b].id,left:parents[left],right:parents[right],leftEntity:chars[left].id,rightEntity:chars[right].id,score:value,count:score.count[id],union,totalA:score.totals[a],totalB:score.totals[b],support:score.support[id],estimated:!!score.estimated[id]||mode==='jaccard'&&!!(score.estimatedTotals[a]||score.estimatedTotals[b])};
        if(limit===Infinity){rows.push(row);continue;}
        // Filter the complete candidate population, retaining only its best 300.
        if(rows.length===limit&&order(row,rows.at(-1))>=0)continue;
        let lo=0,hi=rows.length;while(lo<hi){const mid=(lo+hi)>>>1;if(order(row,rows[mid])<0)hi=mid;else lo=mid+1;}
        rows.splice(lo,0,row);if(rows.length>limit)rows.pop();
      }
      if(limit===Infinity)rows.sort(order);let rank=0,previous=null;
      return {rows:rows.map((row,i)=>{if(previous==null||Math.abs(row.score-previous)>EPS)rank=i+1;previous=row.score;return {...row,rank};}),positivePairs,totalScore};
    }
    function entries(input){return collect(input).rows;}
    function rank(input){
      const context=engine.context(input.context||{}),key=JSON.stringify([context.from,context.to,context.rating,!!input.npc,!!input.exactTwo,input.children==='yes',!!(input.excludeSchool||input.excludeClub),!!input.excludeClub,input.mode,input.match,input.matchedIds]);
      if(pageCache?.key!==key)pageCache={key,...collect(input,MAX_ROWS)};
      const offset=Math.max(0,Math.min(pageCache.rows.length,Math.floor(Number(input.offset)||0))),rows=pageCache.rows.slice(offset,offset+PAGE_SIZE),nextOffset=offset+rows.length;
      return {rows,offset,nextOffset,hasMore:nextOffset<pageCache.rows.length,positivePairs:pageCache.positivePairs,totalScore:pageCache.totalScore,pageSize:PAGE_SIZE,maxRows:MAX_ROWS};
    }
    function changes(input){
      // Both full positive cohorts are ranked before the presentation cap.
      const decorate=row=>({...row,id:[row.a,row.b].sort().join('|'),value:row.score}),before=collect({...input,context:input.beforeContext}).rows.map(decorate),after=collect(input).rows.map(decorate),afterIds=new Set(after.map(row=>row.id)),visible=after.slice(0,MAX_ROWS),visibleIds=new Set(visible.map(row=>row.id)),departed=before.filter(row=>!afterIds.has(row.id));
      return {before:{rows:[...before.filter(row=>visibleIds.has(row.id)),...departed.slice(0,MAX_ROWS)]},after:{rows:visible},positivePairs:after.length,previousPairs:before.length,departedPairs:departed.length,maxRows:MAX_ROWS};
    }
    function coappearance(input){
      const selected=engine.entities.get(input.entity);if(!selected)throw Error('Unknown coappearance entity');
      const parent=selected.characterId||selected.id,context=engine.context(input.context||{}),bounds=engine.observationBounds(input.entity),from=Math.max(context.from,bounds[0]),to=Math.min(context.to,bounds[1]),counts=new Float64Array(n),estimated=new Uint8Array(n);let total=0;
      // Only visit this identity's events, not every pair in the snapshot.
      let j=lower(selected.indices,lower(engine.times,from-(engine.origin||0)));
      for(;j<selected.indices.length;j++){
        const event=selected.indices[j],time=engine.times[event]+(engine.origin||0);if(time>=to)break;
        if(context.rating==='safe'&&engine.ratings[event]!==0||context.rating==='adult'&&engine.ratings[event]===0)continue;
        const own=selected.weights?selected.weights[j]:1;total+=own;
        const position=lower(specialEvents,event),a=specialEvents[position]===event?specialA[position]:0,b=specialEvents[position]===event?specialB[position]:0;
        for(let k=offsets[event];k<offsets[event+1];k++){
          const id=members[k];if(chars[id].id===parent||!input.includeNPC&&!chars[id].playable)continue;
          const other=id===normal?a:id===terror?b:1,both=parent==='shiroko'&&id===terror||parent==='shiroko_terror'&&id===normal;
          const joint=both?Math.max(0,own+other-1):Math.min(own,other);
          counts[id]+=joint;if(joint>EPS&&(joint<1-EPS||own<1-EPS))estimated[id]=1;
        }
      }
      const rows=chars.flatMap((c,i)=>counts[i]>EPS?[{id:c.id,entity:c.id==='kei'?'kei_whole':c.id,count:counts[i],percent:100*counts[i]/total,estimated:!!estimated[i]}]:[]).sort((a,b)=>b.count-a.count||a.id.localeCompare(b.id));
      let rank=0,previous=null;for(let i=0;i<rows.length;i++){if(previous==null||Math.abs(rows[i].count-previous)>EPS)rank=i+1;previous=rows[i].count;rows[i].rank=rank;}
      return {entity:input.entity,context:{...context,from,to},total,rows:rows.slice(0,3)};
    }
    return {rank,changes,entries,scores,coappearance,memoryBytes:offsets.byteLength+members.byteLength+specialEvents.byteLength+specialA.byteLength+specialB.byteLength+rawSpecial.byteLength};
  }
  return Object.freeze({MODES,PAGE_SIZE,MAX_ROWS,decodeBasis,create});
});
