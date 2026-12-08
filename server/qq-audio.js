import {createReadStream} from 'node:fs';
import {readFile, open} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import path from 'node:path';
import createDecoder from '@xhacker/qmcwasm';

const marker = Buffer.from('musicex\0');
const extension = /\.(mflac\d*|mgg\d*|qmc(?:0|3|flac|ogg))$/i;
const blockSize = 2 ** 20;

const unsupported = message => Object.assign(Error(message), {status: 415});

export async function fileFingerprint(filename) {
  const digest = createHash('sha256');
  for await (const block of createReadStream(filename)) digest.update(block);
  return digest.digest('hex');
}

export async function qqAudioFormat(filename, name) {
  const ext = extension.exec(name)?.[1].toLowerCase();
  if (!ext) return null;
  const file = await open(filename, 'r');
  try {
    const {size} = await file.stat();
    const footer = Buffer.alloc(marker.length);
    if (size >= footer.length) await file.read(footer, 0, footer.length, size - footer.length);
    if (footer.equals(marker)) return {ext, needsKey: true};
    const header = Buffer.alloc(12);
    await file.read(header, 0, header.length, 0);
    if (['fLaC', 'OggS', 'RIFF'].includes(header.toString('ascii', 0, 4)) ||
      header.toString('ascii', 0, 3) === 'ID3' || header.toString('ascii', 4, 8) === 'ftyp') return null;
    const audioFormat = ext.includes('flac') ? 'flac' : /^(mgg|qmcogg)/.test(ext) ? 'ogg' : 'mp3';
    return {ext, audioFormat, needsKey: false};
  } finally {
    await file.close();
  }
}

export async function linkedQqAudio(root, filename) {
  const links = await readFile(path.join(root, 'qq-audio-links.json'), 'utf8').then(JSON.parse, error => {
    if (error.code !== 'ENOENT') throw error;
    return {};
  });
  return links[await fileFingerprint(filename)];
}

export async function decodeQqAudio(filename, output, format) {
  if (format.needsKey) throw unsupported('这是新版 QQ 音乐加密文件，文件内没有曲目密钥。请上传同一版本的 MP3、WAV 或 FLAC。');
  const file = await open(filename, 'r');
  try {
    const {size} = await file.stat();
    if (size < 12) throw unsupported('这份 QQ 音乐文件不完整，请重新选择原文件。');
    const decoder = await createDecoder();
    const ptr = decoder._malloc(blockSize);
    if (!ptr) throw Error('音频解码器内存不足');
    try {
      const buffer = Buffer.allocUnsafe(Math.min(blockSize, size));
      const tail = await file.read(buffer, 0, buffer.length, size - buffer.length);
      decoder.HEAPU8.set(buffer.subarray(0, tail.bytesRead), ptr);
      const footer = decoder.preDec(ptr, tail.bytesRead, '.' + format.ext);
      if (footer < 0 || footer >= size) throw unsupported('这份 QQ 音乐文件无法离线解码，请上传可直接播放的同版本音频。');
      const writer = await open(output, 'wx', 0o600);
      // Write only the audio payload and let FFmpeg validate both the stream and duration.
      try {
        for (let offset = 0; offset < size - footer;) {
          const {bytesRead} = await file.read(buffer, 0, Math.min(buffer.length, size - footer - offset), offset);
          if (!bytesRead) throw unsupported('这份 QQ 音乐文件不完整，请重新选择原文件。');
          decoder.HEAPU8.set(buffer.subarray(0, bytesRead), ptr);
          if (decoder.decBlob(ptr, bytesRead, offset) !== bytesRead) throw unsupported('QQ 音乐离线解码失败。');
          await writer.writeFile(decoder.HEAPU8.subarray(ptr, ptr + bytesRead));
          offset += bytesRead;
        }
      } finally {
        await writer.close();
      }
    } finally {
      decoder._free(ptr);
    }
  } finally {
    await file.close();
  }
}
