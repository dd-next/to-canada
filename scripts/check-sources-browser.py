"""Keyboard, small-screen and deep-link checks for a running production preview."""
from pathlib import Path
import json
import sys
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
BASE = sys.argv[1].rstrip("/") if len(sys.argv) > 1 else "http://127.0.0.1:4173"
SOURCES = json.loads((ROOT / "public/data/sources.json").read_text())


def check(browser, width):
    page = browser.new_page(viewport={"width": width, "height": 870})
    problems = []
    page.on("pageerror", lambda error: problems.append(str(error)))
    page.on("console", lambda msg: problems.append(msg.text) if msg.type == "error" else None)
    page.on("response", lambda response: problems.append(response.url) if response.status >= 400 else None)
    page.goto(BASE + "/sources#halifax-census-2021-profile", wait_until="networkidle")
    page.wait_for_selector("#halifax-census-2021-profile")
    assert page.evaluate("document.activeElement.id") == "halifax-census-2021-profile"
    source_ids = page.locator("article.src").evaluate_all("els => els.map(el => el.id)")
    assert len(source_ids) == len(set(source_ids))
    assert {s["id"] for s in SOURCES} <= set(source_ids)
    geography = page.locator("#methods").inner_text()
    assert "principal census subdivision (CSD)" in geography
    assert "Mississauga or Markham open the Toronto profile" in geography
    areas = page.locator("article.src").evaluate_all("""els => Object.fromEntries(els.map(el => [el.id,
        [...el.querySelectorAll("dt")].find(dt => dt.textContent === "Geography")?.nextElementSibling.textContent]))""")
    assert all(areas.values())
    assert "Institution within province or territory" in areas["ircc-study-permits-dli"]
    assert "CMA" in areas["ircc-study-permits-dli"]
    for source_id, label in (("cihi-880", "Health region"), ("statcan-35-10-0026-01", "Policing CMA"),
                             ("statcan-35-10-0188-01", "Police service area"),
                             ("statcan-profile-csd-income", "Census subdivision"),
                             ("statcan-98-10-0057-01", "Census subdivision")):
        if source_id in areas:
            assert label in areas[source_id], (source_id, areas[source_id])
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
    assert not page.evaluate("Array.from(document.querySelectorAll('article.src, article.src dd, article.src h4')).some(el => el.scrollWidth > el.clientWidth+1)")
    assert not page.evaluate("""Array.from(document.querySelectorAll('.source-checks a[href^="#"]')).some(a => !document.getElementById(a.hash.slice(1)))""")
    search = page.get_by_role("searchbox", name="Find a source")
    search.fill("halifax-census-2021-profile")
    assert page.locator("article.src").count() == 1
    page.get_by_role("button", name="What we did with it").press("Enter")
    assert page.locator("article.src .src__more").is_visible()
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
    search.fill("no-matching-source")
    assert page.locator("article.src").count() == 0
    page.get_by_role("button", name="Clear filters").press("Enter")
    page.get_by_role("combobox", name="Check status").select_option("unavailable")
    assert page.locator("article.src").count() > 0
    assert all("Could not read citation" in text for text in page.locator("article.src").all_text_contents())
    page.locator('.fresh a[href="#ircc-dli"]').press("Enter")
    page.wait_for_selector("#ircc-dli:focus")
    assert page.locator("article.src").count() == len(source_ids)
    assert not problems, problems
    print(f"{width}px · {len(source_ids)} sources · search, keyboard, citations, disclosure, deep links and width passed")
    page.close()


if __name__ == "__main__":
    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=sys.argv[2] if len(sys.argv) > 2 else None)
        for width in (320, 390, 768, 1440):
            check(browser, width)
        browser.close()
