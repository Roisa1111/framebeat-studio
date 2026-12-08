// Adapted from the skill's 17_ink recipe: textured xuan paper, ink wash and dry brush.
CLIPS.ink_river = {
  draw(c,t,{W,H,data}){
    const phase = t + data.phase;
    c.drawImage(PAINT.texture('river-paper','#ede2c8',{scale:.004,amt:8,grain:6,seed:51}),0,0);
    const shore = [[-80,458],[85,392],[142,412],[269,265],[328,285],[461,133],[529,220],[602,192],[728,313],[796,299],[941,462],[1320,480]];
    const bank = [[-80,506],[136,504],[299,443],[392,458],[488,391],[567,461],[723,522],[977,563],[1350,557]];
    function wash(key,points,color,opacity){
      PAINT.inkWash(c,key,Math.min(1,.7+t*.25),g=>{
        g.fillStyle=color;
        const shape=U.poly([...points,[W+90,H-100],[-90,H-90]]);
        g.fill(shape);
      },{halo:15,alpha:opacity});
    }
    wash('far-shore',shore,'#88866a',.56);
    c.fillStyle='#bd573d';
    c.beginPath();c.arc(934,217,42,0,Math.PI*2);c.fill();
    wash('near-shore',bank,'#827a5b',.29);
    for(let i=0;i<9;i++){
      const x=(phase*(12+i)+i*163)%1500-80,y=492+i*19;
      PAINT.brush(c,[[x-120,y],[x,y-5],[x+120,y-2]],{w:3+i%3,tone:.13,dry:.68,seed:i,col:[74,72,59]});
    }
    const x=230+(phase*45)%730,y=551+Math.sin(phase*2)*6;
    c.save();c.translate(x,y);c.rotate(.018*Math.sin(phase*3));
    c.fillStyle='#413427';c.fill(new Path2D('M-114 3 Q0 26 125 0 Q99 36 52 46 Q-77 48 -114 3Z'));
    c.fillStyle='#97744c';c.fill(new Path2D('M-58 14 Q-42 -46 -3 -52 Q46 -54 66 14Z'));
    PAINT.brush(c,[[-66,17],[-43,-31],[-3,-53],[35,-37],[69,15]],{w:7,seed:3});
    PAINT.brush(c,[[70,-12],[95,20],[118,59]],{w:5,seed:6});
    c.restore();
    if(data.caption){
      TY.text(c,data.caption,W/2,H-58,{size:34,color:'#40362b',fam:'serif'});
    }
  },
};
