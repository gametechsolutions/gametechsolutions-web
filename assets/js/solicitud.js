/* =========================================
SOLICITUD.JS — GameTechSolutions
Pricing automático por servicios (FINAL)
========================================= */

const CONTEXT_KEY = "GTS_CONTEXT";

let servicesCatalog = {};

const CONTROLLER_SERVICES_URL = "/assets/data/controller-services.json";

function getContactMode() {
  const params = new URLSearchParams(window.location.search);
  return params.get("tipo") === "control" ? "control" : "console";
}

function getRequestedControllerServiceId() {
  const params = new URLSearchParams(window.location.search);
  return params.get("servicio") || "";
}

/* =============================
CONTEXTO
============================= */

function loadContext() {
  try {
    return JSON.parse(localStorage.getItem(CONTEXT_KEY)) || {};
  } catch {
    return {};
  }
}

function saveContext(ctx) {
  localStorage.setItem(CONTEXT_KEY, JSON.stringify(ctx));
}

/* =============================
VALIDACIÓN
============================= */

function validateContext(ctx) {
  if (!ctx.console?.code) return "No se detectó la consola.";
  if (!ctx.model) return "No se detectó el modelo.";
  if (!ctx.services?.length) return "No se seleccionaron servicios.";

  const needsGames = ctx.services.some((id) =>
    ["games_only", "storage_with_games"].includes(id),
  );

  if (needsGames) {
    if (!ctx.storage) return "No se detectó el almacenamiento.";
    if (!ctx.games || !ctx.games.count || !ctx.games.list?.length)
      return "No se detectó la selección de juegos.";
  }

  return null;
}

/* =============================
UTIL
============================= */

function setText(id, value) {
  const el = document.getElementById(id);
  if (el) el.textContent = value;
}

function normalizeDiskLabel(value) {
  let raw = String(value ?? "").trim();
  if (!raw) return "";

  raw = raw
    .replace(/\s+/g, " ")
    .replace(/\b(GB|TB|MB)\b(?:\s+\1\b)+/gi, "$1")
    .trim();

  const match = raw.match(/^(\d+(?:\.\d+)?)\s*(TB|GB|MB)?$/i);
  if (!match) return raw;

  const amount = match[1];
  const unit = (match[2] || "GB").toUpperCase();

  return `${amount} ${unit}`;
}

function getRequestFlags(ctx) {
  const selectedIds = Array.isArray(ctx.services) ? ctx.services.filter(Boolean) : [];
  const gameServiceIds = new Set(["games_only", "storage_with_games"]);

  const hasGameService = selectedIds.some((id) => gameServiceIds.has(id));
  const hasNonGameService = selectedIds.some((id) => !gameServiceIds.has(id));

  const requestType = hasGameService && hasNonGameService
    ? "MIXED"
    : hasGameService
      ? "GAMES"
      : "SVC";

  return {
    hasGameService,
    hasNonGameService,
    requestType,
  };
}

function generateControllerRequestID() {
  const now = new Date();

  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");

  const random = Math.random().toString(36).slice(2, 7).toUpperCase();

  return `CTRL-${year}${month}${day}-${random}`;
}

function getControllerFormData() {
  return {
    controllerConsole: document.getElementById("controllerConsole")?.value.trim() || "",
    controllerModel: document.getElementById("controllerModel")?.value.trim() || "",
    controllerIssue: document.getElementById("controllerIssue")?.value.trim() || "",
  };
}

/* =============================
PRICING
============================= */

