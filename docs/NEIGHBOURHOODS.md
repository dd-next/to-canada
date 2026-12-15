# Neighbourhoods: sources and implementation

Open a city profile → **Neighbourhoods**, or `/place/:city/neighbourhoods`.
Every covered area has a shareable direct link. City selectors are generated
from the published manifest, and each city bundle is loaded on demand.

The 21 maps cover 2,706 areas. The [twelve additional municipal maps](neighbourhoods/tracts.md)
cover 1,356 inhabited census tracts, with postal prefix search, access to
everyday services without a car, broadband and selected local hazards.
The earlier nine maps below retain their own geographies and metrics.

| City | Areas | Census and geography | Added local context |
| --- | ---: | --- | --- |
| Toronto | 158 | 2021 custom profile, 25% sample/private households; 158 social planning areas introduced April 2021 | City park polygons, TTC subway/bus/streetcar locations, libraries, recreation sites, ten local guides |
| Vancouver | 22 | 2016 custom profile on permanent local planning areas, including the publisher's Musqueam 2 coverage; Stanley Park outside the polygons | Park polygons, dated rail/facility inventories, resident occupation groups and 22 local guides, ten with additional official area-guide context |
| Halifax | 99 | Inhabited 2021 census tracts wholly within Halifax Regional Municipality; explicitly statistical areas, not named neighbourhoods | Census households/housing/commuting, parks, bus-stop proximity, libraries and public facilities |
| Victoria | 10 | 2021 custom census; eight neighbourhoods plus two combined comparison areas that retain both sides of the 2022 transfers | Census housing/households, parks, bus-stop proximity and public facilities; combined-area medians stay missing |
| Winnipeg | 194 | Exact 2016 census/neighbourhood-boundary pair; private-household population | Parks/open space, scheduled bus-stop proximity, libraries and recreation facilities; ambiguous zero shelter costs stay unavailable |
| Québec City | 35 | 2021 census in the City's October 2026 quartier profiles; June 2020 geography with documented later name changes | Published housing shares, school/dog/linear park locations, RTC bus stops and mapped facilities; low-rise apartments are a separate measure |
| [Ottawa](neighbourhoods/ottawa.md) | 116 | 2021 Census on Ottawa Neighbourhood Study map areas | Immigration, tenant costs, crowding and commuting. No park or station inventory |
| Edmonton | 403 | 2021 census-day boundaries | Census households/housing/commuting, parks, LRT |
| Calgary | 313 | 2021 census on the publisher's 2022 communities; private-household population | Census households, park sites, LRT |

These are not metropolitan statistics. Vancouver's local areas are also not
identical to Vancouver census subdivision coverage. Each profile explains its
scope and vintages. See the [Toronto evidence](neighbourhoods/toronto.md) and
[Vancouver evidence](neighbourhoods/vancouver.md) for exact source URLs, geography
joins, representative source values, current coverage gaps and refresh commands.
The [Halifax evidence](neighbourhoods/halifax.md) explains the whole-tract municipal
selection, excluded reserve jurisdictions and omitted uninhabited tract. The
[Victoria evidence](neighbourhoods/victoria.md) documents the boundary transfers,
safe unions and unaggregable medians. Neither includes the wider metropolitan
area or invents precise historical vertices from a current polygon release.
See [Winnipeg evidence](neighbourhoods/winnipeg.md) and
[Québec City evidence](neighbourhoods/quebec-city.md) for the third release.
The [earlier inventory](neighbourhoods/further-cities.md) records source and
geographic alignment gaps for named areas.

Local guides have a guide date and citations for each section. The figures
can update separately, so check each source's reference period.
Measured resident statistics are separate from editorial interpretation and
external residents' opinions. Occupation claims concern residents in the census,
not the location of offices. No crime, safety or demographic reputation score is
produced. Neighbourhood asking rents are unavailable; census shelter costs remain
historical tenant costs across dwelling sizes.

New-city calculations use their own suitable projected CRS on original
polygons, with geometry simplified only for display. Counts, percentages and
missing values retain their source definitions. Unknown coverage is not zero.
For example, Vancouver's rail inventory is dated 2023 and its facility inventories
are older; they must not be interpreted as a current service guarantee.

## December 12, 2026 inventory refresh

The [freshness report](../public/data/freshness-checks.json) matches all
35 monitored municipal release dates after importing 18 newer entries.
Québec City's park and facility entries use the same file. Two additional
transit feeds from Winnipeg and Québec City retain manual checks and the
validity periods in their respective GTFS archives.

