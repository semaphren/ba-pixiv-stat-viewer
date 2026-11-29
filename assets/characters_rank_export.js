/* Shared rank-number export selection. Ties use ranks, never row offsets. */
(function(root,factory){'use strict';const api=factory(root);if(typeof module==='object'&&module.exports)module.exports=api;root.CharacterRankExport=api;})(typeof globalThis!=='undefined'?globalThis:this,function(root){
  'use strict';
  function select(rows,range){return range?.mode==='all'||!range?rows:rows.filter(row=>Number.isFinite(row.rank)&&row.rank>=range.from&&row.rank<=range.to);}
  function valid(from,to,max){return /^\d+$/.test(String(from))&&/^\d+$/.test(String(to))&&Number(from)>=1&&Number(to)<=max&&Number(from)<=Number(to);}
  const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  function options(I){return ['','top','all','custom'].map(value=>`<option value="${value}">${esc(I.t(value?'export.ranks.'+value:'actions.png'))}</option>`).join('');}
  function bind(element,{I,getMax,onExport}){
    let dialog=null,dead=false;
    function close(){if(dialog){const node=dialog;dialog=null;if(node.open)node.close();node.remove();}}
    element.onchange=()=>{const mode=element.value;element.value='';if(dead||!mode||element.disabled)return;if(mode==='all'){onExport({mode:'all'});return;}const max=getMax();if(!max)return;
      if(mode==='top'){onExport({mode:'range',from:1,to:10});return;}if(mode!=='custom')return;
      close();const node=root.document.createElement('dialog');dialog=node;node.className='calendar ui-dialog rank-export-dialog';node.setAttribute('aria-labelledby','range-title');
      node.innerHTML=`<form><div class="section-heading"><h2 id="range-title">${esc(I.t('export.ranks.custom'))}</h2><button type="button" id="range-close" aria-label="${esc(I.t('calendar.close'))}">${esc(I.t('calendar.close'))}</button></div><p>${esc(I.t('export.ranks.help',{max}))}</p><div class="settings-row"><label class="field"><span>${esc(I.t('export.ranks.from'))}</span><input id="range-from" type="number" inputmode="numeric" step="1" min="1" max="${max}" value="1" required></label><label class="field"><span>${esc(I.t('export.ranks.to'))}</span><input id="range-to" type="number" inputmode="numeric" step="1" min="1" max="${max}" value="${max}" required></label></div><p id="range-error" class="error" role="status"></p><button type="submit" id="range-save">${root.CharacterUI.action('actions.png',esc(I.t('actions.png')))}</button></form>`;
      root.document.body.appendChild(node);root.CharacterUI?.dismissOnBackdrop(node);
      const from=node.querySelector('#range-from'),to=node.querySelector('#range-to'),save=node.querySelector('#range-save'),error=node.querySelector('#range-error');
      const check=()=>{const ok=valid(from.value,to.value,max);save.disabled=!ok;error.textContent=ok?'':I.t('export.ranks.invalid',{max});for(const input of [from,to]){input.setAttribute('aria-invalid',String(!ok));input.setAttribute('aria-describedby','range-error');}to.min=String(Math.max(1,Math.min(max,Number(from.value)||1)));from.max=String(Math.max(1,Math.min(max,Number(to.value)||max)));return ok;};
      from.oninput=to.oninput=check;node.querySelector('#range-close').onclick=close;node.querySelector('form').onsubmit=e=>{e.preventDefault();if(!check())return;const range={mode:'range',from:Number(from.value),to:Number(to.value)};close();onExport(range);};node.addEventListener('close',()=>{if(dialog===node)dialog=null;node.remove();if(!dead&&element.isConnected)element.focus();},{once:true});node.showModal();from.focus();
    };
    return {close,dispose(){dead=true;close();element.onchange=null;}};
  }
  function label(I,range){return range?.mode==='range'?I.t('export.ranks.scope',{from:range.from,to:range.to}):I.t('export.ranks.all');}
  return {select,valid,options,bind,label};
});
