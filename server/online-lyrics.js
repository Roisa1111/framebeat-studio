import {Converter} from 'opencc-js';
import {isLyricText, simplified, simplifyLyric, trackInfo} from './lyric-library.js';

const traditional = Converter({from: 'cn', to: 'tw'});
const endpoint = 'https://lrclib.net/api/search';
const recent = new Map();
const identity = text => simplified(text || '').replace(/[^\p{L}\p{N}]/gu, '');
const credits = /^(?:制作|製作|配唱|吉他|和声|和聲|鼓手|监制|監製|发行|發行|编制|編制|出版|录制|錄製|录音师|錄音師|音樂製作|音乐制作|Bass|Guitar)\s*[:：]/iu;

function parseLrc(lrc, duration) {
  const offset = (Number(lrc.match(/^\[offset:([+-]?\d+)\]/im)?.[1]) || 0) / 1000;
  const lines = lrc.split(/\r?\n/u).flatMap(line => {
    const marks = [...line.matchAll(/\[(\d{1,3}):(\d{2})(?:[.:](\d{1,3}))?\]/g)];
    const text = simplifyLyric(line.replace(/^(?:\[[^\]]+\])+/, '').trim()).slice(0, 300);
    return marks.map(([, min, sec, ms]) => ({
      start: Math.max(0, 60 * Number(min) + Number(sec) + Number('0.' + (ms || 0)) - offset),
      text: isLyricText(text) && !credits.test(text) ? text : '',
    }));
  }).sort((a,b) => a.start - b.start);
  return lines.map(({start,text}, i) => ({start, end: Math.min(duration, start + 8, lines[i + 1]?.start ?? start + 5), text}))
    .filter(cue => cue.text && cue.end > cue.start);
}

function artistMatches(expected, provided) {
  const a = artistParts(expected).map(identity), b = artistParts(provided).map(identity);
  return Boolean(a.length && b.length && (a.every(key=>b.includes(key)) && (a.length===b.length || a.length>1) ||
    a.length>1 && b.length===1 && a[0]===b[0]));
}

const artistParts = value => (value || '').split(/\s*(?:[,、，/&]| feat\.? | with )\s*/iu).filter(Boolean);

async function find(track, duration) {
  const variations = [track.artist, artistParts(track.artist)[0]].filter(Boolean).flatMap(artist =>
    [[track.title,artist], [simplifyLyric(track.title),simplifyLyric(artist)], [traditional(track.title),traditional(artist)]]);
  const terms = variations.filter(([title,artist], i) => variations.findIndex(pair => pair[0] === title && pair[1] === artist) === i);
  const results = await Promise.allSettled(terms.map(async ([title, artist]) => {
    const url = new URL(endpoint);
    url.search = new URLSearchParams({track_name:title, artist_name:artist});
    const response = await fetch(url,{signal:AbortSignal.timeout(4500), headers:{'User-Agent':'Framebeat Studio/1.0 (local music video editor)'}});
    if (!response.ok) throw Error(String(response.status));
    const rows = await response.json();
    return Array.isArray(rows) ? rows : [];
  }));
  const matches = results.flatMap(result => result.status === 'fulfilled' ? result.value : []).flatMap(row => {
    if (row.instrumental || typeof row.syncedLyrics !== 'string' || row.syncedLyrics.length > 32000 ||
        !Number.isFinite(row.duration) || Math.abs(row.duration - duration) > 2 ||
        identity(row.trackName) !== identity(track.title) || !artistMatches(track.artist,row.artistName)) return [];
    const cues = parseLrc(row.syncedLyrics,duration);
    return cues.length >= 3 ? [{id:row.id, title:simplifyLyric(row.trackName), artist:simplifyLyric(row.artistName),
      cues, difference:Math.abs(row.duration-duration)}] : [];
  });
  return matches.sort((a,b) => a.difference - b.difference || b.cues.length - a.cues.length).slice(0,6);
}

