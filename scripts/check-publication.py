"""Smoke-test a published release, including Pages deep links, on a clean browser profile."""
import argparse
import re
import time
from urllib.parse import unquote

from playwright.sync_api import Error, expect, sync_playwright


def wait_for_revision(context, base, revision):
    # A successful deployment can precede propagation to the CDN.
    for attempt in range(24):
        try:
            response = context.request.get(f"{base}/revision.txt?check={revision}-{attempt}", timeout=10000)
            if response.ok and response.text().strip() == revision:
                print(f"Published revision {revision}", flush=True)
                return
        except Error:
            pass
        time.sleep(5)
    raise RuntimeError(f"The site did not report the deployed revision {revision}")


def smoke(context, base):
    page = context.new_page()
    problems = []
    page.on("pageerror", lambda error: problems.append(str(error)))
    page.on("response", lambda r: problems.append(f"HTTP {r.status} {r.url}") if r.status >= 400 else None)
    page.on("request", lambda r: problems.append("Savings appeared in a URL")
            if re.search(r"(?:[?&]savings=|25789\.43)", unquote(r.url)) else None)

    def visit(route):
        response = page.goto(f"{base}/{route}", wait_until="domcontentloaded")
        assert response and response.ok, f"Cannot open {route}"
        heading = page.locator("main h1").first
        expect(heading).to_be_visible(timeout=25000)
        page.wait_for_load_state("networkidle")
        assert not page.locator(".notfound, .app-status[role=alert]").count(), route
        assert "savings=" not in page.url and "25789.43" not in page.url, route
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth + 1"), f"Overflow on {route}"
        assert not problems, problems
        print(page.viewport_size["width"], route, heading.inner_text(), flush=True)

    visit("budget?place=calgary")
    savings = page.get_by_label(re.compile("^Savings on arrival", re.I)).first
    savings.fill("25789.43")
    savings.press("Tab")
    assert "25789" not in page.url
    # Use ordinary navigation with an active scenario, including the mobile menu.
    if page.locator(".topbar__menu-btn").is_visible():
        page.locator(".topbar__menu-btn").click()
    page.locator('nav a[href*="/compare"]:visible').first.click()
    expect(page.locator("main h1").first).to_be_visible()
    assert "/compare" in page.url and "savings=" not in page.url and "25789" not in page.url
    visit("budget")
    assert savings.input_value().replace(",", "") == "25789.43", "Saved budget was lost"
    visit("plan")
    expect(page.locator("main h1").first).to_contain_text(re.compile("My Canada Plan", re.I))
    for route in ("find-my-city", "family", "jobs/careers", "immigration/explorer", "immigration/updates"):
        visit(route)
    page.get_by_role("button", name=re.compile("Program page checks")).click()
    expect(page.locator(".program-checks li").first).to_be_visible()
    visit("sources")
    page.get_by_role("button", name=re.compile("Indicator history")).click()
    expect(page.locator("#indicator-history li").first).to_be_visible()
    search = page.get_by_role("searchbox", name="Find a source")
    search.fill("statcan-18-10-0004-01")
    expect(page.locator("article.src")).to_have_count(1)
    assert not problems, problems


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("site")
    parser.add_argument("--revision", help="Wait for this commit to be visible on the site")
    parser.add_argument("--browser", help="Use an existing Chromium or Chrome executable")
    args = parser.parse_args()
    base = args.site.rstrip("/")
    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=args.browser)
        for width in (390, 1440):
            context = browser.new_context(viewport={"width": width, "height": 850}, locale="en-CA")
            if width == 390 and args.revision:
                wait_for_revision(context, base, args.revision)
            smoke(context, base)
            context.close()
        browser.close()
