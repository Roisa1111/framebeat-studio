import {execFile} from 'node:child_process';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import {promisify} from 'node:util';
import ffmpeg from '@ffmpeg-installer/ffmpeg';
import {libraryRevision, trackInfo} from './lyric-library.js';
import {verifyLyrics} from './lyric-alignment.js';
import {onlineLyrics, withOnlineLyrics} from './online-lyrics.js';

const exec = promisify(execFile);
const root = path.resolve('.mv-jobs');
const python = process.env.FRAMEBEAT_LYRICS_PYTHON || path.resolve('.mv-lyrics-venv/bin/python');
const model = process.env.FRAMEBEAT_WHISPER_MODEL || 'mlx-community/whisper-large-v3-turbo-4bit';
const jobs = new Map();
const checked = new Map();
let queue = Promise.resolve();

async function prepareLyrics(asset, raw) {
  const checked = verifyLyrics(asset,raw);
  return withOnlineLyrics(asset, checked, await onlineLyrics(asset));
}

export async function transcriptionFor(asset, {start = false, language} = {}) {
  const cache = path.join(root, asset.id + '.transcript.json');
  const active = jobs.get(asset.id);
  if (active && active.status !== 'failed') {
    const online = active.references?.[0];
    if (online) return {...active, references: undefined, ...withOnlineLyrics(asset,{cues:[]},active.references)};
    return {...active, references: undefined};
  }
  if (!language && fs.existsSync(cache)) {
    const saved = checked.get(asset.id);
    if (saved?.revision === libraryRevision && saved.expires > Date.now()) return saved.result;
    const result = prepareLyrics(asset, JSON.parse(fs.readFileSync(cache, 'utf8')));
    if (checked.size >= 24) checked.delete(checked.keys().next().value);
    checked.set(asset.id, {revision: libraryRevision, expires:Date.now()+60000, result});
    return result;
  }
  if (!start && !active) return {status: 'idle'};
  if (!start || !fs.existsSync(python)) {
    const result=await prepareLyrics(asset,{status:'done',cues:[]});
    if(result.online)return result;
    return active || {status:'unavailable',error:'本机尚未配置 Whisper，可导入带时间轴的歌词'};
  }

  const track = trackInfo(asset);
  const hint = language || (/\p{Script=Han}/u.test(track.title + track.artist) ? 'zh' : 'auto');
  const job = {status: 'queued', requestedLanguage: hint};
  jobs.set(asset.id, job);
  onlineLyrics(asset).then(references => {job.references=references});
  queue = queue.then(async () => {
    const folder = await fsp.mkdtemp(path.join(root, 'transcribe-'));
    try {
      job.status = 'transcribing';
      const wav = path.join(folder, 'vocals.wav');
      await exec(ffmpeg.path, ['-v', 'error', '-i', path.join(root, 'media', path.basename(asset.url)),
        '-vn', '-ac', '1', '-ar', '16000', '-c:a', 'pcm_s16le', wav], {timeout: 120000});
      const {stdout} = await exec(python, [path.resolve('server/transcribe_lyrics.py'), wav, model, hint], {
        env: {HOME: process.env.HOME, PATH: process.env.PATH, HF_HOME: process.env.HF_HOME,
          FRAMEBEAT_WHISPER_BACKEND: process.env.FRAMEBEAT_WHISPER_BACKEND, PYTHONDONTWRITEBYTECODE: '1'},
        timeout: 30 * 60 * 1000, maxBuffer: 8 * 1024 * 1024,
      });
      const result = JSON.parse(stdout);
      await fsp.writeFile(cache + '.tmp', JSON.stringify({status: 'done', ...result}));
      await fsp.rename(cache + '.tmp', cache);
      checked.delete(asset.id);
      jobs.delete(asset.id);
    } finally {
      await fsp.rm(folder, {recursive: true, force: true});
    }
  }).catch(error => {
    console.error('Whisper failed:', (error.stderr || error.message).trim().split('\n').at(-1));
    job.status = 'failed';
    job.error = '歌词识别失败，可以重试或导入带时间轴的 SRT';
  });
  return job;
}
