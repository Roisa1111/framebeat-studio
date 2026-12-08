import {isLyricText, simplified, simplifyLyric, referenceFor} from './lyric-library.js';

const units = text => Array.from(text.matchAll(/[A-Za-z0-9][A-Za-z0-9'’]*|[^\s\p{P}\p{S}]/gu));
const rowUnits = text => units(text.normalize('NFKC'));

function align(observed, reference) {
  const n = observed.length, m = reference.length;
  const moves = new Uint8Array((n + 1) * (m + 1));
  let previous = new Int32Array(m + 1), values = new Int32Array(m + 1);
  for (let i = 1; i <= n; i++) {
    values[0] = -2 * i;
    moves[i * (m + 1)] = 2;
    for (let j = 1; j <= m; j++) {
      const diagonal = previous[j - 1] + (observed[i - 1] === reference[j - 1] ? 4 : -3);
      const remove = previous[j] - 2;
      const insert = values[j - 1] - 2;
      values[j] = Math.max(diagonal, remove, insert);
      moves[i * (m + 1) + j] = values[j] === diagonal ? 1 : values[j] === remove ? 2 : 3;
    }
    [previous, values] = [values, previous];
  }
  let j = previous.reduce((best, value, index) => value > previous[best] ? index : best, 0);
  const matches = Array(n).fill(-1);
  for (let i = n; i > 0;) {
    const move = moves[i * (m + 1) + j];
    if (move === 1) matches[--i] = --j;
    else if (move === 2) i--;
    else j--;
  }
  return matches;
}

export function verifyLyrics(asset, result) {
  const original = result.cues.map(cue => ({...cue,text:simplifyLyric(cue.text)})).filter(cue => isLyricText(cue.text));
  const reference = referenceFor(asset);
  if (!reference) return {...result, cues: original, library: null};
  const target = {title: reference.title, artist: reference.artist, source: reference.source, confirmed: 0, corrected: 0};
  const lines = simplifyLyric(reference.lyrics).split('\n').map(text => ({text: text.normalize('NFKC'), tokens: rowUnits(text)}));
  const indexed = lines.flatMap(line => line.tokens.map((token, index) => ({line, token, index, key: simplified(token[0])})));
  const heard = original.map(cue => rowUnits(cue.text).map(token => simplified(token[0])));
  const flat = heard.flat(), keys = indexed.map(token => token.key);
  if (!flat.length || !keys.length || flat.length * keys.length > 16000000) return {...result, cues: original, library: target};
  const mapping = align(flat, keys);
  const equal = (token, position) => keys[mapping[position]] === token;
  const anchors = flat.filter(equal).length;
  if (anchors < Math.min(8, flat.length) || anchors / flat.length < .44) return {...result, cues: original, library: target};

  let position = 0;
  const cues = original.map((cue, i) => {
    const tokens = heard[i], indices = mapping.slice(position, position + tokens.length).filter(index => index >= 0);
    const same = tokens.filter((token, j) => equal(token, position + j)).length;
    position += tokens.length;
    if (same < Math.min(3, tokens.length) || same < .58 * tokens.length || !indices.length) return cue;
    const from = indices[0], to = indices.at(-1);
    if (to - from + 1 !== tokens.length || indices.length !== tokens.length) return cue;
    const a = indexed[from], b = indexed[to];
    const text = a.line === b.line
      ? a.line.text.slice(a.token.index, b.token.index + b.token[0].length)
      : indexed.slice(from, to + 1).map(item => item.token[0]).join('');
    target.confirmed++;
    if (text !== cue.text) target.corrected++;
    return {...cue, text, lowConfidence: false, verified: true, ...(text !== cue.text ? {originalText: cue.text} : {})};
  });
  return {...result, cues, library: target};
}
