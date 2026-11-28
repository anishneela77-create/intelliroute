# IntelliRoute - AI Smart Traffic Navigation System

**IntelliRoute** is an intelligent traffic and navigation web application. It evaluates highway and arterial road networks, compares traffic delays and congestion levels, and automatically calculates the fastest, least-congested alternate routes (Google Maps style) with live turn-by-turn HUD driving simulation.

---

## 🚀 Key Features

1. **Multi-Route Evaluation & Congestion Comparison**
   - Evaluates road networks between any two points (e.g. Krishnajiwada/Kamareddy → Bengaluru via NH44).
   - Identifies **Recommended Alternate Route** (solid green line, avoids bottleneck corridors via Outer Ring Road bypasses).
   - Identifies **High Congestion Route** (dashed red line, passes through dense urban traffic choke points).
   - Displays real-time travel time, distance, and traffic delay indicators.

2. **Live Turn-by-Turn "START GO" Navigation**
   - Top-down 3D vehicle avatar with real-time road heading calculation (`Math.atan2`).
   - Street-level tracking (Zoom 16) with camera follow and overview mode toggle.
   - Dynamic road unveiling: Traversed road turns grey behind the vehicle as navigation advances.
   - Live Navigation HUD: Real-time speed (km/h), distance remaining, dynamic ETA, and turn arrows.
   - Variable playback speeds: 1x, 3x, 8x with pause/resume controls.

3. **Road Incident Management & Simulated 10 km SMS Dispatcher**
   - Quick report buttons for Road Blockages, Accidents, High Congestion, and Queue Lengths.
   - 10 km SMS Dispatcher simulation that alerts users when incidents occur near their location or active route.

---

## 📁 Project Structure

```text
intelliroute/
├── index.html        # Modern dashboard UI with Leaflet map, HUD, and incident action panel
├── style.css         # Clean light aesthetic styling, high-contrast badges, modals, and HUD
├── app.js           # Client-side map logic, geocoding autocomplete, route display, & driving loop
├── route_handler.js # Server-side routing service (OSRM API + realistic fallback corridors)
├── server.js        # Standalone Node.js HTTP server (zero external npm dependencies required)
├── package.json     # Node.js project manifest
└── README.md        # Architecture & run guide
```

---

## 🏃 Quick Start Guide

### 1. Launch Server
In terminal:
```powershell
cd C:\Users\Admin\.gemini\antigravity\scratch\intelliroute
node server.js
```

### 2. Open in Browser
Visit:
👉 **[http://127.0.0.1:5500/](http://127.0.0.1:5500/)** or **[http://127.0.0.1:5500/intelliroute/](http://127.0.0.1:5500/intelliroute/)**

### 3. Test Navigation
1. Enter **Origin** (e.g. `Hyderabad` or `Kamareddy`) and **Destination** (e.g. `Bengaluru`).
2. Click **Navigate** to evaluate alternate routes.
3. Select your route and click **START GO** to launch live turn-by-turn navigation!