function calculatePricing(ctx, consoleData) {
  const servicesMap = {};
  consoleData.services.forEach((s) => (servicesMap[s.id] = s));

  let total = 0;
  const breakdown = [];

  ctx.services.forEach((id) => {
    const svc = servicesMap[id];
    if (!svc) return;

    // Precio fijo
    if (typeof svc.price === "number") {
      total += svc.price;
      breakdown.push(`${svc.name}: $${svc.price}`);
    }

    // Precio por modelo (Nintendo Switch, etc.)
    if (svc.priceByModel && ctx.model?.id) {
      const modelId = ctx.model.id;
      const price = svc.priceByModel[modelId];

      if (typeof price === "number") {
        total += price;
        breakdown.push(`• ${svc.name} (${ctx.model.description}): $${price}`);
      }
    }

    // Carga de juegos (cliente)
    if (id === "games_only" && ctx.storage) {
      const disk = String(parseInt(ctx.storage.label, 10));
      const price = svc.priceByStorage?.[disk];
      if (price) {
        total += price;
        breakdown.push(`• Carga de juegos (${disk} GB): $${price}`);
      }
    }

    // Disco con juegos
    if (id === "storage_with_games" && ctx.storage) {
      const disk = String(parseInt(ctx.storage.label, 10));
      const opt = consoleData.storageOptions.provided.sizes[disk];
      if (opt?.price) {
        total += opt.price;
        breakdown.push(`• Disco ${disk} GB con juegos: $${opt.price}`);
      }
    }

    // Cambio de disco duro con firmware oficial
    if (id === "hdd_ofw_install" && ctx.storage) {
      const disk = String(parseInt(ctx.storage.label, 10));
      const opt = consoleData.storageOptions?.provided_ofw?.sizes?.[disk];

      if (opt?.price) {
        total += opt.price;
        breakdown.push(`• Disco ${disk} GB con firmware oficial: $${opt.price}`);
      }
    }
  });

  return {
    total: Number(total) || 0,
    breakdown,
    calculatedAt: new Date().toISOString(),
  };
}

function renderPricingBreakdown(lines) {
  const el = document.getElementById("pricingBreakdown");
  if (!el) return;

  // Sin cargos: render limpio
  if (!lines?.length) {
    el.innerHTML = `
      <div class="pricing-breakdown">
        <div class="pricing-row">
          <span class="p-name">Sin cargos adicionales</span>
          <span class="p-price">$0</span>
        </div>
      </div>
    `;
    return;
  }

  // Parse lines tipo: "• Instalación RGH: $400"
  const parsed = lines.map((line) => {
    const cleaned = String(line).replace(/^•\s*/, "").trim();
    const match = cleaned.match(/^(.*?):\s*\$?([\d,]+(?:\.\d+)?)$/);

    return match
      ? { name: match[1].trim(), price: match[2].trim() }
      : { name: cleaned, price: "" };
  });

  el.innerHTML = `
    <div class="pricing-breakdown">
      ${parsed
      .map(
        (item) => `
          <div class="pricing-row">
            <span class="p-name">${item.name}</span>
            <span class="p-price">${item.price ? `$${item.price}` : ""}</span>
          </div>
        `,
      )
      .join("")}
    </div>
  `;
}

/* =============================
RESUMEN
============================= */

function getPS5JailbreakFirmware(ctx) {
  if (ctx.console?.code !== "PS5" || !ctx.services?.includes("jailbreak_install")) return null;
  const firmware = ctx.firmware;
  return firmware?.serviceId === "jailbreak_install" ? firmware : null;
}

function getPS5FirmwareDetails(ctx) {
  const firmware = getPS5JailbreakFirmware(ctx);
  if (!firmware) return "";
  return [
    `Firmware Jailbreak PS5: ${firmware.label}`,
    ...(firmware.warningAccepted === true ? [
      `Advertencia de estabilidad aceptada por el cliente${firmware.warningAcceptedAt ? ` (${firmware.warningAcceptedAt})` : ""}.`,
    ] : []),
  ].join("\n");
}

function validatePS5Jailbreak(ctx, catalog) {
  if (ctx.console?.code !== "PS5" || !ctx.services?.includes("jailbreak_install")) return null;
  const service = catalog.jailbreak_install;
  if (!service || typeof service.price !== "number" || service.price <= 0 || service.status === "coming_soon") {
    return "El servicio de Jailbreak no está disponible en la configuración actual.";
  }
  const firmware = getPS5JailbreakFirmware(ctx);
  const option = service.firmwareOptions?.find((item) => item.id === firmware?.optionId);
  if (firmware?.compatible !== true || option?.compatible !== true || firmware.label !== option.label) {
    return "Debes confirmar un firmware compatible para Jailbreak.";
  }
  if (option.requiresAcknowledgment && firmware.warningAccepted !== true) {
    return "Debes aceptar las consideraciones de estabilidad del servicio de Jailbreak.";
  }
  return null;
}

