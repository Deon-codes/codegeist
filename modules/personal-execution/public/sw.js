self.addEventListener('push',event=>{
  let payload={};
  try{payload=event.data?.json()||{};}catch{}
  event.waitUntil(self.registration.showNotification(payload.title||'ChronoSync', {
    body:payload.body||'You have an updated task reminder.',
    tag:payload.tag||'chronosync-reminder',
    data:{url:typeof payload.url==='string'?payload.url:'/#/notifications'}
  }));
});

self.addEventListener('notificationclick',event=>{
  event.notification.close();
  const requested=event.notification.data?.url;
  const target=typeof requested==='string'&&requested.startsWith('/#/')?new URL(requested,self.location.origin).href:new URL('/#/notifications',self.location.origin).href;
  event.waitUntil((async()=>{
    const windows=await self.clients.matchAll({type:'window',includeUncontrolled:true});
    for(const client of windows){
      if(new URL(client.url).origin!==self.location.origin)continue;
      const focused=await client.focus();
      if(focused.url!==target)await focused.navigate(target);
      return;
    }
    await self.clients.openWindow(target);
  })());
});
