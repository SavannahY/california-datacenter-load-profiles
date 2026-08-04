import fs from 'node:fs/promises';
import path from 'node:path';

const root=path.resolve(path.dirname(new URL(import.meta.url).pathname),'..');
const file=await fs.readFile(path.join(root,'data/generated/all_profiles_8760.csv'),'utf8');
const lines=file.trim().split(/\r?\n/);
if(lines.length!==8761) throw new Error(`Expected header + 8760 rows; found ${lines.length}`);
const rows=lines.slice(1).map(line=>line.split(','));
const values=column=>rows.map(r=>Number(r[column]));
const check=(name,v,expectedPeak,expectedMean,expectedMinFloor)=>{
  if(v.some(x=>!Number.isFinite(x))) throw new Error(`${name}: non-numeric value`);
  const peak=Math.max(...v), mean=v.reduce((a,b)=>a+b,0)/v.length, min=Math.min(...v);
  if(Math.abs(peak-expectedPeak)>1e-5) throw new Error(`${name}: peak ${peak}`);
  if(Math.abs(mean-expectedMean)>1e-5) throw new Error(`${name}: mean ${mean}`);
  if(min<expectedMinFloor-1e-5) throw new Error(`${name}: minimum ${min}`);
  return {name,peak,mean,min,annualMWh:mean*8760};
};
const results=[
  check('flat_500mw',values(2),500,500,500),
  check('custom_500mw_peak_lf90',values(3),500,450,325),
  check('cec_500mw_request_67pct',values(4),335,335,335),
];
console.log(JSON.stringify({rows:rows.length,profiles:results},null,2));