function renderSummary(ctx, servicesCatalog, pricing) {
  setText("summary-console", ctx.console.name);
  setText("summary-model", ctx.model.description);

  setText("summary-storage", ctx.storage?.label || "No aplica");

  setText(
    "summary-games",
    ctx.games?.count
      ? `${ctx.games.count} juegos (${ctx.games.totalSizeGB?.toFixed(2) || 0} GB)`
      : "No aplica",
  );

  setText("summary-id", ctx.games?.selectionID || "—");

  setText(
    "summary-services",
    ctx.services
      .map((id) => {
        const name = servicesCatalog[id]?.name || id;
        const firmware = id === "jailbreak_install" ? getPS5JailbreakFirmware(ctx) : null;
        return firmware ? `${name} (firmware ${firmware.label}${firmware.warningAccepted === true ? "; advertencia aceptada" : ""})` : name;
      })
      .filter(Boolean)
      .join(", "),
  );

  setText("pricingTotal", `$${pricing.total} MXN`);
  renderPricingBreakdown(pricing.breakdown);
}

async function loadControllerServicesConfig() {
  const res = await fetch(CONTROLLER_SERVICES_URL, { cache: "no-store" });

  if (!res.ok) {
    throw new Error("No se pudo cargar controller-services.json.");
  }

  return res.json();
}

function findControllerService(data, requestedValue) {
  const services = Array.isArray(data.services) ? data.services : [];

  return (
    services.find((service) => service.contactServiceValue === requestedValue) ||
    services.find((service) => service.id === requestedValue) ||
    services[0] ||
    null
  );
}

function getControllerOptions(data) {
  return Array.isArray(data.controllerOptions) ? data.controllerOptions : [];
}

function resetControllerModelSelect(message = "Primero selecciona una consola") {
  const modelSelect = document.getElementById("controllerModel");
  if (!modelSelect) return;

  modelSelect.innerHTML = "";
  modelSelect.add(new Option(message, ""));
  modelSelect.disabled = true;
}

function populateControllerConsoleSelect(data) {
  const consoleSelect = document.getElementById("controllerConsole");
  if (!consoleSelect) return;

  const options = getControllerOptions(data);

  consoleSelect.innerHTML = "";
  consoleSelect.add(new Option("Selecciona una consola", ""));

  options.forEach((group) => {
    consoleSelect.add(new Option(group.consoleLabel, group.consoleId));
  });
}

function populateControllerModelSelect(data, consoleId) {
  const modelSelect = document.getElementById("controllerModel");
  if (!modelSelect) return;

  const options = getControllerOptions(data);
  const selectedGroup = options.find((group) => group.consoleId === consoleId);

  modelSelect.innerHTML = "";

  if (!selectedGroup) {
    resetControllerModelSelect("Primero selecciona una consola");
    return;
  }

  modelSelect.disabled = false;
  modelSelect.add(new Option("Selecciona el modelo del control", ""));

  const models = Array.isArray(selectedGroup.models) ? selectedGroup.models : [];

  models.forEach((model) => {
    modelSelect.add(new Option(model.modelLabel, model.modelId));
  });
}

function getSelectedOptionText(selectId) {
  const select = document.getElementById(selectId);
  if (!select || !select.value) return "";

  return select.options[select.selectedIndex]?.textContent?.trim() || "";
}

function updateControllerSummaryFromForm() {
  const controllerConsole = getSelectedOptionText("controllerConsole");
  const controllerModel = getSelectedOptionText("controllerModel");

  setText("summary-console", controllerConsole || "Selecciona una consola");
  setText("summary-model", controllerModel || "Selecciona un modelo");
}

function initControllerDropdowns(data) {
  const consoleSelect = document.getElementById("controllerConsole");
  const modelSelect = document.getElementById("controllerModel");

  if (!consoleSelect || !modelSelect) return;

  populateControllerConsoleSelect(data);
  resetControllerModelSelect();

  consoleSelect.addEventListener("change", () => {
    populateControllerModelSelect(data, consoleSelect.value);
    updateControllerSummaryFromForm();
  });

  modelSelect.addEventListener("change", () => {
    updateControllerSummaryFromForm();
  });
}

function getControllerFormData() {
  return {
    controllerConsoleId: document.getElementById("controllerConsole")?.value || "",
    controllerConsole: getSelectedOptionText("controllerConsole"),

    controllerModelId: document.getElementById("controllerModel")?.value || "",
    controllerModel: getSelectedOptionText("controllerModel"),

    controllerIssue: document.getElementById("controllerIssue")?.value.trim() || "",
  };
}

