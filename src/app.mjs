import {
  createDefaultAiHallScene,
  scanVolumetricClashes,
  synthesizeAiSpatialReroutePlan,
} from "./spatial_clash_engine.mjs";

const canvas = document.getElementById("holo-canvas");
const ctx = canvas.getContext("2d");

let scene = createDefaultAiHallScene();
let lastPlan = null;
let selectedId = "CDU-LOOP-SUPPLY";
let camera = { yaw: -0.62, pitch: 0.44, scale: 56, dragging: false, lx: 0, ly: 0 };
let pulsePhase = 0;

function project3D([x, y, z]) {
  // Center scene around y=2.0m height
  const py = y - 2.0;
  const cosY = Math.cos(camera.yaw), sinY = Math.sin(camera.yaw);
  const cosP = Math.cos(camera.pitch), sinP = Math.sin(camera.pitch);

  const rx = x * cosY - z * sinY;
  const rz = x * sinY + z * cosY;
  const ry = py * cosP - rz * sinP;
  const depth = py * sinP + rz * cosP + 13.5;

  const perspective = 12.5 / Math.max(3.5, depth);
  return {
    sx: canvas.width * 0.5 + rx * camera.scale * perspective,
    sy: canvas.height * 0.56 - ry * camera.scale * perspective,
    depth,
  };
}

function boxCorners(node) {
  const [cx, cy, cz] = node.center;
  const [sx, sy, sz] = node.size.map((v) => v / 2);
  return [
    [cx - sx, cy - sy, cz - sz],
    [cx + sx, cy - sy, cz - sz],
    [cx + sx, cy - sy, cz + sz],
    [cx - sx, cy - sy, cz + sz],
    [cx - sx, cy + sy, cz - sz],
    [cx + sx, cy + sy, cz - sz],
    [cx + sx, cy + sy, cz + sz],
    [cx - sx, cy + sy, cz + sz],
  ];
}

const EDGES = [
  [0,1],[1,2],[2,3],[3,0],
  [4,5],[5,6],[6,7],[7,4],
  [0,4],[1,5],[2,6],[3,7],
];

function drawHologram() {
  ctx.clearRect(0, 0, canvas.width, canvas.height);

  // 1. Draw 12m x 8m spatial floor reference grid (y = 0m)
  ctx.strokeStyle = "rgba(56, 189, 248, 0.14)";
  ctx.lineWidth = 1;
  for (let gx = -6; gx <= 6; gx += 1) {
    const a = project3D([gx, 0, -4]);
    const b = project3D([gx, 0, 4]);
    ctx.beginPath(); ctx.moveTo(a.sx, a.sy); ctx.lineTo(b.sx, b.sy); ctx.stroke();
  }
  for (let gz = -4; gz <= 4; gz += 1) {
    const a = project3D([-6, 0, gz]);
    const b = project3D([6, 0, gz]);
    ctx.beginPath(); ctx.moveTo(a.sx, a.sy); ctx.lineTo(b.sx, b.sy); ctx.stroke();
  }

  // Painter's sort back-to-front by center depth
  const clashes = scanVolumetricClashes(scene);
  const clashingIds = new Set(clashes.flatMap((c) => [c.elementA, c.elementB]));
  const sortedNodes = [...scene].sort(
    (a, b) => project3D(b.center).depth - project3D(a.center).depth
  );

  for (const node of sortedNodes) {
    const pts = boxCorners(node).map(project3D);
    const isSelected = node.id === selectedId;
    const hasClash = clashingIds.has(node.id);

    // Translucent volumetric top & front face fill
    ctx.fillStyle = hasClash
      ? "rgba(239, 68, 68, 0.22)"
      : `${node.color}2e`;
    ctx.beginPath();
    for (const idx of [4, 5, 6, 7]) {
      if (idx === 4) ctx.moveTo(pts[idx].sx, pts[idx].sy);
      else ctx.lineTo(pts[idx].sx, pts[idx].sy);
    }
    ctx.closePath();
    ctx.fill();

    ctx.strokeStyle = hasClash ? "#ef4444" : (isSelected ? "#ffffff" : node.color);
    ctx.lineWidth = isSelected ? 2.4 : 1.5;
    for (const [u, v] of EDGES) {
      ctx.beginPath();
      ctx.moveTo(pts[u].sx, pts[u].sy);
      ctx.lineTo(pts[v].sx, pts[v].sy);
      ctx.stroke();
    }

    const cProj = project3D(node.center);
    ctx.fillStyle = "#e2e8f0";
    ctx.font = "600 11px Inter, system-ui, sans-serif";
    ctx.fillText(node.id, cProj.sx - 28, cProj.sy - 6);
  }

  // 3. Draw pulsing 3D volumetric clash hotspots
  pulsePhase += 0.08;
  for (const cl of clashes) {
    const hp = project3D(cl.hotspot3d);
    const r = 10 + 4 * Math.sin(pulsePhase);
    ctx.beginPath();
    ctx.arc(hp.sx, hp.sy, r, 0, Math.PI * 2);
    ctx.fillStyle = "rgba(239, 68, 68, 0.34)";
    ctx.fill();
    ctx.strokeStyle = "#fca5a5";
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = "#fecaca";
    ctx.font = "700 11px Inter, sans-serif";
    ctx.fillText(`${cl.clashId} (${cl.signedDistanceM}m)`, hp.sx + 13, hp.sy + 4);
  }
}

