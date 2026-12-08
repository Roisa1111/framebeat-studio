import {createWriteStream} from 'node:fs';
import {pipeline} from 'node:stream/promises';
import {Readable, Transform} from 'node:stream';

const commons = 'https://commons.wikimedia.org/w/api.php';
const musicLibrary = 'https://yinyueku.cn';
const catalogAgent = 'FramebeatStudio/1.0 (local music-video workspace; https://github.com/Win-Hao/music-mv)';
const limit = 80 * 1024 * 1024;
const sourceLifetime = 20 * 60 * 1000;
// Leave time for the media sweep before the catalog's 24-hour retention limit.
const onlineLifetime = 23 * 60 * 60 * 1000 + 55 * 60 * 1000;
const sources = new Map();

async function json(url, params) {
  const response = await fetch(url + '?' + new URLSearchParams(params), {
    headers: {'User-Agent': catalogAgent},
    signal: AbortSignal.timeout(12000),
  });
  if (!response.ok) throw Error('音乐目录暂不可用');
  const data = await response.json();
  if (data.error) throw Error('音乐目录暂不可用');
  return data;
}

const text = value => String(value || '').replace(/<[^>]*>/g, '').replace(/&amp;/g, '&').replace(/&quot;/g, '"').trim();

const sourceUnavailable = () => Object.assign(Error('这个版本暂时没有可用音频，请试试搜索结果中的其他版本。'), {status: 422});

function remember(item, source) {
  sources.set(item.id, {item, ...source, time: Date.now()});
  return {...item, importable: true};
}

async function fromMusicLibrary(query) {
  const data = await json(musicLibrary + '/api.php', {
    types: 'search', search_meta: '1', count: '10', pages: '1', name: query,
  });
  const rows = Array.isArray(data) ? data : data.items;
  if (!Array.isArray(rows)) throw Error('音乐库暂时无法返回搜索结果');
  const items = new Map();
  for (const row of rows) {
    if (!row || !['netease', 'tencent'].includes(row.source)) continue;
    const id = String(row.id ?? '');
    const title = text(typeof row.name === 'string' ? row.name : '').slice(0, 180);
    const provider = row.source === 'netease' ? '网易云音乐' : 'QQ 音乐';
    const url = row.source === 'netease' && /^\d{1,20}$/.test(id)
      ? 'https://music.163.com/song?id=' + id
      : row.source === 'tencent' && /^[A-Za-z0-9]{1,32}$/.test(id)
        ? 'https://y.qq.com/n/ryqq/songDetail/' + id : null;
    if (!title || !url) continue;
    const key = 'music-library-' + row.source + '-' + id;
    const item = {
      id: key, title, url, provider, source: '音乐库',
      artist: Array.isArray(row.artist) ? row.artist.filter(name => typeof name === 'string').map(text).filter(Boolean).join('、').slice(0, 160) : '',
      album: typeof row.album === 'string' ? text(row.album).slice(0, 160) : '',
    };
    const locator = typeof row.sign === 'string' && row.sign.length > 0 && row.sign.length <= 4096
      ? {types: 'url', id, source: row.source, sign: row.sign} : null;
    items.set(key, locator ? remember(item, {locator}) : item);
  }
  return {items: [...items.values()].slice(0, 20), partial: false};
}

function itemFromCommons(page) {
  const info = page.imageinfo?.[0];
  const meta = info?.extmetadata || {};
  const license = text(meta.LicenseShortName?.value);
  if (!info?.url?.startsWith('https://upload.wikimedia.org/') ||
      !(info.mime?.startsWith('audio/') || info.mime === 'application/ogg') ||
      /\.(mid|midi)$/i.test(page.title) || info.size > limit ||
      !/^(public domain|cc0|cc by(?:-sa)?\s[1-4]\.\d)/i.test(license)) return null;
  return {
    id: 'commons-' + page.pageid,
    title: text(page.title.replace(/^File:/i, '').replace(/\.[^.]+$/, '').replace(/_/g, ' ')),
    artist: text(meta.Artist?.value || meta.Credit?.value).slice(0, 160) || 'Wikimedia Commons',
    source: 'Wikimedia Commons', license, licenseUrl: meta.LicenseUrl?.value,
    url: info.descriptionurl, audio: info.url, duration: info.duration,
  };
}

