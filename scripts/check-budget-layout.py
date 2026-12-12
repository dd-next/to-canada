"""Run after npm run dev, python3 -m pip install playwright and playwright install chromium.

Usage: python3 scripts/check-budget-layout.py [http://localhost:5173]
"""
import shutil
import sys

from playwright.sync_api import expect, sync_playwright


def check_layout(page):
    page.evaluate("document.fonts.ready")
    overflow = page.locator(
        ".budget, .budget__layout, .budget .panel, .budget__fields, "
        ".budget .seg, .budget .seg__opt, .bres__breakdown, .budget__res"
    ).evaluate_all("""nodes => nodes
        .filter(node => node.scrollWidth > node.clientWidth + 1)
        .map(node => [node.className, node.clientWidth, node.scrollWidth])""")
    assert not overflow, (page.viewport_size, overflow)


def check_budget(page, base_url):
    page.goto(base_url.rstrip("/") + "/budget?place=toronto")
    expect(page.get_by_role("combobox", name="Place you are moving to")).to_have_value("Toronto")
    expect(page.locator(".bbar__table")).to_be_visible()
    check_layout(page)

    group = page.get_by_role("radiogroup", name="Transportation costs")
    group.get_by_role("radio", name="Transport total").press("ArrowRight")
    split = group.get_by_role("radio", name="Transit and car")
    expect(split).to_be_focused()
    expect(split).to_be_checked()
    expect(page.get_by_role("columnheader", name="Share of known subtotal")).to_be_visible()
    check_layout(page)

    # The first action comes after the figures. Shift+Tab should reach the
    # scrollable region itself so readers can review results before sharing.
    results = page.get_by_role("region", name="Results", exact=True)
    results.locator(".share button").first.press("Shift+Tab")
    expect(results).to_be_focused()
    if page.viewport_size["width"] >= 900:
        results.evaluate("node => node.scrollTop = 0")
        results.press("PageDown")
        page.wait_for_function("document.activeElement.scrollTop > 0")


if __name__ == "__main__":
    url = sys.argv[1] if len(sys.argv) > 1 else "http://localhost:5173"
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(executable_path=shutil.which("chromium"))
        for width, height in [(320, 568), (390, 844), (900, 768), (1440, 900)]:
            page = browser.new_page(viewport={"width": width, "height": height})
            page.set_default_timeout(8000)
            check_budget(page, url)
            page.close()
            print(f"Budget layout and keyboard navigation passed at {width}x{height}")
        browser.close()
