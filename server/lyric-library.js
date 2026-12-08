import path from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {Converter} from 'opencc-js';

const simplify = Converter({from: 'tw', to: 'cn'});
export const simplifyLyric = text => simplify(text);
export const simplified = text => simplifyLyric(text.normalize('NFKC')).toLowerCase();
const key = text => simplified(text).replace(/[^\p{L}\p{N}]/gu, '');
const clean = (value, max = 160) => typeof value === 'string' ? value.trim().slice(0, max) : '';
const invalid = message => Object.assign(Error(message), {status: 400});

function fileInfo(name) {
  const label = clean(path.parse(path.basename(name || '')).name);
  const match = /^(.+?)(?:\s+[-–—]\s+|[-–—])(.+)$/.exec(label);
  return match ? {artist: match[1].trim(), title: match[2].trim()} : {artist: '', title: label};
}

export function trackInfo(asset) {
  const fallback = fileInfo(asset.name);
  return {
    title: clean(asset.tags?.title || asset.source?.title) || fallback.title,
    artist: clean(asset.tags?.artist || asset.source?.artist) || fallback.artist,
  };
}

export function isLyricText(text) {
  return Boolean(key(text)) &&
    !/^(?:zither har[p]?|music|instrumental|no lyrics|\[?(?:纯音乐|前奏|间奏|尾奏|音乐|暂无歌词)\]?)[.。!]*$/i.test(text.trim()) &&
    !/^(?:(?:作?词|作?曲|編曲|编曲|制作人|演唱|歌曲|歌手|词曲|詞曲|混音|录音|錄音|母带|OP|SP|Producer|Lyrics|Composer)\s*[:：])/iu.test(text.trim());
}

function lyricLines(text) {
  return text.split(/\r?\n/).map(line => line.replace(/^(?:\s*\[[^\]]+\])+/g, '').trim())
    .filter(line => line.length <= 300 && isLyricText(line));
}

function lrcInfo(data, name, fallback) {
  const fromName = fileInfo(name);
  const meta = tag => clean(data.match(new RegExp('^\\[' + tag + ':([^\\]\\r\\n]*)\\]', 'im'))?.[1]);
  return {title: meta('ti') || (fromName.artist ? fromName.title : fallback?.title) || fromName.title,
    artist: meta('ar') || fromName.artist || fallback?.artist, lyrics: data};
}

let db;
export let libraryRevision = 0;
function database() {
  if (db) return db;
  const file = path.resolve(process.env.FRAMEBEAT_LYRIC_DB || '.mv-jobs/lyrics.sqlite');
  db = new DatabaseSync(file);
  db.exec(`PRAGMA journal_mode = WAL;
    CREATE TABLE IF NOT EXISTS songs (
      title_key TEXT NOT NULL, artist_key TEXT NOT NULL, duration REAL NOT NULL,
      title TEXT NOT NULL, artist TEXT NOT NULL, lyrics TEXT NOT NULL, source TEXT NOT NULL,
      PRIMARY KEY (title_key, artist_key, duration)
    )`);
  return db;
}
export const librarySize = () => database().prepare('SELECT count(*) AS total FROM songs').get().total;

export function importLyrics(content, filename, fallback) {
  const data = content.toString('utf8').replace(/^\uFEFF/, '');
  const extension = path.extname(filename).toLowerCase();
  let rows;
  try {
    if (extension === '.lrc') rows = [lrcInfo(data, filename, fallback)];
    else if (extension === '.jsonl' || extension === '.ndjson') rows = data.split(/\r?\n/).filter(line => line.trim()).map(line => JSON.parse(line));
    else if (extension === '.json') {
      const value = JSON.parse(data);
      rows = Array.isArray(value) ? value : Array.isArray(value?.songs) ? value.songs : [value];
    } else throw invalid('请选择 UTF-8 的 JSON、JSONL 或 LRC 文件');
  } catch (error) {
    if (error.status) throw error;
    throw invalid('无法解析歌词库，请检查 JSON 或 JSONL 文件格式');
  }
  if (rows.length > 100000) throw invalid('单次最多导入 100,000 首歌');
  const db = database();
  const insert = db.prepare(`INSERT INTO songs VALUES (?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(title_key, artist_key, duration) DO UPDATE SET
      title=excluded.title, artist=excluded.artist, lyrics=excluded.lyrics, source=excluded.source`);
  let imported = 0;
  db.exec('BEGIN');
  try {
    for (const row of rows) {
      const title = clean(row?.title ?? row?.name ?? row?.['歌名']);
      const artist = clean(row?.artist ?? row?.singer ?? row?.['歌手']);
      const raw = row?.lyrics ?? row?.lyric ?? row?.lrc ?? row?.['歌词'];
      const titleKey = key(title), artistKey = key(artist);
      const lines = lyricLines(simplifyLyric(clean(Array.isArray(raw) ? raw.filter(line => typeof line === 'string').join('\n') : raw, 24000)));
      if (!titleKey || !artistKey || !lines.length) continue;
      const duration = Number(row.duration);
      insert.run(titleKey, artistKey, duration > 0 && duration <= 3600 ? Math.round(duration) : 0,
        title, artist, lines.join('\n'), clean(row.source) || filename);
      imported++;
    }
    if (!imported) throw invalid('导入至少需要歌名、歌手和歌词。LRC 可使用[ti:歌名]、[ar:歌手]或“歌手 - 歌名.lrc”');
    db.exec('COMMIT');
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
  libraryRevision++;
  return {imported, skipped: rows.length - imported, total: librarySize()};
}

export function referenceFor(asset) {
  const {title, artist} = trackInfo(asset);
  if (!title || !artist) return null;
  return database().prepare(`SELECT title, artist, lyrics, source FROM songs WHERE title_key = ? AND artist_key = ?
    AND (duration = 0 OR abs(duration - ?) <= 6)
    ORDER BY duration = 0, abs(duration - ?), duration LIMIT 1`).get(key(title), key(artist), asset.duration, asset.duration) || null;
}
