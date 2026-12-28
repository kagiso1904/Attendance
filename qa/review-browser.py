"""Actual isolated EdUTEND UI + API + local PostgreSQL. Loopback test only."""
import os,csv,json,time
from pathlib import Path
from tempfile import TemporaryDirectory
from playwright.sync_api import sync_playwright
BASE="https://127.0.0.1:"+os.getenv("EDUTEND_QA_PORT","8053")
CODE=os.environ["EDUTEND_QA_SETUP_CODE"]
OWNER="Synthetic-owner-password-2026!"
TEMP="Synthetic-initial-password-2026!"
LECTURER="Synthetic-lecturer-password-2026!"
STUDENT="Synthetic-student-password-2026!"
STUDENT2="Synthetic-rotated-student-password-2026!"
def api(page,action,fields=None):
    return page.evaluate("""([action,fields])=>fetch('/api',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action,...fields})}).then(async r=>({status:r.status,body:await r.json()}))""",[action,fields or {}])
def click_request(page,action,click,expected=200):
    def match(r):
        try:return r.url==BASE+"/api" and r.request.method=="POST" and r.request.post_data_json["action"]==action
        except:return False
    with page.expect_response(match,timeout=30000) as response:click()
    r=response.value
    assert r.status==expected,(action,r.status,r.text())
    return r.json()
def nav(page,name):
    if page.viewport_size["width"]<=900:
        page.locator(".mobileOpen").click()
        page.locator(".sheet").get_by_role("button",name=name,exact=True).click()
    else:page.locator("nav").get_by_role("button",name=name,exact=True).click()
    page.wait_for_function("(x)=>document.querySelector('.topline h1')?.textContent===x",arg=name,timeout=30000)
def section(page,title):page.locator(".sectionRail").get_by_role("button",name=title,exact=True).click()
def fill_form(form,fields):
    for name,value in fields.items():
        e=form.locator('[name="'+name+'"]')
        if e.evaluate("el=>el.tagName")=="SELECT":e.select_option(value)
        else:e.fill(value)
def login(page,email,password,new_password=None):
    page.goto(BASE+"/portal.html")
    form=page.locator("form#login");form.wait_for()
    fill_form(form,{"email":email,"password":password})
    click_request(page,"login",lambda:form.locator("button").last.click())
    if new_password:
        form=page.locator('form[data-action=password]');form.wait_for(timeout=30000)
        fill_form(form,{"current":password,"password":new_password})
        click_request(page,"password",lambda:form.locator("button").last.click())
    page.locator("nav").wait_for(state="attached",timeout=30000)
def no_overflow(page):
    assert page.evaluate("document.documentElement.scrollWidth<=innerWidth+1"),(page.url,page.viewport_size)
def new_page(browser,width,height,mobile=False):
    context=browser.new_context(viewport={"width":width,"height":height},ignore_https_errors=True,has_touch=mobile,is_mobile=mobile,accept_downloads=True,service_workers="block")
    page=context.new_page();page.set_default_timeout(15000)
    return page
