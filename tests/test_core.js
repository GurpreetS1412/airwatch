const C=require('../src/core.js');
const eq=(a,b,m)=>{ if(Math.abs(a-b)>1e-6){ console.log('FAIL',m,a,b); process.exitCode=1;} else console.log('ok',m,a); };
eq(C.subIndex('pm25',30),50,'pm25 30'); eq(C.subIndex('pm25',45),75,'pm25 45'); eq(C.subIndex('pm25',90),200,'pm25 90');
eq(C.subIndex('pm10',100),100,'pm10 100'); eq(C.subIndex('co',2),100,'co 2mg'); eq(C.subIndex('pm25',999),500,'cap');
eq(C.catIndex(50),0,'cat50'); eq(C.catIndex(51),1,'cat51'); eq(C.catIndex(301),4,'cat301');
// gap fill
const g=C.fillGaps([null,1,null,null,4,null]); console.log(g);
// demo -> aqi -> model
for (const city of ['Delhi','Ludhiana','Chennai']){
  const d=C.demoSeries(city,new Date());
  const r=C.computeAQI(d.raw);
  const L=r.n-1;
  const e24=C.evaluate(r.aqi,d.hours,24), e6=C.evaluate(r.aqi,d.hours,6);
  const m=C.trainAll(r.aqi,d.hours); const f=C.forecast(m,r.aqi,d.hours);
  console.log(city,'n',r.n,'now AQI',Math.round(r.aqi[L]),C.CATS[C.catIndex(r.aqi[L])].name,'main',r.main[L]);
  console.log(' e24',JSON.stringify(e24,(k,v)=>typeof v==='number'?+v.toFixed(3):v));
  console.log(' e6 ',JSON.stringify(e6,(k,v)=>typeof v==='number'?+v.toFixed(3):v));
  console.log(' fc24',Math.round(f[23]),'range',Math.round(Math.min(...f)),Math.round(Math.max(...f)));
}
// mock open-meteo
const now=Date.UTC(2026,11,5,14,30); const off=19800*1000;
const times=[]; const n=61*24; 
for(let i=0;i<n;i++){ times.push(new Date(Date.UTC(2026,11,5-60,0)+i*3600e3).toISOString().slice(0,16)); }
const d=C.demoSeries('x',new Date());
const mk=a=>a.slice(0,n).map((v,i)=> (i%97===0?null:v));
const j={utc_offset_seconds:19800,hourly:{time:times,pm2_5:mk(d.raw.pm25),pm10:mk(d.raw.pm10),carbon_monoxide:mk(d.raw.co),nitrogen_dioxide:mk(d.raw.no2),sulphur_dioxide:mk(d.raw.so2),ozone:mk(d.raw.o3)}};
const p=C.parseOpenMeteo(j,now);
console.log('parsed length',p.times.length,'last',p.times[p.times.length-1],'expected 2026-12-05T20 (ist now 20:00)');
const r=C.computeAQI(p.raw); console.log('aqi ok',isFinite(r.aqi[r.n-1]));
try{C.parseOpenMeteo({hourly:{}},now)}catch(e){console.log('bad shape ->',e.message)}
console.log(C.fullLabel('2026-12-05T20:00'),'|',C.fullLabel(C.addHours('2026-12-05T20:00',24)));
