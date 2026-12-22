import {acceptInvitation,endSession,fail,googleUser,identify,login,PROJECT_LEAD,readInvitation,startSession} from './auth.js';
import {appSession,handleApi,readShared} from './backend.js';
import {clearOAuthCookie,finishGoogleSignIn,googleAuthorizationFlow,googleStatus,startGoogleSignIn} from './google-meet.js';
import {handleLead,joinProjects} from './lead-api.js';
import {allowedOrigins,appUrl} from './origins.js';
import {projectOf} from './project-state.js';

const headers={'Content-Type':'application/json','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'};
const send=(res,value,status=200,extra={})=>{res.writeHead(status,{...headers,...extra});res.end(JSON.stringify(value));};
async function readBody(req){
  let text='';
  for await(const chunk of req){text+=chunk;if(text.length>100_000)throw fail('Request too large.',413);}
  try{const value=JSON.parse(text||'{}');if(value&&typeof value==='object'&&!Array.isArray(value))return value;}catch{/* reported below */}
  throw fail('Invalid JSON.');
}
// Background refreshes. They must not keep an idle session alive.
const passive=new Set(['/api/workspace/revision','/api/lead/projects','/api/google/watches']);

async function me(identity){
  const {user,projects,managed,managedTeam}=identity,state=await readShared(appSession(identity)),lead=user.role===PROJECT_LEAD;
  return {
    user,workspaces:lead?['lead','employee']:['employee'],
    permissions:['tasks:own','commitments:confirm','blockers:report',...(lead?['tasks:manage','deadlines:approve','baselines:approve','people:invite','reports:read']:[])],
    projects:[...projects].flatMap(([id,access])=>{const project=projectOf(state,id);return project?[{id,key:project.key,name:project.name,access}]:[];}),
    managedProjectIds:[...managed],managedTeam,demo:Boolean(state.demoDate),
  };
}
async function publicApi(req,res,path){
  if(path==='/api/auth/config'&&req.method==='GET')return send(res,{google:googleStatus(req).googleConfigured});
  if(path==='/api/auth/login'&&req.method==='POST'){
    const user=await login(req,await readBody(req));
    return send(res,{},200,{'Set-Cookie':await startSession(req,user.id)});
  }
  if(path==='/api/auth/logout'&&req.method==='POST')return send(res,{},200,{'Set-Cookie':await endSession(req)});
  if(path==='/api/auth/google'&&req.method==='GET')return startGoogleSignIn(req,res);
  if(path==='/api/auth/invitation'&&req.method==='POST')return send(res,await readInvitation((await readBody(req)).token));
  if(path==='/api/auth/invitation/accept'&&req.method==='POST'){
    const {token,password}=await readBody(req);
    await readInvitation(token);
    const {user,memberships,reset}=await acceptInvitation(token,password);
    if(!reset)await joinProjects(user,memberships);
    return send(res,{},200,{'Set-Cookie':await startSession(req,user.id)});
  }
  throw fail('Endpoint not found.',404);
}
async function googleSignInCallback(req,res,url){
  let location=`${appUrl}/`;const cookies=[clearOAuthCookie];
  try{const user=await googleUser(await finishGoogleSignIn(req,url));cookies.push(await startSession(req,user.id));}
  catch(error){location=`${appUrl}/#/login?error=${encodeURIComponent(error.status?error.message:'Google sign-in did not work. Try again.')}`;}
  res.writeHead(303,{Location:location,'Set-Cookie':cookies,'Cache-Control':'no-store'});res.end();
}

/** The only way in. Every call is checked here before it reaches any module. */
export async function handleRequest(req,res,url){
  try{
    const path=url.pathname;
    if(!['GET','HEAD'].includes(req.method)&&!allowedOrigins.has(req.headers.origin))throw fail('Invalid request origin.',403,'bad_origin');
    // Links that start a connection must be opened from ChronoSync, not from another site.
    if(/\/(connect|google)$/.test(path)&&req.headers['sec-fetch-site']==='cross-site')throw fail('Open this from ChronoSync.',403,'bad_origin');
    if(path==='/api/google/callback'&&req.method==='GET'&&googleAuthorizationFlow(url.searchParams.get('state'))==='sign-in')return await googleSignInCallback(req,res,url);
    const identity=await identify(req,{passive:passive.has(path)});
    if(path==='/api/auth/me'&&req.method==='GET'){if(!identity)throw fail('Sign in to continue.',401,'signed_out');return send(res,await me(identity));}
    if(path.startsWith('/api/auth/'))return await publicApi(req,res,path);
    // Says only which integrations are set up, and never anyone's data.
    if(!identity&&path==='/api/session'&&req.method==='GET')return await handleApi(req,res,url);
    if(!identity)throw fail('Sign in to continue.',401,'signed_out');
    if(path.startsWith('/api/lead/'))return send(res,await handleLead(req,path,readBody,identity));
    return await handleApi(req,res,url,identity);
  }catch(error){
    if(!error.status)console.error('ChronoSync request failed:',error);
    send(res,{error:error.status?error.message:'The request could not be completed.',...(error.code&&error.status?{code:error.code}:{})},error.status||500,error.retryAfter?{'Retry-After':String(error.retryAfter)}:{});
  }
}
