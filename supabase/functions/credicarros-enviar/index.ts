import { createClient } from "npm:@supabase/supabase-js@2";
const headers = {
  "Access-Control-Allow-Origin":"https://xroger1969.github.io",
  "Access-Control-Allow-Headers":"authorization, apikey, content-type, x-file-size",
  "Access-Control-Allow-Methods":"POST, OPTIONS",
  "Cache-Control":"no-store"
};
Deno.serve(async req => {
  const reply = (status:number, body?:string) => new Response(body,{status,headers});
  if (req.method === "OPTIONS") return reply(204);
  const bytes = Number(req.headers.get("x-file-size"));
  const type = req.headers.get("content-type");
  if (req.method !== "POST" || !req.body || !Number.isInteger(bytes) || bytes < 5 || bytes > 26*1024*1024) return reply(400);
  const formato = type === "application/pdf" ? "pdf" : type === "application/zip" ? "zip" : "";
  if (!formato) return reply(415);
  const db = createClient(Deno.env.get("SUPABASE_URL")!,Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
  const { data: name, error } = await db.rpc("credicarros_reservar",{bytes,formato});
  if (error || !name) return reply(429);
  const buffer = new Uint8Array(bytes);
  const reader = req.body.getReader();
  let pos = 0;
  while (true) {
    const {value,done} = await reader.read();
    if (done) break;
    if (pos+value.length>bytes) { await reader.cancel(); return reply(413); }
    buffer.set(value,pos); pos+=value.length;
  }
  const signature = formato==="pdf" ? [37,80,68,70,45] : [80,75,3,4];
  if (pos!==bytes || !signature.every((v,i)=>buffer[i]===v)) return reply(400);
  const uploaded = await db.storage.from("credicarros-pedidos").upload(name,buffer,{contentType:type!,cacheControl:"0",upsert:false});
  return uploaded.error ? reply(503) : reply(201,JSON.stringify({name}));
});
