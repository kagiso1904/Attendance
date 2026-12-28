from fixtures import visit,navigate
import os, csv
from pathlib import Path
catalogue={r.split('|')[0]:r.split('|') for r in Path('ui/strings.ts').read_text().split(chr(96))[1].splitlines()}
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
            index=['en','zu','xh','st','af'].index(lang)
            def tr(key):return catalogue[key][index]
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
                assert page.locator("#locale").count()==1
                assert page.locator("#locale").input_value()==lang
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
                assert page.locator("#cached").get_by_text(tr("No timetable saved on this device."),exact=True).is_visible()
                if lang=='en':
                    assert page.locator('h1').inner_text()=='Academic attendance portal'
                    assert 'Come in' not in page.locator('body').inner_text()
                    assert 'Arrive' not in page.locator('body').inner_text()
                assert not page.locator("#ssoGate").count()
            tabs=page.locator("nav button").evaluate_all("es=>es.map(e=>e.dataset.id)")
            for tab in tabs or ["login"]:
                if role:
                    navigate(page,page.locator('nav [data-id="'+tab+'"]').get_attribute('aria-label'))
                    assert page.locator(".topline h1").text_content()==tr(tab),(role,lang,tab)
                    if tab=="Overview":
                        if role=="lecturer":assert "Dr Sam Kriel" in page.locator(".welcome h2").inner_text()
                        assert page.locator(".periods span").inner_text()==tr("Months")
                        assert page.locator(".periods button").first.get_attribute("aria-label")==tr("Last # months").replace("#","3")
                        assert ["Nov 26","Nov 26","Nov 26","Pud 26","Nov 26"][index] in page.locator(".trendVal").inner_text()
                        if role=="admin":
                            page.locator(".nextSlot button").click()
                            assert page.locator(".topline h1").text_content()==tr("Requests")
                    if tab=="Directory":
                        page.locator(".dataView input[type=search]").first.fill(tr("Lecturer"))
                        assert page.locator(".dataView tbody tr").count()==1
                        assert tr("Lecturer") in page.locator(".dataView tbody").inner_text()
                    if tab=="Reports":
                        page.select_option("#reportType","Individual")
                        with page.expect_download() as result:
                            page.get_by_role("button",name="CSV",exact=True).first.click()
                        with result.value.path().open(encoding="utf-8-sig") as file:
                            report=list(csv.reader(file))
                        assert report[1][3]==tr("Activity") and report[2][3]==tr("Lecture")
                        assert report[2][1]=="CSC201"
                    if tab=="Attendance" and role!="student":
                        assert page.locator('select[name=kind]').first.input_value()=='Lecture'
                if page.evaluate('document.body.scrollWidth > innerWidth+1'):
                    errors.append((role,lang,tab,page.evaluate("document.body.scrollWidth")))
        print(role or "login","checked",flush=True)
        page.close()
    assert not errors,errors
