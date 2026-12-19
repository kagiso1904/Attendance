"""Inject isolated responses only into local Playwright tests."""
from pathlib import Path
import json
def visit(page,role):
 if role:
  assert role in ['student','admin','lecturer']
  js=Path('qa/practice.js').read_text().replace('/practice.svg','/icon.svg')
  page.add_init_script('(()=>{const demo='+json.dumps(role)+';'+js+"""
 const original=window.fetch
 window.fetch=async (url,opts)=>{
 if(location.hostname!=='localhost'||url!=='/api')return original(url,opts)
 if(!opts)return Response.json({service:'EdUTEND'})
 const {action,...body}=JSON.parse(opts.body)
 if(action==='export')return Response.json({ok:true})
 return Response.json(await practice(action,body))
 }
 })()""")
 page.goto('http://localhost:8050/portal.html')
 page.wait_for_selector('#overview' if role else '#login')
def navigate(page,title):
 if page.viewport_size['width']<=900:
  page.locator('.mobileOpen').click()
  page.locator('.sheet').get_by_role('button',name=title,exact=True).click()
 else: page.locator('nav').get_by_role('button',name=title,exact=True).click()
