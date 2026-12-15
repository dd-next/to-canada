# Using to Canada

## Choose a place

1. On the [map](https://dd-next.github.io/to-canada/), filter by region or province
   and choose from [516 occupations](../public/data/occupations.json) in NOC 2021.
   Try [one-bedroom rent as a share of a nurse’s gross pay](https://dd-next.github.io/to-canada/?metric=rent_share&noc=31301&unit=1br).
2. Use [Find My City](https://dd-next.github.io/to-canada/find-my-city) to weigh
   affordability, job outlook, transit and winter climate. Places with incomplete
   budgets stay unranked. [Census mode](CITY_PLANNING.md#two-ways-to-make-a-shortlist)
   lets you compare historical housing and commuting measures across all 143 places.
3. [Compare up to three places](https://dd-next.github.io/to-canada/compare?compare=toronto,calgary,halifax&noc=31301&unit=1br)
   with the same occupation, housing choice and budget. Open a
   [city profile](https://dd-next.github.io/to-canada/place/toronto) for local
   details. The [21 neighbourhood maps](NEIGHBOURHOODS.md) use different census
   years and boundaries. Historical shelter costs differ from asking rents.

## Plan a move

- [Budget](https://dd-next.github.io/to-canada/budget) accepts monthly take-home
  pay or annual salaries with [payroll estimates](PAYROLL.md). Choose renting
  or owning, enter savings and arrival costs, then check [first-year cash flow](FIRST_YEAR.md)
  with different pay start dates, rent changes and salary changes.
- [Family](FAMILY.md) covers child care, benefits and health coverage. The
  interactive school and district map covers British Columbia.
- [My Canada Plan](MY_CANADA_PLAN.md) combines your destination, costs, timeline,
  saved jobs, programs and local services. Save and compare named plans in this
  browser, then print the active plan or save a PDF.

**Privacy.** Compare’s “Edit on Budget” transfers your amounts locally.
Budget’s “Share these numbers” and Compare’s complete-scenario checkbox put
personal amounts in the URL. Anyone with the [shared link](DATA_CONTRACT.md#complete-scenarios-and-navigation)
can read them. A printed plan or PDF also includes private details.

## Work and study

| Tool | What to check |
| --- | --- |
| [Career Explorer](CAREER_EXPLORER.md) | Compare two occupations or job offers with local payroll deductions and the same household costs. |
| [Occupation profile](https://dd-next.github.io/to-canada/jobs/occupation/31301?place=toronto) | Review regional wages, the three-year employment outlook, vacancies and [licensing requirements](PROFESSIONAL_LICENSING.md). An unconfirmed rule needs review. |
| [Jobs](https://dd-next.github.io/to-canada/jobs) | Filter by field, location or [international hiring](https://dd-next.github.io/to-canada/jobs?international=1). Check the original opening and verification date. [Job sources](../pipeline/jobs/README.md) can go offline, leaving older results visible. |
| [Study](STUDY.md) | Find designated schools and fields of study, compare tuition and graduate earnings, and review [permit allocations](STUDY_PERMIT_ALLOCATIONS.md). Confirm the specific program’s work permit eligibility with the school and IRCC. |
| [Student budget](https://dd-next.github.io/to-canada/budget?place=halifax&student=1) | Start with provincial tuition where available or enter a school quote. Add application fees and check living expenses for your household size. |

## Immigration and services

| Tool | What to check |
| --- | --- |
| [Programs](https://dd-next.github.io/to-canada/immigration/programs) | Search federal, provincial, Quebec and community programs. Some [entries](../pipeline/immigration/README.md) have limited detail. Confirm current intake with the publisher. |
| [Immigration Explorer](IMMIGRATION_EXPLORER.md) | Compare selected criteria, settlement funds and score scenarios. These checks cannot establish eligibility or predict an invitation. |
| [EE Calculator](CRS_CALCULATOR.md) | Estimate your Express Entry ranking score and review differences from IRCC’s calculator. Leaving or reloading clears the calculator answers. |
| [Draw history](https://dd-next.github.io/to-canada/immigration/express-entry/rounds) | Filter historical cutoffs by program, category and year. Each round links to IRCC’s instructions. |
| [Updates](https://dd-next.github.io/to-canada/immigration/updates) | Follow federal publications, provincial news and invitation rounds. See [feed coverage](../pipeline/updates/README.md) for source-specific limits. |
| [LMIA history](LMIA.md) | Search past positive Labour Market Impact Assessments by employer, location, reporting period, occupation and stream. A past approval does not imply a job offer. |
| [Services](SERVICES.md) | Search the Awesome Canada catalogue by category or jurisdiction. The [update log](https://dd-next.github.io/to-canada/services/updates) separates source checks from content changes. |

`/immigration` opens Programs. Older `/express-entry` and `/updates` links redirect to
the corresponding Immigration pages and retain query parameters and fragments.

## Read the numbers

[Sources & methods](https://dd-next.github.io/to-canada/sources) shows coverage,
publisher checks and gaps. The [manifest](../public/data/manifest.json) and
[source registry](../public/data/sources.json) record periods, table IDs, release
dates and licences. [Insights](https://dd-next.github.io/to-canada/insights)
links findings back to the map.

- **Geography.** The [31 core profiles](../public/data/places.json) and
  [112 additional municipalities](../src/data/municipalities.json) have different
  coverage. Check the area label for regional wages, rental markets, [health access](HEALTH_ACCESS.md)
  and [policing data](COMMUNITY_SAFETY.md). Rankings require comparable observations.
  Missing or suppressed values remain visible as gaps.
- **Housing.** [Listings and CMHC](CITY_PLANNING.md#choose-a-rent-benchmark)
  answer different questions. Statistics Canada tracks advertised prices.
  CMHC surveys purpose-built rentals, including long-standing tenancies.
  The budget excludes shelter from the Market Basket Measure to avoid counting
  rent twice. The Consumer Price Index measures change over time.
- **Work.** Job Bank reports employed workers’ gross pay. Hourly medians convert
  to monthly pay at 37.5 hours × 52 weeks ÷ 12. The [vacancy survey](../pipeline/work/README.md#job-vacancy-and-wage-survey)
  reports average offered pay and an overall regional vacancy rate. Check the
  occupation grouping and quarter before comparing figures.
- **Climate and commuting.** [Climate normals](../pipeline/geo/README.md#method-notes)
  describe a nearby station over 1991–2020. Some stations lack snowfall data.
  Census commuting reflects May 2021 conditions.
- **Immigration.** IRCC admissions describe intended destinations. Statistics
  Canada tax records describe past income and retention. [Coverage gaps](../pipeline/immigration/README.md#coverage-gaps)
  vary by place.
