"use client";

import { useEffect, useMemo, useRef, useState } from "react";

const COMPANY = {
  name: "CAPRICORNIO ARMAZEM OURINHOS",
  address: "RUA HUGO LUZ, 361, SANTOS DUMONT",
  city: "Ourinhos - SP",
  phone: "14 3161 9060",
  cnpj: "23.015.840/0003-95",
  stateRegistration: "495.246.177.114",
};

const PHOTO_STEPS = [
  "Vistoria inicial do veiculo",
  "Placa do cavalo",
  "Placas da carreta",
  "Identificacao externa do container",
  "Condicao externa do container",
  "Interior vazio",
  "Interior com forracao",
  "Identificacao da sacaria / produto",
  "Inicio do carregamento",
  "Carregamento parcial",
  "Metade do carregamento",
  "Carregamento concluido",
  "Porta fechada e numero do container",
  "Lacre separado e numeracao legivel",
  "Lacre instalado e container fechado",
];

type ShipmentStatus = "draft" | "sent" | "finalized";

type PhotoRecord = {
  step: number;
  label: string;
  dataUrl: string;
  createdAt: string;
  latitude?: number;
  longitude?: number;
};

type Shipment = {
  id: string;
  version: number;
  status: ShipmentStatus;
  createdAt: string;
  updatedAt: string;
  finalizedAt?: string;
  operator: string;
  shipmentOrder: string;
  reference: string;
  reserve: string;
  ship: string;
  destination: string;
  oic: string;
  container: string;
  seal: string;
  vehiclePlates: string[];
  trailerPlates: string[];
  quantity: string;
  netWeight: string;
  transporter: string;
  driver: string;
  photos: PhotoRecord[];
  readOnly?: boolean;
};

type View = "home" | "form" | "photos" | "review" | "archive" | "import";

const requiredFields: Array<keyof Shipment> = [
  "operator",
  "shipmentOrder",
  "reference",
  "reserve",
  "ship",
  "destination",
  "oic",
  "container",
  "quantity",
  "transporter",
  "driver",
];

function createShipment(): Shipment {
  const now = new Date().toISOString();
  return {
    id: crypto.randomUUID(), version: 1, status: "draft", createdAt: now, updatedAt: now,
    operator: "", shipmentOrder: "1o EMBARQUE", reference: "", reserve: "", ship: "",
    destination: "", oic: "", container: "", seal: "", vehiclePlates: [""],
    trailerPlates: ["", ""], quantity: "", netWeight: "", transporter: "", driver: "", photos: [],
  };
}

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open("super-easy", 1);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains("shipments")) db.createObjectStore("shipments", { keyPath: "id" });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function loadShipments(): Promise<Shipment[]> {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const request = db.transaction("shipments", "readonly").objectStore("shipments").getAll();
    request.onsuccess = () => resolve(request.result as Shipment[]);
    request.onerror = () => reject(request.error);
  });
}

async function persistShipment(shipment: Shipment) {
  const db = await openDatabase();
  await new Promise<void>((resolve, reject) => {
    const request = db.transaction("shipments", "readwrite").objectStore("shipments").put(shipment);
    request.onsuccess = () => resolve();
    request.onerror = () => reject(request.error);
  });
}

async function deleteStoredShipment(id: string) {
  const db = await openDatabase();
  await new Promise<void>((resolve, reject) => {
    const request = db.transaction("shipments", "readwrite").objectStore("shipments").delete(id);
    request.onsuccess = () => resolve();
    request.onerror = () => reject(request.error);
  });
}

function safeName(value: string) {
  return value.trim().replace(/[^a-zA-Z0-9-]+/g, "-").replace(/^-|-$/g, "") || "embarque";
}

function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url; anchor.download = filename; anchor.click();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

async function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

