export async function drawHistory(token, canvas, note, signal) {
  try {
    if (!/^\d{1,80}$/.test(token || "")) throw Error();
    const url = new URL("https://clob.polymarket.com/prices-history");
    url.search = new URLSearchParams({market:token,interval:"1w",fidelity:"60"}).toString();
    const response = await fetch(url, {credentials:"omit",signal:AbortSignal.any([signal,AbortSignal.timeout(6000)])});
    if (!response.ok) throw Error();
    const data = await response.json();
    const points = data.history.filter(p => Number.isSafeInteger(p.t) && Number.isFinite(p.p) && p.p >= 0 && p.p <= 1).sort((a,b) => a.t-b.t);
    if (points.length < 2 || points.at(-1).t === points[0].t || signal.aborted) throw Error();
    paintPriceHistory(canvas, points);
    const start=points[0].t,end=points.at(-1).t;
    const format = t => new Date(t*1000).toLocaleDateString(undefined,{month:"short",day:"numeric"});
    note.textContent="YES price · " + format(start) + " – " + format(end) + " · Polymarket";
  } catch {
    if (!signal.aborted) note.textContent="Price history unavailable for this contract.";
  }
}

export function paintPriceHistory(canvas,points) {
  const ctx = canvas.getContext("2d");
  const w=canvas.width, h=canvas.height;
  const min=Math.max(0,Math.min(...points.map(p=>p.p))-.015);
  const max=Math.min(1,Math.max(...points.map(p=>p.p))+.015);
  const end=points.at(-1).t, start=points[0].t;
  ctx.strokeStyle="#37343c";
  for (const y of [.2,.5,.8]) {ctx.beginPath();ctx.moveTo(0,h*y);ctx.lineTo(w,h*y);ctx.stroke();}
  ctx.beginPath();
  points.forEach(({t,p},i) => {
    const x=w*(t-start)/(end-start), y=h*(1-(p-min)/(max-min));
    if (i===0) ctx.moveTo(x,y); else ctx.lineTo(x,y);
  });
  ctx.strokeStyle="#4ade80"; ctx.lineWidth=4; ctx.lineJoin="round"; ctx.stroke();
  ctx.lineTo(w,h); ctx.lineTo(0,h); ctx.closePath();
  const gradient=ctx.createLinearGradient(0,0,0,h);
  gradient.addColorStop(0,"#22c55e50"); gradient.addColorStop(1,"#22c55e05");
  ctx.fillStyle=gradient; ctx.fill(); canvas.hidden=false;
}
