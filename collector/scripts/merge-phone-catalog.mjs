import {readFile,writeFile} from 'node:fs/promises';
const [phonePath,catalogPath,outputPath]=process.argv.slice(2);
if(!phonePath||!catalogPath||!outputPath)throw new Error('Usage: node merge-phone-catalog.mjs PHONE_PROFILES CATALOG OUTPUT');
const phone=JSON.parse(await readFile(phonePath,'utf8'));
const catalog=JSON.parse(await readFile(catalogPath,'utf8'));
if(!Array.isArray(phone.profiles)||!Array.isArray(catalog.profiles))throw new Error('Missing profiles array');
const seen=new Map(phone.profiles.map((p,i)=>[String(p.normalized_username??p.username).toLowerCase(),i]));
let added=0;
for(const entry of catalog.profiles){
 const username=String(entry.normalized_username??entry.username??'').toLowerCase();
 if(!/^[a-z0-9](?:[a-z0-9._]{0,28}[a-z0-9_])?$/.test(username))continue;
 const existing=seen.get(username);
 if(existing!==undefined){
  const saved=phone.profiles[existing];
  if(entry.collector_profile)saved.desktop_profile=entry.collector_profile;
  if(entry.collector_workflow)saved.desktop_workflow=entry.collector_workflow;
  if(entry.excluded_from_collection)saved.excluded_from_collection=true;
  continue;
 }
 seen.set(username,phone.profiles.length);
 phone.profiles.push({username,normalized_username:username,first_seen_at:entry.first_seen_at??String(Date.now()),
  ...(entry.excluded_from_collection?{excluded_from_collection:true}:{}),
  ...(entry.collector_profile?{desktop_profile:entry.collector_profile}:{}),
  ...(entry.collector_workflow?{desktop_workflow:entry.collector_workflow}:{})});
 added++;
}
await writeFile(outputPath,JSON.stringify(phone,null,2)+'\n');
console.log(`Preserved ${phone.profiles.length-added}; added ${added}; total ${phone.profiles.length}`);
