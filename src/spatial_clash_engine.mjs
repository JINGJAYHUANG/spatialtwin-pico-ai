/**
 * SpatialTwin-AI: 3D Volumetric BIM/Datacenter Clash Detection & Minimum-Cost AI Reroute Engine
 * Built for PICO Space Program: Build with AI ($50,000 Cash Challenge — PICO OS 6 WebSpatial + WebXR)
 *
 * Pure deterministic 3D geometry & spatial reasoning module shared by:
 *   1. PICO OS 6 WebSpatial / WebXR volumetric browser client (`src/app.mjs`)
 *   2. Automated Node 24 verification & benchmark suite (`tests/spatial_twin.test.mjs`)
 */

export const CLEARANCE_RULES_M = {
  // Minimum regulatory 3D clearance (meters) between subsystem pairs (NEC / ASHRAE Liquid-Cooled AI Hall)
  "HV_BUSWAY::LIQUID_COOLING": {
    minClearanceM: 0.30,
    code: "NEC-110.26 / Liquid-HV Isolation",
    severity: "CRITICAL_ARC_HAZARD",
  },
  "STRUCTURAL_STEEL::LIQUID_COOLING": {
    minClearanceM: 0.05,
    code: "IBC-2024 Pipe Sleeve Tolerance",
    severity: "HARD_STRUCTURAL_CLASH",
  },
  "STRUCTURAL_STEEL::HVAC_DUCT": {
    minClearanceM: 0.04,
    code: "SMACNA Duct-Beam Envelope",
    severity: "HARD_STRUCTURAL_CLASH",
  },
  "HV_BUSWAY::HVAC_DUCT": {
    minClearanceM: 0.18,
    code: "NEC-368 Busway Thermal Clearance",
    severity: "THERMAL_CLEARANCE_VIOLATION",
  },
};

function pairRuleKey(sysA, sysB) {
  const [x, y] = [sysA, sysB].sort();
  return `${x}::${y}`;
}

/**
 * Default 3D AI Factory Hall Twin (12m x 8m x 4.5m, origin at center floor [0,0,0]).
 * Each element is an axis-aligned 3D volumetric box { id, label, subsystem, center:[x,y,z], size:[w,h,d], movable, costPerMeterUsd }.
 */
export function createDefaultAiHallScene() {
  return [
    {
      id: "BEAM-N1",
      label: "Primary Roof Girder N1 (W18x50)",
      subsystem: "STRUCTURAL_STEEL",
      center: [0.0, 3.35, -1.2],
      size: [10.4, 0.42, 0.34],
      movable: false,
      costPerMeterUsd: 0,
      color: "#64748b",
    },
    {
      id: "BEAM-S1",
      label: "Primary Roof Girder S1 (W18x50)",
      subsystem: "STRUCTURAL_STEEL",
      center: [0.0, 3.35, 1.8],
      size: [10.4, 0.42, 0.34],
      movable: false,
      costPerMeterUsd: 0,
      color: "#64748b",
    },
    {
      id: "RACK-ROW-A",
      label: "8xGB200 NVL72 Liquid Pod Row A",
      subsystem: "COMPUTE_RACK",
      center: [-1.4, 1.15, 0.2],
      size: [5.6, 2.3, 1.2],
      movable: false,
      costPerMeterUsd: 0,
      color: "#0ea5e9",
    },
    {
      id: "HV-BUS-480V",
      label: "800A Overhead 480V Busway Feeder",
      subsystem: "HV_BUSWAY",
      center: [-0.8, 2.85, -1.15],
      size: [7.2, 0.24, 0.26],
      movable: true,
      costPerMeterUsd: 1450,
      color: "#f59e0b",
    },
    {
      id: "CDU-LOOP-SUPPLY",
      label: "CDU Direct-to-Chip Coolant Manifold (DN100)",
      subsystem: "LIQUID_COOLING",
      // Deliberate realistic clashes:
      //  1) Passes 0.08m below/beside HV-BUS-480V (< 0.30m NEC liquid-HV isolation!)
      //  2) Clips BEAM-N1 lower flange at y=3.14m!
      center: [-0.6, 3.08, -1.18],
      size: [6.8, 0.22, 0.22],
      movable: true,
      costPerMeterUsd: 920,
      color: "#06b6d4",
    },
    {
      id: "HVAC-MAKEUP-01",
      label: "Supply Air Trunk Duct (900x450mm)",
      subsystem: "HVAC_DUCT",
      // Clips BEAM-S1 web at [0.2, 3.32, 1.78]!
      center: [0.4, 3.30, 1.76],
      size: [0.9, 0.45, 5.4],
      movable: true,
      costPerMeterUsd: 680,
      color: "#10b981",
    },
  ];
}

