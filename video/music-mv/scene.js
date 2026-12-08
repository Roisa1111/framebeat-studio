(function (global) {
  const clamp = (n, min = 0, max = 1) => Math.max(min, Math.min(max, n));
  const mix = (a, b, t) => a + (b - a) * t;
  const smooth = t => clamp(t) ** 2 * (3 - 2 * clamp(t));
  const tau = Math.PI * 2;
  const tones = color => [
    parseInt(color.slice(1, 3), 16), parseInt(color.slice(3, 5), 16), parseInt(color.slice(5, 7), 16),
  ];
  function tint(a, b, t) {
    const first = tones(a), second = tones(b);
    return 'rgb(' + first.map((v, i) => Math.round(mix(v, second[i], t))).join(',') + ')';
  }
  function ellipse(g, x, y, rx, ry, fill) {
    g.fillStyle = fill;
    g.beginPath();
    g.ellipse(x, y, rx, ry, 0, 0, tau);
    g.fill();
  }
  function line(g, x, y, toX, toY, color, width) {
    g.strokeStyle = color;
    g.lineWidth = width;
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(toX, toY);
    g.stroke();
  }
  function ridge(g, w, h, hue, layer, phase, roughness) {
    g.fillStyle = hue;
    g.beginPath();
    g.moveTo(-w, 2 * h);
    for (let j = 0; j <= 60; j++) {
      const x = (j - 15) * w / 30;
      const y = h * (layer + Math.sin(j * .20 + phase) * roughness +
        Math.sin(j * .41 + phase * 2) * roughness * .25 +
        Math.sin(j * .89 - phase) * roughness * .13);
      g.lineTo(x, y);
    }
    g.lineTo(2 * w, 2 * h);
    g.fill();
  }
  function subject(g, type, x, y, u, dark, bright, phase, paths) {
    g.save();
    g.translate(x, y);
    g.scale(u, u);
    g.lineCap = 'round';
    if (paths?.length) {
      g.scale(.55, .55);
      paths.forEach((path, i) => {
        g.fillStyle = i ? bright : dark;
        g.fill(new Path2D(path));
      });
    } else if (type === 'traveler') {
      const stride = Math.sin(phase) * 5;
      ellipse(g, 0, -24, 4.5, 5.1, dark);
      ellipse(g, -1, -13, 6, 11, dark);
      line(g, -3, -9, -4 + stride, 8, dark, 3.5);
      line(g, 2, -9, 4 - stride, 8, dark, 3.3);
      g.beginPath();
      g.moveTo(1, -20);
      g.quadraticCurveTo(11, -11 + stride * .5, 20, -17 + stride);
      g.strokeStyle = bright;
      g.lineWidth = 1.8;
      g.stroke();
    } else if (type === 'bird') {
      const wing = Math.sin(phase * 1.6) * 13;
      g.beginPath();
      g.moveTo(-22, wing);
      g.quadraticCurveTo(-10, -8, 0, 4);
      g.quadraticCurveTo(10, -8, 22, wing);
      g.strokeStyle = dark;
      g.lineWidth = 2.4;
      g.stroke();
    } else if (type === 'boat') {
      g.fillStyle = dark;
      g.beginPath();
      g.moveTo(-23, 2);
      g.quadraticCurveTo(0, 22, 24, 0);
      g.lineTo(-23, 2);
      g.fill();
      g.fillStyle = bright;
      g.beginPath();
      g.moveTo(-2, 1);
      g.lineTo(-2, -31);
      g.lineTo(18, -2);
      g.fill();
    }
    g.restore();
  }

  function paint(g, p, s, w, h, t, duration) {
    const unit = Math.min(w, h) / 600;
    const progress = smooth((t - s.from / 24) / Math.max(.5, duration));
    const color = p.palette;
    const [dark, shade, middle, accent, bright] = color;
    const ink = p.styleId === 'ink';
    const neon = p.styleId === 'neon';
    const ember = p.styleId === 'ember';
    const motif = s.motif || 'mountains';
    const air = s.atmosphere || 'mist';
    const mood = s.light ?? .6;
    const intensity = s.intensity ?? .6;
    const focus = (s.focus ?? 50) / 100;
    const previousBeat = p.song?.beats?.findLast(beat => beat <= t);
    const pulse = previousBeat == null ? 0 : Math.exp(-(t - previousBeat) * 16) * intensity;
    const sky = g.createLinearGradient(0, 0, 0, h);
    sky.addColorStop(0, dark);
    sky.addColorStop(.57, tint(shade, accent, mood * .7));
    sky.addColorStop(1, ink ? color[2] : dark);
    g.fillStyle = sky;
    g.fillRect(0, 0, w, h);

    g.save();
    const zoom = s.motion === 'push' ? 1.06 + progress * .2
      : s.motion === 'pull' ? 1.27 - progress * .2 : 1.12;
    const travel = s.motion === 'left' ? 1 : s.motion === 'right' ? -1 : 0;
    g.translate(w * (.5 + travel * (progress - .5) * .19), h * .53);
    g.scale(zoom, zoom);
    g.translate(-w * .5, -h * .53);

    const x = w * (.27 + focus * .45), y = h * (.32 + (s.horizon ?? .56) * .2);
    const radius = unit * (motif === 'eclipse' ? 123 : 62) * (.65 + mood * .7 + pulse * .022);
    const halo = g.createRadialGradient(x, y, radius * .35, x, y, radius * 3.1);
    halo.addColorStop(0, ink ? '#fff7dbab' : accent + 'b0');
    halo.addColorStop(1, ink ? '#fff7db00' : accent + '00');
    ellipse(g, x, y, radius * 3.1, radius * 3.1, halo);
    ellipse(g, x, y, radius, radius, ink ? '#fdf3d8' : bright);
    if (motif === 'eclipse') ellipse(g, x + radius * .18, y - radius * .1, radius * .91, radius * .91, dark);
    if (neon) {
      for (let i = 0; i < 9; i++) {
        const dy = i * radius / 8;
        const span = Math.sqrt(Math.max(0, radius * radius - dy * dy));
        line(g, x - span, y + dy, x + span, y + dy, middle, unit * (1 + i * .7));
      }
    }

    const floor = clamp(s.horizon ?? .62, .49, .73);
    for (let i = 0; i < 4; i++) {
      const layer = floor - .08 + .05 * i;
      const wash = tint(i % 2 ? shade : middle, ink ? color[4] : dark, .17 * i);
      ridge(g, w, h, wash, layer, i * 2.7 + focus * 3 + t * .014 * (i + 1), motif === 'water' ? .016 : .027 + .013 * i);
    }

    if (motif === 'arch') {
      const ground = ink ? color[4] : tint(dark, shade, .22);
      g.fillStyle = ground;
      g.beginPath();
      g.moveTo(-w * .1, h * 1.2);
      g.bezierCurveTo(w * .02, h * .5, x - w * .35, y - h * .37, x - w * .04, y - h * .29);
      g.bezierCurveTo(x + w * .28, y - h * .36, w * .94, h * .11, w * 1.15, h * 1.2);
      g.lineTo(x + w * .29, h * 1.2);
      g.bezierCurveTo(x + w * .19, h * .63, x + w * .15, y - h * .17, x, y - h * .18);
      g.bezierCurveTo(x - w * .19, y - h * .18, x - w * .18, h * .72, x - w * .24, h * 1.2);
      g.closePath();
      g.fill();
      for (let i = 0; i < 14; i++) {
        g.globalAlpha = .15;
        line(g, w * (.015 * i), h * (.41 + i * .024), w * (.01 + .023 * i), h, middle, unit * 1.2);
      }
      g.globalAlpha = 1;
    }
    if (motif === 'city' || motif === 'forest') {
      const count = motif === 'city' ? 29 : 19;
      for (let i = 0; i < count; i++) {
        const bx = w * ((i + .3) / (count - 1) - .06);
        const bh = h * (.055 + .16 * ((Math.sin(i * 7.83) + 1) * .5));
        const by = h * (floor + .13);
        const bw = w / count * .8;
        g.fillStyle = tint(dark, middle, (i % 5) * .08);
        if (motif === 'city') {
          g.fillRect(bx, by - bh, bw, bh);
          for (let j = 1; j < 6; j++) {
            if ((i + j * 2) % 5 > 1) g.fillStyle = accent;
            else g.fillStyle = shade;
            g.fillRect(bx + bw * .28, by - bh * j / 7, bw * .15, unit * 1.1);
          }
        } else {
          for (let j = 0; j < 4; j++) {
            g.beginPath();
            g.moveTo(bx, by - bh * (1.05 - j * .15));
            g.lineTo(bx + bw * (.5 + j * .18), by - bh * (.5 - j * .13));
            g.lineTo(bx - bw * (.5 + j * .18), by - bh * (.49 - j * .13));
            g.fill();
          }
        }
      }
    }

    const shore = motif === 'water' || motif === 'arch' || motif === 'eclipse';
    if (shore || neon) {
      const water = g.createLinearGradient(0, h * (floor + .14), 0, h);
      water.addColorStop(0, middle + '00');
      water.addColorStop(1, ink ? color[4] : dark);
      g.fillStyle = water;
      g.fillRect(-w, h * (floor + .14), 3 * w, h);
      for (let i = 0; i < 30; i++) {
        const seed = (Math.sin(i * 78.21) * 173.17) % 1;
        const dy = h * (.01 + .24 * (i / 30) ** 1.48);
        const width = unit * (8 + Math.abs(seed) * 110) * (1 + i / 52);
        const cx = x + unit * 123 * Math.sin(i * 23.5 + t * .33);
        g.globalAlpha = (.08 + Math.abs(seed) * .28) * intensity + pulse * .055;
        line(g, cx - width / 2, h * (floor + .13) + dy, cx + width / 2, h * (floor + .13) + dy, accent, unit * (1 + i / 32));
      }
      g.globalAlpha = 1;
    }
    if (ember || ink) {
      g.globalAlpha = ink ? .14 : .21;
      ridge(g, w, h, accent, .94, 2.91, .039);
      g.globalAlpha = 1;
    }

    const type = p.character?.kind || 'traveler';
    const action = s.action || 'drift';
    const path = action === 'arrive' ? progress - 1 : action === 'cross' ? progress - .5 : action === 'leave' ? progress : Math.sin(t * .53) * .12;
    const figureX = x + w * path * .24;
    const figureY = h * (type === 'bird' ? floor - .15 : floor + .19);
    const scale = unit * (s.scale ?? .6) * 2.1;
    const phase = t * (action === 'pause' ? 0 : 6);
    subject(g, type, figureX, figureY, scale, ink ? color[4] : dark, p.character?.accent || accent, phase, p.character?.paths);
    g.restore();

    const haze = g.createLinearGradient(0, h * .37, 0, h);
    haze.addColorStop(0, middle + '00');
    haze.addColorStop(.56, air === 'mist' ? accent + '28' : accent + '09');
    haze.addColorStop(1, middle + '00');
    g.fillStyle = haze;
    g.fillRect(0, h * .37, w, h * .63);

    const onset = Math.floor(t * (p.song?.env?.fps || 30));
    const energy = p.song?.env?.all?.[onset] || 0;
    for (let i = 0; i < (air === 'clear' ? 38 : 105); i++) {
      const ax = ((i * .6180339 + t * (air === 'rain' ? .014 : .004)) % 1 + 1) % 1 * w;
      const ay = ((i * .3281103 + t * (air === 'snow' || air === 'rain' ? .045 : -.009)) % 1 + 1) % 1 * h;
      g.globalAlpha = (.13 + .30 * ((i * .42237) % 1)) * (.54 + energy * .46);
      if (air === 'rain') line(g, ax, ay, ax - unit * 4, ay + unit * 15, bright, unit * .75);
      else ellipse(g, ax, ay, unit * (i % 13 === 0 ? 2.2 : .8), unit * (i % 13 === 0 ? 2.2 : .8), ink ? middle : bright);
    }
    g.globalAlpha = 1;
  }

  function overlay(g, p, w, h, t, shot) {
    const lyric = p.lyrics?.find(([a, b]) => t >= a && t < b)?.[2];
    const caption = lyric || shot?.caption;
    if (!caption) return;
    g.save();
    const size = Math.round(Math.min(w, h) * .036);
    g.font = '500 ' + size + 'px system-ui, sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillStyle = '#ffffff';
    g.shadowColor = '#080410';
    g.shadowBlur = size * .4;
    const words = caption.split(/\n/).flatMap(row => {
      const rows = [''];
      for (const char of row) {
        const current = rows.at(-1);
        if (g.measureText(current + char).width > w * .82) rows.push(char);
        else rows[rows.length - 1] += char;
      }
      return rows;
    }).slice(0, 3);
    words.forEach((row, i) => g.fillText(row, w / 2, h * .84 + (i - words.length + 1) * size * 1.35));
    g.restore();
  }

  global.FramebeatDraw = function (g, p, w, h, t, drawCaptions = true) {
    if (global.FramebeatStyles?.(g, p, w, h, t, drawCaptions)) return;
    let index = p.scenes.findIndex(scene => scene.from / 24 > t) - 1;
    if (index === -2) index = p.scenes.length - 1;
    index = Math.max(0, index);
    const shot = p.scenes[index];
    const start = shot.from / 24;
    const end = (p.scenes[index + 1]?.from ?? p.frames) / 24;
    paint(g, p, shot, w, h, t, end - start);
    const next = p.scenes[index + 1];
    if (next && t > end - .48) {
      const radius = smooth((t - end + .48) / .48) * Math.hypot(w, h) * .67;
      g.save();
      g.beginPath();
      g.arc(w * .5, h * .54, radius, 0, tau);
      g.clip();
      paint(g, p, next, w, h, end, (p.scenes[index + 2]?.from ?? p.frames) / 24 - end);
      g.restore();
    }
    if (drawCaptions) overlay(g, p, w, h, t, shot);
  };
})(globalThis);
