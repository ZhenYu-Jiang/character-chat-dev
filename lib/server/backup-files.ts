import { closeSync, fsyncSync, mkdirSync, openSync, readFileSync, renameSync, unlinkSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
// IDs come from account records and randomUUID; no request can choose a path.
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
function location(root: string, owner: string, id: string) {
  if (!uuid.test(owner) || !uuid.test(id)) throw new Error('Invalid backup identifier');
  return resolve(root, 'backups', owner, id + '.enc');
}
export function writeBackupFile(root: string, owner: string, id: string, contents: string) {
  const target = location(root, owner, id), temporary = target + '.tmp';
  mkdirSync(resolve(root, 'backups', owner), { recursive: true });
  const fd = openSync(temporary, 'wx', 0o600);
  try { writeFileSync(fd, contents, 'utf8'); fsyncSync(fd); }
  catch (error) { closeSync(fd); unlinkSync(temporary); throw error; }
  closeSync(fd);
  try { renameSync(temporary, target); }
  catch (error) { unlinkSync(temporary); throw error; }
}
export function readBackupFile(root: string, owner: string, id: string) { return readFileSync(location(root, owner, id), 'utf8'); }
export function removeBackupFile(root: string, owner: string, id: string) {
  try { unlinkSync(location(root, owner, id)); }
  catch (error) { if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error; }
}
