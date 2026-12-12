/** Capture the built UI in six languages, with a synthetic catalogue and no game files. */
import assert from 'node:assert/strict';
import {mkdirSync,writeFileSync} from 'node:fs';
import {chromium} from 'playwright-core';
import {block} from '../client/test/blockFixture.ts';

const dir='client/public/help';
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox','--disable-gpu']});
try {
  for(const locale of ['en','fr','de','es','ru','ja']){
    const page=await browser.newPage({viewport:{width:1600,height:1000},locale});
    page.setDefaultTimeout(6000);
    await page.route('**/*',async route=>{
      const path=new URL(route.request().url()).pathname;
      if(path==='/api/config') return route.fulfill({json:{starmadeDir:'StarMade',isValid:true,texturePack:'Default',atlasSize:64}});
      if(path==='/api/blocks') return route.fulfill({headers:{ETag:'"demo"'},json:[block({name:'Demo',lightSource:true,hasActivationTexture:true,isCustom:true,extraProperties:{InRecipe:true,ControlledBy:[]}})]});
      if(path==='/api/textures/packs') return route.fulfill({json:{packs:[{name:'Default',sizes:[64]}]}});
      if(path.startsWith('/api/textures/icon/')) return route.fulfill({path:'client/public/brand/mark.svg'});
      if(path.startsWith('/api/')) return route.fulfill({json:{}});
      return route.fulfill({path:'client/dist'+(path==='/'?'/index.html':path)});
    });
    await page.addInitScript(code=>localStorage.setItem('smbe-locale',code),locale);
    await page.goto('http://localhost/');
    await page.locator('.block-card').first().click();
    await page.locator('.properties-header').waitFor();
    mkdirSync(dir+'/'+locale,{recursive:true});
    const capture=async (name,a,b)=>{
      await page.mouse.move(0,0);
      await page.evaluate(()=>document.fonts.ready);
      const boxes=await Promise.all([a,b].map(selector=>page.locator(selector).first().boundingBox()));
      const [one,two]=boxes;
      assert(one && two && one.width && two.width,locale+'/'+name);
      const x=Math.max(0,Math.floor(Math.min(one.x,two.x)-12));
      const y=Math.max(0,Math.floor(Math.min(one.y,two.y)-17));
      const width=Math.min(1600-x,Math.ceil(Math.max(one.x+one.width,two.x+two.width)-x+12));
      const height=Math.min(1000-y,Math.ceil(Math.max(one.y+one.height,two.y+two.height)-y+12));
      for(const box of boxes) assert(box.y>=y && box.y+box.height<=y+height+1 && box.x>=x && box.x+box.width<=x+width+1,locale+'/'+name+JSON.stringify(box));
      await page.evaluate(rects=>{
        const host=document.querySelector('dialog[open]')||document.body;
        rects.forEach(({x,y,width,height},i)=>{
          const marker=document.createElement('span');
          marker.className='capture-marker';
          const color=i?'#ffd36e':'#64dcff';
          marker.style.cssText='position:fixed;pointer-events:none;z-index:99999;outline:2px solid '+color+';border-radius:5px;left:'+x+'px;top:'+y+'px;width:'+width+'px;height:'+height+'px;';
          const number=document.createElement('b');
          number.textContent=String(i+1);
          number.style.cssText='display:grid;place-items:center;position:absolute;left:-4px;top:-15px;border-radius:50%;height:19px;width:19px;background:'+color+';color:#091422;font:bold 13px sans-serif;';
          marker.append(number);host.append(marker);
        });
      },boxes);
      const png=await page.screenshot({clip:{x,y,width,height},animations:'disabled'});
      writeFileSync(dir+'/'+locale+'/'+name+'.png',png);
      await page.evaluate(()=>document.querySelectorAll('.capture-marker').forEach(el=>el.remove()));
    };
    const tab=i=>page.locator('.ribbon-tabs label').nth(i).click();
    const tool=name=>'#ribbon-bar [data-tool="'+name+'"]';
    const close=()=>page.keyboard.press('Escape');
    await capture('manual',tool('new'),tool('save'));
    await capture('search','#catalog-search','#catalog-filters');
    await capture('grid','.sidebar .quick-tools button:nth-child(5)','.sidebar .quick-tools button:nth-child(6)');
    await capture('properties','.property-nav input','.property-nav select');
    await capture('save','.btn-revert','.btn-save');
    await capture('new','.properties-header .quick-tools button:first-child','.properties-header .quick-tools button:last-child');
    await page.setViewportSize({width:1250,height:1000});
    await capture('faces','.face-selector-label button','.face-btn:first-child');
    await capture('light','.orientation-row select','.active-preview-row button');
    await page.setViewportSize({width:1600,height:1000});
    await page.locator('.recovery-toggle').click();
    await capture('recovery','.recovery button:first-of-type','.recovery button:last-of-type');
    await page.locator('.recovery-toggle').click();
    await page.locator('.header-settings summary').click();
    await capture('tune','.header-controls label:first-child','.header-controls label:last-child');
    await page.locator('.header-settings summary').click();
    await capture('pin','.quick-config summary','.ribbon-tabs label:first-child');
    await tab(3);
    await capture('atlas',tool('import'),tool('slots'));
    await tab(4);
    await capture('generate',tool('pick'),tool('generate'));
    await capture('pick',tool('restore'),tool('batch'));
    await tab(5);
    await capture('camera',tool('camera'),tool('next'));
    await capture('layout',tool('light'),tool('layout'));
    await tab(6);
    await capture('diagnostics',tool('diagnostics'),tool('references'));
    await capture('migration',tool('project'),tool('migration'));
    await page.locator(tool('project')).click();
    await page.locator('#project-name').fill('Demo');
    await capture('project','.projects fieldset:first-child > button:nth-last-of-type(2)','.projects fieldset:first-child > button:last-of-type');
    await close();
    await tab(2);
    await page.locator(tool('compare')).click();
    await capture('compare','.workshop-bar button[aria-pressed=true]','.workshop-bar:nth-child(2) button:last-child');
    await page.locator('.workshop-bar:nth-child(2) button:nth-child(4)').click();
    await capture('bulk','.workshop-list select:first-child','.workshop-list input[type=number]');
    await close();
    await tab(7);
    await capture('keys',tool('manual'),tool('keys'));
    for(const [name,section] of [['group','craft'],['references','links'],['advanced','advanced']]){
      await page.locator('.property-nav select').selectOption(section);
      const label=await page.locator('#props-'+section+' h4 button').innerText();
      await page.locator('.property-nav input').fill(label.trim());
      await page.locator('#props-'+section).evaluate(el=>el.parentElement.scrollTop+=el.getBoundingClientRect().top-el.parentElement.getBoundingClientRect().top-6);
      await capture(name,'.property-nav select','#props-'+section+' h4 button');
    }
    await tab(6);
    await page.locator(tool('diagnostics')).click();
    await capture('warning','.workshop-bar button[aria-pressed=true]','.workshop-columns input[placeholder]');
    await close();
    await page.setViewportSize({width:390,height:844});
    await capture('mobile','#tab-blocks','#tab-properties');
    console.log(locale+' captured');
    await page.close();
  }
} finally { await browser.close(); }
