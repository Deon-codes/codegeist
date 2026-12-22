import {fileURLToPath} from 'node:url';
import {accounts,cleanEmail,cleanPassword,hashPassword,PROJECT_LEAD,EMPLOYEE,verifyPassword} from './auth.js';
import {appSession,mutateShared,readShared,saveMeetings} from './backend.js';

/** Development only. Fills an empty data folder with the sample projects and gives two people a password from the environment. */
export async function seedDemo(env=process.env){
  if(env.NODE_ENV==='production')throw new Error('Demo mode cannot run in production. Remove CHRONOSYNC_DEMO_MODE.');
  // The same sample data as the pages and their tests. Vite is already here to build this module.
  const {runnerImport}=await import('vite');
  const {module}=await runnerImport(fileURLToPath(new URL('../deadline-impact/src/workspace/serverSeed.ts',import.meta.url)),{configFile:false,logLevel:'error'});
  const seed=module.serverSeed(),session=appSession({sessionId:'',user:{id:'demo',name:'Demo'},projects:new Map(),members:[]});
  if(!(await readShared(session)).projects){
    await mutateShared(session,state=>({...state,...seed.shared}));
    for(const [userId,meetings] of Object.entries(seed.meetings))await saveMeetings(userId,meetings);
    await accounts.mutate(data=>{
      data.users.push(...seed.users.map(user=>({...user,role:user.lead?PROJECT_LEAD:EMPLOYEE,lead:undefined,email:null,active:true,demo:true})));
      data.memberships.push(...seed.memberships);
    });
  }
  const ready=[];
  for(const [prefix,userId] of [['CHRONOSYNC_DEMO_LEAD',seed.demoLead],['CHRONOSYNC_DEMO_EMPLOYEE',seed.demoEmployee]]){
    const email=env[`${prefix}_EMAIL`],password=env[`${prefix}_PASSWORD`];
    let hash=null;
    if(email&&password){
      cleanEmail(email);cleanPassword(password);
      const old=(await accounts.read()).users.find(item=>item.id===userId)?.passwordHash;
      hash=old&&await verifyPassword(password,old)?old:await hashPassword(password);
      ready.push(email);
    }
    await accounts.mutate(data=>{const user=data.users.find(item=>item.id===userId);user.email=hash?cleanEmail(email):null;user.passwordHash=hash;});
  }
  return ready;
}
