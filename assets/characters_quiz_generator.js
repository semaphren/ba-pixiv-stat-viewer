/* Seeded selection over the seven approved, precomputed question families. */
(function(root,factory){'use strict';const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;root.CharacterQuizGenerator=api;})(typeof globalThis!=='undefined'?globalThis:this,function(){
  'use strict';
  const COUNTS=Object.freeze(Array.from({length:10},(_,i)=>(i+1)*10)),RATINGS=Object.freeze([{id:'all',weight:.6},{id:'adult',weight:.3},{id:'safe',weight:.1}]);
  const RECIPES=Object.freeze([
    {id:'unique',metric:'total',weight:12,families:[['individual',.4],['school',.12],['club',.12],['duo_club',.16],['duo_ranked',.06],['mixed',.14]],years:true},
    {id:'perMember',metric:'perMember',weight:4,families:[['school',.5],['club',.5]]},
    {id:'peakDay',metric:'peak',n:1,weight:5,families:[['individual',1]]},
    {id:'peak30',metric:'peak',n:30,weight:3,families:[['individual',1]]},
    {id:'adultShare',metric:'adultShare',weight:2,families:[['individual',1]],rating:'all'},
    {id:'dailyMean',metric:'mean',weight:8,families:[['individual',1]]},
    {id:'coappearance',metric:'coappearance',weight:2,rating:'all'}
  ]);
  function random(seed){let state=seed>>>0;return ()=>{state+=0x6d2b79f5;let t=Math.imul(state^state>>>15,1|state);t^=t+Math.imul(t^t>>>7,61|t);return ((t^t>>>14)>>>0)/4294967296;};}
  function weighted(rows,rng,weight=x=>x.weight){const sum=rows.reduce((s,x)=>s+weight(x),0);let r=rng()*sum;for(const row of rows){r-=weight(row);if(r<0)return row;}return rows.at(-1);}
  function plausible(a,b,m){if(!Number.isFinite(a)||!Number.isFinite(b)||a<=0||b<=0)return false;const scale=['adultShare','mean','perMember','peakMultiplier','coappearance'].includes(m.id)?10:1;if(Math.round(a*scale)===Math.round(b*scale))return false;const ratio=Math.max(a,b)/Math.min(a,b);return ratio>=1.025&&ratio<=3.5&&(!['total','peak'].includes(m.id)||Math.min(a,b)>=5);}
  function validate(bank,snapshot){const expected=typeof snapshot==='string'?{snapshot}:snapshot;if(bank?.schemaVersion!==2||!['alternatives','periods','measures','pairs','forms','specials','firsts','values'].every(key=>Array.isArray(bank[key]))||Object.entries(expected).some(([key,value])=>bank[key]!==value))throw Error('QUIZ_SNAPSHOT_MISMATCH');if(bank.alternatives.length>2000||bank.periods.length>20||bank.measures.length>30||bank.pairs.length>50000||bank.specials.length>50000)throw Error('Invalid quiz projection');return bank;}
  function create(bank,{playableIds=null,traits={}}={}){
    const cache=new Map(),pairs=new Map(),forms=new Map(),full=bank.periods.findIndex(p=>p.kind==='full'),years=bank.periods.flatMap((p,i)=>p.kind==='year'?[i]:[]);
    const trackedFamilies=new Set(['individual','coappearance','mixed','duo_club']),exposureIds=bank.alternatives.map(alt=>alt.kind==='student'?[alt.id]:alt.kind==='duo'?alt.members:[]);
    const playable=playableIds?new Set(playableIds):null,playableOnly=playable?bank.alternatives.map(alt=>alt.members.every(id=>playable.has(alt.parent||id))):null;
    const pairKey=(a,b)=>[bank.alternatives[a].parent||bank.alternatives[a].id,bank.alternatives[b].parent||bank.alternatives[b].id].sort().join('|');
    const individuals=new Map(bank.alternatives.flatMap((alt,i)=>alt.kind==='student'&&!alt.theme?[[alt.id,i]]:[])),clubSplits=new Set(bank.pairs.filter(row=>row[3]==='duo_club').map(row=>pairKey(row[0],row[1])));
    const appearance=bank.alternatives.map(alt=>{const t=traits[alt.parent||alt.id];return {hair:(t?.hairColors||[]).map(color=>['orange','yellow_blond'].includes(color)?'blond':color),ears:t?.animalEars===true?(t.animalEarTypes||[]).filter(type=>['cat','fox','wolf_dog'].includes(type)):[]};});
    const shares=(a,b,key)=>appearance[a][key].some(value=>appearance[b][key].includes(value));
    for(const row of bank.pairs){if(!pairs.has(row[3]))pairs.set(row[3],[]);pairs.get(row[3]).push(row);}
    const adultIndex=bank.measures.findIndex(m=>m.id==='adultShare');
    for(const [a,b,x,y] of bank.forms){const av=bank.values[x][full][adultIndex],bv=bank.values[y][full][adultIndex];if(!plausible(av,bv,{id:'adultShare'}))continue;const key=pairKey(a,b);if(!forms.has(key))forms.set(key,[]);forms.get(key).push([x,y,av,bv]);}
    function pool(p,mi,family){const key=[p,mi,family].join(':');if(cache.has(key))return cache.get(key);const m=bank.measures[mi],rows=[];
      for(const [a,b,w,,rating] of pairs.get(family)||[]){if(rating&&rating!==m.rating)continue;const av=bank.values[a]?.[p]?.[mi],bv=bank.values[b]?.[p]?.[mi];if(!plausible(av,bv,m))continue;
        if(playableOnly&&(bank.alternatives[a].members.length>1||bank.alternatives[b].members.length>1)&&(!playableOnly[a]||!playableOnly[b]))continue;
        if(m.id==='perMember'&&bank.alternatives[a].members.length===bank.alternatives[b].members.length)continue;
        if(clubSplits.has(pairKey(a,b))&&obviousSplit(a,b,p,mi))continue;
        if(m.id==='total'&&p===full){const fa=bank.firsts[a],fb=bank.firsts[b];if(fa!=null&&fb!=null&&Math.abs(fa-fb)>=365*86400&&(fa<fb?av>=2*bv:bv>=2*av))continue;}
        rows.push([a,b,w,av,bv,pairKey(a,b)]);
      }
      if(cache.size>=24)cache.delete(cache.keys().next().value);cache.set(key,rows);return rows;
    }
    function obviousSplit(a,b,p,mi){const values=ai=>bank.alternatives[ai].members.map(id=>bank.values[individuals.get(id)]?.[p]?.[mi]),av=values(a),bv=values(b);return av.length===2&&bv.length===2&&av.concat(bv).every(Number.isFinite)&&(Math.min(...av)>Math.max(...bv)||Math.min(...bv)>Math.max(...av));}
    function range(p){const period=bank.periods[p];return period.kind==='full'?[bank.scope.startTimestamp,bank.scope.endTimestamp]:[Math.max(bank.scope.startTimestamp,Date.parse(period.year+'-01-01T00:00:00+09:00')/1000),Math.min(bank.scope.endTimestamp,Date.parse((period.year+1)+'-01-01T00:00:00+09:00')/1000)];}
    function exposureScore(alt,exposure){let sum=0;for(const id of exposureIds[alt])sum+=exposure.get(id)||0;return sum;}
    function choose(rows,family,rng,exposure,weight){
      if(!trackedFamilies.has(family))return {row:weighted(rows,rng,weight)};
      let minimum=Infinity,preferred=[];
      for(const row of rows){const score=exposureScore(row[0],exposure)+exposureScore(row[1],exposure);if(score<minimum){minimum=score;preferred=[row];}else if(score===minimum)preferred.push(row);}
      if(family==='individual'){
        const motifs=[{id:'relationship',rows:preferred,weight:2},{id:'shared_hair',rows:preferred.filter(row=>shares(row[0],row[1],'hair')),weight:1},{id:'shared_ears',rows:preferred.filter(row=>shares(row[0],row[1],'ears')),weight:1}].filter(motif=>motif.rows.length);
        const motif=weighted(motifs,rng);return {row:weighted(motif.rows,rng,weight),basis:motif.id};
      }
      return {row:weighted(preferred,rng,weight)};
    }
    function generate(count,seed){
      if(!COUNTS.includes(count))throw RangeError('Question count must be 10-100 in tens');const rng=random(seed),questions=[],used=new Set(),exposure=new Map();let attempts=0;
      while(questions.length<count&&attempts++<count*100){
        const recipe=weighted(RECIPES,rng),rating=recipe.rating||weighted(RATINGS,rng).id,p=recipe.years&&rng()<.5?years[Math.floor(rng()*years.length)]:full;let q;
        if(recipe.id==='coappearance'){
          const rows=bank.specials.filter(row=>!used.has(pairKey(row[0],row[1])));if(!rows.length)continue;const {row}=choose(rows,'coappearance',rng,exposure,x=>x[4]);q={a:row[0],b:row[1],values:[row[2],row[3]],reference:row[5],family:'coappearance',pairKey:pairKey(row[0],row[1])};
        }else{
          const families=recipe.families.filter(([family])=>family!=='mixed'||p===full&&rating!=='safe'),family=weighted(families,rng,x=>x[1])[0],mi=bank.measures.findIndex(m=>m.id===recipe.metric&&m.rating===rating&&(m.n||null)===(recipe.n||null)),rows=pool(p,mi,family).filter(row=>!used.has(row[5]));if(!rows.length)continue;
          let candidates=rows,seasonalEligible=false,seasonal=false;
          if(recipe.id==='adultShare'){
            // Preserve the original weighted chance of a form-compatible pair,
            // then its 20% form branch. Novelty is evaluated on the actual form.
            const buckets=[{rows:[],weight:0,matched:false},{rows:[],weight:0,matched:true}];
            for(const row of rows){const bucket=buckets[Number(forms.has(row[5]))];bucket.rows.push(row);bucket.weight+=row[2];}
            const bucket=weighted(buckets.filter(b=>b.rows.length),rng);candidates=bucket.rows;seasonalEligible=bucket.matched;
            if(seasonalEligible&&rng()<.2){seasonal=true;candidates=candidates.flatMap(row=>{const variants=forms.get(row[5]);return variants.map(f=>[f[0],f[1],row[2]/variants.length,f[2],f[3],row[5]]);});}
          }
          const {row,basis}=choose(candidates,family,rng,exposure,x=>x[2]);q={a:row[0],b:row[1],values:[row[3],row[4]],family,pairKey:row[5]};if(basis)q.matchupBasis=basis;
          if(seasonalEligible)q.seasonalEligible=true;if(seasonal)q.seasonal=true;
        }
        used.add(q.pairKey);q={...q,recipe:recipe.id,period:p,metric:recipe.metric,rating,n:recipe.n||null,mode:recipe.id==='perMember'?'members':'group',ranges:[range(p),range(p)]};
        if(rng()<.5){[q.a,q.b]=[q.b,q.a];q.values=q.values.slice().reverse();}
        if(trackedFamilies.has(q.family)){const step=q.family==='duo_club'?.25:1;for(const alt of [q.a,q.b])for(const id of exposureIds[alt])exposure.set(id,(exposure.get(id)||0)+step);}
        q.correct=q.values[0]>q.values[1]?0:1;questions.push(q);
      }
      if(questions.length!==count)throw Error('QUIZ_INSUFFICIENT_CANDIDATES');return {seed:seed>>>0,snapshot:bank.snapshot,questions};
    }
    return Object.freeze({generate,cacheSize:()=>cache.size});
  }
  return Object.freeze({COUNTS,RATINGS,RECIPES,random,weighted,plausible,validate,create});
});
