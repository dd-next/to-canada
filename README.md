# to Canada

[Explore the map](https://dd-next.github.io/to-canada/) · [Find my city](https://dd-next.github.io/to-canada/find-my-city) · [Compare three cities](https://dd-next.github.io/to-canada/compare?compare=toronto,calgary,halifax) · [My Canada Plan](https://dd-next.github.io/to-canada/plan)

Compare **143 places in Canada** using official data on rent, wages, transit
and climate. Build a [first-year budget](https://dd-next.github.io/to-canada/budget),
explore jobs and schools, and save a relocation plan in your browser.

## Run locally

Use Node.js 22.12+ and npm. The app reads the [included data](public/data/),
so you can start it without Python, API keys or a data refresh.

```sh
npm ci --ignore-scripts
npm run dev
```

Open [localhost:5173](http://localhost:5173). Run `npm run build` to generate
`dist/` and `npm run preview` to serve it at [localhost:4173](http://localhost:4173).

## Documentation

- [User guide](docs/GUIDE.md) · [City comparisons](docs/CITY_PLANNING.md) · [Neighbourhoods](docs/NEIGHBOURHOODS.md) · [Family](docs/FAMILY.md)
- [Careers](docs/CAREER_EXPLORER.md) · [Study](docs/STUDY.md) · [Immigration](docs/IMMIGRATION_EXPLORER.md) · [LMIA history](docs/LMIA.md) · [Services](docs/SERVICES.md)
- [Development and deployment](docs/DEVELOPMENT.md) · [Data refreshes](docs/DATA_REFRESH.md) · [Data contract](docs/DATA_CONTRACT.md) · [Sources & methods](https://dd-next.github.io/to-canada/sources)

<details>
<summary>LMIA history coverage</summary>

  <!-- lmia:summary:start -->
  The committed snapshot contains **448,552 published records** across
  **40 non-overlapping reporting periods**, covering **20 June 2014–30 June 2026**.
  <!-- lmia:summary:end -->

An employer can appear more than once. Past approvals do not imply current vacancies or sponsorship offers.

</details>

This project is independent of the Government of Canada and all data providers.
See [third-party notices](THIRD_PARTY_NOTICES.md).

Ottawa neighbourhood datasets are publicly available from the
[Ottawa Neighbourhood Study](https://ons-sqo.ca/) (accessed December 12, 2026).
By accessing them you agree to the [ONS Terms of Use](https://ons-sqo.ca/ons-terms-of-use/).
