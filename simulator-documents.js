
// Documents are held only in the current dialog's memory.
// Files are never posted to the credit API, CRM, Make or GitHub.
(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const sheet = $('documentsSheet');
  const opener = $('contactOpen');
  const nameInput = $('documentsName');
  const phoneField = document.createElement('div');
  phoneField.className = 'field documents-name';
  const phoneLabel = document.createElement('label');
  phoneLabel.htmlFor = 'documentsPhone';
  phoneLabel.textContent = 'Telemóvel';
  const phoneInput = document.createElement('input');
  phoneInput.id = 'documentsPhone'; phoneInput.type = 'tel';
  phoneInput.autocomplete = 'tel'; phoneInput.inputMode = 'tel';
  phoneInput.maxLength = 32; phoneInput.placeholder = 'O seu número de telemóvel';
  phoneField.append(phoneLabel,phoneInput);
  nameInput.closest('.field').after(phoneField);
  nameInput.closest('.field').querySelector('label').textContent = 'Nome';
  const contactReady = () => Boolean(nameInput.value.trim() && normalizePhone(phoneInput.value.trim()).length >= 9 && $('consentimentoWhatsApp').checked && getInterestVehicle()?.name);
  const pdfName = 'CREDICARROS-simulacao.pdf';
  const zipName = 'CREDICARROS-pedido-completo.zip';
  const attachmentBytes = new WeakMap();
  const chatLink = $('documentsChatLink');
  let lastHandoff = null;
  const feedback = $('documentsFeedback');
  const share = $('documentsShare');
  const download = $('documentsDownload');
  const packageBtn = $('documentsPackage');
  let dialogVersion = 0;
  let documentOpener = opener;
  const whatsApp = $('documentsWhatsApp');
  const refresh = $('documentsRefresh');
  const idConsent = $('documentsIdConsent');
  const idAlternative = $('documentsAlternative');
  const identityReady = () => filesByCategory.get('identity').length > 0 ? idConsent.checked : idAlternative.checked;
  const maxFile = 10 * 1024 * 1024;
  const maxTotal = 25 * 1024 * 1024;
  const maxCount = 20;
  const allowed = /\.(pdf|jpe?g|png|heic|heif)$/i;
  const categories = [
    ['identity','Documento de identificação · obrigatório','Cartão de Cidadão ou documento equivalente. Anexe apenas se autorizar a cópia; em alternativa, confirme a identidade presencialmente.'],
    ['iban','Comprovativo de IBAN','Documento bancário que identifique o titular.'],
    ['income','Comprovativos de rendimentos','Os três últimos recibos de vencimento, ou equivalente.'],
    ['tax','Última declaração de IRS','Ou comprovativo/código de validação, quando aplicável.'],
    ['address','Comprovativo de morada','Por exemplo, fatura recente de água, luz ou telecomunicações.'],
    ['other','Outros documentos','Apenas se solicitados para esta análise.']
  ];
  const filesByCategory = new Map(categories.map(([id]) => [id, []]));
  const views = new Map();
  let sharing = false;
  const allFiles = () => [...filesByCategory.values()].flat();
  const totalBytes = () => allFiles().reduce((n,f) => n + f.size,0);
  const sizeLabel = n => (n / 1024 / 1024).toLocaleString('pt-PT',{maximumFractionDigits:2}) + ' MB';
  const say = s => { feedback.textContent = s; };
  const clean = s => String(s ?? '').replace(/[\u0000-\u001f\u007f]/g,' ').replace(/\s+/g,' ').trim();
  const current = () => typeof calcSimulacao === 'function' ? calcSimulacao() : {valida:false};
  function context(sim) {
    return sim.arredondado
      ? formatEUR(sim.montanteReferencia) + ' de referência · ' + sim.meses + ' meses (pedido: ' + formatEUR(sim.montante) + ')'
      : formatEUR(sim.montante) + ' financiados · ' + sim.meses + ' meses';
  }
  function quoteLines(sim, linkMode = 'url') {
    const q = sim.quote;
    const vehicle = getInterestVehicle();
    return [
      'CREDICARROS — Pedido de financiamento',
      'Simulação indicativa, não constitui aprovação de crédito.',
      '',
      ...(nameInput.value.trim() ? ['Nome: ' + clean(nameInput.value)] : []),
      ...(phoneInput.value.trim() ? ['Telemóvel: ' + clean(phoneInput.value)] : []),
      ...catalogueVehicleLines(vehicle, linkMode),
      'Tipo de crédito: ' + (q.vehicleType === 'new' ? 'Viatura nova' : 'Viatura usada'),
      ...(!vehicle || sim.ano !== vehicle.year ? ['Ano indicado na simulação: ' + (sim.ano || 'Não indicado')] : []),
      'Preço da simulação: ' + formatEUR(Number(pvp.value)),
      'Entrada: ' + formatEUR(Number(entrada.value || 0)),
      'Montante a financiar: ' + formatEUR(sim.montante),
      ...(sim.arredondado ? ['Montante de referência: ' + formatEUR(sim.montanteReferencia), 'Valores financeiros de referência, não exatos para o montante pedido.'] : []),
      'Prazo: ' + sim.meses + ' meses',
      (sim.arredondado ? 'Mensalidade de referência: ' : 'Mensalidade estimada: ') + q.display.payment,
      'TAN: ' + q.display.tan,
      'TAEG: ' + q.display.taeg,
      'MTIC: ' + q.display.mtic,
      'Consulta: ' + dateFormatter.format(new Date(q.retrievedAt)),
      '',
      ...(idAlternative.checked && !filesByCategory.get('identity').length ? ['Identidade: a confirmar presencialmente com o consultor.',''] : []),
      'Documentos selecionados:',
      ...categories.filter(([id]) => filesByCategory.get(id).length).flatMap(([id,label]) => [label + ': ' + filesByCategory.get(id).length, ...(linkMode === 'pdf' ? filesByCategory.get(id).map(f => '  - ' + clean(f.name)) : [])]),
      ...(allFiles().length ? [] : ['Sem anexos selecionados.']),
      '',
      'A proposta final confirma todas as condições do financiamento.'
    ];
  }
  // Create a paginated WinAnsi PDF entirely in the browser, with a clickable original-ad link.
  // Escape every string and emit only ASCII PDF syntax, so byte offsets are exact.
  function pdfEscape(text) {
    return [...clean(text).replace(/—|–/g,'-')].map(c => {
      const n = c === '€' ? 128 : c.charCodeAt(0);
      if (c === '(' || c === ')' || c === '\\') return '\\' + c;
      if (n >= 32 && n <= 126) return c;
      if (n >= 128 && n <= 255) return '\\' + n.toString(8).padStart(3,'0');
      return '?';
    }).join('');
  }
  function wrapLine(line) {
    const words = clean(line).split(' ');
    const rows = [];
    let row = '';
    for (const word of words) {
      if (row && row.length + word.length + 1 > 68) { rows.push(row); row = ''; }
      if (word.length > 68) {
        if (row) { rows.push(row); row = ''; }
        for (let i=0;i<word.length;i+=68) rows.push(word.slice(i,i+68));
      } else row += (row ? ' ' : '') + word;
    }
    if (row || !rows.length) rows.push(row);
    return rows;
  }
  function simulationPDF(sim) {
    const vehicle = getInterestVehicle();
    const lines = quoteLines(sim, 'pdf').flatMap(wrapLine);
    const objects = [
      '<< /Type /Catalog /Pages 2 0 R >>',
      '',
      '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>'
    ];
    const pageIds = [];
    for (let start=0; start<lines.length; start+=36) {
      const rows = lines.slice(start, start+36);
      const pageId = objects.length+1, contentId = pageId+1;
      const linkIndex = vehicle?.url ? rows.indexOf('Anúncio original: abrir ligação') : -1;
      const annotationId = linkIndex >= 0 ? pageId+2 : null;
      const stream = rows.map((line,i) => {
        const heading = start+i===0;
        const isLink = i===linkIndex;
        return (isLink ? '0.03 0.3 0.75 rg ' : '0 0 0 rg ') + 'BT /F1 ' + (heading?16:11) +
          ' Tf 1 0 0 1 46 ' + (790-i*19) + ' Tm (' + pdfEscape(line) + ') Tj ET';
      }).join('\n') + '\n';
      pageIds.push(pageId);
      objects.push('<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 3 0 R >> >> /Contents ' + contentId + ' 0 R' +
        (annotationId ? ' /Annots [' + annotationId + ' 0 R]' : '') + ' >>');
      objects.push('<< /Length ' + stream.length + ' >>\nstream\n' + stream + 'endstream');
      if (annotationId) {
        const y = 790-linkIndex*19;
        objects.push('<< /Type /Annot /Subtype /Link /Rect [46 ' + (y-4) + ' 310 ' + (y+12) +
          '] /Border [0 0 0] /A << /S /URI /URI (' + pdfEscape(vehicle.url) + ') >> >>');
      }
    }
    objects[1] = '<< /Type /Pages /Kids [' + pageIds.map(id=>id+' 0 R').join(' ') + '] /Count ' + pageIds.length + ' >>';
    let pdf = '%PDF-1.4\n';
    const offsets = [0];
    objects.forEach((obj,i) => { offsets.push(pdf.length); pdf += (i+1) + ' 0 obj\n' + obj + '\nendobj\n'; });
    const xref = pdf.length;
    pdf += 'xref\n0 ' + offsets.length + '\n0000000000 65535 f \n' + offsets.slice(1).map(n => String(n).padStart(10,'0') + ' 00000 n \n').join('') + 'trailer\n<< /Size ' + offsets.length + ' /Root 1 0 R >>\nstartxref\n' + xref + '\n%%EOF\n';
    return pdf;
  }

  function packageKey(sim) {
    return sim.valida ? JSON.stringify([quoteLines(sim), idConsent.checked, idAlternative.checked,
      categories.map(([id]) => filesByCategory.get(id).map(f=>[f.name,f.size,f.lastModified]))]) : '';
  }
  function canShareFiles(files) {
    try { return typeof navigator.share === 'function' && typeof navigator.canShare === 'function' && navigator.canShare({files}); }
    catch (_) { return false; }
  }
  function sync() {
    const sim = current();
    $('quoteContext').textContent = sim.valida ? context(sim) : '';
    $('documentsPayment').textContent = sim.valida ? sim.quote.display.payment + ' / mês' : '—';
    const vehicle = getInterestVehicle();
    $('documentsQuoteInfo').textContent = sim.valida ? (vehicle ? vehicle.name + ' · ' : 'Viatura por indicar · ') + context(sim) + ' · TAEG ' + sim.quote.display.taeg : 'Faça ou atualize a simulação antes de partilhar.';
    refresh.hidden = sim.valida || $('refreshBtn').disabled || !$('pvp').value.trim();
    const identity = filesByCategory.get('identity').length > 0;
    $('documentsIdConsentWrap').hidden = !identity;
    if (!identity) idConsent.checked = false;
    if (identity) idAlternative.checked = false;
    $('documentsAlternativeWrap').hidden = identity;
    const status = $('documentsIdentityStatus');
    status.textContent = identity ? (idConsent.checked ? 'Documento de identificação selecionado.' : 'Confirme a autorização para partilhar a cópia.') : (idAlternative.checked ? 'Identificação pendente de verificação presencial.' : 'Anexe o documento de identificação ou escolha a verificação presencial.');
    status.dataset.ready = String(identityReady());
    const files = allFiles();
    const count = files.length;
    const valid = sheet.open && sim.valida && identityReady() && contactReady();
    const reading = files.some(file => !attachmentBytes.has(file));
    const failed = files.some(file => attachmentBytes.get(file) === null);
    const ready = valid && !reading && !failed && !sharing;
    whatsApp.disabled = !ready;
    whatsApp.textContent = reading ? 'A preparar anexos…' : count
      ? 'Partilhar pedido com documentos'
      : 'Guardar PDF e abrir WhatsApp do Carlos';
    $('documentsInstructions').textContent = failed
      ? 'Não foi possível ler um dos anexos. Retire-o e volte a selecioná-lo.'
      : count
        ? 'Escolha WhatsApp e depois Carlos (+351 918 404 101). Confirme o ficheiro na pré-visualização antes de enviar. O resumo segue também dentro do PDF.'
        : 'Na conversa com o Carlos, escolha «Documento» e anexe o PDF guardado antes de enviar.';
    if (lastHandoff && (!valid || lastHandoff.key !== packageKey(sim))) lastHandoff = null;
    $('documentsRecovery').hidden = !lastHandoff;
    if (!lastHandoff) chatLink.removeAttribute('href');
    download.disabled = !ready;
    download.textContent = count ? 'Guardar ZIP com todos os documentos' : 'Voltar a guardar o PDF';
    $('documentsCounter').textContent = count + (count===1?' ficheiro selecionado':' ficheiros selecionados') + (count?' · '+sizeLabel(totalBytes()):'');
    $('documentsOtherOptions').hidden = typeof navigator.share !== 'function' || typeof navigator.canShare !== 'function';
    share.disabled = !valid || sharing;
    share.textContent = count ? 'Partilhar PDF e anexos noutra aplicação' : 'Partilhar PDF noutra aplicação';
    packageBtn.hidden = !count;
    packageBtn.disabled = !ready;
  }
  function renderFiles(id) {
    const list = views.get(id);
    list.replaceChildren();
    for (const f of filesByCategory.get(id)) {
      const row = document.createElement('li');
      row.className = 'documents-file';
      const text = document.createElement('span');
      text.textContent = f.name + ' · ' + sizeLabel(f.size);
      const remove = document.createElement('button');
      remove.type = 'button'; remove.textContent = '×';
      remove.setAttribute('aria-label','Retirar ' + f.name);
      remove.addEventListener('click',() => {
        filesByCategory.set(id,filesByCategory.get(id).filter(x=>x!==f));
        if(id==='identity') idConsent.checked=false;
        lastHandoff = null; renderFiles(id); say(''); sync();
      });
      row.append(text,remove); list.append(row);
    }
  }
  function addFiles(id, selected) {
    const errors = [];
    const target = filesByCategory.get(id);
    for (const f of selected) {
      if (!allowed.test(f.name) || f.size === 0) {errors.push(f.name+': formato não suportado ou ficheiro vazio.');continue;}
      if (f.size > maxFile || totalBytes()+f.size > maxTotal || allFiles().length >= maxCount) {errors.push(f.name+': excede os limites de tamanho ou quantidade.');continue;}
      if (allFiles().some(x=>x.name===f.name&&x.size===f.size&&x.lastModified===f.lastModified)) {errors.push(f.name+': já selecionado.');continue;}
      target.push(f);
      // Read once on selection so saving and opening WhatsApp can use the same tap.
      f.arrayBuffer().then(buffer => {
        attachmentBytes.set(f, new Uint8Array(buffer));
      }).catch(() => {
        attachmentBytes.set(f, null);
      }).finally(() => {
        if (filesByCategory.get(id).includes(f)) sync();
      });
      if(id==='identity') idConsent.checked=false;
    }
    lastHandoff = null; renderFiles(id); say(errors.join(' ')); sync();
  }
  for (const [id,label,description] of categories) {
    const item=document.createElement('section'); item.className='documents-item';
    if (id==='identity') item.classList.add('documents-required');
    const head=document.createElement('div'); head.className='documents-item-head';
    const info=document.createElement('div'); info.className='documents-item-info';
    const title=document.createElement('strong'); title.textContent=label;
    const detail=document.createElement('small'); detail.textContent=description;
    info.append(title,detail);
    const picker=document.createElement('label'); picker.className='documents-picker';
    picker.append(document.createTextNode('Anexar'));
    const input=document.createElement('input'); input.type='file'; input.multiple=true;
    input.accept='.pdf,.jpg,.jpeg,.png,.heic,.heif,application/pdf,image/jpeg,image/png,image/heic,image/heif';
    input.setAttribute('aria-label','Anexar: '+label);
    input.addEventListener('change',()=>{addFiles(id,Array.from(input.files||[]));input.value='';});
    picker.append(input); head.append(info,picker);
    const list=document.createElement('ul'); list.className='documents-files'; views.set(id,list);
    item.append(head,list); $('documentsList').append(item);
  }
  function checkedSimulation(requireConsent=true) {
    const sim=current();
    if (!sim.valida) {say('A simulação expirou. Atualize os valores antes de continuar.');sync();return null;}
    if (requireConsent && !contactReady()) {say('Confirme a viatura de interesse, os contactos e a autorização de contacto.');sync();return null;}
    if (requireConsent && !identityReady()) {say('Anexe o documento de identificação e autorize a cópia, ou escolha a verificação presencial.');sync();return null;}
    return sim;
  }
  function saveFile(file) {
    const url = URL.createObjectURL(file);
    const a = document.createElement('a');
    a.href = url; a.download = file.name; document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  }
  function buildHandoffFile(sim) {
    const pdf = simulationPDF(sim);
    if (!allFiles().length) return new File([pdf], pdfName, {type:'application/pdf'});
    const entries = [{name:pdfName, bytes:new TextEncoder().encode(pdf)}];
    for (const [category, files] of filesByCategory) {
      files.forEach((file, index) => {
        const name = file.name.replace(/[\u0000-\u001f\u007f<>:"/\\|?*]/g,'_').slice(0,120) || 'documento';
        const bytes = attachmentBytes.get(file);
        if (!bytes) throw new Error('Anexo indisponível');
        entries.push({name:'documentos/'+category+'/'+(index+1)+'-'+name, bytes});
      });
    }
    return new File([window.CredicarrosArchive.build(entries)], zipName, {type:'application/zip'});
  }
  async function shareFiles(files, text = '') {
    const version = dialogVersion;
    if (!canShareFiles(files)) {
      say('Esta opção de partilha está indisponível. Use o botão para guardar o ficheiro e abrir o WhatsApp do Carlos.');
      return;
    }
    sharing=true;sync();say('');
    try {
      await navigator.share(text ? {files, text} : {files});
      if (sheet.open && version === dialogVersion) say('Confirme os ficheiros e o destinatário na aplicação que escolheu.');
    } catch (e) {
      if (sheet.open && version === dialogVersion) say(e.name==='AbortError'?'Partilha cancelada. Os documentos continuam selecionados.':'Não foi possível partilhar. Pode guardar o ficheiro e abrir o WhatsApp do Carlos.');
    } finally {sharing=false;sync();}
  }
  share.addEventListener('click', () => {
    const sim = checkedSimulation();
    if (!sim || sharing) return;
    const pdf = new File([simulationPDF(sim)], pdfName, {type:'application/pdf'});
    shareFiles([pdf, ...allFiles()]);
  });
  packageBtn.addEventListener('click', () => {
    const sim = checkedSimulation();
    if (!sim || packageBtn.disabled) return;
    try { shareFiles([buildHandoffFile(sim)]); }
    catch { say('Não foi possível reunir os ficheiros. Volte a selecionar os anexos.'); }
  });
  download.addEventListener('click', () => {
    const sim = checkedSimulation();
    if (sim && lastHandoff && lastHandoff.key === packageKey(sim)) saveFile(lastHandoff.file);
  });
  whatsApp.addEventListener('click', () => {
    const sim = checkedSimulation();
    if (!sim || whatsApp.disabled) return;
    try {
      const file = buildHandoffFile(sim);
      const message = ['Olá Carlos, gostaria de avançar com o pedido de financiamento.', '', ...quoteLines(sim), ''].join('\n');
      chatLink.href = 'https://wa.me/' + WHATSAPP_PHONE + '?text=' + encodeURIComponent(message);
      lastHandoff = {key:packageKey(sim), file};
      sync();
      if (allFiles().length) {
        const files = canShareFiles([file]) ? [file] : [
          new File([simulationPDF(sim)], pdfName, {type:'application/pdf'}), ...allFiles()
        ];
        if (canShareFiles(files)) {
          shareFiles(files, message);
        } else {
          say('Este navegador exige envio manual. Guarde o ZIP abaixo, abra a conversa e anexe o ZIP antes de enviar.');
        }
        return;
      }
      say('Se precisar, pode voltar a guardar o ficheiro ou abrir apenas a conversa abaixo.');
      saveFile(file);
      // Keep navigation inside the original user gesture, including on iOS.
      chatLink.click();
    } catch {
      say('Não foi possível concluir este passo. Verifique os anexos e tente novamente.');
    }
  });
  function openDocuments(event) {
    if (sheet.open || sharing) return;
    documentOpener = event?.currentTarget || opener;
    dialogVersion += 1;
    lastHandoff=null;
    $('documentsOtherOptions').open = false;
    nameInput.value = $('clienteNome').value.trim().slice(0,100);
    phoneInput.value = $('clienteTelefone').value.trim().slice(0,32);
    say(''); sheet.showModal(); sheet.scrollTop=0; document.body.classList.add('sheet-open'); sync();
  }
  // Compatibility with a previously cached page; the current page has one entry point.
  $('documentsOpen')?.addEventListener('click',()=>$('contactOpen').click());
  $('dockDocuments')?.addEventListener('click',()=>$('contactOpen').click());
  $('contactDocuments').addEventListener('click',() => {
    if (sharing || $('leadBtn').disabled) return;
    const contact = $('contactSheet');
    if (!contact.open) return;
    const payload = getLeadPayload();
    if (!validateLead(payload)) return;
    contact.addEventListener('close',()=>{openDocuments();},{once:true});
    contact.close();
  });
  $('documentsClose').addEventListener('click',()=>sheet.close());
  sheet.addEventListener('close',()=>{
    dialogVersion += 1;
    filesByCategory.forEach((_,id)=>{filesByCategory.set(id,[]);renderFiles(id);});
    lastHandoff=null;
    nameInput.value='';phoneInput.value='';idConsent.checked=false;idAlternative.checked=false;say('');
    document.body.classList.remove('sheet-open');sync();(documentOpener.closest('[hidden]') ? opener : documentOpener).focus({preventScroll:true});
  });
  [nameInput,phoneInput].forEach(input=>input.addEventListener('input',()=>{lastHandoff=null;say('');sync();}));
  idConsent.addEventListener('change',()=>{lastHandoff=null;say('');sync();});
  idAlternative.addEventListener('change',()=>{lastHandoff=null;say('');sync();});
  refresh.addEventListener('click',()=>{$('refreshBtn').click();sync();});
  const updates=new MutationObserver(sync);
  for(const id of ['prestacaoResumo','quoteStatus'])updates.observe($(id),{childList:true,subtree:true,characterData:true,attributes:true,attributeFilter:['data-state']});
  updates.observe($('refreshBtn'),{attributes:true,attributeFilter:['disabled']});
  for(const id of ['pvp','entrada','prazo','tipoViatura'])$(id).addEventListener('input',sync);
  $('tipoViatura').addEventListener('change',sync);
  window.addEventListener('pageshow',sync);
  sync();
})();