function updatePanels() {
  const clashes = scanVolumetricClashes(scene);
  const kpiClashes = document.getElementById("kpi-clashes");
  kpiClashes.textContent = clashes.length === 0 ? "0 (PASS)" : `${clashes.length} ACTIVE`;
  kpiClashes.style.color = clashes.length === 0 ? "var(--emerald)" : "var(--danger)";

  document.getElementById("kpi-cost").textContent = lastPlan
    ? `$${lastPlan.totalRerouteCostUsd.toLocaleString("en-US")}`
    : "$0";

  document.getElementById("subsystem-list").innerHTML = scene
    .map(
      (n) => `
      <div class="node-card" style="cursor:pointer;border-color:${n.id === selectedId ? "var(--cyan)" : "rgba(148,163,184,0.2)"}" data-node="${n.id}">
        <div style="display:flex;justify-content:space-between;">
          <strong>${n.id}</strong>
          <span style="color:${n.color};font-size:0.72rem;font-weight:700;">${n.subsystem}</span>
        </div>
        <div style="color:var(--muted);font-size:0.74rem;margin-top:0.15rem;">${n.label}</div>
      </div>`
    )
    .join("");

  document.querySelectorAll("[data-node]").forEach((el) => {
    el.addEventListener("click", () => {
      selectedId = el.getAttribute("data-node");
      updatePanels();
    });
  });

  document.getElementById("clash-list").innerHTML = clashes.length
    ? clashes
        .map(
          (c) => `
        <div class="clash-card">
          <div style="display:flex;justify-content:space-between;align-items:center;">
            <strong>${c.elementA} × ${c.elementB}</strong>
            <span class="badge badge-danger">${c.signedDistanceM}m</span>
          </div>
          <div style="color:var(--muted);margin-top:0.2rem;">Req ≥ ${c.requiredClearanceM}m · ${c.standardCode}</div>
          <div style="color:#fca5a5;font-size:0.73rem;margin-top:0.15rem;">Hotspot XYZ: (${c.hotspot3d.join(", ")})m</div>
        </div>`
        )
        .join("")
    : `<div class="prop-card"><span class="badge badge-ok">ZERO CLASHES</span> All NEC-110.26, IBC-2024 &amp; SMACNA 3D clearances satisfied.</div>`;

  const sel = scene.find((n) => n.id === selectedId) || scene[0];
  document.getElementById("selected-telemetry").innerHTML = `
    <div><strong>${sel.id}</strong> — ${sel.label}</div>
    <div style="margin-top:0.25rem;">Center XYZ: <code>(${sel.center.join("m, ")}m)</code></div>
    <div>Envelope WHD: <code>${sel.size.join("m × ")}m</code></div>
    <div>Movable MEP: <strong>${sel.movable ? "Yes ($" + sel.costPerMeterUsd + "/m)" : "Fixed Primary Structure"}</strong></div>
  `;

  const aiLog = document.getElementById("ai-log");
  if (!lastPlan) {
    aiLog.innerHTML = `<div class="node-card">Spatial AI Agent ready — detected <strong>${clashes.length}</strong> 3D geometric/clearance violations in AI Hall Twin. Click <em>Run Spatial AI Auto-Reroute</em> to compute minimum-cost 3D translations.</div>`;
  } else {
    aiLog.innerHTML =
      `<div class="prop-card"><strong>${lastPlan.spatialSummary}</strong></div>` +
      lastPlan.proposals
        .map(
          (p) => `
        <div class="prop-card">
          <strong>Move ${p.elementId}</strong> by <code>Δ(${p.deltaM.join(", ")})m</code>
          <div style="color:var(--muted);margin-top:0.18rem;">New XYZ: (${p.newCenter.join(", ")})m · Est. $${p.estCostUsd}</div>
        </div>`
        )
        .join("");
  }
}

