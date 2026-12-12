# Ottawa Neighbourhood Study

These datasets are publicly available from the [Ottawa Neighbourhood Study](https://ons-sqo.ca/)
(accessed December 12, 2026). By accessing them you agree to the
[ONS Terms of Use](https://ons-sqo.ca/ons-terms-of-use/). The terms address
reproduction under “Giving the Ottawa Neighbourhood Study credit” and
recipients under “Cancellation for non-compliance”. Keep the credit, URL and
terms with copies, apply no additional restrictions and imply no endorsement.
No branding, logos or personal data are included.

The [study map](https://ons-sqo.ca/maps/) publishes three linked tables.

- [Neighbourhoods](https://ons-sqo.ca/wp-json/ons/v1/get-data/neighbourhoods)
  supplies names, polygons and ONS_ID. No separate boundary vintage is stated.
  Use these polygons directly. Some extents and labels differ from the
  City's Gen 3 file. Neither the City's ward data nor its NEI tracts enter this join.
- [Layers](https://ons-sqo.ca/wp-json/ons/v1/get-data/layers) specifies the
  polygon attribute, period, source and publication date. The observations
  come from the May 11, 2021 Statistics Canada Census via the Ottawa Community
  Data Consortium. ONS published population, immigration and commuting on
  January 3, 2024 and housing on January 29, 2024.
- [Data](https://ons-sqo.ca/wp-json/ons/v1/get-data/data) includes a column
  for every map ID from 3001 to 3117 except 3096. Exclude aggregate column 0.
  The city total may differ from the sum of rounded or suppressed area counts.
  Use reported shares directly. NA is unavailable, and numeric zero is preserved.

Eleven measures yield 1,191 values in 116 areas. Six population counts and
eleven median tenant shelter costs are unavailable. For example, Airport
(3001) has 315 people and no median tenant cost, while Westboro (3116) has
12,280 people and a CAD 1,300 median monthly tenant cost. These historical
costs describe existing tenants. The study geography excludes Gatineau.
Park and station inventories have not been imported.

For display, the adapter repairs three self-touching rings (3050, 3051 and
3103) while checking that the area is preserved and orients outer rings
clockwise for D3. No metric is calculated from display geometry.

Run `python3 -I pipeline/neighbourhoods/run.py --cities ottawa` for a scoped
refresh. Check for changes to the terms, dates, IDs and gaps before publication.
Run `python3 -I -m unittest discover -s pipeline/neighbourhoods -p test_ottawa.py`
to verify the snapshot offline.
