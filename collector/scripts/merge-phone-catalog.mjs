import {readFile,writeFile} from 'node:fs/promises';
const [phonePath,catalogPath,outputPath]=process.argv.slice(2);
if(!phonePath||!catalogPath||!outputPath)throw new Error('Usage: node merge-phone-catalog.mjs PHONE_PROFILES CATALOG OUTPUT');
const phone=JSON.parse(await readFile(phonePath,'utf8'));
const catalog=JSON.parse(await readFile(catalogPath,'utf8'));
if(!Array.isArray(phone.profiles)||!Array.isArray(catalog.profiles))throw new Error('Missing profiles array');
const seen=new Set(phone.profiles.map(p=>String(p.normalized_username??p.username).toLowerCase()));
let added=0;
for(const entry of catalog.profiles){
 const username=String(entry.normalized_username??entry.username??'').toLowerCase();
 if(!/^[a-z0-9](?:[a-z0-9._]{0,28}[a-z0-9_])?$/.test(username)||seen.has(username))continue;
 seen.add(username);
 phone.profiles.push({username,normalized_username:username,first_seen_at:entry.first_seen_at??String(Date.now()),
  ...(entry.excluded_from_collection?{excluded_from_collection:true}:{})});
 added++;
}
await writeFile(outputPath,JSON.stringify(phone,null,2)+'\n');
console.log(`Preserved ${phone.profiles.length-added}; added ${added}; total ${phone.profiles.length}`);
