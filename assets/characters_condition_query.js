/* Search-only typed predicates. Shared student filters and metric formulas stay external. */
(function(root,factory){'use strict';const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;root.CharacterConditionQuery=api;})(typeof globalThis!=='undefined'?globalThis:this,function(){
  'use strict';
  const DAY=86400,VERSION=1,MAX_RULES=32;
  const METRICS=['total','mean','peak','leaderTime','leaderShare','first','share','peakMultiplier','effectivePresence','effectiveContribution','uniformity','adultShare'];
  const KINDS=['metric','attribute','costumes','releaseDate','releaseDays','firstDate','pixivDays','story'];
  const OPS=['gte','lte','gt','lt','eq','ne','between','outside','available','unavailable'];
  const ATTRIBUTES=['school','club','year','official','glasses','ears','children','hair'];
  const moving=key=>['peak','leaderTime','leaderShare','first','share','peakMultiplier','effectivePresence','effectiveContribution'].includes(key);
  const day=value=>Date.parse(value+'T00:00:00+09:00')/1000;
  const date=value=>new Date((value+32400)*1000).toISOString().slice(0,10);
  const validDate=value=>typeof value==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(value)&&Number.isFinite(day(value))&&date(day(value))===value;
  const copy=value=>JSON.parse(JSON.stringify(value));
  function defaults(scope,n=7){return {version:VERSION,common:{from:scope.start,to:scope.end,n,rating:'all',npc:false},filters:{},groups:[]};}
  function rule(id,kind='metric'){return {id,kind,metric:'total',measure:'value',op:'gte',n:7,a:{type:'number',value:'0'},b:{type:'number',value:'100'},countMode:'period',story:'',attribute:'school',attributeValue:'',override:null};}
  function migrateFilters(query){
    if(['orange','yellow_blond'].includes(query.filters.hair))query.filters.hair='blond';
    let sequence=Math.max(0,...query.groups.flatMap(g=>g.rules).map(r=>Number(r.id.slice(1))||0));
    const groups=ATTRIBUTES.filter(key=>query.filters[key]).map(key=>({rules:[{...rule('r'+ ++sequence,'attribute'),op:'eq',attribute:key,attributeValue:query.filters[key]}]}));
    query.groups=[...groups,...query.groups];query.filters={};return query;
  }
  function context(query,condition){const c={...query.common,...(condition?.override||{})};return {from:day(c.from),to:day(c.to)+DAY,nDays:condition?.n??c.n,rating:condition?.metric==='adultShare'?'all':c.rating};}
  function contextKey(metric,c){return JSON.stringify([metric,c.from,c.to,c.nDays,c.rating]);}
  function validate(query,scope){
    const errors=[];
    if(!query||query.version!==VERSION||!Array.isArray(query.groups)||query.groups.length>MAX_RULES)return [{code:'schema'}];
    const checkContext=(c,id)=>{if(!c||!validDate(c.from)||!validDate(c.to)||c.from>c.to||c.from<scope.start||c.to>scope.end||!Number.isInteger(c.n)||c.n<1||c.n>365||!['all','safe','adult'].includes(c.rating))errors.push({id,code:'context'});};
    checkContext(query.common);
    if(query.filters==null||typeof query.filters!=='object'||Array.isArray(query.filters)||Object.keys(query.filters).some(k=>!['q',...ATTRIBUTES].includes(k))||Object.values(query.filters).some(v=>typeof v!=='string'||v.length>200))errors.push({code:'schema'});
    const ids=new Set();let count=0;
    for(const group of query.groups){
      if(!Array.isArray(group.rules)||!group.rules.length){errors.push({code:'empty_group'});continue;}
      for(const r of group.rules){
        count++;if(!r||typeof r.id!=='string'||!/^r[0-9]{1,10}$/.test(r.id)||ids.has(r.id)){errors.push({code:'schema'});continue;}ids.add(r.id);
        if(!KINDS.includes(r.kind)||!OPS.includes(r.op)||!['value','rank'].includes(r.measure)||r.kind==='metric'&&!METRICS.includes(r.metric)||!['period','through'].includes(r.countMode)){errors.push({id:r.id,code:'schema'});continue;}
        checkContext({...query.common,...(r.override||{}),n:r.n??r.override?.n??query.common.n},r.id);
        if(r.kind==='attribute'){if(!ATTRIBUTES.includes(r.attribute)||!['eq','ne'].includes(r.op)||!r.attributeValue)errors.push({id:r.id,code:'operand'});continue;}
        if(r.kind==='story'){if(!r.story||!['eq','ne'].includes(r.op))errors.push({id:r.id,code:'story'});continue;}
        if(['available','unavailable'].includes(r.op))continue;
        for(const bound of ['between','outside'].includes(r.op)?[r.a,r.b]:[r.a]){
          if(r.kind==='metric'&&r.metric==='leaderTime'&&r.measure==='value'&&bound?.type==='number'&&(!['day','hour',undefined].includes(bound.unit)||Number(bound.value)<0))errors.push({id:r.id,code:'operand'});
          if(bound?.type==='student'){if(typeof bound.id!=='string'||!bound.id)errors.push({id:r.id,code:'reference'});}
          else if(bound?.type!=='number'||(['releaseDate','firstDate'].includes(r.kind)?!validDate(bound.value):String(bound.value).trim()===''||!Number.isFinite(Number(bound.value))))errors.push({id:r.id,code:'operand'});
        }
      }
    }
    if(count>MAX_RULES)errors.push({code:'limit'});
    return errors;
  }
  function requests(query,order){
    const map=new Map();
    for(const r of [...query.groups.flatMap(g=>g.rules),{kind:'metric',metric:order.metric,n:order.n,override:order.override||null}]){
      if(r.kind!=='metric')continue;
      const c=context(query,r),key=contextKey(r.metric,c);if(!map.has(key))map.set(key,{key,metric:r.metric,context:c});
    }
    return [...map.values()];
  }
  function stats(values,total){
    const sorted=values.filter(Number.isFinite).sort((a,b)=>a-b),n=sorted.length;
    if(!n)return {count:0,missing:total,min:null,max:null,median:null,mean:null,std:null};
    const mean=sorted.reduce((sum,x)=>sum+x,0)/n;
    return {count:n,missing:total-n,min:sorted[0],max:sorted[n-1],median:(sorted[Math.floor((n-1)/2)]+sorted[Math.floor(n/2)])/2,mean,std:Math.sqrt(sorted.reduce((sum,x)=>sum+(x-mean)**2,0)/n)};
  }
  function compare(value,op,a,b){
    if(op==='available')return value!=null;if(op==='unavailable')return value==null;
    if(value==null||a==null||['between','outside'].includes(op)&&b==null)return null;
    return {gte:()=>value>=a,lte:()=>value<=a,gt:()=>value>a,lt:()=>value<a,eq:()=>value===a,ne:()=>value!==a,between:()=>value>=a&&value<=b,outside:()=>value<a||value>b}[op]();
  }
  const and=values=>values.includes(false)?false:values.includes(null)?null:true;
  const or=values=>values.includes(true)?true:values.includes(null)?null:false;
  function evaluate({query,order,batches,catalog,metadata,matches,ranked,rankEligible,label}){
    const chars=new Map(catalog.characters.map(c=>[c.id,c])),entities=new Map(catalog.entities.map(e=>[e.id,e]));
    const eligible=catalog.entities.filter(e=>{const c=chars.get(e.characterId||e.id);return c?.enabled!==false&&(query.common.npc||c?.playable);});
    const candidates=eligible.filter(e=>matches(chars.get(e.characterId||e.id),query.filters,e));
    const baseCandidates=eligible.filter(e=>!e.costumeId),tables=new Map();
    for(const batch of batches){
      const key=batch.metric,rows=new Map(batch.rows.map(r=>[r.id,r]));
      const ordered=ranked(batch.rows,batch.baseIds,batch.comparisonIds,key,batch.context.to),ranks=new Map(ordered.map(r=>[r.id,r.rank]));
      tables.set(batch.key,{rows,ranks,key});
    }
    function value(r,e){
      if(!e)return null;const c=chars.get(e.characterId||e.id),ctx=context(query,r);
      if(r.kind==='metric'){
        const table=tables.get(contextKey(r.metric,ctx)),row=table?.rows.get(e.id);
        return row&&rankEligible(row,r.metric)?r.measure==='rank'?table.ranks.get(e.id)??null:row[r.metric].raw??row[r.metric].value:null;
      }
      if(r.kind==='attribute'){
        const trait=metadata.traits?.[c.id];
        if(r.attribute==='year'&&c.year==null||r.attribute==='school'&&!(globalThis.CharacterAffiliations?.schoolOf(c)||c.school)?.id||r.attribute==='glasses'&&typeof trait?.glasses!=='boolean'||r.attribute==='ears'&&typeof trait?.animalEars!=='boolean'||r.attribute==='hair'&&!trait?.hairColors?.length)return null;
        return matches(c,{[r.attribute]:r.attributeValue},e)?1:0;
      }
      if(r.kind==='story')return (metadata.characterStories[c.id]||[]).includes(r.story)?1:0;
      if(r.kind==='costumes')return metadata.countUnits.filter(u=>u.characterId===c.id&&u.dates.release&&day(u.dates.release)<ctx.to&&(r.countMode==='through'||day(u.dates.release)>=ctx.from)).length;
      const start=r.kind.startsWith('release')?(e.costumeId?e.release:c.release):e.first?.date;
      if(!start)return null;
      if(r.kind.endsWith('Date'))return day(start);
      const end=Math.min(ctx.to,e.observationEnd??catalog.scope.endTimestamp);
      return day(start)>=end?null:Math.ceil((end-day(start))/DAY);
    }
    const rules=query.groups.flatMap(g=>g.rules),resolved={},errors=[];
    function bound(r,v){return v?.type==='student'?value(r,entities.get(v.id)):['releaseDate','firstDate'].includes(r.kind)?day(v?.value):Number(v?.value)*(r.kind==='metric'&&r.metric==='leaderTime'&&r.measure==='value'?(v?.unit==='hour'?3600:DAY):1);}
    const summaries={};
    for(const r of rules){
      if(!['available','unavailable'].includes(r.op)&&!['story','attribute'].includes(r.kind)){
        const a=bound(r,r.a),b=['between','outside'].includes(r.op)?bound(r,r.b):null;resolved[r.id]={a,b};
        if(a==null||!Number.isFinite(a)||['between','outside'].includes(r.op)&&(b==null||!Number.isFinite(b)))errors.push({id:r.id,code:'reference'});
        else if(b!=null&&a>b)errors.push({id:r.id,code:'bounds'});
      }
      summaries[r.id]=stats(baseCandidates.map(e=>value(r,e)),baseCandidates.length);
    }
    if(errors.length)return {errors,summaries,resolved,rows:[],candidateCount:candidates.length};
    const orderRule={kind:'metric',metric:order.metric,measure:'value',n:order.n,override:order.override||null},orderTable=tables.get(contextKey(order.metric,context(query,orderRule)));
    let unknown=0;const rows=[];
    for(const e of candidates){
      const values=Object.fromEntries(rules.map(r=>[r.id,value(r,e)]));
      const passed=and(query.groups.map(g=>or(g.rules.map(r=>['story','attribute'].includes(r.kind)?compare(values[r.id],r.op,1):compare(values[r.id],r.op,resolved[r.id]?.a,resolved[r.id]?.b)))));
      if(passed===null){unknown++;continue;}if(!passed)continue;
      const number=value(orderRule,e);rows.push({id:e.id,comparison:!!e.costumeId,values,value:number,rank:number==null?null:orderTable?.ranks.get(e.id)??null});
    }
    rows.sort((a,b)=>a.value==null?b.value==null?label(a.id).localeCompare(label(b.id)):1:b.value==null?-1:(order.desc===false?1:-1)*(a.value-b.value)||label(a.id).localeCompare(label(b.id)));
    return {errors:[],summaries,resolved,rows,unknown,candidateCount:candidates.length,baseCandidateCount:baseCandidates.length};
  }
  return {DAY,VERSION,MAX_RULES,METRICS,KINDS,OPS,ATTRIBUTES,moving,day,date,validDate,copy,defaults,rule,migrateFilters,context,contextKey,validate,requests,stats,compare,and,or,evaluate};
});
