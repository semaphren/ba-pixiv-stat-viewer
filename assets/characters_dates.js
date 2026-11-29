/* Shared numeric date fields and explicitly opened calendars. */
(function(root,factory){'use strict';const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;root.CharacterDates=api;})(typeof globalThis!=='undefined'?globalThis:this,function(){
  'use strict';
  const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const digits=value=>String(value??'').replace(/[^0-9]/g,'').slice(0,8);
  const format=value=>digits(value).replace(/^(\d{4})(\d)/,'$1-$2').replace(/^(\d{4}-\d{2})(\d)/,'$1-$2');
  function caret(text,count){let pos=0,seen=0;while(pos<text.length&&seen<count){if(/[0-9]/.test(text[pos]))seen++;pos++;}return pos;}
  function parse(value,min,max){
    if(!/^[0-9]{8}$/.test(value))return null;
    const day=value.slice(0,4)+'-'+value.slice(4,6)+'-'+value.slice(6),time=Date.parse(day+'T00:00:00Z');
    return Number.isFinite(time)&&new Date(time).toISOString().slice(0,10)===day&&(!min||day>=min)&&(!max||day<=max)?day:null;
  }
  function field(id,label,value,I,disabled=false){return `<div class="field date-field"><label for="${esc(id)}">${esc(label)}</label><div class="date-control"><input id="${esc(id)}" type="text" inputmode="numeric" pattern="[0-9]{4}-[0-9]{2}-[0-9]{2}" maxlength="10" value="${format(value)}" placeholder="YYYY-MM-DD" title="${esc(I.t('calendar.input_hint'))}" aria-describedby="${esc(id)}-feedback" data-invalid-message="${esc(I.t('calendar.invalid'))}"${disabled?' disabled':''}><button id="${esc(id)}-calendar" type="button" class="calendar-button" aria-label="${esc(I.t('calendar.open',{label}))}" title="${esc(I.t('calendar.open',{label}))}"${disabled?' disabled':''}><svg viewBox="0 0 20 20" width="18" height="18" aria-hidden="true"><rect x="2.5" y="4" width="15" height="13" rx="1" fill="none" stroke="currentColor"/><path d="M6 2v5m8-5v5M3 9h14" fill="none" stroke="currentColor"/></svg></button></div><span class="date-feedback" id="${esc(id)}-feedback" role="status" hidden></span></div>`;}
  function bind(container,id,{getValue,bounds,onChange,onCalendar}){
    const input=container.querySelector('#'+id),button=container.querySelector('#'+id+'-calendar');
    const feedback=container.querySelector('#'+id+'-feedback');
    const clearFeedback=()=>{input.removeAttribute('aria-invalid');if(feedback){feedback.hidden=true;feedback.textContent='';}};
    const commit=()=>{const {min,max}=bounds(),next=parse(digits(input.value),min,max),previous=getValue();input.value=format(next||previous);if(!next){input.setAttribute('aria-invalid','true');if(feedback){feedback.textContent=input.getAttribute('data-invalid-message');feedback.hidden=false;}}else if(next!==previous){clearFeedback();onChange(next);}};
    input.oninput=()=>{clearFeedback();const start=input.selectionStart,text=input.value,clean=format(text);if(text!==clean){input.value=clean;if(start!=null){const pos=caret(clean,digits(text.slice(0,start)).length);input.setSelectionRange?.(pos,pos);}}};
    input.onbeforeinput=event=>{if(event.inputType==='insertText'&&event.data&&/[^0-9]/.test(event.data))event.preventDefault();};
    input.onpaste=event=>{const text=event.clipboardData?.getData('text');if(text==null)return;event.preventDefault();const value=digits(text);if(!value)return;clearFeedback();const start=input.selectionStart??0,end=input.selectionEnd??input.value.length,before=digits(input.value.slice(0,start)),after=digits(input.value.slice(end));input.value=format((before+value+after).slice(0,8));const pos=caret(input.value,Math.min(8,before.length+value.length));input.setSelectionRange?.(pos,pos);};
    input.onchange=commit;input.onblur=commit;
    input.onkeydown=event=>{if(event.key==='Enter'){event.preventDefault();commit();}else if(event.key?.length===1&&!/^[0-9]$/.test(event.key)&&!event.ctrlKey&&!event.metaKey)event.preventDefault();};
    button.onpointerdown=event=>event.preventDefault();
    button.onclick=()=>{commit();clearFeedback();onCalendar();};
  }
  function close(){const dialog=document.querySelector('dialog.calendar');if(dialog){if(dialog.open)dialog.close();dialog.remove();}}
  function statisticsPresets(catalog,I,end=false){return [...(end?[{id:'scope-end',date:catalog.scope.end,label:I.t('preset.latest')}]:[{id:'scope-start',date:catalog.scope.start,label:I.t('preset.game_first')},{id:'game-release',date:'2021-02-04',label:I.t('preset.release')}]),...(catalog.presets||[]).map(p=>({...p,label:I.t('preset.anniversary',{region:I.t('region.'+p.region),years:p.years})}))];}
  function open({value,min,max,presets=[],I,onSelect}){
    close();const dialog=document.createElement('dialog');dialog.className='calendar ui-dialog';dialog.setAttribute('aria-label',I.t('calendar.title'));
    let year=Number(value.slice(0,4)),month=Number(value.slice(5,7))-1;
    const firstYear=Number(min.slice(0,4)),lastYear=Number(max.slice(0,4)),option=(v,label,current)=>`<option value="${v}"${v===current?' selected':''}>${esc(label)}</option>`;
    const valid=day=>!!parse(digits(day),min,max);
    function draw(){
      const monthName=m=>new Intl.DateTimeFormat(I.language,{month:'long',timeZone:'UTC'}).format(new Date(Date.UTC(2024,m,1)));
      dialog.innerHTML=`<div class="calendar-header"><select id="calendar-year" aria-label="${esc(I.t('calendar.year'))}">${Array.from({length:lastYear-firstYear+1},(_,i)=>option(firstYear+i,firstYear+i,year)).join('')}</select><select id="calendar-month" aria-label="${esc(I.t('calendar.month'))}">${Array.from({length:12},(_,i)=>option(i,monthName(i),month)).join('')}</select><button id="calendar-close" type="button">${esc(I.t('calendar.close'))}</button></div><div class="calendar-grid" id="calendar-days"></div>${presets.length?`<p class="small">${esc(I.t('calendar.presets'))}</p><div class="preset-list">${presets.map(p=>`<button type="button" data-preset="${esc(p.date)}"${valid(p.date)?'':' disabled'}>${esc(p.label)} · ${esc(p.date)}</button>`).join('')}</div>`:''}`;
      let days='';for(let i=0;i<7;i++)days+=`<span>${esc(new Intl.DateTimeFormat(I.language,{weekday:'short',timeZone:'UTC'}).format(new Date(Date.UTC(2024,0,7+i))))}</span>`;
      days+='<span></span>'.repeat(new Date(Date.UTC(year,month,1)).getUTCDay());
      for(let day=1;day<=new Date(Date.UTC(year,month+1,0)).getUTCDate();day++){const v=year+'-'+String(month+1).padStart(2,'0')+'-'+String(day).padStart(2,'0');days+=`<button type="button" data-preset="${v}" class="${v===value?'selected':''}"${valid(v)?'':' disabled'}>${day}</button>`;}
      dialog.querySelector('#calendar-days').innerHTML=days;
      dialog.querySelector('#calendar-year').onchange=e=>{year=Number(e.target.value);draw();};dialog.querySelector('#calendar-month').onchange=e=>{month=Number(e.target.value);draw();};dialog.querySelector('#calendar-close').onclick=()=>dialog.close();
      for(const button of dialog.querySelectorAll('[data-preset]'))button.onclick=()=>{const day=button.dataset.preset;if(!valid(day))return;dialog.close();onSelect(day);};
    }
    document.body.append(dialog);draw();dialog.addEventListener('close',()=>dialog.remove());CharacterUI.dismissOnBackdrop(dialog);dialog.showModal();return dialog;
  }
  return {digits,format,parse,field,bind,open,close,statisticsPresets};
});
