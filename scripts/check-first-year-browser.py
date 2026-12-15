"""Check first-year inputs, sharing, source switches and cash flow on a static deployment."""
import argparse
import shutil
from urllib.parse import parse_qs, urlsplit

from playwright.sync_api import expect, sync_playwright


def check(browser, base, width):
    page = browser.new_page(viewport={"width": width, "height": 920}, reduced_motion="reduce")
    page.set_default_timeout(12000)
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.on("console", lambda msg: errors.append(msg.text) if msg.type == "error" else None)

    def visit(place):
        assert page.goto(base + "/budget?place=" + place, wait_until="domcontentloaded").ok
        expect(page.locator("#cashflow-title")).to_be_visible()

    def verify():
        page.evaluate("document.fonts.ready")
        query = parse_qs(urlsplit(page.url).query)
        assert not any(k.startswith(("fy_", "u_", "m_", "o_")) or k in {"income", "savings", "rent", "hh"} for k in query)
        assert not errors, errors
        overflow = page.evaluate("""() => Array.from(document.querySelectorAll(
          'html, .budget__layout, .budget__year, .cashflow, .payroll, .budget__sub, .budget__lines, .budget__res'
        )).filter(e => e.scrollWidth > e.clientWidth + 1).map(e => e.className || e.tagName)""")
        assert not overflow, (width, overflow)

    visit("calgary")
    page.get_by_role("radiogroup", name="People in your household").get_by_role("radio", name="3").click()
    page.get_by_role("radio", name="Annual salaries").click()
    page.get_by_label("Annual gross salary · Person 1").fill("90000")
    page.get_by_label("First paid month · Person 1").select_option("2")
    page.get_by_role("button", name="Add an earner").click()
    page.get_by_label("Annual gross salary · Person 2").fill("45000")
    page.get_by_label("First paid month · Person 2").select_option("4")
    page.get_by_label("Savings on arrival").fill("25000")
    page.get_by_label("Travel and moving").fill("2000")
    page.get_by_label("Reserve the local maximum").check()
    page.get_by_label("Rent change").select_option("10")
    page.get_by_label("Gross salary change").select_option("-5")
    rows = page.locator(".cashflow tbody tr")
    expect(rows).to_have_count(12)
    incomes = rows.locator("td:nth-child(2)").all_text_contents()
    assert incomes[0] == "$0.00" and incomes[1] == incomes[2] and incomes[2] != incomes[3] and incomes[6] != incomes[5]
    expect(page.locator(".cashflow__summary strong").last).to_have_text(rows.last.locator("td").last.inner_text())
    expect(page.locator(".payroll")).to_contain_text("in Alberta")
    page.get_by_role("button", name="Check transit, power and phone prices").click()
    page.get_by_role("button", name="Use one fare plan").click()
    expect(page.get_by_label("Public transit and other fares")).to_have_value("126")
    expect(rows).to_have_count(0)
    page.get_by_role("button", name="Estimate fuel, parking and maintenance").click()
    for field, value in [("Kilometres per month", "1000"), ("Litres per 100 km", "8"), ("Fuel price per litre", "1.50"),
                         ("Parking and maintenance per month", "50"), ("Car loan or lease", "0"), ("Car insurance", "100")]:
        page.get_by_label(field, exact=True).fill(value)
    page.get_by_role("button", name="Use $170.00 for driving").click()
    expect(rows).to_have_count(12)
    verify()

    page.get_by_role("button", name="Share these numbers").click()
    shared = page.locator("#share-url").input_value()
    assert parse_qs(urlsplit(shared).query)["fy_gross"] == ["90000,45000"]
    visit("toronto")
    expect(page.locator(".payroll")).to_contain_text("in Ontario")
    expect(rows).to_have_count(12)
    assert incomes[3] != rows.nth(3).locator("td").first.inner_text()
    page.goto(shared)
    expect(page.locator(".budget__notice").first).to_contain_text("shared link")
    expect(rows).to_have_count(12)
    assert incomes == rows.locator("td:nth-child(2)").all_text_contents()
    page.locator(".cashflow__alternatives button").last.click()
    expect(page.get_by_label("First paid month · Person 1")).to_have_value("7")
    expect(page.get_by_label("First paid month · Person 2")).to_have_value("7")
    page.reload()
    expect(page.get_by_label("First paid month · Person 2")).to_have_value("7")
    verify()

    visit("toronto")
    page.get_by_role("button", name="Use $1,956 as my rent").click()
    expect(page.locator(".rent-line input")).to_have_value("1,956")
    page.get_by_role("radio", name="CMHC survey").click()
    expect(page.locator(".rent-line input")).to_have_value("1,748")
    page.get_by_role("radio", name="Listings").click()
    expect(page.locator(".rent-line input")).to_have_value("1,956")
    verify()
    visit("whitehorse")
    page.get_by_role("button", name="Use $1,332 as my rent").click()
    expect(rows).to_have_count(12)
    verify()
    page.get_by_role("button", name="Clear all numbers").click()
    expect(page.get_by_role("radio", name="Monthly net pay")).to_be_checked()
    expect(page.get_by_label("Savings on arrival")).to_have_value("")
    expect(rows).to_have_count(0)
    verify()
    page.close()
    print(f"{width}px · first-year budget, city payroll, privacy, reset and manual assumptions passed", flush=True)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("base")
    parser.add_argument("--widths", type=int, nargs="+", default=[320, 390, 768, 1440])
    args = parser.parse_args()
    with sync_playwright() as pw:
        chromium = pw.chromium.launch(executable_path=shutil.which("chromium"))
        try:
            for viewport in args.widths:
                check(chromium, args.base.rstrip("/"), viewport)
        finally:
            chromium.close()
