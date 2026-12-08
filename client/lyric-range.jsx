import React, {useState} from 'react';

let converter;
export async function simplifyText(text) {
  converter ??= import('opencc-js').then(({Converter}) => Converter({from:'tw',to:'cn'}));
  return (await converter)(text);
}

export function formatTime(value, precision = 0) {
  const seconds = Math.max(0, Number(value) || 0);
  const factor = 10 ** precision;
  const total = precision ? Math.round(seconds * factor) / factor : Math.floor(seconds);
  const minutes = Math.floor(total / 60);
  const remainder = (total - minutes * 60).toFixed(precision).padStart(precision ? precision + 3 : 2, '0');
  return String(minutes).padStart(2, '0') + ':' + remainder;
}

export function parseTime(value) {
  const text = value.trim().replace('：', ':').replace(',', '.');
  if (/^\d+(?:\.\d{1,3})?$/.test(text)) return Number(text);
  const parts = /^(\d{1,3}):([0-5]?\d)(?:\.(\d{1,3}))?$/.exec(text);
  return parts ? Number(parts[1]) * 60 + Number(parts[2]) + Number('0.' + (parts[3] || 0)) : NaN;
}

export function readSrtCues(content) {
  const toSeconds = stamp => stamp.replace(',', '.').split(':').reduce((sum, part) => 60 * sum + Number(part), 0);
  return content.replace(/\r\n/g, '\n').split(/\n\s*\n/).flatMap(block => {
    const cue = block.match(/(\d+:\d{2}:\d{2}[,.]\d{3})\s+-->\s+(\d+:\d{2}:\d{2}[,.]\d{3})[^\n]*\n([\s\S]+)$/);
    if (!cue) return [];
    const [, start, end, text] = cue;
    return [{start:toSeconds(start),end:toSeconds(end),text:text.replace(/<[^>]+>/g,'').replace(/\s+/g,' ').trim()}];
  }).filter(cue=>cue.start < cue.end && cue.text).sort((a,b)=>a.start-b.start);
}

export function ClockField({label, value, onCommit}) {
  const [draft, setDraft] = useState(null);
  const [invalid, setInvalid] = useState(false);
  function commit() {
    if (draft === null) return;
    const number = parseTime(draft);
    if (!Number.isFinite(number)) {
      setInvalid(true);
      return;
    }
    onCommit(number);
    setDraft(null);
    setInvalid(false);
  }
  return <label className="clock-field">{label}
    <input type="text" aria-label={label} placeholder="00:00" maxLength={11} autoComplete="off" spellCheck={false}
      value={draft ?? formatTime(value, Number.isInteger(value) ? 0 : 3)} aria-invalid={invalid || undefined}
      onChange={e=>{setDraft(e.target.value);setInvalid(false);}}
      onBlur={commit}
      onKeyDown={e=>{
        if(e.key==='Enter'){e.preventDefault();e.currentTarget.blur();}
        if(e.key==='Escape'){setDraft(null);setInvalid(false);}
      }}/>
    {invalid && <small>请输入分:秒，例如 01:30。</small>}
  </label>;
}

export function RangePicker({mode, onMode, cues, startIndex, endIndex, onLyrics, offset, end, onStart, onEnd, onWhole, duration}) {
  const option = (cue,index,atEnd) => <option value={index} key={index}>{formatTime(atEnd?cue.end:cue.start)} · {cue.text}</option>;
  return <section className="range-picker" aria-label="画面范围">
    <div className="segments" aria-label="范围方式">
      <button type="button" aria-pressed={mode==='lyrics'} onClick={()=>onMode('lyrics')}>歌词范围</button>
      <button type="button" aria-pressed={mode==='clip'} onClick={()=>onMode('clip')}>片段范围</button>
    </div>
    {mode==='lyrics' ? cues.length ? <div className="lyric-range-select">
      <label>起始歌词<select aria-label="起始歌词" value={startIndex} onChange={e=>onLyrics(Number(e.target.value),Math.max(Number(e.target.value),endIndex))}>
        {cues.map((cue,index)=>option(cue,index,false))}
      </select></label>
      <label>结束歌词<select aria-label="结束歌词" value={endIndex} onChange={e=>onLyrics(Math.min(startIndex,Number(e.target.value)),Number(e.target.value))}>
        {cues.map((cue,index)=>option(cue,index,true))}
      </select></label>
    </div> : null : <>
      <div className="trim"><ClockField label="起点（分:秒）" value={offset} onCommit={onStart}/>
        <span aria-hidden="true">—</span><ClockField label="终点（分:秒）" value={end} onCommit={onEnd}/></div>
      <button className="text-button" type="button" onClick={onWhole}>使用整首</button>
    </>}
    {(mode==='clip'||cues.length>0) && <p className="range-summary mono">{formatTime(offset)}–{formatTime(end)}<span>全曲 {formatTime(duration)}</span></p>}
  </section>;
}