with TemporaryDirectory() as tmp,sync_playwright() as p:
    b=p.chromium.launch(executable_path=os.getenv("CHROME_PATH","/tmp/chromium"),headless=True,args=["--no-sandbox","--disable-dev-shm-usage"])
    errors=[];console=[]
    def attach(page):
        page.on("pageerror",lambda e:errors.append(str(e)))
        page.on("console",lambda e:console.append(e.text) if e.type=="error" else None)
        page.on("dialog",lambda d:d.accept())
        return page
    owner=attach(new_page(b,1366,900));owner.goto(BASE+"/setup.html")
    owner.get_by_text("First administrator setup",exact=True).wait_for(timeout=30000)
    owner.get_by_text("First administrator setup",exact=True).click()
    f=owner.locator("form#setup")
    fill_form(f,{"setup_code":CODE,"institution":"Isolated Review University","name":"Review Owner","email":"owner@example.invalid","password":OWNER})
    click_request(owner,"setup",lambda:f.get_by_role("button",name="Activate institution",exact=True).click())
    owner.locator("nav").wait_for(state="attached",timeout=30000)
    assert api(owner,"me")["body"]["role"]=="admin"
    assert owner.request.get(BASE+"/api").json()["setupAvailable"] is False
    assert not owner.request.get(BASE+"/api").json()["integrations"]
    no_overflow(owner)
    print("PASS real first-administrator setup; setup disabled after success and integrations remain off",flush=True)
    nav(owner,"Directory")
    def create(name,email,role):
        section(owner,"Register a user")
        form=owner.locator('form[data-action="user.create"]')
        fill_form(form,{"name":name,"email":email,"role":role,"password":TEMP})
        assert not form.locator(".securityReview").count()
        out=click_request(owner,"user.create",lambda:form.get_by_role("button",name="Create account",exact=True).click())
        owner.wait_for_timeout(350);return out["id"]
    lecturer_id=create("Review Lecturer","lecturer@example.invalid","lecturer")
    student_id=create("Review Student","student@example.invalid","student")
    # Privileged role review UI is visibly conditional; actual account creation uses step-up.
    section(owner,"Register a user");f=owner.locator('form[data-action="user.create"]');f.locator('[name=role]').select_option("admin")
    assert f.locator(".securityReview").is_visible()
    assert f.locator('[name=current_admin_password]').get_attribute("required") is not None
    fill_form(f,{"name":"Review Second Administrator","email":"second-admin@example.invalid","password":TEMP,"current_admin_password":OWNER,"reason":"Synthetic local review"})
    f.locator('[name=admin_confirmation]').check()
    click_request(owner,"user.create",lambda:f.get_by_role("button",name="Create account",exact=True).click())
    owner.wait_for_timeout(350)
    section(owner,"Create academic module");f=owner.locator('form[data-action="module.create"]')
    fill_form(f,{"code":"QA101","title":"Isolated attendance verification","department":"ICT","term":"2027","lecturer":lecturer_id})
    module_id=click_request(owner,"module.create",lambda:f.get_by_role("button",name="Create module",exact=True).click())["id"]
    owner.wait_for_timeout(350);section(owner,"Enrol student");f=owner.locator('form[data-action=enrol]')
    fill_form(f,{"module":module_id,"student":student_id})
    click_request(owner,"enrol",lambda:f.get_by_role("button",name="Enrol student",exact=True).click())
    print("PASS real admin Directory: provisioned lecturer/student, privileged account step-up, module, enrolment",flush=True)
    staff=attach(new_page(b,1366,900));login(staff,"lecturer@example.invalid",TEMP,LECTURER)
    nav(staff,"Timetable");f=staff.locator('form[data-action=schedule]')
    fill_form(f,{"module":module_id,"label":"Review future practical","kind":"Practical","room":"Local Lab","start":"2027-02-01T10:00"})
    click_request(staff,"schedule",lambda:f.get_by_role("button",name="Schedule",exact=True).click())
    student=attach(new_page(b,390,844,True));login(student,"student@example.invalid",TEMP,STUDENT)
    assert api(staff,"me")["body"]["role"]=="lecturer" and api(student,"me")["body"]["role"]=="student"
    assert api(student,"dashboard")["body"]["modules"][0]["id"]==module_id
    assert student.locator('nav [data-id="Directory"]').count()==0
    no_overflow(student)
    nav(student,"Settings");section(student,"Account settings")
    f=student.locator('form[data-action=password]')
    before=next(x["value"] for x in student.context.cookies() if x["name"]=="edutend_session")
    fill_form(f,{"current":STUDENT,"password":STUDENT2})
    click_request(student,"password",lambda:f.get_by_role("button",name="Change password",exact=True).click())
    student.wait_for_timeout(300);after=next(x["value"] for x in student.context.cookies() if x["name"]=="edutend_session")
    assert before!=after and api(student,"me")["status"]==200
    nav(student,"Timetable");student.get_by_role("button",name="Save timetable",exact=True).click()
    cache=student.evaluate("JSON.parse(localStorage.getItem('edtSchedule'))")
    assert cache["owner"]==student_id and cache["version"]==2 and cache["rows"] and cache["rows"][0][0]=="QA101"
    assert cache["rows"][0][2]=="Local Lab" and 0<cache["expires"]-student.evaluate("Date.now()")<=86400000
    assert "Review Student" not in json.dumps(cache) and "example.invalid" not in json.dumps(cache)
    nav(student,"Privacy");section(student,"Device preferences")
    student.get_by_role("button",name="Data saver · Off",exact=True).click()
    assert student.get_by_role("button",name="Data saver · On",exact=True).is_visible()
    print("PASS mobile student session rotation, private bounded timetable cache and data-saver",flush=True)
    nav(staff,"Attendance")
    f=staff.locator('form[data-action="session.create"]').first
    fill_form(f,{"module":module_id,"label":"QA practical","kind":"Practical","minutes":"15","late":"5"})
    session=click_request(staff,"session.create",lambda:f.get_by_role("button",name="Open session",exact=True).click())["id"]
    staff.locator("#qrimage").wait_for(timeout=30000)
    staff.get_by_text("Text code",exact=True).click()
    def current_code():return staff.locator("#detail code").inner_text()
    nav(student,"Attendance")
    code_form=student.locator('form[data-action="checkin"]')
    student.get_by_role("button",name="Scan QR code",exact=True).click()
    student.get_by_text("Use the attendance code or turn off low-data mode in Privacy.",exact=True).first.wait_for(timeout=10000)
    assert not student.locator("dialog.finder").count()
    assert student.get_by_text("If you cannot use a phone, camera or connection, ask your lecturer to record attendance in the approved manual register.",exact=True).is_visible()
    code_form.locator('[name=token]').fill(current_code())
    student.context.set_offline(True)
    student.wait_for_function("!navigator.onLine")
    code_form.get_by_role("button",name="Submit attendance",exact=True).click()
    student.get_by_text("You are offline. Your attendance has not been recorded. Ask your lecturer to use the manual register or request a review when you reconnect.",exact=True).first.wait_for(timeout=10000)
    student.context.set_offline(False)
    student.wait_for_function("navigator.onLine")
    code_form.locator('[name=token]').fill(current_code())
    mark=click_request(student,"checkin",lambda:code_form.get_by_role("button",name="Submit attendance",exact=True).click())
    assert mark["session_id"]==session and mark["status"]=="present"
    student.locator(".receipt").get_by_text("Attendance recorded",exact=False).wait_for(timeout=30000)
    no_overflow(student)
    code_form=student.locator('form[data-action=checkin]')
    code_form.locator('[name=token]').fill(current_code())
    click_request(student,"checkin",lambda:code_form.get_by_role("button",name="Submit attendance",exact=True).click(),409)
    print("PASS offline check-in explicitly not recorded; actual rotating QR text code then 200 receipt, duplicate 409",flush=True)
    click_request(staff,"session.close",lambda:staff.get_by_role("button",name="Close session",exact=True).click())
    staff.get_by_text("Session roster",exact=True).wait_for(timeout=30000)
    assert "Review Student" in staff.locator("#detail").inner_text()
    assert "Present" in staff.locator("#detail").inner_text()
    staff.locator("#detail .closeDetail").click()
    # Student personal historical receipt, real backend. No lecturer-only notes.
    assert api(student,"receipt",{"session":session})["body"]["item"]["status"]=="present"
    student.reload();student.locator("nav").wait_for(state="attached",timeout=30000);nav(student,"Attendance")
    student.get_by_role("button",name="Attendance receipt",exact=True).first.click()
    student.locator("#detail").get_by_text("Attendance receipt",exact=True).wait_for(timeout=30000)
    assert "Present" in student.locator("#detail").inner_text();student.locator("#detail .closeDetail").click()
    nav(student,"Reports");student.locator("#reportType").select_option("Individual")
    with student.expect_download(timeout=30000) as download:
        student.get_by_role("button",name="CSV",exact=True).first.click()
    with download.value.path().open(encoding="utf-8-sig") as file:rows=list(csv.reader(file))
    assert any("QA101" in r for r in rows),rows
    no_overflow(student)
    print("PASS actual lecturer close + roster, student personal receipt and CSV report",flush=True)
    # Exercise actual camera scanner/jsQR with a synthetic local media stream
    # displaying a freshly issued real API QR. No physical device is claimed.
    nav(staff,"Attendance");f=staff.locator('form[data-action="session.create"]').first
    fill_form(f,{"module":module_id,"label":"QA scanner","kind":"Practical","minutes":"15","late":"5"})
    camera_session=click_request(staff,"session.create",lambda:f.get_by_role("button",name="Open session",exact=True).click())["id"]
    staff.locator("#qrimage").wait_for(timeout=30000)
    nav(student,"Privacy");section(student,"Device preferences");student.get_by_role("button",name="Data saver · On",exact=True).click()
    nav(student,"Attendance")
    qr=api(staff,"qr",{"session":camera_session})["body"]["image"]
    student.evaluate("""async qr=>{
      if(!navigator.mediaDevices)throw Error('Secure media devices unavailable');
      const canvas=document.createElement('canvas');canvas.width=640;canvas.height=480;
      const ctx=canvas.getContext('2d'),image=new Image();image.src=qr;await image.decode();
      const draw=()=>{ctx.fillStyle='white';ctx.fillRect(0,0,640,480);ctx.imageSmoothingEnabled=false;ctx.drawImage(image,130,50,380,380);};
      draw();
      window.__qaCameraTimer=setInterval(draw,100);
      Object.defineProperty(navigator.mediaDevices,'getUserMedia',{configurable:true,value:async()=>{const stream=canvas.captureStream(10);window.__qaCameraStream=stream;return stream;}});
    }""",qr)
    scan=click_request(student,"checkin",lambda:student.get_by_role("button",name="Scan QR code",exact=True).click())
    assert scan["session_id"]==camera_session and scan["status"]=="present"
    student.wait_for_function("window.__qaCameraStream?.getTracks().every(t=>t.readyState==='ended')",timeout=30000)
    assert not student.locator("dialog.finder").count()
    student.evaluate("clearInterval(window.__qaCameraTimer)")
    print("PASS actual browser jsQR scanner decoded fresh server-issued code from synthetic camera stream; camera tracks stopped",flush=True)
    click_request(staff,"session.close",lambda:staff.get_by_role("button",name="Close session",exact=True).click())
    # Revocation through real administration and next protected student action.
    nav(owner,"Directory");section(owner,"Find accounts");owner.get_by_text("Manage account",exact=True).click()
    f=owner.locator('form[data-action="account.manage"]')
    f.locator('[name=user]').select_option(student_id);f.locator('[name=operation]').select_option("Revoke sessions")
    fill_form(f,{"current_admin_password":OWNER,"reason":"Synthetic revocation check"})
    click_request(owner,"account.manage",lambda:f.get_by_role("button",name="Confirm and submit",exact=True).click())
    assert api(student,"dashboard")["status"]==401
    student.locator(".topline").get_by_role("button",name="Refresh",exact=True).click()
    student.locator("#login").wait_for(timeout=30000)
    assert student.evaluate("localStorage.getItem('edtSchedule')") is None
    print("PASS real admin session revocation ends student access; no live student records",flush=True)
    assert not errors,errors
    print("Actual browser API workflow passed; JS errors:",errors,"; CSP console errors:",[x for x in console if "Content Security Policy" in x],flush=True)
    b.close()