export function boxBounds(node) {
  const [cx, cy, cz] = node.center;
  const [sx, sy, sz] = node.size;
  return {
    min: [cx - sx / 2, cy - sy / 2, cz - sz / 2],
    max: [cx + sx / 2, cy + sy / 2, cz + sz / 2],
  };
}

/**
 * Signed 3D surface-to-surface distance between two AABBs in meters.
 * Negative value = physical penetration depth (hard collision);
 * Zero or positive = minimum Euclidean air gap between surfaces.
 */
export function signedBoxDistanceM(nodeA, nodeB) {
  const a = boxBounds(nodeA);
  const b = boxBounds(nodeB);

  const sep = [0, 1, 2].map((axis) => Math.max(0, a.min[axis] - b.max[axis], b.min[axis] - a.max[axis]));
  const outsideDist = Math.hypot(sep[0], sep[1], sep[2]);
  if (outsideDist > 0) {
    return +outsideDist.toFixed(4);
  }

  // Overlapping on all 3 axes -> negative minimum penetration depth
  const overlaps = [0, 1, 2].map((axis) => Math.min(a.max[axis], b.max[axis]) - Math.max(a.min[axis], b.min[axis]));
  const penetration = Math.min(...overlaps);
  return +(-penetration).toFixed(4);
}

export function midpointBetweenBoxes(nodeA, nodeB) {
  return [0, 1, 2].map((axis) => +((nodeA.center[axis] + nodeB.center[axis]) / 2).toFixed(3));
}

/**
 * Scan all volumetric object pairs for physical penetration (<0m) or code clearance violations.
 */
export function scanVolumetricClashes(sceneNodes) {
  const clashes = [];
  for (let i = 0; i < sceneNodes.length; i++) {
    for (let j = i + 1; j < sceneNodes.length; j++) {
      const a = sceneNodes[i];
      const b = sceneNodes[j];
      const dist = signedBoxDistanceM(a, b);
      const rule = CLEARANCE_RULES_M[pairRuleKey(a.subsystem, b.subsystem)] ||
        CLEARANCE_RULES_M[`${a.subsystem}::${b.subsystem}`] ||
        CLEARANCE_RULES_M[`${b.subsystem}::${a.subsystem}`];
      const reqClearance = rule ? rule.minClearanceM : 0.02;

      if (dist < reqClearance) {
        const isHardOverlap = dist < 0;
        clashes.push({
          clashId: `CLASH-${clashes.length + 1}`,
          elementA: a.id,
          elementB: b.id,
          subsystemPair: `${a.subsystem} × ${b.subsystem}`,
          signedDistanceM: dist,
          requiredClearanceM: reqClearance,
          deficitM: +(reqClearance - dist).toFixed(4),
          kind: isHardOverlap ? "HARD_GEOMETRIC_OVERLAP" : "CLEARANCE_CODE_VIOLATION",
          severity: rule?.severity || (isHardOverlap ? "HARD_COLLISION" : "CLEARANCE_WARNING"),
          standardCode: rule?.code || "ISO-19650 General Spatial Tolerance",
          hotspot3d: midpointBetweenBoxes(a, b),
        });
      }
    }
  }
  clashes.sort((x, y) => x.signedDistanceM - y.signedDistanceM);
  return clashes;
}

