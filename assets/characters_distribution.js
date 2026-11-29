/* Descending rank-value curve. Positions use competition rank / cohort size. */
(function(root){
  'use strict';
  function build(input,selected){
    const values=input.filter(Number.isFinite).sort((a,b)=>b-a),count=values.length;
    if(!count)return null;
    const available=Number.isFinite(selected),rank=available?1+values.filter(value=>value>selected+1e-8).length:null;
    return {count,nodes:values.map((value,index)=>({value,rank:index+1,percentile:100*(index+1)/count})),
      maxValue:Math.max(values[0],available?selected:0,0),selected:available?selected:null,
      rank,percentile:available?100*rank/count:null};
  }
  root.CharacterDistribution={build};
})(typeof globalThis!=='undefined'?globalThis:this);
