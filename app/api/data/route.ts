import { NextRequest } from 'next/server';
import { findPassages, recordUsage, usageHistory, commit, commitOperations, dataVersions, mutate, versionedRows, snapshot, dataLibrary, StoreError } from '@/lib/server/local-store';
import { currentUser, mutationGuard, jsonBody, reply, failure } from '@/lib/server/http';
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export async function GET(request: NextRequest) {
  try {
    const user = currentUser(request);
    if (request.nextUrl.searchParams.get('view') === 'usage') return reply(usageHistory(user.id, request.nextUrl.searchParams.get('scope')));
    if (request.nextUrl.searchParams.get('view') === 'library') return reply(dataLibrary(user.id));
    if (request.nextUrl.searchParams.get('view') === 'versions') return reply(dataVersions(user.id));
    const table = request.nextUrl.searchParams.get('table'), filter = request.nextUrl.searchParams.get('filter');
    return reply(table ? versionedRows(user.id,table,filter ? JSON.parse(filter) : undefined) : snapshot(user.id));
  } catch(error) { return failure(error); }
}
export async function POST(request: NextRequest) {
  try {
    mutationGuard(request); const body = await jsonBody(request), user = currentUser(request);
    if (body.action === 'search') return reply(findPassages(user.id,body.query,body.favorites === true,body.offset));
    if (body.action === 'usage') { recordUsage(user.id, body); return reply({ok:true}); }
    if (body.action === 'apply') { commitOperations(user.id,body.versions,body.operations,body.reads); return reply({ok:true}); }
    if (body.action === 'commit') { commit(user.id,body.versions ?? body.revision,body.tables,body.reads); return reply({ok:true}); }
    if (!Array.isArray(body.args)) throw new StoreError('操作参数无效');
    return reply({value:mutate(user.id,body.table,body.action,body.args)});
  } catch(error) { return failure(error); }
}
