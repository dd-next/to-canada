# Local access and quality of life in twelve municipalities

Checked December 15, 2026. Each map uses whole inhabited 2021 census tracts
within one municipality. The 1,356 areas supplement the existing nine maps.
Tracts are statistical areas and can span multiple named neighbourhoods.
Search with a tract code or the first three characters of a postal code.

| Municipality | 2021 CSD | Tracts | Residents covered | Occupied private dwellings | Hospital records | Tracts with nearby fire records |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| Montréal | 2466023 | 478 | 1,762,949 | 816,337 | 88 | 32 |
| Mississauga | 3521005 | 147 | 717,961 | 244,575 | 2 | 0 |
| Surrey | 5915004 | 118 | 568,322 | 185,671 | 2 | 28 |
| Burnaby | 5915025 | 42 | 249,125 | 101,136 | 1 | 0 |
| Hamilton | 3525005 | 150 | 569,353 | 222,807 | 9 | 0 |
| Brampton | 3521010 | 122 | 656,480 | 182,472 | 2 | 0 |
| London | 3539036 | 85 | 422,324 | 174,657 | 7 | 0 |
| Kitchener | 3530013 | 52 | 256,885 | 99,812 | 2 | 0 |
| Waterloo | 3530016 | 24 | 121,436 | 47,040 | 0 | 0 |
| Regina | 4706027 | 54 | 226,404 | 92,129 | 3 | 14 |
| Saskatoon | 4711066 | 55 | 266,141 | 107,052 | 5 | 2 |
| St. John's | 1001519 | 29 | 103,903 | 46,696 | 4 | 29 |

The Toronto profile links to Mississauga and Brampton. The Vancouver profile
links to Surrey and Burnaby. The Kitchener–Waterloo profile has separate maps
for Kitchener (`kitchener-waterloo`) and Waterloo (`waterloo`).
The [city list](../../src/data/tract-cities.json) records map IDs, census
subdivisions (CSD), metropolitan areas and parent profiles. Each city file
loads on demand at `/place/<map-id>/neighbourhoods`. Only the parent profile
provides broader housing and community safety context.

## Geography and validation

