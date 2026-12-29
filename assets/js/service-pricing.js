/* GTS — Cálculo de precios compartido. Piloto PS4. */
(() => {
  'use strict';
  const storageIds = new Set(['games_only', 'storage_with_games', 'hdd_ofw_install']);
  const isPrice = value => typeof value === 'number' && Number.isFinite(value) && value >= 0;
  // El catálogo anterior puede guardar "500 GB GB". Solo admite unidades GB repetidas.
  function normalizeStorageLabel(value) {
    const match = String(value ?? '').trim().match(/^(\d+)\s*GB(?:\s+GB)*$/i);
    return match ? `${match[1]} GB` : null;
  }
  function calculate(ctx, consoleData) {
    const map = new Map((consoleData?.services || []).map(s => [s.id, s]));
    const ids = [...new Set(ctx.services || [])];
    const provided = new Set(ids.flatMap(id => map.get(id)?.provides || []));
    const issues = [];
    const rows = [];
    if (!ctx.model || (ctx.model.requiresVariant && !ctx.model.variant)) issues.push('Selecciona el modelo de tu consola.');
    if (!ids.length) issues.push('Selecciona al menos un servicio.');
    if (ids.filter(id => storageIds.has(id) || map.get(id)?.requiresStorage).length > 1) issues.push('Selecciona un solo servicio de almacenamiento.');
    for (const id of ids) {
      const s = map.get(id);
      if (!s || s.status === 'coming_soon') {
        issues.push('Hay un servicio no disponible. Vuelve a seleccionarlo.');
        rows.push({id, name: s?.name || id, price: null, detail: 'No disponible'});
        continue;
      }
      const row = {id, name: s.name, price: null, detail: '', breakdownName: s.name};
      if (s.requires?.length && !s.requires.some(r => provided.has(r))) {
        const names = [...map.values()].filter(candidate => candidate.provides?.some(p => s.requires.includes(p))).map(candidate => candidate.name);
        issues.push(`${s.name} requiere ${names.join(' o ') || 'un servicio previo'}.`);
      }
      if (s.requiresModelCompatibility && !Object.entries(s.requiresModelCompatibility).every(([k,v]) => (ctx.compatibility || ctx.model?.compatibility || {})[k] === v)) issues.push(`${s.name} no está disponible para este modelo.`);
      if (s.firmwareRequired) {
        const fw = ctx.firmware;
        const option = s.firmwareOptions?.find(o => o.id === fw?.optionId);
        if (fw?.serviceId !== id || fw.compatible !== true || option?.compatible !== true || fw.label !== option.label || (option.requiresAcknowledgment && fw.warningAccepted !== true)) {
          issues.push(`Confirma el firmware para ${s.name}.`);
          row.detail = 'Firmware pendiente';
        } else row.detail = `Firmware: ${option.label}`;
      }
      if (s.requiresStorage || storageIds.has(id)) {
        const mode = s.storageMode || ({games_only:'client',storage_with_games:'provided',hdd_ofw_install:'provided_ofw'})[id];
        const size = normalizeStorageLabel(ctx.storage?.label)?.split(' ')[0];
        const opt = size && consoleData?.storageOptions?.[mode]?.sizes?.[size];
        const price = mode === 'client' ? s.priceByStorage?.[size] : opt?.price;
        if (opt && isPrice(price)) {
          row.price = price;
          row.detail = `${Number(size) >= 1000 ? `${Number(size)/1000} TB` : `${size} GB`}`;
          row.breakdownName = id === 'games_only' ? `Carga de juegos (${size} GB)` : id === 'storage_with_games' ? `Disco ${size} GB con juegos` : id === 'hdd_ofw_install' ? `Disco ${size} GB con firmware oficial` : `${s.name} (${size} GB)`;
        } else {
          row.detail = 'Capacidad pendiente';
          issues.push(`Selecciona una capacidad válida para ${s.name}.`);
        }
      } else if (s.priceByModel) {
        const price = s.priceByModel[ctx.model?.id];
        if (isPrice(price)) row.price = price;
      } else if (isPrice(s.price)) row.price = s.price;
      if (row.price === null && row.detail !== 'Capacidad pendiente') {
        row.detail = row.detail ? `${row.detail} · Precio pendiente` : 'Precio pendiente';
        issues.push(`No se pudo determinar el precio de ${s.name}.`);
      }
      rows.push(row);
    }
    return {
      rows, issues: [...new Set(issues)], complete: issues.length === 0 && rows.every(r => r.price !== null),
      total: rows.reduce((sum,r) => sum + (r.price ?? 0), 0),
      breakdown: rows.filter(r => r.price !== null).map(r => `${r.breakdownName}: $${r.price}`),
      calculatedAt: new Date().toISOString()
    };
  }
  window.GTSServicePricing = Object.freeze({calculate, normalizeStorageLabel});
})();
