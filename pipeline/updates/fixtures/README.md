# Immigration parser fixtures

Small excerpts from the official sources with their original titles, dates,
links and draw fields.

- `news.json`: four entries from the JSON representation of the official API
  linked on https://www.canada.ca/en/immigration-refugees-citizenship/news/rss.html.
  Endpoint: `https://api.io.canada.ca/io-server/gc/news/en/v2?dept=departmentofcitizenshipandimmigration&sort=publishedDate&orderBy=desc&publishedDate%3E=2021-07-23&pick=50&format=json`.
- `news-atom.xml`: those same four publications in the official Atom feed,
  preserving the publisher's categories (news release vs backgrounder).
- `program-delivery.json` contains five entries retrieved on 2026-11-27,
  including an archive entry and the original misspelled wildfire URL.
  [Official IRCC JSON](https://www.canada.ca/content/dam/ircc/documents/json/pdi/pdu-en.json)
- `rounds.json`: rounds 453, 91a, 91b and 1 from
  https://www.canada.ca/content/dam/ircc/documents/json/ee_rounds_123_en.json.
- Landing snippets preserve the endpoint-discovery attributes from the official
  RSS and Express Entry rounds pages. Non-data wrapper HTML is omitted.

Tests also deliberately modify these inputs to exercise duplicate records,
changed content, schema failures and irrelevant footer changes.

Provincial fixtures checked 2026-12-08:

- `ns-program-updates.xml` contains metadata from two [RSS items](https://liveinnovascotia.com/taxonomy/term/3/feed).
- `pei-workforce-news.xml` contains relevant and unrelated items from the
  [workforce department](https://www.princeedwardisland.ca/en/department/news/1574/rss.xml).
- `nl-ita.html` excerpts the [ITA table](https://www.gov.nl.ca/immigration/invitations-to-apply-updates/).
  The header cells in the publisher's HTML are `td` elements.
- `pei-eoi.html` reconstructs a compact example from the [official rendered results](https://www.princeedwardisland.ca/en/information/office-of-immigration/expression-of-interest-draws).
  The exercise uses published headers and row values with representative table markup. On the
  verification network, the direct English results URL served a Radware challenge. The test
  for a challenge response verifies that prior draw history survives.
