# SpatialTwin-AI — PICO OS 6 Volumetric 3D BIM & MEP Clash Workbench

**Competition**: PICO Space Program: *Build with AI* (`$50,000` Cash Pool — opened Nov 18, 2026; WebSpatial + WebXR + Agentic AI Tracks)  
**Runtime Compatibility**: PICO OS 6 WebSpatial Runtime (`enable-xr`, `--xr-back`, `xr_main_scene` manifest), WebXR `immersive-ar` Passthrough, and Zero-HMD Desktop/Emulator 6DoF Spatial Mode.

## Quickstart & Verification
```bash
# 1. Run 4/4 automated 3D geometry, NEC-110.26 clash, AI reroute, and WebSpatial manifest tests
node --test tests/spatial_twin.test.mjs

# 2. Render 1920x1080 H.264 automated 3D replay walkthrough video
node scripts/render_spatial_demo_mp4.mjs

# 3. Serve locally for PICO Emulator / Desktop Browser
python3 -m http.server 8095
```
