import test from 'node:test';
import assert from 'node:assert/strict';
import { hasCompleteReelCoverage, hasPrimaryAnalysis, summarizeProfileTable } from '../lib/profile-totals.mjs';
import { mergeReelGridHistory, retainProfileObservations, savedReelRows } from '../lib/saved-observations.mjs';
const metric=(value,approximate=false)=>({value,approximate});
const row=(profile={},items=[],extra={})=>{
  const records=items.map((item,index)=>({url:`reel-${index}`,...item}));
  return {profile,items:records,discovery:{reel:{items:records.map(({url})=>({url})),complete:true}},observations:records,run:{},...extra};
};
const reel=(status,values={})=>({kind:'reel',status,...values});

test('primary analysis requires a URL and all three engagement counts, including zero',()=>{
  const primary=reel('pending',{url:'https://www.instagram.com/reel/PRIMARY/',views:metric(1200,true),likes:metric(0),comments:metric(0)});
  assert(hasPrimaryAnalysis(primary));
  assert(!hasPrimaryAnalysis({...primary,url:''}));
  assert(!hasPrimaryAnalysis({...primary,likes:null}));
  const result=summarizeProfileTable([row({},[primary,reel('complete',{views:metric(10)})])]);
  assert.equal(result.reelsPrimary,1);
  assert.equal(result.reelsAnalyzed,1);
});

test('totals use readable values and keep zero, missingness and source precision distinct',()=>{
  const result=summarizeProfileTable([
    row({posts_count:metric(7),followers_count:metric(1200,true)},[reel('complete',{likes:metric(0),comments:metric(3),views:metric(900)})]),
    row({posts_count:metric(0),followers_count:metric(0)},[reel('pending',{likes:null,comments:null,views:metric(2000,true)})]),
    row({posts_count:null,followers_count:null})
  ]);
  assert.deepEqual(result.posts,{value:7,covered:2,approximate:false});
  assert.deepEqual(result.followers,{value:1200,covered:2,approximate:true});
  assert.deepEqual(result.likes,{value:0,covered:1,approximate:false});
  assert.deepEqual(result.views,{value:2900,covered:2,approximate:true});
  assert.equal(result.reelsFound,2);assert.equal(result.reelsAnalyzed,1);
});
test('country and join-date totals count coverage rather than summing labels',()=>{
  const result=summarizeProfileTable([
    row({account_based_in:'India',date_joined:'October 2026'}),
    row({account_based_in:' india ',date_joined:'Not shared'}),
    row({account_based_in:'United States',date_joined:'June 2025'}),
    row({account_based_in:'Not shared',date_joined:null})
  ]);
  assert.equal(result.profiles,4);assert.equal(result.countries,2);
  assert.equal(result.countryCoverage,3);assert.equal(result.joinedCoverage,2);
});
test('analyzed totals include resolved reels and exclude failed or gated records',()=>{
  const result=summarizeProfileTable([row({},[
    reel('complete'),reel('metrics_unavailable'),reel('archived'),reel('failed'),
    reel('metrics_unavailable',{access_review:{kind:'age_restricted'}})
  ])]);
  assert.equal(result.reelsComplete,1);assert.equal(result.reelsResolved,2);assert.equal(result.reelsAnalyzed,3);
  assert.equal(result.nextToAnalyze,1);
});
test('work-remaining excludes confirmed empty grids, resolved profiles and stopped historical profiles',()=>{
  const result=summarizeProfileTable([
    row(),row({},[reel('metrics_unavailable')]),
    row({excluded_from_collection:true},[reel('pending')]),
    row({},[reel('pending')]),row({},[],{discovery:{reel:{items:[],complete:false}}})
  ]);
  assert.equal(result.nextToAnalyze,2);
});
test('completion checks current reel URLs and preserves excess historical records',()=>{
  const grid={complete:true,items:[{url:'current'}]};
  assert(hasCompleteReelCoverage(grid,[reel('complete',{url:'current'}),reel('pending',{url:'historical'})]));
  assert(!hasCompleteReelCoverage(grid,[reel('complete',{url:'historical'})]));
  assert(!hasCompleteReelCoverage({...grid,complete:false},[reel('complete',{url:'current'})]));
  assert(!hasCompleteReelCoverage({...grid,items:[]},[reel('complete',{url:'historical'})]));
  assert(!hasCompleteReelCoverage({...grid,items:[],historical_items:[{url:'historical'}]},[]));
});
test('older discoveries, engagement and countries survive a smaller current grid',()=>{
  const previous={complete:true,items:[{url:'old',grid_views_raw:'4K'},{url:'current',grid_views_raw:'200'}]};
  const grid=mergeReelGridHistory({complete:true,items:[{url:'current',grid_views_raw:'100'}]},[previous]);
  const discovery={reel:grid};
  const items=[reel('complete',{url:'old',likes:metric(20)})];
  const profile=retainProfileObservations({account_based_in:'India',followers_count:metric(10)},[
    {record:{account_based_in:'Nigeria',followers_count:metric(20)}}
  ]);
  const observations=savedReelRows(discovery,items,{includeHistory:true});
  const totals=summarizeProfileTable([{profile,items,discovery,observations}]);
  assert.deepEqual(savedReelRows(discovery,items).map(r=>r.url),['current']);
  assert.equal(totals.reelsFound,2);
  assert.equal(totals.reelsAnalyzed,1);
  assert.deepEqual(totals.views,{value:4200,covered:2,approximate:true});
  assert.equal(totals.likes.value,20);
  assert.equal(totals.countries,2);
  assert.equal(totals.countryCoverage,1);
  assert.equal(totals.followers.value,20);
  assert.equal(totals.nextToAnalyze,1);
  assert.equal(retainProfileObservations({account_based_in:'Not shared'},[{record:{account_based_in:'Nigeria'}}]).account_based_in,'Nigeria');
});