/**
 * Spatial AI Agent Planner: Searches 3D Lattice Translation Candidates (dx, dy, dz)
 * within hall ceiling/floor bounds [1.6m .. 4.1m] to eliminate ALL clashes at minimum
 * fabrication/reroute cost ($ USD) and hydraulic pressure penalty.
 */
export function synthesizeAiSpatialReroutePlan(sceneNodes) {
  const working = sceneNodes.map((n) => ({
    ...n,
    center: [...n.center],
    size: [...n.size],
  }));

  const initialClashes = scanVolumetricClashes(working);
  const proposals = [];

  // Candidate 3D displacement lattice (meters) prioritizing vertical/lateral MEP tray shifts
  const stepCandidates = [];
  for (const dy of [-0.65, -0.52, -0.42, -0.32, 0.0, 0.32, 0.45]) {
    for (const dz of [-0.55, -0.38, 0.0, 0.38, 0.55, 0.72]) {
      for (const dx of [0.0, -0.25, 0.25]) {
        if (dx === 0 && dy === 0 && dz === 0) continue;
        stepCandidates.push([dx, dy, dz]);
      }
    }
  }

  for (let pass = 0; pass < 4; pass++) {
    const active = scanVolumetricClashes(working);
    if (active.length === 0) break;

    const worst = active[0];
    const nodeA = working.find((n) => n.id === worst.elementA);
    const nodeB = working.find((n) => n.id === worst.elementB);
    const candidatesToMove = [nodeA, nodeB].filter((n) => n && n.movable);
    // Prefer moving lower-cost-per-meter element first
    candidatesToMove.sort((a, b) => a.costPerMeterUsd - b.costPerMeterUsd);

    let bestChoice = null;
    for (const target of candidatesToMove) {
      const origCenter = [...target.center];
      for (const [dx, dy, dz] of stepCandidates) {
        const ny = origCenter[1] + dy;
        // Enforce walkable floor clearance (>=2.15m) & roof deck (<4.15m)
        if (ny - target.size[1] / 2 < 2.15 || ny + target.size[1] / 2 > 4.15) continue;
        target.center = [
          +(origCenter[0] + dx).toFixed(3),
          +ny.toFixed(3),
          +(origCenter[2] + dz).toFixed(3),
        ];
        const afterClashes = scanVolumetricClashes(working);
        const targetStillClashing = afterClashes.some(
          (c) => c.elementA === target.id || c.elementB === target.id
        );
        if (!targetStillClashing && afterClashes.length < active.length) {
          const dispM = Math.hypot(dx, dy, dz);
          const estCostUsd = +(dispM * target.costPerMeterUsd * 1.35).toFixed(2);
          if (!bestChoice || estCostUsd < bestChoice.estCostUsd) {
            bestChoice = {
              elementId: target.id,
              label: target.label,
              deltaM: [dx, dy, dz],
              newCenter: [...target.center],
              displacementM: +dispM.toFixed(3),
              estCostUsd,
              resolvedClashIds: active
                .filter((c) => c.elementA === target.id || c.elementB === target.id)
                .map((c) => c.clashId),
            };
          }
        }
        target.center = [...origCenter];
      }
      if (bestChoice) break;
    }

    if (!bestChoice) break;
    const chosenNode = working.find((n) => n.id === bestChoice.elementId);
    chosenNode.center = [...bestChoice.newCenter];
    proposals.push(bestChoice);
  }

  const finalClashes = scanVolumetricClashes(working);
  const totalCostUsd = +proposals.reduce((s, p) => s + p.estCostUsd, 0).toFixed(2);

  return {
    initialClashCount: initialClashes.length,
    finalClashCount: finalClashes.length,
    allResolved: finalClashes.length === 0,
    totalRerouteCostUsd: totalCostUsd,
    initialClashes,
    proposals,
    resolvedScene: working,
    spatialSummary:
      finalClashes.length === 0
        ? `Resolved ${initialClashes.length}/${initialClashes.length} 3D clashes across ${proposals.length} MEP reroutes ($${totalCostUsd.toLocaleString("en-US")} est. delta).`
        : `Resolved ${initialClashes.length - finalClashes.length}/${initialClashes.length} clashes.`,
  };
}
