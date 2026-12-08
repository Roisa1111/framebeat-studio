import React from 'react';
import {AbsoluteFill,Audio,Img,Sequence,useCurrentFrame} from 'remotion';
import {TemplateShot} from './TemplateShot';
function Shot({s,p,length}){
  const t=useCurrentFrame()/Math.max(1,length-1);
  const zoom=s.motion==='push'?1.04+t*.24:s.motion==='pull'?1.28-t*.24:1.12;
  const shift=(s.motion==='left'?-1:s.motion==='right'?1:0)*(t-.5)*9;
  return <AbsoluteFill style={{overflow:'hidden',background:'#171719'}}>
    <Img src={p.cover} style={{width:'100%',height:'100%',objectFit:'cover',objectPosition:s.focus+'% 50%',transformOrigin:s.focus+'% 50%',transform:'translateX('+shift+'%) scale('+zoom+')'}}/>
    <svg viewBox="0 0 1280 720" style={{position:'absolute',inset:0,width:'100%',height:'100%'}}>{s.paths.map((d,i)=><path key={i} d={d} fill={p.palette[i%p.palette.length]} opacity=".84"/>)}</svg>
    {s.caption&&<div style={{position:'absolute',bottom:54,width:'100%',textAlign:'center',font:'bold 36px sans-serif',color:'white',textShadow:'0 2px 8px #000'}}>{s.caption}</div>}
  </AbsoluteFill>
}
export function Movie({p}){
 return <AbsoluteFill>{p.audio&&<Audio src={p.audio} trimBefore={Math.round(p.offset*24)}/>}{p.scenes.map((s,i)=>{
   const length=(p.scenes[i+1]?.from??p.frames)-s.from;
   return <Sequence key={i} from={s.from} durationInFrames={length}>{p.templateId && p.templateId!=='art'?<TemplateShot s={s} p={p} length={length}/>:<Shot s={s} p={p} length={length}/>}</Sequence>
 })}</AbsoluteFill>
}
