"""Smoke tests against the static production output with no real credentials."""
import os
from playwright.sync_api import sync_playwright
from fixtures import visit,navigate
with sync_playwright() as p:
    browser=p.chromium.launch(executable_path=os.getenv("CHROME_PATH"))
    origin='http://localhost:8050'
    page=browser.new_page(viewport={'width':390,'height':850},service_workers='block')
    errors=[]
    page.on('pageerror',lambda e:errors.append(str(e)))
    page.route('**/api',lambda r:r.fulfill(json={'setupAvailable':True}) if r.request.method=='GET' else r.fulfill(status=401,json={'error':'Sign in required'}))
    page.set_default_timeout(4000)
    for asset in ('practice.js','practice.svg'):
        assert page.request.get(origin+'/'+asset).status==404
    for role in ['student','admin','lecturer']:
        page.goto(origin+'/?demo='+role)
        assert page.locator('.intro').is_visible()
        assert not page.locator('[href*="demo="], .dashboard, .preview').count()
    for language in ['zu','xh','st','af','en']:
        page.select_option('#locale',language)
        assert page.evaluate("document.body.scrollWidth<=innerWidth")
    page.locator('.intro .cta').click()
    page.wait_for_selector('#login')
    assert not page.locator('[name=setup_code], .preview').count()
    page.goto(origin+'/portal.html?demo=admin')
    page.wait_for_selector('#login')
    assert not page.locator('.dashboard').count()
    page.goto(origin+'/setup.html')
    page.locator('[name=setup_code]').wait_for(state='attached')
    page.close()
    page=browser.new_page(viewport={'width':1280,'height':850},service_workers='block')
    page.on('pageerror',lambda e:errors.append(str(e)))
    page.set_default_timeout(4000)
    visit(page,'admin')
    page.locator('#fold').click()
    assert page.locator('body.fold').count()
    page.locator('#fold').click()
    page.locator('.bell').click()
    page.locator('.noteRow').first.click()
    page.wait_for_selector('.letter')
    navigate(page,'Overview')
    page.locator('.periods button').first.click()
    assert page.locator('.trend g').count()==3
    navigate(page,'Reports')
    page.locator('.tableTools [type=search]').first.fill('CSC201')
    assert page.locator('.dataView tbody tr').count()==1
    page.locator('.dataView tbody input').first.check()
    page.locator('.dataView th button').first.click()
    page.locator('.tableTools summary').click()
    page.locator('.tableTools input[type=checkbox]').last.uncheck()
    assert not errors,errors
    print("Public routes, mobile languages, private setup separation, notification drawer, graph, table controls passed")