[Statistics Canada cartographic boundaries](https://geo.statcan.gc.ca/geo_wa/rest/services/2021/Cartographic_boundary_files/MapServer)
supply the 2021 CSD, census tract, dissemination area and census forward
sortation area layers (9, 11, 12 and 14). Use the source polygons in Canada
Lambert (EPSG 3347) for joins. Reject truncated responses, duplicate keys,
unexpected dates and ambiguous containment. A representative point selects a
candidate tract for each populated dissemination area. Check that at least
99.99% of the full area falls inside it and apply the same tolerance to
tracts inside a municipality. Simplify shared edges only for display.

Join dissemination blocks by DAUID and check the sum of DBPOP against each
tract in [table 98-10-0014-01](https://www150.statcan.gc.ca/t1/tbl1/en/tv.action?pid=9810001401),
released February 9, 2022, using its full 2021 census identifier. Municipal
totals match the block file exactly in eleven cities. Montréal omits seven
uninhabited tracts. St. John's excludes four tracts crossing its boundary
(`0010171.00`, `0010201.00`, `0010200.01`, `0010100.03`), leaving 103,903 of
110,525 residents. No values are prorated across the municipal boundary.

A postal prefix is searchable where its 2021 census area overlaps at least
5% of the tract by area. Labels show the two largest qualifying overlaps.
Prefixes approximate locations and can span several tracts. The search box
retains only the prefix when a complete Canadian postal code is pasted.

## Life without a car

The corrected [2021 Proximity Measures Database](https://www150.statcan.gc.ca/n1/pub/17-26-0002/172600022023001-eng.htm)
(August 22, 2023) uses network distances between representative block
locations. Its published indices run from 0 to 1. A reported zero qualifies.
The publisher removed suppression and specifies that missing indices (`..`)
mean no mapped destination in range. Other unknown codes fail the import.

Each share divides the population of qualifying blocks by all residents of
the tract. **Car-free errands** requires a grocery store, a pharmacy and
morning public transit within a 1 km walk each for the same block. A tract
where different blocks reach different services can have high individual
shares and a low combined share. The map also shows each service separately.

| Travel mode | Range | Destination in the model |
| --- | --- | --- |
| Walking | 1 km | Grocery, pharmacy, park or transit with trips between 7 and 10 am |
| Walking | 1.5 km | Child care, primary school, secondary school or library |
| Driving | 3 km | Health facility |

Coverage of transit feeds and parks varies. In Brampton only 639 of 3,232
blocks have a transit index. Verify routes and service times with the local
operator before using this measure to choose an address. School admission,
child care vacancies, appointment availability, route accessibility and
current travel times require separate checks.

## Health and internet

The [Open Database of Healthcare Facilities v1.1](https://www.statcan.gc.ca/en/lode/databases/odhf)
contains 2019–2020 inventory records. Count hospital points strictly inside
each tract. There are 125 matching records, including two in Kitchener and
none in Waterloo. A record can describe a site without an emergency department.
Coverage varies by province.

The [ISED and CRTC methodology](../CONNECTIVITY.md) uses the May 28, 2026
broadband release. Join the current service flags by PHH_ID and the 2021
modelled dwelling weights by census block ID. Require each tract sum to
match its occupied private dwelling count within 0.001. Publish separate
shares with advertised 50 Mbps down and 10 Mbps up over wired service and
over wired or fixed wireless service. Wired homes count in both figures.
Tract 5370018.00 in Hamilton has 53 residents and no occupied private
dwellings, so both shares remain unavailable. Confirm service at the building.

## Environmental and safety layers

- **Fire history.** The [Canadian National Fire Database](https://cwfis.cfs.nrcan.gc.ca/en/catalogue/results/7355c08f-1590-41cc-a751-8856afaa5959)
  provides agency points in its August 2026 release. Count reports from 2016
  through 2025 inside or within 5 km of the original polygon in local UTM
  coordinates. Exclude flagged prescribed burns and requests for assistance.
  Deduplicate identical IDs, years and coordinates. One report can appear
  near several tracts. Only the five cities with matches have a layer.
  Agencies vary in coverage and location precision. These counts cannot
  establish current danger or a probability of fire.
- **Surrey floods.** The [City of Surrey 200-year floodplain](https://www.arcgis.com/home/item.html?id=71e523623e1c47b3843932bda8827830)
  was updated August 5, 2026. Intersect the union of its three features with
  each tract in UTM zone 10N. Divide by tract area and round to one decimal.
  Thirty-two tracts have positive shares after rounding, including 91.1% for
  9330182.07. This describes mapped area. Confirm parcel elevation, drainage
  and insurance separately.
- **Montréal air.** Match the [2025 poor air days report](https://donnees.montreal.ca/dataset/rsqa-bilans-annuels-qualite-air)
  (June 9, 2026) to the [May 22, 2026 station inventory](https://donnees.montreal.ca/dataset/rsqa-liste-des-stations).
  Nine of eleven monitors fall inside covered tracts. Across 27 dates, these
  monitors reported 14 to 18 days each. Monitor 50 in 4620023.00 reported 16.
  Tracts without a reporting station remain unavailable.
- **Montréal road safety.** The [2021 municipal collision archive](https://donnees.montreal.ca/dataset/collisions-routieres)
  (October 6, 2022) covers police-reported collisions outside highways.
  Select 1,230 unique reports with pedestrian or cyclist casualties, city
  code 66023 and location flags A and N. Of these, 1,199 points lie strictly
  inside included tracts. Traffic exposure varies. The counts cannot
  establish personal risk or neighbourhood crime rates.

Each new map links to official air forecasts, fire conditions, flood guidance,
the broadband map and broader police data. These checks remain external where
local measurements or compatible geographic boundaries are missing.

## Attribution and refresh

The bundles include source URLs, dates, transformations, attributions and
licences. Adapted from Statistics Canada under the Statistics Canada Open
Licence. Contains information licensed under the Open Government Licence –
Canada and the [Open Government License – City of Surrey](https://opendata-surrey.hub.arcgis.com/pages/55089a19491a4fe59a41e059fd8af708).
Montréal measurements are adapted from Ville de Montréal under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).
Canadian Forest Service. 2025. Canadian National Fire Database – Agency Fire
Data. Natural Resources Canada, Canadian Forest Service, Northern Forestry
Centre, Edmonton, Alberta. https://cwfis.cfs.nrcan.gc.ca. Only derived
historical counts are displayed.

The weekly municipal run retains these fixed editions. The 22 registered
sources require manual edition review. Review the fire archive member,
ISED hashes, years, licence terms and coverage checks together on refresh.
With pipeline dependencies installed, run the scoped rebuild from the project
root. The importer reads cached downloads unless `NORTHWARD_REFRESH=1` is set.

```sh
python3 -I pipeline/neighbourhoods/run.py --cities montreal mississauga surrey burnaby hamilton brampton london kitchener-waterloo waterloo regina saskatoon st-johns
npm run data:build
npm run data:check
npm run neighbourhoods:check
python3 -I -m unittest discover -s pipeline/neighbourhoods -p 'test_*.py'
npm run build
```
