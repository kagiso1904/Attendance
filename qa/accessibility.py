"""Offline browser audit. Set AXE_PATH to a local copy of axe.min.js."""
import os
from playwright.sync_api import sync_playwright
from fixtures import visit,navigate
with sync_playwright() as p:
 browser=p.chromium.launch(executable_path=os.getenv("CHROME_PATH"))
 failures={}
 for role in ["home","universities","login","student","lecturer","admin"]:
  page=browser.new_page(viewport={"width":390 if role=="student" else 1366,"height":850},service_workers="block")
  page.route("**/api",lambda r:r.fulfill(status=401,json={"error":"Sign in required"}))
  if role in ["home","universities"]:
   page.goto("http://localhost:8050/"+("universities.html" if role=="universities" else ""))
   page.wait_for_selector("main")
  else:visit(page,None if role=="login" else role)
  page.add_script_tag(path=os.environ["AXE_PATH"])
  for view in [""]+(page.locator("nav button").all_text_contents()[1:] if role in ["student","lecturer","admin"] else []):
   if view:navigate(page,view)
   result=page.evaluate("""async()=> (await axe.run({runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21a','wcag21aa','wcag22aa']}})).violations.map(v=>[v.id,v.nodes.map(n=>[n.target.join(' '),n.failureSummary])])""")
   for key,items in result:
    for target,reason in items:
     failures.setdefault((key,reason),(role,view,target))
  page.close()
 for (key,reason),sample in failures.items():print(key,sample,reason[:225])
 print("Distinct automated findings",len(failures))
 assert not failures