Across 1,224 areas in seven cities, 146 values changed in 143 areas.
Census observations, quality flags and display polygons stayed the same.
The [Halifax refresh](neighbourhoods/halifax.md) retained the original
November census download after Statistics Canada returned HTTP 403.

| City | Areas with a changed value | Changes |
| --- | ---: | --- |
| Calgary | 5 | Four parkland shares and two park counts |
| Edmonton | 1 | Parkland share and park count at University of Alberta Farm |
| Halifax | 22 | One park count and 21 counts of nearby bus stops |
| Québec City | 28 | RTC stop counts inside the neighbourhood |
| Toronto | 5 | One park count and four recreation site counts |
| Vancouver | 3 | Two parkland shares and two park counts |
| Winnipeg | 79 | Counts of scheduled bus stops within 800 metres |

The [source registry](../public/data/sources.json) retains the retrieval
dates of unchanged editions. Run `python3 -I pipeline/freshness.py --municipal-only`
to recheck municipal publication dates. This step reads catalogue metadata.
Rebuilding the measures requires the full inventory and original polygons.

## Initial Alberta coverage

The snapshot contains **403 Edmonton neighbourhoods** on the official 2021
census-day boundaries and **313 Calgary community records** on the boundaries
embedded in the city's census release (2022). Industrial, residual and other
non-residential areas remain in the map. Population is unavailable for 124
Edmonton and 107 Calgary records; an unavailable number is never replaced by zero.

