"""Exercise the October 2026 rental release on a production build or GitHub Pages."""
import argparse
import shutil
from urllib.parse import parse_qs, urlsplit

from playwright.sync_api import expect, sync_playwright


def check(browser, base, width):
    page = browser.new_page(viewport={"width": width, "height": 860}, reduced_motion="reduce")
    page.set_default_timeout(15000)
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.on("console", lambda msg: errors.append(msg.text) if msg.type == "error" else None)
    page.on("response", lambda r: errors.append((r.url, r.status)) if r.status >= 400 else None)
    page.on("requestfailed", lambda r: errors.append((r.url, r.failure)) if "ERR_ABORTED" not in (r.failure or "") else None)

    def visit(path):
        response = page.goto(base + "/" + path, wait_until="domcontentloaded")
        assert response.ok, (page.url, response.status)
        page.locator("main h1").first.wait_for()

    def verify():
        page.evaluate("document.fonts.ready")
        assert not errors, errors
        assert not {"income", "savings", "rent", "hh"}.intersection(parse_qs(urlsplit(page.url).query))
        overflow = page.evaluate("""() => Array.from(document.querySelectorAll(
            'html, .rent-basis, .rent-basis button, .rent-line, .finder-result, .cmp-scenario'
          )).filter(e => e.scrollWidth > e.clientWidth + 1).map(e => e.className || e.tagName)""")
        assert not overflow, (page.url, width, overflow)

    choices = page.get_by_role("radiogroup", name="Rent used in budget")
    survey = choices.get_by_role("radio", name="CMHC survey")
    listings = choices.get_by_role("radio", name="Listings")
    status = page.locator("#matches strong[role=status]")
    unit = page.get_by_label("Rental type")
    rent = page.locator(".rent-line input")
    visit("find-my-city")
    expect(status).to_have_text("36 ranked · 107 unranked")
    listings.press("ArrowRight")
    expect(survey).to_be_focused()
    expect(survey).to_be_checked()
    expect(status).to_have_text("95 ranked · 48 unranked")
    expect(page.locator(".finder-result").first).to_contain_text("CMHC average rent")
    for name, n in [("Studio", 82), ("2 bedroom", 95), ("3 bedroom+", 83), ("Room", 0), ("1 bedroom", 95)]:
        unit.select_option(name)
        expect(status).to_have_text(f"{n} ranked · {143 - n} unranked")
        if name == "Room":
            expect(page.locator(".rent-basis")).to_contain_text("does not report rooms")
        verify()
    page.get_by_label("Monthly household take-home pay").fill("4321")
    page.get_by_role("link", name="Compare top 3").click()
    expect(survey).to_be_checked()
    expect(page.locator(".cmp-scenario")).to_contain_text("$4,321")
    assert "4321" not in page.url
    verify()
    page.go_back()
    expect(status).to_have_text("95 ranked · 48 unranked")
    page.get_by_role("radio", name="Census", exact=True).click()
    expect(status).to_have_text("143 ranked · 0 unranked")
    expect(choices).to_have_count(0)

    visit("compare?compare=brandon,nanaimo,terrace&unit=1br&rentBasis=cmhc")
    spending = page.locator("tr").filter(has_text="Monthly spending").first
    expect(spending).to_contain_text("CMHC average rent $860")
    expect(spending).to_contain_text("Whole Nanaimo CMA")
    expect(spending).to_contain_text("Suppressed")
    listings.click()
    expect(spending).to_contain_text("Asking rent $1,740")
    expect(spending).not_to_contain_text("$860")
    survey.click()
    expect(spending).to_contain_text("Brandon CA")
    verify()
    page.get_by_role("link", name="Edit on Budget").click()
    expect(rent).to_have_value("860")
    expect(page.locator(".bres__num").first).to_contain_text("$2,432.50")
    expect(page.locator(".rent-line")).to_contain_text("Brandon CA")
    rent.fill("1234")
    rent.press("Tab")
    page.get_by_role("button", name="Share these numbers").click()
    share = page.locator("#share-url")
    data = parse_qs(urlsplit(share.input_value()).query)
    assert data["rent"] == ["1234"] and data["rentBasis"] == ["cmhc"]
    listings.click()
    expect(rent).to_have_value("")
    assert "rent" not in parse_qs(urlsplit(share.input_value()).query)
    verify()
    survey.click()
    expect(rent).to_have_value("1,234")
    page.get_by_role("button", name="Reset to sourced rent").click()
    expect(rent).to_have_value("860")
    page.reload()
    expect(survey).to_be_checked()
    expect(rent).to_have_value("860")

    visit("place/nanaimo")
    page.locator('#rents a[href*="rentBasis=cmhc"]').click()
    expect(rent).to_have_value("1,563")
    expect(page.locator("#hh-bench-h").locator("..").locator("..")).to_contain_text("CMHC average rent")
    page.get_by_role("button", name="Switch to listings").click()
    expect(rent).to_have_value("1,740")
    expect(listings).to_be_checked()
    verify()
    visit("budget?place=terrace&unit=1br&rentBasis=cmhc")
    expect(page.locator(".rent-line")).to_contain_text("Suppressed")
    expect(rent).to_have_value("")
    verify()
    visit("budget?place=baie-comeau&unit=studio&rentBasis=cmhc")
    expect(rent).to_have_value("600")
    expect(page.locator(".rent-line .badge--caution")).to_be_visible()
    verify()
    visit("place/brandon")
    page.get_by_role("link", name="Try the CMHC survey average").click()
    expect(rent).to_have_value("860")
    verify()
    page.close()
    print(f"{width}px · rental budgets, geography, private overrides, keyboard and navigation passed", flush=True)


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
