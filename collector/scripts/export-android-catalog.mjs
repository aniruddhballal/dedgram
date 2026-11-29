import { readFile, writeFile } from 'node:fs/promises';
import { resolve, join } from 'node:path';
import { itemAnalysisHandled } from '../src/model.mjs';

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
  const inventory=new Map((discovery?.reel?.items??[]).filter(item=>item?.url)
    .map(item=>[item.url,{...item,status:'pending'}]));
  for(const item of items)if(item?.kind==='reel'&&item.url)inventory.set(item.url,item);
  const statuses={complete:0,partial:0,failed:0,deleted:0,needs_review:0,pending:0};
  for(const item of inventory.values()){
    if(itemAnalysisHandled(item))statuses[item.status==='archived'?'deleted':'complete']++;
    else if(['failed','needs_review','pending'].includes(item.status))statuses[item.status]++;
    else statuses.partial++;
  }
  const workflow={
    profile_complete:Boolean(profile?.fetched_at),
    grid_complete:discovery?.reel?.complete===true,
    reel_count:discovery?.reel?.complete===true?discovery.reel.items?.length??null:null,
    urls_found:inventory.size,
    collected:statuses.complete,
    partial:statuses.partial,
    failed:statuses.failed,
    deleted:statuses.deleted,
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
