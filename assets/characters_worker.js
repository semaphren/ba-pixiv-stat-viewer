/* Compact, ID-free event data stays in this worker. */
importScripts('characters_metrics.js?v=526eb1a7a352');
let engine, catalog, manifest, data, fixed, overviewEngine, groupEngine, comparisonPairs,pairEngine,pairBasisPromise,dataBase,leaderEngine;
let loadGeneration=0,snapshotGeneration=0;
const caches=new Map();
const rankSeriesCache=new Map();
function snapshotURL(name,base,source=manifest){const hash=source.files?.[name]?.sha256;if(!/^[a-f0-9]{64}$/.test(hash||''))throw Error('Invalid data manifest: '+name);const url=new URL(name,base);url.searchParams.set('v',hash);return url.href;}
async function bytes(path){const response=await fetch(path,{cache:'no-cache'});if(!response.ok)throw Error('HTTP '+response.status+' '+path);let b=new Uint8Array(await response.arrayBuffer());if(b[0]===31&&b[1]===139){if(typeof DecompressionStream==='undefined')throw Error('DECOMPRESSION_UNSUPPORTED');b=new Uint8Array(await new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());}return b;}
function varint(bytes,state){let value=0,factor=1,part,count=0;do{if(state.pos>=bytes.length)throw Error('Truncated data');if(++count>8)throw Error('Invalid varint');part=bytes[state.pos++];value+=(part&127)*factor;if(!Number.isSafeInteger(value))throw Error('Invalid varint');factor*=128;}while(part&128);return value;}
function decodeEvents(bytes){
  if(bytes.length<12||String.fromCharCode(...bytes.slice(0,4))!=='BAE1')throw Error('Event version');
  const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength),size=view.getUint32(4,true),origin=view.getUint32(8,true);
  if(size>bytes.length-12)throw Error('Event length');
  const times=new Uint32Array(size),ratings=new Uint8Array(size),isGame=new Uint8Array(size),state={pos:12};let time=origin;
  for(let i=0;i<size;i++){const code=varint(bytes,state),rating=Math.floor((code%8)/2);time+=Math.floor(code/8);if(time>0xffffffff||rating>2)throw Error('Invalid event');times[i]=time;ratings[i]=rating;isGame[i]=code%2;}
  if(state.pos!==bytes.length)throw Error('Event length');return {times,ratings,isGame};
}
function decodeLinks(bytes,entities,eventCount){
  if(bytes.length<8||String.fromCharCode(...bytes.slice(0,4))!=='BAL1')throw Error('Link version');
  const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);if(view.getUint32(4,true)!==entities.length)throw Error('Link version');
  const state={pos:8},result=entities.map(meta=>{
    if(state.pos+4>bytes.length)throw Error('Truncated links');const count=view.getUint32(state.pos,true);state.pos+=4;
    if(count>bytes.length-state.pos)throw Error('Link length');
    const indices=new Uint32Array(count);let weights=null,index=0;
    for(let i=0;i<count;i++){
      const code=varint(bytes,state),delta=Math.floor(code/2);index+=delta;
      if((i>0&&delta===0)||index>=eventCount)throw Error('Invalid link index');indices[i]=index;
      if(code%2){if(state.pos+8>bytes.length)throw Error('Truncated link weight');if(!weights)weights=new Float64Array(count).fill(1);weights[i]=view.getFloat64(state.pos,true);state.pos+=8;if(!Number.isFinite(weights[i])||weights[i]<=0||weights[i]>1)throw Error('Invalid link weight');}
    }
    return {...meta,indices,weights,firstTimestamp:meta.first?.timestamp??null};
  });
  if(state.pos!==bytes.length)throw Error('Link length');return result;
}
function entityEnabled(id,source=catalog){const entity=source.entities.find(e=>e.id===id),character=source.characters.find(c=>c.id===(entity?.characterId||id));return character?.enabled!==false;}
function baseIds(includeNPC){return catalog.characters.filter(c=>c.enabled!==false&&(includeNPC||c.playable)).map(c=>c.id);}
function getOverview(){if(!overviewEngine){if(typeof CharacterOverviewMetrics==='undefined')importScripts('characters_overview_metrics.js?v=e666878111ed');overviewEngine=CharacterOverviewMetrics.create(engine,catalog);}return overviewEngine;}
async function getPairs(){
  if(pairEngine)return pairEngine;
  if(!pairBasisPromise){
    const generation=snapshotGeneration,sourceEngine=engine,sourceCatalog=catalog,sourceManifest=manifest,sourceBase=dataBase;
    const pending=(async()=>{
    const base=new URL('../pairs/',sourceBase),response=await fetch(new URL('manifest.json',base),{cache:'no-cache'});if(!response.ok)throw Error('HTTP '+response.status);
    const meta=await response.json();if(meta.schemaVersion!==1||meta.eventsSha256!==sourceManifest.files['events.bin.gz'].sha256||meta.linksSha256!==sourceManifest.files['links.bin.gz'].sha256||meta.file?.name!=='raw_cardinality.bin.gz'||!/^[a-f0-9]{64}$/.test(meta.file.sha256||''))throw Error('Incompatible pair snapshot');
    if(typeof CharacterAffiliations==='undefined')importScripts('characters_affiliations.js?v=1e7e23f97c8b');
    if(typeof CharacterPairMetrics==='undefined')importScripts('characters_pairs_metrics.js?v=a1dfa0d3d148');
    const url=new URL(meta.file.name,base);url.searchParams.set('v',meta.file.sha256);
    const basis=CharacterPairMetrics.decodeBasis(await bytes(url));if(basis.length!==meta.specialEvents)throw Error('Pair basis size mismatch');
    if(generation!==snapshotGeneration)throw Error('Data snapshot replaced');
    return pairEngine=CharacterPairMetrics.create(sourceEngine,sourceCatalog,basis);
    })();
    pairBasisPromise=pending;
    // A stale rejection must not erase a newer snapshot's in-flight request.
    pending.catch(()=>{if(pairBasisPromise===pending)pairBasisPromise=null;});
  }
  return pairBasisPromise;
}
function getLeaders(){if(!leaderEngine){if(typeof CharacterLeaderTime==='undefined')importScripts('characters_leader_time.js?v=5acbd11c53ae');leaderEngine=CharacterLeaderTime.create(engine,catalog);}return leaderEngine;}
function leadership(id,context,npc,options){const time=getLeaders().metric(id,context,npc,options),denominator=time.eligible?time.end-time.start:null;return {leaderTime:time,leaderShare:{...time,unit:'percent',numerator:time.raw,denominator,raw:denominator>0?100*time.raw/denominator:null,value:denominator>0?100*time.raw/denominator:null}};}
function cohort(includeNPC,selected){const ids=baseIds(includeNPC),entity=catalog.entities.find(e=>e.id===selected);if(entity?.costumeId&&entityEnabled(selected)&&!ids.includes(selected))ids.push(selected);return ids;}
function cachedMetrics(context,ids,metric=null){
  const key=JSON.stringify(context)+(metric?'|'+metric:'');let rows=caches.get(key);
  if(!rows){rows=new Map();if(caches.size>=3)caches.delete(caches.keys().next().value);caches.set(key,rows);}
  for(const row of engine.allMetrics(context,ids.filter(id=>!rows.has(id)),metric))rows.set(row.id,row);
  return rows;
}
function rankingRows(rows,context){
  // First-publication windows stay fixed; only date-dependent results are masked.
  return rows.map(row=>{
    if(row.firstTimestamp!=null&&row.firstTimestamp<context.to)return row;
    const unavailable={value:null,raw:null,start:null,end:null,eligible:false,reason:'not_started'};
    const result={...row,total:{...unavailable},mean:{...unavailable},peak:{...unavailable},share:{...unavailable},peakMultiplier:{...unavailable},uniformity:{...unavailable}};
    if(row.adultShare)result.adultShare={...unavailable};return result;
  });
}
function computeFixed(sourceEngine=engine,sourceData=data,sourceCatalog=catalog){const result={};for(const entity of sourceData.entities){if(!entityEnabled(entity.id,sourceCatalog))continue;const [lower,end]=sourceEngine.observationBounds(entity.id),first=entity.firstTimestamp,start=first==null?null:Math.max(lower,Math.floor((first+32400)/86400)*86400-32400),valid=lower<end,total=valid?sourceEngine.stream(entity.id,'all').sum(lower,end):null,days=start==null||start>=end?0:Math.ceil((end-Math.floor((start+32400)/86400)*86400+32400)/86400);result[entity.id]={total:valid?CharacterMetrics.halfUp(total):null,rawTotal:total,mean:days&&CharacterMetrics.meanEligible(first,end)?total/days:null,days,start,end};}return result;}
function rankingResult(message){
    if(['leaderTime','leaderShare'].includes(message.metric)){const context=engine.context(message.context),ids=baseIds(message.includeNPC),parents=new Set(ids),comparisonIds=message.comparisons?catalog.entities.filter(e=>e.costumeId&&parents.has(e.characterId)).map(e=>e.id):[];return {context,baseIds:ids,comparisonIds,rows:[...ids,...comparisonIds].map(id=>({id,firstTimestamp:engine.first(id),...leadership(id,context,message.includeNPC)}))};}
    if(['effectivePresence','effectiveContribution'].includes(message.metric)){
      const context=engine.context(message.context),ids=baseIds(message.includeNPC),overview=getOverview(),key=message.metric,
        contribution=key==='effectiveContribution',summary=contribution?overview.contributionSummary(context,message.includeNPC):overview.presenceSummary(context,message.includeNPC);
      const comparisonIds=message.comparisons&&entityEnabled('kei_past')?['kei_past']:[];
      const rows=[...ids,...comparisonIds].map(id=>({id,firstTimestamp:engine.first(id),[key]:id==='kei_past'?(contribution?overview.contributionComparison(id,context,message.includeNPC):overview.presenceComparison(id,context,message.includeNPC)):summary.get(id)}));
      return {rows,baseIds:ids,comparisonIds,context};
    }
    const context=engine.context(message.context),ids=baseIds(message.includeNPC),parents=new Set(ids),
      comparisonIds=message.comparisons?catalog.entities.filter(e=>e.costumeId&&parents.has(e.characterId)).map(e=>e.id):[],
      needed=[...ids,...comparisonIds],rows=cachedMetrics(context,needed,message.metric||null);
    return {rows:rankingRows(needed.map(id=>rows.get(id)),context),baseIds:ids,comparisonIds,context};
}
onmessage=async function(event){const message=event.data;try{
  if(message.type==='load'){
    const generation=++loadGeneration,sourceManifest=message.manifest,sourceCatalog=message.catalog;
    const [ev,links]=await Promise.all([bytes(snapshotURL('events.bin.gz',message.base,sourceManifest)),bytes(snapshotURL('links.bin.gz',message.base,sourceManifest))]);
    if(generation!==loadGeneration)throw Error('Data load superseded');
    const streams=decodeEvents(ev),nextData={...streams,bounds:message.bounds,entities:decodeLinks(links,sourceCatalog.entities,streams.times.length)},nextEngine=CharacterMetrics.create(nextData),nextFixed=computeFixed(nextEngine,nextData,sourceCatalog);
    // Publish a complete snapshot atomically; failed/reordered loads cannot mix catalogs.
    manifest=sourceManifest;catalog=sourceCatalog;dataBase=message.base;data=nextData;engine=nextEngine;fixed=nextFixed;snapshotGeneration++;
    overviewEngine=null;groupEngine=null;leaderEngine=null;comparisonPairs=null;pairEngine=null;pairBasisPromise=null;caches.clear();rankSeriesCache.clear();postMessage({id:message.id,result:{ready:true,fixed,events:streams.times.length}});return;
  }
  if(!engine)throw Error('Data not initialized');
  if(message.type==='pairRankings'){const pairs=await getPairs();postMessage({id:message.id,result:pairs.rank(message)});return;}
  if(message.type==='pairRankChanges'){const pairs=await getPairs();postMessage({id:message.id,result:pairs.changes(message)});return;}
  if(message.type==='coappearance'){
    if(!entityEnabled(message.entity))throw Error('ENTITY_DISABLED');
    const pairs=await getPairs();postMessage({id:message.id,result:pairs.coappearance(message)});return;
  }
  if(message.type==='comparisonCoverage'){
    if(typeof CharacterComparisons==='undefined')importScripts('characters_comparisons.js?v=9422297d05e2');
    postMessage({id:message.id,result:CharacterComparisons.sameCoverage(engine,catalog,message.entities,message.universe)});return;
  }
  if(message.type==='comparisonScopes'){
    if(!comparisonPairs){if(typeof CharacterComparisons==='undefined')importScripts('characters_comparisons.js?v=9422297d05e2');comparisonPairs=CharacterComparisons.scopePairs(engine,catalog);}
    postMessage({id:message.id,result:comparisonPairs});return;
  }
  if(message.type==='affiliationRankings'){
    if(!['school','club'].includes(message.kind)||!['group','members'].includes(message.calculation))throw Error('Invalid affiliation ranking');
    if(typeof CharacterAffiliations==='undefined')importScripts('characters_affiliations.js?v=1e7e23f97c8b');
    if(typeof CharacterAffiliationRankings==='undefined')importScripts('characters_affiliation_rankings.js?v=bc52661786ba');
    if(!CharacterAffiliationRankings.METRICS.includes(message.metric))throw Error('Invalid affiliation metric');
    if(typeof CharacterComparisons==='undefined')importScripts('characters_comparisons.js?v=9422297d05e2');
    if(!groupEngine){if(typeof CharacterGroupMetrics==='undefined')importScripts('characters_groups_metrics.js?v=b33548e104ba');groupEngine=CharacterGroupMetrics.create(engine,catalog);}
    const context=engine.context(message.context),definitions=CharacterAffiliationRankings.definitions(catalog,message.kind,!!message.includeNPC),items=[],generation=snapshotGeneration;
    const presence=message.metric==='effectivePresence'?getOverview().presenceSummary(context,!!message.includeNPC):null;
    for(const def of definitions){
      const result=groupEngine.comparison(def.members,context);
      if(presence){for(const member of result.members)member.effectivePresence=presence.get(member.id);result.group.effectivePresence=getOverview().groupPresenceValue(result.members,context,!!message.includeNPC);}
      const metric=message.calculation==='members'?CharacterComparisons.averageMetric(result.members,message.metric):result.group[message.metric];
      items.push({id:def.id,members:def.members,firstTimestamp:result.group.firstTimestamp??null,[message.metric]:metric});
      // Bound event-loop occupancy; newer navigation can supersede this result.
      await new Promise(resolve=>setTimeout(resolve,0));if(generation!==snapshotGeneration)return;
    }
    postMessage({id:message.id,result:{context,items}});return;
  }
  if(message.type==='comparisonSeries'){
    if(!Array.isArray(message.items)||message.items.length!==2||new Set(message.items.map(item=>item.id)).size!==2)throw Error('Comparison series requires two items');
    if(!groupEngine){if(typeof CharacterGroupMetrics==='undefined')importScripts('characters_groups_metrics.js?v=b33548e104ba');groupEngine=CharacterGroupMetrics.create(engine,catalog);}
    const context=engine.context(message.context),calculation=message.calculation||'group',items=message.items.map(item=>({id:item.id,...groupEngine.comparisonSeries(item.entities,context,calculation)}));
    postMessage({id:message.id,result:{context,calculation,ts:items[0].ts,items:items.map(({ts,...item})=>item)}});return;
  }
  if(message.type==='comparisonMetrics'){
    if(!Array.isArray(message.items)||message.items.length<2||message.items.length>CharacterComparisons.MAX_ITEMS||new Set(message.items.map(item=>item.id)).size!==message.items.length)throw Error('Invalid comparison items');
    if(!groupEngine){if(typeof CharacterGroupMetrics==='undefined')importScripts('characters_groups_metrics.js?v=b33548e104ba');groupEngine=CharacterGroupMetrics.create(engine,catalog);}
    const context=engine.context(message.context),overview=getOverview(),presence=overview.presenceSummary(context,!!message.includeNPC),items=message.items.map(item=>{
      const result=groupEngine.comparison(item.entities,context);
      for(const member of result.members)member.effectivePresence=member.id==='kei'&&member.scopes[0]!=='kei'?overview.presenceComparison(member.scopes[0],context,!!message.includeNPC):presence.get(member.id);
      result.group.effectivePresence=overview.groupPresenceValue(result.members,context,!!message.includeNPC);
      const prepared=groupEngine.prepare(item.entities);
      for(const member of result.members)Object.assign(member,member.scopes.length===1?leadership(member.scopes[0],context,!!message.includeNPC):leadership(member.id,context,!!message.includeNPC,{source:prepared.engine,key:member.id+'|'+member.scopes.join('|')}));
      const valid=result.members.filter(m=>m.leaderTime.eligible),raw=valid.length?valid.reduce((s,m)=>s+m.leaderTime.raw,0):null,denominator=valid.reduce((s,m)=>s+m.leaderShare.denominator,0);
      result.group.leaderTime={raw,value:raw,eligible:raw!=null,unit:'second',included:valid.length,total:result.members.length,reason:raw==null?'no_members':null};
      result.group.leaderShare={...result.group.leaderTime,raw:denominator?100*raw/denominator:null,value:denominator?100*raw/denominator:null,unit:'percent',numerator:raw,denominator};
      return {id:item.id,...result};
    });
    postMessage({id:message.id,result:{context,includeNPC:!!message.includeNPC,items}});return;
  }
  if(['groupCounts','groupProfile','groupSeries','groupPoint','groupPeaks'].includes(message.type)){
    if(!groupEngine){if(typeof CharacterGroupMetrics==='undefined')importScripts('characters_groups_metrics.js?v=b33548e104ba');groupEngine=CharacterGroupMetrics.create(engine,catalog);}
    const method={groupCounts:'counts',groupProfile:'profile',groupSeries:'series',groupPoint:'point',groupPeaks:'peaks'}[message.type];
    postMessage({id:message.id,result:groupEngine[method](message.entities,message.context,method==='point'?{timestamp:message.timestamp,metric:message.metric}:message.lines)});return;
  }
  if(message.type==='overviewInit'){
    getOverview().metadata=message.metadata;
    postMessage({id:message.id,result:{ready:true}});return;
  }
  if(message.type==='overviewSeries'||message.type==='overviewCards'){
    if(!overviewEngine)throw Error('Overview data not initialized');
    const result=message.type==='overviewSeries'?overviewEngine.series(message):overviewEngine.cards(message);
    postMessage({id:message.id,result});return;
  }
  if(['query','series','seriesRanks','topSetSeries'].includes(message.type)&&!entityEnabled(message.entity))throw Error('ENTITY_DISABLED');
  if(message.type==='topSetSeries'){
    const entity=catalog.entities.find(row=>row.id===message.entity);
    if(!entity)throw Error('Unknown top-set entity');
    const result=getOverview().topSetSeries({characterId:entity.characterId||entity.id,nDays:message.nDays,includeNPC:message.includeNPC,rating:message.rating});
    postMessage({id:message.id,result});return;
  }
  if(message.type==='query'){
    const ids=cohort(message.includeNPC,message.entity),needed=ids.includes(message.entity)?ids:[...ids,message.entity];
    const context=message.context,rows=cachedMetrics(context,needed);
    const overview=getOverview(),presence=overview.presenceSummary(context,message.includeNPC),contribution=overview.contributionSummary(context,message.includeNPC),selectedEntity=catalog.entities.find(entity=>entity.id===message.entity);
    const presenceIds=baseIds(message.includeNPC);
    if(message.includeNPC&&entityEnabled('kei_past'))presenceIds.push('kei_past');
    const selectedPresence=selectedEntity.characterId==='kei'&&message.entity!=='kei'?overview.presenceComparison(message.entity,context,message.includeNPC):presence.get(selectedEntity.characterId||selectedEntity.id);
    const selectedContribution=selectedEntity.characterId==='kei'&&message.entity!=='kei'?overview.contributionComparison(message.entity,context,message.includeNPC):contribution.get(selectedEntity.characterId||selectedEntity.id);
    const presenceRows=presenceIds.map(id=>({id,firstTimestamp:engine.first(id),effectivePresence:id==='kei_past'?overview.presenceComparison(id,context,message.includeNPC):presence.get(id),effectiveContribution:id==='kei_past'?overview.contributionComparison(id,context,message.includeNPC):contribution.get(id)}));
    const wholeOnly={value:null,raw:null,eligible:false,start:null,end:null,reason:'whole_identity_only'};
    postMessage({id:message.id,result:{selected:{...rows.get(message.entity),...leadership(message.entity,context,message.includeNPC),effectivePresence:selectedPresence,effectiveContribution:selectedContribution},rows:ids.map(id=>({...rows.get(id),...leadership(id,context,message.includeNPC),effectivePresence:presence.get(id)||wholeOnly,effectiveContribution:contribution.get(id)||wholeOnly})),presenceRows,cohort:ids,fixedIds:cohort(true,message.entity),elapsedContext:context}});return;
  }
  if(message.type==='rankings'){postMessage({id:message.id,result:rankingResult(message)});return;}
  if(['conditionMetrics','conditionPreview','relationMetrics'].includes(message.type)){
    if(!Array.isArray(message.requests)||message.requests.length>25)throw Error('Invalid condition requests');
    const generation=snapshotGeneration,results=[];
    for(const request of message.requests){
      if(!['total','mean','peak','leaderTime','leaderShare','first','share','peakMultiplier','effectivePresence','effectiveContribution','uniformity','adultShare'].includes(request.metric))throw Error('Invalid condition metric');
      const result=rankingResult({metric:request.metric,context:request.context,includeNPC:message.includeNPC,comparisons:true});
      if(['effectivePresence','effectiveContribution'].includes(request.metric)){
        const base=new Map(result.rows.map(row=>[row.id,row])),parents=new Set(result.baseIds),overview=getOverview();
        for(const e of catalog.entities.filter(e=>e.costumeId&&parents.has(e.characterId)&&!base.has(e.id))){
          const metric=e.characterId==='kei'?(request.metric==='effectivePresence'?overview.presenceComparison(e.id,result.context,message.includeNPC):overview.contributionComparison(e.id,result.context,message.includeNPC)):base.get(e.characterId)?.[request.metric];
          result.rows.push({id:e.id,firstTimestamp:engine.first(e.id),[request.metric]:metric});result.comparisonIds.push(e.id);
        }
      }
      results.push({key:request.key,metric:request.metric,...result});
      await new Promise(resolve=>setTimeout(resolve,0));
      if(generation!==snapshotGeneration)throw Error('Data snapshot replaced');
    }
    postMessage({id:message.id,result:results});return;
  }
  if(message.type==='series'){postMessage({id:message.id,result:engine.series(message.entity,message.context)});return;}
  if(message.type==='seriesRanks'){
    const context=engine.context(message.context),ids=cohort(message.includeNPC,message.entity),key=JSON.stringify([message.entity,ids,context,message.metric]);
    if(!rankSeriesCache.has(key)){
      const byRating=Object.fromEntries(['all','safe','adult'].map(rating=>[rating,engine.seriesRanks(message.entity,ids,{...context,rating},message.metric)]));
      if(rankSeriesCache.size>=4)rankSeriesCache.delete(rankSeriesCache.keys().next().value);
      rankSeriesCache.set(key,{ts:byRating.all.ts,byRating,metric:message.metric,cohort:ids,selectedInCohort:ids.includes(message.entity)});
    }
    postMessage({id:message.id,result:rankSeriesCache.get(key)});return;
  }
  throw Error('Unknown task');
}catch(error){postMessage({id:message.id,error:String(error.message||error)});}};
