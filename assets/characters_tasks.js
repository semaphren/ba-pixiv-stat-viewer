/* Bound worker traffic: obsolete views must not build a computation backlog. */
(function(root){
  'use strict';
  function create(worker,{onError=()=>{}}={}){
    const jobs=new Map(),waiting=new Map(),running=new Set(),lanes=new Map();
    let nextId=0,closed=false;
    const durable=type=>type==='load'||type==='overviewInit';
    const abort=()=>Object.assign(new Error('REQUEST_SUPERSEDED'),{name:'AbortError'});
    function settle(id,error,result){
      const job=jobs.get(id);if(!job)return;
      jobs.delete(id);if(lanes.get(job.lane)===id)lanes.delete(job.lane);
      if(waiting.get(job.lane)===id)waiting.delete(job.lane);
      job.message=null;
      error?job.reject(error):job.resolve(result);
    }
    function fail(error){
      if(closed)return;closed=true;
      for(const id of [...jobs.keys()])settle(id,error);
      waiting.clear();running.clear();lanes.clear();
      worker.onmessage=worker.onerror=worker.onmessageerror=null;
      worker.terminate?.();onError(error);
    }
    function pump(){
      while(!closed&&running.size<2&&waiting.size){
        const [lane,id]=waiting.entries().next().value;waiting.delete(lane);
        const job=jobs.get(id);if(!job)continue;
        running.add(id);
        try{worker.postMessage(job.message);job.message=null;}
        catch(error){running.delete(id);settle(id,error);}
      }
    }
    worker.onmessage=event=>{
      const {id,error,result}=event.data;
      // Late messages from superseded jobs release their slot, not their view.
      if(!running.delete(id))return;
      settle(id,error?new Error(error):null,result);pump();
    };
    worker.onerror=event=>fail(new Error(event.message||'WORKER_FAILED'));
    worker.onmessageerror=()=>fail(new Error('WORKER_MESSAGE_FAILED'));
    function run(type,payload={}){
      if(closed)return Promise.reject(new Error('WORKER_UNAVAILABLE'));
      const lane=type==='series'?type+':'+(payload.context?.rating||'all'):type;
      const previous=lanes.get(lane);if(previous!=null)settle(previous,abort());
      const id=++nextId;
      return new Promise((resolve,reject)=>{
        // Queued inputs retain call-time semantics, just like postMessage.
        const input={...payload,id,type};
        const message=typeof structuredClone==='function'?structuredClone(input):JSON.parse(JSON.stringify(input));
        jobs.set(id,{lane,type,message,resolve,reject});lanes.set(lane,id);waiting.set(lane,id);pump();
      });
    }
    function cancelView(){
      for(const [id,job] of jobs)if(!durable(job.type))settle(id,abort());
      pump();
    }
    function dispose(){
      if(closed)return;closed=true;
      for(const id of [...jobs.keys()])settle(id,abort());
      waiting.clear();running.clear();lanes.clear();
      worker.onmessage=worker.onerror=worker.onmessageerror=null;worker.terminate?.();
    }
    return {run,cancelView,dispose};
  }
  root.CharacterTasks={create};
})(typeof globalThis!=='undefined'?globalThis:this);
