(function (global) {
  const pi = Math.PI;
  const tau = 2 * pi;
  const fract = v => v - Math.floor(v);
  const seed = i => fract(Math.sin(i * 127.1 + 79.3) * 43758.5453);
  const clamp = (n, a = 0, b = 1) => Math.max(a, Math.min(b, n));
  const smooth = n => clamp(n) ** 2 * (3 - 2 * clamp(n));
  const mix = (a, b, k) => a + (b - a) * k;
  const tone = (hex, alpha) => hex + Math.round(clamp(alpha) * 255).toString(16).padStart(2, '0');

  function fill(g, color, x, y, w, h) {
    g.fillStyle = color;
    g.fillRect(x, y, w, h);
  }
  function oval(g, x, y, rx, ry, color) {
    g.beginPath();
    g.ellipse(x, y, rx, ry, 0, 0, tau);
    g.fillStyle = color;
    g.fill();
  }
  function stroke(g, points, color, width) {
    g.strokeStyle = color;
    g.lineWidth = width;
    g.beginPath();
    points.forEach(([x,y], i) => i ? g.lineTo(x,y) : g.moveTo(x,y));
    g.stroke();
  }
  function polygon(points) {
    const p = new Path2D();
    points.forEach(([x,y], i) => i ? p.lineTo(x,y) : p.moveTo(x,y));
    p.closePath();
    return p;
  }
  function shape(g, path, color, outline, width = 1) {
    g.fillStyle = color;
    g.fill(path);
    if (outline) {
      g.strokeStyle = outline;
      g.lineWidth = width;
      g.stroke(path);
    }
  }
  function gradient(g, y0, y1, colors) {
    const ramp = g.createLinearGradient(0, y0, 0, y1);
    colors.forEach((color, i) => ramp.addColorStop(i / (colors.length - 1), color));
    return ramp;
  }
  function halo(g, x, y, r, colors) {
    const ramp = g.createRadialGradient(x, y, 0, x, y, r);
    colors.forEach((color, i) => ramp.addColorStop(i / (colors.length - 1), color));
    return ramp;
  }

  const textureTiles = new Map();
  function surface(g, density, color, mode, w, h) {
    const key = color + mode;
    if (!textureTiles.has(key)) {
      const c = document.createElement('canvas');
      c.width = c.height = 192;
      const ctx = c.getContext('2d');
      if (mode === 'dots') {
        for (let y = 2; y < 192; y += 6) for (let x = 2; x < 192; x += 6) {
          const radius = .55 + 1.1 * seed(x * y);
          oval(ctx, x + (y % 12 ? 0 : 2), y, radius, radius, color);
        }
      } else {
        for (let i = 0; i < 1450; i++) {
          const x = seed(i) * 192, y = seed(i * 7) * 192;
          ctx.globalAlpha = .1 + seed(i * 3) * .65;
          const marks = mode === 'wood' ? [4 + 21 * seed(i * 4), .35] : mode === 'fibers' ? [1 + 4 * seed(i * 4), .45] : [1, 1];
          fill(ctx, color, x, y, ...marks);
        }
      }
      textureTiles.set(key, c);
    }
    g.save();
    g.globalAlpha *= density;
    fill(g, g.createPattern(textureTiles.get(key), 'repeat'), 0, 0, w, h);
    g.restore();
  }

  function context(p, s, w, h, t, length) {
    const start = s.from / 24;
    const progress = smooth((t - start) / Math.max(.5, length));
    const step = p.styleId === 'pixel' || p.styleId === 'collage' ? Math.floor(t * 12) / 12 : t;
    const motion = s.motion === 'left' ? 1 : s.motion === 'right' ? -1 : 0;
    const shift = motion * (progress - .5) * .23;
    const scale = s.motion === 'push' ? 1 + progress * .18 : s.motion === 'pull' ? 1.18 - progress * .18 : 1;
    const focus = clamp((s.focus ?? 50) / 100, .15, .85) + shift;
    const floor = clamp(s.horizon ?? .6, .49, .73) * h;
    const beat = p.song?.beats?.findLast(v => v <= t);
    const pulse = beat == null ? .16 * Math.sin(t * 6) ** 8 : Math.exp((beat - t) * 14);
    const motionX = {pause: 0, drift: (progress - .5) * .10, cross: (progress - .5) * .48,
      arrive: (progress - 1) * .30, leave: progress * .43}[s.action] || 0;
    const phase = s.action === 'pause' ? 0 : step * 8;
    const kind = p.character?.kind || 'traveler';
    const x = w * clamp(focus + motionX, .12, .88);
    const y = kind === 'bird' ? floor - h * .18 + h * .033 * Math.sin(phase * .27) : floor + h * .19;
    const framing = s.framing === 'close' ? 2.18 : s.framing === 'medium' ? 1.45 : 1;
    const u = Math.min(w, h) / 450 * (.8 + (s.scale ?? .6) * .75) * scale * framing;
    return {p, s, w, h, t, length, step, progress, focus, floor, pulse, phase, kind, x, y, u, scale, shift, motif: s.motif || 'mountains',
      light: s.light ?? .6, intensity: s.intensity ?? .6, air: s.atmosphere || 'mist',
      colors: p.palette, custom: p.character?.paths};
  }

  function landscape(c, layer, rugged = .6, resolution = 45) {
    const {w, h, floor, focus, motif, scale, shift} = c;
    const base = floor + h * (.1 + layer * .095);
    const height = h * (motif === 'water' ? .065 : motif === 'mountains' ? .26 : .17) * scale / (1 + layer * .25);
    const points = Array.from({length: resolution + 1}, (_, i) => {
      const x = i / resolution;
      const phase = (x - focus - shift * layer) * 8.2 + layer * 2.3;
      const bump = .45 + .30 * Math.sin(phase) + rugged * (.13 * Math.sin(phase * 2.65) + .09 * Math.sin(phase * 6.1));
      return [x * w, base - bump * height];
    });
    return [...points, [w, h], [0, h]];
  }

  function plants(g, c, color, height, angular = false) {
    const {w,h,floor,step,shift} = c;
    for (let i = 0; i < 19; i++) {
      const bx = w * (fract(i * .382 + shift * .43));
      const by = floor + h * (.15 + .04 * seed(i));
      const size = height * (.48 + .52 * seed(i * 7));
      if (c.motif === 'forest') {
        const sway = Math.sin(step + i) * size * .032;
        stroke(g, [[bx,by], [bx + sway,by - size * .88]], color, Math.max(1, size / 21));
        for (let j = 0; j < 3; j++) {
          const y = by - size * (.54 + j * .16);
          shape(g, polygon([[bx + sway,y - size * .24], [bx + size * (.25 - .05 * j),y], [bx - size * (.26 - .05 * j),y]]), color);
        }
      } else if (angular && c.motif === 'city') {
        const width = w * (.026 + .02 * seed(i * 8));
        fill(g, color, bx, by - size, width, size);
        for (let j = 0; j < 4; j++) {
          if (seed(4 + j * i) > .35) fill(g, tone(c.colors[4], .65), bx + width * .28, by - size * (.85 - j * .15), width * .1, size * .055);
        }
      } else if (c.motif === 'arch' && i === 0) {
        const center = c.focus * w, half = Math.min(w * .21, size * .95);
        const p = new Path2D();
        p.moveTo(center - half, by);
        p.lineTo(center - half, by - size * .63);
        p.ellipse(center, by - size * .63, half, size * .53, 0, pi, tau);
        p.lineTo(center + half, by);
        g.lineWidth = size * .135;
        g.strokeStyle = color;
        g.stroke(p);
      }
    }
  }

  function ripples(g, c, color, etched = false) {
    const {w,h,floor,step} = c;
    for (let i = 0; i < 41; i++) {
      const x = fract(seed(i) + step * (.018 + .017 * seed(i * 9))) * w;
      const y = floor + h * (.15 + .27 * seed(i * 7));
      const length = w * (.016 + .09 * seed(i * 5));
      const end = Math.min(w, x + length);
      if (etched) {
        shape(g, polygon([[x,y], [end - length * .13,y - 1], [end,y], [x + length * .34,y + 1.4]]), color);
      } else stroke(g, [[x,y],[end,y]], color, 1 + seed(i) * h * .0016);
    }
  }

  function figure(g, c, mode, dark, light) {
    if (c.kind === 'none') return;
    const {x,y,u,phase,pulse} = c;
    const stride = Math.sin(phase) * 9;
    g.save();
    g.translate(x, y);
    g.scale(u, u);
    g.lineCap = 'round';
    g.lineJoin = 'round';
    const cut = mode === 'paper';
    const shadow = mode === 'shadow';
    const cartoon = mode === 'cartoon';
    const edge = cut ? c.colors[4] : undefined;
    const drawn = (points, color) => shape(g, polygon(points), color, edge, 1.5);
    const skin = cut ? c.colors[4] : shadow ? c.colors[1] : light;
    if (cartoon) g.scale(1 + pulse * .10, 1 - pulse * .10);
    if (c.custom?.length && !cartoon && !shadow) {
      g.translate(0, Math.sin(phase * .95) * 2);
      c.custom.forEach((d, i) => shape(g, new Path2D(d), i % 2 ? light : dark, edge, 1.7));
    } else if (c.kind === 'bird') {
      const wing = Math.sin(phase) * 17;
      drawn([[-29,wing],[-14,-7],[0,-1],[14,-8],[30,wing],[12,wing + 4],[0,5],[-12,wing + 4]], dark);
      oval(g, 4, -3, 5, 3, light);
    } else if (c.kind === 'boat') {
      g.rotate(Math.sin(c.step * 2.4) * .06);
      drawn([[-31,0],[31,-2],[21,9],[-19,12]], dark);
      drawn([[-3,-42],[-3,-4],[20,-8]], light);
      stroke(g, [[-2,-43],[-2,1]], dark, 2);
    } else {
      const coat = [[-9,-30], [8,-28], [15,0], [-16,1]];
      if (shadow) stroke(g, [[31,26],[8,-17],[10,-23]], dark, 1.4);
      for (const k of [-1,1]) {
        const heel = k * (5 + stride);
        if (cartoon) {
          g.beginPath();
          g.moveTo(-k * 5, -7);
          g.quadraticCurveTo(k * 14, 1, heel, 12);
          g.lineWidth = 3.9;
          g.strokeStyle = dark;
          g.stroke();
          oval(g, heel + 4, 12, 6.5, 3, dark);
        } else {
          stroke(g, [[k * 5,-5],[k * 8,5],[heel,13],[heel + 4,13]], dark, shadow ? 3.5 : 3);
          stroke(g, [[k * 7,-25],[k * 12,-16 + k * stride * .45],[k * 17,-20 + stride * .6]], dark, 3.5);
        }
      }
      if (shadow) {
        const panel = polygon(coat);
        for (const [px, py] of [[0,-22],[0,-15],[-4,-9],[4,-9],[-8,-3],[0,-3],[8,-3]]) {
          panel.moveTo(px + 1.7,py);
          panel.arc(px,py,1.7,0,tau);
        }
        g.fillStyle = light;
        g.fill(panel, 'evenodd');
        oval(g, 0,-36, 8,9, dark);
        oval(g, 4,-37, 1.4,1.2, c.colors[4]);
        oval(g,-8,-25,1.4,1.4,c.colors[4]);
      } else {
        drawn(coat, dark);
        oval(g,0,-37,cartoon ? 11 : 7.1,cartoon ? 10 : 8.6, skin);
        if (cartoon) {
          for (const dx of [-3,4]) {
            oval(g,dx,-39,2.2,4,dark);
            drawn([[dx,-39],[dx + 3,-41],[dx + 3,-38]], skin);
          }
          stroke(g,[[-3,-34],[2,-32],[6,-35]],dark,1.25);
        } else {
          drawn([[-10,-40],[-4,-48],[5,-47],[11,-38]],dark);
          stroke(g,[[-5,-29],[8,-23],[13 + stride,-23]],light,2.5);
        }
      }
    }
    g.restore();
  }

  let pixels;
  function pixel(g, c) {
    pixels ||= document.createElement('canvas');
    const ratio = 320 / Math.max(c.w,c.h);
    const w = Math.round(c.w * ratio), h = Math.round(c.h * ratio);
    if (pixels.width !== w || pixels.height !== h) {
      pixels.width = w; pixels.height = h;
    }
    const pg = pixels.getContext('2d');
    const d = context(c.p,c.s,w,h,c.step,c.length);
    const [night, hill, seam, gold, cream] = d.colors;
    fill(pg,night,0,0,w,h);
    for(let y=0;y<d.floor + h * .06;y+=1) {
      if(y > h * .28) {
        const block = Math.max(1, Math.round(5 - y / h * 6));
        for(let x=y%block;x<w;x+=block) fill(pg,hill,x,y,1,1);
      }
    }
    const mx = Math.round(d.focus * w), my = Math.round(h * .26), radius = Math.ceil(h * .12);
    for (let y=-radius;y<=radius;y++) {
      const side = Math.floor(Math.sqrt(radius ** 2 - y ** 2));
      fill(pg, y < radius * .58 ? gold : seam,mx-side,my+y,2*side+1,1);
    }
    for(let i=0;i<29;i++) fill(pg,cream,Math.round(seed(i)*w),Math.round(seed(i*21)*h*.39),i%7===0?2:1,1);
    for (let i=0;i<3;i++) {
      landscape(d,i,1.2,w-1).slice(0,w).forEach(([x,y]) => fill(pg,[hill,seam,night][i],Math.round(x),Math.floor(y),1,h));
    }
    plants(pg,d,hill,h*.27,true);
    for(let i=0;i<26;i++) fill(pg,i%3 ? hill : seam,Math.round(fract(seed(i)+d.step*.035)*w),Math.round(d.floor+h*(.18+.24*seed(i*77))),Math.floor(4+13*seed(i*4)),1);
    const x = Math.round(d.x), y = Math.round(d.y), flip = Math.floor(d.step * 8) % 2, size = Math.max(1, Math.round(c.u * ratio * 3));
    if(d.kind === 'traveler'){
      fill(pg,cream,x-2*size,y-10*size,4*size,3*size);
      fill(pg,gold,x-3*size,y-11*size,6*size,size);
      fill(pg,seam,x-3*size,y-7*size,6*size,5*size);
      fill(pg,cream,x-4*size,y-6*size,8*size,size);
      fill(pg,gold,x-(2+flip)*size,y-2*size,size,3*size);
      fill(pg,gold,x+(1+flip)*size,y-2*size,size,2*size);
    } else if(d.kind==='boat'){
      fill(pg,gold,x-6*size,y,13*size,size);
      for(let a=0;a<5;a++) fill(pg,cream,x,y-(a+1)*size,(6-a)*size,size);
    } else if(d.kind==='bird'){
      fill(pg,cream,x-4*size,y-(2+flip)*size,2*size,size);
      fill(pg,cream,x-2*size,y-(1+flip)*size,4*size,size);
      fill(pg,cream,x+2*size,y-(2+flip)*size,2*size,size);
    }
    g.save();
    g.imageSmoothingEnabled = false;
    g.drawImage(pixels,0,0,c.w,c.h);
    g.restore();
  }

  function collage(g,c) {
    const {w,h,floor,focus,step}=c;
    const [ink, tan, green, rose, paper]=c.colors;
    fill(g,paper,0,0,w,h);
    surface(g,.41,ink,'fibers',w,h);
    const frame = polygon([[.08*w,.08*h],[.936*w,.11*h],[.91*w,.92*h],[.065*w,.89*h]]);
    g.shadowColor = '#2f201971'; g.shadowBlur = h*.026; g.shadowOffsetY = h*.016;
    shape(g,frame,tan,paper,h*.017);
    g.shadowColor = 'transparent';
    g.save();g.clip(frame);
    const cutout = (x, y, span, height, color) => {
      const edge = new Path2D();
      edge.moveTo(x, y);
      edge.quadraticCurveTo(x + span * .19, y - height * .55, x + span * .34, y - height * .32);
      edge.quadraticCurveTo(x + span * .58, y - height, x + span * .72, y - height * .36);
      edge.quadraticCurveTo(x + span * .94, y - height * .49, x + span, y + height * .04);
      edge.lineTo(x + span * .10, y + height * .23);
      edge.closePath();
      g.shadowColor = '#2f20195f'; g.shadowBlur = h * .011; g.shadowOffsetY = h * .007;
      shape(g, edge, color, paper, h * .003);
      g.shadowColor = 'transparent';
    };
    cutout(w * .15, h * .28, w * .24, h * .13, '#e6d5b7');
    cutout(w * .59, h * .39, w * .32, h * .18, '#d3c49f');
    if (c.motif === 'eclipse' || c.s.lighting === 'moonlight') oval(g,focus*w,h*.31,h*.116,h*.116,paper);
    const wobble = (seed(Math.floor(step*12)+5)-.5)*h*.008;
    for(let i=0;i<3;i++) {
      const path=polygon(landscape(c,i,.7,94).map(([x,y],j)=>[x,y + (seed(j*17+i)-.5)*h*.014+wobble*i]));
      g.shadowColor='#33261c64';g.shadowBlur=h*.012;g.shadowOffsetY=h*.010;
      shape(g,path,[rose,green,ink][i],paper,h*.007);
    }
    g.shadowColor = 'transparent';
    plants(g,c,tan,h*.27,true);
    if(c.motif==='water'||c.motif==='eclipse') ripples(g,c,tone(paper,.48),true);
    for (let i = 0; i < 13; i++) {
      const side = i % 2 ? -.1 : 1;
      const x = side < 0 ? w * (.09 + seed(i * 18) * .15) : w * (.76 + seed(i * 18) * .15);
      const y = h * (.86 + seed(i * 12) * .11);
      const top = h * (.038 + seed(i * 7) * .096);
      stroke(g, [[x,y], [x + top * .24,y - top]], green, 1.3 + seed(i * 3) * 3.0);
      for (const turn of [-1, 1]) {
        shape(g, polygon([[x + top * .19, y - top * .78], [x + turn * top * .25, y - top * .72],
          [x + turn * top * .40, y - top], [x + top * .24, y - top * .89]]), i % 3 ? green : rose, paper, 1.1);
      }
    }
    figure(g,c,'paper',ink,rose);
    g.restore();
    for (const [x,y,angle] of [[w*.07,h*.12,-.56],[w*.887,h*.85,-.64]]) {
      g.save();g.translate(x,y);g.rotate(angle);fill(g,'#dbb977a3',0,0,w*.088,h*.055);g.restore();
    }
    surface(g,.26,ink,'fibers',w,h);
  }

  function wash(g,c) {
    const {w,h,focus,floor,t,step}=c;
    const [ink, pigment, salt, cinnabar, paper]=c.colors;
    fill(g,paper,0,0,w,h);
    const r=h*(.13 + c.light*.067);
    const x=focus*w, y=h*.26;
    const cloud = halo(g,x,y,r*1.9,[tone(pigment,.48),tone(pigment,.18),'#ffffff00']);
    oval(g,x,y,r*1.9,r*1.9,cloud);
    oval(g,x+r*.15,y+h*.01,r*.31,r*.31,halo(g,x+r*.15,y+h*.01,r*.31,[tone(cinnabar,.88),tone(cinnabar,.67),tone(cinnabar,0)]));
    g.globalCompositeOperation='multiply';
    for(let i=0;i<3;i++){
      const base = [salt,pigment,ink][i];
      const ridge=landscape(c,i,.45,36);
      const path=polygon(ridge);
      shape(g,path,gradient(g,floor-h*.31+i*h*.10,floor+h*.19,[tone(base,.91),tone(base,.49),tone(base,.05)]));
      g.save();
      g.clip(path);
      for(let j=0;j<195;j++){
        const x=seed(j*5+i)*w,y0=floor+h*(seed(j*12+i)*.42-.27);
        const span=w*.04*(.23+seed(j+i*49));
        const y1=y0 + (-span*.83);
        stroke(g,[[x,y0],[x+span*.51,mix(y0,y1,.5)+h*.002*Math.sin(j)],[x+span,y1]],tone(base,.28),.4+h*.0026*seed(j*37));
      }
      g.restore();
    }
    if(c.motif==='water'||c.motif==='eclipse') ripples(g,c,tone(ink,.27),true);
    plants(g,c,tone(pigment,.83),h*.27,true);
    for(let i=0;i<6;i++){
      const x=fract(seed(i)+t*.021)*w,r=h*.036*(1+seed(i*33));
      const y=h*(.15+.27*seed(i*15));
      oval(g,x,y,r*1.65,r,halo(g,x,y,r*1.65,[tone(pigment,.28),tone(pigment,.17),tone(pigment,0)]));
    }
    if (c.air === 'rain') {
      for (let i = 0; i < 53; i++) {
        const x = seed(i * 5) * w, y = fract(seed(i * 8) + step * .34) * h;
        stroke(g, [[x, y], [x - h * .008, y + h * .024]], tone(salt, .34), 1 + seed(i * 9));
      }
      if (c.kind === 'traveler') {
        const radius = c.u * 24, x = c.x + c.u * 7, y = c.y - c.u * 49;
        const canopy = new Path2D();
        canopy.ellipse(x, y, radius, radius * .61, .06, pi, tau);
        canopy.quadraticCurveTo(x + radius * .52, y - radius * .19, x + radius * .25, y + radius * .01);
        canopy.quadraticCurveTo(x - radius * .12, y - radius * .18, x - radius * .39, y + radius * .03);
        canopy.quadraticCurveTo(x - radius * .63, y - radius * .12, x - radius, y);
        shape(g, canopy, tone(cinnabar, .89));
        g.save();
        g.clip(canopy);
        for (let i = 0; i < 35; i++) {
          const px = x + (seed(i * 9) - .5) * radius * 2;
          stroke(g, [[px, y - radius], [px - radius * .34, y + radius * .35]], tone(ink, .24), .6 + seed(i));
        }
        g.restore();
        stroke(g, [[x, y], [x - c.u * 1.4, y + c.u * 30]], ink, c.u * .9);
      }
    }
    figure(g,c,'paper',ink,cinnabar);
    g.globalCompositeOperation='source-over';
    surface(g,.43,ink,'grain',w,h);
  }

  function diorama(g,c) {
    const {w,h,focus,floor,step}=c;
    const [night,blue,sage,rust,paper]=c.colors;
    fill(g,gradient(g,0,h,[night,blue,night]),0,0,w,h);
    const moonX = focus * w, moonY = h * .27, radius = h * .13;
    oval(g,moonX,moonY,radius*2.2,radius*2.2,halo(g,moonX,moonY,radius*2.2,[tone(paper,.49),tone(paper,.15),tone(paper,0)]));
    oval(g,moonX,moonY,radius,radius,paper);
    for (let i = 0; i < 29; i++) {
      const x = seed(i * 12) * w, y = h * (.045 + seed(i * 5) * .43);
      if (Math.hypot(x - moonX, y - moonY) < radius * 1.18) continue;
      const star = .7 + seed(i * 7) * 1.45;
      oval(g,x,y,star,star,tone(paper,.41 + seed(i * 15) * .48));
    }
    const platform=polygon([[.02*w,.85*h],[.94*w,.81*h],[w,.96*h],[0,h]]);
    shape(g,platform,rust,night,h*.006);
    for(let i=0;i<3;i++){
      const points=landscape({...c,shift:c.shift*(i+1)},i,.67,30);
      const shadow=polygon(points.map(([x,y])=>[x + .012*w,y + .017*h]));
      g.shadowColor='#101017ac';g.shadowBlur=h*.03;g.shadowOffsetY=h*.018;
      shape(g,shadow,night);
      g.shadowColor='transparent';
      shape(g,polygon(points),[blue,sage,rust][i],paper,h*.004);
    }
    plants(g,c,night,h*.22,true);
    const x= c.x;
    oval(g,x + h*.028,c.y+h*.029,h*.043,h*.013,tone(night,.47));
    figure(g,{...c,y:c.y-h*.018},'paper',night,paper);
    const book=polygon([[0,h*.92],[.47*w,h*.91],[.5*w,h*.935],[.53*w,h*.91],[w,h*.89],[w,h],[0,h]]);
    shape(g,book,paper,night,h*.004);
    for(let i=0;i<4;i++) stroke(g,[[0,h*(.938+i*.012)],[w*.47,h*(.934+i*.012)],[w*.5,h*(.955+i*.010)],[w,h*(.919+i*.012)]],tone(night,.28),h*.002);
    for(let i=0;i<5;i++){
      const lx=w*(.07 + .19*i),ly=h*(.27+.08*seed(i)+.018*Math.sin(step+i));
      stroke(g,[[lx,0],[lx,ly]],tone(paper,.32),1);
      oval(g,lx,ly,h*.011,h*.016,rust);
      stroke(g,[[lx-h*.005,ly],[lx+h*.005,ly]],tone(paper,.65),h*.0038);
    }
    surface(g,.28,night,'fibers',w,h);
  }

  function shadow(g,c) {
    const {w,h,focus,step,pulse}=c;
    const [ink,hide,sage,red,lamp]=c.colors;
    const x=w*focus, y=h*.47;
    const light=halo(g,x,y,h*(.72+.10*c.light),[lamp,tone(hide,.97),ink]);
    fill(g,ink,0,0,w,h);
    fill(g,light,0,0,w,h);
    surface(g,.5,ink,'fibers',w,h);
    const moon=Math.min(w,h)*(.18+.045*c.light);
    oval(g,x,y-h*.14,moon,moon,tone(lamp,.46+pulse*.16));
    g.globalCompositeOperation='multiply';
    for(let i=0;i<3;i++)shape(g,polygon(landscape(c,i,.38,25)),tone([hide,sage,red][i],.48+i*.15));
    plants(g,c,tone(ink,.85),h*.28,true);
    const garment={...c,u:c.u*1.75};
    figure(g,garment,'shadow',ink,red);
    g.globalCompositeOperation='source-over';
    for(let i=0;i<4;i++){
      const lx=w*(.08+i*.28),ly=h*(.15+.024*Math.sin(step*1.7+i)),size=h*.036;
      stroke(g,[[lx,0],[lx,ly]],ink,1.25);
      oval(g,lx,ly,size,size*.70,red);
      oval(g,lx,ly,size*.67,size*.44,tone(lamp,.45));
      for(let j=-1;j<=1;j++) oval(g,lx+j*size*.32,ly,size*.08,size*.09,lamp);
    }
    g.strokeStyle=ink;g.lineWidth=h*.027;g.strokeRect(0,0,w,h);
    g.strokeStyle=tone(lamp,.43);g.lineWidth=h*.002;g.strokeRect(h*.026,h*.026,w-h*.052,h-h*.052);
  }

  function risograph(g,c) {
    const {w,h,focus,step,pulse}=c;
    const [ink,violet,rose,saffron,paper]=c.colors;
    fill(g,paper,0,0,w,h);
    g.globalCompositeOperation='multiply';
    const size=h*(.18+.06*c.light);
    oval(g,focus*w-h*.009,h*.32,size,size,tone(rose,.74));
    oval(g,focus*w+h*.017,h*.313,size*.86,size,tone(saffron,.87));
    if (c.motif === 'city' || c.s.prop === 'birds') {
      const root = [focus * w, h * .34];
      for (let i = 0; i < 52; i++) {
        const angle = i * Math.PI / 26 + step * .024;
        const inner = size * (.95 + seed(i * 3) * .14), outer = size * (1.34 + seed(i * 5) * .65);
        const dx = Math.cos(angle), dy = Math.sin(angle);
        stroke(g,[[root[0]+dx*inner,root[1]+dy*inner],[root[0]+dx*outer,root[1]+dy*outer]],
          tone(i % 4 === 0 ? rose : violet,.28 + .15 * pulse), .85 + seed(i * 3) * (i % 4 === 0 ? 2.4 : .75));
      }
    }
    for(let i=0;i<3;i++) {
      const path=polygon(landscape(c,i,.48,23));
      shape(g,path,tone([violet,rose,violet][i],.76));
      g.save();g.clip(path);surface(g,.47,[ink,saffron,ink][i],'dots',w,h);g.restore();
    }
    plants(g,c,tone(violet,.84),h*.28,true);
    for(let i=0;i<44;i++){
      const x=fract(seed(i*8)+step*.024)*w,y=h*(.08+.67*seed(i*12));
      const r=h*(.002+.008*seed(i*3))*(1+pulse*c.intensity*.6);
      oval(g,x+h*.0025,y,r,r,tone(rose,.66));
      oval(g,x,y+h*.0025,r,r,tone(saffron,.76));
    }
    figure(g,{...c,x:c.x+h*.0042},'paint',rose,saffron);
    figure(g,c,'paint',violet,saffron);
    g.globalCompositeOperation='source-over';
    surface(g,.38,ink,'dots',w,h);
  }

  function cartoon(g,c) {
    const {w,h,step,floor,focus,pulse}=c;
    const [ink,charcoal,ash,light,paper]=c.colors;
    fill(g,gradient(g,0,h,[ash,paper,ash]),0,0,w,h);
    oval(g,focus*w,h*.38,h*.145,h*.145,tone(paper,.83));
    const bounce=pulse*h*.023;
    g.save();g.translate(0,bounce);
    for(let i=0;i<3;i++){
      const ridge=landscape(c,i,.07,48);
      shape(g,polygon(ridge),[light,ash,charcoal][i],ink,h*.004);
    }
    plants(g,c,ink,h*.24,true);
    for(let i=0;i<7;i++){
      const x=w*(.06+.142*i), y=floor + h*(.13+.05*seed(i));
      oval(g,x,y,h*.022,h*.015,ash);
      oval(g,x+h*.001,y-h*.005,h*.014,h*.008,paper);
    }
    figure(g,{...c,u:c.u*1.68},'cartoon',ink,paper);
    g.restore();
    const vignette=halo(g,.5*w,.5*h,Math.hypot(w,h)*.55,['#1d1c1a00','#1d1c1a00','#1d1c1ad8']);
    fill(g,vignette,0,0,w,h);
    surface(g,.48,ink,'grain',w,h);
    for(let i=0;i<7;i++){
      const id=Math.floor(step*12)*7+i,x=seed(id*5)*w,y=seed(id*11)*h;
      if(i%3===0)stroke(g,[[x,y],[x+.32,y+h*(.02+.26*seed(id))]],tone(ink,.31),.8);
      else oval(g,x,y,1.05,1.3,tone(paper,.69));
    }
  }

  function oneLine(g,c) {
    const {w,h,focus,step,x,y,u}=c;
    const [ink,,,,paper]=c.colors;
    fill(g,paper,0,0,w,h);
    surface(g,.29,ink,'fibers',w,h);
    const paths=landscape(c,0,.26,40).slice(0,-2);
    const width=h*.0042;
    g.lineCap='round';g.lineJoin='round';g.lineWidth=width;g.strokeStyle=ink;
    g.beginPath();
    g.moveTo(-h*.08,h*.72);
    const cut = Math.round(paths.length*clamp(focus,.22,.78));
    for(let i=0;i<cut;i++)g.lineTo(...paths[i]);
    const mx=w*focus,my=h*.29, radius=h*.079, drift=Math.sin(step*1.6)*h*.021;
    g.bezierCurveTo(mx-radius*2,my+radius*2,mx-radius,my+radius*.4,mx-radius,my);
    g.arc(mx,my,radius,pi,tau*1.11);
    const sway=Math.sin(step*2.4)*u*8;
    g.bezierCurveTo(mx+radius*2,my+radius*2,x-u*33,y-u*24,x-u*21,y-u*20);
    if(c.kind==='bird') {
      g.quadraticCurveTo(x-u*12,y-u*30+sway,x,y-u*13);
      g.quadraticCurveTo(x+u*14,y-u*31-sway,x+u*27,y-u*20);
    } else if(c.kind==='boat'){
      g.quadraticCurveTo(x-u*18,y+u*18,x+u*29,y+u*4);
      g.lineTo(x-u*23,y+u*3);g.lineTo(x-u*6,y+u*3);g.lineTo(x-u*6,y-u*39);
      g.quadraticCurveTo(x+u*20,y-u*18,x+u*18,y-u*5);
      g.quadraticCurveTo(x+u*5,y-u*9,x-u*6,y-u*1);
    } else if(c.kind==='traveler') {
      g.quadraticCurveTo(x-u*8,y-u*4,x-u*11,y+u*10);
      g.lineTo(x+u*2,y-u*14);g.lineTo(x+u*13,y+u*10);g.lineTo(x+u*2,y-u*14);
      g.quadraticCurveTo(x+u*4,y-u*22,x-u*6,y-u*33);
      g.bezierCurveTo(x-u*21,y-u*51,x+u*16,y-u*56,x+u*12,y-u*35);
      g.quadraticCurveTo(x+u*9,y-u*27,x+u*2,y-u*28);
      g.quadraticCurveTo(x+u*18,y-u*14+sway,x+u*27,y-u*24+sway);
    }
    if(c.motif==='forest') {
      for(let i=0;i<3;i++){
        const tx=w*(.70+i*.079),ty=h*(.49+i*.058);
        g.quadraticCurveTo(tx-w*.08,ty+h*.28,tx,ty+h*.18);
        g.lineTo(tx,ty);
        g.quadraticCurveTo(tx-w*.024,ty+h*.062,tx-w*.04,ty+h*.12);
        g.quadraticCurveTo(tx+w*.04,ty+h*.14,tx+w*.043,ty+h*.12);
        g.lineTo(tx,ty);
      }
    }
    for(let i=cut+1;i<paths.length;i++) g.lineTo(paths[i][0],paths[i][1]+drift);
    g.bezierCurveTo(w*.75,h*.75,w*.89,h*.82,w*1.06,h*.75);
    g.stroke();
  }

  const draw = {
    pixel,
    collage,
    crayon: (g, c) => wash(g, c),
    diorama,
    'ink-wash': (g, c) => global.FramebeatIllustrations.ricePaper(g, c, figure),
    'shadow-puppet': shadow,
    ukiyoe: (g, c) => global.FramebeatIllustrations.print(g, c, figure),
    risograph,
    'rubber-hose': cartoon,
    'one-line': oneLine,
  };
  const linear = new Set(['ink-wash','one-line','ukiyoe']);
  function transition(g,id,w,h,k) {
    const path=new Path2D();
    if(id==='pixel'){
      const cols=16, rows=Math.ceil(h/w*cols);
      for(let r=0;r<rows;r++)for(let c=0;c<cols;c++) {
        const reveal=(c+r*.43)/((cols-1)+(rows-1)*.43);
        if(k>=reveal)path.rect(c*w/cols,r*h/rows,w/cols+.5,h/rows+.5);
      }
    } else if(linear.has(id)||id==='collage'||id==='diorama'||id==='risograph') {
      const edge=w*(1-k);
      path.moveTo(edge+w*(.085*(1-k)),0);
      for(let j=1;j<=20;j++)path.lineTo(edge+w*.04*Math.sin(j*.56)*Math.sin(pi*k),h*j/20);
      path.lineTo(w,h);path.lineTo(w,0);path.closePath();
    } else {
      path.ellipse(w/2,h/2,k*Math.hypot(w,h)*.53,k*Math.hypot(w,h)*.53,0,0,tau);
    }
    g.clip(path);
  }

  function subtitles(g,c,start,line) {
    const {w,h,colors,p}=c,id=p.styleId;
    const [ink,deep,,accent,paper]=colors;
    g.save();
    const size=Math.round(Math.min(w,h)*.044);
    g.font='600 '+size+'px '+(linear.has(id)?'"Songti SC","Noto Serif CJK SC",serif':'system-ui,sans-serif');
    g.textBaseline='middle';
    if((id==='ukiyoe'||id==='ink-wash') && [...line].length<=20 && !line.includes('\n')){
      const letters=[...line];
      const step=Math.min(size*1.24,h*.037);
      const x=w-size*1.5,y0=h*.14;
      if(id==='ukiyoe'){
        fill(g,paper,x-size*.69,y0-size*.45,size*1.38,letters.length*step+size*.62);
        g.strokeStyle=ink;g.lineWidth=1.1;g.strokeRect(x-size*.62,y0-size*.38,size*1.24,letters.length*step+size*.49);
      }
      g.textAlign='center';g.fillStyle=ink;g.font='600 '+Math.round(step*.83)+'px "Songti SC",serif';
      letters.slice(0,Math.max(1,Math.ceil((c.t-start+.16)/(id==='ink-wash'?.14:.09)))).forEach((letter,i)=>g.fillText(letter,x,y0+i*step+size*.20));
      g.restore();
      return;
    }
    const textRows=[];
    for(const paragraph of line.split('\n')){
      let row='';
      for(const letter of paragraph){
        if(row&&g.measureText(row+letter).width>w*.76){textRows.push(row);row='';}
        row+=letter;
      }
      if(row)textRows.push(row);
    }
    const rows=textRows.slice(0,3);
    const y=h*.863-(rows.length-1)*size*.62;
    const width=Math.max(size*2,...rows.map(row=>g.measureText(row).width));
    const cardWidth=width+size*1.22;
    if(id==='pixel'||id==='shadow-puppet'||id==='rubber-hose'){
      fill(g,ink,w/2-cardWidth/2,y-size*.75,cardWidth,(rows.length+.38)*size*1.22);
      g.strokeStyle=id==='shadow-puppet'?accent:deep;g.lineWidth=2.5;
      g.strokeRect(w/2-cardWidth/2,y-size*.75,cardWidth,(rows.length+.38)*size*1.22);
      g.fillStyle=paper;
    } else {
      if(id!=='one-line')fill(g,tone(paper,.95),w/2-cardWidth/2,y-size*.72,cardWidth,(rows.length+.32)*size*1.17);
      g.fillStyle=ink;
    }
    g.textAlign='center';
    rows.forEach((row,i)=>g.fillText(row,w/2,y+i*size*1.21));
    g.restore();
  }

  global.FramebeatStyles = function(g,p,w,h,t,drawCaptions) {
    const renderer=draw[p.styleId];
    if(!renderer)return false;
    let index=p.scenes.findIndex(shot=>shot.from/24>t)-1;
    if(index===-2)index=p.scenes.length-1;
    index=Math.max(0,index);
    const shot=p.scenes[index],next=p.scenes[index+1];
    const end=(next?.from??p.frames)/24;
    const job=context(p,shot,w,h,t,end-shot.from/24);
    renderer(g,job);
    if(next && t>end-.48){
      g.save();
      transition(g,p.styleId,w,h,smooth((t-end+.48)/.48));
      renderer(g,context(p,next,w,h,end,(p.scenes[index+2]?.from??p.frames)/24-end));
      g.restore();
    }
    const cue=p.lyrics?.find(([a,b])=>t>=a&&t<b);
    const words=cue?.[2]||shot.caption;
    if(drawCaptions&&words)subtitles(g,job,cue?.[0]??shot.from/24,words);
    return true;
  };
})(globalThis);
