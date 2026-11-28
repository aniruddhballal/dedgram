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
  let discovery,items,run;
  let database;
  try{database=JSON.parse(await readFile(resolve(data,'../../data/database/profiles',`profile-${name}.json`),'utf8'));}catch{database=null;}
  try{discovery=JSON.parse(await readFile(join(data,name,'discovery.json'),'utf8'));}catch{discovery=null;}
  try{items=JSON.parse(await readFile(join(data,name,'items.json'),'utf8'));}catch{items=[];}
  try{run=JSON.parse(await readFile(join(data,name,'run.json'),'utf8'));}catch{run=null;}
  const found=Array.isArray(items)?items.filter(item=>item?.kind==='reel'&&item?.url):[];
  const statuses=Object.fromEntries(['complete','partial','failed','deleted','resolved','needs_review','pending'].map(status=>[status,found.filter(item=>item.status===status).length]));
  const workflow={
    profile_complete:Boolean(profile?.fetched_at),
    grid_complete:discovery?.reel?.complete===true,
    reel_count:discovery?.reel?.complete===true?discovery.reel.items?.length??null:null,
    urls_found:found.length,
    collected:statuses.complete,
    partial:statuses.partial,
    failed:statuses.failed,
    deleted:statuses.deleted+statuses.resolved,
    review:statuses.needs_review,
    pending:statuses.pending,
    run_status:run?.status??null,
    account_status:profile?.account_status??run?.account_status??database?.account_status??(database?.status==='Deleted or username changed'?'unavailable':null),
    excluded_from_collection:profile?.excluded_from_collection===true||run?.excluded_from_collection===true||database?.ignored===true||database?.status==='Excluded'||database?.status==='Deleted or username changed'||entry.excluded_from_collection===true,
  };
  profiles.push({
    username:name,
    first_seen_at:entry.first_seen_at??null,
    excluded_from_collection:workflow.excluded_from_collection,
    collector_profile:profile,
    collector_workflow:workflow,
  });
}
profiles.sort((a,b)=>a.username.localeCompare(b.username));
await writeFile(resolve(output),`${JSON.stringify({version:1,source:'collector_profile_catalog',profiles},null,2)}\n`);
console.log(`Exported ${profiles.length} profiles to ${resolve(output)}`);
