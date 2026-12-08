import path from 'node:path';

export function mediaExpiry(filename) {
  const match = /^online-(\d{13})-/.exec(path.basename(filename || ''));
  return match ? Number(match[1]) : null;
}

export function expiringFileName(filename, expiresAt) {
  return expiresAt ? 'online-' + expiresAt + '-' + filename : filename;
}
