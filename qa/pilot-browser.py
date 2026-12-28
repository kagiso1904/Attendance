"""Public decision brief: no auth, no API, local preview/TXT/one-page print."""
import os,re,subprocess
from pathlib import Path
from tempfile import TemporaryDirectory
from playwright.sync_api import sync_playwright
BASE="http://127.0.0.1:8054"
catalogue={r.split("|")[0]:r.split("|") for r in Path("ui/strings.ts").read_text().split(chr(96))[1].splitlines()}
with TemporaryDirectory() as folder,sync_playwright() as p:
 b=p.chromium.launch(executable_path=os.getenv("CHROME_PATH","/tmp/chromium"),headless=True,args=["--no-sandbox","--disable-dev-shm-usage"])
 page=b.new_page(viewport={"width":360,"height":844},has_touch=True,is_mobile=True,accept_downloads=True,service_workers="block")
 errors=[];submissions=[];page.on("pageerror",lambda e:errors.append(str(e)));page.on("request",lambda r:submissions.append((r.method,r.url)) if r.method!="GET" or "/api" in r.url else None)
 page.goto(BASE+"/universities.html");form=page.locator(".pilotBrief form")
 form.wait_for()
 for name,value in {"institution":"   ","faculty":"Faculty of ICT","term":"2027 first term","module":"QA101"}.items():form.locator('[name='+name+']').fill(value)
 assert not form.locator('[name=institution]').evaluate("e=>e.checkValidity()")
 assert page.locator("#pilotDecisionBrief").count()==0
 # Use deliberately long nonpersonal scope to test one-page capacity.
 values={"institution":"Institutional review scope for an independent university technology evaluation","faculty":"Faculty of Information and Communication Technology and Applied Sciences","term":"2027 academic term, first semester","module":"ICT-APPLICATION-DEVELOPMENT-01"}
 for k,v in values.items():form.locator('[name='+k+']').fill(v)
 form.locator('[name=activity]').select_option("Practical")
 form.locator('[name=duration]').select_option("4")
 form.locator('[name=manual]').select_option("Accessible staff-assisted register")
 form.get_by_role("button",name="Preview decision brief").focus();page.keyboard.press("Enter")
 paper=page.locator("#pilotDecisionBrief");paper.wait_for()
 assert page.evaluate("document.activeElement.id")== "pilotPreviewTitle"
 assert page.evaluate("document.documentElement.scrollWidth<=innerWidth+1")
 assert all(v in paper.inner_text() for v in values.values())
 assert "Accessible staff-assisted register" in paper.inner_text()
 assert "Draft for internal review; nothing sent." in paper.inner_text()
 assert "parallel" not in submissions and len(submissions)==0
 if os.getenv("AXE_PATH"):
  page.add_script_tag(path=os.environ["AXE_PATH"])
  issues=page.evaluate("""async()=> (await axe.run({include:[['.pilotBrief']]},{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21a','wcag21aa','wcag22aa']}})).violations.map(v=>[v.id,v.nodes.map(n=>n.target)])""")
  assert not issues,issues
  print("Active mobile proposal axe A/AA: no findings",flush=True)
 page.screenshot(path="/tmp/edutend-pilot-mobile.png",full_page=True)
 with page.expect_download() as capture:page.get_by_role("button",name="Download proposal (.txt)",exact=False).click()
 file=Path(capture.value.path());body=file.read_text(encoding="utf-8")
 assert all(v in body for v in values.values())
 assert "Faculty sponsor" in body and "98%" in body and "Stop for unauthorised disclosure" in body
 assert "Draft for internal review; nothing sent." in body
 assert not submissions
 assert all(v not in page.evaluate("JSON.stringify(localStorage)") for v in values.values())
 # Verify visible button calls print with the dedicated print-only class.
 page.evaluate("window.print=()=>{window.__pilotPrinted=document.body.classList.contains('printingPilot')}")
 page.get_by_role("button",name="Print or save PDF").click()
 assert page.evaluate("window.__pilotPrinted===true && !document.body.classList.contains('printingPilot')")
 # Print one-page in every language. Keep same draft; no data sent.
 for lang in ["en","zu","xh","st","af"]:
  index=["en","zu","xh","st","af"].index(lang);page.locator("#locale").select_option(lang)
  paper.wait_for()
  assert page.locator("#pilotPreviewTitle").inner_text()==catalogue["University pilot decision brief"][index]
  assert page.evaluate("document.documentElement.scrollWidth<=innerWidth+1")
  page.evaluate("document.body.classList.add('printingPilot')")
  page.emulate_media(media="print")
  pdf=Path(folder)/(lang+".pdf");page.pdf(path=str(pdf),prefer_css_page_size=True,print_background=True)
  info=subprocess.check_output(["pdfinfo",str(pdf)],text=True)
  pages=int(re.search(r"^Pages:\s+(\d+)",info,re.M).group(1))
  if lang=="en": Path("/tmp/edutend-pilot-print-review.pdf").write_bytes(pdf.read_bytes())
  extracted=subprocess.check_output(["pdftotext",str(pdf),"-"],text=True)
  assert pages==1,(lang,pages,info)
  assert values["module"] in extracted.replace("\n",""),(lang,extracted)
  assert catalogue["Draft for internal review; nothing sent."][index].split()[0] in extracted
  assert catalogue["Authorised signatory and date"][index].split()[0] in extracted
  page.emulate_media(media="screen");page.evaluate("document.body.classList.remove('printingPilot')")
  print(lang,"one-page PDF verified,",len(extracted),"characters; no overflow",flush=True)
 page.locator("#locale").select_option("en")
 page.set_viewport_size({"width":1366,"height":900})
 paper.screenshot(path="/tmp/edutend-pilot-desktop.png")
 form.locator('[name=term]').fill("Revised term")
 assert paper.count()==0 and not page.get_by_role("button",name="Print or save PDF").count()
 assert not submissions,submissions;assert not errors,errors
 print("PASS real public pilot form, keyboard focus, offline local preview/download, 5 one-page PDFs, no submission or persisted personal details",flush=True)
 b.close()
