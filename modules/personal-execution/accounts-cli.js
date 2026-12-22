import {readFile} from 'node:fs/promises';
import {parseArgs,parseEnv} from 'node:util';
try{
  const file=parseEnv(await readFile(new URL('../../.env',import.meta.url),'utf8'));
  for(const [name,value] of Object.entries(file))if(process.env[name]===undefined)process.env[name]=value;
}catch(error){if(error.code!=='ENOENT')throw error;}
const {accounts,cleanEmail,cleanText,createInvitation,EMPLOYEE,PROJECT_LEAD}=await import('./auth.js');
const {appSession,mutateShared}=await import('./backend.js');
const {audit}=await import('./storage.js');
const {appUrl}=await import('./origins.js');

const usage=`Run these on the server. They are the only way to create a project lead.

  invite --email a@b.com --name "Ada" --team Delivery --role lead|employee --project KEY[:Name] [--project KEY]
      Creates each project that does not exist yet. A lead leads every project listed.
  reset --email a@b.com      A one-time link to choose a new password. It also signs the person out everywhere.
  disable --email a@b.com    Stops the account from signing in.
  list`;
const {positionals:[command],values}=parseArgs({allowPositionals:true,options:{email:{type:'string'},name:{type:'string'},team:{type:'string'},role:{type:'string'},project:{type:'string',multiple:true}}});
const link=token=>`${appUrl||'http://127.0.0.1:5175'}/#/invite/${token}`;
const find=async()=>{const email=cleanEmail(values.email),user=(await accounts.read()).users.find(item=>item.email===email);if(!user)throw new Error('No account uses this email.');return user;};
try{
  if(command==='invite'){
    const role={lead:PROJECT_LEAD,employee:EMPLOYEE}[values.role];
    if(!role)throw new Error('Use --role lead or --role employee.');
    const email=cleanEmail(values.email),name=cleanText(values.name,'--name',100),team=cleanText(values.team,'--team',60);
    if((await accounts.read()).users.some(item=>item.email===email))throw new Error('This email already has an account.');
    const projects=(values.project||[]).map(value=>{const [,key,title]=/^([A-Z][A-Z0-9]{1,9})(?::(.{1,100}))?$/.exec(value)||[];if(!key)throw new Error(`"${value}" is not a project. Use KEY or KEY:Name.`);return {key,title:title||key,projectId:`proj-${key.toLowerCase()}`};});
    if(!projects.length)throw new Error('Add at least one --project.');
    const memberships=[];
    await mutateShared(appSession({sessionId:'',user:{id:'server',name:'Server'},projects:new Map(),members:[]}),state=>{
      state.projects??=[];
      for(const {key,title,projectId} of projects){
        const known=state.projects.find(item=>item.key===key);
        if(!known)state.projects.push({projectId,key,name:title,client:title,managerId:'',isDemo:false,calendar:{workingWeekdays:[1,2,3,4,5],holidays:[]},people:[],tasks:[],dependencies:[],blockers:[],milestones:[],deadlines:[],contributions:[]});
        memberships.push({projectId:known?.projectId??projectId,access:role===PROJECT_LEAD?'lead':'member'});
      }
      return state;
    });
    const token=await createInvitation({email,name,team,role,memberships,createdBy:'server'});
    for(const {projectId} of memberships)await audit({actorId:'server',actorName:'Server administrator',projectId,action:'Person invited',target:name,details:role});
    console.log(`Send this link to ${name}. It works once, for 7 days:\n${link(token)}`);
  }else if(command==='reset'){
    const user=await find();
    console.log(`Send this link to ${user.name}. It works once, for 7 days:\n${link(await createInvitation({email:user.email,name:user.name,team:user.team,role:user.role,memberships:[],createdBy:'server',userId:user.id}))}`);
  }else if(command==='disable'){
    const user=await find();await accounts.mutate(data=>{data.users.find(item=>item.id===user.id).active=false;});console.log(`${user.name} can no longer sign in.`);
  }else if(command==='list'){
    const {users,memberships}=await accounts.read();
    console.table(users.filter(item=>item.email).map(item=>({name:item.name,email:item.email,role:item.role,active:item.active,projects:memberships.filter(m=>m.userId===item.id).map(m=>`${m.projectId} (${m.access})`).join(', ')})));
  }else console.log(usage);
}catch(error){console.error(error.message);process.exitCode=1;}
process.exit();
