/* Draw every memorial once per shuffled bag, then return to the cover. */
(function(root,factory){'use strict';const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;root.CharacterHome=api;})(typeof globalThis!=='undefined'?globalThis:this,function(){
  'use strict';
  function createBag(images,{storage=null,random=Math.random,key='home.imageBag'}={}){
    const pool=[...new Set(images||[])],allowed=new Set(pool);
    let order=[],index=-1;
    try{
      const saved=JSON.parse(storage?.getItem(key)||'null');
      if(saved&&Number.isInteger(saved.index)&&saved.index>=0&&saved.index<pool.length&&Array.isArray(saved.order)&&saved.order.length===pool.length&&new Set(saved.order).size===pool.length&&saved.order.every(image=>allowed.has(image))){order=saved.order;index=saved.index;}
    }catch(_){}
    return {
      get current(){return order[index]??null;},
      get length(){return pool.length;},
      next(){
        if(index===pool.length-1){order=[];index=-1;}
        else if(pool.length){
          if(index===-1){order=pool.slice();for(let i=order.length-1;i>0;i--){const j=Math.floor(random()*(i+1));[order[i],order[j]]=[order[j],order[i]];}}
          index++;
        }
        try{storage?.setItem(key,JSON.stringify({order,index}));}catch(_){}
        return order[index]??null;
      }
    };
  }
  return {createBag};
});
