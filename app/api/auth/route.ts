import { NextRequest } from 'next/server';
import { authenticate, logout, sessionUser, changePassword } from '@/lib/server/local-store';
import { cookieName, currentUser, mutationGuard, jsonBody, reply, failure } from '@/lib/server/http';
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export async function GET(request: NextRequest) { return reply({ user: sessionUser(request.cookies.get(cookieName)?.value || '') ?? null }); }
export async function POST(request: NextRequest) {
  try {
    mutationGuard(request); const body = await jsonBody(request, 4096);
    if (body.action === 'logout') { currentUser(request); logout(request.cookies.get(cookieName)?.value || ''); const response = reply({ok:true}); response.cookies.set(cookieName, '', { httpOnly:true, sameSite:'strict', path:'/', maxAge:0 }); return response; }
    if (body.action === 'password') {
      const user = currentUser(request); const result=changePassword(user.id,body.currentPassword,body.nextPassword);
      const response=reply({ok:true}); response.cookies.set(cookieName,result.token,{httpOnly:true,sameSite:'strict',secure:request.nextUrl.protocol==='https:',path:'/',maxAge:7*86400}); return response;
    }
    if (!['login','register'].includes(body.action)) return reply({error:'操作无效'},400);
    const result = authenticate(body.username, body.password, body.action === 'register');
    logout(request.cookies.get(cookieName)?.value || '');
    const response = reply({user: result.user});
    response.cookies.set(cookieName, result.token, {httpOnly:true, sameSite:'strict', secure:request.nextUrl.protocol === 'https:', path:'/', maxAge:7*86400}); return response;
  } catch (error) { return failure(error); }
}
