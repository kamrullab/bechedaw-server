const site = "https://bechedaw-kamrullab.vercel.app";
const esc = value => String(value ?? "").replaceAll("&","&amp;").replaceAll("<","&lt;")
  .replaceAll(">","&gt;").replaceAll('"',"&quot;");

export function catalogPage(req, data) {
  const params = new URLSearchParams(req.originalUrl.split("?")[1]);
  const page = Math.max(1, parseInt(params.get("page")) || 1);
  const link = updates => {
    const next = new URLSearchParams(params);
    for (const [key, value] of Object.entries(updates)) next.set(key, value);
    return "?" + esc(next.toString());
  };
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex"><title>Listings API | Bechedaw</title>
<link rel="icon" href="${site}/favicon.svg">
<style>
*{box-sizing:border-box}body{margin:0;background:#f5f8f5;color:#103d34;font:16px/1.5 Arial,sans-serif}
main{width:min(1160px,92%);margin:24px auto}header,nav,form,footer{display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap}
a{text-decoration:none;color:inherit}header a:first-child{display:flex;align-items:center;gap:8px;font-size:24px;font-weight:900;letter-spacing:-1px}
section{margin:22px 0;padding:clamp(20px,4vw,44px);border-radius:24px;background:radial-gradient(circle at 92% 125%,#146554 0 19%,transparent 19.2% 23%,#146554 23.2% 28%,transparent 28.2%),#073e35;color:white}
code{color:#ffdf57}h1{letter-spacing:-.05em;font-size:clamp(28px,4vw,46px);margin:6px 0 18px}
form{max-width:540px;flex-wrap:nowrap;gap:6px}input,button,nav a,footer a{font:inherit;padding:10px 15px;border-radius:12px;border:0}
input{min-width:0;flex:1}button{background:#ffda39;color:#103d34;font-weight:bold;cursor:pointer}nav a,footer a{background:#dcefe6;font-weight:bold;font-size:14px}
ul{list-style:none;padding:0;display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:16px}
li{background:white;border-radius:18px;overflow:hidden;border:1px solid #dfe8e1}li a{display:block;height:100%}
li:hover{border-color:#008369}li img{width:100%;height:180px;object-fit:contain;background:#eff3ee}
article{padding:14px;overflow-wrap:anywhere}small{color:#526961}h2{font-size:18px;margin:5px 0}strong{color:#006953;font-size:20px}footer{margin:24px 0}
@media(max-width:900px){ul{grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}}
@media(max-width:540px){li img{height:120px}article{padding:9px}h2,strong{font-size:15px}header a:first-child{font-size:20px}nav a{padding:8px}header,nav{gap:6px}nav{font-size:13px}}
</style></head><body><main>
<header><a href="${site}"><img src="${site}/favicon.svg" width="32" alt="">Bechedaw</a><a href="${site}/browse">Visit marketplace ↗</a></header>
<section><code>GET /api/listings</code><h1>Explore the catalog</h1>
<form><input type="search" name="q" aria-label="Search listings" placeholder="Search products" value="${esc(params.get("q"))}">
${["category","location","max","min","condition","sort","featured"].filter(k=>params.has(k)).map(k=>`<input type="hidden" name="${k}" value="${esc(params.get(k))}">`).join("")}
<button>Search</button></form></section>
<nav><b>${data.count} listings · Page ${page}</b><a href="${link({format:"json"})}">View JSON ↗</a></nav>
<ul>${data.items.map(x=>{
    const src=x.images?.[0] || "";
    const image=src.startsWith("/") ? site+src : /^https:\/\//i.test(src) ? src : site+"/favicon.svg";
    return `<li><a href="${site}/listing/${encodeURIComponent(x._id)}"><img src="${esc(image)}" alt=""><article>
<small>${esc(x.category)} · ${esc(x.condition)}</small><h2>${esc(x.title)}</h2>
<strong>৳${Number(x.price).toLocaleString("en-US")}</strong><br><small>${esc(x.location)}</small></article></a></li>`;
  }).join("")}</ul>
<footer>${page>1?`<a href="${link({page:page-1})}">← Previous</a>`:""}<a href="/api/listings">All listings</a>
${page*8<data.count?`<a href="${link({page:page+1})}">Next →</a>`:""}</footer>
</main></body></html>`;
}
