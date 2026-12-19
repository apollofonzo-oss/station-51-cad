export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname.startsWith("/api/")) {
      if (request.method === "OPTIONS") return new Response(null,{headers:cors()});
      if (request.method !== "POST") return json({error:"Method not allowed"},405);
      let body; try { body = await request.json(); } catch { return json({error:"Invalid JSON"},400); }
      if (url.pathname === "/api/dispatch") {
        const id=String(body.id ?? "");
        if (!id) return json({error:"Missing incident id"},400);
        const now = new Date();
        const expires = new Date(now.getTime()+60*60*1000).toISOString();
        await env.DB.prepare(`INSERT OR REPLACE INTO incidents (id, call_type, location, address, units, priority, caller_info, created_at, expires_at, status) VALUES (?,?,?,?,?,?,?,?,?,'ACTIVE')`)
          .bind(id,String(body.type||"Incident"),String(body.place||""),String(body.address||""),JSON.stringify(body.units||[]),String(body.priority||"Normal"),String(body.callerInfo||""),now.toISOString(),expires).run();
        await discord(env, {embeds:[{title:`🚨 STATION 51 DISPATCH · ${id}`,color:15158332,fields:[
          {name:"Incident",value:String(body.type||"Incident"),inline:true},
          {name:"Location",value:[body.address,body.place].filter(Boolean).join(" · ")||"Not specified",inline:true},
          {name:"Units",value:(body.units||[]).join(", ")||"Unassigned",inline:false},
          {name:"Priority",value:String(body.priority||"Normal"),inline:true},
          {name:"Response window",value:"60 minutes",inline:true},
          {name:"Caller information",value:String(body.callerInfo||"No additional information").slice(0,900),inline:false}
        ],footer:{text:"Plymouth Township Fire Company · Roleplay CAD"},timestamp:now.toISOString()}]});
        return json({ok:true,expiresAt:expires});
      }
      if (url.pathname === "/api/radio") {
        const msg=String(body.text||"").slice(0,900);
        if (!msg) return json({error:"Empty message"},400);
        await discord(env,{embeds:[{title:"📻 STATION 51 RADIO TRAFFIC",color:3447003,fields:[
          {name:"Channel",value:String(body.channel||"Dispatch 1"),inline:true},
          {name:"From",value:String(body.sender||"CAD"),inline:true},
          {name:"Transmission",value:msg,inline:false}
        ],footer:{text:"Roleplay CAD radio log"},timestamp:new Date().toISOString()}]});
        return json({ok:true});
      }
      return json({error:"Unknown API route"},404);
    }
    return env.ASSETS.fetch(request);
  },
  async scheduled(event, env, ctx) {
    ctx.waitUntil(expireIncidents(env));
  }
};
async function expireIncidents(env) {
  const now=new Date().toISOString();
  const due=await env.DB.prepare("SELECT id,call_type,location,address,units FROM incidents WHERE status='ACTIVE' AND expires_at <= ?").bind(now).all();
  for (const c of due.results||[]) {
    await discord(env,{embeds:[{title:`⌛ STATION 51 · INCIDENT CLOSED · ${c.id}`,color:9807270,description:"County units have taken care of the incident. Station 51 response is no longer required.",fields:[
      {name:"Incident",value:String(c.call_type),inline:true},
      {name:"Location",value:[c.address,c.location].filter(Boolean).join(" · ")||"Not specified",inline:true},
      {name:"Assigned units",value:(()=>{try{return JSON.parse(c.units).join(", ")}catch{return "Not recorded"}})(),inline:false}
    ],footer:{text:"Automatically closed after the 60-minute response window"},timestamp:new Date().toISOString()}]});
    await env.DB.prepare("UPDATE incidents SET status='EXPIRED' WHERE id=?").bind(c.id).run();
  }
}
async function discord(env,payload) {
  if (!env.DISCORD_WEBHOOK_URL) throw new Error("DISCORD_WEBHOOK_URL secret is not configured");
  const res=await fetch(env.DISCORD_WEBHOOK_URL,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(payload)});
  if (!res.ok) throw new Error(`Discord webhook returned ${res.status}`);
}
function json(data,status=200){return new Response(JSON.stringify(data),{status,headers:{"Content-Type":"application/json",...cors()}})}
function cors(){return {"Access-Control-Allow-Origin":"*","Access-Control-Allow-Methods":"POST,OPTIONS","Access-Control-Allow-Headers":"Content-Type"}}
