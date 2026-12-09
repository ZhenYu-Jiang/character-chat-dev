import { NextRequest } from 'next/server';
import { deleteLocalBackup, checkAutomaticBackup, createLocalBackup, listLocalBackups, previewLocalRestore, restoreLocalBackup, StoreError } from '@/lib/server/local-store';
import { currentUser, mutationGuard, jsonBody, reply, failure } from '@/lib/server/http';
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export async function GET(request: NextRequest) {
  try { return reply(listLocalBackups(currentUser(request).id)); }
  catch(error) { return failure(error); }
}
export async function POST(request: NextRequest) {
  try {
    mutationGuard(request);
    const body = await jsonBody(request,4096), user = currentUser(request);
    if (body.action === 'check') { checkAutomaticBackup(user.id); return reply({ok:true}); }
    if (body.action === 'create') return reply(createLocalBackup(user.id));
    if (typeof body.id !== 'string' || body.id.length > 100) throw new StoreError('备份编号无效');
    if (body.action === 'delete' && body.confirmed === true) return reply(deleteLocalBackup(user.id,body.id));
    if (body.action === 'preview') return reply(previewLocalRestore(user.id,body.id));
    if (body.action === 'restore') return reply(restoreLocalBackup(user.id,body.id,body.revision));
    throw new StoreError('操作无效');
  } catch(error) { return failure(error); }
}