async function optimizeForPdf(dataUrl: string): Promise<string> {
  const image = new Image();
  image.src = dataUrl;
  await image.decode();
  const maxWidth = 1200;
  const scale = Math.min(1, maxWidth / image.naturalWidth);
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(image.naturalWidth * scale);
  canvas.height = Math.round(image.naturalHeight * scale);
  canvas.getContext("2d")?.drawImage(image, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL("image/jpeg", 0.68);
}

function formatDate(iso: string, withTime = false) {
  return new Intl.DateTimeFormat("pt-BR", withTime
    ? { dateStyle: "short", timeStyle: "short" }
    : { dateStyle: "long" }).format(new Date(iso));
}

function StatusPill({ status }: { status: ShipmentStatus }) {
  const labels = { draft: "Em andamento", sent: "Enviado a balanca", finalized: "Finalizado" };
  return <span className={`status status-${status}`}><span />{labels[status]}</span>;
}

export default function Home() {
  const [shipments, setShipments] = useState<Shipment[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [view, setView] = useState<View>("home");
  const [ready, setReady] = useState(false);
  const [toast, setToast] = useState("");
  const [pendingPhoto, setPendingPhoto] = useState<PhotoRecord | null>(null);
  const [pendingStep, setPendingStep] = useState<number | null>(null);
  const [backupPrompt, setBackupPrompt] = useState(false);
  const [installEvent, setInstallEvent] = useState<Event & { prompt?: () => Promise<void> }>();
  const fileRef = useRef<HTMLInputElement>(null);
  const importRef = useRef<HTMLInputElement>(null);

  const active = shipments.find((item) => item.id === activeId) ?? null;
  const drafts = shipments.filter((item) => item.status !== "finalized");
  const archived = shipments.filter((item) => item.status === "finalized");
  const completed = active?.photos.length ?? 0;
  const currentStep = Math.min(completed, PHOTO_STEPS.length - 1);
  const headerComplete = !!active && requiredFields.every((key) => String(active[key] ?? "").trim())
    && active.vehiclePlates.some(Boolean) && active.trailerPlates.some(Boolean);

  const storageSize = useMemo(() => {
    const bytes = shipments.reduce((sum, item) => sum + JSON.stringify(item).length * 2, 0);
    return bytes < 1024 * 1024 ? `${Math.max(0.1, bytes / 1024).toFixed(1)} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`;
  }, [shipments]);

  useEffect(() => {
    loadShipments().then((items) => setShipments(items.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))))
      .catch(() => setToast("Nao foi possivel abrir os rascunhos deste aparelho."))
      .finally(() => setReady(true));
    if ("serviceWorker" in navigator) navigator.serviceWorker.register("/sw.js").catch(() => undefined);
    const handler = (event: Event) => { event.preventDefault(); setInstallEvent(event as Event & { prompt?: () => Promise<void> }); };
    window.addEventListener("beforeinstallprompt", handler);
    return () => window.removeEventListener("beforeinstallprompt", handler);
  }, []);

  useEffect(() => {
    if (!toast) return;
    const timeout = setTimeout(() => setToast(""), 3200);
    return () => clearTimeout(timeout);
  }, [toast]);

  function updateActive(patch: Partial<Shipment>) {
    if (!active || active.status === "finalized" || active.readOnly) return;
    const updated = { ...active, ...patch, updatedAt: new Date().toISOString() };
    setShipments((items) => items.map((item) => item.id === updated.id ? updated : item));
    persistShipment(updated).catch(() => setToast("Falha ao salvar. Tente novamente."));
  }

  function startShipment() {
    const shipment = createShipment();
    setShipments((items) => [shipment, ...items]);
    setActiveId(shipment.id); setView("form");
    persistShipment(shipment).catch(() => setToast("Falha ao criar o embarque."));
  }

  function openShipment(shipment: Shipment, destination: View = "form") {
    setActiveId(shipment.id); setView(destination);
  }

  async function processPhoto(file: File, step: number) {
    if (!active) return;
    const source = await createImageBitmap(file);
    const maxWidth = 1800;
    const scale = Math.min(1, maxWidth / source.width);
    const width = Math.round(source.width * scale);
    const imageHeight = Math.round(source.height * scale);
    const footerHeight = Math.max(150, Math.round(width * 0.12));
    const canvas = document.createElement("canvas");
    canvas.width = width; canvas.height = imageHeight + footerHeight;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.drawImage(source, 0, 0, width, imageHeight);
    ctx.fillStyle = "#171516"; ctx.fillRect(0, imageHeight, width, footerHeight);
    ctx.fillStyle = "#a42840"; ctx.fillRect(0, imageHeight, Math.max(12, width * 0.012), footerHeight);
    const now = new Date().toISOString();
    ctx.fillStyle = "#fff"; ctx.font = `700 ${Math.max(24, width * 0.027)}px Arial`;
    ctx.fillText(`${String(step + 1).padStart(2, "0")}  ${PHOTO_STEPS[step]}`, width * 0.035, imageHeight + footerHeight * 0.36);
    ctx.fillStyle = "#d9d4d5"; ctx.font = `500 ${Math.max(18, width * 0.019)}px Arial`;
    ctx.fillText(`Container ${active.container}  |  Ref. ${active.reference}  |  ${formatDate(now, true)}  |  ${active.operator}`, width * 0.035, imageHeight + footerHeight * 0.72);
    let latitude: number | undefined; let longitude: number | undefined;
    if ("geolocation" in navigator) {
      await new Promise<void>((resolve) => navigator.geolocation.getCurrentPosition(
        (position) => { latitude = position.coords.latitude; longitude = position.coords.longitude; resolve(); },
        () => resolve(), { timeout: 3500, maximumAge: 300000 }
      ));
    }
    setPendingStep(step);
    setPendingPhoto({ step, label: PHOTO_STEPS[step], dataUrl: canvas.toDataURL("image/png"), createdAt: now, latitude, longitude });
  }

  function chooseCamera(step: number) {
    if (!headerComplete) { setToast("Complete o cabecalho antes de iniciar as fotos."); setView("form"); return; }
    setPendingStep(step); fileRef.current?.click();
  }

  async function saveBackup(photo: PhotoRecord) {
    const response = await fetch(photo.dataUrl);
    const blob = await response.blob();
    const filename = `${safeName(active?.container || "container")}_${String(photo.step + 1).padStart(2, "0")}-${safeName(photo.label)}.png`;
    const file = new File([blob], filename, { type: "image/png" });
    const nav = navigator as Navigator & { canShare?: (data: ShareData) => boolean };
    if (navigator.share && nav.canShare?.({ files: [file] })) {
      try { await navigator.share({ files: [file], title: `Super Easy - ${photo.label}` }); }
      catch { downloadBlob(blob, filename); }
    } else downloadBlob(blob, filename);
  }

  async function confirmPhoto() {
    if (!active || !pendingPhoto) return;
    const photos = active.photos.filter((photo) => photo.step !== pendingPhoto.step).concat(pendingPhoto).sort((a, b) => a.step - b.step);
    updateActive({ photos });
    await saveBackup(pendingPhoto);
    setBackupPrompt(true);
  }

  function finishBackup() {
    setBackupPrompt(false); setPendingPhoto(null); setPendingStep(null);
    setToast("Foto confirmada e rascunho salvo.");
  }

  function replacePhoto(step: number) {
    if (!active || active.status === "finalized") return;
    setPendingStep(step); fileRef.current?.click();
  }

  function exportShipment(shipment: Shipment) {
    const nextVersion = shipment.version + 1;
    const payload = { ...shipment, version: nextVersion, status: "sent" as ShipmentStatus, updatedAt: new Date().toISOString() };
    const blob = new Blob([JSON.stringify({ format: "super-easy/v1", shipment: payload })], { type: "application/json" });
    downloadBlob(blob, `${safeName(shipment.container)}_v${nextVersion}.supereasy`);
    setShipments((items) => items.map((item) => item.id === shipment.id ? payload : item));
    persistShipment(payload);
    setToast("Arquivo para a balanca exportado.");
  }

  async function importShipment(file: File) {
    try {
      const data = JSON.parse(await file.text()) as { format: string; shipment: Shipment };
      if (data.format !== "super-easy/v1" || !data.shipment?.id) throw new Error("invalid");
      const shipment = { ...data.shipment, readOnly: true };
      setShipments((items) => [shipment, ...items.filter((item) => item.id !== shipment.id)]);
      await persistShipment(shipment);
      setActiveId(shipment.id); setView("review"); setToast("Embarque importado com sucesso.");
    } catch { setToast("Este arquivo nao e um embarque Super Easy valido."); }
  }

  async function generatePdf(shipment: Shipment, provisional: boolean) {
    if (shipment.photos.length !== PHOTO_STEPS.length) { setToast("Conclua as 15 fotos antes de gerar o PDF."); return; }
    const { jsPDF } = await import("jspdf");
    const pdf = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4", compress: true });
    const logoData = await blobToDataUrl(await fetch("/capricornio-logo.png").then((response) => response.blob()));
    const pdfPhotos = await Promise.all(shipment.photos.map(async (photo) => ({ ...photo, pdfDataUrl: await optimizeForPdf(photo.dataUrl) })));
    const wine = [154, 32, 58] as const;
    const addHeader = (title = "EMBARQUE CONTAINER") => {
      pdf.setFillColor(...wine); pdf.rect(0, 0, 210, 5, "F");
      pdf.addImage(logoData, "PNG", 14, 12, 67, 28, undefined, "FAST");
      pdf.setFont("helvetica", "bold"); pdf.setTextColor(42, 38, 39); pdf.setFontSize(15); pdf.text(title, 196, 19, { align: "right" });
      pdf.setFontSize(7.5); pdf.setFont("helvetica", "normal"); pdf.text(`${COMPANY.address} | ${COMPANY.city} | ${COMPANY.phone}`, 196, 25, { align: "right" });
      pdf.setDrawColor(210); pdf.line(14, 44, 196, 44);
      if (provisional) {
        pdf.setTextColor(188, 174, 178); pdf.setFontSize(36); pdf.setFont("helvetica", "bold");
        pdf.text("PROVISORIO", 105, 155, { align: "center", angle: 35 });
      }
    };
    addHeader();
    const rows: Array<[string, string]> = [
      ["Data / Date", formatDate(shipment.createdAt)], ["Embarque / Shipment", shipment.shipmentOrder],
      ["Referencia / Reference", shipment.reference], ["Reserva / Reserve", shipment.reserve], ["Navio / Ship", shipment.ship],
      ["Destino / Destination", shipment.destination], ["OIC", shipment.oic], ["Container", shipment.container],
      ["Lacre / Seal", shipment.seal || "A preencher na finalizacao"], ["Cavalo / Vehicle", shipment.vehiclePlates.filter(Boolean).join(" / ")],
      ["Carreta / Cart", shipment.trailerPlates.filter(Boolean).join(" / ")], ["Quantidade / Quantity", `${shipment.quantity} sacas`],
      ["Peso liquido / Net weight", shipment.netWeight || "Nao informado"], ["Transportadora / Transporter", shipment.transporter],
      ["Motorista / Driver", shipment.driver], ["Operador / Operator", shipment.operator],
    ];
    let y = 54;
    rows.forEach(([label, value], index) => {
      if (index % 2 === 0) { pdf.setFillColor(248, 246, 246); pdf.rect(14, y - 5, 182, 10, "F"); }
      pdf.setFont("helvetica", "bold"); pdf.setTextColor(...wine); pdf.setFontSize(8); pdf.text(label.toUpperCase(), 18, y + 1);
      pdf.setFont("helvetica", "normal"); pdf.setTextColor(35); pdf.setFontSize(9.5); pdf.text(String(value), 80, y + 1);
      y += 10;
    });
    pdf.setFontSize(8); pdf.setTextColor(110); pdf.text(`Super Easy | Versao ${shipment.version}`, 14, 286); pdf.text("Pagina 1", 196, 286, { align: "right" });
    for (let i = 0; i < pdfPhotos.length; i += 2) {
      pdf.addPage(); addHeader("REGISTRO FOTOGRAFICO");
      const pair = pdfPhotos.slice(i, i + 2);
      pair.forEach((photo, index) => {
        const top = 51 + index * 112;
        pdf.setFont("helvetica", "bold"); pdf.setTextColor(...wine); pdf.setFontSize(9);
        pdf.text(`${String(photo.step + 1).padStart(2, "0")}  ${photo.label.toUpperCase()}`, 14, top);
        const props = pdf.getImageProperties(photo.pdfDataUrl);
        const boxW = 182; const boxH = 96;
        const ratio = Math.min(boxW / props.width, boxH / props.height);
        const w = props.width * ratio; const h = props.height * ratio;
        pdf.addImage(photo.pdfDataUrl, "JPEG", 14 + (boxW - w) / 2, top + 4, w, h, undefined, "FAST");
      });
      pdf.setFontSize(8); pdf.setTextColor(110); pdf.text(`Container ${shipment.container} | Ref. ${shipment.reference}`, 14, 286);
      pdf.text(`Pagina ${pdf.getNumberOfPages()}`, 196, 286, { align: "right" });
    }
    const filename = `SuperEasy_${safeName(shipment.container)}_${safeName(shipment.reference)}${provisional ? "_PROVISORIO" : ""}.pdf`;
    pdf.save(filename);
    if (!provisional) {
      const finalized = { ...shipment, status: "finalized" as ShipmentStatus, finalizedAt: new Date().toISOString(), updatedAt: new Date().toISOString() };
      setShipments((items) => items.map((item) => item.id === shipment.id ? finalized : item));
      await persistShipment(finalized); setToast("PDF final gerado e embarque arquivado."); setView("archive");
    } else setToast("PDF provisorio gerado.");
  }

  async function removeShipment(shipment: Shipment) {
    if (!confirm(`Excluir permanentemente o embarque ${shipment.container || shipment.reference}?`)) return;
    await deleteStoredShipment(shipment.id);
    setShipments((items) => items.filter((item) => item.id !== shipment.id));
    if (activeId === shipment.id) { setActiveId(null); setView("home"); }
    setToast("Embarque excluido deste aparelho.");
  }

  function goHome() { setView("home"); setActiveId(null); }

  return (
    <main className="app-shell">
      <header className="topbar">
        <button className="brand" onClick={goHome} aria-label="Ir para o inicio">
          <img src="/capricornio-logo.png" alt="Capricornio Coffees" />
          <span className="brand-divider" />
          <span><strong>Super Easy</strong><small>Embarques, do patio ao PDF</small></span>
        </button>
        <div className="top-actions">
          {installEvent && <button className="button button-quiet" onClick={() => installEvent.prompt?.()}>Instalar aplicativo</button>}
          <button className="icon-button" onClick={() => setView("import")} aria-label="Importar embarque">⇩</button>
          <div className="device-status"><span /> Offline pronto</div>
        </div>
      </header>

      <nav className="desktop-nav" aria-label="Navegacao principal">
        <button className={view === "home" ? "active" : ""} onClick={goHome}>Visao geral</button>
        <button className={view === "archive" ? "active" : ""} onClick={() => { setView("archive"); setActiveId(null); }}>Arquivados <span>{archived.length}</span></button>
        <button className={view === "import" ? "active" : ""} onClick={() => setView("import")}>Balanca / importar</button>
      </nav>

      {!ready ? <section className="loading"><span className="spinner" /> Abrindo seus embarques...</section> : null}

      {ready && view === "home" && (
        <div className="page dashboard-page">
          <section className="hero-panel">
            <div>
              <span className="eyebrow">OPERACAO DE HOJE</span>
              <h1>Seu embarque,<br /><em>super facil.</em></h1>
              <p>Registre cada etapa na ordem certa. O Super Easy salva o progresso e prepara tudo para a balanca.</p>
              <div className="hero-actions">
                <button className="button button-primary" onClick={startShipment}>+ Novo embarque</button>
                <button className="button button-secondary" onClick={() => setView("import")}>Importar arquivo</button>
              </div>
            </div>
            <div className="hero-summary">
              <div className="summary-ring"><strong>{drafts.length}</strong><span>em andamento</span></div>
              <div><strong>{shipments.reduce((sum, item) => sum + item.photos.length, 0)}</strong><span>fotos seguras</span></div>
              <div><strong>{storageSize}</strong><span>neste aparelho</span></div>
            </div>
          </section>

          <section className="section-block">
            <div className="section-heading"><div><span className="eyebrow">RASCUNHOS LOCAIS</span><h2>Embarques em andamento</h2></div><span>{drafts.length} registro{drafts.length === 1 ? "" : "s"}</span></div>
            {drafts.length === 0 ? (
              <div className="empty-state"><div className="empty-mark">15</div><h3>Nenhum embarque iniciado</h3><p>Comece um novo checklist. O progresso fica salvo automaticamente neste aparelho.</p><button className="button button-primary" onClick={startShipment}>Criar primeiro embarque</button></div>
            ) : (
              <div className="shipment-grid">
                {drafts.map((shipment) => <ShipmentCard key={shipment.id} shipment={shipment} onOpen={() => openShipment(shipment, shipment.photos.length ? "photos" : "form")} onExport={() => exportShipment(shipment)} onDelete={() => removeShipment(shipment)} />)}
              </div>
            )}
          </section>
        </div>
      )}

      {ready && view === "form" && active && (
        <div className="page workflow-page">
          <WorkflowHeader shipment={active} step={1} title="Dados do embarque" subtitle="Preencha o cabecalho antes de iniciar o registro fotografico." onBack={goHome} />
          <section className="form-card">
            <div className="company-fixed"><img src="/capricornio-logo.png" alt="" /><div><strong>{COMPANY.name}</strong><span>{COMPANY.address} · {COMPANY.city} · CNPJ {COMPANY.cnpj}</span></div><span>Dados fixos</span></div>
            <div className="form-grid">
              <Field label="Operador / Operator" value={active.operator} onChange={(value) => updateActive({ operator: value })} required wide />
              <Field label="Ordem / Shipment" value={active.shipmentOrder} onChange={(value) => updateActive({ shipmentOrder: value })} required />
              <Field label="Referencia / Reference" value={active.reference} onChange={(value) => updateActive({ reference: value })} required />
              <Field label="Reserva / Reserve" value={active.reserve} onChange={(value) => updateActive({ reserve: value })} required />
              <Field label="Navio / Ship" value={active.ship} onChange={(value) => updateActive({ ship: value })} required />
              <Field label="Destino / Destination" value={active.destination} onChange={(value) => updateActive({ destination: value })} required />
              <Field label="OIC" value={active.oic} onChange={(value) => updateActive({ oic: value })} required />
              <Field label="Container" value={active.container} onChange={(value) => updateActive({ container: value.toUpperCase() })} required />
              <Field label="Quantidade / Quantity" value={active.quantity} onChange={(value) => updateActive({ quantity: value })} required inputMode="numeric" suffix="sacas" />
              <Field label="Peso liquido / Net weight" value={active.netWeight} onChange={(value) => updateActive({ netWeight: value })} suffix="kg" />
              <Field label="Transportadora / Transporter" value={active.transporter} onChange={(value) => updateActive({ transporter: value })} required />
              <Field label="Motorista / Driver" value={active.driver} onChange={(value) => updateActive({ driver: value })} required />
              <PlateFields title="Cavalo / Vehicle" values={active.vehiclePlates} onChange={(vehiclePlates) => updateActive({ vehiclePlates })} />
              <PlateFields title="Carreta / Cart" values={active.trailerPlates} onChange={(trailerPlates) => updateActive({ trailerPlates })} />
            </div>
            <div className="form-footer"><span className={headerComplete ? "save-ok" : "save-wait"}>{headerComplete ? "✓ Cabecalho completo e salvo" : "Preencha os campos obrigatorios (*)"}</span><button className="button button-primary" disabled={!headerComplete} onClick={() => setView("photos")}>Iniciar fotos →</button></div>
          </section>
        </div>
      )}

      {ready && view === "photos" && active && (
        <div className="page workflow-page photo-page">
          <WorkflowHeader shipment={active} step={2} title="Registro fotografico" subtitle="Uma etapa por vez. Confirme a foto para liberar a proxima." onBack={() => setView("form")} />
          <section className="photo-workspace">
            <aside className="step-list">
              <div className="progress-copy"><strong>{completed} de 15</strong><span>etapas concluidas</span><div><i style={{ width: `${completed / 15 * 100}%` }} /></div></div>
              {PHOTO_STEPS.map((label, index) => {
                const done = active.photos.some((photo) => photo.step === index);
                const available = index <= completed;
                return <button key={label} className={`${done ? "done" : ""} ${index === currentStep && !done ? "current" : ""}`} disabled={!available} onClick={() => done ? setView("review") : chooseCamera(index)}><b>{done ? "✓" : index + 1}</b><span>{label}</span>{!available && <small>Bloqueada</small>}</button>;
              })}
            </aside>
            <div className="capture-card">
              {completed < 15 ? <>
                <span className="eyebrow">ETAPA {String(currentStep + 1).padStart(2, "0")}</span>
                <h2>{PHOTO_STEPS[currentStep]}</h2>
                <div className="camera-illustration"><div className="focus-corners" /><span>◎</span><p>Posicione o item inteiro dentro do enquadramento</p></div>
                <button className="button button-primary button-camera" onClick={() => chooseCamera(currentStep)}>Abrir camera</button>
                <p className="privacy-note">A foto fica apenas neste aparelho e recebe uma copia PNG apos a confirmacao.</p>
              </> : <div className="complete-card"><span>✓</span><h2>Checklist fotografico completo</h2><p>As 15 etapas foram confirmadas. Revise antes de enviar para a balanca.</p><button className="button button-primary" onClick={() => setView("review")}>Revisar embarque</button></div>}
            </div>
          </section>
        </div>
      )}

      {ready && view === "review" && active && (
        <div className="page workflow-page">
          <WorkflowHeader shipment={active} step={3} title={active.status === "finalized" ? "Embarque arquivado" : "Conferencia"} subtitle={active.status === "finalized" ? "Documento finalizado e bloqueado para edicao." : "Revise dados e fotos antes de enviar ou finalizar."} onBack={goHome} />
          <section className="review-layout">
            <div className="review-main">
              <div className="review-card data-review"><div className="card-title"><h2>Dados do embarque</h2>{active.status !== "finalized" && !active.readOnly && <button onClick={() => setView("form")}>Editar dados</button>}</div><DataSummary shipment={active} /></div>
              <div className="review-card"><div className="card-title"><h2>Registro fotografico</h2><span>{active.photos.length}/15</span></div><div className="photo-review-grid">{PHOTO_STEPS.map((label, index) => { const photo = active.photos.find((item) => item.step === index); return <article key={label} className={!photo ? "missing" : ""}>{photo ? <img src={photo.dataUrl} alt={label} /> : <div>Foto pendente</div>}<footer><b>{String(index + 1).padStart(2, "0")}</b><span>{label}</span>{photo && active.status !== "finalized" && !active.readOnly && <button onClick={() => replacePhoto(index)} aria-label={`Substituir ${label}`}>↻</button>}</footer></article>; })}</div></div>
            </div>
            <aside className="action-panel">
              <StatusPill status={active.status} />
              <h3>{active.container || "Container"}</h3><p>Referencia {active.reference || "-"}</p>
              <div className="check-summary"><span className={headerComplete ? "ok" : ""}>{headerComplete ? "✓" : "!"} Cabecalho completo</span><span className={active.photos.length === 15 ? "ok" : ""}>{active.photos.length === 15 ? "✓" : "!"} 15 fotos confirmadas</span><span className={active.seal ? "ok" : ""}>{active.seal ? "✓" : "!"} Numero do lacre</span></div>
              {active.status !== "finalized" ? <>
                <button className="button button-secondary wide-button" disabled={active.photos.length !== 15} onClick={() => generatePdf(active, true)}>Gerar PDF provisorio</button>
                <button className="button button-secondary wide-button" disabled={active.photos.length !== 15} onClick={() => exportShipment(active)}>Exportar para balanca</button>
                <label className="seal-field"><span>Lacre / Seal <b>*</b></span><input value={active.seal} readOnly={active.readOnly} onChange={(event) => updateActive({ seal: event.target.value.toUpperCase() })} placeholder="Informe na etapa final" /></label>
                <button className="button button-primary wide-button" disabled={active.photos.length !== 15 || !active.seal} onClick={() => { if (confirm("Finalizar permanentemente? Este embarque nao podera mais ser editado.")) generatePdf(active, false); }}>Finalizar e gerar PDF</button>
                <small>A finalizacao e permanente. Use o PDF provisorio para conferir antes.</small>
              </> : <><button className="button button-secondary wide-button" onClick={() => generatePdf(active, false)}>Baixar PDF novamente</button><button className="delete-button" onClick={() => removeShipment(active)}>Excluir deste aparelho</button></>}
            </aside>
          </section>
        </div>
      )}

      {ready && view === "archive" && (
        <div className="page list-page"><div className="page-title"><span className="eyebrow">ARQUIVO LOCAL</span><h1>Embarques finalizados</h1><p>Documentos bloqueados e guardados somente neste aparelho.</p></div>{archived.length ? <div className="shipment-grid">{archived.map((shipment) => <ShipmentCard key={shipment.id} shipment={shipment} onOpen={() => openShipment(shipment, "review")} onExport={() => generatePdf(shipment, false)} onDelete={() => removeShipment(shipment)} />)}</div> : <div className="empty-state"><div className="empty-mark">✓</div><h3>Nenhum embarque arquivado</h3><p>Os documentos finalizados pela balanca aparecerao aqui.</p></div>}</div>
      )}

      {ready && view === "import" && (
        <div className="page import-page"><section className="import-panel"><div className="import-icon">SE</div><span className="eyebrow">MODO BALANCA</span><h1>Importar para conferencia</h1><p>Abra o arquivo <strong>.supereasy</strong> recebido do operador. Os dados e as fotos permanecem somente neste computador.</p><button className="button button-primary" onClick={() => importRef.current?.click()}>Selecionar arquivo .supereasy</button><input ref={importRef} hidden type="file" accept=".supereasy,application/json" onChange={(event) => { const file = event.target.files?.[0]; if (file) importShipment(file); event.currentTarget.value = ""; }} /><div className="import-notes"><span>✓ Conferencia somente leitura</span><span>✓ PDF final ate 10 MB</span><span>✓ Nenhum envio para nuvem</span></div></section></div>
      )}

      <input ref={fileRef} hidden type="file" accept="image/*" capture="environment" onChange={(event) => { const file = event.target.files?.[0]; if (file && pendingStep !== null) processPhoto(file, pendingStep); event.currentTarget.value = ""; }} />

      {pendingPhoto && !backupPrompt && <div className="modal-backdrop"><div className="photo-modal"><div className="modal-head"><div><span className="eyebrow">CONFIRA A FOTO</span><h2>{pendingPhoto.label}</h2></div><button onClick={() => { setPendingPhoto(null); setPendingStep(null); }} aria-label="Fechar">×</button></div><img src={pendingPhoto.dataUrl} alt="Foto capturada para conferencia" /><p>A imagem esta nitida, completa e com a identificacao legivel?</p><div><button className="button button-secondary" onClick={() => { setPendingPhoto(null); if (pendingStep !== null) chooseCamera(pendingStep); }}>Refazer foto</button><button className="button button-primary" onClick={confirmPhoto}>Confirmar e salvar PNG</button></div></div></div>}
      {backupPrompt && <div className="modal-backdrop"><div className="confirm-modal"><span className="confirm-icon">⇩</span><h2>A copia foi salva no aparelho?</h2><p>No iPhone, escolha “Salvar imagem” ou “Salvar em Arquivos”. Confirme abaixo para liberar a proxima etapa.</p><button className="button button-primary wide-button" onClick={finishBackup}>Sim, copia salva</button><button className="button button-quiet wide-button" onClick={() => pendingPhoto && saveBackup(pendingPhoto)}>Salvar novamente</button></div></div>}
      {toast && <div className="toast" role="status">{toast}</div>}

      <nav className="mobile-nav"><button className={view === "home" ? "active" : ""} onClick={goHome}><b>⌂</b>Inicio</button><button onClick={startShipment}><b>＋</b>Novo</button><button className={view === "archive" ? "active" : ""} onClick={() => setView("archive")}><b>▣</b>Arquivo</button><button className={view === "import" ? "active" : ""} onClick={() => setView("import")}><b>⇩</b>Importar</button></nav>
    </main>
  );
}

