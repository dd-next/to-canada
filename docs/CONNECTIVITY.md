# Home internet availability

On December 12, 2026 we checked the May 28, 2026 [National Broadband Data release](https://open.canada.ca/data/en/dataset/00a331db-121b-445d-b119-35dbbe3eedd9). The 38 municipal profiles in British Columbia and Alberta show our estimates from the ISED and CRTC survey. The release does not identify a single observation date for all providers.

## Rebuild

With the pipeline dependencies installed, run these from the repository root.

```sh
python3 -I pipeline/geo/connectivity.py
python3 -I pipeline/tests/test_municipal_connectivity.py
```

The first command uses the shared download cache. It checks the ISED archive hashes to prevent a silent change of release. Review the new source dates, file layouts, definitions and hashes together on refresh.

1. Join the provincial Current files from NBD PHH Speeds to the [2021 pseudo-household distribution](https://open.canada.ca/data/en/dataset/b3a1d603-19ca-466c-ae95-b5185e56addf) by PHH_ID. Exclude project layers. Each point carries a fractional weight for private dwellings occupied by usual residents.
2. Assign each dissemination block to its census subdivision using the block representative point and digital municipal polygons from [Statistics Canada](https://geo.statcan.gc.ca/geo_wa/rest/services/2021/Digital_boundary_files/MapServer) layers 13 and 9 in EPSG 3347. Reject duplicate matches. Verify the sum of weights against [table 98-10-0002-01](https://www150.statcan.gc.ca/t1/tbl1/en/tv.action?pid=9810000201) within 0.001 dwelling in every municipality.
3. Sum weights separately for Combined_50_10_Combine and Wired_50_10_Filaire flags equal to 1. Divide each by the full occupied dwelling count. Wired coverage overlaps combined coverage. The [speed dictionary](https://ised-isde.canada.ca/app/scr/sittibc/web/api/openData/NBD-PHH-Speeds-Data_dictionary_e.txt) describes download and upload thresholds. We omit the mobile LTE and satellite fields.
4. Publish weighted numerators to four decimals and display percentages to one decimal. For Tofino, 927.529 weighted dwellings out of 945 yield 98.2% combined availability. A dwelling can have access to a service without subscribing.

The [mapping methodology](https://ised-isde.canada.ca/site/high-speed-internet-canada/en/universal-broadband-fund/national-broadband-data-information) describes advertised service and modelled locations. Construction since the Census, local network changes and building wiring can affect an address. These estimates cannot establish actual speeds, price, reliability, unlimited data or provider choice.
