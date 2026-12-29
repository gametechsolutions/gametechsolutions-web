/* GTS — Configurador V3. Conserva los controles y eventos originales. */
(() => {
  'use strict';
  const money = n => new Intl.NumberFormat('es-MX', {style:'currency', currency:'MXN', maximumFractionDigits:2, minimumFractionDigits:0}).format(n);
  function init({ctxAPI, consoleData, editFirmware}) {
    if (window.CONSOLE_CONFIG?.code !== 'PS4' || !window.GTSServicePricing) return null;
    const modelStep = document.getElementById('modelsContainer')?.closest('section');
    const serviceStep = document.getElementById('servicesContainer')?.closest('section');
    const storageStep = document.getElementById('storageSection');
    const button = document.getElementById('continueBtn');
    const oldAction = button?.closest('.action-bar');
    const parent = modelStep?.parentElement;
    if (!parent || !serviceStep || !storageStep || !button || !oldAction || serviceStep.parentElement !== parent || storageStep.parentElement !== parent) return null;
    const layout = document.createElement('div');
    layout.className = 'gts-configurator-v3';
    const main = document.createElement('div');
    main.className = 'gts-v3-main';
    const aside = document.createElement('aside');
    aside.className = 'gts-v3-summary';
    aside.setAttribute('aria-label','Resumen de tu solicitud');
    aside.innerHTML = `
      <div class="gts-v3-summary-head"><h2>Tu solicitud</h2><button type="button" class="gts-v3-expand" aria-expanded="false" aria-controls="gtsV3Details">Ver detalle <span aria-hidden="true">⌃</span></button></div>
      <div id="gtsV3Details" class="gts-v3-details">
        <div class="gts-v3-model"><span>Modelo seleccionado</span><strong data-v3-model></strong></div>
        <div class="gts-v3-lines" data-v3-lines></div>
      </div>
      <div class="gts-v3-total" aria-live="polite"><div><span data-v3-total-label>Total estimado</span><small data-v3-count></small></div><strong data-v3-total></strong></div>
      <p class="gts-v3-status" data-v3-status role="status"></p>
      <div class="gts-v3-action"></div>
      <p class="gts-v3-footnote">El importe final está sujeto a revisión del equipo.</p>`;
    parent.insertBefore(layout,modelStep);
    layout.append(main,aside);
    [modelStep,serviceStep].forEach((step,i)=>{
      main.append(step);
      const title = step.querySelector('h2');
      if (title) {const number = document.createElement('span');number.className='gts-v3-step-number';number.textContent=`0${i+1}`;title.prepend(number);}
    });
    // Reutiliza el selector original (mismos IDs, radios y eventos).
    const serviceList = document.getElementById('servicesContainer');
    const storageTitle = storageStep.querySelector('h2');
    storageTitle.textContent = 'Selecciona la capacidad';
    storageTitle.id = 'gtsV3StorageTitle';
    storageStep.setAttribute('aria-labelledby',storageTitle.id);
    storageStep.classList.add('gts-v3-storage-panel');
    storageStep.removeAttribute('data-step');
    storageStep.style.display = 'none';
    serviceList.append(storageStep);
    const storageIds = new Set(['games_only','storage_with_games','hdd_ofw_install']);
    const serviceCards = new Map();
    for (const service of consoleData.services || []) {
      if (!storageIds.has(service.id) && service.id !== 'goldhen_install') continue;
      const toggle = [...serviceList.querySelectorAll('.service-toggle-btn')].find(el=>el.dataset.id===service.id);
      const card = toggle?.closest('.service-row');
      if (!card) continue;
      const price = card.querySelector('.service-price-label');
      const note = card.querySelector('.service-price-note');
      const detail = document.createElement('div');
      detail.className = 'gts-v3-service-detail';
      detail.hidden = true;
      const copy = document.createElement('div');
      const label = document.createElement('strong');
      const description = document.createElement('small');
      copy.append(label,description);
      const edit = document.createElement('button');
      edit.type = 'button';
      edit.className = 'btn btn-small gts-v3-edit ' + (storageIds.has(service.id) ? 'gts-v3-edit-storage' : 'gts-v3-edit-firmware');
      edit.setAttribute('aria-controls',storageIds.has(service.id) ? 'storageSection' : 'firmwareSection');
      edit.onclick = event => {
        event.stopPropagation();
        if (storageIds.has(service.id)) {
          storageExpanded = !storageExpanded;
          refresh();
        } else if (isFirmwareOpen()) {
          document.getElementById('cancelFirmwareBtn')?.click();
        } else {
          editFirmware?.(service,card);
        }
      };
      detail.append(copy,edit);
      card.append(detail);
      serviceCards.set(service.id,{service,card,price,note,basePrice:price?.textContent||'',baseNote:note?.textContent||'',detail,label,description,edit});
    }
    let activeStorageId = null;
    let activeCapacity = null;
    let storageExpanded = false;
    function isFirmwareOpen() {
      const panel = document.getElementById('firmwareSection');
      return Boolean(panel && !panel.classList.contains('hidden'));
    }
    function syncOptions(ctx,result,{storageConfirmed=false}={}) {
      const active = result.rows.find(row=>storageIds.has(row.id));
      const entry = active && serviceCards.get(active.id);
      const configured = Boolean(entry && active.price !== null && ctx.storage?.label);
      const capacity = configured ? ctx.storage.label : null;
      if (activeStorageId !== (active?.id||null) || activeCapacity !== capacity) {
        activeStorageId = active?.id||null;
        activeCapacity = capacity;
        storageExpanded = Boolean(entry && !configured);
      }
      if (entry && !configured) storageExpanded = true;
      if (configured && storageConfirmed) storageExpanded = false;
      const mode = entry?.service.storageMode;
      const config = consoleData.storageOptions?.[mode];
      const showStorage = Boolean(entry && config?.sizes && storageExpanded);
      if (entry && entry.card.nextElementSibling !== storageStep) entry.card.after(storageStep);
      storageStep.style.display = showStorage ? 'grid' : 'none';
      for (const [id,item] of serviceCards) {
        const row = result.rows.find(r=>r.id===id);
        if (storageIds.has(id)) {
          const isConfigured = configured && id===active.id;
          const open = showStorage && id===active.id;
          if (item.price) item.price.textContent = isConfigured ? `${money(row.price)} MXN` : item.basePrice;
          if (item.note) item.note.textContent = isConfigured ? 'Precio del servicio' : item.baseNote;
          item.detail.hidden = !isConfigured;
          if (isConfigured) {
            item.label.textContent = capacity;
            const size = String(parseInt(capacity,10));
            const games = config?.sizes?.[size]?.gamesIncluded;
            item.description.textContent = (config?.label || 'Almacenamiento seleccionado') + (games ? ` · ≈ ${games} juegos` : '');
          }
          item.edit.textContent = open ? 'Cerrar' : 'Cambiar';
          item.edit.setAttribute('aria-expanded',String(open));
          item.edit.setAttribute('aria-label',`${open?'Cerrar selector de':'Cambiar capacidad de'} ${item.service.name}`);
        } else {
          const selected = Boolean(row && ctx.firmware?.serviceId===id);
          item.detail.hidden = !selected || !editFirmware;
          item.label.textContent = selected ? `Firmware: ${ctx.firmware.label}` : '';
          item.description.textContent = 'Versión seleccionada';
          const open = selected && isFirmwareOpen();
          item.edit.textContent = open ? 'Cerrar' : 'Cambiar';
          item.edit.setAttribute('aria-expanded',String(open));
          item.edit.setAttribute('aria-label',open ? 'Cancelar cambio de firmware' : 'Cambiar firmware de GoldHEN');
        }
      }
      if (configured && storageConfirmed) entry.edit.focus();
    }
    aside.querySelector('.gts-v3-action').append(button);
    oldAction.hidden = true;
    parent.classList.add('gts-v3-page');
    const expand = aside.querySelector('.gts-v3-expand');
    expand.onclick = () => {
      const open = aside.classList.toggle('is-expanded');
      expand.setAttribute('aria-expanded',String(open));
      expand.firstChild.textContent = open ? 'Ocultar detalle ' : 'Ver detalle ';
    };
    const set = (key,value) => {aside.querySelector(`[data-v3-${key}]`).textContent=value;};
    function refresh(options = {}) {
      const ctx = ctxAPI.load();
      const result = window.GTSServicePricing.calculate(ctx,consoleData);
      syncOptions(ctx,result,options);
      const firmwareOpen = isFirmwareOpen();
      const ready = result.complete && !firmwareOpen;
      set('model',ctx.model?.variant?.name || document.querySelector('#modelsContainer .model-choice[aria-pressed="true"] h3')?.textContent || ctx.model?.description || 'Sin seleccionar');
      const lines = aside.querySelector('[data-v3-lines]');
      lines.replaceChildren();
      for (const row of result.rows) {
        const line = document.createElement('div');line.className='gts-v3-line';
        const copy=document.createElement('div');const name=document.createElement('span');name.textContent=row.name;copy.append(name);
        if(row.detail){const detail=document.createElement('small');detail.textContent=row.detail;copy.append(detail);}
        const price=document.createElement('strong');price.textContent=row.price===null?'Pendiente':money(row.price);line.append(copy,price);lines.append(line);
      }
      if (!result.rows.length) {const empty=document.createElement('p');empty.className='gts-v3-empty';empty.textContent='Agrega los servicios que necesitas.';lines.append(empty);}
      set('total-label',ready || !result.rows.length ? 'Total estimado' : 'Subtotal confirmado');
      set('total',`${money(result.total)} MXN`);
      set('count',`${result.rows.length} ${result.rows.length===1?'servicio':'servicios'}`);
      const status=firmwareOpen?'Confirma o cancela la selección de firmware.':result.issues[0]||'';
      set('status',status);
      aside.querySelector('[data-v3-status]').hidden=!status;
      button.disabled=!ready;
      return ready;
    }
    const mq=window.matchMedia('(max-width: 979px)');
    function reserve(){
      document.body.style.setProperty('--gts-v3-reserve',mq.matches?`${Math.ceil(aside.getBoundingClientRect().height)+16}px`:'0px');
      const header = document.querySelector('header');
      if (header && !mq.matches) layout.style.setProperty('--gts-v3-sticky-top',`${Math.ceil(header.getBoundingClientRect().height)+16}px`);
    }
    if ('ResizeObserver' in window) {
      const observer = new ResizeObserver(reserve);
      observer.observe(aside);
      const header = document.querySelector('header');
      if (header) observer.observe(header);
    }
    window.addEventListener('resize',reserve);
    refresh();reserve();
    return {refresh};
  }
  window.GTSConfiguratorV3 = Object.freeze({init});
})();
