"""Check the released community data flows in Chromium on a local build or GitHub Pages."""
import argparse
import os
from pathlib import Path
from urllib.parse import urlsplit, unquote
from playwright.sync_api import expect, sync_playwright


def run(browser, base, width, errors):
    page = browser.new_page(viewport={"width": width, "height": 900}, reduced_motion="reduce")
    page.set_default_timeout(20000)
    page.on("pageerror", lambda error: errors.append((width, page.url, str(error))))
    page.on("console", lambda message: errors.append((width, page.url, message.text)) if message.type == "error" else None)
    page.on("response", lambda r: errors.append((width, r.status, r.url)) if r.status >= 400 else None)
    page.on("requestfailed", lambda r: errors.append((width, r.failure, r.url)) if "ERR_ABORTED" not in (r.failure or "") else None)
    visited = []
    links = set()

    def verify():
        page.evaluate("document.fonts.ready")
        page.wait_for_timeout(120)
        problems = page.evaluate("""() => {
          const elements = Array.from(document.querySelectorAll("main h1, main h2, main h3, main p, main button, main a, main label"));
          const clipped = elements.filter(e => !e.closest(".sr-only") && e.clientWidth > 0 && e.scrollWidth > e.clientWidth + 2 &&
            ["clip", "hidden"].includes(getComputedStyle(e).overflowX) && getComputedStyle(e).textOverflow !== "ellipsis")
            .map(e => [e.tagName, e.className, e.innerText.slice(0, 50)]).slice(0, 4);
          const duplicate = Array.from(document.querySelectorAll("main [id]")).filter(e => e.id && document.getElementById(e.id) !== e)
            .map(e => e.id).slice(0, 5);
          return {overflow: document.documentElement.scrollWidth-innerWidth, clipped, duplicate};
        }""")
        if problems["overflow"] > 1 or problems["clipped"] or problems["duplicate"]:
            errors.append((width, page.url, problems))
        links.update(page.locator("a[href]").evaluate_all("es => es.map(e => e.href)"))

    def visit(path, selector="main h1"):
        response = page.goto(base + "/" + path, wait_until="domcontentloaded")
        assert response.ok, (response.status, page.url)
        page.locator(selector).first.wait_for(state="visible")
        page.wait_for_function("!document.querySelector('main .app-status[role=status]')")
        verify()
        visited.append(path)

    for metric in ("household_income_after_tax", "csi_metro", "health_primary", "study_dli_pgwp_count"):
        visit("?metric=" + metric + "&place=toronto", ".legend")
        assert metric in page.url, page.url
    menu = page.locator("button.topbar__menu-btn")
    if menu.is_visible():
        menu.press("Enter")
        expect(page.locator("#mobile-menu")).to_be_visible()
        page.keyboard.press("Escape")
        expect(page.locator("#mobile-menu")).to_be_hidden()
        menu.press("Enter")
        page.locator('#mobile-menu a[href$="/study"]').press("Enter")
        page.wait_for_url("**/study")
        expect(page.locator("#mobile-menu")).to_be_hidden()
        page.locator("main h1").first.wait_for()
        verify()

    for place in ("toronto", "nanaimo", "pond-inlet", "gatineau"):
        visit("place/" + place, "#community-safety")
        expect(page.locator("#health")).to_be_visible()
        page.get_by_role("link", name="Compare allocations and check exemptions").wait_for()
        expect(page.locator("#study")).to_have_count(1)
        section = page.locator(".census-housing")
        if place == "toronto":
            assert "$84,000" in section.inner_text() and "32.5%" in section.inner_text()
        section.get_by_role("button", name="Renters spending 30% or more").press("Enter")
        section.locator("select").select_option("couple")
        if place == "pond-inlet":
            assert "withheld" in section.inner_text()
        verify()

    visit("compare?compare=toronto,nanaimo,pond-inlet", "tbody select")
    page.locator("tbody select").first.select_option("children")
    assert "$130,000" in page.locator("main").inner_text()
    verify()
    visit("budget?place=toronto", "[aria-labelledby=hh-bench-h]")
    budget = page.locator("[aria-labelledby=hh-bench-h]")
    budget.locator("select").select_option("single")
    assert "$40,400" in budget.inner_text()
    verify()

    visit("find-my-city", "#matches strong[role=status]")
    status = page.locator("#matches strong[role=status]")
    expect(status).to_have_text("36 ranked · 107 unranked")
    page.get_by_role("radio", name="My budget").press("ArrowRight")
    expect(status).to_have_text("143 ranked · 0 unranked")
    page.get_by_label("Adults with a primary care provider").select_option("80")
    expect(status).to_contain_text("84 ranked")
    page.get_by_label("Policing CMA Crime Severity Index").check()
    expect(status).to_contain_text("13 ranked")
    page.get_by_role("button", name="Clear area filters").click()
    page.get_by_role("combobox", name="Province or territory").select_option("YT")
    page.get_by_label("Adults with a primary care provider").select_option("60")
    expect(status).to_have_text("0 ranked · 143 unranked")
    page.get_by_role("button", name="Clear area filters").click()
    page.get_by_label("Campus with a PGWP").check()
    expect(status).to_contain_text("112 ranked")
    profession = page.locator(".finder-form [role=combobox]").first
    profession.fill("31301")
    profession.press("Enter")
    page.get_by_text("Licensing in ", exact=False).first.wait_for()
    verify()
    page.locator('a[href*="/compare?"]').filter(has_text="Compare top").click()
    page.wait_for_url("**/compare?**")
    assert "31301" in page.url and "income=" not in page.url
    page.locator("tbody select").first.wait_for()
    verify()

    page.go_back()
    expect(page.get_by_label("Campus with a PGWP")).to_be_checked()
    expect(status).to_contain_text("112 ranked")
    assert "income=" not in page.url and "savings=" not in page.url
    visit("?metric=jvws_vacancy_rate&place=red-deer", '[data-id="red-deer"][aria-label*="3.6"]')
    visit("jobs/occupation/21232?place=calgary", ".occ-outlook__groups")
    outlook = page.locator(".occ-outlook__all")
    expect(outlook.locator(".occ-chip")).to_have_count(143)
    regions = outlook.locator("section").first
    expect(regions.locator("h3")).to_have_text("Economic regions")
    island = regions.locator(".occ-outlook__groups > div").filter(has_text="Vancouver Island and Coast")
    expect(island.locator(".occ-chip")).to_contain_text(["Tofino", "Ucluelet"])
    expect(outlook.locator("section").nth(1).locator("h3")).to_have_text("Province-wide ratings only")
    if width >= 768:
        controls = page.locator(".occ__controls")
        assert controls.locator("select").bounding_box()["y"] == controls.locator("input").bounding_box()["y"]
    visit("jobs/occupation/31301?place=red-deer#vacancies", "#vacancies .occ-vac")
    assert "Red Deer" in page.locator("#vacancies").inner_text()
    visit("jobs/occupation/31301?place=banff#vacancies", "#vacancies")
    page.get_by_text("This snapshot has no separate vacancy estimate", exact=False).first.wait_for()
    visit("?metric=noc_outlook&noc=53120&place=red-deer", ".legend")
    show_controls = page.locator(".xp__filters-btn")
    if show_controls.is_visible() and show_controls.get_attribute("aria-expanded") == "false":
        show_controls.press("Enter")
    page.get_by_text("without a verified rating in this snapshot", exact=False).first.wait_for()
    verify()
    assert 'unrated (“Undetermined”)' not in page.locator("main").inner_text()
    visit("jobs", ".jobs__provenance")
    visit("jobs/occupation/31301?place=toronto#licensing", "#licensing .lic-chip")
    page.locator("#study-routes").scroll_into_view_if_needed()
    page.get_by_text("Leading four-digit fields", exact=False).first.wait_for()
    assert "PGWP" in page.locator("#study-routes").inner_text()
    verify()
    visit("study")
    visit("study/schools?pgwp=1&place=nanaimo", ".study-results")
    assert "Nanaimo" in page.locator("main").inner_text()
    visit("immigration/study?place=toronto", ".study-results")
    visit("study/fields?noc=31301", "#fields-table")
    visit("study/students?place=nanaimo", "main figure svg, main .chart svg, main svg[role=img]")
    visit("immigration/programs", "main h1")
    visit("study/allocations", "#cap-focus")
    page.get_by_role("combobox", name="Province or territory").select_option("NL")
    page.get_by_role("combobox", name="Cap year").select_option("2024")
    expect(page.locator("#cap-focus")).to_have_text("Newfoundland and Labrador · 2024")
    verify()
    visit("insights", 'a[href$="/insights/income-after-housing"]')
    for story in ("income-after-housing", "international-student-cap"):
        visit("insights/" + story, "#charts svg")
        assert page.locator("#charts svg path[d], #charts svg rect").count() > 1
    visit("sources#ircc-allocations-2027", "#ircc-allocations-2027")
    page.locator("#ircc-allocations-2027:focus").wait_for()
    assert page.locator("article.src").count() > 365
    page.locator("summary").filter(has_text="Additional publisher checks").press("Enter")
    assert "Study permit allocations and outcomes" in page.locator("#freshness").inner_text()
    verify()

    dist = Path("dist")
    parsed = urlsplit(base)
    for href in links:
        url = urlsplit(href)
        if url.netloc != parsed.netloc or not url.path.startswith(parsed.path + "/"):
            continue
        key = unquote(url.path[len(parsed.path) + 1:]).rstrip("/")
        if key and dist.exists() and not ((dist / (key + ".html")).is_file() or (dist / key).is_file()):
            errors.append((width, "Missing route", href))
    print(f"{width}px · {len(visited)} direct routes, {len(links)} distinct links, {len(errors)} cumulative errors", flush=True)
    page.close()


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("base", help="Application origin and path, including a project site prefix if needed")
    parser.add_argument("--widths", type=int, nargs="+", default=[320, 390, 768, 1440])
    parser.add_argument("--chromium", default=os.environ.get("CHROMIUM_PATH"))
    args = parser.parse_args()
    issues = []
    with sync_playwright() as pw:
        chromium = pw.chromium.launch(executable_path=args.chromium)
        try:
            for width in args.widths:
                run(chromium, args.base.rstrip("/"), width, issues)
        finally:
            chromium.close()
            for issue in issues[:20]:
                print(issue)
    assert not issues, len(issues)
