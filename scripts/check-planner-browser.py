"""Follow one household through the static application without sharing private data."""
import argparse
import io
import re
import shutil
from pathlib import Path
from urllib.parse import parse_qs, urlsplit

from playwright.sync_api import expect, sync_playwright
from pypdf import PdfReader


def check(browser, base, width, output):
    page = browser.new_page(viewport={"width": width, "height": 900}, reduced_motion="reduce")
    page.set_default_timeout(15000)
    errors = []

    def verify_link(url):
        params = parse_qs(urlsplit(url).query)
        if any(k in {"income", "savings", "rent", "hh", "clb", "age"} or
               k.startswith(("fy_", "m_", "o_", "u_", "st_")) for k in params) or any(
                value in url for value in ("25000", "82000", "45000", "326.25")):
            errors.append(("private input in URL", url))

    page.on("pageerror", lambda error: errors.append(str(error)))
    page.on("console", lambda message: errors.append(message.text) if message.type == "error" else None)
    page.on("request", lambda req: verify_link(req.url) if req.is_navigation_request() else None)
    page.on("response", lambda r: errors.append((r.status, r.url)) if r.status >= 400 else None)

    def verify():
        page.evaluate("document.fonts.ready")
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth + 1"), (width, page.url)
        verify_link(page.url)
        for url in page.locator("a[href]").evaluate_all("els => els.map(e => e.href)"):
            if url.startswith(base):
                verify_link(url)
        assert not errors, errors

    def visit(path):
        response = page.goto(f"{base}/{path}", wait_until="domcontentloaded")
        assert response.ok, (page.url, response.status)
        page.locator("main h1").first.wait_for()

    def button(name):
        return page.get_by_role("button", name=name, exact=True)

    visit("family?place=calgary")
    page.get_by_role("combobox", name="Adults", exact=True).select_option("2")
    page.get_by_role("combobox", name="Children", exact=True).select_option("1")
    page.get_by_label("Use my own monthly child care total").check()
    page.get_by_label("Child care for all children").fill("326.25")
    button("Apply to Budget").click()
    page.get_by_role("link", name="Review budget").click()
    page.get_by_label("Savings on arrival").fill("25000")
    page.get_by_label("Travel and moving").fill("2100")
    page.get_by_label("Reserve the local maximum").check()
    verify()

    visit("jobs/careers")
    button("Try an IT project manager and an early childhood educator").click()
    year = "2027" if width >= 768 else "2026"
    if year == "2027":
        page.get_by_role("button", name=re.compile("in household.*payroll")).click()
        page.get_by_role("combobox", name="Tax year").select_option(year)
    page.get_by_role("radio", name="Offers", exact=True).click()
    for offer, city in (("A", "calgary"), ("B", "toronto")):
        page.get_by_label("Offer " + offer + " · City").select_option(city)
        page.get_by_label("Offer " + offer + " · Annual salary").fill("82000")
        page.get_by_label("Offer " + offer + " · Partner’s annual salary").fill("45000")
    offers = page.locator(".careers__offer .careers__figures")
    expect(offers).to_have_count(2)
    ab, on = (row.locator("dd").all_text_contents() for row in offers.all())
    assert ab[0] != on[0] and "$" in ab[0] and "$" in on[0]
    button("Use Offer A").click()
    page.get_by_role("link", name="Review first year").click()
    page.get_by_label("First paid month · Person 1").select_option("2")
    page.get_by_label("First paid month · Person 2").select_option("4")
    page.get_by_role("heading", name=re.compile("Your first 12 months")).wait_for()
    cash = page.locator(".cashflow__summary strong").all_text_contents()
    assert len(cash) == 3 and all("$" in v for v in cash)
    expect(page.locator(".payroll")).to_contain_text(ab[0])
    expect(page.locator(".cashflow tbody tr")).to_have_count(12)
    stored = page.evaluate("JSON.parse(localStorage.getItem('nw:budget:v1'))")
    assert [stored[key] for key in ["household", "childCount", "noc", "secondNoc", "savings"]] == [3, 1, "21222", "42202", 25000]
    assert stored["user"]["childcare"] == 326.25
    assert stored["taxYear"] == int(year)
    verify()

    visit("compare?compare=calgary,toronto")
    for label, values in (("Monthly take-home pay", (ab[0], on[0])), ("Monthly spending", (ab[1], on[1])),
                          ("Monthly balance", (ab[2], on[2])),
                          ("Savings needed on arrival", [cash[0]]), ("Savings after 12 months", [cash[2]])):
        row = page.locator("tr").filter(has=page.get_by_text(label, exact=True))
        for index, value in enumerate(values):
            expect(row.locator("td").nth(index)).to_contain_text(value)
    verify()

    visit("find-my-city?region=AB")
    result = page.locator(".finder-result").filter(has_text="Calgary, AB")
    for item in (*ab, cash[0], cash[2], "NOC 21222", "NOC 42202"):
        expect(result).to_contain_text(item)
    verify()

    visit("immigration/explorer")
    for name, value in (("Age", "32"), ("Assessed education", "bachelors"), ("English · CLB", "8"),
                        ("French · NCLC", "0"), ("Skilled work in Canada", "0"), ("Skilled work abroad", "3"),
                        ("Accompanying spouse", "yes"), ("Family members for settlement funds", "3")):
        page.get_by_role("combobox", name=re.compile("^" + name)).first.select_option(value)
    offer = page.get_by_label("Job offer", exact=True)
    offer.select_option("rcip")
    offer_certificate = page.get_by_label("Unexpired pilot recommendation")
    offer_certificate.select_option("yes")
    offer.select_option("rural-program")
    expect(page.get_by_label("Valid recommendation certificate")).to_have_value("")
    offer.select_option("")
    funds = page.get_by_label("Program for proof of funds")
    funds.select_option("rural-program")
    expect(page.locator("#funds")).to_contain_text("$16,080")
    expect(page.locator("#funds").get_by_text("IRCC table")).to_have_attribute("href", re.compile("rural-immigration-program/eligibility/proof-funds"))
    page.get_by_label("Program and area").select_option("rcip-steinbach")
    expect(page.locator("#employers")).to_contain_text("49 matching listings")
    funds.select_option("express-entry-fswp")
    button("Select this program for my plan").click()
    button("Save for My Canada Plan").click()
    expect(page.locator("#save-profile")).to_contain_text("Saved in this browser")
    verify()
    visit("immigration/programs?program=express-entry-fswp")
    page.locator(".prog").first.get_by_role("button", name=re.compile("^Save to plan")).click()
    visit("jobs?area=calgary&q=Early+Childhood")
    page.locator(".jobs__summary h2").wait_for()
    jobs = page.locator(".jobs__row")
    if not jobs.count():
        button("Clear filters").click()
    pick = jobs.first
    pick.get_by_role("button", name=re.compile("^Save to plan")).click()
    expect(pick).to_contain_text("Remove from plan")
    verify()

    visit("plan")
    destination = page.get_by_role("combobox", name="Destination", exact=True)
    name = page.get_by_label("Plan name", exact=True)
    report = page.locator(".plan-report")
    amounts = report.locator(".plan-numbers dd")
    rows = page.locator(".plan-saved-row")
    checklist = report.locator(".plan-checklist input[type=checkbox]")
    expect(destination).to_have_value("calgary")
    expect(amounts).to_have_text([*ab, cash[2]])
    expect(report.locator('a[href*="/jobs?job="]')).not_to_have_count(0)
    expect(report.locator('li a[href*="/immigration/programs?program="]')).to_have_count(1)
    name.fill("Calgary family")
    page.get_by_label("Target arrival date").fill(year + "-05-01")
    page.get_by_label("New task").fill("Book a school visit")
    page.get_by_label("Due date (optional)").fill(year + "-05-05")
    button("Add task").click()
    button("Save new plan").click()
    checklist.first.check()
    expect(page.locator(".plan-progress")).to_contain_text("1 of ")
    destination.select_option("toronto")
    name.fill("Toronto alternative")
    expect(amounts).to_have_text([*on, re.compile(r"\$")])
    button("Save new plan").click()
    expect(rows).to_have_count(2)
    checklist.first.uncheck()
    comparison = page.get_by_role("region", name="Compare saved plans")
    for value in (*ab, *on, *cash):
        expect(comparison).to_contain_text(value)
    verify()
    page.reload()
    expect(rows).to_have_count(2)
    expect(checklist.first).not_to_be_checked()
    button("Load Calgary family").click()
    expect(checklist.first).to_be_checked()
    expect(page.get_by_label("Due date · Book a school visit")).to_have_value(year + "-05-05")
    expect(destination).to_have_value("calgary")
    expect(amounts).to_have_text([*ab, cash[2]])
    for value in ("CLB 8", "NOC 21222", "NOC 42202", "Proof of funds for 3", "Book a school visit", *cash):
        expect(report).to_contain_text(value)
    expect(report.get_by_role("status")).to_have_count(0)
    expect(report.get_by_role("alert")).to_have_count(0)
    verify()

    page.evaluate("window.print = () => { window.printRequested = true }")
    button("Print / Save PDF").click()
    assert page.evaluate("window.printRequested")
    pdf = page.pdf(format="A4", print_background=True)
    if output:
        output.write_bytes(pdf)
    pages = PdfReader(io.BytesIO(pdf)).pages
    extracted = "".join("".join(p.extract_text().split()) for p in pages)
    for value in (*ab, *cash, "$25,000.00", "$82,000.00", "$45,000.00", "Calgary family",
                  "CLB 8", "Proof of funds for 3", "$23,360", "Book a school visit",
                  "NOC 21222", "NOC 42202", year + " payroll estimates"):
        assert "".join(value.split()) in extracted, ("missing from PDF", value)
    assert "Torontoalternative" not in extracted and on[0] not in extracted, "Second plan in PDF"
    for count, label in enumerate(("Toronto alternative", "Calgary family")):
        button("Delete " + label).click()
        button("Confirm deletion").click()
        expect(rows).to_have_count(1 - count)
    page.reload()
    expect(name).to_be_visible()
    expect(rows).to_have_count(0)
    assert not page.evaluate("JSON.parse(localStorage.getItem('nw:plans:v1')).saved")
    verify()

    # A locally created share only includes the displayed cities and active costs.
    # Removing the share must leave a different home city and inactive costs intact.
    stored.update(placeId="montreal", unit="2 bedroom", student=False,
                  rent={"key": "montreal|2 bedroom", "value": 1234.56})
    stored["study"]["books"] = 800
    page.evaluate("s => localStorage.setItem('nw:budget:v1', JSON.stringify(s))", stored)
    visit("compare?compare=calgary,toronto")
    share = page.locator(".cmp-share input")
    share.click()
    expect(share).to_be_checked()
    public = parse_qs(urlsplit(page.url).query)
    assert public["fy_gross"] == ["82000,45000"] and "rent" not in public and "st_books" not in public
    share.click()
    expect(share).not_to_be_checked()
    assert page.evaluate("JSON.parse(localStorage.getItem('nw:budget:v1'))") == stored
    verify()
    stored.update(household=6, childCount=0, earners=[stored["earners"][0]] * 6)
    page.evaluate("s => localStorage.setItem('nw:budget:v1', JSON.stringify(s))", stored)
    visit("family")
    expect(page.locator("#care")).to_contain_text("All 6 household members")
    expect(button("Apply to Budget")).to_be_disabled()
    verify()
    print(f"{width}px · {year} · AB {ab}, ON {on}, year one {cash}, {len(pages)} PDF pages", flush=True)
    page.close()


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("base")
    parser.add_argument("--pdf", type=Path, help="Save the last test report for visual inspection")
    parser.add_argument("--widths", nargs="+", type=int, default=[320, 390, 768, 1440])
    args = parser.parse_args()
    with sync_playwright() as pw:
        chromium = pw.chromium.launch(executable_path=shutil.which("google-chrome") or shutil.which("chromium"))
        try:
            for size in args.widths:
                check(chromium, args.base.rstrip("/"), size, args.pdf if size == args.widths[-1] else None)
        finally:
            chromium.close()