| Source | Dataset | Use |
| --- | --- | --- |
| City of Edmonton | [2021 census boundaries](https://data.edmonton.ca/d/5bk4-5txu) | Stable neighbourhood codes, names and geometry |
| City of Edmonton / Statistics Canada | [2021 short form](https://data.edmonton.ca/d/rw8s-vqrs) | Population, children, household size, one-person households, apartment share |
| City of Edmonton / Statistics Canada | [2021 long form](https://data.edmonton.ca/d/9325-erna) | Renting, tenant shelter costs, commuting |
| City of Edmonton | [Parks](https://data.edmonton.ca/d/gdd9-eqv9) | 1,145 active park records, updated 2026-12-07 |
| City of Edmonton | [LRT stations and stops](https://data.edmonton.ca/d/fhxi-cnhe) | 54 records with 29 distinct station names, updated 2026-11-28 |
| City of Calgary / Statistics Canada | [Population and dwellings](https://data.calgary.ca/d/f9wk-wej9) | Population in private households, children, community geometry |
| City of Calgary / Statistics Canada | [Families and households](https://data.calgary.ca/d/msjx-5ygv) | Household size and one-person households |
| City of Calgary | [Parks sites](https://data.calgary.ca/d/kami-qbfh) | 3,037 active park maintenance records, updated 2026-12-10 |
| City of Calgary | [Transit LRT stations](https://data.calgary.ca/d/2axz-xm4q) | 47 records marked `Current` with 45 distinct station names, updated 2026-12-01 |

The UI shows the reference period, publisher's update date, actual retrieval
date, attribution and definition. Dataset metadata and downloads are cached
with the existing fetcher's URL, timestamp and checksum sidecars. A recent
download does not make census observations recent.

Important differences are visible in the product:

- Edmonton population includes the total population; Calgary's release covers
  people in private households and excludes collective dwellings.
- Census counts are rounded. Derived shares retain missing/suppressed inputs;
  an empty denominator or a numerator above its rounded denominator produces
  an unavailable value, not a clamped percentage.
- Edmonton's median tenant shelter cost is from 2021, includes utilities where
  applicable and covers all dwelling sizes. It is not a new-lease asking rent.
  Calgary neighbourhood rent and commuting measures are not collected yet.
- Commuting refers to pandemic-era 2021 and excludes home workers from the
  commuting denominator. It does not describe today's transit service.
- Parkland is the area of the union of active park polygons intersected with
  each neighbourhood, divided by its area. Calculations use original geometry
  in EPSG:32612; display geometry alone is simplified by 12 metres.
- Calgary's inventory describes park maintenance sites; Edmonton's describes
  park spaces. Neither is tree canopy or all green space. Cross-city park
  rankings would require a harmonised definition.
- Park counts use distinct publisher IDs, with a geometry hash for blank IDs,
  and an overlap above 1 square metre. A park can cross neighbourhood boundaries.
- Rail counts deduplicate exact station names and include stations inside or
  within 800 metres of the boundary. Distances are straight-line distances to
  the boundary, not walking distances from a residence, and ignore service
  frequency. Bus service is not included.
- Edmonton names follow 2021, so renamed neighbourhoods may use historical names.
  Neither city's census geography should silently be replaced with current
  geometry during an amenities refresh.

## Other useful services and data

The links below are source candidates or external reading, not imported feeds.
Rights and coverage must be verified for each intended integration.

| Source | What it can add | Integration approach |
| --- | --- | --- |
| [OpenStreetMap](https://www.openstreetmap.org/copyright) | Groceries, schools, cafés, clinics, playgrounds, roads, paths | ODbL data with attribution and applicable database obligations; regional extracts for recurring ingestion. POI completeness varies. Routing is a separate computation. |
| [Walk Score API](https://www.walkscore.com/professional/api.php) | Walkability and available transport scores | Official API supports US and Canada; obtain the appropriate access/licence and verify each score's city coverage. Not ingested. |
| [AreaVibes Edmonton](https://www.areavibes.com/edmonton-ab/) | Existing neighbourhood guides, categories and resident opinions | External reference; not an open data licence or a verified API. Do not import proprietary scores without permission. |
| [Hoodmaps](https://hoodmaps.com/edmonton-neighborhood-map) | Informal neighbourhood reputation and atmosphere | Current release links out. [Terms](https://hoodmaps.com/legal) permit embedding and do not grant unrestricted database reuse. Do not scrape or republish tags. |
| [r/Edmonton](https://www.reddit.com/r/Edmonton/) / [r/Calgary](https://www.reddit.com/r/Calgary/) | Specific recent experiences and recurring questions | Current release provides neighbourhood-scoped searches. A future collector needs approved access and a record of URL, date, location and viewpoint; posts are not representative surveys. |
| [Niche](https://www.niche.com/places-to-live/rankings/) / [Trulia](https://www.trulia.com/ny/new-york-neighborhoods/) | Examples of resident surveys and neighbourhood pages | Useful product references, primarily US-focused; not the source foundation for these two Canadian cities. |
| [StreetAdvisor](https://www.streetadvisor.com/) | Street and neighbourhood reviews | Canadian city coverage and reuse rights have not been verified; not integrated. |
| [Nextdoor](https://nextdoor.com/) | Neighbour discussions | Not an open neighbourhood-review dataset. No account-gated content is collected. |
| [CREB housing statistics](https://www.creb.com/Housing_Statistics/) | Calgary housing sales and market conditions | Verify report geography, permissions and units; sales prices and market districts are not neighbourhood asking rents. |
| Municipal GTFS and school-board data | Service frequency, journeys to work, attendance areas | Next adapters to investigate; school proximity does not establish attendance eligibility. |

## Recommended next collection work

1. Add address-based access to groceries, schools, clinics and parks using
   licensed POIs and walking routes. Distinguish distances from actual homes
   from distances from a neighbourhood centroid or boundary.
2. Add official GTFS schedules for bus/LRT service and commute destinations.
3. Expand Calgary housing facts from its full community profiles with a
   validated parser and preserved geography/period definitions.
4. Extend the sourced local guides to more areas, and consider first-party
   resident reviews with moderation. Keep opinions
   distinct from measurements and expose disagreements and sparse coverage.
5. Add current neighbourhood asking rents only after obtaining a permitted
   listing feed, deduplicating listings and imposing a disclosed minimum sample.

## Maintenance

```bash
NORTHWARD_REFRESH=1 npm run neighbourhoods:refresh
npm run neighbourhoods:check
python3 -I -m unittest discover -s pipeline/neighbourhoods -p 'test_*.py'
npm run build
```

Install `pipeline/requirements.txt` in the active Python environment first.
The refresh command uses the existing staging/publication lock and validates
the complete app before promoting it. Download or validation failure retains
the published snapshot. This domain is **manual** in this release; the existing
weekly statistics schedule does not fetch it. Do not represent that schedule
as refreshing the new park/transit data.

`pipeline/neighbourhoods/run.py` writes `data/processed/neighbourhoods/`.
`pipeline/build_app_data.py` includes the bundles in the manifest and merges
their source records. It discovers every city bundle and validates it against
the application's place IDs or their explicit parent profiles.
`npm run data:build` preserves the bundles. For a scoped
development refresh, use `python3 -I pipeline/neighbourhoods/run.py --cities toronto
vancouver`, then build and check; production refreshes should use the staged
`neighbourhoods:refresh` workflow above. A scoped run preserves untouched sources.
The browser fetches a bundle only when a neighbourhood route is opened.
`scripts/spa-fallback.mjs` emits a static entry page for each known profile.
