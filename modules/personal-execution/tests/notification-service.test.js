import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {mkdir,mkdtemp,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {resolve} from 'node:path';
import * as webPush from 'web-push';

const keys=webPush.generateVAPIDKeys();
process.env.VAPID_PUBLIC_KEY=keys.publicKey;
process.env.VAPID_PRIVATE_KEY=keys.privateKey;
process.env.VAPID_SUBJECT='mailto:notifications@example.test';
const {notificationSettings,runNotificationScheduler,saveNotificationPreferences,savePushSubscription}=await import('../notification-service.js');
const directory=await mkdtemp(resolve(tmpdir(),'chronosync-notifications-'));
const session={site:{id:'site-test'},employee:{accountId:'alice'}};
const digest=value=>createHash('sha256').update(value).digest('hex');
const sharedState=resolve(directory,`${digest(`shared:${session.site.id}`)}.shared.json`);

test('Web Push schedules per-user reminders, deduplicates delivery, and cancels completed tasks',async t=>{
  t.after(()=>rm(directory,{recursive:true,force:true}));
  const yesterday=new Date(Date.now()-86400000).toISOString().slice(0,10);
  const task={commitmentId:'meeting:push-test',assigneeId:'alice',title:'Review release checklist',projectId:'release',priority:'high',dueDate:yesterday,status:'open',confirmationStatus:'confirmed',updatedAt:new Date().toISOString(),history:[]};
  await writeFile(sharedState,JSON.stringify({tasks:[task]}));
  await saveNotificationPreferences(directory,session,{enabled:true,assigned:true,deadline24h:true,deadline2h:true,overdue:true,revised:true,reassigned:true,timeZone:'UTC'});
  const subscription={endpoint:'https://fcm.googleapis.com/fcm/send/notification-test',keys:{auth:'auth-key',p256dh:'public-key'}};
  await savePushSubscription(directory,session,subscription);
  const otherSession={site:{id:'site-test'},employee:{accountId:'bob'}};
  await saveNotificationPreferences(directory,otherSession,{enabled:true,assigned:true,deadline24h:true,deadline2h:true,overdue:true,revised:true,reassigned:true,timeZone:'UTC'});
  await savePushSubscription(directory,otherSession,{endpoint:'https://fcm.googleapis.com/fcm/send/other-device',keys:{auth:'other-auth',p256dh:'other-key'}});
  const now=Date.now()+1000;
  task.updatedAt=new Date(now).toISOString();
  await writeFile(sharedState,JSON.stringify({tasks:[task]}));
  const sent=[];
  const send=async(device,payload)=>{sent.push({device,payload:JSON.parse(payload)});return {statusCode:201};};

  assert.equal((await runNotificationScheduler(directory,{now,send})).sent,2);
  assert.deepEqual(new Set(sent.map(item=>item.payload.kind)),new Set(['high-priority','overdue']));
  assert.equal(sent.every(item=>item.device.endpoint===subscription.endpoint),true);
  assert.equal((await runNotificationScheduler(directory,{now:now+60000,send})).sent,0);
  assert.deepEqual((await notificationSettings(directory,session)).deliveries.map(item=>item.status),['sent','sent']);

  await writeFile(sharedState,JSON.stringify({tasks:[{...task,status:'completed',updatedAt:new Date(now+120000).toISOString()}]}));
  assert.equal((await runNotificationScheduler(directory,{now:now+120000,send})).sent,0);
  assert.equal(sent.length,2);
});
