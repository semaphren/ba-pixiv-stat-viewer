/* Classic-wiki Characters directory and profiles. No private database is loaded. */
(function(){
  'use strict';
  const I=window.CharacterI18n,Dates=window.CharacterDates,UI=window.CharacterUI,Timeline=window.CharacterTimeline,DAY=86400,content=document.getElementById('content');
  const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const t=(k,p)=>I.t(k,p),tx=(k,p)=>esc(t(k,p));
  const date=seconds=>new Date((seconds+32400)*1000).toISOString().slice(0,10);
  const stamp=day=>Date.parse(day+'T00:00:00+09:00')/1000;
  const formatTime=seconds=>seconds==null?'—':new Date((seconds+32400)*1000).toISOString().replace('T',' ').slice(0,19);
  const fmt=(v,d=1,minimum=0)=>I.number(v,d,minimum),opt=(value,label,current)=>`<option value="${esc(value)}"${value===current?' selected':''}>${esc(label)}</option>`;
  let directoryFilters;
  let manifest,catalog,site,pages=[],schoolPalette={},searchIndex,worker,workerTasks,workerReady=false,workerFailure=null,starting=false,renderVersion=0,queryVersion=0,seriesVersion=0;
  let pendingProfileOrigin=null;
  let active=null,browse=null,profile=null,result=null,fixed=null,series=null,secondarySeries=null,rankSeries=null,rankSeriesVersion=0,queryTimer,rankings=null,affiliations=null,pairs=null,groups=null,comparisons=null,conditionSearch=null,relations=null,quiz=null,quizNavigation=0,groupDataPromise=null,overview=null,overviewDataPromise=null,overviewInitPromise=null;
  let profileStories=[],profileStoryUI=null,profileStoryHover=null,profileStoryPreview=null;
  const expandedPanels=new Set();
  const seriesHover=new Map();
  let seriesSelected=null,seriesPointer=null,seriesTimeline=null,homeImageBag=null;
  const profileExports={summary:{},series:{}};
  const ratingLines=[{id:'all',key:'lineAll',color:'#17232d',dash:''},{id:'safe',key:'lineSafe',color:'#0072b2',dash:''},{id:'adult',key:'lineAdult',color:'#d55e00',dash:''}];
  const seriesMetrics=[['cumulative','series.cumulative'],['rolling','series.n'],['rollingMean','series.mean'],['share','series.share'],['effectiveShare','series.effective']];
  const movingMetric=metric=>['rolling','rollingMean','share','effectiveShare'].includes(metric);
  const isRankMetric=metric=>metric==='rank'||metric==='rankPercent';
  const plotMetric=secondary=>secondary?profile.secondary:profile.series;
  const metricLabel=metric=>t(metric==='rank'?'series.rank_selected':metric==='rankPercent'?'series.rank_percent':seriesMetrics.find(([id])=>id===metric)?.[1]);
  const name=(c,full=false)=>I.t(`character.${c.id}.${full?'full':'given'}`,{},c.names?.[I.language]?.[full?'full':'given']||c.names?.ko?.[full?'full':'given']||c.id);
  const groupName=(g,kind)=>g?I.t(`${kind}.${g.id}`,{},g.names?.[I.language]||g.names?.ko||g.names?.ja||g.names?.en||g.id||'—'):'—';
  function schoolColor(character){const key=schoolPalette.characterSchools?.[character.id]||character.school?.id||character.clubs?.map(club=>schoolPalette.clubSchools?.[club.id]).find(Boolean),color=schoolPalette.schools?.[key];return /^#[0-9a-f]{6}$/i.test(color||'')?color:null;}
  const entityName=id=>{const e=catalog.entities.find(x=>x.id===id),c=catalog.characters.find(x=>x.id===e?.characterId);return e?.costumeId?I.t('entity_label.'+id,{},name(c)+'('+costumeName(e.id)+')'):c?name(c):id;};
  const schoolOf=c=>window.CharacterAffiliations.schoolOf(c);
  const costumeName=id=>{const e=catalog.entities.find(e=>e.id===id);return I.t('form.'+id,{},I.t('costume.'+id,{},e?.names?.[I.language]||e?.names?.ko||id));};
  const directorySorts=['schoolClub','school','club','name','release','first'];
  function defaultBrowse(){return {...window.CharacterFilters.defaults(),npc:false,separate:false,view:'grid',sort:'schoolClub',desc:false};}
  function defaultSeriesStart(entity){return entity?.first?.date?date(Math.max(catalog.scope.startTimestamp,stamp(entity.first.date)-5*DAY)):catalog.scope.start;}
  function defaultProfile(entity){return {from:catalog.scope.start,to:catalog.scope.end,n:UI.windowDays(),rating:'all',npc:true,variant:'',seriesN:UI.windowDays(),seriesNPC:true,topRating:'all',xfrom:defaultSeriesStart(entity),xto:catalog.scope.end,series:'cumulative',secondary:'rank',releaseDates:true,birthdays:true,costumeDates:true,competitors:true,lineAll:true,lineSafe:false,lineAdult:false,storySelected:'',storyJP:true,storyGlobal:false,storyQuery:'',storyType:'all',storyDesc:false};}
  function readRoute(){const [path,query='']=location.hash.slice(1).split('?'),p=new URLSearchParams(query);return {path:path||'/',p};}
  function serialize(state){const p=new URLSearchParams();for(const [k,v] of Object.entries(state))if(v!==''&&v!=null)p.set(k,typeof v==='boolean'?(v?'1':'0'):v);return p.toString();}
  function saveRoute(path,state){UI.replaceState(history.state,'','#'+path+'?'+serialize(state));}
  function browseURL(){return sessionStorage.getItem('characters.browseURL')||'#/characters';}
  function profileReturn(){const origin=history.state?.profileOrigin||sessionStorage.getItem('characters.originURL');return origin?.startsWith('#/characters')||origin?.startsWith('#/rankings')||origin?.startsWith('#/overview')||origin?.startsWith('#/groups')||origin?.startsWith('#/pairs')||origin?.startsWith('#/search')||origin?.startsWith('#/affiliations')?origin:browseURL();}
  function applyShell(){document.title=t('app.title');document.documentElement.lang=I.language;for(const key of ['home','overview','characters','groups','rankings','pairs','compare','condition_search','affiliations','relations','quiz'])document.getElementById('nav-'+key).textContent=t('nav.'+key);document.getElementById('nav-guide').textContent=t('document.guide.title');const path=readRoute().path,surface=path==='/quiz'?'quiz':path.startsWith('/compare')?'comparisons':path.startsWith('/groups')?'groups':path==='/overview'?'overview':path==='/rankings'?'rankings':path==='/affiliations'?'affiliations':path==='/pairs'?'pairs':path==='/search'?'condition-search':path==='/relations'?'relations':path.startsWith('/character/')?'profile':path==='/characters'?'directory':/^\/(reports|methods|guide)\//.test(path)?'document':'home';content.classList.add('analysis-workspace');content.dataset.surface=surface;document.body.classList.add('analysis-page');for(const [id,on] of [['nav-quiz',path==='/quiz'],['nav-home',path==='/'],['nav-guide',path==='/guide/usage'],['nav-relations',path==='/relations'],['nav-overview',path==='/overview'],['nav-characters',path==='/characters'||path.startsWith('/character/')],['nav-rankings',path==='/rankings'],['nav-pairs',path==='/pairs'],['nav-affiliations',path==='/affiliations'],['nav-condition_search',path==='/search'],['nav-groups',path.startsWith('/groups')],['nav-compare',path.startsWith('/compare')]]){const el=document.getElementById(id);if(on)el.setAttribute('aria-current','page');else el.removeAttribute('aria-current');}document.getElementById('page-navigation').setAttribute('aria-label',t('sidebar.navigation'));document.getElementById('nav-statistics-heading').textContent=t('sidebar.statistics');for(const [section,container] of [['methods','nav-method-pages']]){document.getElementById('nav-'+section+'-heading').textContent=t('sidebar.'+section);document.getElementById(container).innerHTML=pages.filter(page=>page.section===section).map(page=>`<a href="#/${esc(section)}/${esc(page.slug)}" data-document="${esc(page.id)}"${path==='/'+section+'/'+page.slug?' aria-current="page"':''}>${tx(page.titleKey)}</a>`).join('')||`<p class="sidebar-empty">${tx('sidebar.empty')}</p>`;}document.querySelector('.brand').textContent=t('app.title');document.getElementById('language-label').textContent=t('language');document.getElementById('language').value=I.language;for(const language of ['ko','ja','en'])document.querySelector('#language option[value='+language+']').textContent=t('language.'+language);document.getElementById('menu-toggle').setAttribute('aria-label',t('menu.open'));document.getElementById('menu-close').setAttribute('aria-label',t('menu.close'));for(const key of ['title','purpose','rights','independence'])document.getElementById('site-footer-'+key).textContent=t('footer.'+key);}
  function setMenu(open){const sidebar=document.getElementById('sidebar'),trigger=document.getElementById('menu-toggle'),wasOpen=sidebar.classList.contains('is-open');sidebar.classList.toggle('is-open',open);trigger.setAttribute('aria-expanded',String(open));if(open)requestAnimationFrame(()=>sidebar.querySelector('a')?.focus());else if(wasOpen&&sidebar.contains?.(document.activeElement))trigger.focus();}
  function status(key,extra=''){const el=document.getElementById('metric-status');if(el)el.textContent=t(key)+(extra?' '+extra:'');}
  function task(type,payload={}){return workerTasks.run(type,payload);}
  function snapshotPath(name){const hash=manifest.files?.[name]?.sha256;if(!/^[a-f0-9]{64}$/.test(hash||''))throw Error('Invalid data manifest: '+name);return 'data/characters/'+name+'?v='+hash;}
  async function compressedJSON(path){const r=await fetch(path,{cache:'no-cache'});if(!r.ok)throw Error('HTTP '+r.status);let bytes=new Uint8Array(await r.arrayBuffer());if(bytes[0]===31&&bytes[1]===139){if(typeof DecompressionStream==='undefined')throw Error('DECOMPRESSION_UNSUPPORTED');bytes=new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());}return JSON.parse(new TextDecoder().decode(bytes));}
  function persistBrowse(){saveRoute('/characters',browse);sessionStorage.setItem('characters.browseURL',location.hash);}
  function directories(){const route=readRoute(),defaults=defaultBrowse();for(const k of Object.keys(defaults)){const value=route.p.get(k);if(value!=null)defaults[k]=typeof defaults[k]==='boolean'?value==='1':value;}defaults.view='grid';if(defaults.sort==='full')defaults.sort='name';if(!directorySorts.includes(defaults.sort))defaults.sort='schoolClub';browse=defaults;active=null;profile=null;const schools=new Map(),clubs=new Map();for(const c of catalog.characters){const school=schoolOf(c);if(school?.id)schools.set(school.id,school);for(const g of c.clubs)if(g.id)clubs.set(g.id,g);}
    content.innerHTML=`<div class="panel-heading"><h1>${tx('nav.characters')}</h1><p class="panel-description">${tx('directory.description')}</p></div><p class="small">${tx('data.through',{from:catalog.scope.start,to:catalog.scope.end})}</p>
      <fieldset class="directory-controls settings-card"><legend>${tx('compare.filters')}</legend><div class="filters filter-toolbar directory-filters">${directoryFilters.controls('',browse)}
      </div><div class="directory-presentation"><label class="field">${tx('sort.label')} <select id="sort">${directorySorts.map(k=>opt(k,t('sort.'+k),browse.sort)).join('')}</select></label><button id="direction" class="sort-direction">${UI.icon(browse.desc?'sort-desc':'sort-asc')}<span>${tx(browse.desc?'sort.desc':'sort.asc')}</span></button>
      <label class="settings-choice"><input id="show-npc" type="checkbox"${browse.npc?' checked':''}>${tx('npc.show')}</label><label class="settings-choice"><input id="separate-npc" type="checkbox"${browse.separate?' checked':''}${browse.npc?'':' disabled'}>${tx('npc.separate')}</label><button id="reset-filter">${globalThis.CharacterUI.action('filter.reset',tx('filter.reset'))}</button></div></fieldset>
      <div class="filter-chips" id="filter-chips"></div><p class="small" id="directory-count" role="status"></p><div id="directory-results"></div>`;
    directoryFilters.bind(content,'',browse,()=>refreshDirectory());
    document.getElementById('sort').onchange=e=>{browse.sort=e.target.value;refreshDirectory();};
    for(const [id,field] of [['show-npc','npc'],['separate-npc','separate']])document.getElementById(id).onchange=e=>{browse[field]=e.target.checked;document.getElementById('separate-npc').disabled=!browse.npc;refreshDirectory();};
    document.getElementById('direction').onclick=()=>{browse.desc=!browse.desc;document.getElementById('direction').innerHTML=UI.icon(browse.desc?'sort-desc':'sort-asc')+'<span>'+tx(browse.desc?'sort.desc':'sort.asc')+'</span>';refreshDirectory();};
    document.getElementById('reset-filter').onclick=()=>{browse=defaultBrowse();saveRoute('/characters',browse);directories();document.getElementById('search').focus();};refreshDirectory();
  }
  function refreshDirectory(){
    directoryFilters.sync(content,'',browse);
    const collator=new Intl.Collator(I.language,{numeric:true,sensitivity:'base'}),query=browse.q;
    const matches=c=>(browse.npc||c.playable)&&directoryFilters.matches(c,browse);
    const affiliationOrder=window.CharacterAffiliations.create(catalog.characters,{label:groupName,collator,includeNPC:browse.npc});
    const sort=(a,b)=>{if(['school','club','schoolClub'].includes(browse.sort))return affiliationOrder.students(a,b,browse.sort,browse.desc)||collator.compare(name(a),name(b))||collator.compare(a.id,b.id);let x,y;if(browse.sort==='name'||browse.sort==='full'){x=name(a,browse.sort==='full');y=name(b,browse.sort==='full');}else{x=browse.sort==='release'?a.release:a.first?.date;y=browse.sort==='release'?b.release:b.first?.date;if(!x||!y)return x?-1:y?1:collator.compare(a.id,b.id);}return (browse.desc?-1:1)*collator.compare(x,y)||collator.compare(a.id,b.id);};
    const rows=catalog.characters.filter(matches).sort(sort),chips=[];
    chips.push(...directoryFilters.chips(browse));if(browse.npc)chips.push(['npc',t('npc.show')]);if(browse.npc&&browse.separate)chips.push(['separate',t('npc.separate')]);
    document.getElementById('filter-chips').innerHTML=chips.map(([field,label])=>`<span class="filter-chip">${esc(label)}<button data-remove="${field}" aria-label="${tx('filter.remove',{filter:label})}">${UI.icon('close')}</button></span>`).join('');
    for(const button of document.querySelectorAll('[data-remove]'))button.onclick=()=>{const k=button.dataset.remove;browse[k]=typeof browse[k]==='boolean'?false:'';saveRoute('/characters',browse);directories();document.getElementById('search').focus();};
    const block=records=>`<div class="${browse.view==='grid'?'directory-grid':'character-list'}">${records.map(c=>{const disabled=c.enabled===false,tag=disabled?'div':'a',affiliations=`<span class="school-name">${esc(groupName(schoolOf(c),'school'))}</span><span class="club-names">${esc(c.clubs.map(g=>groupName(g,'club')).join(' · ')||'—')}</span>`;return `<${tag} class="${browse.view==='grid'?'character-card':'character-row'}${disabled?' character-disabled':''}" ${browse.view==='grid'&&schoolColor(c)?`style="--student-border:${schoolColor(c)}"`:""} ${disabled?`data-disabled-character="${esc(c.id)}" aria-disabled="true" tabindex="0" title="${tx('character.aggregating')}" aria-label="${esc(name(c))} · ${tx('character.aggregating')}"`:`href="#/character/${encodeURIComponent(c.id)}"`}><img loading="lazy" src="${esc(c.portrait||'')}" alt=""><div class="row-name"><strong>${esc(name(c))}</strong>${browse.view==='list'?'<div class="small">'+esc(name(c,true))+'</div>':''}</div><div class="affiliations">${affiliations}</div>${browse.view==='list'?'<div class="row-date">'+esc((browse.sort==='first'?c.first?.date:c.release)||'—')+'</div>':''}</${tag}>`;}).join('')}</div>`;
    document.getElementById('directory-count').textContent=t('count.found',{count:fmt(rows.length,0)});
    document.getElementById('directory-results').innerHTML=!rows.length?UI.state({kind:'empty',message:t('empty.filtered'),action:t('filter.reset'),id:'directory-reset'}):browse.npc&&browse.separate?`<h2>${tx('section.playable')}</h2>${block(rows.filter(c=>c.playable))}<h2>${tx('section.npc')}</h2>${block(rows.filter(c=>!c.playable))}`:block(rows);
    document.getElementById('directory-reset')?.addEventListener('click',()=>document.getElementById('reset-filter').click());
    persistBrowse();
  }
  function validDay(value,fallback,limits=catalog.scope){if(!/^\d{4}-\d{2}-\d{2}$/.test(value||'')||!Number.isFinite(stamp(value))||date(stamp(value))!==value)return fallback;return value<limits.start?limits.start:value>limits.end?limits.end:value;}
  function readProfile(){const r=readRoute(),entity=catalog.entities.find(e=>e.id===(r.p.get('variant')||active?.id))||catalog.entities.find(e=>e.id===active?.id),defaults=defaultProfile(entity);for(const k of Object.keys(defaults)){const v=r.p.get(k);if(v!=null)defaults[k]=typeof defaults[k]==='boolean'?v==='1':typeof defaults[k]==='number'?Number(v):v;}for(const key of ['from','to','xfrom','xto'])defaults[key]=validDay(defaults[key],defaultProfile(entity)[key],key.startsWith('x')?seriesViewBounds():catalog.scope);defaults.n=defaults.seriesN=UI.windowDays(r.p.get('n')??r.p.get('seriesN'));for(const key of ['rating','topRating'])if(!['all','safe','adult'].includes(defaults[key]))defaults[key]='all';if(defaults.series==='rolling24'){defaults.series='rolling';defaults.n=defaults.seriesN=UI.windowDays(1);}if(!seriesMetrics.some(([id])=>id===defaults.series))defaults.series='cumulative';if(defaults.secondary===defaults.series||!['rank','rankPercent',...seriesMetrics.map(([id])=>id)].includes(defaults.secondary))defaults.secondary='rank';for(const [a,b] of [['from','to'],['xfrom','xto']])if(defaults[a]>defaults[b])[defaults[a],defaults[b]]=[defaults[b],defaults[a]];const origin=stamp(catalog.scope.start),view=Timeline.limit((stamp(defaults.xfrom)-origin)/DAY,(stamp(defaults.xto)-origin)/DAY,seriesLength());defaults.xfrom=date(origin+view.first*DAY);defaults.xto=date(origin+view.last*DAY);return defaults;}
  function topSetMode(secondary=false){return plotMetric(secondary)==='effectiveShare';}
  function usesTopSet(){return topSetMode()||topSetMode(true);}
  function seriesEntity(){return topSetMode()?catalog.entities.find(e=>e.id===(active.id==='kei'?'kei_whole':active.id))||currentEntity():currentEntity();}
  function currentEntity(){return catalog.entities.find(e=>e.id===(profile.variant||active.id))||catalog.entities.find(e=>e.id===active.id);}
  function currentCostume(){return active.costumes.find(c=>c.id===profile.variant);}
  // Analysis subsets may inherit a release date without representing an official costume.
  function releasedCostumes(){return active.costumes.filter(c=>c.release&&!['form','comparison_subset'].includes(c.kind)&&c.id!=='shun_swimsuit_kid');}
  function sortedCostumes(records=active.costumes){const start=c=>c.release||c.upper?.date||catalog.entities.find(e=>e.id===(c.id||active.id))?.first?.date;return records.slice().sort((a,b)=>{const x=start(a),y=start(b);return x&&y?x.localeCompare(y)||costumeName(a.id).localeCompare(costumeName(b.id),I.language)||a.id.localeCompare(b.id):x?-1:y?1:a.id.localeCompare(b.id);});}
  function seasonalOptions(){
    const kei=active.id==='kei',order=kei?['','kei_past','kei_whole']:active.id==='shun'?['shun_kid','shun_swimsuit','shun_swimsuit_kid','shun_no_kid','shun_swimsuit_no_kid']:active.id==='rumi'?['rumi_kid','rumi_no_kid']:active.id==='kisaki'?['kisaki_swimsuit','kisaki_kiki','kisaki_kiki_swimsuit']:null;
    const choices=kei?[{id:''},...sortedCostumes()]:sortedCostumes();
    if(order){const priority=id=>{const index=order.indexOf(id);return index<0?order.length:index;};choices.sort((a,b)=>priority(a.id)-priority(b.id));}
    return (kei?'':opt('',t('costume.all'),profile.variant))+choices.map(c=>opt(c.id,c.id?costumeName(c.id):t('form.current'),profile.variant)).join('');
  }
  function external(url,text){return url?`<a href="${esc(url)}" target="_blank" rel="noopener noreferrer">${esc(text)}</a>`:esc(text||'—');}
  function fact(label,value){return `<div class="fact"><dt>${tx(label)}</dt><dd>${value}</dd></div>`;}
  function visibleTags(entity){const labels=new Map();for(const raw of entity.tags||[]){const normalized=String(raw).normalize('NFKC').trim();if(['/', '∕', '⁄'].some(separator=>normalized.includes(separator)))continue;const label=normalized.replace(/^#+\s*/,''),key=label.toLocaleLowerCase();if(!label)continue;const existing=labels.get(key),unprefixed=!normalized.startsWith('#');if(!existing||(unprefixed&&!existing.unprefixed))labels.set(key,{label,unprefixed});}return [...labels.values()].map(entry=>entry.label);}
  function homeScreen(){
    active=null;profile=null;
    if(!homeImageBag){let storage=null;try{storage=sessionStorage;}catch(_){}homeImageBag=window.CharacterHome.createBag(site.memorials,{storage});}
    const image=Object.hasOwn(history.state||{},'homeImage')?history.state.homeImage:homeImageBag.current,updated=site.updated?`<time datetime="${esc(site.updated)}">${esc(site.updated)}</time>`:'—';
    content.innerHTML=`<section class="home-page">
      <div class="panel-heading"><h1>${tx('app.title')}</h1></div>
      <figure class="home-hero"><div class="home-image-frame"><img id="home-image" src="${esc(image?'assets/memorial/'+image:site.hero.src)}" width="1280" height="720" fetchpriority="high" alt="${tx(image?'home.memorial_alt':'home.hero_alt')}"></div><div class="home-image-actions"><button type="button" id="home-random-image"${homeImageBag.length?'':' disabled'}>${tx('home.random_image')}</button></div></figure>
      <div class="home-invitation"><h2 class="home-tagline">${tx('home.tagline')}</h2></div>
      <div class="home-details">
        <section><h2>${tx('home.site_info')}</h2><dl class="home-info"><div><dt>${tx('home.contact')}</dt><dd><a href="mailto:${esc(site.contact)}">${esc(site.contact)}</a></dd></div><div><dt>${tx('home.data_scope')}</dt><dd>${esc(catalog.scope.start)} ~ ${esc(catalog.scope.end)}</dd></div></dl></section>
        <section><h2>${tx('home.updates')}</h2><div class="home-updates">${site.updates.length?site.updates.map(update=>`<div><time datetime="${esc(update.date)}">${esc(update.date)}</time><ul>${update.entries.map(key=>`<li>${tx(key)}</li>`).join('')}</ul></div>`).join(''):`<p>${tx('home.updates_empty')}</p>`}</div><dl class="home-info home-update-date"><div><dt>${tx('home.updated')}</dt><dd>${updated}</dd></div></dl></section>
      </div></section>`;
    document.getElementById('home-random-image').onclick=()=>{const next=homeImageBag.next(),img=document.getElementById('home-image');UI.replaceState({...history.state,homeImage:next},'',location.href);img.setAttribute('src',next?'assets/memorial/'+next:site.hero.src);img.setAttribute('alt',t(next?'home.memorial_alt':'home.hero_alt'));};
  }
  function documentScreen(page,retried=false,restoreFocus=false){
    active=null;profile=null;
    if(!page&&!retried){
      const version=renderVersion,path=readRoute().path;content.innerHTML=UI.state({kind:'loading',message:t('loading')});
      fetch('content/pages.json',{cache:'no-cache'}).then(response=>{if(!response.ok)throw Error('HTTP '+response.status);return response.json();}).then(index=>{
        if(version!==renderVersion)return;if(!Array.isArray(index))throw Error('Invalid document index');pages=index;applyShell();documentScreen(pages.find(entry=>path==='/'+entry.section+'/'+entry.slug),true,restoreFocus);
      }).catch(error=>{if(version!==renderVersion)return;UI.failure(content,{I,message:'document.error',error,retry:()=>documentScreen(null,false,true),id:'document-retry'});});
      return;
    }
    if(!page){content.innerHTML=`<div class="panel-heading"><h1>${tx('document.not_found')}</h1></div>`;return;}
    const version=renderVersion;
    content.innerHTML=`<section class="document-page"><div class="panel-heading"><h1>${tx(page.titleKey)}</h1><p class="panel-description">${tx(page.descriptionKey)}</p></div><article class="document-body" id="document-body" lang="${esc(I.language)}" aria-busy="true">${UI.state({kind:'loading',message:t('loading')})}</article></section>`;
    if(restoreFocus){const heading=content.querySelector('h1');heading.setAttribute('tabindex','-1');heading.focus();}
    window.CharacterDocuments.load(page,I.language).then(html=>{if(version!==renderVersion)return;const body=document.getElementById('document-body');body.innerHTML=html===null?UI.state({kind:'unavailable',message:t('document.translation_pending')}):html||UI.state({kind:'empty',message:t('document.empty')});body.setAttribute('aria-busy','false');}).catch(error=>{if(version!==renderVersion)return;const body=document.getElementById('document-body');UI.failure(body,{I,message:'document.error',error,retry:()=>documentScreen(page,false,true),id:'document-retry'});body.setAttribute('aria-busy','false');});
  }
  function panelOpen(id){return expandedPanels.has(id)?' open':'';}
  function bindPanels(){for(const panel of document.querySelectorAll('[data-panel]'))panel.ontoggle=()=>{if(panel.open)expandedPanels.add(panel.dataset.panel);else expandedPanels.delete(panel.dataset.panel);};}
  function syncGroupEntryPolicy(){for(const link of content.querySelectorAll('.identity-facts a[href^="#/groups/profile?"]')){const params=new URLSearchParams(link.getAttribute('href').split('?')[1]);params.set('npc',profile.npc?'1':'0');link.setAttribute('href','#/groups/profile?'+params);}}
  function profileScreen(character){
    disposeProfileStories();seriesTimeline?.dispose();seriesTimeline=null;++queryVersion;++seriesVersion;++rankSeriesVersion;seriesHover.clear();seriesSelected=null;seriesPointer=null;rankSeries=null;series=null;result=null;active=character;profile=readProfile();
    if(!active.costumes.some(c=>c.id===profile.variant))profile.variant='';
    const costume=currentCostume(),entity=currentEntity(),first=entity.first,memorial=costume?.memorial||(!costume?active.memorial:null),portrait=costume?.portrait||active.portrait,profileImage=costume?.profile||active.profile||portrait,tags=visibleTags(entity),appearance=costume?costume.upper:active.upper;
    const firstDisplay=first?(first.rating===0?external('https://www.pixiv.net/artworks/'+first.postId,first.date):esc(first.date)+` <span class="adult-warning">${tx(first.rating===1||first.rating===2?'first.adult_no_link':'first.unverified_no_link')}</span>`):'—';
    content.innerHTML=`${UI.returnLink({id:'back-directory',href:profileReturn(),label:t(profileReturn().startsWith('#/pairs')?'back.pairs':profileReturn().startsWith('#/groups')?'groups.back':(profileReturn().startsWith('#/rankings')||profileReturn().startsWith('#/affiliations'))?'back.rankings':profileReturn().startsWith('#/overview')?'back.overview':'back.directory')})}
      <div class="profile-heading"><div class="panel-heading"><h1>${esc(name(active,true))}</h1><p class="panel-description">${tx('profile.description')}</p></div><div class="toolbar">
      ${active.costumes.length?`<label>${tx('costume.label')} <select id="costume">${seasonalOptions()}</select></label>`:''}
      <button id="share-link">${globalThis.CharacterUI.action('actions.share',tx('actions.share'))}</button><button id="reset-profile">${globalThis.CharacterUI.action('actions.reset',tx('actions.reset'))}</button></div></div>
      <div class="profile-overview${memorial?'':' no-memorial'}">
        ${memorial?`<section class="memorial-panel"><img class="profile-memorial" src="${esc(memorial)}" alt="${esc(name(active))}" fetchpriority="high"></section>`:''}
        <section class="identity-panel"><div class="profile-identity-top${profileImage?'':' no-profile'}">
          ${profileImage?`<div class="profile-image-frame"><img class="profile-image" src="${esc(profileImage)}" alt="${esc(name(active))}"></div>`:''}
          <dl class="identity-facts">${fact('school.label',active.school?.id?`<a href="#/groups/profile?g=${encodeURIComponent('school:'+active.school.id)}&amp;npc=${profile.npc?'1':'0'}">${esc(groupName(active.school,'school'))}</a>`:'—')}${fact('club.label',active.clubs.map(c=>`<a href="#/groups/profile?g=${encodeURIComponent('club:'+c.id)}&amp;npc=${profile.npc?'1':'0'}">${esc(groupName(c,'club'))}</a>`).join(' · ')||'—')}${fact('school.year',active.yearInferred?tx('facts.inferred',{value:active.year}):esc(active.year??'—'))}${fact('birthday',esc(active.birthday||'—'))}${fact('height',active.height==null?'—':tx('units.cm',{value:active.height}))}${fact('release',esc((costume?costume.release:active.release)||'—'))}</dl>
        </div>
        <details class="secondary-panel" data-panel="sources"${panelOpen('sources')}><summary>${tx('identity.sources')}</summary><dl class="identity-facts source-facts">${fact('appearance.upper',appearance?external(appearance.url,appearance.date):'—')}${fact('first.pixiv',firstDisplay)}</dl></details>
        <div class="fixed-summary"><div class="fixed-heading"><h2>${tx('fixed.title')}</h2><p class="small" id="fixed-period">${tx('fixed.period',{from:catalog.scope.start,to:catalog.scope.end})} · ${tx('fixed.population')}</p></div><div class="fixed-stats" id="fixed-stats">${tx('loading')}</div></div>
        <details class="secondary-panel" data-panel="tags"${panelOpen('tags')}><summary>${tx('related.tags')}</summary><div class="tags">${tags.length?tags.map(tag=>`<span>${esc(tag.startsWith('#')?tag:'#'+tag)}</span>`).join(''):tx('empty.tags')}</div></details>
        </section>
      </div>
      ${costume?`<p class="notice small">${tx('costume.tagged')} ${active.id==='kei'?'':tx('warning.tagged')+' '}${tx('comp.note')}</p>`:''}
      <section class="profile-section" id="summary-section" aria-labelledby="summary-heading">
      <div class="section-heading"><h2 id="summary-heading">${tx('summary.title')}</h2><div class="section-export-actions"><button id="metrics-csv" disabled>${globalThis.CharacterUI.action('actions.csv',tx('actions.csv'))}</button><button id="metrics-png" disabled>${globalThis.CharacterUI.action('actions.png',tx('actions.png'))}</button></div></div>
      <fieldset class="context settings-card" id="summary-settings"><legend>${tx('groups.count_settings')}</legend><div class="settings-row"><div class="context-fields settings-primary">
      ${Dates.field('date-from',t('rank.range_from'),profile.from,I)}${Dates.field('date-to',t('rank.range_to'),profile.to,I)}
      <label class="field window-length is-active">${tx('n.label')}<input id="window-days" type="number" min="1" max="365" step="1" value="${profile.n}"></label></div>
      <div class="context-fields settings-secondary"><label class="field settings-age">${tx('rating.label')}<select id="rating">${['all','safe','adult'].map(k=>opt(k,t('rating.'+k),profile.rating)).join('')}</select></label><label class="settings-choice settings-population"><input id="ranking-npc" type="checkbox"${profile.npc?' checked':''}>${tx('npc.include')}</label></div></div><p class="settings-hint">${tx('settings.summary_scope')}</p></fieldset>
      <p class="small" id="cohort-note"></p>
      <p class="ui-scope" id="summary-scope"></p><div id="metric-status" class="status" role="status"></div><div class="metric-grid" id="metric-grid"></div>
      ${entity.corrected?`<p class="notice small">${tx('warning.correction')}</p>`:''}
      </section>
      <section class="profile-section" id="series-section" aria-labelledby="series-heading">
      <div class="section-heading"><h2 id="series-heading">${tx('series.title')}</h2><div class="section-export-actions"><button id="series-csv" disabled>${globalThis.CharacterUI.action('actions.csv',tx('actions.csv'))}</button><button id="series-png" disabled>${globalThis.CharacterUI.action('actions.png',tx('actions.png'))}</button></div></div><p id="series-export-status" class="small" role="status"></p>
      <fieldset class="context settings-card series-context" id="series-settings"><legend>${tx('series.display_settings')}</legend><div class="settings-row"><div class="context-fields settings-primary">
      <label class="field setting-metric">${tx('series.primary')} <select id="series-type">${seriesMetrics.map(([v,key])=>opt(v,t(key),profile.series)).join('')}</select></label>
      <label class="field setting-metric">${tx('series.secondary')}<select id="series-secondary-type"></select></label>
      <label class="field window-length">${tx('n.label')}<input id="series-window-days" type="number" min="1" max="365" step="1" value="${profile.seriesN}"></label></div>
      <div class="context-fields settings-secondary"><div class="field settings-age" id="series-rating-field"><span id="series-rating-label">${tx('rating.label')} <small>${tx('settings.multiple')}</small></span><div class="settings-options" role="group" aria-labelledby="series-rating-label">${ratingLines.map(line=>`<label class="settings-choice series-rating-toggle"><input id="series-${line.id}" type="checkbox"${profile[line.key]?' checked':''}><span class="legend-line ${line.id}" style="border-color:${line.color}"></span>${tx('rating.'+line.id)}</label>`).join('')}</div></div><label class="field settings-age" id="series-top-rating-field" hidden><span id="series-top-rating-label">${tx('rating.label')}</span><select id="series-top-rating">${['all','safe','adult'].map(rating=>opt(rating,t('rating.'+rating),profile.topRating)).join('')}</select></label><label class="settings-choice settings-population"><input id="series-rank-npc" type="checkbox"${profile.seriesNPC?' checked':''}>${tx('npc.include')}</label></div></div>
      <div class="settings-extra series-view-controls">${Dates.field('date-xfrom',t('series.range_from'),profile.xfrom,I)}${Dates.field('date-xto',t('series.range_to'),profile.xto,I)}
      <div class="series-reference-fields"><span class="settings-label">${tx('settings.markers')}</span><div class="series-legend series-toggle-row settings-options" role="group" aria-label="${tx('settings.markers')}"><label class="settings-choice"><input id="mark-release" type="checkbox"${profile.releaseDates?' checked':''}${active.release?'':' disabled'}><span class="legend-line date-reference" aria-hidden="true"></span>${tx('markers.release')}</label><label class="settings-choice"><input id="mark-birthdays" type="checkbox"${profile.birthdays?' checked':''}${active.birthday?'':' disabled'}><span class="legend-line date-reference" aria-hidden="true"></span>${tx('markers.birthday')}</label><label class="settings-choice"><input id="mark-costumes" type="checkbox"${profile.costumeDates?' checked':''}${releasedCostumes().length?'':' disabled'}><span class="legend-line date-reference" aria-hidden="true"></span>${tx('markers.costume')}</label><label class="settings-choice"><input id="mark-competitors" type="checkbox"${profile.competitors?' checked':''}><span class="legend-line competitors" aria-hidden="true"></span>${tx('series.competitors')}</label></div></div>
      <div class="chart-navigation-fields"><span class="settings-label" id="series-navigation-label">${tx('chart.navigation')}</span><div class="series-zoom chart-zoom" role="group" aria-labelledby="series-navigation-label"><button id="chart-zoom-in">${globalThis.CharacterUI.action('rank.zoom_in',tx('rank.zoom_in'))}</button><button id="chart-zoom-out">${globalThis.CharacterUI.action('rank.zoom_out',tx('rank.zoom_out'))}</button><button id="chart-reset">${globalThis.CharacterUI.action('chart.reset_range',tx('chart.reset_range'))}</button><button id="chart-size-reset">${globalThis.CharacterUI.action('chart.reset_size',tx('chart.reset_size'))}</button>${globalThis.CharacterUI.zoomLockButton('chart-zoom-lock',I,'series-plots')}</div></div></div><p class="settings-hint" id="series-settings-scope">${tx('settings.series_scope')}</p></fieldset>
      <div id="series-timeline-frame" class="timeline-frame"><div class="series-plots" id="series-plots"><p class="series-metric-description" id="series-description"></p><div id="series-chart"></div><p class="series-metric-description" id="series-secondary-description"></p><div id="series-rank-chart"></div></div>${Timeline.grip(I)}</div>
      <p id="series-readout" class="chart-inspection series-readout" role="status" aria-live="off"></p>
      <div class="profile-story-selection" id="profile-story-selection">${UI.state({kind:'loading',message:t('loading.label')})}</div>
      </section>`;
    const costumeSelect=document.getElementById('costume');if(costumeSelect)costumeSelect.onchange=e=>{profile.variant=e.target.value;saveProfile();profileScreen(active);};
    document.getElementById('share-link').onclick=async()=>{saveProfile();try{await navigator.clipboard.writeText(location.href);status('copied');}catch(_){status('share.fallback',location.href);}};
    document.getElementById('reset-profile').onclick=()=>{profile=defaultProfile(catalog.entities.find(e=>e.id===active.id));saveProfile();profileScreen(active);};
    document.getElementById('window-days').onchange=e=>setProfileWindow(e.target.value);
    document.getElementById('rating').onchange=e=>{profile.rating=e.target.value;saveProfile();query();};
    document.getElementById('ranking-npc').onchange=e=>{profile.npc=e.target.checked;saveProfile();syncGroupEntryPolicy();query();};
    document.getElementById('series-window-days').onchange=e=>setProfileWindow(e.target.value);
    document.getElementById('series-type').onchange=e=>{const hadTop=usesTopSet();profile.series=e.target.value;if(profile.secondary===profile.series)profile.secondary='rank';saveProfile();updateSeriesLabels();if(hadTop||usesTopSet()||!series)loadSeries();else {secondarySeries=series;loadRankSeries();drawSeries();}};
    document.getElementById('series-secondary-type').onchange=e=>{cancelProfilePNG('series');const hadTop=usesTopSet(),hadRank=isRankMetric(profile.secondary);profile.secondary=e.target.value;saveProfile();updateSeriesLabels();if(hadRank&&isRankMetric(profile.secondary)&&rankSeries){drawSeries();return;}if(hadTop||usesTopSet()||!series)loadSeries();else {++rankSeriesVersion;rankSeries=null;secondarySeries=series;loadRankSeries();drawSeries();}};
    document.getElementById('series-rank-npc').onchange=e=>{profile.seriesNPC=e.target.checked;saveProfile();if(usesTopSet())loadSeries();else loadRankSeries();};
    document.getElementById('series-top-rating').onchange=e=>{profile.topRating=e.target.value;saveProfile();loadSeries();};
    for(const line of ratingLines)document.getElementById('series-'+line.id).onchange=e=>{profile[line.key]=e.target.checked;saveProfile();drawSeries();};
    for(const [id,key] of [['mark-release','releaseDates'],['mark-birthdays','birthdays'],['mark-costumes','costumeDates'],['mark-competitors','competitors']])document.getElementById(id).onchange=e=>{profile[key]=e.target.checked;saveProfile();drawSeries();};
    document.getElementById('chart-zoom-in').onclick=()=>zoomSeries(.5);
    document.getElementById('chart-zoom-out').onclick=()=>zoomSeries(2);
    document.getElementById('chart-size-reset').onclick=()=>seriesTimeline.resetSize();
    document.getElementById('chart-reset').onclick=()=>{profile.xfrom=defaultSeriesStart(seriesEntity());profile.xto=catalog.scope.end;saveProfile();syncDateButtons();drawSeries();};
    for(const field of ['from','to','xfrom','xto'])Dates.bind(content,'date-'+field,{getValue:()=>profile[field],bounds:()=>({min:field.startsWith('x')?seriesViewBounds().start:catalog.scope.start,max:field.startsWith('x')?seriesViewBounds().end:catalog.scope.end}),onChange:value=>setProfileDate(field,value),onCalendar:()=>openCalendar(field)});
    bindSeriesPan();
    document.getElementById('metrics-csv').onclick=exportMetrics;document.getElementById('series-csv').onclick=exportSeries;document.getElementById('metrics-png').onclick=()=>exportProfilePNG('summary');document.getElementById('series-png').onclick=()=>exportProfilePNG('series');
    bindPanels();updateSeriesLabels();saveProfile();renderFixed();renderMetrics();for(const id of ['series-chart','series-rank-chart'])UI.busy(document.getElementById(id),{message:t('loading.label'),minHeight:246});loadProfileStories();if(workerReady){loadSeries();query();}
  }
  function disposeProfileStories(){profileStoryUI?.dispose();profileStoryHover?.dispose();profileStoryUI=null;profileStoryHover=null;profileStoryPreview=null;profileStories=[];}
  function profileStoryState(){return {selected:new Set((profile?.storySelected||'').split(',').filter(Boolean)),jp:profile?.storyJP!==false,global:!!profile?.storyGlobal,q:profile?.storyQuery||'',type:profile?.storyType||'all',desc:!!profile?.storyDesc};}
  function profileStoryMarkers(preview=true){if(!profile||!window.CharacterStories)return [];const state=profileStoryState();if(preview&&profileStoryPreview)state.selected.add(profileStoryPreview);return window.CharacterStories.group(profileStories,state,I).map(marker=>({...marker,preview:preview&&marker.ids.includes(profileStoryPreview)}));}
  function previewProfileStory(story){
    const id=story?String(story.id):null;if(profileStoryPreview===id)return;profileStoryPreview=id;profileStoryHover?.clear();drawSeries();
  }
  async function loadProfileStories(){
    const owner=profile,character=active,version=renderVersion;
    try{
      const metadata=await loadOverviewData(false);
      if(owner!==profile||character!==active||version!==renderVersion||readRoute().path!=='/character/'+encodeURIComponent(character.id))return;
      const allowed=new Set(metadata.characterStories?.[character.id]||[]);
      profileStories=metadata.stories.filter(story=>allowed.has(story.id));
      const validIds=new Set(profileStories.map(story=>story.id));
      profile.storySelected=[...profileStoryState().selected].filter(id=>validIds.has(id)).join(',');
      saveProfile();
      profileStoryUI=window.CharacterStories.create({container:document.getElementById('profile-story-selection'),stories:profileStories,characters:catalog.characters,characterStories:metadata.characterStories,I18n:I,prefix:'profile-stories',noteKey:'series.story_note',state:profileStoryState(),onPreview:previewProfileStory,onChange:next=>{
        if(owner!==profile)return;
        profile.storySelected=[...next.selected].join(',');profile.storyJP=next.jp;profile.storyGlobal=next.global;profile.storyQuery=next.q;profile.storyType=next.type;profile.storyDesc=next.desc;saveProfile();drawSeries();
      }});
      profileStoryHover=window.CharacterStories.createHover({container:document.getElementById('series-plots'),I18n:I,getMarkers:()=>document.getElementById('series-plots')?.classList.contains('is-panning')?[]:window.CharacterStories.group(profileStories,profileStoryState(),I)});
      drawSeries();
    }catch(error){if(owner===profile&&version===renderVersion){document.getElementById('profile-story-selection').innerHTML='<p class="small" role="status">'+tx('error.load')+'</p>';console.error(error);}}
  }
  function syncDateButtons(){for(const field of ['from','to','xfrom','xto']){const input=document.getElementById('date-'+field);if(input)input.value=Dates.format(profile[field]);}}
  function setProfileDate(field,value){profile[field]=value;for(const [a,b] of [['from','to'],['xfrom','xto']])if(profile[a]>profile[b])profile[field===a?b:a]=value;saveProfile();syncDateButtons();if(field.startsWith('x'))setSeriesView(seriesView());else query();}
  function seriesView(){const origin=stamp(catalog.scope.start);return {first:Math.round((stamp(profile.xfrom)-origin)/DAY),last:Math.round((stamp(profile.xto)-origin)/DAY)};}
  function seriesLength(){return Math.round((stamp(catalog.scope.end)-stamp(catalog.scope.start))/DAY)+1;}
  function seriesViewBounds(){const limits=Timeline.bounds(seriesLength()),origin=stamp(catalog.scope.start);return {start:date(origin+limits.first*DAY),end:date(origin+limits.last*DAY)};}
  function setSeriesView(next){const view=Timeline.limit(next.first,next.last,seriesLength()),origin=stamp(catalog.scope.start);profile.xfrom=date(origin+view.first*DAY);profile.xto=date(origin+view.last*DAY);saveProfile();syncDateButtons();drawSeries();}
  function zoomSeries(factor){setSeriesView(Timeline.zoom(seriesView(),factor,.5,seriesLength()));}
  function updateSeriesZoom(){const span=seriesView().last-seriesView().first+1,zoomIn=document.getElementById('chart-zoom-in'),zoomOut=document.getElementById('chart-zoom-out');if(zoomIn)zoomIn.disabled=span<=1;if(zoomOut)zoomOut.disabled=span>=seriesLength()*Timeline.MAX_SPAN;}
  function bindSeriesPan(){const owner=profile,panel=document.getElementById('series-plots');seriesTimeline=Timeline.create({zoomLock:UI.bindZoomLock(document.getElementById('chart-zoom-lock'),{I,container:panel}),frame:document.getElementById('series-timeline-frame'),container:panel,getView:seriesView,getLength:seriesLength,onRange:next=>{if(profile===owner)setSeriesView(next);},onResize:()=>{if(profile===owner)drawSeries();},onSelect:event=>{const target=event.target.closest('#series-rank-chart')?'series-rank-chart':'series-chart',at=seriesHover.get(target)?.pick(event);if(at&&!at.noData){seriesSelected={at:at.sample,sample:at.sample};seriesPointer=null;document.getElementById('series-readout').setAttribute('aria-live','polite');updateSeriesInspection();}},onEnd:updateSeriesInspection});}
  function seriesContext(){return {from:catalog.scope.startTimestamp,to:catalog.scope.endTimestamp,nDays:profile.seriesN};}

  function setProfileWindow(value){profile.n=profile.seriesN=UI.windowDays(value);for(const id of ['window-days','series-window-days'])document.getElementById(id).value=profile.n;saveProfile();query();updateSeriesLabels();loadSeries();}
  function saveProfile(){profile.n=profile.seriesN=UI.windowDays();saveRoute('/character/'+encodeURIComponent(active.id),profile);syncRankingTitleLinks();}
  function context(){let from=stamp(profile.from),to=stamp(profile.to)+DAY;if(from>=to){[profile.from,profile.to]=[profile.to,profile.from];from=stamp(profile.from);to=stamp(profile.to)+DAY;}return {from,to,nDays:profile.n,rating:profile.rating};}
  function pendingMetrics(){document.getElementById('cohort-note').textContent='';document.getElementById('summary-scope').innerHTML=UI.scope(t('scope.selected'),[profile.from+' — '+profile.to,t('rating.'+profile.rating),t(profile.npc?'npc.include':'section.playable')]);for(const [i,card] of [...document.querySelectorAll('#metric-grid .metric-card')].entries())UI.busy(card,{message:t('loading.label'),minHeight:0,announce:i===0});document.getElementById('metric-grid').setAttribute('aria-busy','true');}
  async function query(){if(!active||!workerReady)return;cancelProfilePNG('summary');syncProfileExports();const version=++queryVersion,id=currentEntity().id;result=null;syncProfileExports();document.getElementById('metric-status').innerHTML='';pendingMetrics();try{const data=await task('query',{entity:id,context:context(),includeNPC:profile.npc});if(version!==queryVersion||currentEntity()?.id!==id)return;result=data;renderMetrics();status('status.ready');loadCoappearance(version,id);}catch(error){if(version===queryVersion){renderMetrics();for(const card of document.querySelectorAll('#metric-grid .metric-card'))UI.ready(card);document.getElementById('metric-grid').removeAttribute('aria-busy');UI.failure(document.getElementById('metric-status'),{I,error,retry:query,id:'summary-retry'});}}}
  async function loadCoappearance(version,id){
    const snapshot=result;if(!snapshot)return;
    cancelProfilePNG('summary');snapshot.coappearance=null;snapshot.coappearanceFailed=false;renderCoappearance();syncProfileExports();
    try{const rows=await task('coappearance',{entity:id,context:context(),includeNPC:profile.npc});if(version!==queryVersion||result!==snapshot||currentEntity()?.id!==id)return;snapshot.coappearance=rows;renderCoappearance();syncProfileExports();}
    catch(error){if(version!==queryVersion||result!==snapshot||currentEntity()?.id!==id)return;snapshot.coappearanceFailed=true;UI.failure(document.getElementById('coappearance-content'),{I,error,retry:()=>loadCoappearance(version,id),id:'coappearance-retry'});syncProfileExports();}
  }
  function coappearanceStudents(){return (result?.coappearance?.rows||[]).map(row=>{const c=catalog.characters.find(c=>c.id===row.id);return {...row,label:name(c),image:c.portrait};});}
  function sizeCoappearance(){for(const image of document.querySelectorAll('.coappearance-student img'))image.sizes=Math.ceil(image.getBoundingClientRect().width||126)+'px';}
  function renderCoappearance(){
    const host=document.getElementById('coappearance-content');if(!host)return;
    const data=result?.coappearance;
    if(!data){host.innerHTML=UI.state({kind:'loading',message:t('loading.label')});return;}
    if(!data.rows.length){host.innerHTML=UI.state({kind:'empty',message:t(data.total>0?'coappearance.empty':'coappearance.no_posts')});return;}
    host.innerHTML=`<ol class="coappearance-students" style="--coappearance-count:${data.rows.length}">${coappearanceStudents().map(row=>`<li><a class="coappearance-student" href="#/character/${encodeURIComponent(row.id)}${row.entity!==row.id?'?variant='+encodeURIComponent(row.entity):''}"><img ${UI.portraitAttributes(row.image,210)} width="252" height="204" alt="" loading="lazy"><span class="coappearance-name">#${row.rank} ${esc(row.label)}</span><strong>${esc(fmt(row.percent,1))}%${row.estimated?'<span title="'+tx('pairs.estimate')+'">*</span>':''}</strong></a></li>`).join('')}</ol><p class="coappearance-basis">${tx('coappearance.basis',{total:fmt(data.total,0)})}</p>`;
    sizeCoappearance();
  }
  function rank(value,values){if(value==null)return null;return 1+values.filter(x=>x!=null&&x>value+1e-8).length;}
  function renderFixed(){
    if(!active)return;
    if(!fixed){const host=document.getElementById('fixed-stats');host.innerHTML=['total','mean'].map(key=>`<div class="fixed-stat"><span>${tx('metric.'+key)}</span><div class="metric-reading"><strong>—</strong><span class="rank">—</span></div></div>`).join('');for(const [i,card] of [...host.querySelectorAll('.fixed-stat')].entries())UI.busy(card,{message:t('loading.label'),minHeight:80,announce:i===0});return;}
    const entity=currentEntity(),ids=catalog.characters.filter(c=>c.enabled!==false).map(c=>c.id);if(entity.costumeId)ids.push(entity.id);
    const record=fixed[entity.id];if(!record)return;
    document.getElementById('fixed-period').innerHTML=tx('fixed.period',{from:catalog.scope.start,to:date((entity.observationEnd||catalog.scope.endTimestamp)-1)})+' · '+tx('fixed.population')+' · '+tx('metric.mean.threshold');
    document.getElementById('fixed-stats').innerHTML=['total','mean'].map(key=>{const raw=r=>key==='total'?(r?.rawTotal??r?.total):r?.mean,values=ids.map(id=>raw(fixed[id])).filter(x=>x!=null),r=rank(raw(record),values);return `<div class="fixed-stat"><span>${tx('metric.'+key)}${key==='mean'?' <span class="fixed-coverage">('+tx('coverage.compact',{days:record.days})+')</span>':''}</span><div class="metric-reading"><strong>${esc(fmt(record[key],key==='total'?0:1,key==='mean'?1:0))}</strong><span class="rank">${r?tx('rank.format',{rank:r,total:values.length}):'—'}</span></div></div>`;}).join('');
  }
  function metricKeys(){return ['total','mean','peak','leaderTime','leaderShare','first','share','peakMultiplier','effectivePresence','effectiveContribution','uniformity','adultShare'];}
  function rankingURL(key){return '#/rankings?'+new URLSearchParams({metric:key,from:profile.from,to:profile.to,n:String(profile.n),rating:profile.rating,npc:profile.npc?'1':'0',comparisons:currentEntity().id!==active.id?'1':'0',view:'grid',highlight:currentEntity().id}).toString();}
  function syncRankingTitleLinks(){for(const link of document.querySelectorAll('[data-ranking-title]'))link.setAttribute('href',rankingURL(link.dataset.rankingTitle));}
  function effectiveMetric(key){return ['effectivePresence','effectiveContribution'].includes(key);}
  function metricIdentity(key){return effectiveMetric(key)?active.id:result.selected.id;}
  function metricRows(key){return effectiveMetric(key)?(result.presenceRows||result.rows):result.rows;}
  function metricMember(key,peers){return effectiveMetric(key)?peers.length>0&&result.selected[key]?.eligible:peers.some(row=>row.id===metricIdentity(key));}
  function metricValue(metric,key){if(metric?.value==null)return '—';if(key==='leaderTime')return CharacterUI.duration(metric.raw??metric.value,I);return fmt(metric.value,['total','peak','first'].includes(key)?0:key==='uniformity'?2:1,key==='mean'?1:0)+(key==='peakMultiplier'?t('units.multiplier'):['share','adultShare','effectivePresence','effectiveContribution','leaderShare'].includes(key)?'%':'');}
  function metricUnavailable(key){if(['peakMultiplier','uniformity'].includes(key)&&result?.selected?.[key]?.reason)return t('rank.reason.'+result.selected[key].reason);if(key==='mean'&&result?.selected?.mean?.reason==='insufficient_mean_age')return t('rank.reason.insufficient_mean_age');if(effectiveMetric(key))return t(result?.selected?.[key]?.reason==='outside_cohort'?'rank.excluded':'metric.effectivePresence.unavailable');return t(key==='share'&&result?.selected?.share?.reason==='insufficient_game_posts'?'metric.share.unavailable':'unavailable');}
  function interval(metric){const short=seconds=>formatTime(seconds).replace(/^\d{2}/,'');return metric?.start==null?'—':t('interval.label',{from:short(metric.start),to:short(metric.end)})+' (UTC+9)';}
  function pendingCriteria(key){const range=interval({start:stamp(profile.from),end:stamp(profile.to)+DAY});return `<span class="interval">${esc(range)}</span>`+(key==='peakMultiplier'?'<span class="small">'+tx('metric.peakMultiplier.peak_interval',{interval:range})+'</span>':'')+(['mean','uniformity'].includes(key)?'<span class="small">'+tx('coverage',{days:'—'})+'</span>':'')+(effectiveMetric(key)?'<span class="small">'+tx('metric.effectivePresence.coverage',{days:'—',inside:'—'})+'</span>':'')+(effectiveMetric(key)&&active.id==='kei'?'<span class="small">'+tx('metric.'+key+'.profile_scope')+'</span>':'');}
  function renderMetrics(){
    if(!active)return;const pending=!result?.selected;renderFixed();const previous=[...document.querySelectorAll('#metric-grid .metric-card')].map(card=>{const height=card.getBoundingClientRect().height;UI.ready(card);return height;});document.getElementById('metric-grid').removeAttribute('aria-busy');document.getElementById('summary-scope').innerHTML=UI?.scope(t('scope.selected'),[profile.from+' — '+profile.to,t('rating.'+profile.rating),t(profile.npc?'npc.include':'section.playable')])||'';
    document.getElementById('cohort-note').textContent=pending?'':t('cohort.note',{count:result.cohort.length});
    document.getElementById('metric-grid').innerHTML=metricKeys().map(key=>{
      const metric=pending?null:result.selected[key],peers=pending?[]:metricRows(key).filter(row=>CharacterRankings.rankEligible(row,key)),r=!pending&&metricMember(key,peers)?rank(metric?.raw,peers.map(row=>row[key].raw)):null;
      return `<section class="metric-card"><h3><a class="metric-title-link" data-ranking-title="${key}" href="${esc(rankingURL(key))}">${tx('metric.'+key)}${key==='adultShare'?'':` (${tx('rating.short.'+profile.rating)})`}${['peak','leaderTime','leaderShare','first','share','peakMultiplier','effectivePresence','effectiveContribution'].includes(key)?` <span class="metric-window">(${tx('units.days',{value:profile.n})})</span>`:''}</a></h3><p class="metric-description">${tx('metric.'+key+'.definition')}</p><div class="metric-reading"><strong>${esc(metricValue(metric,key))}</strong><span class="rank">${r?tx('rank.format',{rank:r,total:peers.length}):metric?.value!=null?tx('rank.excluded'):'—'}</span><button class="metric-ranking-action" data-rank-metric="${key}"${pending?' disabled':''}>${tx('metric.view_rankings')}</button></div>
        <div class="metric-distribution"><div id="distribution-${key}">${pending?'<div class="metric-placeholder-plot"></div>':''}</div></div>
        <div class="metric-criteria">${pending?pendingCriteria(key):`<span class="interval">${metric?.eligible?esc(interval(metric)):esc(metricUnavailable(key))}</span>${key==='peakMultiplier'&&metric?.peakStart!=null?'<span class="small">'+tx('metric.peakMultiplier.peak_interval',{interval:interval({start:metric.peakStart,end:metric.peakEnd})})+'</span>':''}${['mean','uniformity'].includes(key)&&metric?.days?'<span class="small">'+tx('coverage',{days:metric.days})+'</span>':''}${effectiveMetric(key)&&metric?.eligible?'<span class="small">'+tx('metric.effectivePresence.coverage',{days:fmt(metric.days,0),inside:fmt(metric.insideDays,0)})+'</span>':''}${effectiveMetric(key)&&active.id==='kei'?'<span class="small">'+tx('metric.'+key+'.profile_scope')+'</span>':''}`}</div></section>`;
    }).join('')+`<section class="metric-card coappearance-card"><h3>${tx('coappearance.title')} (${tx('rating.short.'+profile.rating)})</h3><p class="metric-description">${tx('coappearance.definition')}</p><div id="coappearance-content" role="status"></div></section>`;
    for(const [i,card] of [...document.querySelectorAll('#metric-grid .metric-card')].entries())if(previous[i])card.style.minHeight=previous[i]+'px';
    if(pending){pendingMetrics();syncProfileExports();return;}
    for(const key of metricKeys())drawDistribution(key);
    renderCoappearance();
    syncProfileExports();
    for(const link of document.querySelectorAll('[data-ranking-title]'))link.onclick=()=>{UI.replaceState({...history.state,scroll:scrollY},'',location.href);};
    for(const button of document.querySelectorAll('[data-rank-metric]'))button.onclick=()=>{UI.replaceState({...history.state,scroll:scrollY},'',location.href);location.hash=rankingURL(button.dataset.rankMetric);};
  }
  function distributionSVG(key,widthOverride=null){
    if(!result)return '';
    const peers=metricRows(key).filter(row=>CharacterRankings.rankEligible(row,key)),member=metricMember(key,peers),d=CharacterDistribution.build(peers.map(r=>r[key]?.raw),member?result.selected[key]?.raw:null);
    if(!d)return UI?.state({kind:'unavailable',message:metricUnavailable(key)})||'<p>'+esc(metricUnavailable(key))+'</p>';
    const host=document.getElementById('distribution-'+key),size=UI?.chartSize(host)||{width:290},integerScale=['total','peak','first'].includes(key),scale=countTicks(d.maxValue*1.05),ymax=integerScale?scale.top:Math.max(d.maxValue*1.05,.01),w=widthOverride||size.width,h=190,left=key==='leaderTime'?98:50,right=14,bottom=h-42,top=52,font=12,x=p=>left+p/100*(w-left-right),y=v=>bottom-v/ymax*(bottom-top);
    let svg=`<svg class="distribution-svg" viewBox="0 0 ${w} ${h}" role="img" aria-label="${tx('distribution.axis')}"><title>${tx('distribution.definition')}</title>`;
    svg+=`<text x="${left}" y="${top-7}" font-size="${font}">${tx('distribution.high')}</text><text x="${w-right}" y="${top-7}" text-anchor="end" font-size="${font}">${tx('distribution.low')}</text>`;
    const yvalues=integerScale?[0,scale.values[Math.floor((scale.values.length-1)/2)],scale.top]:[0,ymax/2,ymax];
    for(const value of new Set(yvalues))svg+=`<line x1="${left}" x2="${w-right}" y1="${y(value)}" y2="${y(value)}" stroke="black" opacity=".13"/><text x="${left-5}" y="${y(value)+4}" text-anchor="end" font-size="${font-1}">${esc(key==='leaderTime'?CharacterUI.duration(value,I):integerScale?countTickLabel(value):fmt(value,key==='uniformity'?2:1,key==='mean'?1:0))}</text>`;
    const path=d.nodes.map((p,i)=>(i?'L':'M')+x(p.percentile)+','+y(p.value)).join(' ');
    svg+=`<line class="distribution-axis" x1="${left}" x2="${left}" y1="${top}" y2="${bottom}" stroke="black" stroke-width="1"/><path d="${path}" stroke="black" stroke-width="1.3" fill="none"/>`;
    for(const percentile of (w<360?[0,50,100]:[0,25,50,75,100]))svg+=`<line x1="${x(percentile)}" x2="${x(percentile)}" y1="${bottom}" y2="${bottom+4}" stroke="black"/><text x="${x(percentile)}" y="${bottom+17}" text-anchor="${percentile===0?'start':percentile===100?'end':'middle'}" font-size="${font}">${percentile}%</text>`;
    if(d.selected!=null){const px=x(d.percentile),py=y(d.selected),boxW=160,boxX=Math.min(w-boxW-3,Math.max(3,px-boxW/2));svg+=`<line x1="${px}" x2="${px}" y1="29" y2="${bottom}" stroke="#0645ad" stroke-width="1.4"/><circle cx="${px}" cy="${py}" r="3.7" fill="#0645ad" stroke="white" stroke-width="1"/><rect x="${boxX}" y="3" width="${boxW}" height="25" rx="4" fill="white" stroke="#0645ad"/><text x="${boxX+boxW/2}" y="20" text-anchor="middle" font-size="${font+1}" fill="#0645ad">${tx('distribution.position',{value:fmt(d.percentile,1)})}</text>`;}
    return svg+`<text x="${(left+w-right)/2}" y="${h-3}" text-anchor="middle" font-size="${font-1}">${tx('distribution.axis')}</text></svg>`;
  }
  function drawDistribution(key){const el=document.getElementById('distribution-'+key);if(el)el.innerHTML=distributionSVG(key);}
  function updateSeriesLabels(){
    const secondary=document.getElementById('series-secondary-type');
    secondary.innerHTML=opt('rank',t('series.rank_selected'),profile.secondary)+opt('rankPercent',t('series.rank_percent'),profile.secondary)+seriesMetrics.filter(([id])=>id!==profile.series).map(([id,key])=>opt(id,t(key),profile.secondary)).join('');
    const input=document.getElementById('series-window-days');input.disabled=![profile.series,profile.secondary].some(movingMetric);
    input.parentElement.classList.toggle('is-inactive',input.disabled);input.parentElement.classList.toggle('is-active',!input.disabled);
    const top=usesTopSet(),normal=!topSetMode()||!isRankMetric(profile.secondary)&&!topSetMode(true);
    for(const label of document.querySelectorAll('.series-rating-toggle'))label.hidden=!normal;
    document.getElementById('series-rating-field').hidden=!normal;
    document.getElementById('series-top-rating-field').hidden=!top;
    document.getElementById('series-top-rating-label').textContent=t(top&&normal?'series.effective_rating':'rating.label');
    document.getElementById('series-settings-scope').textContent=t(top?'settings.top_scope':'settings.series_scope');
    document.getElementById('mark-competitors').disabled=!isRankMetric(profile.secondary);
    for(const [id,metric] of [['series-description',profile.series],['series-secondary-description',profile.secondary]]){
      const definition=isRankMetric(metric)?t(topSetMode()?'series.rank_set.definition':'series.rank.definition',{metric:metricLabel(profile.series)})+(metric==='rankPercent'?' '+t('series.rank_percent.definition'):''):t('series.'+metric+'.definition',{days:'{days}',method:'{method}'});
      const rendered=esc(definition).replaceAll('{days}','<strong class="metric-window">'+esc(fmt(profile.seriesN,0))+'</strong>').replaceAll('{method}','<a href="#/methods/effective-students">'+tx('series.effective_method')+'</a>');
      document.getElementById(id).innerHTML=`<strong>${esc(metricLabel(metric))}</strong> ${rendered}`+(metric==='effectiveShare'?' '+tx('series.effective_basis')+(active.id==='kei'?' '+tx('series.effective_kei'):''):'')+(movingMetric(metric)&&metric!=='effectiveShare'?' '+tx(metric==='share'?'series.share.max_note':'series.max_note'):'');
    }
  }
  async function loadSeries(){
    if(!active||!workerReady)return;
    cancelProfilePNG('series');
    const entity=currentEntity().id,version=++seriesVersion,ctx=seriesContext(),primary=profile.series,secondary=profile.secondary;
    ++rankSeriesVersion;series=null;secondarySeries=null;rankSeries=null;seriesHover.clear();seriesPointer=null;document.getElementById('series-readout').innerHTML='';
    document.getElementById('series-csv').disabled=true;document.getElementById('series-png').disabled=true;for(const id of ['series-chart','series-rank-chart'])UI.busy(document.getElementById(id),{message:t('loading.label'),minHeight:246});
    try{
      const needTop=usesTopSet(),needNormal=primary!=='effectiveShare'||!isRankMetric(secondary)&&secondary!=='effectiveShare',rating=profile.topRating;
      const [rows,top]=await Promise.all([
        needNormal?Promise.all(ratingLines.map(line=>task('series',{entity,context:{...ctx,rating:line.id}}))):null,
        needTop?task('topSetSeries',{entity,nDays:profile.seriesN,rating,includeNPC:profile.seriesNPC}):null
      ]);
      if(version!==seriesVersion||!active||currentEntity()?.id!==entity)return;
      const normal=rows?{...rows[0],byRating:Object.fromEntries(ratingLines.map((line,i)=>[line.id,rows[i]]))}:null;
      const effective=top?{...top,membershipRuns:membershipRuns(top.ts,top.membership),byRating:{[rating]:{effectiveShare:top.share}}}:null;
      series=primary==='effectiveShare'?effective:normal;secondarySeries=secondary==='effectiveShare'?effective:normal;
      if(isRankMetric(secondary)){
        if(topSetMode())rankSeries={...top,byRating:{[rating]:{ranks:Array.from(top.ranks,(value,i)=>top.membership[i]===2&&value?value:null),counts:Array.from(top.selectedCount,value=>value||null)}}};
        else loadRankSeries();
      }
      drawSeries();
    }catch(error){if(version===seriesVersion)for(const id of ['series-chart','series-rank-chart'])UI.failure(document.getElementById(id),{I,error,retry:loadSeries,id:id+'-retry'});}
  }
  async function loadRankSeries(){
    if(!active||!workerReady||topSetMode()||!isRankMetric(profile.secondary))return;
    const version=++rankSeriesVersion,entity=currentEntity().id,metric=profile.series;
    rankSeries=null;syncProfileExports();seriesHover.delete('series-rank-chart');UI.busy(document.getElementById('series-rank-chart'),{message:t('loading.label'),minHeight:246});
    try{const next=await task('seriesRanks',{entity,metric,context:seriesContext(),includeNPC:profile.seriesNPC});if(version!==rankSeriesVersion||!active||currentEntity()?.id!==entity)return;rankSeries=next;drawSeries();}
    catch(error){if(version===rankSeriesVersion&&active)UI.failure(document.getElementById('series-rank-chart'),{I,error,retry:loadRankSeries,id:'series-rank-retry'});}
  }
  function visibleRatingLines(secondary=false){return (topSetMode(secondary)||secondary&&isRankMetric(profile.secondary)&&topSetMode())?ratingLines.filter(line=>line.id===profile.topRating):ratingLines.filter(line=>profile?.[line.key]);}
  function seriesPoints(secondary=false,full=false,view=profile){
    const isRank=secondary&&isRankMetric(profile.secondary),metric=plotMetric(secondary),source=isRank?rankSeries:secondary?secondarySeries:series;if(!source||!profile)return [];
    const lines=visibleRatingLines(secondary);if(!lines.length)return [];
    const from=stamp(view.xfrom),to=stamp(view.xto)+DAY;
    return Array.from(source.ts,(ts,i)=>{const values=Object.fromEntries(lines.map(line=>{const value=(source.byRating?.[line.id]?.[isRank?'ranks':metric]||[])[i];const count=source.byRating?.[line.id]?.counts?.[i];return [line.id,Number.isFinite(value)?metric==='rankPercent'?Number.isFinite(count)&&count>0?100*value/count:null:value:null];})),counts=Object.fromEntries(lines.map(line=>[line.id,source.byRating?.[line.id]?.counts?.[i]??null]));return {ts:ts-1,values,counts,value:values[lines[0].id],...(metric==='share'&&!isRank?{peakEligible:Object.fromEntries(lines.map(line=>[line.id,!!source.byRating?.[line.id]?.sharePeakEligible?.[i]]))}:{}),...(source.membership?{membership:source.membership[i],studentPosts:source.studentPosts[i],setPosts:source.setPosts[i],effective:source.effective[i],selectedCount:source.selectedCount[i],ownRank:source.ranks[i],cohortCount:source.counts[i]}:{})};}).filter(p=>full||p.ts>=from&&p.ts<to);
  }
  function seriesMarkers(view=profile){
    if(!active||!profile)return [];
    const entity=seriesEntity(),events=[],from=Math.max(stamp(view.xfrom),entity.observationStart||catalog.scope.startTimestamp),to=Math.min(stamp(view.xto)+DAY,entity.observationEnd||catalog.scope.endTimestamp);
    if(profile.releaseDates&&active.release){const ts=stamp(active.release);if(Number.isFinite(ts)&&ts>=from&&ts<to)events.push({ts,date:active.release,kind:'release',label:t('release')});}
    if(profile.birthdays&&active.birthday){
      for(let year=Number(view.xfrom.slice(0,4));year<=Number(view.xto.slice(0,4));year++){
        const day=year+'-'+active.birthday,ts=stamp(day);
        if(Number.isFinite(ts)&&date(ts)===day&&ts>=from&&ts<to&&entity.first&&(ts>=(entity.first.timestamp||stamp(entity.first.date))))events.push({ts,date:day,kind:'birthday',label:t('preset.birthday')});
      }
    }
    if(profile.costumeDates)for(const costume of releasedCostumes()){
      const ts=stamp(costume.release);
      if(Number.isFinite(ts)&&ts>=from&&ts<to)events.push({ts,date:costume.release,kind:'costume',label:t('markers.costume_name',{name:costumeName(costume.id)})});
    }
    return events.sort((a,b)=>a.ts-b.ts||a.label.localeCompare(b.label,I.language));
  }
  function cursorViewX(svg,clientX,clientY,width,height){
    const transform=svg.getScreenCTM?.();
    if(transform&&svg.createSVGPoint){const point=svg.createSVGPoint();point.x=clientX;point.y=clientY;return point.matrixTransform(transform.inverse()).x;}
    const bounds=svg.getBoundingClientRect(),scale=Math.min(bounds.width/width,(bounds.height||height)/height);
    return (clientX-bounds.left-(bounds.width-width*scale)/2)/scale;
  }
  function countTicks(maximum){
    const rough=Math.max(1,maximum/4),power=10**Math.floor(Math.log10(rough)),fraction=rough/power,multiple=[1,2,5,10].find(v=>v>=fraction),step=Math.max(1,multiple*power),top=Math.max(step,Math.ceil(maximum/step)*step);
    return {top,values:Array.from({length:Math.round(top/step)+1},(_,i)=>Math.round(i*step))};
  }
  function countTickLabel(value){return value>=1000&&value%1000===0?fmt(value/1000,0)+'k':fmt(value,0);}
  function rankScale(values){
    const valid=values.filter(value=>Number.isFinite(value)&&value>=1),first=valid.length?Math.min(...valid):1,last=valid.length?Math.max(...valid):1,padding=Math.max(.5,(last-first)*.06);
    const min=first===1?-padding:Math.max(1,first-padding),max=last+padding,step=countTicks(max-min).values[1];
    const ticks=[];for(let value=Math.max(1,Math.ceil(min/step))*step;value<=max;value+=step)ticks.push(value);
    if(first===1&&!ticks.includes(1))ticks.unshift(1);
    return {min,max,ticks};
  }
  function eventLabels(events,width,left,right,view=profile){
    return Timeline.eventLabels(events,{width,left,right,from:stamp(view.xfrom),to:stamp(view.xto)+DAY});
  }

  function drawSeries(){
    updateSeriesZoom();if(!series)return;seriesHover.clear();seriesPointer=null;
    if(topSetMode()&&!series.selectedInCohort){UI.ready(document.getElementById('series-chart'));document.getElementById('series-chart').innerHTML='<p>'+tx('rank.excluded')+'</p>';document.getElementById('series-csv').disabled=true;}
    else drawSeriesPlot('series-chart',seriesPoints(),false,seriesPoints(false,true));
    const source=isRankMetric(profile.secondary)?rankSeries:secondarySeries;
    if(source){if((isRankMetric(profile.secondary)||topSetMode(true))&&!source.selectedInCohort)document.getElementById('series-rank-chart').innerHTML='<p>'+tx('rank.excluded')+'</p>';else drawSeriesPlot('series-rank-chart',seriesPoints(true),isRankMetric(profile.secondary),seriesPoints(true,true));}
    sizeSeriesReadout();updateSeriesInspection();profileStoryHover?.refresh();syncProfileExports();
  }
  function sizeSeriesReadout(){
    const readout=document.getElementById('series-readout'),samples=[...seriesHover.values()].map(handler=>handler.preview()).filter(Boolean);if(!readout||!samples.length)return;
    readout.style.height='auto';readout.innerHTML='<span class="series-readout-content" style="visibility:hidden"><strong>'+esc(catalog.scope.end)+'</strong>'+samples.join('')+'</span>';
    readout.style.height=Math.ceil(readout.getBoundingClientRect().height)+'px';
  }
  function updateSeriesInspection(){
    const at=seriesPointer||seriesSelected,readout=document.getElementById('series-readout');if(!readout)return;const parts=[];
    for(const handler of seriesHover.values()){const detail=handler.show(at,seriesSelected);if(detail)parts.push(detail);}
    readout.innerHTML=parts.length?'<span class="series-readout-content"><strong>'+esc(date(at.sample??at.at))+'</strong>'+parts.join('')+'</span>':'';
  }
  function membershipRuns(timestamps,membership){
    const runs=[];let start=-1;
    for(let i=0;i<=timestamps.length;i++){
      if(i<timestamps.length&&membership[i]===2&&(start<0||timestamps[i]-timestamps[i-1]===DAY)){if(start<0)start=i;continue;}
      if(start>=0){runs.push({start:timestamps[start]-DAY,end:timestamps[i-1],at:timestamps[i-1]-1,length:i-start});start=-1;}
      if(i<timestamps.length&&membership[i]===2)start=i;
    }
    return runs;
  }
  function drawSeriesPlot(target,points,isRank,allPoints=points,imageOptions=null){
    const el=document.getElementById(target);if(!el)return;
    if(!imageOptions){if(isRank&&!rankSeries)return;UI.ready(el);}
    if(!imageOptions&&isRank&&!rankSeries)return;
    if(!imageOptions)UI.ready(el);
    const secondary=target==='series-rank-chart',metric=plotMetric(secondary),top=topSetMode(secondary),source=secondary?secondarySeries:series;
    const view=imageOptions?.view||profile,lines=visibleRatingLines(secondary),csv=document.getElementById('series-csv');if(csv&&!secondary&&!imageOptions)csv.disabled=!points.length;
    if(!points.length){if(imageOptions)return '';el.innerHTML=UI?.state({kind:'unavailable',message:t(lines.length?'unavailable':'series.no_lines')})||'<p>'+tx(lines.length?'unavailable':'series.no_lines')+'</p>';return;}
    const values=allPoints.flatMap(p=>Object.values(p.values)),integerScale=isRank&&metric!=='rankPercent'||['rolling','cumulative'].includes(metric),maximum=Math.max(1,...values.map(v=>v||0))*1.05,scale=countTicks(maximum),rankAxis=isRank?metric==='rankPercent'?{min:-2,max:102,ticks:[0,25,50,75,100]}:rankScale(values):null;
    const hasMaxima=!isRank&&movingMetric(metric)&&allPoints.some(point=>lines.some(line=>Number.isFinite(point.values[line.id])&&(metric!=='share'||point.peakEligible[line.id]))),labelRoom=hasMaxima?18:0;
    const width=imageOptions?.width||Math.max(220,Math.round(document.getElementById('series-chart').getBoundingClientRect().width)||1000),events=eventLabels(imageOptions?.events||seriesMarkers(),width,74,24,view),lanes=!secondary&&events.length?Math.max(...events.map(event=>event.lane+event.lines.length)):0,height=imageOptions?280+lanes*16+labelRoom:seriesTimeline.height(214+lanes*16+labelRoom),m={left:74,right:24,top:34+lanes*16+labelRoom,bottom:34},xmin=stamp(view.xfrom),xmax=stamp(view.xto)+DAY,ymin=isRank?rankAxis.min:0,ymax=isRank?rankAxis.max:integerScale?scale.top:maximum,x=v=>m.left+(v-xmin)/(xmax-xmin)*(width-m.left-m.right),y=v=>isRank?m.top+(v-ymin)/(ymax-ymin)*(height-m.top-m.bottom):height-m.bottom-v/ymax*(height-m.top-m.bottom),prefix=secondary?'rank-chart':'chart';
    let svg=`<svg id="timeline-${target}" data-timeline-plot="" data-plot-left="74" data-plot-right="24" class="series-svg${isRank?' rank-series-svg':''}" viewBox="0 0 ${width} ${height}" role="img" aria-label="${esc(metricLabel(metric))}" data-xmin="${xmin}" data-xmax="${xmax}" data-ymin="${ymin}" data-ymax="${ymax}" data-plot-width="${width-m.left-m.right}">`;
    svg+=Timeline.layers({id:'personal-'+target,x,top:m.top,bottom:height-m.bottom,first:xmin,last:xmax,dataFirst:catalog.scope.startTimestamp,dataLast:catalog.scope.endTimestamp,selected:seriesSelected?.at,window:movingMetric(profile.series)||movingMetric(profile.secondary)?profile.seriesN*DAY:0,label:tx('series.no_data')});
    if(top&&!isRank){
      svg+='<g class="top-set-shading" fill="#0072b2" fill-opacity=".1">';
      for(const run of source.membershipRuns){if(run.end<=xmin||run.start>=xmax)continue;
        if(run.length===1){if(run.at>=xmin&&run.at<xmax)svg+=`<line class="top-set-day" x1="${x(run.at)}" x2="${x(run.at)}" y1="${m.top}" y2="${height-m.bottom}" stroke="#0072b2" stroke-opacity=".35" stroke-width="1.5"/>`;}
        else svg+=`<rect class="top-set-interval" x="${x(Math.max(xmin,run.start))}" y="${m.top}" width="${x(Math.min(xmax,run.end))-x(Math.max(xmin,run.start))}" height="${height-m.top-m.bottom}"/>`;
      }svg+='</g>';
    }
    const ticks=isRank?rankAxis.ticks:integerScale?scale.values:Array.from({length:5},(_,i)=>ymax*i/4);
    for(const value of ticks)svg+=`<line class="tick-grid timeline-grid" x1="${m.left}" x2="${width-m.right}" y1="${y(value)}" y2="${y(value)}" stroke="#e7edf4" stroke-width="1" vector-effect="non-scaling-stroke"/><text class="y-tick" x="${m.left-9}" y="${y(value)+4}" text-anchor="end" font-size="12">${esc(metric==='rankPercent'?fmt(value,0)+'%':integerScale?countTickLabel(value):value>=1000?fmt(value/1000,1,metric==='rollingMean'?1:0)+'k':fmt(value,1,metric==='rollingMean'?1:0))}</text>`;
    const axisKey=metric==='rankPercent'?'series.rank_percent_axis':isRank?'series.rank_axis':{cumulative:'series.cumulative',rolling:'series.n',rollingMean:'series.mean',share:'series.share',effectiveShare:'series.effective_axis'}[metric];
    svg+=`<text class="series-axis-label" x="8" y="17" text-anchor="start" font-size="14" font-weight="700">${tx(axisKey)}</text>`;
    if(hasMaxima){const context=document.createElement('canvas').getContext?.('2d');if(context)context.font='700 13px Arial,"Noto Sans KR",Meiryo,sans-serif';const labelWidth=context?context.measureText(t('series.maximum')).width:Array.from(t('series.maximum')).length*13;svg+=`<g class="series-maximum-legend"><rect class="series-maximum-swatch" x="${width-m.right-labelWidth-16}" y="24" width="10" height="10" fill="var(--ui-chart-maximum)" stroke="white" stroke-width="1.3"/><text class="series-maximum-label" x="${width-m.right}" y="34" text-anchor="end" font-size="13" font-weight="700" fill="var(--ui-chart-maximum)">${tx('series.maximum')}</text></g>`;}
    const tickCount=Math.max(2,Math.min(6,Math.floor((width-m.left-m.right)/95))),dateView={first:Math.round((xmin-stamp(catalog.scope.start))/DAY),last:Math.round((stamp(view.xto)-stamp(catalog.scope.start))/DAY)},dateTicks=Timeline.ticks(dateView,seriesLength(),tickCount);const dateAxis=Timeline.dateAxis({values:dateTicks,x:i=>x(stamp(catalog.scope.start)+i*DAY),top:m.top,bottom:height-m.bottom,label:i=>date(stamp(catalog.scope.start)+i*DAY).slice(2),labelY:height-11});svg+=dateAxis.grid+dateAxis.ticks;
    svg+=Timeline.eventMarkers(events,{x,top:m.top,bottom:height-m.bottom,labelY:30+labelRoom,labels:!secondary});
    if(window.CharacterStories&&!imageOptions)svg+=window.CharacterStories.markerHTML(profileStoryMarkers(),{x:day=>x(stamp(day)),y1:m.top,y2:height-m.bottom,min:view.xfrom,max:view.xto,focusable:false});
    svg+=`<defs><clipPath id="${prefix}-plot-clip"><rect x="${m.left}" y="${m.top}" width="${width-m.left-m.right}" height="${height-m.top-m.bottom}"/></clipPath></defs><g clip-path="url(#${prefix}-plot-clip)">`;
    // View changes clip complete series; they never truncate the input curve.
    if(isRank&&profile.competitors)for(const line of lines){let path='',pen=false;for(const point of allPoints){const count=point.counts[line.id],value=metric==='rankPercent'&&count>0?100:count;if(!Number.isFinite(value)||value<1){pen=false;continue;}path+=(pen?'L':'M')+x(point.ts).toFixed(2)+','+y(value).toFixed(2)+' ';pen=true;}svg+=`<path class="competition-series ${line.id}" d="${path}" fill="none" stroke="#b03a9a" stroke-width="1.05" stroke-dasharray="10 3 2 3"><title>${tx('rating.'+line.id)} · ${tx('series.competitors')}</title></path>`;}
    for(const line of lines){let path='',pen=false;for(const point of allPoints){const value=point.values[line.id];if(value==null){pen=false;continue;}path+=(pen?'L':'M')+x(point.ts).toFixed(2)+','+y(value).toFixed(2)+' ';pen=true;}svg+=`<path class="rating-series ${line.id}" d="${path}" fill="none" stroke="${line.color}" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round" vector-effect="non-scaling-stroke"/>`;
      if(top&&!isRank)for(let i=0;i<allPoints.length;i++)if(allPoints[i].values[line.id]!=null&&allPoints[i-1]?.values[line.id]==null&&allPoints[i+1]?.values[line.id]==null)svg+=`<circle class="top-set-point" cx="${x(allPoints[i].ts)}" cy="${y(allPoints[i].values[line.id])}" r="3" fill="${line.color}"/>`;
      if(!isRank&&movingMetric(metric)){
        const valid=points.filter(point=>Number.isFinite(point.values[line.id])&&(metric!=='share'||point.peakEligible[line.id]));
        if(valid.length){const maximum=Math.max(...valid.map(point=>point.values[line.id])),tolerance=Number.EPSILON*Math.max(1,Math.abs(maximum))*32;
          for(const point of valid)if(Math.abs(point.values[line.id]-maximum)<=tolerance)svg+=`<g class="series-maximum ${line.id}" data-timestamp="${point.ts}" data-value="${point.values[line.id]}"><title>${tx('series.maximum')} · ${date(point.ts)} · ${esc(fmt(maximum,integerScale?0:1,metric==='rollingMean'?1:0))}${['share','effectiveShare'].includes(metric)?'%':''}</title><line x1="${x(point.ts)}" x2="${x(point.ts)}" y1="${m.top}" y2="${height-m.bottom}" stroke="var(--ui-chart-maximum)" stroke-opacity=".7" stroke-width="1" stroke-dasharray="2 3" vector-effect="non-scaling-stroke"/><rect x="${x(point.ts)-5}" y="${y(maximum)-5}" width="10" height="10" fill="var(--ui-chart-maximum)" stroke="white" stroke-width="1.3" vector-effect="non-scaling-stroke"/></g>`;
        }
      }
    }
    svg+='</g>';
    for(const [x1,y1,x2,y2] of [[m.left,m.top,m.left,height-m.bottom],[width-m.right,m.top,width-m.right,height-m.bottom],[m.left,height-m.bottom,width-m.right,height-m.bottom]])svg+=`<line class="plot-boundary" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="#72767b" stroke-width=".8" vector-effect="non-scaling-stroke"/>`;
    if(isRank&&metric!=='rankPercent'&&ymin<=1&&ymax>=1)svg+=`<line class="rank-boundary" data-rank="1" x1="${m.left}" x2="${width-m.right}" y1="${y(1)}" y2="${y(1)}" stroke="#444" stroke-width="1.2" stroke-dasharray="10 3 2 3"/>`;
    svg+=`<line id="${prefix}-selected" class="series-selected-line" x1="0" x2="0" y1="${m.top}" y2="${height-m.bottom}" visibility="hidden"/><line id="${prefix}-cursor" x1="0" x2="0" y1="${m.top}" y2="${height-m.bottom}" stroke="#69727e" stroke-width="1" stroke-dasharray="2 3" vector-effect="non-scaling-stroke" visibility="hidden"/><rect id="${prefix}-hit" x="${m.left}" y="${m.top}" width="${width-m.left-m.right}" height="${height-m.top-m.bottom}" fill="transparent"/></svg>`;
    if(imageOptions){if(seriesSelected?.at>=xmin&&seriesSelected.at<xmax)svg=svg.replace(`id="${prefix}-selected" class="series-selected-line" x1="0" x2="0"`,`id="${prefix}-selected" class="series-selected-line" x1="${x(seriesSelected.at)}" x2="${x(seriesSelected.at)}"`).replace(/(class="series-selected-line"[^>]*?)visibility="hidden"/,'$1visibility="visible"');return svg;}
    el.innerHTML=`<div class="chart-shell">${svg}</div>`;
    const hit=el.querySelector('#'+prefix+'-hit'),cursor=el.querySelector('#'+prefix+'-cursor'),selected=el.querySelector('#'+prefix+'-selected');
    const show=(at,pinned)=>{
      const inRange=value=>value&&value.at>=xmin&&value.at<=xmax;
      selected.setAttribute('visibility',inRange(pinned)?'visible':'hidden');if(inRange(pinned)){selected.setAttribute('x1',x(pinned.at));selected.setAttribute('x2',x(pinned.at));}
      cursor.setAttribute('visibility',inRange(seriesPointer)?'visible':'hidden');if(inRange(seriesPointer)){const px=Number(x(seriesPointer.at).toFixed(3));cursor.setAttribute('x1',px);cursor.setAttribute('x2',px);}
      Timeline.updateWindow(el.querySelector('svg'),x,pinned?.at,movingMetric(profile.series)||movingMetric(profile.secondary)?profile.seriesN*DAY:0,Math.max(xmin,catalog.scope.startTimestamp),Math.min(xmax,catalog.scope.endTimestamp));
      if(!inRange(at)||document.getElementById('series-plots')?.classList.contains('is-panning'))return '';
      if(at.noData)return '<span><b>'+esc(isRank?t(metric==='rankPercent'?'series.rank_percent_axis':'series.rank_axis'):metricLabel(metric))+'</b> '+tx('series.no_data')+'</span>';
      const point=pointAt(at.sample??at.at);
      let detail=`<span><b>${esc(isRank?t(metric==='rankPercent'?'series.rank_percent_axis':'series.rank_axis'):metricLabel(metric))}</b> `+lines.map(line=>`${lines.length>1?tx('rating.'+line.id)+': ':''}${isRank&&point.values[line.id]!=null?esc(metric==='rankPercent'?fmt(point.values[line.id],1)+'%':'#'+fmt(point.values[line.id],0)+'/'+fmt(point.counts[line.id],0)):esc(fmt(point.values[line.id],integerScale?0:1,metric==='rollingMean'?1:0))}${!isRank&&['share','effectiveShare'].includes(metric)&&point.values[line.id]!=null?'%':''}`).join(' · ')+'</span>';
      if(top&&!isRank)detail+=`<span>${tx(point.membership===2?'series.effective_inside':point.membership===1?'series.effective_outside':'unavailable')}</span>`+(point.membership?(point.membership===2?`<span>${tx('series.effective_rank',{rank:fmt(point.ownRank,0),count:fmt(point.selectedCount,0)})}</span>`:'')+`<span>${tx('series.effective_counts',{own:fmt(point.studentPosts,1),total:fmt(point.setPosts,1)})}</span><span>${tx('series.effective_size',{value:fmt(point.effective,1),count:fmt(point.selectedCount,0)})}</span>`:'');
      return detail;
    };
    function pointAt(at){let lo=0,hi=points.length;while(lo<hi){const mid=(lo+hi)>>1;if(points[mid].ts<at)lo=mid+1;else hi=mid;}let index=Math.min(points.length-1,lo);if(index>0&&Math.abs(points[index-1].ts-at)<Math.abs(points[index].ts-at))index--;return points[index];}
    const pick=e=>{if(!Number.isFinite(e.clientX))return null;const svg=el.querySelector('svg'),px=Math.max(m.left,Math.min(width-m.right,cursorViewX(svg,e.clientX,e.clientY,width,height))),at=xmin+(px-m.left)/(width-m.left-m.right)*(xmax-xmin);return at<catalog.scope.startTimestamp||at>=catalog.scope.endTimestamp?{at,noData:true}:{at,sample:pointAt(at).ts};};
    seriesHover.set(target,{show,pick,preview:()=>{const point=points.find(p=>p.membership===2)||points.find(p=>Object.values(p.values).some(Number.isFinite))||points.at(-1);return show({at:point.ts},null);},hide:()=>{cursor.setAttribute('visibility','hidden');}});
    hit.onpointermove=e=>{if(document.getElementById('series-plots')?.classList.contains('is-panning'))return;seriesPointer=pick(e);document.getElementById('series-readout').setAttribute('aria-live','off');updateSeriesInspection();};
    hit.onpointerdown=hit.onpointermove;hit.onpointerleave=()=>{seriesPointer=null;updateSeriesInspection();};
  }
  function seriesCSV(){
    const points=seriesPoints(),lines=visibleRatingLines();if(!points.length)return null;
    if(topSetMode()){
      const filename=['pixiv',series.entityId,'effective_top_set',profile.seriesN+'d',profile.topRating,profile.seriesNPC?'npc-included':'playable-only',profile.xfrom,'to',profile.xto,'UTC9'].join('_')+'.csv';
      const rows=[['date_utc9','window_start_utc9','window_end_exclusive_utc9','membership_1_inside_0_outside_blank_unavailable','conditional_share_percent','rank_within_selected_set','eligible_students','selected_students','effective_students','student_posts','selected_student_posts_sum']];
      for(const point of points){const end=point.ts+1,valid=!!point.membership,windowValid=Number.isFinite(point.effective);rows.push([date(point.ts),formatTime(end-profile.seriesN*DAY),formatTime(end),valid?point.membership===2?1:0:null,point.value,point.membership===2?point.ownRank:null,windowValid?point.cohortCount:null,windowValid?point.selectedCount:null,windowValid?point.effective:null,valid?point.studentPosts:null,windowValid?point.setPosts:null]);}
      const quote=value=>'"'+String(value??'').replaceAll('"','""')+'"';
      return {filename,text:rows.map(row=>row.map(quote).join(',')).join('\r\n')};
    }
    const entity=currentEntity(),duration=profile.seriesN,kind={rolling:'rolling_sum',rollingMean:'rolling_mean',share:'rolling_share_percent',cumulative:'cumulative_count'}[profile.series],window=profile.series==='cumulative'?'all_time':duration+'d',id=entity.id==='kei'?'kei_current':entity.id;
    const filename=['pixiv',id,kind,window,lines.map(line=>line.id).join('-'),profile.xfrom,'to',profile.xto,'UTC9'].join('_')+'.csv';
    const rows=[['date_utc9','window_start_utc9','window_end_exclusive_utc9',...lines.map(line=>line.id)]];
    for(const point of points){const end=point.ts+1,start=profile.series==='cumulative'?(series.cumulativeOrigin??entity.observationStart??catalog.scope.startTimestamp):end-duration*DAY;rows.push([date(point.ts),formatTime(start),formatTime(end),...lines.map(line=>point.values[line.id])]);}
    const quote=value=>'"'+String(value??'').replaceAll('"','""')+'"';
    return {filename,text:rows.map(row=>row.map(quote).join(',')).join('\r\n')};
  }
  function downloadCSV(filename,text){const blob=new Blob(['\ufeff'+text],{type:'text/csv;charset=utf-8'}),a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=filename;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000);}
  function exportSeries(){const file=seriesCSV();if(file)downloadCSV(file.filename,file.text);}
  function cancelProfilePNG(kind){for(const key of kind?[kind]:['summary','series']){const job=profileExports[key];job.controller?.abort();job.busy=false;job.token=(job.token||0)+1;}}
  function syncProfileExports(){
    const summary=!!result?.selected&&!!(result.coappearance||result.coappearanceFailed),primary=!!series&&(series.selectedInCohort!==false||!topSetMode())&&seriesPoints().length>0,secondarySource=isRankMetric(profile?.secondary)?rankSeries:secondarySeries,secondary=!!secondarySource&&(secondarySource.selectedInCohort!==false||!isRankMetric(profile.secondary)&&!topSetMode(true))&&seriesPoints(true).length>0;
    const csv=document.getElementById('metrics-csv');if(csv)csv.disabled=!summary;
    for(const [id,enabled] of [['metrics-csv',summary],['metrics-png',summary&&!profileExports.summary.busy],['series-csv',primary],['series-png',!!series&&!!secondarySource&&(primary||secondary)&&!profileExports.series.busy]]){const button=document.getElementById(id);if(button)button.disabled=!enabled;}
    for(const [id,key] of [['metrics-png','summary'],['series-png','series']]){const button=document.getElementById(id);if(button)button.innerHTML=UI.action(profileExports[key].busy?'export.png_busy':'actions.png',tx(profileExports[key].busy?'export.png_busy':'actions.png'));}
  }
  function profileImageOptions(kind){
    const identity=entityName(currentEntity().id),title=t('app.title')+' · '+identity+' · '+t(kind==='summary'?'summary.title':'series.title'),filename=['pixiv',currentEntity().id,kind,kind==='summary'?profile.from:profile.xfrom,kind==='summary'?profile.to:profile.xto,(kind==='summary'?profile.n:profile.seriesN)+'d',kind==='summary'?profile.rating:visibleRatingLines().map(l=>l.id).join('-'),I.language].join('_')+'.png';
    if(kind==='summary'){
      if(!result?.selected)return null;
      const cards=metricKeys().map(key=>{const metric=result.selected[key],peers=metricRows(key).filter(row=>CharacterRankings.rankEligible(row,key)),r=metricMember(key,peers)?rank(metric?.raw,peers.map(row=>row[key].raw)):null,plot=distributionSVG(key,576);return {title:t('metric.'+key)+(key==='adultShare'?'':' ('+t('rating.short.'+profile.rating)+')')+(['peak','leaderTime','leaderShare','first','share','peakMultiplier','effectivePresence','effectiveContribution'].includes(key)?' ('+t('units.days',{value:profile.n})+')':''),description:t('metric.'+key+'.definition'),value:metricValue(metric,key),rank:r?t('rank.format',{rank:r,total:peers.length}):metric?.value!=null?t('rank.excluded'):'',svg:plot.startsWith('<svg')?plot:'',criteria:[metric?.eligible?interval(metric):metricUnavailable(key),key==='peakMultiplier'&&metric?.peakStart!=null?t('metric.peakMultiplier.peak_interval',{interval:interval({start:metric.peakStart,end:metric.peakEnd})}):'',['mean','uniformity'].includes(key)&&metric?.days?t('coverage',{days:metric.days}):'',effectiveMetric(key)&&metric?.eligible?t('metric.effectivePresence.coverage',{days:fmt(metric.days,0),inside:fmt(metric.insideDays,0)}):'',effectiveMetric(key)&&active.id==='kei'?t('metric.'+key+'.profile_scope'):''].filter(Boolean).join('\n')};});
      cards.push({title:t('coappearance.title')+' ('+t('rating.short.'+profile.rating)+')',description:t('coappearance.definition'),students:coappearanceStudents().map(row=>({image:row.image,label:'#'+row.rank+' '+row.label,value:fmt(row.percent,1)+'%'+(row.estimated?'*':'')})),criteria:result.coappearance?.rows.length?t('coappearance.basis',{total:fmt(result.coappearance.total,0)}):t(result.coappearance?(result.coappearance.total>0?'coappearance.empty':'coappearance.no_posts'):result.coappearanceFailed?'error.calc':'calculation.busy')});
      return {mode:'cards',title,filename,subtitle:[profile.from+' — '+profile.to+' (UTC+9)',t('rating.'+profile.rating),t('units.days',{value:profile.n}),t(profile.npc?'npc.include':'section.playable'),t('cohort.note',{count:result.cohort.length})].join(' · '),cards};
    }
    const entity=currentEntity(),lower=entity.first?.date||date(entity.first?.timestamp??entity.observationStart??catalog.scope.startTimestamp),upper=date(Math.min(entity.observationEnd||catalog.scope.endTimestamp,catalog.scope.endTimestamp)-1),view={xfrom:profile.xfrom<lower?lower:profile.xfrom,xto:profile.xto>upper?upper:profile.xto};
    if(view.xfrom>view.xto||!series||!(isRankMetric(profile.secondary)?rankSeries:secondarySeries)||![seriesPoints(),seriesPoints(true)].some(points=>points.length))return null;
    const events=[...seriesMarkers(view),...profileStoryMarkers(false).filter(marker=>marker.date>=view.xfrom&&marker.date<=view.xto).map(marker=>({ts:stamp(marker.date),date:marker.date,kind:'story',region:marker.region,label:marker.names.join(' / ')+' · '+t('overview.server.'+marker.region)}))].sort((a,b)=>a.ts-b.ts||a.label.localeCompare(b.label,I.language));
    const charts=[false,true].map(secondary=>{const isRank=secondary&&isRankMetric(profile.secondary),source=isRank?rankSeries:secondary?secondarySeries:series,metric=plotMetric(secondary),excluded=(isRank||topSetMode(secondary))&&source?.selectedInCohort===false;return {title:metricLabel(metric),svg:excluded?'':drawSeriesPlot(secondary?'series-rank-chart':'series-chart',seriesPoints(secondary,false,view),isRank,seriesPoints(secondary,true),{view,width:1232,events}),unavailable:t(excluded?'rank.excluded':'unavailable')};});
    const selection=seriesSelected?selectionExportText():'',lineIDs=new Set([...visibleRatingLines(),...visibleRatingLines(true)].map(line=>line.id));
    return {mode:'charts',title,filename:['pixiv',currentEntity().id,kind,view.xfrom,view.xto,profile.seriesN+'d',[...lineIDs].join('-'),I.language].join('_')+'.png',subtitle:view.xfrom+' — '+view.xto+' (UTC+9) · '+t('units.days',{value:profile.seriesN})+' · '+t(profile.seriesNPC?'npc.include':'section.playable'),charts,legend:[...ratingLines.filter(line=>lineIDs.has(line.id)).map(line=>({label:t('rating.'+line.id),color:line.color})),...(profile.competitors&&isRankMetric(profile.secondary)?[{label:t('series.competitors'),color:'#b03a9a',dash:[10,3,2,3]}]:[])],selection,notes:[view.xfrom!==profile.xfrom||view.xto!==profile.xto?t('export.clamped'):''].filter(Boolean)};
  }
  function selectionExportText(){
    const at=seriesSelected.sample??seriesSelected.at,parts=[t('export.selected_date')+': '+date(at)];
    for(const secondary of [false,true]){const points=seriesPoints(secondary,true),point=points.find(p=>p.ts===at);if(!point)continue;const isRank=secondary&&isRankMetric(profile.secondary),metric=plotMetric(secondary),lines=visibleRatingLines(secondary);parts.push((isRank?t(metric==='rankPercent'?'series.rank_percent_axis':'series.rank_axis'):metricLabel(metric))+': '+lines.map(line=>(lines.length>1?t('rating.'+line.id)+' ':'')+(isRank&&point.values[line.id]!=null?metric==='rankPercent'?fmt(point.values[line.id],1)+'%':'#'+fmt(point.values[line.id],0)+'/'+fmt(point.counts[line.id],0):fmt(point.values[line.id],['rolling','cumulative'].includes(metric)?0:1,metric==='rollingMean'?1:0)+(['share','effectiveShare'].includes(metric)&&point.values[line.id]!=null?'%':''))).join(' · '));if(topSetMode(secondary)&&!isRank&&point.membership)parts.push(t('series.effective_counts',{own:fmt(point.studentPosts,1),total:fmt(point.setPosts,1)}));}
    return parts.join(' · ');
  }
  async function exportProfilePNG(kind){
    const job=profileExports[kind],button=document.getElementById(kind==='summary'?'metrics-png':'series-png');if(job.busy||button?.disabled)return;const options=profileImageOptions(kind),target=kind==='summary'?'metric-status':'series-export-status';if(!options){const el=document.getElementById(target);if(el)el.textContent=t('export.no_data');return;}
    const token=(job.token||0)+1;job.token=token;job.controller=new AbortController();job.busy=true;syncProfileExports();document.getElementById(target).textContent=t('export.png_busy');
    try{await CharacterImageExport.exportPNG({...options,signal:job.controller.signal});if(job.token===token&&document.getElementById(target))document.getElementById(target).textContent=t('export.png_done');}
    catch(error){if(job.token===token&&error.name!=='AbortError'&&document.getElementById(target))document.getElementById(target).textContent=t('export.png_error');}
    finally{if(job.token===token){job.busy=false;job.controller=null;syncProfileExports();}}
  }

  function presets(year){const e=currentEntity(),rows=[{label:t('preset.start'),date:catalog.scope.start},{label:t('preset.latest'),date:catalog.scope.end}];if(e.first)rows.push({label:t('preset.first'),date:e.first.date});const costume=currentCostume(),upper=costume?costume.upper:active.upper;if(upper)rows.push({label:t('preset.upper'),date:upper.date});if(active.release)rows.push({label:t('preset.student_release'),date:active.release});for(const p of catalog.presets||[])rows.push({label:t('preset.anniversary',{region:t('region.'+p.region),years:p.years}),date:p.date});return rows;}
  function openCalendar(field){return Dates.open({value:profile[field],min:field.startsWith('x')?seriesViewBounds().start:catalog.scope.start,max:field.startsWith('x')?seriesViewBounds().end:catalog.scope.end,presets:presets(),I,onSelect:value=>setProfileDate(field,value)});}
  function exportMetrics(){
    if(!result?.rows){status('csv.empty');return;}
    const quote=v=>'"'+String(v??'').replaceAll('"','""')+'"',rows=[['entity_id','name','metric','value','rank','cohort_size','aggregation_start','aggregation_end','rating','window_days','metric_start_utc9','metric_end_exclusive_utc9','evaluated_days','included_days','coappearing_student_id','coappearing_posts','reference_posts','metric_unit']];
    for(const key of metricKeys()){
      const candidates=metricRows(key).slice(),values=candidates.filter(x=>CharacterRankings.rankEligible(x,key)).map(x=>x[key].raw);
      if(effectiveMetric(key)&&active.id==='kei'&&!candidates.some(row=>row.id===result.selected.id))candidates.push({id:result.selected.id,[key]:result.selected[key]});
      for(const r of candidates){const metric=r[key];rows.push([r.id,entityName(r.id),key,metric?.value,CharacterRankings.rankEligible(r,key)?rank(metric?.raw,values):null,values.length,profile.from,profile.to,profile.rating,profile.n,formatTime(metric?.start),formatTime(metric?.end),effectiveMetric(key)?metric?.days:null,effectiveMetric(key)?metric?.insideDays:null,null,null,null,metric?.unit||'']);}
    }
    for(const row of result.coappearance?.rows||[])rows.push([currentEntity().id,entityName(currentEntity().id),'coappearance_percent',row.percent,row.rank,null,profile.from,profile.to,profile.rating,null,formatTime(result.coappearance.context.from),formatTime(result.coappearance.context.to),null,null,row.id,row.count,result.coappearance.total]);
    const blob=new Blob(['\ufeff'+rows.map(r=>Array.from({length:rows[0].length},(_,i)=>quote(r[i])).join(',')).join('\r\n')],{type:'text/csv;charset=utf-8'}),a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download='pixiv-'+currentEntity().id+'-'+profile.from+'-'+profile.to+'.csv';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000);
  }
  function pendingProfile(character){active=null;profile=null;content.innerHTML=`${UI.returnLink({id:'back-directory',href:browseURL(),label:t('back.directory')})}<div class="panel-heading"><h1>${esc(name(character,true))}</h1></div>${UI.state({kind:'unavailable',message:t('character.aggregating')})}`;}
  function loadOverviewData(initialize=true){
    if(!overviewDataPromise)overviewDataPromise=(async()=>{
      const response=await fetch('data/overview.json',{cache:'no-cache'});
      if(!response.ok)throw Error('HTTP '+response.status);
      const metadata=await response.json();
      if(!Array.isArray(metadata.stories)||!Array.isArray(metadata.countUnits))throw Error('Invalid overview metadata');
      if(metadata.catalogSha256!==manifest.files['catalog.json.gz'].sha256)throw Error('Overview snapshot differs from character snapshot');
      return metadata;
    })().catch(error=>{overviewDataPromise=null;throw error;});
    if(!initialize)return overviewDataPromise;
    if(!overviewInitPromise)overviewInitPromise=overviewDataPromise.then(async metadata=>{await task('overviewInit',{metadata});return metadata;}).catch(error=>{overviewInitPromise=null;throw error;});
    return overviewInitPromise;
  }
  function overviewScreen(params){
    active=null;profile=null;content.innerHTML=UI.state({kind:'loading',message:t('loading.label')});
    if(!workerReady)return;
    const version=renderVersion;
    loadOverviewData().then(metadata=>{
      if(version!==renderVersion||readRoute().path!=='/overview')return;
      if(!overview)overview=window.CharacterOverview.create({content,catalog,metadata,I18n:I,task,name,getDuration:UI.windowDays,setDuration:UI.windowDays,provenance:{catalog:manifest.files?.['catalog.json.gz']?.sha256,events:manifest.files?.['events.bin.gz']?.sha256,links:manifest.files?.['links.bin.gz']?.sha256}});
      return Promise.resolve(overview.open(params)).then(()=>{if(version===renderVersion&&readRoute().path==='/overview')requestAnimationFrame(()=>window.scrollTo(0,history.state?.scroll||0));});
    }).catch(error=>{
      if(version!==renderVersion||readRoute().path!=='/overview')return;
      content.innerHTML='<p role="status">'+tx('error.load')+'</p><button id="overview-retry">'+tx('document.retry')+'</button>';
      document.getElementById('overview-retry').onclick=()=>overviewScreen(readRoute().p);console.error(error);
    });
  }
  function groupSnapshot(){
    if(!groupDataPromise)groupDataPromise=fetch('data/groups.json',{cache:'no-cache'}).then(r=>{if(!r.ok)throw Error('HTTP '+r.status);return r.json();}).then(data=>{if(data.schemaVersion!==1||data.catalogSha256!==manifest.files['catalog.json.gz'].sha256||data.linksSha256!==manifest.files['links.bin.gz'].sha256||data.jointModel!=='shiroko_terror_union_one')throw Error('Incompatible group snapshot');return data;}).catch(error=>{groupDataPromise=null;throw error;});
    return groupDataPromise;
  }
  function groupScreen(params,path){
    const comparing=path.startsWith('/compare');
    active=null;profile=null;
    if(!workerReady){content.innerHTML=UI.state({kind:'loading',message:t('loading')});return;}
    const version=renderVersion;
    groupSnapshot();
    content.innerHTML=UI.state({kind:'loading',message:t('loading')});
    groupDataPromise.then(data=>{if(version!==renderVersion)return;const env={content,catalog,data,I18n:I,task,name,entityName,groupName,searchIndex,date,stamp,fmt,esc};if(comparing){if(!comparisons)comparisons=window.CharacterComparisons.create(env);return comparisons.open(params,path);}if(!groups)groups=window.CharacterGroups.create(env);groups.open(params,path);requestAnimationFrame(()=>window.scrollTo(0,history.state?.scroll||0));}).catch(error=>{if(version!==renderVersion)return;UI.failure(content,{I,message:'error.load',error,retry:()=>groupScreen(params,path),id:'groups-retry'});});
  }
  function affiliationScreen(params){
    active=null;profile=null;content.innerHTML=UI.state({kind:'loading',message:t('loading.label')});if(!workerReady)return;
    const version=renderVersion;groupSnapshot().then(data=>{if(version!==renderVersion)return;if(!affiliations)affiliations=window.CharacterAffiliationRankings.create({content,catalog,data,I18n:I,task,groupName,date,stamp,fmt,esc});return affiliations.open(params).then(()=>{if(version===renderVersion)requestAnimationFrame(()=>window.scrollTo(0,history.state?.scroll||0));});}).catch(error=>{if(version===renderVersion)UI.failure(content,{I,message:'error.calc',error,retry:()=>affiliationScreen(params),id:'affiliation-screen-retry'});});
  }
  function quizScreen(){
    active=null;profile=null;content.innerHTML=UI.state({kind:'loading',message:t('loading.label')});const owner=renderVersion;
    groupSnapshot().then(data=>{if(owner!==renderVersion)return;if(!quiz)quiz=window.CharacterQuiz.create({content,catalog,groupData:data,I18n:I,esc,entityName,name,groupName,snapshot:manifest.files['catalog.json.gz'].sha256,projection:{eventsSha256:manifest.files['events.bin.gz'].sha256,linksSha256:manifest.files['links.bin.gz'].sha256}});return quiz.open();}).catch(error=>{if(owner===renderVersion)UI.failure(content,{I,error,retry:quizScreen,id:'quiz-screen-retry'});});
  }
  function pairScreen(params){
    active=null;profile=null;
    content.innerHTML=UI.state({kind:'loading',message:t('loading')});if(!workerReady)return;
    const version=renderVersion;
    groupSnapshot().then(data=>{if(version!==renderVersion)return;if(!pairs)pairs=window.CharacterPairs.create({content,catalog,data,I18n:I,task,name,entityName,groupName,searchIndex,date,stamp,fmt,esc});pairs.open(params);}).catch(error=>{if(version===renderVersion)UI.failure(content,{I,error,retry:()=>pairScreen(params),id:'pair-screen-retry'});});
  }
  function conditionSearchScreen(params){
    active=null;profile=null;content.innerHTML=UI.state({kind:'loading',message:t('loading.label')});if(!workerReady)return;
    const version=renderVersion;
    Promise.all([groupSnapshot(),loadOverviewData(false)]).then(async([data,metadata])=>{
      if(version!==renderVersion)return;
      if(!conditionSearch)conditionSearch=window.CharacterConditionSearch.create({content,catalog,data,metadata,I18n:I,task,name,entityName,groupName,searchIndex,fmt,esc,snapshotId:manifest.files['catalog.json.gz'].sha256});
      await conditionSearch.open(params);if(version===renderVersion)requestAnimationFrame(()=>window.scrollTo(0,history.state?.scroll||0));
    }).catch(error=>{if(version===renderVersion)UI.failure(content,{I,error,retry:()=>conditionSearchScreen(params),id:'condition-screen-retry'});});
  }
  function relationScreen(params){
    active=null;profile=null;content.innerHTML=UI.state({kind:'loading',message:t('loading.label')});if(!workerReady)return;
    if(!relations)relations=window.CharacterRelations.create({content,catalog,I18n:I,task,name,entityName,esc,snapshotId:manifest.files['catalog.json.gz'].sha256});
    const version=renderVersion;Promise.resolve(relations.open(params)).then(()=>{if(version===renderVersion)requestAnimationFrame(()=>window.scrollTo(0,history.state?.scroll||0));}).catch(error=>{if(version===renderVersion)UI.failure(content,{I,error,retry:()=>relationScreen(params),id:'relation-screen-retry'});});
  }
  function rankingScreen(params){
    active=null;profile=null;
    if(!workerReady){content.innerHTML=UI.state({kind:'loading',message:t('loading')});return;}
    if(!rankings)rankings=window.CharacterRankings.create({content,catalog,I18n:I,task,name,entityName,costumeName,groupName,searchIndex,studentFilters:directoryFilters,date,stamp,fmt,esc,getDuration:UI.windowDays,setDuration:UI.windowDays,provenance:{catalog:manifest.files?.['catalog.json.gz']?.sha256,events:manifest.files?.['events.bin.gz']?.sha256,links:manifest.files?.['links.bin.gz']?.sha256}});
    const version=renderVersion,origin=sessionStorage.getItem('characters.returnURL')||sessionStorage.getItem('characters.originURL'),scroll=history.state?.scroll??(location.hash===origin?Number(sessionStorage.getItem('characters.rankingsScroll'))||0:0);
    Promise.resolve(rankings.open(params)).then(revealed=>{if(!revealed&&version===renderVersion&&readRoute().path==='/rankings')requestAnimationFrame(()=>window.scrollTo(0,scroll));});
  }
  function disposeView(){cancelProfilePNG();quiz?.dispose();rankings?.dispose();affiliations?.dispose();pairs?.dispose();conditionSearch?.dispose();relations?.dispose();groups?.dispose();comparisons?.dispose();overview?.dispose();seriesTimeline?.dispose();seriesTimeline=null;disposeProfileStories();const calendar=document.querySelector('dialog.calendar');if(calendar){if(calendar.open)calendar.close();calendar.remove();}++renderVersion;++queryVersion;++seriesVersion;++rankSeriesVersion;workerTasks?.cancelView();seriesHover.clear();rankSeries=null;series=null;secondarySeries=null;result=null;active=null;profile=null;seriesSelected=null;seriesPointer=null;}
  function render(){if(!catalog)return;if(quiz?.leaving()){++quizNavigation;quiz.beforeLeave();}else if(quiz?.running()&&readRoute().path!=='/quiz'){const intent=++quizNavigation;quiz.beforeLeave().then(yes=>{if(intent!==quizNavigation)return;if(yes)render();else{UI.replaceState(history.state,'',quiz.mountURL());applyShell();}});return;}disposeView();applyShell();setMenu(false);const r=readRoute(),match=r.path.match(/^\/character\/([^/]+)$/),c=match?catalog.characters.find(x=>x.id===decodeURIComponent(match[1])):null;if(workerFailure&&(c||['/groups','/groups/profile','/compare','/compare/results','/overview','/rankings','/pairs','/affiliations','/search','/relations'].includes(r.path))){UI.failure(content,{I,message:'error.calc',error:workerFailure,retry:start,id:'worker-retry'});return;}if(['/groups','/groups/profile','/compare','/compare/results'].includes(r.path))groupScreen(r.p,r.path);else if(r.path==='/overview')overviewScreen(r.p);else if(r.path==='/rankings')rankingScreen(r.p);else if(r.path==='/affiliations')affiliationScreen(r.p);else if(r.path==='/pairs')pairScreen(r.p);else if(r.path==='/search')conditionSearchScreen(r.p);else if(r.path==='/relations')relationScreen(r.p);else if(r.path==='/quiz')quizScreen();else {if(r.path==='/')homeScreen();else if(/^\/(reports|methods|guide)\//.test(r.path))documentScreen(pages.find(page=>r.path==='/'+page.section+'/'+page.slug));else if(c){if(c.enabled===false)pendingProfile(c);else{if(pendingProfileOrigin){UI.replaceState({...history.state,profileOrigin:pendingProfileOrigin},'',location.href);pendingProfileOrigin=null;}profileScreen(c);}}else directories();requestAnimationFrame(()=>window.scrollTo(0,history.state?.scroll||0));}}
  async function start(){if(starting)return;starting=true;workerFailure=null;try{disposeView();workerTasks?.dispose();workerTasks=null;workerReady=false;overviewInitPromise=null;overviewDataPromise=null;groupDataPromise=null;overview=null;rankings=null;affiliations=null;pairs=null;groups=null;comparisons=null;conditionSearch=null;relations=null;await I.load();I.set('ko');applyShell();content.innerHTML=UI.state({kind:'loading',message:t('loading'),detail:t('loading.hint')});const responses=await Promise.all([fetch('data/characters/manifest.json',{cache:'no-cache'}),fetch('data/site.json',{cache:'no-cache'}),fetch('content/pages.json',{cache:'no-cache'}),fetch('data/school_colors.json',{cache:'no-cache'})]);const failed=responses.find(response=>!response.ok);if(failed)throw Error('HTTP '+failed.status);[manifest,site,pages,schoolPalette]=await Promise.all(responses.map(response=>response.json()));catalog=await compressedJSON(snapshotPath('catalog.json.gz'));const groupData=await groupSnapshot();searchIndex=window.CharacterSearch.build(catalog.characters,I.aliases,groupData.groups,I.strings);directoryFilters=window.CharacterFilters.create({catalog,data:groupData,I,groupName,searchIndex,esc});worker=new Worker('assets/characters_worker.js?v=00270277131c');workerTasks=window.CharacterTasks.create(worker,{onError:error=>{workerReady=false;workerFailure=error;disposeView();UI.failure(content,{I,message:'error.calc',error,retry:start,id:'worker-retry'});}});render();const loaded=await task('load',{manifest,catalog,base:new URL('data/characters/',location.href).href,bounds:[catalog.scope.startTimestamp,catalog.scope.endTimestamp]});fixed=loaded.fixed;workerReady=true;if(['/rankings','/pairs','/overview','/groups','/groups/profile','/compare','/compare/results','/affiliations','/search','/relations'].includes(readRoute().path))render();else if(active){renderFixed();loadSeries();query();}}
    catch(error){workerFailure=error;workerReady=false;workerTasks?.dispose();UI.failure(content,{I,message:error.message==='DECOMPRESSION_UNSUPPORTED'?'error.decompress':'error.load',error,retry:start,id:'startup-retry'});}finally{starting=false;}}
  document.getElementById('language').onchange=e=>{I.set(e.target.value);render();};document.getElementById('menu-toggle').onclick=()=>setMenu(!document.getElementById('sidebar').classList.contains('is-open'));document.getElementById('menu-close').onclick=()=>setMenu(false);document.addEventListener('keydown',e=>{if(e.key==='Escape')setMenu(false);});document.addEventListener('click',e=>{const link=e.target.closest('a[href^="#/"]');if(link?.closest('#sidebar')&&!e.ctrlKey&&!e.metaKey&&!e.shiftKey&&!e.altKey&&(!e.button||e.button===0)){e.preventDefault();pendingProfileOrigin=null;if(readRoute().path.startsWith('/compare'))comparisons?.snapshot?.();UI.replaceState({...history.state,scroll:scrollY},'',location.href);const path=link.getAttribute('href').split('?')[0];history.pushState({scroll:0,homeImage:null},'',path+'?fresh=1');render();return;}if(e.target.closest('a[href^="#/character/"]')){pendingProfileOrigin=location.hash;if(['/rankings','/pairs','/characters','/overview','/groups/profile','/affiliations','/search','/relations'].includes(readRoute().path))sessionStorage.setItem('characters.originURL',location.hash);UI.replaceState({...history.state,scroll:scrollY},'',location.href);}});
  let routeRenderPending=false,popstateDestination=null;
  const scheduleRouteRender=event=>{
    // Native fragment navigation emits popstate and then hashchange, possibly
    // in different frames. Rendering may canonicalize the URL between them.
    // Match the original event destination, not that subsequently replaced URL.
    if(event?.type==='popstate')popstateDestination=location.href;
    else if(event?.type==='hashchange'&&popstateDestination===(event.newURL||location.href)){
      popstateDestination=null;return;
    }else popstateDestination=null;
    if(routeRenderPending)return;
    routeRenderPending=true;
    requestAnimationFrame(()=>{routeRenderPending=false;render();});
  };
  window.addEventListener('hashchange',scheduleRouteRender);window.addEventListener('popstate',scheduleRouteRender);let resizeTimer;window.addEventListener('resize',()=>{clearTimeout(resizeTimer);resizeTimer=setTimeout(()=>{if(active&&result){for(const card of document.querySelectorAll('#metric-grid .metric-card'))card.style.minHeight='';for(const key of metricKeys())drawDistribution(key);sizeCoappearance();}if(series&&active)drawSeries();if(readRoute().path==='/overview')overview?.resize();if(readRoute().path==='/rankings')rankings?.resize?.();},150);});
  start();
})();
