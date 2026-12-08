(function (global) {
  const tau = Math.PI * 2;
  const clamp = (value, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, value));
  const mix = (a, b, t) => a + (b - a) * t;
  const rand = n => {
    const value = Math.sin(n * 91.511 + 24.57) * 43758.5453;
    return value - Math.floor(value);
  };
  const alpha = (color, opacity) => color + Math.round(clamp(opacity) * 255).toString(16).padStart(2, '0');

  function path(draw) {
    const p = new Path2D();
    draw(p);
    return p;
  }

  function ink(g, p, fill, outline, width = 1) {
    if (fill) {
      g.fillStyle = fill;
      g.fill(p);
    }
    if (outline) {
      g.strokeStyle = outline;
      g.lineWidth = width;
      g.stroke(p);
    }
  }

  function dot(g, x, y, a, b, color) {
    const p = new Path2D();
    p.ellipse(x, y, a, b, 0, 0, tau);
    ink(g, p, color);
  }

  function rectangle(g, color, x, y, width, height) {
    g.fillStyle = color;
    g.fillRect(x, y, width, height);
  }

  function ramp(g, y0, y1, stops) {
    const paint = g.createLinearGradient(0, y0, 0, y1);
    for (const [position, color] of stops) paint.addColorStop(position, color);
    return paint;
  }

  const grains = new Map();
  function fibers(g, w, h, color, dry = false) {
    const name = color + dry;
    if (!grains.has(name)) {
      const tile = document.createElement('canvas');
      tile.width = tile.height = 384;
      const brush = tile.getContext('2d');
      for (let i = 0; i < 22000; i++) {
        brush.globalAlpha = rand(i * 72) * (dry ? .061 : .075);
        const x = rand(i * 5) * 384, y = rand(i * 19) * 384;
        const stroke = i % 7 === 0 ? 3.8 + 8.5 * rand(i * 9) : 1.2;
        rectangle(brush, i % 4 ? color : '#fffcf4', x, y, stroke, i % 19 ? .60 : 1.35);
      }
      grains.set(name, tile);
    }
    rectangle(g, g.createPattern(grains.get(name), 'repeat'), 0, 0, w, h);
  }

  function scenery(c) {
    const scale = c.h / 720, w = c.w / scale;
    const near = c.s.framing === 'close' ? 1.42 : c.s.framing === 'medium' ? 1.12 : 1;
    const placement = clamp((c.s.focus ?? 50) / 100, .17, .81);
    const center = clamp(c.focus, .17, .81);
    const waterline = 720 * clamp((c.s.horizon || .6) - .06, .43, .60);
    return {
      w, h: 720, scale, near, center, placement, waterline, phase: c.step, c,
    };
  }

  function mountain(g, e, layer, color, outlined) {
    const {w, h, waterline, near, center} = e;
    const ridge = waterline + layer * 21;
    const ridgeHeight = h * [.225, .151, .112][layer] * near;
    const crest = clamp(center + (layer === 1 ? -.30 : .09), .20, .80) * w;
    const points = [];
    for (let i = 0; i <= 108; i++) {
      const x = w * (i / 108 * 1.20 - .10);
      const a = (x - crest) / (w * (.29 - layer * .028));
      const major = Math.max(0, 1 - Math.abs(a) ** (1.1 + layer * .13));
      const hill = Math.sin(i * .149 + layer * 1.38) * (layer > 0 ? .17 : .100);
      const detail = Math.sin(i * .37 + layer) * .036 + (rand(i * 7 + layer * 23) - .5) * .032;
      points.push([x, ridge - ridgeHeight * Math.max(.10, .28 + major * .74 + hill + detail)]);
    }
    const slope = path(p => {
      p.moveTo(...points[0]);
      points.slice(1).forEach(point => p.lineTo(...point));
      p.lineTo(w * 1.10, ridge + 5);
      p.lineTo(-w * .1, ridge + 6);
      p.closePath();
    });
    ink(g, slope, ramp(g, ridge - ridgeHeight * 1.15, ridge + 4, [[0, alpha(color, .91)], [.56, alpha(color, .70)], [1, alpha(color, layer === 2 ? .71 : .11)]]));
    g.save();
    g.clip(slope);
    for (let i = 0; i < 154; i++) {
      const index = Math.min(points.length - 2, Math.floor(rand(i + layer * 63) * 108));
      const [x, y] = points[index];
      const length = (7 + rand(i * 6 + layer) * 59) * near;
      const drop = (3 + rand(i * 13 + layer) * 61);
      const direction = x < crest ? -1 : 1;
      const start = y + 1 + rand(81 + i * 7) * 38;
      const mark = path(p => {
        p.moveTo(x, start);
        p.quadraticCurveTo(x + length * direction * .24, start + drop * .73,
          x + length * direction, start + drop);
        p.quadraticCurveTo(x + length * direction * .56, start + drop * .72 + 1.5, x, start);
      });
      ink(g, mark, alpha(color, (outlined ? .20 : .11) * (.45 + rand(i * 15))));
    }
    g.restore();
    if (outlined) {
      const edge = path(p => {
        p.moveTo(...points[0]);
        points.slice(1).forEach(point => p.lineTo(...point));
      });
      ink(g, edge, null, alpha(color, .53), .55 + layer * .27);
    }
  }

  function clouds(g, e, color) {
    const {phase, w, waterline} = e;
    for (let i = 0; i < 16; i++) {
      const x = w * (rand(i * 2 + 5) * 1.18 - .1) + phase * (i % 2 ? 1.14 : -.85);
      const y = waterline * (.19 + rand(i * 13) * .70);
      const span = w * (.04 + .21 * rand(i * 7 + 5));
      const rise = 1.4 + 3.4 * rand(i * 31);
      const cloud = path(p => {
        p.moveTo(x, y);
        p.bezierCurveTo(x + span * .16, y - rise * .80, x + span * .21, y + rise * .32, x + span * .31, y - rise);
        p.quadraticCurveTo(x + span * .62, y - rise * .87, x + span * .68, y - rise * .45);
        p.quadraticCurveTo(x + span * .93, y - rise * .19, x + span, y - rise * .11);
        p.quadraticCurveTo(x + span * .55, y + rise * .68, x, y);
      });
      ink(g, cloud, alpha(color, .35 + .60 * rand(i * 23 + 4)));
    }
  }

  function water(g, e, deep, middle, moonlight, wash = false) {
    const {w, h, waterline, phase, near} = e;
    if (!wash) {
      rectangle(g, ramp(g, waterline, h, [[0, middle], [.30, deep], [1, alpha('#172c34', .95)]]),
        0, waterline - 1, w, h - waterline + 1);
    } else {
      rectangle(g, ramp(g, waterline, h, [[0, alpha(middle, .16)], [.32, alpha(middle, .028)], [1, alpha(middle, .13)]]),
        0, waterline - 1, w, h - waterline + 1);
    }
    const count = wash ? 85 : 176;
    for (let i = 0; i < count; i++) {
      const depth = rand(i * 17 + 12) ** 1.58;
      const y = waterline + (h - waterline) * depth;
      const width = (12 + rand(i * 7) * w * (.027 + depth * .17)) * near;
      const cycle = (rand(i * 11) + phase * (.004 + .011 * depth)) % 1;
      const x = mix(-.24, 1.02, cycle) * w;
      const wave = (1.3 + 6.0 * depth) * (.46 + rand(i * 16));
      const dark = i % 5 === 0;
      const line = path(p => {
        p.moveTo(x, y);
        p.bezierCurveTo(x + width * .25, y - wave, x + width * .72, y + wave * .25, x + width, y - wave * .55);
        p.quadraticCurveTo(x + width * .48, y + wave * .33, x, y);
      });
      const waveTone = wash ? deep : dark ? '#132d34' : moonlight;
      ink(g, line, alpha(waveTone, wash ? .08 + .15 * rand(i * 8) : .26 + .51 * rand(i * 8)));
    }
  }

  function reflection(g, e, x, color, reach, strength) {
    for (let i = 0; i < 51; i++) {
      const depth = rand(i * 5), y = e.waterline + (e.h - e.waterline) * depth;
      const spread = 22 + depth * reach;
      const center = x + (rand(i * 13) - .5) * spread + Math.sin(e.phase * 1.7 + i) * (3 + depth * 9);
      const length = (4 + rand(i * 7) * spread * .35) * (.55 + depth);
      ink(g, path(p => {
        p.moveTo(center - length * .59, y);
        p.quadraticCurveTo(center - length * .12, y - 2.8 * depth, center + length * .67, y - .2);
        p.quadraticCurveTo(center, y + 2.3 * depth, center - length * .59, y);
      }), alpha(color, strength * (1 - depth * .67) * (.25 + rand(i * 11) * .75)));
    }
  }

  function pine(g, x, y, scale, tint, shade, phase, flipped = false) {
    g.save();
    g.translate(x, y);
    g.scale(flipped ? -scale : scale, scale);
    const bend = Math.sin(phase * .71) * 1.7;
    const trunk = path(p => {
      p.moveTo(-17, 17);
      p.bezierCurveTo(-4, -32, 3, -52, 36, -104);
      p.bezierCurveTo(68, -160, 66, -203, 99, -241 + bend);
      p.quadraticCurveTo(82, -203, 85, -176);
      p.bezierCurveTo(72, -144, 67, -121, 47, -93);
      p.bezierCurveTo(26, -60, 21, -30, 12, 18);
      p.closePath();
    });
    ink(g, trunk, tint);
    const branches = [
      [27, -82, 109, -117, 60], [49, -122, 3, -167, 61], [61, -144, 161, -175, 56],
      [70, -180, 118, -225, 50], [80, -210, 68, -252, 36], [99, -239, 150, -266, 37],
    ];
    branches.forEach(([a, b, ex, ey, length], n) => {
      const branch = path(p => {
        p.moveTo(a - 2, b + 3);
        p.quadraticCurveTo(mix(a, ex, .57), mix(b, ey, .72) - 8, ex, ey);
        p.quadraticCurveTo(mix(a, ex, .53), mix(b, ey, .70) - 1, a + 2, b - 7);
        p.closePath();
      });
      ink(g, branch, tint);
      for (let i = 0; i < 41; i++) {
        const spot = n * 167 + i * 3;
        const dx = (rand(spot) - .5) * length * 2;
        const dy = (rand(spot + 1) - .5) * 30 * (1 - .63 * Math.abs(dx) / length);
        const radius = (4 + rand(spot + 2) * 10) * (1 - .48 * Math.abs(dx) / length);
        dot(g, ex + dx, ey + dy - 6 + bend, radius, radius * (.44 + .21 * rand(spot + 5)),
          i % 7 === 0 ? shade : tint);
      }
    });
    g.restore();
  }

  function bank(g, e, dark, rock, side) {
    const {w, h, near} = e;
    g.save();
    if (side > 0) { g.translate(w, 0); g.scale(-1, 1); }
    const reach = Math.min(w * .37, (.25 + (near - 1) * .16) * w);
    const edge = path(p => {
      p.moveTo(-20, h * .68);
      p.quadraticCurveTo(reach * .26, h * .71, reach * .34, h * .765);
      p.bezierCurveTo(reach * .64, h * .78, reach * .73, h * .85, reach * .99, h * .86);
      p.quadraticCurveTo(reach * .79, h * .925, reach * .96, h + 6);
      p.lineTo(-20, h + 10);
      p.closePath();
    });
    ink(g, edge, dark);
    g.clip(edge);
    for (let i = 0; i < 21; i++) {
      const x = rand(i * 3 + 6) * reach;
      const y = h * (.78 + rand(i * 19 + 3) * .23);
      const size = (9 + rand(i * 8) * 38) * near;
      const crack = path(p => {
        p.moveTo(x - size * .65, y);
        p.lineTo(x - size * .12, y - size * .27);
        p.lineTo(x + size * .46, y - size * .17);
        p.lineTo(x + size, y + size * .055);
        p.lineTo(x + size * .19, y + size * .16);
      });
      ink(g, crack, null, alpha(rock, .25 + rand(i + 5) * .36), 1.35);
    }
    g.restore();
  }

  function bridge(g, e, dark, timber, light, cx = e.w * .54) {
    const {w, h, waterline} = e;
    const half = Math.min(w * .37, 320), left = cx - half;
    const spans = 9;
    const y = f => waterline + h * (.22 - .132 * Math.sin(Math.PI * f));
    const slat = p => {
      for (let i = 0; i <= 58; i++) {
        const f = i / 58;
        i ? p.lineTo(left + half * 2 * f, y(f)) : p.moveTo(left, y(0));
      }
    };
    for (let i = 0; i <= spans; i++) {
      const t = i / spans;
      const x = left + t * half * 2, deck = y(t);
      const base = Math.min(h * .86, deck + 58 + 42 * Math.sin(t * Math.PI));
      rectangle(g, dark, x - 4, deck - 25, 7.8, base - deck + 25);
      rectangle(g, timber, x - 2, deck - 24, 2.2, base - deck + 23);
      rectangle(g, light, x - 4, deck - 25, 7.8, 2.0);
    }
    const rail = path(slat);
    g.lineCap = 'round';
    ink(g, rail, null, dark, 15);
    g.save();
    g.translate(0, -4);
    ink(g, rail, null, timber, 8);
    g.translate(0, -18);
    ink(g, rail, null, dark, 4.7);
    g.translate(0, -1.25);
    ink(g, rail, null, light, 1.8);
    g.restore();
    return {left, half, y};
  }

  function skiff(g, x, y, size, e, colors, occupied) {
    const [outline, plank, cloth, light] = colors;
    g.save();
    g.translate(x, y);
    g.rotate(Math.sin(e.phase * 1.92) * .026 - .018);
    g.scale(size, size);
    const body = path(p => {
      p.moveTo(-71, -3);
      p.bezierCurveTo(-44, 0, 40, -2, 74, -19);
      p.quadraticCurveTo(57, 8, 37, 11);
      p.quadraticCurveTo(-39, 22, -62, 9);
      p.closePath();
    });
    const deck = path(p => {
      p.moveTo(-60, 1); p.quadraticCurveTo(-9, 6, 56, -8);
      p.quadraticCurveTo(33, 8, -43, 9); p.closePath();
    });
    ink(g, body, plank, outline, 2.0);
    ink(g, deck, light, outline, 1.35);
    const mast = path(p => { p.moveTo(4, 1); p.lineTo(3, -83); });
    const sail = path(p => {
      p.moveTo(6, -78);
      p.bezierCurveTo(17, -62, 44, -39, 49, -15);
      p.quadraticCurveTo(24, -18, 9, -12); p.closePath();
    });
    ink(g, mast, null, outline, 2);
    ink(g, sail, cloth, outline, 1.6);
    for (let i = 0; i < 8; i++) {
      const y0 = -64 + i * 6.1;
      const seam = path(p => {
        p.moveTo(10, y0); p.quadraticCurveTo(15 + i * 1.4, y0 - 2, 15 + i * 3.75, y0 + 4);
      });
      ink(g, seam, null, alpha(outline, .22), .72);
    }
    if (occupied) {
      const paddler = path(p => {
        p.moveTo(-37, 3); p.quadraticCurveTo(-32, -12, -24, -24);
        p.lineTo(-17, -22); p.quadraticCurveTo(-14, -11, -10, 2); p.closePath();
      });
      ink(g, paddler, outline);
      dot(g, -22, -26, 5.3, 6, light);
      ink(g, path(p => {
        p.moveTo(-32, -28); p.lineTo(-22, -39); p.lineTo(-11, -27); p.closePath();
      }), plank, outline, 1.1);
      const tip = -26 + Math.sin(e.phase * 3.5) * 16;
      ink(g, path(p => {
        p.moveTo(-8, -18); p.lineTo(tip, 18); p.lineTo(tip - 4, 21);
      }), null, outline, 2.1);
    }
    g.restore();
  }

  function lantern(g, x, y, size, color, outline, light) {
    const jar = path(p => {
      p.moveTo(x - size * .65, y);
      p.bezierCurveTo(x - size, y - size * .92, x + size, y - size * .92, x + size * .65, y);
      p.bezierCurveTo(x + size, y + size * .82, x - size, y + size * .82, x - size * .65, y);
      p.closePath();
    });
    ink(g, jar, color, outline, 1);
    ink(g, path(p => {
      p.moveTo(x, y - size * .66); p.quadraticCurveTo(x - size * .32, y, x, y + size * .62);
      p.quadraticCurveTo(x + size * .32, y, x, y - size * .66);
    }), light, outline, .8);
  }

  function houses(g, e, color, roof, light) {
    const {w, waterline} = e;
    for (let i = 0; i < 13; i++) {
      const x = w * (.08 + i * .070 + rand(i * 3) * .015), width = (.014 + rand(i * 7) * .025) * w;
      const y = waterline - 2 - rand(i * 5) * 14;
      const height = 9 + rand(i * 13) * 22;
      rectangle(g, color, x, y - height, width, height);
      ink(g, path(p => {
        p.moveTo(x - 4, y - height + 3); p.quadraticCurveTo(x + width * .20, y - height - 4, x + width * .52, y - height - height * .61);
        p.quadraticCurveTo(x + width * .84, y - height - 2, x + width + 4, y - height + 3);
        p.closePath();
      }), roof);
      for (let j = 0; j < 2; j++) rectangle(g, light, x + width * (.24 + j * .36), y - height * .50, Math.max(1.1, width * .095), 3.4);
    }
  }

  const colors = {
    dawn: {paper: '#e9d5a8', sky: '#37536a', horizon: '#ecd79f', mountain: '#52637b', hill: '#67887c', water: '#436d76', tide: '#708b85', ink: '#202e2b', red: '#9d4132', pine: '#2f4a3d', wood: '#a68152'},
    dusk: {paper: '#ecd7ad', sky: '#223d52', horizon: '#cf9b70', mountain: '#536476', hill: '#5d786c', water: '#355961', tide: '#78938a', ink: '#222d29', red: '#ad4c34', pine: '#344939', wood: '#92734e'},
    moonlight: {paper: '#e2d5b6', sky: '#1c2b43', horizon: '#768c95', mountain: '#50667c', hill: '#607a7c', water: '#365364', tide: '#6f9296', ink: '#1d2f2f', red: '#a2573c', pine: '#30493d', wood: '#a0805a'},
  };

  function weather(g, e, color) {
    const {w, h, phase, c} = e;
    if (c.air === 'rain') {
      for (let i = 0; i < 129; i++) {
        const y = ((rand(i + 17) + phase * .62) % 1) * h;
        const x = (rand(i * 47) * 1.17 - .05) * w - y * .20;
        const length = 15 + 36 * rand(i * 7);
        ink(g, path(p => {
          p.moveTo(x, y); p.lineTo(x - length * .20, y + length);
        }), null, alpha(color, .14 + rand(i * 53) * .19), .65);
      }
    } else if (c.air === 'snow') {
      for (let i = 0; i < 65; i++) {
        const y = ((rand(i + 17) + phase * .068) % 1) * h;
        const x = (rand(i * 31) * 1.12 - .05) * w + Math.sin(phase + i) * 13;
        dot(g, x, y, .65 + rand(i * 7) * 2.7, .7 + rand(i * 7) * 2.3, alpha(color, .21 + rand(i * 5) * .54));
      }
    }
  }

  function bird(g, x, y, size, phase, tint, cream) {
    g.save();
    g.translate(x, y);
    g.scale(size, size);
    const flap = Math.sin(phase * 3.9) * 9;
    const wings = path(p => {
      p.moveTo(-33, -7 + flap);
      p.bezierCurveTo(-21, -10 + flap, -12, -8, -2, -2);
      p.bezierCurveTo(7, -7, 19, -17 - flap, 33, -15 - flap);
      p.quadraticCurveTo(20, -8 - flap, 14, 2);
      p.quadraticCurveTo(3, 6, -5, 4);
      p.quadraticCurveTo(-21, 2, -33, -7 + flap);
      p.closePath();
    });
    ink(g, wings, cream, tint, 1.2);
    ink(g, path(p => { p.moveTo(2, 3); p.quadraticCurveTo(11, -1, 13, -6); p.lineTo(23, -7); }), null, tint, 1.25);
    g.restore();
  }

  function traveler(g, x, y, e, palette) {
    const {near, phase, c} = e;
    const {ink: dark, wood, red, paper, sky} = palette;
    const direction = c.s.motion === 'left' ? -1 : 1;
    const stride = c.s.action === 'pause' ? 0 : Math.sin(c.phase) * 8;
    g.save();
    g.translate(x, y);
    g.scale(direction * near, near);
    g.lineCap = 'round';
    const cloth = c.p.character?.accent || red;
    for (const [side, leg] of [[-1, stride], [1, -stride]]) {
      ink(g, path(p => {
        p.moveTo(side * 5, -17); p.quadraticCurveTo(side * 8 + leg * .35, -11, side * 6 + leg, -1);
      }), null, dark, 5.1);
      ink(g, path(p => {
        p.moveTo(side * 6 + leg, -1); p.lineTo(side * 7 + leg + 4.5, 0);
      }), null, wood, 2.5);
    }
    const coat = path(p => {
      p.moveTo(-8, -46); p.quadraticCurveTo(0, -51, 9, -44);
      p.quadraticCurveTo(16, -36, 13, -26); p.lineTo(17 + stride * .24, -14);
      p.quadraticCurveTo(5, -17, 1, -11); p.quadraticCurveTo(-6, -16, -16, -13);
      p.quadraticCurveTo(-12, -29, -13, -35); p.closePath();
    });
    ink(g, coat, sky, dark, 1.55);
    ink(g, path(p => {
      p.moveTo(-7,-42); p.quadraticCurveTo(-9,-29,-10,-20);
      p.moveTo(2,-34); p.quadraticCurveTo(7,-27,6,-18);
      p.moveTo(-13,-30); p.quadraticCurveTo(-1,-27,13,-29);
    }), null, alpha(paper,.53), .98);
    ink(g, path(p => {
      p.moveTo(-4, -38); p.quadraticCurveTo(5, -45, 11, -44);
      p.quadraticCurveTo(8, -39, 22, -38 + Math.sin(phase * 2) * 4);
      p.quadraticCurveTo(14, -35, 6, -39); p.closePath();
    }), cloth, dark, .73);
    dot(g, 2, -50, 7.2, 9.1, '#cbaa7a');
    ink(g, path(p => {
      p.moveTo(-14,-53); p.quadraticCurveTo(-7,-61,1,-67);
      p.quadraticCurveTo(9,-62,17,-53); p.quadraticCurveTo(3,-49,-14,-53);
      p.closePath();
    }), wood, dark, 1.15);
    ink(g, path(p => {
      p.moveTo(-9,-54); p.quadraticCurveTo(2,-57,13,-54);
    }), null, alpha(paper,.79), 1.04);
    if (c.air === 'rain') {
      const umbrella = path(p => {
        p.moveTo(-31, -67); p.quadraticCurveTo(-1, -105, 38, -67);
        p.quadraticCurveTo(18, -69, 9, -65); p.quadraticCurveTo(-8, -68, -31, -67);
        p.closePath();
      });
      ink(g, path(p => { p.moveTo(5,-84); p.lineTo(5,-27); }), null, dark, 1.7);
      ink(g, umbrella, red, dark, 1.25);
      for (const i of [-1, 0, 1]) ink(g, path(p => {
        p.moveTo(4,-85); p.quadraticCurveTo(i * 11,-77,4 + i * 22,-68);
      }), null, alpha(paper,.36), .72);
    }
    g.restore();
  }

  function print(g, c) {
    const e = scenery(c), {w, h, near, placement, waterline, phase} = e;
    const palette = colors[c.s.lighting] || colors[c.air === 'rain' || c.motif === 'eclipse' ? 'moonlight' : 'dusk'];
    const {paper, sky, horizon, mountain: distant, hill, tide, ink: soot, red, wood} = palette;
    const sun = c.s.lighting === 'moonlight' || c.motif === 'eclipse' ? '#eee5c6' : red;
    const side = placement > .55 ? -1 : 1;
    const frame = 15 + Math.min(w, h) * .008;
    g.save();
    g.scale(e.scale, e.scale);
    rectangle(g, paper, 0, 0, w, h);
    g.save();
    g.beginPath(); g.rect(frame, frame, w - frame * 2, h - frame * 2); g.clip();
    rectangle(g, ramp(g, 0, waterline, [[0, sky], [.52, '#8e9c92'], [.86, horizon], [1, paper]]), 0, 0, w, h);
    const sunX = w * clamp(placement + (placement > .50 ? .12 : -.16) + c.shift * .21, .20, .80);
    dot(g, sunX, h * .235, 30 * near, 30 * near, alpha(sun, .93));
    clouds(g, e, paper);
    [distant, '#657f84', hill].forEach((color, i) => mountain(g, e, i, color, true));
    water(g, e, palette.water, tide, paper);
    reflection(g, e, sunX, paper, 235, c.air === 'rain' ? .23 : .55);
    const travelboat = c.s.prop === 'boat' || c.kind === 'boat';
    const settlement = c.motif === 'city' || c.s.prop === 'lantern';
    if (settlement) houses(g, e, wood, soot, paper);
    let span;
    if (c.motif === 'arch' || c.s.prop === 'bridge') span = bridge(g, e, soot, wood, '#e0c69b', w * (.51 + c.shift * .23));
    const cx = clamp(c.x / e.scale, w * .17, w * .83);
    if (travelboat) {
      skiff(g, cx, waterline + 119 + h * .013 * Math.sin(phase * 1.4), .76 * near, e,
        [soot, wood, c.p.character?.accent || red, paper], c.kind === 'traveler');
    } else if (c.kind === 'bird') {
      bird(g, cx, waterline - (113 + Math.sin(phase * 1.38) * 30), .94 * near, phase, soot, paper);
    } else if (c.kind === 'traveler' && span) {
      const x = clamp(cx, span.left + 17, span.left + 2 * span.half - 20);
      const y = span.y((x - span.left) / (2 * span.half)) - 9;
      traveler(g, x, y, e, palette);
    } else if (c.kind === 'traveler') {
      const pathSide = placement < .5 ? -1 : 1;
      bank(g, e, '#344344', wood, pathSide);
      const x = pathSide < 0 ? mix(w * .07, w * .21, c.progress) : mix(w * .93, w * .79, c.progress);
      traveler(g, x, h * .845, e, palette);
    }
    bank(g, e, palette.pine, wood, side);
    const tree = c.s.prop === 'pine' || c.motif === 'forest' || c.s.framing !== 'close';
    if (tree) {
      const tx = side < 0 ? w * .032 : w * .96;
      pine(g, tx, h * .98, (1.23 + .08 * c.light) * near, soot, palette.pine, phase, side > 0);
      if (c.s.prop === 'lantern') lantern(g, side < 0 ? tx + 85 : tx - 85, h * .67, 15, red, soot, paper);
    }
    if (c.s.prop === 'birds') {
      for (let i = 0; i < 4; i++) bird(g, w * (.52 + i * .064) + phase * 7, h * (.29 - i * .027), .28 + i * .053,
        phase + i * .21, soot, paper);
    }
    weather(g, e, c.air === 'snow' ? paper : soot);
    fibers(g, w, h, soot);
    g.restore();
    g.strokeStyle = alpha(soot, .9); g.lineWidth = 2.4;
    g.strokeRect(frame, frame, w - frame * 2, h - frame * 2);
    g.lineWidth = .65;
    g.strokeRect(frame - 4.5, frame - 4.5, w - frame * 2 + 9, h - frame * 2 + 9);
    fibers(g, w, h, '#6d4b2e', true);
    g.restore();
  }

  function reed(g, x, y, scale, stance, t, color) {
    g.save();
    g.translate(x, y);
    g.scale(scale * stance, scale);
    for (let i = 0; i < 27; i++) {
      const base = (rand(i * 7) - .5) * 108;
      const top = 85 + rand(i * 11) * 112;
      const bend = 19 + rand(i * 23) * 47 + Math.sin(t * 1.1 + i * .31) * 9;
      const stem = path(p => {
        p.moveTo(base - 1, 0);
        p.quadraticCurveTo(base + bend * .18, -top * .61, base + bend, -top);
        p.quadraticCurveTo(base + bend * .31, -top * .51, base + 2.5, 0);
        p.closePath();
      });
      ink(g, stem, alpha(color, .25 + rand(i + 19) * .65));
      for (let j = 0; j < 3; j++) {
        const a = (j + 2) / 5, nodeX = base + bend * a * a, nodeY = -top * a;
        const dx = (j % 2 ? -1 : 1) * (13 + rand(i + j * 13) * 43);
        const leaf = path(p => {
          p.moveTo(nodeX, nodeY);
          p.quadraticCurveTo(nodeX + dx * .42, nodeY - 18, nodeX + dx, nodeY - 13);
          p.quadraticCurveTo(nodeX + dx * .69, nodeY - 9, nodeX, nodeY);
        });
        ink(g, leaf, alpha(color, .19 + rand(i + j * 9) * .59));
      }
      if (i % 4 === 0) dot(g, base + bend + 2, -top - 2, 2, 6 + rand(i * 3) * 5, alpha(color, .65));
    }
    g.restore();
  }

  function ricePaper(g, c, drawFigure) {
    const e = scenery(c), {w, h, near, placement, waterline, phase} = e;
    const paper = '#f0e9d8', edge = '#d8c7a5', dark = '#363b34', shade = '#788279', red = '#ac503a';
    g.save();
    g.scale(e.scale, e.scale);
    rectangle(g, ramp(g, 0, h, [[0, edge], [.20, paper], [.76, '#f3edde'], [1, '#e7dcc4']]), 0, 0, w, h);
    const sunX = w * (placement > .50 ? .37 : .65), sunY = h * .20;
    const dye = g.createRadialGradient(sunX, sunY, 0, sunX, sunY, 25 * near);
    [[0, alpha(red, .80)], [.72, alpha(red, .67)], [.97, alpha(red, .21)], [1, alpha(red, 0)]]
      .forEach(([position, color]) => dye.addColorStop(position, color));
    dot(g, sunX, sunY, 25 * near, 25 * near, dye);
    const distantScene = {...e, waterline: waterline - 20};
    mountain(g, distantScene, 0, '#9da89a', false);
    if (c.motif !== 'eclipse') mountain(g, distantScene, 1, '#9ca292', false);
    water(g, e, shade, '#a4ab98', paper, true);
    if (c.motif === 'arch' || c.s.prop === 'bridge') bridge(g, {...e, h: h * .91}, '#6d756b', '#aaa993', paper);
    const x = clamp(c.x / e.scale, w * .16, w * .84);
    if (c.s.prop === 'boat' || c.kind === 'boat') {
      skiff(g, x, waterline + 104 + 6 * Math.sin(phase * 1.3), .72 * near, e,
        [dark, '#77796a', alpha('#e7dbc4', .89), '#b9aa8e'], c.kind === 'traveler');
    } else if (c.kind === 'bird') {
      bird(g, x, waterline - 84 + Math.sin(phase * 1.4) * 24, near * .99, phase, dark, paper);
    } else if (c.kind === 'traveler') {
      const side = placement < .5 ? -1 : 1;
      bank(g, e, '#6c7565', '#c4bb9e', side);
      drawFigure(g, {...c, x: side < 0 ? w * .16 : w * .84, y: h * .87, u: 1.34 * near, custom: null}, 'paint', dark, red);
    }
    const stance = placement > .53 ? 1 : -1;
    const shore = stance > 0 ? w * .055 : w * .94;
    reed(g, shore, h * 1.01, (1.15 + c.light * .18) * near, stance, phase, dark);
    reed(g, shore + stance * w * .08, h * 1.035, .77 * near, stance, phase + .9, '#6b776a');
    if (c.s.prop === 'birds' || c.motif === 'water') {
      for (let i = 0; i < 3; i++) bird(g, (w * (.52 + i * .07) + phase * 12) % w, h * (.31 - i * .025),
        .24 + i * .11, phase + i * .22, '#626c63', paper);
    }
    weather(g, e, shade);
    fibers(g, w, h, '#75644b', true);
    g.restore();
  }

  global.FramebeatIllustrations = {print, ricePaper};
})(globalThis);
