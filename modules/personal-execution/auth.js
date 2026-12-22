import {createHash,randomBytes,randomUUID,scrypt,timingSafeEqual} from 'node:crypto';
import {promisify} from 'node:util';
import {jsonFile} from './storage.js';
import {secureCookie} from './origins.js';

export const EMPLOYEE='EMPLOYEE',PROJECT_LEAD='PROJECT_LEAD';
const roles=new Set([EMPLOYEE,PROJECT_LEAD]);
const minute=60000,hour=60*minute;
const absoluteLife=12*hour,idleLife=2*hour,invitationLife=7*24*hour;
const derive=promisify(scrypt);
const digest=value=>createHash('sha256').update(value).digest('hex');
export const fail=(message,status=400,code)=>Object.assign(new Error(message),{status,code});

/** Users, project memberships and invitations. Roles are only ever written here, on the server. */
export const accounts=jsonFile('accounts.json',()=>({users:[],memberships:[],invitations:[]}));
const sessions=jsonFile('sessions.json',()=>({sessions:[]}));

// scrypt with an OWASP-recommended cost (N=2^16, r=8, p=2).
const cost={N:65536,r:8,p:2,maxmem:160*1024*1024};
export async function hashPassword(password){
  const salt=randomBytes(16);
  return ['scrypt',cost.N,cost.r,cost.p,salt.toString('base64'),(await derive(password,salt,32,cost)).toString('base64')].join('$');
}
export async function verifyPassword(password,stored){
  const [,N,r,p,salt,expected]=stored.split('$'),wanted=Buffer.from(expected,'base64');
  return timingSafeEqual(await derive(password,Buffer.from(salt,'base64'),wanted.length,{N:+N,r:+r,p:+p,maxmem:cost.maxmem}),wanted);
}
// Checked for unknown addresses, so they take as long as known ones.
let decoy;const decoyHash=()=>decoy??=hashPassword(randomUUID());

export const cleanEmail=value=>{
  const email=typeof value==='string'?value.trim().toLowerCase():'';
  if(email.length>254||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))throw fail('Enter a valid email address.');
  return email;
};
export const cleanText=(value,label,max=200)=>{
  const text=typeof value==='string'?value.trim():'';
  if(!text||text.length>max)throw fail(`${label} is required, up to ${max} characters.`);
  return text;
};
export const cleanPassword=value=>{
  if(typeof value!=='string'||value.length<12||value.length>128)throw fail('Use a password of 12 to 128 characters.');
  return value;
};

const attempts=new Map();
/** Counts first and clears on success, so parallel guesses cannot slip through. */
function limit(key,max,now){
  const recent=(attempts.get(key)||[]).filter(time=>now-time<15*minute);
  if(recent.length>=max)throw Object.assign(fail('Too many sign-in attempts. Try again later.',429,'rate_limited'),{retryAfter:Math.ceil((recent[0]+15*minute-now)/1000)});
  attempts.set(key,[...recent,now]);
}
setInterval(()=>{for(const [key,times] of attempts)if(Date.now()-times.at(-1)>15*minute)attempts.delete(key);},5*minute).unref();

const cookieName='chronosync_auth';
const cookie=(token,age)=>`${cookieName}=${token}; Path=/; HttpOnly; SameSite=Lax${secureCookie}; Max-Age=${age}`;
const tokenOf=req=>/(?:^|;\s*)chronosync_auth=([A-Za-z0-9_-]{43})(?:;|$)/.exec(req.headers.cookie||'')?.[1];
const canSignIn=user=>user&&user.active&&(!user.demo||process.env.CHRONOSYNC_DEMO_MODE==='true'&&process.env.NODE_ENV!=='production');

export async function startSession(req,userId){
  const token=randomBytes(32).toString('base64url'),now=Date.now(),old=tokenOf(req);
  await sessions.mutate(data=>{
    data.sessions=data.sessions.filter(item=>item.expiresAt>now&&item.id!==(old&&digest(old)));
    data.sessions.push({id:digest(token),userId,createdAt:now,lastSeen:now,expiresAt:now+absoluteLife});
  });
  return cookie(token,absoluteLife/1000);
}
export async function endSession(req){
  const token=tokenOf(req);
  if(token)await sessions.mutate(data=>{data.sessions=data.sessions.filter(item=>item.id!==digest(token));});
  return cookie('',0);
}
/**
 * The signed-in person, read from the server's records on every request, so a
 * changed role or membership applies at once. `passive` calls, such as polling,
 * do not keep an idle session alive.
 */
