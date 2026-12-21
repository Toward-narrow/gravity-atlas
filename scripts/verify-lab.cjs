/* Optional browser regression tests. Run with Node and Playwright installed. */
'use strict';
const assert=require('node:assert/strict');
const path=require('node:path');
const {pathToFileURL}=require('node:url');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const root=pathToFileURL(path.resolve(__dirname,'..')+path.sep).href;

(async()=>{
  const browser=await chromium.launch({headless:true,executablePath:process.env.LAB_BROWSER||undefined});
  const errors=[];
  try{
    const page=await browser.newPage({viewport:{width:1440,height:900}});
    page.setDefaultTimeout(12000);
    page.on('pageerror',e=>{errors.push(e.message);console.error(e.message);});
    const idle=async name=>{
      await page.waitForFunction(mode=>document.body.dataset.atlas===mode&&!document.body.hasAttribute('aria-busy'),name);
    };
    const open=async name=>{await page.goto(root+'index.html#'+name);await idle(name);};
    const select=async name=>{await page.click('[data-atlas-mode="'+name+'"]');await idle(name);};
    const width=async()=>{
      await page.setViewportSize({width:390,height:844});
      await page.waitForTimeout(140);
      const overflow=await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth);
      assert.ok(overflow<=1,page.url()+' horizontal overflow '+overflow);
      await page.setViewportSize({width:1440,height:900});
    };
    await open('magnetic');
    assert.equal(await page.evaluate(()=>!!window.ForwardLab||!!window.Terrain),false);
    await page.click('#magUsePoint');
    await page.waitForFunction(()=>window.GravityLab&&window.Terrain?.ready);
    await page.click('#magNext');
    await page.click('#magPlay');
    await select('gravity');
    assert.equal(await page.evaluate(()=>MagneticLab.getState().playing),false);
    await page.click('[data-lat="0"]');
    await select('magnetic');
    await page.click('#magUsePoint');
    await page.waitForFunction(()=>MagneticLab.getState().lat===0);
    await width();
    await open('gravity');
    await page.waitForFunction(()=>window.GravityField?.ready&&window.Terrain?.ready);
    await page.click('#theoryBtn');
    await page.click('#closeTheory');
    await page.selectOption('#globeLayer','compare-field');
    await page.click('.layer-settings summary');
    await page.waitForSelector('.field-panel');
    await width();
    await open('survey');
    await page.fill('#svBudget','10000');
    await page.press('#svBudget','Enter');
    await page.waitForFunction(()=>document.querySelector('#svCapacity').textContent.includes('50'));
    await page.click('.lab-steps button:nth-child(2)');
    await page.waitForFunction(()=>document.querySelector('#svDesign').getBoundingClientRect().top<170);
    await width();
    await open('inversion');
    await page.selectOption('#inv-source','bodies');
    await page.click('#inv-run');
    await page.waitForFunction(()=>document.querySelector('#inv-dataSummary').textContent.length>0);
    await width();
    await open('forward');
    await page.waitForSelector('#jsPlot');
    await page.click('#jsInvert');
    await idle('inversion');
    await page.waitForFunction(()=>document.getElementById('inv-source').value==='imported');
    await page.goBack();
    await idle('forward');
    await page.waitForSelector('#jsPlot');
    await width();
    await page.goForward();
    await idle('inversion');
    assert.equal(await page.inputValue('#inv-source'),'imported');
    await page.keyboard.press('Control+k');
    await page.fill('#labSearch input','测网');
    await page.press('#labSearch input','Enter');
    await idle('survey');
    await page.waitForFunction(()=>document.querySelector('#svDesign').getBoundingClientRect().top<170);
    assert.equal(await page.evaluate(()=>document.querySelectorAll('script[src="forward-physics.js"]').length),1);
    await page.goto(root+'forward.html');
    await page.waitForSelector('#jsPlot');
    await page.click('#jsThree');
    await page.waitForSelector('#fwScene');
    await page.click('[data-fw-dimension="2"]');
    await page.waitForSelector('#jsPlot');
    await page.goto(root+'survey-report.html');
    await width();
    for(const [name,count] of [['regular-bodies',2],['body-comparisons',5]]){
      await page.goto(root+name+'.html');
      await page.waitForSelector('.sheet');
      await width();
      const pdf=await page.pdf({preferCSSPageSize:true});
      const pages=(pdf.toString('latin1').match(/\/Type\s*\/Page\b/g)||[]).length;
      assert.equal(pages,count,name+' page count');
    }
    assert.deepEqual(errors,[]);
    console.log('Lab navigation, offline data, transfer, responsive widths and print checks passed.');
  }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
