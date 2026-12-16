'use strict';
self.addEventListener('install',()=>self.skipWaiting());
self.addEventListener('activate',event=>event.waitUntil(self.clients.claim()));
self.addEventListener('notificationclick',event=>{event.notification.close();const url=new URL('./filament.html#stockAlerts',self.location.href).href;event.waitUntil((async()=>{const clients=await self.clients.matchAll({type:'window',includeUncontrolled:true});for(const client of clients){if(new URL(client.url).pathname===new URL(url).pathname){await client.focus();return}}await self.clients.openWindow(url)})())});