function WorkflowHeader({ shipment, step, title, subtitle, onBack }: { shipment: Shipment; step: number; title: string; subtitle: string; onBack: () => void }) {
  return <div className="workflow-header"><button className="back-button" onClick={onBack}>←</button><div><div className="breadcrumbs"><span>Super Easy</span><i>/</i><span>{shipment.container || "Novo embarque"}</span></div><h1>{title}</h1><p>{subtitle}</p></div><div className="workflow-progress">{[1, 2, 3].map((item) => <span key={item} className={item < step ? "done" : item === step ? "active" : ""}><b>{item < step ? "✓" : item}</b><small>{item === 1 ? "Dados" : item === 2 ? "Fotos" : "Conferencia"}</small></span>)}</div></div>;
}

function Field({ label, value, onChange, required, wide, inputMode, suffix }: { label: string; value: string; onChange: (value: string) => void; required?: boolean; wide?: boolean; inputMode?: "numeric"; suffix?: string }) {
  return <label className={`field ${wide ? "wide" : ""}`}><span>{label} {required && <b>*</b>}</span><div><input value={value} inputMode={inputMode} onChange={(event) => onChange(event.target.value)} />{suffix && <em>{suffix}</em>}</div></label>;
}

function PlateFields({ title, values, onChange }: { title: string; values: string[]; onChange: (values: string[]) => void }) {
  return <fieldset className="plate-fields"><legend>{title} <b>*</b></legend>{values.map((value, index) => <div key={index}><input aria-label={`${title} ${index + 1}`} value={value} placeholder="ABC1D23" onChange={(event) => { const next = [...values]; next[index] = event.target.value.toUpperCase(); onChange(next); }} />{values.length > 1 && <button type="button" onClick={() => onChange(values.filter((_, itemIndex) => itemIndex !== index))} aria-label="Remover placa">×</button>}</div>)}<button type="button" className="add-plate" onClick={() => onChange([...values, ""])}>+ Adicionar placa</button></fieldset>;
}

