import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

import {
  createDefaultAiHallScene,
  scanVolumetricClashes,
  signedBoxDistanceM,
  synthesizeAiSpatialReroutePlan,
} from "../src/spatial_clash_engine.mjs";

test("signedBoxDistanceM distinguishes physical 3D penetration from positive air gap", () => {
  const boxA = { center: [0, 2, 0], size: [2, 2, 2] };
  const boxOverlap = { center: [1.5, 2, 0], size: [2, 2, 2] }; // overlaps by 0.5m along X
  const boxSeparated = { center: [3.0, 2, 0], size: [2, 2, 2] }; // separated by 1.0m air gap along X

  assert.equal(signedBoxDistanceM(boxA, boxOverlap), -0.5);
  assert.equal(signedBoxDistanceM(boxA, boxSeparated), 1.0);
});

test("default AI Hall Twin surfaces NEC-110.26 HV-Liquid & IBC structural clashes", () => {
  const scene = createDefaultAiHallScene();
  const clashes = scanVolumetricClashes(scene);

  assert.ok(clashes.length >= 3, `Expected >=3 clashes, got ${clashes.length}`);
  const severities = new Set(clashes.map((c) => c.severity));
  assert.ok(severities.has("CRITICAL_ARC_HAZARD"));
  assert.ok(severities.has("HARD_STRUCTURAL_CLASH"));
});

test("Spatial AI Auto-Reroute resolves 100% of 3D clashes while respecting floor/roof bounds", () => {
  const scene = createDefaultAiHallScene();
  const plan = synthesizeAiSpatialReroutePlan(scene);

  assert.equal(plan.allResolved, true);
  assert.equal(plan.finalClashCount, 0);
  assert.ok(plan.proposals.length >= 2);
  assert.ok(plan.totalRerouteCostUsd > 0 && plan.totalRerouteCostUsd < 5000);

  // Verify fixed structural steel beams never moved and walkable clearance >=2.15m holds
  for (const orig of scene.filter((n) => !n.movable)) {
    const after = plan.resolvedScene.find((n) => n.id === orig.id);
    assert.deepEqual(after.center, orig.center);
  }
  for (const moved of plan.resolvedScene.filter((n) => n.movable)) {
    const bottomY = moved.center[1] - moved.size[1] / 2;
    const topY = moved.center[1] + moved.size[1] / 2;
    assert.ok(bottomY >= 2.15, `${moved.id} violated 2.15m head clearance: ${bottomY}`);
    assert.ok(topY <= 4.15, `${moved.id} violated 4.15m roof deck: ${topY}`);
  }
});

test("PICO OS 6 WebSpatial manifest & HTML enable-xr markers are configured cleanly", async () => {
  const manifest = JSON.parse(
    await readFile(new URL("../manifest.webmanifest", import.meta.url), "utf8")
  );
  assert.ok(manifest.xr_main_scene && manifest.xr_main_scene.default_size.depth > 0);
  const html = await readFile(new URL("../index.html", import.meta.url), "utf8");
  assert.ok(html.includes("enable-xr"));
  assert.ok(html.includes("--xr-back"));
});