canvas.addEventListener("pointerdown", (e) => {
  camera.dragging = true;
  camera.lx = e.clientX;
  camera.ly = e.clientY;
});
window.addEventListener("pointerup", () => { camera.dragging = false; });
window.addEventListener("pointermove", (e) => {
  if (!camera.dragging) return;
  camera.yaw += (e.clientX - camera.lx) * 0.007;
  camera.pitch = Math.max(-0.2, Math.min(1.15, camera.pitch + (e.clientY - camera.ly) * 0.006));
  camera.lx = e.clientX;
  camera.ly = e.clientY;
});

canvas.addEventListener("click", (e) => {
  const rect = canvas.getBoundingClientRect();
  const mx = ((e.clientX - rect.left) / rect.width) * canvas.width;
  const my = ((e.clientY - rect.top) / rect.height) * canvas.height;
  let best = null, bestDist = 55;
  for (const n of scene) {
    const p = project3D(n.center);
    const d = Math.hypot(p.sx - mx, p.sy - my);
    if (d < bestDist) { bestDist = d; best = n; }
  }
  if (best) { selectedId = best.id; updatePanels(); }
});

document.getElementById("z-depth-slider").addEventListener("input", (e) => {
  const z = Number(e.target.value);
  document.querySelector(".stage-center").style.transform = `translateZ(${z}px)`;
});

document.getElementById("btn-ai-solve").addEventListener("click", () => {
  lastPlan = synthesizeAiSpatialReroutePlan(scene);
  scene = lastPlan.resolvedScene;
  updatePanels();
});

document.getElementById("btn-reset-scene").addEventListener("click", () => {
  scene = createDefaultAiHallScene();
  lastPlan = null;
  updatePanels();
});

document.getElementById("btn-enter-xr").addEventListener("click", async () => {
  const statusEl = document.getElementById("xr-status");
  if (navigator.xr && (await navigator.xr.isSessionSupported("immersive-ar").catch(() => false))) {
    statusEl.textContent = "PICO OS 6 WebXR Immersive-AR Passthrough Active!";
  } else {
    statusEl.textContent = "PICO WebSpatial Simulator Mode (No physical HMD required)";
  }
});

document.getElementById("btn-export-ifc").addEventListener("click", () => {
  const payload = {
    project: "SpatialTwin-AI PICO OS 6 Volumetric Sign-Off",
    exportedAtUtc: new Date().toISOString(),
    remainingClashes: scanVolumetricClashes(scene),
    aiReroutePlan: lastPlan,
    elements: scene,
  };
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = "spatialtwin_pico_signoff.json";
  a.click();
});

function animate() {
  drawHologram();
  requestAnimationFrame(animate);
}
updatePanels();
animate();
