from fixtures import visit,navigate
import os
from playwright.sync_api import sync_playwright
labels={
 "en":("Sign in","Show password","Hide password"),
 "xh":("Ngena kwi-EdUTEND","Bonisa igama lokugqitha","Fihla igama lokugqitha"),
 "zu":("Ngena ku-EdUTEND","Bonisa iphasiwedi","Fihla iphasiwedi"),
 "st":("Kena ho EdUTEND","Bontša phasewete","Pata phasewete"),
 "af":("Meld aan","Wys wagwoord","Verberg wagwoord"),
}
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
            if role:
                page.select_option("#locale",lang)
            else:
                page.goto("http://localhost:8050/")
                page.select_option("#locale",lang)
                assert page.locator(".front header .brand").evaluate("e=>e.scrollHeight<=45")
                assert page.locator(".front header .cta").inner_text().strip()
                assert page.evaluate("document.body.scrollWidth<=innerWidth")
                page.locator(".intro .cta").click()
                page.wait_for_selector('#login')
                assert page.locator("#locale").count()==0
            assert page.locator("html").get_attribute("lang")==lang+"-ZA"
            if not role:
                login,show,hide=labels[lang]
                assert page.locator('html').get_attribute('translate')=='no'
                assert page.locator('.login h2').inner_text()==login
                assert page.locator('#login button[type=submit]').inner_text().startswith(login)
                assert page.title()=='EdUTEND | '+page.locator('h1').inner_text()
                toggle=page.locator('#reveal')
                for label,kind in [(show,'password'),(hide,'text')]:
                    assert toggle.inner_text()==label
                    assert page.locator('#password').get_attribute('type')==kind
                    toggle.click()
                page.locator('#saved').click()
                assert (page.locator('#cached').inner_text()=='No timetable saved on this device.')==(lang=='en')
                if lang=='en':
                    assert page.locator('h1').inner_text()=='Academic attendance portal'
                    assert 'Come in' not in page.locator('body').inner_text()
                    assert 'Arrive' not in page.locator('body').inner_text()
                assert not page.locator("#ssoGate").count()
            tabs=page.locator("nav button").evaluate_all("es=>es.map(e=>e.dataset.id)")
            for tab in tabs or ["login"]:
                if role:
                    navigate(page,page.locator('nav [data-id="'+tab+'"]').get_attribute('aria-label'))
                    if tab=="Attendance" and role!="student":
                        assert page.locator('select[name=kind]').first.input_value()=='Lecture'
                if page.evaluate('document.body.scrollWidth > innerWidth+1'):
                    errors.append((role,lang,tab,page.evaluate("document.body.scrollWidth")))
        print(role or "login","checked",flush=True)
        page.close()
    assert not errors,errors
