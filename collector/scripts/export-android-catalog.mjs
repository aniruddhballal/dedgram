import { readFile, readdir, writeFile } from 'node:fs/promises';
import { resolve, join } from 'node:path';

const output=process.argv.find(arg=>arg.startsWith('--output='))?.slice(9);
if(!output)throw new Error('Usage: node export-android-catalog.mjs --output=FILE');
const data=resolve(import.meta.dirname,'../data');
const catalog=JSON.parse(await readFile(resolve(data,'../../data/dedgram-catalog.json'),'utf8'));
const profiles=[];
for(const entry of catalog.profiles){
  const name=entry.normalized_username??entry.username;
  if(!/^[a-z0-9][a-z0-9._]{0,29}$/i.test(name))continue;
  let profile;
  try{profile=JSON.parse(await readFile(join(data,name,'profile.json'),'utf8'));}
  catch{profile=null;}
  profiles.push({
    username:name,
    first_seen_at:entry.first_seen_at??null,
    excluded_from_collection:profile?.excluded_from_collection===true||entry.excluded_from_collection===true,
    collector_profile:profile,
  });
}
profiles.sort((a,b)=>a.username.localeCompare(b.username));
await writeFile(resolve(output),`${JSON.stringify({version:1,source:'collector_profile_catalog',profiles},null,2)}\n`);
console.log(`Exported ${profiles.length} profiles to ${resolve(output)}`);
