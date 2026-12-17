# Jobs snapshots

Run `npm run jobs:refresh` with Requests installed to check the live sources. The refresh takes several minutes because Early Childhood Educators of BC requests a ten-second pause between requests. Use `python3 -I pipeline/jobs/test_jobs.py` and `npm run jobs:check` offline.

## Direct employer coverage

The [KOHO](https://jobs.ashbyhq.com/koho), [Wealthsimple](https://jobs.ashbyhq.com/wealthsimple) and [Cohere](https://jobs.ashbyhq.com/cohere) boards supply listed roles with at least one Canadian postal address, including secondary locations. The [Ashby public posting API](https://developers.ashbyhq.com/docs/public-job-posting-api) provides posting IDs, links and compensation tiers. An employer posting can also appear in one or more tracked job collections.

* Each provider, board and requisition ID identifies one posting. We retain all referring collections. A repeated application URL fails validation. Separate requisitions with matching employer, title, location and description after normalizing whitespace and case are flagged as possible repeats. These links can represent distinct positions.
* Use `/jobs?pay=1` to filter on published CAD pay. The index preserves the original amounts, periods and tier labels. Ashby ranges require visible CAD salary components. US-labelled and on-target earnings components are excluded. Immigrate Jobs supplies structured base salary. Invalid ranges and unsupported currencies are omitted. More positions may list pay in free text.
* Use `/jobs?international=1&pay=1` to combine the pay filter with current overseas application evidence. This evidence must come from a checked international recruitment source and includes its wording and link. A remote arrangement or a historical LMIA decision supplies no evidence of current overseas recruitment.
* The index removes listings at their recorded expiry. A failed check preserves the earlier verification date and withdraws overseas evidence. Refreshes drop unverified records at seven days. The directory, employer comparisons, occupation profiles and relocation plan also apply the earlier of the posted expiry and seven days after individual verification in the browser, including during a complete outage. If all sources fail, the previous snapshot stays in place with its original date.
