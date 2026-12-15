- add a npm run batch-cover that collects extra info (cover image and idk what else can be) from the reel grids, without ever actually opening the reels individually.

- or, change npm run batch, to be able to collect the cover images and whatever additional details are possible, so we might have to redundantly collect data but the commands would be very straight forward - easy pipeline

- update phone app to collect only the dates and urls of the reels option - in case we stop using the app entirely for the scraping of likes views comments etc. so the datetime of posting would come from phone, rest all could be from this batch processing on desktop - way faster at small accuracy price for the numbers; oh wait, we still need captions (and hashtags, which i think come with captions?) - so yeah whenever the autoscroll thing runs on the mobile app, it should simply collect the caption with hashtags and the date-time of when the reel was posted with its url of course. man we have to eliminate reel url capture as a way to id a reel, takes too much time. else could be wayy faster. so yeah. maybe test if we can first collect the caption, the date time and then as soon as - yeah wait, instead of collecting reel url first, let it first gather all the other metrics and keep saving it under a temporary "dummy"/"ghost" reel - cuz we dont have the url yet and then once all that is ready, it should click share and now instead of copy link, it should show my dedgram app, and as soon as dedgram app is clicked, the reel url would get attached to that "body/rest of the reel data" that i had collected till now and gets stored within the app someplace? note: this shouldnt open the dedgram app, it should just write it into it. i feel that this writing into the app also takes a lot of time because right now also, during the normal autoscroll of a complete profile analysis, it does the taps and stuff quickly, but it does wait for some time after all the taps for it to capture that reel as "done" - which could be a good thing, as the delay could end up not flagging our profile as a scraping profile but yeah. look into these angles for this issue. 

- update what it takes for the website to consider a profile as "completely analysed" - check what are the metrics considered rn, and check what it should be? metrics involve - reel url, plays/views, likes, comments, shares, saves, reposts, caption, date-time, cover image, right? thats it? THATS a lot??

actually show this in the website. place it in the place the "

REEL LANGUAGE / TOP 9

## Frequent hashtags" is at right now. and then move the&#x20;

REEL LANGUAGE / TOP 9

## Frequent hashtags to the left 30% or so of the section under it so that the "BIO LANGUAGE / TOP 20

## Most common words in profile bios

Word occurrences across 456 profiles with saved bios." section takes the right 70% or so. 

i wanted 

REEL LANGUAGE / TOP 9

## Frequent hashtagsand BIO LANGUAGE / TOP 20 to be next to each other, and the&#x20;

## Profile country changes to be right next to the temporal.

also why is 

## Profile country changes not styled atleats in a basic sense to match the rest of the site - make it a neat table atleats or just align it myabe

WHY DID YOU REPOSITION TEMPORAL PATTERNS WTH ITS SUPPSOED TO BE WHERE IT ORIGINALLY WAS