from fixtures import visit,navigate
import os
from playwright.sync_api import sync_playwright
with sync_playwright() as p:
    b=p.chromium.launch(executable_path=os.getenv("CHROME_PATH"))
    errors=[]
    for role in ["","student","lecturer","admin"]:
        page=b.new_page(viewport={"width":360,"height":830},service_workers="block")
        page.on("pageerror",lambda e:errors.append(str(e)))
        page.set_default_timeout(4000)
        page.route("**/api",lambda r:r.fulfill(json={"setupAvailable":True}) if r.request.method=="GET" else r.fulfill(status=401,json={"error":"Sign in required"}))
        visit(page,role)
        page.wait_for_selector("nav" if role else "#login",state="attached")
        for lang in ["zu","xh","st","af","en"]:
            page.select_option("#locale",lang)
            assert page.locator("html").get_attribute("lang")==lang+"-ZA"
            if not role:
                assert (page.locator(".login h2").first.inner_text()=="Sign in")==(lang=="en")
                assert not page.locator("#ssoGate").count()
            tabs=page.locator("nav button").evaluate_all("es=>es.map(e=>e.dataset.id)")
            for tab in tabs or ["login"]:
                if role:
                    navigate(page,page.locator('nav [data-id="'+tab+'"]').get_attribute('aria-label'))
                    if tab=="Attendance" and role!="student":
                        assert page.locator("select[name=kind] option").first.get_attribute("value")=="Lecture"
                if page.evaluate('document.body.scrollWidth > innerWidth+1'):
                    errors.append((role,lang,tab,page.evaluate("document.body.scrollWidth")))
        print(role or "login","checked",flush=True)
        page.close()
    assert not errors,errors
