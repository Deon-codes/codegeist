import test from 'node:test';
import assert from 'node:assert/strict';

process.env.GOOGLE_CLIENT_ID='mock-client';
process.env.GOOGLE_CLIENT_SECRET='mock-secret';
process.env.GOOGLE_REDIRECT_URI='http://127.0.0.1:5175/api/google/callback';
const {connectGoogle,googleCallback,googleStatus}=await import('../google-meet.js');

function response(){return {writeHead(status,headers){this.status=status;this.headers=headers;},end(){}};}

test('OAuth starts on the registered origin and validates the callback cookie and state',async()=>{
  const wrongOrigin=response();
  await connectGoogle({headers:{host:'localhost:5174'}},wrongOrigin);
  assert.equal(wrongOrigin.headers.Location,'http://127.0.0.1:5175/api/google/connect');
  assert.equal(wrongOrigin.headers['Set-Cookie'],undefined);
  const first=response();
  await connectGoogle({headers:{host:'127.0.0.1:5175'}},first);
  const firstCookie=first.headers['Set-Cookie'].split(';')[0];
  const authorization=new URL(first.headers.Location),state=authorization.searchParams.get('state');
  assert.equal(authorization.searchParams.get('redirect_uri'),'http://127.0.0.1:5175/api/google/callback');
  assert.match(authorization.searchParams.get('scope'),/openid profile https:\/\/www\.googleapis\.com\/auth\/meetings\.space\.readonly/);
  const callback=new URL(`http://127.0.0.1:5175/api/google/callback?state=${state}&code=mock-code`);
  await assert.rejects(googleCallback({headers:{}},response(),callback),/session cookie is missing/);
  const second=response();
  await connectGoogle({headers:{host:'127.0.0.1:5175',cookie:firstCookie}},second);
  assert.equal(second.headers['Set-Cookie'].split(';')[0],firstCookie);
  const originalFetch=globalThis.fetch;
  try{
    globalThis.fetch=async url=>new Response(JSON.stringify(String(url).includes('/token')?{access_token:'mock-token',expires_in:3600,scope:'openid profile https://www.googleapis.com/auth/meetings.space.readonly'}:{sub:'mock-user',name:'Test employee'}),{status:200,headers:{'Content-Type':'application/json'}});
    const result=response();
    await googleCallback({headers:{cookie:firstCookie}},result,callback);
    assert.equal(result.status,302);
    assert.equal(result.headers.Location,'/#/meetings');
    const sessionCookie=result.headers['Set-Cookie'][0].split(';')[0];
    assert.equal(googleStatus({headers:{cookie:sessionCookie}}).google,true);
    await assert.rejects(googleCallback({headers:{cookie:firstCookie}},response(),callback),/expired or was already used/);
    const reconnect=response();
    await connectGoogle({headers:{host:'127.0.0.1:5175',cookie:sessionCookie}},reconnect);
    assert.equal(reconnect.headers['Set-Cookie'].split(';')[0].split('=')[1],sessionCookie.split('=')[1]);
  }finally{globalThis.fetch=originalFetch;}
});
