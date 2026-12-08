export const templates = [
  {id:'ink_river',name:'水墨渡船',detail:'宣纸晕染、墨山与逐水漂移的船',cover:'/templates/ink_river.jpg'},
  {id:'y1_kurzgesagt',name:'轨道叙事',detail:'扁平节点依次亮起，镜头沿线索深入',cover:'/templates/y1_kurzgesagt.jpg'},
  {id:'art', name:'艺术画面', detail:'分层画面与镜头运动',cover:'/art/09_postimp.webp'},
  {id:'y5_kinetic_type', name:'动态文字', detail:'主词砸入，色带随切点推进',cover:'/templates/y5_kinetic_type.jpg'},
  {id:'y3_whiteboard', name:'白板手绘', detail:'图标逐笔出现，镜头沿线索移动',cover:'/templates/y3_whiteboard.jpg'},
  {id:'t1_3b1b', name:'声音曲线', detail:'3Blue1Brown 曲线随音量变形',cover:'/templates/t1_3b1b.jpg'},
];
const sampleEnergy=[.05,.16,.12,.08,.21,.32,.17,.13,.08,.22,.16,.3,.11,.13,.28,.32];
export function shotSpec(p,s,length){
  const duration=length/24;
  const title=s.title, detail=s.caption;
  const energy=p.energy||sampleEnergy;
  const values=Array.from({length:16},(_,i)=>energy[Math.min(energy.length-1,Math.floor((s.from+i*(length-1)/15)*10/24))]??0);
  let cues, data;
  if(p.templateId==='ink_river'){
    data={phase:s.from/24,caption:detail};
    cues=[];
  }else if(p.templateId==='y1_kurzgesagt'){
    data={center:title,center_style:{shape:'hex',ring:true},flow:true};
    cues=[{at:duration*.12,kind:'point',text:detail||'起调'},{at:duration*.31,kind:'point',text:'回响'},{at:duration*.48,kind:'enter',data:{index:1},dur:Math.min(1.4,duration*.4)}];
  }else if(p.templateId==='y5_kinetic_type'){
    cues=[{at:0,kind:'title',text:title,sub:detail},{at:duration*.55,kind:'highlight',data:{word:[...title].slice(0,2).join('')}}];
  }else if(p.templateId==='y3_whiteboard'){
    const icon=s.icon||'clock';
    cues=[{at:0,kind:'draw',text:title,data:{icon}},{at:duration*.45,kind:'point',text:detail||title}];
  }else{
    cues=[{at:0,kind:'line',text:'音量',data:{values:values.slice(0,8)}},{at:duration*.15,kind:'title',text:title},{at:duration*.5,kind:'line',text:'音量',data:{values:values.slice(8)}},...(detail?[{at:duration*.6,kind:'point',text:detail}]:[])];
  }
  const [bg,sub,surface,accent,ink]=p.palette;
  return {grammar:p.templateId,width:1280,height:720,fps:24,duration,data,theme:{bg,surface,ink,sub,accent,accent2:surface},cues};
}
