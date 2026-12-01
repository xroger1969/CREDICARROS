'use strict';
const CredicarrosPrivado = (() => {
  const base = 'https://ciyycnjxteqpphgbkneg.supabase.co';
  const anon = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImNpeXljbmp4dGVxcHBoZ2JrbmVnIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzA3MTIwNjcsImV4cCI6MjA4NjI4ODA2N30.3oN0Rl3uo6HCq1wG0soktBUMvfDc-PEyEj_GkNH-NYw';
  const valid = name => /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}\.(pdf|zip)$/.test(name);
  async function enviar(file) {
    const response = await fetch(base+'/functions/v1/credicarros-enviar',{
      method:'POST', headers:{apikey:anon,Authorization:'Bearer '+anon,'Content-Type':file.type,'X-File-Size':String(file.size)}, body:file
    });
    if (!response.ok) throw new Error('Envio indisponível');
    const {name} = await response.json();
    if (!valid(name)) throw new Error('Resposta inválida');
    return new URL('pedido.html#'+name,location.href).href;
  }
  async function descarregar(name,email,password) {
    if (!valid(name)) throw new Error('Ligação inválida.');
    const auth = await fetch(base+'/auth/v1/token?grant_type=password',{method:'POST',
      headers:{apikey:anon,'Content-Type':'application/json'},body:JSON.stringify({email,password}),cache:'no-store'});
    if (!auth.ok) throw new Error('Verifique os dados de acesso da conta AutoValorPT.');
    const session = await auth.json();
    try {
      const file = await fetch(base+'/storage/v1/object/authenticated/credicarros-pedidos/'+name,{
        headers:{apikey:anon,Authorization:'Bearer '+session.access_token},cache:'no-store'});
      if (!file.ok) throw new Error('Pedido expirado, indisponível ou sem acesso nesta conta.');
      return await file.blob();
    } finally {
      await fetch(base+'/auth/v1/logout?scope=local',{method:'POST',headers:{apikey:anon,Authorization:'Bearer '+session.access_token}}).catch(()=>{});
    }
  }
  return {enviar,descarregar,valid};
})();
