"""Rebuild every work-domain output: python3 -I pipeline/work/run.py (from the repo root).

Uses the raw cache in data/raw/ (set NORTHWARD_REFRESH=1 to re-download).
"""
from __future__ import annotations

import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent))
sys.path.insert(0, str(HERE))

from common.contract import write_processed  # noqa: E402
import wages, lfs, job_search, insights, outlooks, vacancies  # noqa: E402


def main():
    occ, table, meta, mismatches, ref_counts, _ = wages.build()
    wages.write(occ, table)
    print(f"wages: {len(occ)} occupations, {len(table['byNoc'])} with wages, {len(table['geos'])} geographies; ER name mismatches: {mismatches}")
    outlook_table, outlook_meta, outlook_stats, outlook_mismatches, outlook_nocs = outlooks.build(occ_codes={o["noc"] for o in occ})
    outlooks.write(outlook_table)
    print(f"outlooks: {outlook_table['edition']} edition, {outlook_nocs} occupations with a rating, {outlook_stats['rated']} rated cells, "
          f"{outlook_stats['undetermined']} undetermined (missing) of {outlook_stats['kept']} kept")
    observations, series, period, coverage = lfs.build()
    vacancy_table, vacancy_obs, vacancy_series, vacancy_stats = vacancies.build(nocs=[o["noc"] for o in occ])
    vacancies.write(vacancy_table)
    print(f"vacancies: {vacancy_table['latest']} regions, {len(vacancy_table['byNoc'])} occupations with a cell; vacancy levels {vacancy_stats['vac']}; wage levels {vacancy_stats['wage']}; "
          f"neither published for {vacancy_stats['none']} of {vacancy_stats['combos']} occupation-region combinations")
    observations, series = observations + vacancy_obs, series + vacancy_series
    sources = (wages.sources(meta, ref_counts) + lfs.sources() + outlooks.sources(outlook_table, outlook_meta, outlook_stats, outlook_mismatches)
               + vacancies.sources(vacancy_table, vacancy_stats))
    sources[0]["notes"].append("ER verification against our places: " + (
        "; ".join(f"ER {m['er']}: place list says '{m['placeName']}', Job Bank says '{m['jobBank']}'" for m in mismatches) or "all names match"))
    write_processed("work", "sources", sources)
    write_processed("work", "metrics", lfs.metrics() + vacancies.metrics())
    write_processed("work", "observations", observations)
    write_processed("work", "series", series)
    write_processed("work", "job_search", job_search.build(), check=False)
    write_processed("work", "insights", insights.build(), check=False)
    print(f"lfs: {len(observations)} observations, {len(series)} series, latest {period}")


if __name__ == "__main__":
    main()
