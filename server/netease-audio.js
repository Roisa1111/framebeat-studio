import {createDecipheriv} from 'node:crypto';
import {open} from 'node:fs/promises';

const signature = Buffer.from('CTENFDAM');
const keyPrefix = Buffer.from('neteasecloudmusic');
const containerKey = Buffer.from('hzHRAmso5kInbaxW');
const blockSize = 1024 * 1024;
const invalid = () => Object.assign(Error('无法读取这份 NCM 音频，请重新上传，或换用可直接播放的 MP3、FLAC。'), {status: 415});

export async function isNcmAudio(filename) {
  const file = await open(filename, 'r');
  try {
    const header = Buffer.alloc(signature.length);
    await file.read(header, 0, header.length, 0);
    return header.equals(signature);
  } finally {
    await file.close();
  }
}

function audioMask(encryptedKey) {
  let key;
  try {
    const cipher = createDecipheriv('aes-128-ecb', containerKey, null);
    key = Buffer.concat([cipher.update(encryptedKey.map(byte => byte ^ 0x64)), cipher.final()]);
  } catch {
    throw invalid();
  }
  if (key.length <= keyPrefix.length || !key.subarray(0, keyPrefix.length).equals(keyPrefix)) throw invalid();
  key = key.subarray(keyPrefix.length);
  const box = Uint8Array.from({length: 256}, (_, index) => index);
  let index = 0;
  for (let i = 0; i < box.length; i++) {
    index = (index + box[i] + key[i % key.length]) & 255;
    [box[i], box[index]] = [box[index], box[i]];
  }
  return box.map((_, i) => {
    const next = (i + 1) & 255;
    return box[(box[next] + box[(next + box[next]) & 255]) & 255];
  });
}

export async function decodeNcmAudio(filename, output) {
  const file = await open(filename, 'r');
  try {
    const {size} = await file.stat();
    let cursor = 10;
    function skip(length) {
      if (cursor + length > size) throw invalid();
      cursor += length;
    }
    async function read(length) {
      const start = cursor;
      skip(length);
      const buffer = Buffer.alloc(length);
      const {bytesRead} = await file.read(buffer, 0, length, start);
      if (bytesRead !== length) throw invalid();
      return buffer;
    }
    const uint32 = async () => (await read(4)).readUInt32LE();
    const keyLength = await uint32();
    if (keyLength < 32 || keyLength > 4096 || keyLength % 16 !== 0) throw invalid();
    const mask = audioMask(await read(keyLength));
    skip(await uint32());
    skip(5);
    // Recent containers pad the cover frame separately from the image bytes.
    const coverFrame = await uint32();
    const coverImage = await uint32();
    if (coverImage > coverFrame) throw invalid();
    skip(coverFrame);
    if (cursor >= size) throw invalid();

    const writer = await open(output, 'wx', 0o600);
    try {
      const payloadStart = cursor;
      const buffer = Buffer.allocUnsafe(Math.min(blockSize, size - payloadStart));
      while (cursor < size) {
        const offset = cursor - payloadStart;
        const length = Math.min(buffer.length, size - cursor);
        const {bytesRead} = await file.read(buffer, 0, length, cursor);
        if (!bytesRead) throw invalid();
        for (let i = 0; i < bytesRead; i++) buffer[i] ^= mask[(offset + i) & 255];
        await writer.writeFile(buffer.subarray(0, bytesRead));
        cursor += bytesRead;
      }
    } finally {
      await writer.close();
    }
  } finally {
    await file.close();
  }
}
