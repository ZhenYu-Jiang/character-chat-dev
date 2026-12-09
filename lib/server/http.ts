import { NextRequest, NextResponse } from 'next/server';
import { sessionUser, StoreError } from './local-store';
export const cookieName = 'character_chat_session';
export function currentUser(request: NextRequest) {
  const user = sessionUser(request.cookies.get(cookieName)?.value || '');
  if (!user) throw new StoreError('请先登录', 401);
  const expected = request.headers.get('x-account-id');
  if (!expected || expected !== user.id) throw new StoreError('登录账号已变化，请重新加载页面', 409, 'ACCOUNT_CHANGED');
  if (request.nextUrl.pathname !== '/api/auth' && request.headers.get('x-data-epoch') !== String(user.epoch) && (user.epoch !== 0 || request.headers.has('x-data-epoch'))) throw new StoreError('资料已恢复，正在重新加载页面。',409,'DATA_RESTORED');
  return user;
}
export function mutationGuard(request: NextRequest) {
  const origin = request.headers.get('origin');
  if (request.headers.get('x-character-chat') !== '1' || (origin && new URL(origin).host !== request.headers.get('host')) || request.headers.get('sec-fetch-site') === 'cross-site') throw new StoreError('请求来源无效', 403);
}
export async function jsonBody(request: NextRequest, max = 64 * 1024 * 1024) {
  const reader = request.body?.getReader(); if (!reader) throw new StoreError('请求内容为空');
  let size = 0; const chunks: Uint8Array[] = [];
  while (true) { const {done,value} = await reader.read(); if (done) break; size += value.length; if (size > max) { await reader.cancel(); throw new StoreError('单次保存超过 64 MB，请按世界观分批导入', 413); } chunks.push(value); }
  try { return JSON.parse(Buffer.concat(chunks).toString()); } catch { throw new StoreError('JSON 格式无效'); }
}
export function reply(value: unknown, status = 200) { return NextResponse.json(value, { status, headers: { 'Cache-Control': 'no-store, private', 'Vary': 'Cookie, X-Account-Id' } }); }
export function failure(error: unknown) { return error instanceof StoreError ? reply({error: error.message, code: error.code}, error.status) : reply({error: '操作失败，原数据未修改，请检查输入后重试'}, 400); }
