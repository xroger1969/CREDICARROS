import { createClient } from "npm:@supabase/supabase-js@2";
Deno.serve(async req => {
  const secret = req.headers.get("x-cron-secret");
  if (req.method !== "POST" || !secret || secret.length !== 64) return new Response(null,{status:403});
  const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
  const { data, error } = await db.rpc("credicarros_expirados",{ segredo: secret });
  if (error) return new Response(null,{status:403});
  if (data.length) {
    const result = await db.storage.from("credicarros-pedidos").remove(data.map((row: {nome:string}) => row.nome));
    if (result.error) return new Response(null,{status:503});
  }
  return new Response(null,{status:204});
});
