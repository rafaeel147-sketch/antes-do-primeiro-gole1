import assert from 'node:assert/strict';
import { chromium } from 'playwright';
const browser=await chromium.launch({headless:true, ...(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{})});
try{
 const ctx=await browser.newContext({viewport:{width:390,height:844},permissions:['geolocation'],
  geolocation:{latitude:-16.607,longitude:-49.336,accuracy:15}});
 const page=await ctx.newPage();
 const errors=[];
 page.on('pageerror',e=>errors.push(e.message));
 // Test the production coordinate catalog without any public coordinate API.
 await ctx.route('https://dadosabertos.go.gov.br/**',r=>r.abort());
 const base='http://127.0.0.1:4173/raps-no-bolso/';
 await page.goto(base+'?p=servicos-goiania',{waitUntil:'domcontentloaded'});
 await page.waitForFunction(()=>Boolean(window.__rapsServiceProximity));
 await page.selectOption('#serviceType','upa');
 assert.equal(await page.locator('#serviceResults .service-card').count(),5);
 await page.click('#useLocation');
 await page.waitForFunction(()=>document.getElementById('locationStatus')?.textContent.includes('5 de 5 UPAs'));
 assert.match(await page.locator('#serviceResults .service-card').first().innerText(),/Maria Pires Perillo/);
 assert.equal(await page.locator('[data-service-proximity-distance]').count(),5);
 const exact=await page.locator('#serviceResults .service-card').first().locator('a',{hasText:'Traçar rota'}).evaluate(a=>new URL(a.href).searchParams.get('destination'));
 assert.equal(exact,'-16.60697714435617,-49.33601514840793');
 await page.fill('#serviceSearch','Noroeste');
 await page.waitForFunction(()=>document.getElementById('locationStatus')?.textContent.includes('PARCIAL'));
 assert.equal(await page.locator('#serviceResults .service-card').count(),1);
 await page.fill('#serviceSearch','');
 await page.waitForFunction(()=>document.getElementById('locationStatus')?.textContent.includes('5 de 5'));
 assert.match(await page.locator('#serviceResults .service-card').first().innerText(),/Maria Pires Perillo/);
 // Fail closed, rather than label a partial comparison as the closest.
 await page.evaluate(()=>{window.__rapsServiceProximityTestCoordinates={ '7304188':{lat:-16.7811,lng:-49.3691} };});
 await page.click('#useLocation');
 await page.waitForFunction(()=>document.getElementById('locationStatus')?.textContent.includes('PARCIAL'));
 assert.equal(await page.locator('[data-service-proximity-distance]').count(),1);
 await page.evaluate(()=>delete window.__rapsServiceProximityTestCoordinates);
 await ctx.setGeolocation({latitude:-16.607,longitude:-49.336,accuracy:1500});
 await page.click('#useLocation');
 await page.waitForFunction(()=>document.getElementById('locationStatus')?.textContent.includes('impreciso'));
 assert.equal(await page.locator('[data-service-proximity-distance]').count(),0);
 await ctx.setGeolocation({latitude:-16.6997,longitude:-49.2833,accuracy:15});
 await page.click('#useLocation');
 await page.waitForFunction(()=>document.getElementById('locationStatus')?.textContent.includes('5 de 5'));
 assert.match(await page.locator('#serviceResults .service-card').first().innerText(),/Jardim América/);
 await page.goto(base+'?p=rotas-rede',{waitUntil:'domcontentloaded'});
 await page.waitForFunction(()=>Boolean(window.RAPSRoadRoutingTest));
 assert.equal(await page.evaluate(()=>window.RAPSRoadRoutingTest.catalog().filter(x=>x.kind==='upa').length),5);
 assert.deepEqual(errors,[]);
 console.log('RAPS UPA GPS regression: PASS');
 await ctx.close();
}finally{await browser.close()}