export function onlineLyrics(asset) {
  const track = trackInfo(asset);
  if (process.env.FRAMEBEAT_ONLINE_LYRICS === 'off' || !track.title || !track.artist ||
      !/\p{Script=Han}/u.test(track.title + track.artist)) return Promise.resolve([]);
  const key = JSON.stringify([track.title, track.artist, Math.round(asset.duration)]);
  const previous = recent.get(key);
  if (previous && previous.expires > Date.now()) return previous.result;
  const entry = {expires:Date.now()+60000};
  entry.result = find(track,asset.duration).then(result => {
    if (result.length) entry.expires = Date.now() + 12 * 60 * 60 * 1000;
    return result;
  }).catch(() => []);
  if (recent.size >= 96) recent.delete(recent.keys().next().value);
  recent.set(key,entry);
  return entry.result;
}

const median = values => [...values].sort((a,b)=>a-b)[Math.floor(values.length / 2)];
function closeness(a,b) {
  if (a === b) return 1;
  if (Math.min(a.length,b.length) < 4) return 0;
  if ((a.includes(b) || b.includes(a)) && Math.min(a.length,b.length) >= .7 * Math.max(a.length,b.length)) return .9;
  const prior = Array.from({length:b.length+1},(_,i)=>i);
  for (let i=1;i<=a.length;i++) {
    let diagonal=prior[0];
    prior[0]=i;
    for(let j=1;j<=b.length;j++){
      const upper=prior[j];
      prior[j]=Math.min(upper+1,prior[j-1]+1,diagonal+Number(a[i-1]!==b[j-1]));
      diagonal=upper;
    }
  }
  return 1-prior.at(-1)/Math.max(a.length,b.length);
}

export function withOnlineLyrics(asset, result, matches) {
  if (!matches.length || result.library?.confirmed > 0) return result;
  const heard = result.cues.map(cue => ({...cue,key:identity(cue.text)}));
  const candidates=matches.map(reference => {
    const rows=reference.cues.map(cue => ({...cue,key:identity(cue.text)}));
    const anchors=[];
    for(const line of rows){
      const nearby=heard.filter(cue => Math.abs(cue.start-line.start)<=3);
      const best=nearby.map(cue=>({cue,score:closeness(line.key,cue.key)}))
        .filter(item=>item.score>=.72).sort((a,b)=>b.score-a.score||Math.abs(a.cue.start-line.start)-Math.abs(b.cue.start-line.start))[0];
      if(best) anchors.push({line,heard:best.cue,delta:best.cue.start-line.start,score:best.score});
    }
    const shift=anchors.length?median(anchors.map(item=>item.delta)):0;
    const stable=anchors.filter(item=>Math.abs(item.delta-shift)<=.85);
    return {reference,rows,shift,stable};
  }).sort((a,b)=>b.stable.length-a.stable.length||a.reference.difference-b.reference.difference);
  const {reference,rows,shift,stable}=candidates[0];
  const aligned=stable.length>=3 && stable.at(-1).line.start-stable[0].line.start>=12;
  // A catalog match without vocal anchors keeps its reference timeline clearly labeled.
  const cues=rows.map((line,i)=>{
    const anchor=aligned && stable.find(item=>item.line===line);
    const start=Math.max(0,anchor?anchor.heard.start:line.start+(aligned?shift:0));
    const next=(rows[i+1]?.start ?? asset.duration)+(aligned?shift:0);
    const end=Math.min(asset.duration,anchor && anchor.score===1 ? anchor.heard.end : line.end+(aligned?shift:0),Math.max(start+.08,next));
    const exact=anchor && anchor.score===1;
    return {start,end,text:line.text,...(exact && anchor.heard.times?{times:anchor.heard.times}:{}),
      timing:exact?'audio':'reference',lowConfidence:!exact};
  }).filter(cue=>cue.end>cue.start).sort((a,b)=>a.start-b.start).map((cue,i,all)=>{
    const end=Math.min(cue.end,all[i+1]?.start ?? asset.duration);
    const times=cue.times?.map(([a,b])=>[Math.min(a,end),Math.min(b,end)]);
    return {...cue,end,...(times?{times}:{})};
  }).filter(cue=>cue.end>cue.start);
  if (!cues.length) return result;
  return {...result,cues,online:{title:reference.title,artist:reference.artist,id:reference.id,aligned,
    audioCues:cues.filter(cue=>cue.timing==='audio').length,total:cues.length}};
}