function validateControllerRequest(client, controllerData) {
  if (!client.name) {
    return "Ingresa tu nombre.";
  }

  if (!controllerData.controllerConsoleId) {
    return "Selecciona la consola a la que pertenece el control.";
  }

  if (!controllerData.controllerModelId) {
    return "Selecciona el modelo del control.";
  }

  if (!controllerData.controllerIssue) {
    return "Describe la falla o detalle del control.";
  }

  if (controllerData.controllerIssue.length < 8) {
    return "Describe la falla con un poco más de detalle.";
  }

  return null;
}

function renderControllerContactSummary(service, requestID) {
  setText("summary-console", "Selecciona una consola");
  setText("summary-model", "Selecciona un modelo");
  setText("summary-storage", "No aplica");
  setText("summary-games", "No aplica");
  setText("summary-services", service?.name || "Servicio para control");
  setText("summary-id", requestID || "—");

  const priceLabel = service?.priceLabel || (
    typeof service?.price === "number"
      ? `$${service.price} MXN`
      : "Precio por definir"
  );

  setText("pricingTotal", priceLabel);

  renderPricingBreakdown([
    `${service?.name || "Servicio para control"}: ${priceLabel}`,
  ]);
}

function buildControllerWhatsAppMessage(service, client, requestID, controllerData) {
  const priceLabel = service?.priceLabel || (
    typeof service?.price === "number"
      ? `$${service.price} MXN`
      : "Precio por definir"
  );

  return `
Hola, quiero solicitar servicio para un control.

Cliente: ${client.name}
Servicio solicitado: ${service?.name || "Servicio para control"}
Precio mostrado en página: ${priceLabel}

Consola del control: ${controllerData.controllerConsole}
Modelo del control: ${controllerData.controllerModel}
Falla o detalle: ${controllerData.controllerIssue}
`.trim();
}

async function initControllerContactMode() {
  const requestedService = getRequestedControllerServiceId();
  const storageKey = `GTS_CONTROLLER_SUBMISSION_V3:${requestedService}`;
  const read = () => {
    try { return JSON.parse(localStorage.getItem(storageKey)) || null; }
    catch { return null; }
  };
  const write = attempt => localStorage.setItem(storageKey, JSON.stringify(attempt));
  const previous = read();
  let service;
  if (!previous) {
    const data = await loadControllerServicesConfig();
    service = findControllerService(data, requestedService);
    if (!service) throw new Error("Servicio no disponible.");
    renderControllerContactSummary(service, "—");
    document.getElementById("controllerDetailsCard").classList.remove("hidden");
    initControllerDropdowns(data);
    updateControllerSummaryFromForm();
  }
  setupRequestSubmission({
    read, write,
    endpoint: "/api/save-controller-request", idField: "requestID",
    prepare() {
      const client = { name: document.getElementById("clientName").value.trim() };
      const controllerData = getControllerFormData();
      const error = validateControllerRequest(client, controllerData);
      if (error) throw new Error(error);
      const requestID = generateControllerRequestID();
      return {
        payload: buildControllerPayload(service, client, requestID, controllerData),
        message: buildControllerWhatsAppMessage(service, client, requestID, controllerData),
        summary: captureRequestSummary(),
        breakdown: [`${service.name}: ${service.priceLabel || (typeof service.price === "number" ? `$${service.price} MXN` : "Precio por definir")}`],
        clientName: client.name,
      };
    },
    reset() { localStorage.removeItem(storageKey); window.location.href = "/controles/"; },
  });
}

/* =============================
WHATSAPP
============================= */

function buildWhatsAppMessage(ctx, pricing, client) {
  return `
Hola, quiero información para un servicio.

Cliente: ${client.name}
Consola: ${ctx.console.name}
Modelo: ${ctx.model.description}
Servicios: ${ctx.services
      .map((id) => servicesCatalog[id]?.name || id)
      .join(", ")}${getPS5FirmwareDetails(ctx) ? `\n${getPS5FirmwareDetails(ctx)}` : ""}
Almacenamiento: ${ctx.storage?.label || "No aplica"}
Juegos: ${ctx.games?.count || 0}

💰 Total estimado: $${pricing.total} MXN
`.trim();
}

function whatsappURL(message) {
  const phone = "5215543613500";
  return "https://wa.me/" + phone + "?text=" + encodeURIComponent(message);
}

/* =============================
FINALIZACIÓN — estado persistente y contacto independiente
============================= */

const REQUEST_SUMMARY_IDS = ["summary-console", "summary-model", "summary-storage", "summary-games", "summary-services", "pricingTotal"];

