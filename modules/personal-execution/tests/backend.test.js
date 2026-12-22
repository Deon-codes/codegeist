import {test} from 'node:test';
import assert from 'node:assert/strict';
import {handleApi,textFromAdf} from '../backend.js';

async function call(path,method='GET'){
  let status,body;const res={writeHead(code){status=code;},end(value){body=JSON.parse(value);},setHeader(){}};
  await handleApi({method,headers:{}},res,new URL(path,'http://localhost'));
  return {status,body};
}
test('integration reports disconnected without authorization',async()=>{const {body}=await call('/api/session');assert.equal(body.jira,false);assert.equal(body.confluence,false);});
test('protected workspace, Confluence and Jira endpoints require an authenticated session',async()=>{for(const path of ['/api/workspace','/api/spaces','/api/pages?spaceId=1','/api/jira/matches?id=a'])assert.equal((await call(path)).status,401);assert.equal((await call('/api/jira/sync','POST')).status,401);});
test('Confluence ADF conversion preserves source lines',()=>{assert.equal(textFromAdf({type:'doc',content:[{type:'paragraph',content:[{type:'text',text:'Decision: Approved'}]},{type:'paragraph',content:[{type:'text',text:'Action: Review'}]}]}),'Decision: Approved\nAction: Review\n');});
