/* CSV strings are authoritative; language changes never change identity IDs. */
(function () {
  'use strict';
  function parse(text) {
    const rows = []; let row = [], cell = '', quoted = false;
    for (let i=0;i<text.length;i++) {
      const c=text[i];
      if(c==='"') {if(quoted&&text[i+1]==='"'){cell+='"';i++;}else quoted=!quoted;}
      else if(c===','&&!quoted){row.push(cell);cell='';}
      else if((c==='\n'||c==='\r')&&!quoted){if(c==='\r'&&text[i+1]==='\n')i++;row.push(cell);if(row.some(Boolean))rows.push(row);row=[];cell='';}
      else cell+=c;
    }
    row.push(cell);if(row.some(Boolean))rows.push(row);return rows;
  }
  const api={language:localStorage.getItem('characters.language')||'ko',strings:new Map(),aliases:new Map(),parse,
    async load(){await Promise.all([['ui',this.strings],['search_aliases',this.aliases]].map(async([file,target])=>{const response=await fetch('locales/'+file+'.csv',{cache:'no-cache'});if(!response.ok)throw Error('CSV '+file+' '+response.status);const rows=parse(await response.text()),head=rows.shift();if(head?.join(',')!=='STRING_KEY,ko,ja,en')throw Error('Invalid CSV header: '+file);target.clear();for(const row of rows)target.set(row[0],Object.fromEntries(head.slice(1).map((lang,i)=>[lang,row[i+1]||''])));}));},
    t(key,params={},fallback=''){const row=this.strings.get(key)||{},text=row[this.language]||row.ko||fallback||key;return text.replace(/\{(\w+)\}/g,(_,name)=>params[name]??'{'+name+'}');},
    set(lang){this.language=['ko','ja','en'].includes(lang)?lang:'ko';localStorage.setItem('characters.language',this.language);document.documentElement.lang=this.language;},
    number(value,digits=1,minimum=0){if(value==null||!Number.isFinite(value))return '—';minimum=Math.max(minimum,digits===1?1:0);if(value!==0&&Math.abs(value)<.05)digits=2;digits=Math.max(digits,minimum);return new Intl.NumberFormat(this.language,{minimumFractionDigits:minimum,maximumFractionDigits:digits}).format(value);}
  };
  window.CharacterI18n=api;
})();
