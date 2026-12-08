import React,{useLayoutEffect,useMemo,useRef,useState} from 'react';
import {cancelRender,continueRender,delayRender,useCurrentFrame} from 'remotion';
import inkRiver from './huashu/ink-river.js?raw';
import runtime from './huashu/runtime.js?raw';
import {shotSpec} from '../shared/templates';

export function TemplateShot({s,p,length}){
  const frame=useCurrentFrame(),current=useRef(frame),iframe=useRef(null);
  const [handle]=useState(()=>delayRender('加载花叔模板'));
  const html=useMemo(()=>{
    const spec=JSON.stringify(shotSpec(p,s,length)).replace(/</g,'\\u003c');
    return '<!doctype html><meta charset="utf-8"><style>html,body,canvas{margin:0;width:100%;height:100%;overflow:hidden;display:block}</style><canvas id="c"></canvas><script>window.onerror=(msg)=>window.__bootFailed=String(msg);window.CLIP_SPEC='+spec+';</script><script>'+runtime.replace('boot().catch',inkRiver+'\nboot().catch').replace(/<\/script/gi,'<\\/script')+'</script>';
  },[s,p,length]);
  useLayoutEffect(()=>{
    current.current=frame;
    const win=iframe.current?.contentWindow;
    if(win?.__ready)win.renderFrame(frame/24);
  },[frame,html]);
  async function ready(){
    const win=iframe.current.contentWindow;
    const deadline=performance.now()+10000;
    while(iframe.current?.contentWindow===win && !win.__ready && !win.__bootFailed && performance.now()<deadline){
      await new Promise(resolve=>setTimeout(resolve,16));
    }
    if(iframe.current?.contentWindow!==win)return;
    if(!win.__ready){cancelRender(new Error(win.__bootFailed||'花叔模板未能加载'));return}
    win.renderFrame(current.current/24);continueRender(handle);
  }
  useLayoutEffect(()=>()=>continueRender(handle),[handle]);
  const t=frame/Math.max(length-1,1);
  const zoom=s.motion==='push'?1+t*.07:s.motion==='pull'?1+(1-t)*.07:1;
  const pan=s.motion==='left'||s.motion==='right';
  const shift=pan?(s.motion==='left'?-1:1)*(t-.5)*4:0;
  return <iframe title="花叔动画画面" ref={iframe} onLoad={ready} srcDoc={html} style={{width:'100%',height:'100%',border:0,pointerEvents:'none',transform:'translateX('+shift+'%) scale('+(pan?1.05:zoom)+')'}}/>;
}