async function fromCommons(query) {
  const data = await json(commons, {
    action: 'query', generator: 'search', gsrsearch: query + ' filetype:audio',
    gsrnamespace: '6', gsrlimit: '14', prop: 'imageinfo',
    iiprop: 'url|mime|size|extmetadata', iiextmetadatafilter: 'Artist|Credit|LicenseShortName|LicenseUrl',
    format: 'json',
  });
  return Object.values(data.query?.pages || {}).sort((a, b) => a.index - b.index)
    .map(itemFromCommons).filter(Boolean).slice(0, 6);
}

async function fromApple(query) {
  const data = await json('https://itunes.apple.com/search', {
    term: query, entity: 'song', country: /[\p{Script=Han}]/u.test(query) ? 'CN' : 'US', limit: '5',
  });
  return (data.results || []).filter(track => track.trackViewUrl?.startsWith('https://')).map(track => ({
    id: 'apple-' + track.trackId, title: track.trackName, artist: track.artistName,
    source: 'Apple Music', url: track.trackViewUrl, duration: track.trackTimeMillis / 1000,
  }));
}

export async function search(query, catalog) {
  const cutoff = Date.now() - sourceLifetime;
  for (const [key, entry] of sources) if (entry.time < cutoff) sources.delete(key);
  if (catalog !== 'other') {
    try {
      return await fromMusicLibrary(query);
    } catch {
      throw Error('音乐库暂时无法访问，可以换一个目录或上传本地音频');
    }
  }
  const results = await Promise.allSettled([fromCommons(query), fromApple(query)]);
  if (results.every(result => result.status === 'rejected')) throw Error('歌曲目录暂时无法访问，可以上传本地音频');
  const items = (results[0].value || []).map(({audio, ...item}) => remember(item, {audio}));
  return {items: [...items, ...(results[1].value || [])], partial: results.some(r => r.status === 'rejected')};
}

export async function sourceFor(id) {
  const entry = sources.get(id);
  if (!entry || Date.now() - entry.time > sourceLifetime) return null;
  if (!entry.locator) return entry;
  const data = await json(musicLibrary + '/api.php', entry.locator).catch(() => { throw sourceUnavailable(); });
  if (typeof data.url !== 'string' || !URL.canParse(data.url)) throw sourceUnavailable();
  const url = new URL(data.url);
  const netease = /^m\d+c?\.music\.126\.net$/.test(url.hostname);
  const tencent = url.hostname === 'aqqmusic.tc.qq.com' || /^isure\d*\.stream\.qqmusic\.qq\.com$/.test(url.hostname);
  const family = entry.locator.source === 'netease' ? netease : tencent;
  if (url.protocol !== 'https:' || url.username || url.password || url.port || !family ||
      !/\.(mp3|flac|m4a|ogg|aac)$/i.test(url.pathname)) throw sourceUnavailable();
  return {item: {...entry.item, expiresAt: Date.now() + onlineLifetime}, audio: url.href};
}

export async function downloadSource(source, target) {
  const response = await fetch(source.audio, {
    headers: {'User-Agent': catalogAgent}, redirect: 'error', signal: AbortSignal.timeout(45000),
  }).catch(error => {
    if (source.item.expiresAt) throw sourceUnavailable();
    throw error;
  });
  if (!response.ok || !response.body || Number(response.headers.get('content-length')) > limit) {
    await response.body?.cancel();
    if (source.item.expiresAt) throw sourceUnavailable();
    throw Error('无法导入该音源，可以尝试其他结果');
  }
  if (source.item.expiresAt && !/^(audio\/|application\/octet-stream\b)/i.test(response.headers.get('content-type') || '')) {
    await response.body.cancel();
    throw sourceUnavailable();
  }
  let size = 0;
  const cap = new Transform({
    transform(chunk, encoding, done) {
      size += chunk.length;
      if (size > limit) return done(Error('音源超过 80 MB'));
      done(null, chunk);
    },
  });
  await pipeline(Readable.fromWeb(response.body), cap, createWriteStream(target, {flags: 'wx'}));
}
