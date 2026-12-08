import { resolve } from 'node:path';

export const srcDir = resolve(import.meta.dirname, '../..');
export const lastStarted = new Date();
function minTwoDigits(n: number) { return (n < 10 ? '0' : '') + n; }
export const logDate = `${minTwoDigits(lastStarted.getMonth() + 1)}-${minTwoDigits(lastStarted.getDate())}-${lastStarted.getFullYear()}`;