export async function identify(req,{passive=false}={}){
  const token=tokenOf(req);
  if(!token)return null;
  const id=digest(token),now=Date.now(),session=(await sessions.read()).sessions.find(item=>item.id===id);
  if(!session||session.expiresAt<=now||now-session.lastSeen>idleLife)return null;
  const data=await accounts.read(),user=data.users.find(item=>item.id===session.userId);
  if(!canSignIn(user))return null;
  if(!passive&&now-session.lastSeen>minute)await sessions.mutate(all=>{const current=all.sessions.find(item=>item.id===id);if(current)current.lastSeen=now;});
  return {sessionId:id,...describe(data,user)};
}
function describe(data,user){
  const own=data.memberships.filter(item=>item.userId===user.id),lead=user.role===PROJECT_LEAD;
  const projects=new Map(own.map(item=>[item.projectId,lead&&item.access==='lead'?'lead':'member']));
  const managed=new Set([...projects].filter(([,access])=>access==='lead').map(([id])=>id));
  const names=new Map(data.users.map(item=>[item.id,item]));
  // Everyone who shares a project. Work can only be assigned inside this group.
  const roster=new Map();
  for(const {userId,projectId} of data.memberships){
    const person=names.get(userId);
    if(!projects.has(projectId)||!person?.active)continue;
    const entry=roster.get(userId)||{accountId:userId,name:person.name,active:true,projectIds:[]};
    entry.projectIds.push(projectId);roster.set(userId,entry);
  }
  return {
    user:{id:user.id,name:user.name,email:user.email,role:user.role},projects,managed,members:[...roster.values()],
    managedTeam:[...roster.values()].filter(person=>person.accountId!==user.id&&person.projectIds.some(id=>managed.has(id))).map(person=>person.accountId),
  };
}

export async function login(req,input){
  const email=cleanEmail(input.email);
  if(typeof input.password!=='string'||!input.password||input.password.length>128)throw fail('Enter your password.');
  const now=Date.now(),ip=req.socket?.remoteAddress||'local',pair=`${ip}|${email}`;
  limit(ip,60,now);limit(email,20,now);limit(pair,5,now);
  const user=(await accounts.read()).users.find(item=>item.email===email);
  const valid=await verifyPassword(input.password,user?.passwordHash||await decoyHash());
  if(!valid||!user?.passwordHash||!canSignIn(user))throw fail('The email or password is not correct.',401,'invalid_credentials');
  attempts.delete(pair);attempts.delete(email);
  return user;
}

/** Google proves who someone is. It never creates an account or decides a role. */
export async function googleUser(profile){
  return accounts.mutate(data=>{
    let user=data.users.find(item=>item.googleSub===profile.sub);
    if(!user){
      const email=String(profile.email||'').toLowerCase(),domain=email.split('@')[1];
      // Google is only authoritative for Gmail and for the account's own Workspace domain.
      const trusted=profile.email_verified===true&&(domain==='gmail.com'||Boolean(profile.hd)&&profile.hd===domain);
      user=trusted?data.users.find(item=>item.email===email&&!item.googleSub):null;
      if(user&&canSignIn(user))user.googleSub=profile.sub;
    }
    if(!canSignIn(user))throw fail('No ChronoSync account uses this Google account. Ask your project lead for an invitation.',403,'no_account');
    return user;
  });
}

/** Returns the one-time token. Only its hash is stored. */
export async function createInvitation({email,name,team,role,memberships,createdBy,userId=null}){
  if(!roles.has(role))throw fail('Choose a valid role.');
  const token=randomBytes(32).toString('base64url');
  await accounts.mutate(data=>{
    data.invitations=data.invitations.filter(item=>item.expiresAt>Date.now()&&!(item.email===email&&item.createdBy===createdBy));
    data.invitations.push({id:digest(token),email,name,team,role,memberships,createdBy,userId,expiresAt:Date.now()+invitationLife});
  });
  return token;
}
const findInvitation=(data,token)=>{
  const id=typeof token==='string'?digest(token):'',found=data.invitations.find(item=>item.id===id&&item.expiresAt>Date.now());
  if(!found)throw fail('This link is not valid any more. Ask for a new one.',404);
  return found;
};
export async function readInvitation(token){const {email,name,role,userId}=findInvitation(await accounts.read(),token);return {email,name,role,reset:Boolean(userId)};}
/** Role and projects come from the invitation, never from the person accepting it. */
export async function acceptInvitation(token,password){
  const passwordHash=await hashPassword(cleanPassword(password));
  const result=await accounts.mutate(data=>{
    const invitation=findInvitation(data,token);
    data.invitations=data.invitations.filter(item=>item!==invitation);
    let user=data.users.find(item=>invitation.userId?item.id===invitation.userId:item.email===invitation.email);
    if(invitation.userId&&user)user.passwordHash=passwordHash;
    else{
      if(user)throw fail('An account with this email already exists. Sign in instead.',409);
      user={id:`usr_${randomUUID()}`,email:invitation.email,name:invitation.name,team:invitation.team,role:invitation.role,active:true,passwordHash,createdAt:new Date().toISOString()};
      data.users.push(user);
      data.memberships.push(...invitation.memberships.map(item=>({...item,userId:user.id})));
    }
    return {user,memberships:invitation.memberships,reset:Boolean(invitation.userId)};
  });
  if(result.reset)await sessions.mutate(data=>{data.sessions=data.sessions.filter(item=>item.userId!==result.user.id);});
  return result;
}
