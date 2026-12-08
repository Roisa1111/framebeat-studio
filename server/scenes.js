import {direct} from './agent.js';
const motions=['push','pull','left','right','still'];
const labels=['开场','铺陈','渐近','转折','回望','尾声'];
export function rhythm(levels,offset,frames){
  const count=Math.max(1,Math.min(6,Math.floor(frames/60))), cuts=[0];
  for(let i=1;i<count;i++){
    const center=frames*i/count, window=frames/count*.22;
    let best=Math.round(center),score=-Infinity;
    for(let f=Math.ceil(center-window);f<=center+window;f++){
      const k=Math.floor((offset+f/24)*10);
      const strength=(levels[k]||0)-(levels[k-1]||0)-Math.abs(f-center)*.0001;
      if(strength>score){score=strength;best=f}
    }
    cuts.push(best);
  }
  return cuts.map((from,i)=>({from,title:labels[i],motion:motions[i%4],caption:'',focus:[25,60,80,35,50,70][i],paths:[]}));
}
export async function plan(context,scenes,target){
  const answer=await direct({instruction:'Return JSON {"scenes":[...]} only. Use the supplied timeline, one object per shot in the same order. Fields: from (integer start frame at 24fps, first is 0), title (Chinese), caption (optional Chinese onscreen text), motion (push/pull/left/right/still), focus (0-100), paths (up to 12 SVG path d strings in 1280x720 coordinates, stylized silhouettes drawn over the artwork using its palette). Design visual motifs for the brief. For edits change only the selected shot.',templateGuidance:context.templateId && context.templateId!=='art'?'This Huashu animation template draws from title and caption. Write an evocative title up to 4 Chinese characters and a short supporting line up to 14 characters. Keep paths empty. For whiteboard choose icon clock, target or bulb.':'',...context,selected:target,scenes});
  if(!Array.isArray(answer.scenes)||answer.scenes.length!==scenes.length)throw Error('模型返回的镜头数量无效，请重试');
  const next=scenes.map((s,i)=>{
    if(target!=null && target!==i)return s;
    const a=answer.scenes[i];
    return {...s,icon:['clock','target','bulb'].includes(a.icon)?a.icon:s.icon,from:Math.round(Number(a.from)),title:String(a.title||s.title).slice(0,45),caption:String(a.caption||'').slice(0,80),motion:motions.includes(a.motion)?a.motion:s.motion,focus:Math.min(100,Math.max(0,Number(a.focus)||50)),paths:(Array.isArray(a.paths)?a.paths:[]).filter(p=>typeof p==='string'&&p.length<3000&&/^[MLHVCSQTAZmlhvcsqtaz0-9., +\-]+$/.test(p)).slice(0,12)};
  });
  if(next.some((s,i)=>!Number.isInteger(s.from)||s.from>=context.frames||(i?s.from<=next[i-1].from:s.from!==0)))throw Error('模型返回的镜头时间无效，请重试');
  return next;
}
