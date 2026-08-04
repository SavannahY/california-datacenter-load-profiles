import fs from 'node:fs/promises';
import path from 'node:path';

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const dataDir = path.join(root, 'data', 'generated');
const figDir = path.join(root, 'figures');
await fs.mkdir(dataDir, { recursive: true });
await fs.mkdir(figDir, { recursive: true });

const HOURS = 8760;
const PEAK_MW = 500;
const TARGET_LOAD_FACTOR = 0.90;
const CEC_REQUEST_UTILIZATION = 0.67;

const pad = n => String(n).padStart(2, '0');
const csv = rows => rows.map(r => r.map(v => {
  const s = v == null ? '' : String(v);
  return /[",\n]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s;
}).join(',')).join('\n') + '\n';

const start = new Date(Date.UTC(2025, 0, 1, 0, 0, 0));
const raw = [];
for (let h = 0; h < HOURS; h++) {
  const dt = new Date(start.getTime() + h * 3600_000);
  const day = Math.floor(h / 24);
  const hod = h % 24;
  const dow = dt.getUTCDay();
  const seasonal = 1 + 0.025 * Math.cos(2 * Math.PI * (day - 200) / 365);
  const diurnal = 1 + 0.015 * Math.cos(2 * Math.PI * (hod - 15) / 24);
  const weekend = (dow === 0 || dow === 6) ? 0.995 : 1.0;
  let maintenance = 1.0;
  // Four deterministic 24-hour maintenance windows and one 8-hour monthly window.
  if ([44, 135, 226, 317].includes(day)) maintenance *= 0.65;
  if (day % 30 === 14 && hod >= 1 && hod < 9) maintenance *= 0.80;
  raw.push(seasonal * diurnal * weekend * maintenance);
}

// Bounded linear calibration makes the annual mean exactly 90% of peak,
// the maximum exactly 500 MW, and every hour at least 65% of peak.
const rawMean = raw.reduce((a,b) => a+b, 0) / HOURS;
const rawMax = Math.max(...raw);
const MIN_FRACTION = 0.65;
const meanAt = a => raw.reduce((sum,v)=>sum+Math.max(MIN_FRACTION,1-a*(rawMax-v)),0)/HOURS;
let lo=0, hi=1;
while(meanAt(hi)>TARGET_LOAD_FACTOR) hi*=2;
for(let i=0;i<100;i++){
  const mid=(lo+hi)/2;
  if(meanAt(mid)>TARGET_LOAD_FACTOR) lo=mid; else hi=mid;
}
const calibrationSlope=hi;
const customFraction = raw.map(v => Math.max(MIN_FRACTION,1-calibrationSlope*(rawMax-v)));
const custom = customFraction.map(v => PEAK_MW * v);
const flat = Array(HOURS).fill(PEAK_MW);
const cec = Array(HOURS).fill(PEAK_MW * CEC_REQUEST_UTILIZATION);

const timestamps = Array.from({ length: HOURS }, (_, h) => {
  const dt = new Date(start.getTime() + h * 3600_000);
  return `${dt.getUTCFullYear()}-${pad(dt.getUTCMonth()+1)}-${pad(dt.getUTCDate())} ${pad(dt.getUTCHours())}:00`;
});

function rowsFor(name, values) {
  return [['hour_1_to_8760','timestamp_local_standard_time','load_mw','normalized_to_500mw_peak','profile_id'],
    ...values.map((v,i) => [i+1,timestamps[i],v.toFixed(6),(v/PEAK_MW).toFixed(9),name])];
}

await fs.writeFile(path.join(dataDir, 'flat_500mw_8760.csv'), csv(rowsFor('flat_500mw', flat)));
await fs.writeFile(path.join(dataDir, 'custom_baseload_500mw_peak_lf90_8760.csv'), csv(rowsFor('custom_500mw_peak_lf90', custom)));
await fs.writeFile(path.join(dataDir, 'cec_500mw_request_67pct_flat_8760.csv'), csv(rowsFor('cec_500mw_request_67pct', cec)));

const combined = [['hour_1_to_8760','timestamp_local_standard_time','flat_500mw','custom_500mw_peak_lf90','cec_500mw_request_67pct']];
for (let i=0;i<HOURS;i++) combined.push([i+1,timestamps[i],flat[i].toFixed(6),custom[i].toFixed(6),cec[i].toFixed(6)]);
await fs.writeFile(path.join(dataDir, 'all_profiles_8760.csv'), csv(combined));

const metrics = (id, values, basis, source) => {
  const peak = Math.max(...values);
  const mean = values.reduce((a,b)=>a+b,0)/values.length;
  const min = Math.min(...values);
  const annual = values.reduce((a,b)=>a+b,0);
  return [id,basis,peak.toFixed(6),mean.toFixed(6),min.toFixed(6),(mean/peak).toFixed(9),annual.toFixed(6),(annual/1e6).toFixed(9),source];
};
const summary = [
  ['profile_id','capacity_basis','peak_mw','mean_mw','minimum_mw','load_factor_mean_over_peak','annual_energy_mwh','annual_energy_twh','provenance'],
  metrics('flat_500mw', flat, '500 MW actual modeled load', 'Synthetic screening profile; advisor-requested flat baseload'),
  metrics('custom_500mw_peak_lf90', custom, '500 MW peak actual modeled load', 'Synthetic deterministic profile; documented in README'),
  metrics('cec_500mw_request_67pct', cec, '500 MW requested service capacity', 'Derived scenario using CEC 67% request-utilization assumption; not an observed hourly series'),
];
await fs.writeFile(path.join(dataDir, 'profile_summary.csv'), csv(summary));

function linePath(values, width, height, left, top, minY, maxY) {
  return values.map((v,i) => {
    const x = left + (i/(values.length-1)) * width;
    const y = top + height - ((v-minY)/(maxY-minY))*height;
    return `${i===0?'M':'L'}${x.toFixed(2)},${y.toFixed(2)}`;
  }).join(' ');
}

function svgChart(filename, title, series, yMin, yMax, xLabels) {
  const W=1200,H=620,L=85,T=70,PW=1050,PH=450;
  const colors=['#17365D','#D97706','#2E7D32'];
  const grid=[];
  for(let j=0;j<=5;j++){
    const y=T+PH-j*PH/5;
    const val=yMin+j*(yMax-yMin)/5;
    grid.push(`<line x1="${L}" y1="${y}" x2="${L+PW}" y2="${y}" stroke="#D7DEE7"/><text x="${L-12}" y="${y+5}" text-anchor="end" font-size="16" fill="#4B5563">${val.toFixed(0)}</text>`);
  }
  const paths=series.map((s,i)=>`<path d="${linePath(s.values,PW,PH,L,T,yMin,yMax)}" fill="none" stroke="${colors[i]}" stroke-width="3"/>`).join('');
  const legend=series.map((s,i)=>`<line x1="${L+i*320}" y1="565" x2="${L+35+i*320}" y2="565" stroke="${colors[i]}" stroke-width="5"/><text x="${L+45+i*320}" y="571" font-size="17">${s.name}</text>`).join('');
  const labels=xLabels.map((x,i)=>`<text x="${L+i*PW/(xLabels.length-1)}" y="545" text-anchor="middle" font-size="15" fill="#4B5563">${x}</text>`).join('');
  const svg=`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}"><rect width="100%" height="100%" fill="white"/><text x="${W/2}" y="38" text-anchor="middle" font-size="26" font-family="Arial" font-weight="700" fill="#17365D">${title}</text><text x="22" y="${T+PH/2}" transform="rotate(-90 22 ${T+PH/2})" text-anchor="middle" font-size="17" font-family="Arial">Load (MW)</text>${grid.join('')}<line x1="${L}" y1="${T+PH}" x2="${L+PW}" y2="${T+PH}" stroke="#374151"/>${paths}${labels}${legend}</svg>`;
  return fs.writeFile(path.join(figDir,filename),svg);
}

await svgChart('profiles_first_24h.svg','First 24 Hours — Three Modeling Interpretations',[
  {name:'Flat actual load',values:flat.slice(0,24)},
  {name:'Custom 90% LF',values:custom.slice(0,24)},
  {name:'CEC request × 67%',values:cec.slice(0,24)},
],0,550,['1','4','7','10','13','16','19','22','24']);

const daily = values => Array.from({length:365},(_,d)=>values.slice(d*24,d*24+24).reduce((a,b)=>a+b,0)/24);
await svgChart('profiles_annual_daily_average.svg','Annual Profile — Daily Average Load',[
  {name:'Flat actual load',values:daily(flat)},
  {name:'Custom 90% LF',values:daily(custom)},
  {name:'CEC request × 67%',values:daily(cec)},
],0,550,['Jan','Mar','May','Jul','Sep','Nov','Dec']);

console.log(JSON.stringify({hours:HOURS,customPeakMW:Math.max(...custom),customMeanMW:custom.reduce((a,b)=>a+b,0)/HOURS,customLoadFactor:(custom.reduce((a,b)=>a+b,0)/HOURS)/Math.max(...custom)},null,2));