function captureRequestSummary() {
  return Object.fromEntries(REQUEST_SUMMARY_IDS.map(id => [id, document.getElementById(id)?.textContent || "—"]));
}

function showRequestStatus(message, kind = "info") {
  const status = document.getElementById("requestStatus");
  status.textContent = message;
  status.dataset.kind = kind;
  status.classList.toggle("hidden", !message);
}

function lockRequestInputs(locked) {
  for (const id of ["clientName", "controllerConsole", "controllerModel", "controllerIssue"]) {
    const field = document.getElementById(id);
    if (field) field.disabled = locked || (id === "controllerModel" && !document.getElementById("controllerConsole").value);
  }
}

function createRequestKey() {
  // La fecha permanece estable aunque el reintento cruce de año.
  return `${new Date().getFullYear()}-${crypto.randomUUID()}`;
}

async function postRequest(endpoint, payload, idField) {
  const res = await fetch(endpoint, {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  const data = await res.json();
  if (!res.ok || data?.ok !== true || typeof data[idField] !== "string" || !data[idField].trim()) {
    throw Object.assign(new Error(data?.error || `Respuesta no confirmada (${res.status}).`), { status: res.status });
  }
  return data[idField];
}

function renderRequestReceipt(attempt, focus = false) {
  const { id, message, summary } = attempt;
  const finalMessage = `ID de solicitud: ${id}\n${message}`;
  setText("summary-id", id);
  setText("receiptID", id);
  setText("receiptTotal", summary?.pricingTotal || "—");
  const link = document.getElementById("whatsappLink");
  // Enlace normal en la misma pestaña; no usa window.open ni popups.
  link.href = whatsappURL(finalMessage);
  const textarea = document.getElementById("whatsappMessage");
  textarea.value = finalMessage;
  const copy = async (value, isMessage) => {
    try {
      await navigator.clipboard.writeText(value);
      setText("copyStatus", isMessage ? "Mensaje copiado." : "Folio copiado.");
    } catch {
      if (isMessage) {
        textarea.classList.remove("hidden");
        textarea.focus(); textarea.select();
        setText("copyStatus", "Selecciona y copia el mensaje manualmente.");
      } else {
        setText("copyStatus", "Selecciona y copia el folio que aparece arriba.");
      }
    }
  };
  document.getElementById("copyRequestID").onclick = () => copy(id, false);
  document.getElementById("copyWhatsAppMessage").onclick = () => copy(finalMessage, true);
  document.getElementById("requestReceipt").classList.remove("hidden");
  document.getElementById("sendBtn").classList.add("hidden");
  document.getElementById("requestHint").classList.add("hidden");
  showRequestStatus("");
  lockRequestInputs(true);
  if (focus) document.getElementById("receiptTitle").focus();
}

function setupRequestSubmission({ read, write, endpoint, idField, prepare, reset, legacy = false }) {
  const button = document.getElementById("sendBtn");
  const resetButton = document.getElementById("newSelectionBtn");
  let busy = false;
  let attempt = read();
  function restore(current, focus = false) {
    if (!current) return;
    attempt = current;
    for (const [id, text] of Object.entries(current.summary || {})) setText(id, text);
    document.getElementById("clientName").value = current.clientName || "";
    if (Array.isArray(current.breakdown)) renderPricingBreakdown(current.breakdown);
    // No se editan datos de una petición cuyo resultado puede ser incierto.
    lockRequestInputs(true);
    if (current.state === "registered") renderRequestReceipt(current, focus);
    else {
      button.disabled = false;
      button.textContent = "Reintentar registro";
      showRequestStatus("Hay un registro pendiente de confirmación. Reintenta con la misma referencia para evitar duplicados.", "warning");
    }
  }
  button.disabled = false;
  if (attempt) restore(attempt);
  if (legacy && !attempt) {
    button.disabled = true;
    showRequestStatus("Esta selección pertenece al flujo anterior. No se reenviará automáticamente. Si necesitas otra solicitud, inicia una nueva selección.", "warning");
  }
  resetButton.onclick = () => {
    if (busy) return;
    let current;
    try { current = read() || attempt; } catch { window.location.reload(); return; }
    const question = current?.state === "pending"
      ? "El registro anterior podría haberse guardado. ¿Abandonar este reintento e iniciar una selección distinta?"
      : "¿Iniciar nueva selección?";
    if (confirm(question)) reset();
  };
  button.onclick = async () => {
    if (busy || (legacy && !attempt)) return;
    busy = true; button.disabled = true; resetButton.disabled = true;
    const submit = async () => {
      try {
        attempt = read() || attempt;
        if (attempt?.state === "registered") { restore(attempt, true); return; }
        if (!attempt) {
          const draft = prepare();
          const key = createRequestKey();
          const next = { ...draft, state: "pending", key, payload: { ...draft.payload, webRequestKey: key } };
          // Si no se puede guardar la referencia, no se inicia la petición.
          write(next);
          attempt = next;
        }
        restore(attempt);
        lockRequestInputs(true);
        button.disabled = true;
        button.textContent = "Registrando…";
        showRequestStatus("Guardando tu solicitud…");
        const id = await postRequest(endpoint, attempt.payload, idField);
        const { payload, ...receipt } = attempt;
        const completed = { ...receipt, state: "registered", id };
        // El éxito se muestra solo después de una respuesta válida de la API.
        write(completed);
        attempt = completed;
        renderRequestReceipt(attempt, true);
      } catch (error) {
        console.warn("Registro no confirmado:", error);
        button.textContent = attempt ? "Reintentar registro" : "Confirmar solicitud →";
        showRequestStatus(attempt
          ? (error.status === 409
              ? "La referencia requiere revisión manual. Conserva esta selección y contacta con GameTechSolutions antes de volver a registrarla."
              : "No pudimos confirmar el registro. Tus datos se conservaron; reintenta con la misma referencia.")
          : (error.message || "No se pudo preparar la solicitud."), "error");
      }
    };
    try {
      // También coordina dos pestañas del mismo origen cuando Web Locks está disponible.
      if (navigator.locks?.request) await navigator.locks.request(`GTS:${endpoint}`, submit);
      else await submit();
    } catch (error) {
      console.warn("Registro no iniciado:", error);
      showRequestStatus("No se pudo iniciar el registro. Inténtalo nuevamente.", "error");
    } finally {
      busy = false; resetButton.disabled = false;
      button.disabled = attempt?.state === "registered";
    }
  };
}

/* =============================
AIRTABLE
============================= */

function buildControllerPayload(service, client, requestID, controllerData) {
  const priceLabel = service?.priceLabel || (
    typeof service?.price === "number"
      ? `$${service.price} MXN`
      : "Precio por definir"
  );

  const payload = {
    requestID,
    clientName: client.name,
    serviceId: service?.id || "",
    serviceName: service?.name || "Servicio para control",
    serviceValue: service?.contactServiceValue || "",
    price: typeof service?.price === "number" ? service.price : null,
    priceLabel,
    status: "Nuevo",
    source: "Web - Controles",
    pageUrl: window.location.href,
    notes: `Solicitud iniciada desde la página de controles. ID: ${requestID}`,
    controllerConsole: controllerData.controllerConsole,
    controllerModel: controllerData.controllerModel,
    controllerIssue: controllerData.controllerIssue,
  };

  return payload;
}

function buildSelectionPayload(ctx) {
  const { hasGameService, hasNonGameService, requestType } = getRequestFlags(ctx);

  const gamesList = hasGameService ? (ctx.games?.list || []) : [];
  const emulatorBases = hasGameService ? (ctx.games?.emulatorBases || []) : [];
  const librarySummary = hasGameService ? (ctx.games?.librarySummary || []) : [];

  const gamesCount = hasGameService ? (ctx.games?.count || 0) : 0;
  const gamesTotalSize = hasGameService ? (ctx.games?.totalSizeGB || 0) : 0;
  const selectedGamesSizeGB = hasGameService
    ? (ctx.games?.selectedGamesSizeGB || 0)
    : 0;
  const emulatorBaseSizeGB = hasGameService
    ? (ctx.games?.emulatorBaseSizeGB || 0)
    : 0;

  const gamesHumanList = hasGameService ? (ctx.games?.humanList || "") : "";

  const emulatorBasesHumanList = emulatorBases
    .map((base) => {
      const size = Number(base.sizeGB || 0);
      return `${base.libraryLabel || base.libraryId || "Emulador"}: ${base.name || "Emulador base"} (${size.toFixed(3)} GB)`;
    })
    .join("\n");

  const librarySummaryHumanList = librarySummary
    .map((item) => {
      const gamesSize = Number(item.gamesSizeGB || 0);
      const emulatorSize = Number(item.emulatorBaseSizeGB || 0);
      const total = Number(item.totalSizeGB || 0);

      return `${item.libraryLabel || item.libraryId}: ${item.gamesCount || 0} juego(s), juegos ${gamesSize.toFixed(3)} GB, emulador ${emulatorSize.toFixed(3)} GB, total ${total.toFixed(3)} GB`;
    })
    .join("\n");

  const payload = {
    selectionID: ctx.games?.selectionID || "",
    clientName: ctx.clientName || "",
    clientPhone: ctx.clientPhone || "",
    clientEmail: ctx.clientEmail || "",
    consoleCode: ctx.console?.code || "",
    console: ctx.console?.name || "",
    model: ctx.model?.description || "",
    Serial: ctx.serial || "",
    source: "Web",
    notes: [ctx.notes || "", getPS5FirmwareDetails(ctx)].filter(Boolean).join("\n"),

    services: ctx.services
      .map((id) => servicesCatalog[id]?.name || id)
      .join(", "),

    servicesRaw: JSON.stringify(
      ctx.services.map((id) => ({
        id,
        name: servicesCatalog[id]?.name || id,
        ...(id === "jailbreak_install" && getPS5JailbreakFirmware(ctx)
          ? { firmware: getPS5JailbreakFirmware(ctx) }
          : {}),
      })),
    ),

    requestType,
    hasGames: hasGameService,
    hasService: hasNonGameService,

    CantidadJuegos: gamesCount,
    totalSize: gamesTotalSize,

    selectedGamesSizeGB,
    emulatorBaseSizeGB,

    totalPrice: ctx.pricing?.total || 0,
    priceBreakdown: (ctx.pricing?.breakdown || []).join("\n"),
    pricingJSON: JSON.stringify(ctx.pricing || {}),

    selectedGames: gamesHumanList,
    jsonGames: JSON.stringify(gamesList),

    emulatorBases: emulatorBasesHumanList,
    emulatorBasesJSON: JSON.stringify(emulatorBases),
    librarySummary: librarySummaryHumanList,
    librarySummaryJSON: JSON.stringify(librarySummary),

    gameTitleIds: gamesList
      .map((g) => {
        const library = g.libraryLabel || g.libraryId || "Catálogo";
        const titleId = g.titleId ? ` [${g.titleId}]` : "";

        return `[${library}] ${g.name}${titleId}`;
      })
      .join("\n"),
  };

  const rawDiskValue =
    ctx.storage?.label ??
    ctx.storage?.sizeLabel ??
    ctx.storage?.size ??
    ctx.storage?.value ??
    "";

  const normalizedDiskLabel = hasGameService
    ? normalizeDiskLabel(rawDiskValue)
    : "";

  if (normalizedDiskLabel) {
    payload.diskSize = normalizedDiskLabel;

    const usable = Number(ctx.storage?.usableGB);
    if (Number.isFinite(usable) && usable > 0) {
      payload.diskLimit = usable;
    }
  }

  return payload;
}

function selectionSignature(ctx) {
  const { selectionID, ...games } = ctx.games || {};
  return JSON.stringify([ctx.console?.code, ctx.model, ctx.services, ctx.storage, ctx.firmware, games]);
}

function consoleSubmissionOptions(ctx, pricing) {
  const signature = selectionSignature(ctx);
  const flowStamp = ctx.meta?.createdAt;
  const assertFlow = latest => {
    if (latest.console?.code !== ctx.console?.code || latest.meta?.createdAt !== flowStamp) {
      throw new Error("La selección cambió en otra pestaña. Recarga la página.");
    }
  };
  return {
    read: () => { const latest = loadContext(); assertFlow(latest); return latest.submission || null; },
    write(attempt) {
      const latest = loadContext();
      assertFlow(latest);
      latest.submission = attempt;
      latest.clientName = attempt.clientName;
      if (attempt.state === "registered") {
        if (attempt.signature === selectionSignature(latest)) {
          latest.games = latest.games || {};
          latest.games.selectionID = attempt.id;
        }
        latest.status = "finalized";
      }
      saveContext(latest);
    },
    endpoint: "/api/save-selection", idField: "selectionID",
    prepare() {
      if (selectionSignature(loadContext()) !== signature) throw new Error("La selección cambió. Recarga esta página antes de confirmar.");
      const name = document.getElementById("clientName").value.trim();
      if (!name) throw new Error("Ingresa tu nombre.");
      ctx.clientName = name;
      return {
        signature,
        payload: buildSelectionPayload(ctx),
        message: buildWhatsAppMessage(ctx, pricing, { name }),
        summary: captureRequestSummary(),
        breakdown: pricing.breakdown,
        clientName: name,
      };
    },
    reset() { localStorage.removeItem(CONTEXT_KEY); window.location.href = "/"; },
    legacy: ctx.status === "finalized" && !ctx.submission,
  };
}

/* =============================
INIT
============================= */

document.addEventListener("DOMContentLoaded", async () => {
  const contactMode = getContactMode();

  if (contactMode === "control") {
    try {
      await initControllerContactMode();
    } catch (error) {
      console.error("Controller contact error:", error);
      alert("⚠️ No se pudo cargar la información del servicio para controles.");
      window.location.href = "/controles/";
    }

    return;
  }
  let ctx = loadContext();
  if (ctx.submission) {
    setupRequestSubmission(consoleSubmissionOptions(ctx, ctx.pricing));
    return;
  }
  if (ctx.clientName) document.getElementById("clientName").value = ctx.clientName;

  // El selectionID definitivo ahora lo genera el backend
  ctx.games = ctx.games || {};
  ctx.games.selectionID = ctx.games.selectionID || null;
  saveContext(ctx);
  ctx = loadContext();

  const error = validateContext(ctx);
  if (error) {
    alert(`⚠️ ${error}`);
    window.location.href = "/";
    return;
  }

  const localServicesUrl = "/assets/data/services.json";
  const remoteServicesUrl =
    window.GTS_REMOTE_CONFIG?.servicesJsonRemote || null;

  async function loadServicesConfig() {
    const candidates = [remoteServicesUrl, localServicesUrl].filter(Boolean);

    let lastError = null;

    for (const url of candidates) {
      try {
        const res = await fetch(url, { cache: "no-store" });
        if (!res.ok) {
          throw new Error(`No se pudo cargar services.json desde ${url}`);
        }

        const data = await res.json();
        console.log(`services.json cargado desde: ${url}`);
        return data;
      } catch (err) {
        console.warn(`Falló carga de services.json desde: ${url}`, err);
        lastError = err;
      }
    }

    throw lastError || new Error("No se pudo cargar services.json.");
  }

  let consoleData;
  try {
    const servicesData = await loadServicesConfig();
    consoleData = servicesData[ctx.console.code];
    if (!Array.isArray(consoleData?.services)) throw new Error("Consola no disponible.");
  } catch (error) {
    console.warn("Configuración no disponible:", error);
    showRequestStatus("No se pudo cargar la información del servicio. Recarga la página para reintentar.", "error");
    document.getElementById("newSelectionBtn").onclick = () => { if (confirm("¿Iniciar nueva selección?")) { localStorage.removeItem(CONTEXT_KEY); window.location.href = "/"; } };
    return;
  }

  servicesCatalog = {};
  consoleData.services.forEach((s) => {
    servicesCatalog[s.id] = s; // objeto completo
  });

  const jailbreakError = validatePS5Jailbreak(ctx, servicesCatalog);
  if (jailbreakError) {
    alert(`⚠️ ${jailbreakError}`);
    window.location.href = "/consolas/ps5/";
    return;
  }

  // Piloto PS4: el configurador y la solicitud usan el mismo motor.
  if (ctx.console.code === "PS4" && !window.GTSServicePricing) {
    alert("No se pudo cargar el cálculo de precios. Vuelve a seleccionar tus servicios.");
    window.location.href = "/consolas/ps4/";
    return;
  }
  const pricing = ctx.console.code === "PS4"
    ? window.GTSServicePricing.calculate(ctx, consoleData)
    : calculatePricing(ctx, consoleData);
  if (ctx.console.code === "PS4" && !pricing.complete) {
    alert(pricing.issues[0] || "Completa la selección de servicios.");
    window.location.href = "/consolas/ps4/";
    return;
  }
  // PS4: después de validar el precio, guardar la capacidad en formato canónico.
  // Conserva usableGB, juegos y el resto del contexto.
  if (ctx.console.code === "PS4" && ctx.storage) {
    const label = window.GTSServicePricing.normalizeStorageLabel(ctx.storage.label);
    if (label) ctx.storage = { ...ctx.storage, label };
  }
  ctx.pricing = pricing;
  saveContext(ctx);

  renderSummary(ctx, servicesCatalog, pricing);

  setupRequestSubmission(consoleSubmissionOptions(ctx, pricing));
});
