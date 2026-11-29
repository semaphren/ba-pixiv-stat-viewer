/* Shared school order and school-local club density/name order. */
(function(root,factory){'use strict';const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;root.CharacterAffiliations=api;})(typeof globalThis!=='undefined'?globalThis:this,function(){
  'use strict';
  const schools=['Abydos','Gehenna','Millennium','Trinity','Hyakkiyako','Shanhaijing','RedWinter','Valkyrie','SRT','Arius','Highlander','WildHunt','Odyssey','Schale','GeneralStudentCouncil'];
  function schoolOf(character){
    if(character?.school?.id)return character.school;
    const council=character?.clubs?.find(club=>club.id==='club:aa2f81378403');
    // Presentation grouping from the recorded organization; keep source fields intact.
    return council?{id:'GeneralStudentCouncil',names:council.names,sourceClub:council.id}:character?.school;
  }
  function create(characters,{label,collator,includeNPC=true}){
    const counts=new Map(),eligible=characters.filter(c=>c.enabled!==false&&(includeNPC||c.playable));
    for(const c of eligible)for(const club of c.clubs||[]){const key=(schoolOf(c)?.id||'')+'\0'+club.id;counts.set(key,(counts.get(key)||0)+1);}
    function school(a,b){const x=a?.id,y=b?.id;if(!x||!y)return x?-1:y?1:0;const i=schools.indexOf(x),j=schools.indexOf(y);return (i<0?schools.length:i)-(j<0?schools.length:j)||collator.compare(label(a,'school'),label(b,'school'))||collator.compare(x,y);}
    function club(a,b,schoolID=''){if(!a?.id||!b?.id)return a?.id?-1:b?.id?1:0;return (counts.get(schoolID+'\0'+b.id)||0)-(counts.get(schoolID+'\0'+a.id)||0)||collator.compare(label(a,'club'),label(b,'club'))||collator.compare(a.id,b.id);}
    function primary(c){return (c.clubs||[]).slice().sort((a,b)=>club(a,b,schoolOf(c)?.id||''))[0];}
    function students(a,b,mode='schoolClub',descending=false){
      const direction=descending?-1:1,x=schoolOf(a)?.id,y=schoolOf(b)?.id;
      if(!x||!y){const missing=x?-1:y?1:0;if(missing)return missing;}
      const schoolOrder=school(schoolOf(a),schoolOf(b));if(schoolOrder)return direction*schoolOrder;
      if(mode==='school')return 0;const u=primary(a),v=primary(b);if(!u?.id||!v?.id)return u?.id?-1:v?.id?1:0;
      return direction*club(u,v,schoolOf(a)?.id||'');
    }
    return {school,club,primary,students};
  }
  return {schools,schoolOf,create};
});
