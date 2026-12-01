'use strict';
const namePedido = location.hash.slice(1);
const formPedido = document.getElementById('acesso');
const estadoPedido = document.getElementById('estado');
if (!CredicarrosPrivado.valid(namePedido)) {
  formPedido.hidden=true;
  estadoPedido.textContent='Abra a ligação completa que recebeu no WhatsApp.';
}
formPedido.addEventListener('submit',async event=>{
  event.preventDefault();
  const button = document.getElementById('obter');
  if (button.disabled) return;
  button.disabled=true;
  estadoPedido.textContent='A verificar o acesso…';
  const senha = document.getElementById('senha');
  try {
    const blob = await CredicarrosPrivado.descarregar(namePedido,document.getElementById('email').value.trim(),senha.value);
    const link = document.getElementById('ficheiro');
    link.href=URL.createObjectURL(blob);
    link.download=namePedido.endsWith('.zip')?'CREDICARROS-pedido-completo.zip':'CREDICARROS-simulacao.pdf';
    link.hidden=false;
    formPedido.hidden=true;
    estadoPedido.textContent='Confirme a descarga se o Safari pedir. No iPhone, procure o ficheiro na pasta Descargas da app Ficheiros.';
    link.textContent='Descarregar ' + link.download;
    link.click();
  } catch(e) { estadoPedido.textContent=e.message || 'Tente novamente.'; }
  finally { senha.value=''; button.disabled=false; }
});
