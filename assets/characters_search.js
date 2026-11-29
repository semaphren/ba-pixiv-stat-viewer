/* Search labels are independent of Pixiv tag matching and metric identities. */
(function () {
  'use strict';
  const normalize=value=>String(value??'').normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]/gu,'');
  function build(characters,aliasRows,groups=[],strings=new Map()){
    const records=new Map();
    const aliases=(kind,id)=>Object.values(aliasRows.get(kind+'.'+id)||{}).flatMap(value=>value.split('|')).map(normalize).filter(Boolean);
    for(const character of characters){
      const school=character.school||{},clubs=character.clubs||[];
      const labels=[...Object.values(character.names||{}).flatMap(names=>[names.given,names.full]),...Object.values(school.names||{}),...clubs.flatMap(club=>Object.values(club.names||{}))].filter(Boolean).map(normalize);
      for(const group of groups)if(group.members.some(m=>m.id===character.id))labels.push(...Object.values(strings.get(group.labelKey)||{}).filter(Boolean).map(normalize));
      if([1,2,3].includes(Number(character.year)))labels.push(...Object.values(strings.get('groups.year')||{ko:'{year}학년'}).filter(Boolean).map(label=>normalize(label.replace('{year}',character.year))));
      const alternate=new Set([...aliases('character',character.id),...clubs.flatMap(club=>aliases('club',club.id))]);
      records.set(character.id,{labels,alternate});
    }
    return {matches(id,query){
      query=normalize(query);
      if(!query)return true;
      const row=records.get(id);
      return !!row&&(row.labels.some(label=>label.includes(query))||[...row.alternate].some(alias=>alias.includes(query)));
    }};
  }
  window.CharacterSearch={normalize,build};
})();