function DataSummary({ shipment }: { shipment: Shipment }) {
  const items = [["Referencia", shipment.reference], ["Reserva", shipment.reserve], ["Navio", shipment.ship], ["Destino", shipment.destination], ["OIC", shipment.oic], ["Container", shipment.container], ["Lacre", shipment.seal || "Pendente"], ["Cavalo", shipment.vehiclePlates.filter(Boolean).join(" / ")], ["Carreta", shipment.trailerPlates.filter(Boolean).join(" / ")], ["Quantidade", `${shipment.quantity} sacas`], ["Transportadora", shipment.transporter], ["Motorista", shipment.driver], ["Operador", shipment.operator]];
  return <div className="data-summary">{items.map(([label, value]) => <div key={label}><span>{label}</span><strong>{value || "-"}</strong></div>)}</div>;
}

function ShipmentCard({ shipment, onOpen, onExport, onDelete }: { shipment: Shipment; onOpen: () => void; onExport: () => void; onDelete: () => void }) {
  const percent = Math.round(shipment.photos.length / 15 * 100);
  return <article className="shipment-card"><div className="card-top"><StatusPill status={shipment.status} /><button className="more-button" onClick={onDelete} aria-label="Excluir embarque">×</button></div><button className="card-body" onClick={onOpen}><span className="container-label">CONTAINER</span><h3>{shipment.container || "Sem numero"}</h3><p>Ref. {shipment.reference || "A preencher"}</p><div className="card-meta"><span><b>{shipment.photos.length}</b>/15 fotos</span><span>v{shipment.version}</span><span>{formatDate(shipment.updatedAt, true)}</span></div><div className="card-progress"><i style={{ width: `${percent}%` }} /></div></button><footer><button onClick={onOpen}>{shipment.status === "finalized" ? "Visualizar" : "Continuar"} →</button><button onClick={onExport}>{shipment.status === "finalized" ? "PDF" : "Exportar"}</button></footer></article>;
}
