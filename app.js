/**
 * IntelliRoute - Frontend Core Logic
 * High-performance, Snapped strictly to genuine road tarmac (zero water crossings)
 * Google Maps-style live navigation, auto-route start, corridor WhatsApp surge alerts
 */

// ============ PRESET LOCATIONS DATABASE (PAN-INDIA EXPANDED) ============
const PRESET_LOCATIONS = [
    { name: "Kamareddy Bus Station, Telangana", lat: 18.3225, lng: 78.3412, city: "Kamareddy" },
    { name: "Kamareddy Railway Station, Telangana", lat: 18.3245, lng: 78.3385, city: "Kamareddy" },
    { name: "Krishnajiwada, Kamareddy, Telangana", lat: 18.3225, lng: 78.3029, city: "Kamareddy" },
    { name: "Hyderabad Central (Lakdikapul / Nampally), Telangana", lat: 17.4018, lng: 78.4682, city: "Hyderabad" },
    { name: "Hyderabad MGBS (Mahatma Gandhi Bus Station), Telangana", lat: 17.3786, lng: 78.4815, city: "Hyderabad" },
    { name: "Secunderabad Railway Station, Hyderabad, Telangana", lat: 17.4344, lng: 78.5014, city: "Secunderabad" },
    { name: "Medchal Junction, NH44, Hyderabad, Telangana", lat: 17.6297, lng: 78.4814, city: "Medchal" },
    { name: "Nehru Outer Ring Road (ORR) Exit 6, Shamirpet, Telangana", lat: 17.5833, lng: 78.5667, city: "Hyderabad" },
    { name: "Kurnool Bus Stand (near Konda Reddy Fort), Andhra Pradesh", lat: 15.8281, lng: 78.0373, city: "Kurnool" },
    { name: "Kempegowda Bus Station (Majestic), Bengaluru, Karnataka", lat: 12.9767, lng: 77.5713, city: "Bengaluru" },
    // Major Indian States & Capitals (All-India coverage)
    { name: "Bhopal (Capital), Madhya Pradesh", lat: 23.2599, lng: 77.4126, city: "Madhya Pradesh" },
    { name: "Indore Junction / Central, Madhya Pradesh", lat: 22.7196, lng: 75.8577, city: "Madhya Pradesh" },
    { name: "Nagpur Zero Mile Junction, Maharashtra", lat: 21.1458, lng: 79.0882, city: "Nagpur" },
    { name: "Mumbai CSMT / Marine Drive, Maharashtra", lat: 18.9402, lng: 72.8356, city: "Mumbai" },
    { name: "New Delhi Connaught Place / India Gate, Delhi", lat: 28.6139, lng: 77.2090, city: "Delhi" },
    { name: "Jaipur Pink City / MI Road, Rajasthan", lat: 26.9124, lng: 75.7873, city: "Jaipur" },
    { name: "Chennai Central, Tamil Nadu", lat: 13.0827, lng: 80.2707, city: "Chennai" },
    { name: "Kolkata Howrah Station, West Bengal", lat: 22.5851, lng: 88.3468, city: "Kolkata" },
    { name: "Ahmedabad SG Highway, Gujarat", lat: 23.0225, lng: 72.5714, city: "Ahmedabad" },
    { name: "Lucknow Charbagh, Uttar Pradesh", lat: 26.8467, lng: 80.9462, city: "Lucknow" },
    { name: "Vijayawada Pandit Nehru Bus Station, Andhra Pradesh", lat: 16.5062, lng: 80.6480, city: "Vijayawada" },
    { name: "Visakhapatnam Beach Road, Andhra Pradesh", lat: 17.6868, lng: 83.2185, city: "Visakhapatnam" }
];

// ============ LIVE OPENSTREETMAP AMENITIES (REAL MAP POIS ALONG ROUTE) ============
let amenityRequestId = 0;

// ============ GLOBALS ============
let map;
let routeLayers = [];
let selectedRouteIndex = 0;
let currentRoutes = [];
let originCoords = PRESET_LOCATIONS[0];
let destCoords = PRESET_LOCATIONS[3];
let originMarker = null;
let destMarker = null;
let vehicleMarker = null;
let navInterval = null;
let navPaused = false;
let navSpeed = 1;
let navCoordIndex = 0;
let navActive = false;
let streetView = true;
let traversedLayer = null;
let inFlightAlertTriggered = false;
let amenityMarkers = [];

// ============ EDGE NEURAL SPOKEN AI VOICE CO-PILOT ============
let voiceEnabled = true;
let speechUnlocked = false;
let selectedAiVoice = null;
let lastSpokenKey = '';
let lastSpokenAt = 0;
let lastUrgentSpokenAt = 0;
let lastTurnSpoken = '';
let suppressNextRouteSpeech = false;
let activeRoutePlan = null;
let routeSummarySpokenAt = 0;
let stepVoiceStages = {};

document.addEventListener('pointerdown', () => { speechUnlocked = true; }, true);
document.addEventListener('keydown', () => { speechUnlocked = true; }, true);

function pickBestNeuralVoice() {
    if (!('speechSynthesis' in window)) return null;
    const voices = window.speechSynthesis.getVoices() || [];
    let best = null;
    let bestScore = -1;
    voices.forEach(v => {
        const lang = (v.lang || '').toLowerCase();
        const name = (v.name || '').toLowerCase();
        if (!lang.startsWith('en')) return;
        let score = 100;
        if (lang === 'en-in') score += 300;
        if (/natural|online|neural/i.test(name)) score += 600;
        if (name.includes('neerja')) score += 200;
        else if (name.includes('prabhat')) score += 150;
        else if (/(aria|jenny|sonia|guy|ryan)/i.test(name)) score += 100;
        if (score > bestScore) {
            bestScore = score;
            best = v;
        }
    });
    if (best) selectedAiVoice = best;
    return best;
}

if ('speechSynthesis' in window) {
    pickBestNeuralVoice();
    window.speechSynthesis.onvoiceschanged = pickBestNeuralVoice;
}

function cancelSpeech() {
    try {
        if ('speechSynthesis' in window) window.speechSynthesis.cancel();
    } catch (e) { }
}

function formatSpokenDest(loc) {
    const raw = (loc && loc.name) ? loc.name.trim() : 'your destination';
    if (/^-?\d+\.\d+\s*,\s*-?\d+\.\d+$/.test(raw)) return 'selected map location';
    return raw.split(',')[0].replace(/\([^)]*\)/g, '').trim() || 'your destination';
}

function speakAI(text, opts = {}) {
    if (!voiceEnabled || !('speechSynthesis' in window) || !text) return;
    if (!speechUnlocked && !opts.fromGesture) return;

    const now = Date.now();
    const cooldownMs = opts.cooldownMs || 0;
    if (opts.key && opts.key === lastSpokenKey && (now - lastSpokenAt) < cooldownMs) return;

    try {
        const synth = window.speechSynthesis;
        if (opts.priority === 'urgent') {
            synth.cancel();
            lastUrgentSpokenAt = now;
        } else if (opts.queueAfterUrgent && (now - lastUrgentSpokenAt) < 4000) {
            // Queue smoothly behind a recent urgent warning
        } else if (synth.speaking || synth.pending) {
            if ((now - lastUrgentSpokenAt) < 4000) return;
        }

        const utter = new SpeechSynthesisUtterance(text);
        const voice = selectedAiVoice || pickBestNeuralVoice();
        if (voice) utter.voice = voice;
        utter.lang = (voice && voice.lang) ? voice.lang : 'en-IN';
        utter.rate = 1.03;
        utter.pitch = 1.0;
        utter.volume = 1.0;

        lastSpokenKey = opts.key || text;
        lastSpokenAt = now;
        synth.speak(utter);
    } catch (e) { }
}

function updateVoiceToggleUI() {
    const topBtn = document.getElementById('voiceToggleBtn');
    const hudBtn = document.getElementById('hudVoiceToggle');
    if (topBtn) {
        topBtn.textContent = voiceEnabled ? '🔊 AI Voice: ON' : '🔇 AI Voice: OFF';
        topBtn.classList.toggle('muted', !voiceEnabled);
    }
    if (hudBtn) {
        hudBtn.textContent = voiceEnabled ? '🔊' : '🔇';
        hudBtn.title = voiceEnabled ? 'Mute AI Voice' : 'Unmute AI Voice';
    }
}

function toggleVoiceCoPilot() {
    speechUnlocked = true;
    voiceEnabled = !voiceEnabled;
    updateVoiceToggleUI();
    if (voiceEnabled) {
        speakAI('IntelliRoute AI voice co-pilot activated.', { priority: 'urgent', fromGesture: true, key: 'voice-on' });
        showToast('🔊 Edge Neural AI Voice Co-Pilot ON');
    } else {
        cancelSpeech();
        showToast('🔇 AI Voice Co-Pilot muted');
    }
}

// ============ MAP INITIALIZATION ============
function initMap() {
    map = L.map('map', {
        center: [17.85, 78.4],
        zoom: 9,
        zoomControl: false,
        dragging: true,          // 1-finger mouse/touch drag everywhere
        touchZoom: true,         // Natural 2-finger pinch zoom
        scrollWheelZoom: true,   // Smooth scroll zoom
        doubleClickZoom: true,
        boxZoom: true
    });

    // Clean OpenStreetMap, Satellite (Esri), and Dark (CartoDB) map layers
    const streetLayer = L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        attribution: '&copy; OpenStreetMap contributors | IntelliRoute AI',
        maxZoom: 19
    }).addTo(map);

    const satelliteLayer = L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', {
        attribution: '&copy; Esri World Imagery | IntelliRoute AI',
        maxZoom: 19
    });

    const terrainLayer = L.tileLayer('https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png', {
        attribution: '&copy; OpenTopoMap | OpenStreetMap | IntelliRoute AI',
        maxZoom: 17
    });

    L.control.layers({
        '🗺️ Street': streetLayer,
        '🛰️ Satellite': satelliteLayer,
        '⛰️ Terrain': terrainLayer
    }, null, { position: 'bottomleft' }).addTo(map);

    L.control.zoom({ position: 'bottomright' }).addTo(map);

    // Disengage camera lock when user interacts/pans with map
    map.on('dragstart', () => {
        if (navActive && streetView) {
            streetView = false;
            showToast('👆 Camera follow paused — Click 🗺️ on HUD to re-center car');
        }
    });

    let activeLayerMaxZoom = 19;
    map.on('baselayerchange', (e) => {
        activeLayerMaxZoom = (e.layer && e.layer.options && e.layer.options.maxZoom) ? e.layer.options.maxZoom : 19;
    });

    // Click anywhere on map (only when zoomed in to max) -> show popup with place name (or coordinates) + "Navigate Here"
    map.on('click', (e) => {
        if (map.getZoom() < activeLayerMaxZoom - 0.5) return;
        if (navActive && streetView) {
            streetView = false;
        }
        const lat = e.latlng.lat;
        const lng = e.latlng.lng;
        const coordText = `${lat.toFixed(5)}, ${lng.toFixed(5)}`;
        let resolvedName = coordText;

        const container = document.createElement('div');
        container.style.cssText = "min-width:195px; font-family:'Inter',sans-serif;";

        const titleEl = document.createElement('div');
        titleEl.style.cssText = 'font-weight:700; font-size:13px; color:#0f172a; margin-bottom:2px;';
        titleEl.textContent = `📍 ${coordText}`;

        const subEl = document.createElement('div');
        subEl.style.cssText = 'font-size:11px; color:#64748b; margin-bottom:8px;';
        subEl.textContent = coordText;

        const navBtn = document.createElement('button');
        navBtn.type = 'button';
        navBtn.style.cssText = 'width:100%; background:#10B981; color:white; border:none; border-radius:7px; padding:7px 10px; font-size:12px; font-weight:700; cursor:pointer;';
        navBtn.textContent = '🧭 Navigate Here';

        container.appendChild(titleEl);
        container.appendChild(subEl);
        container.appendChild(navBtn);

        const popup = L.popup()
            .setLatLng(e.latlng)
            .setContent(container)
            .openOn(map);

        navBtn.addEventListener('click', (ev) => {
            L.DomEvent.stopPropagation(ev);
            ev.preventDefault();
            destCoords = { name: resolvedName, lat: lat, lng: lng, city: resolvedName.split(',')[0] };
            const dInput = document.getElementById('destInput');
            if (dInput) dInput.value = resolvedName;
            map.closePopup(popup);
            fetchRoutes();
        });

        fetch(`https://nominatim.openstreetmap.org/reverse?format=json&lat=${lat}&lon=${lng}&zoom=18&addressdetails=1`)
            .then(r => r.json())
            .then(data => {
                const addr = (data && data.address) ? data.address : {};
                const specificName = (data && data.name) || addr.amenity || addr.shop || addr.building || addr.tourism || addr.leisure || addr.office || addr.road || addr.neighbourhood || addr.suburb || addr.village || addr.hamlet;
                if (specificName) {
                    const area = addr.suburb || addr.village || addr.town || addr.city || addr.state_district || '';
                    resolvedName = area && area !== specificName ? `${specificName}, ${area}` : specificName;
                    titleEl.textContent = `📍 ${resolvedName}`;
                }
            })
            .catch(() => { });
    });
}

// ============ AUTOCOMPLETE SETUP (LOCAL + ALL-INDIA NOMINATIM GEOCODING) ============
let autocompleteTimeout = null;
function setupAutocomplete(inputId, dropdownId, onSelect) {
    const input = document.getElementById(inputId);
    const dropdown = document.getElementById(dropdownId);
    if (!input || !dropdown) return;

    input.addEventListener('input', () => {
        const query = input.value.trim().toLowerCase();
        dropdown.innerHTML = '';
        if (query.length < 1) {
            dropdown.style.display = 'none';
            return;
        }

        // 1. Instant local matches
        const matches = PRESET_LOCATIONS.filter(l =>
            l.name.toLowerCase().includes(query) || l.city.toLowerCase().includes(query)
        );

        if (matches.length > 0) {
            renderSuggestions(matches, input, dropdown, onSelect);
        }

        // 2. Query all-India geocoding for any local place, street, metro, monument, or locality across India!
        clearTimeout(autocompleteTimeout);
        const fallbackBrowserNominatim = () => {
            fetch(`https://nominatim.openstreetmap.org/search?format=json&q=${encodeURIComponent(query)}&limit=8&countrycodes=in`)
                .then(r => r.json())
                .then(osmData => {
                    if (Array.isArray(osmData) && osmData.length > 0) {
                        const formatted = osmData.map(item => ({
                            name: item.display_name,
                            lat: parseFloat(item.lat),
                            lng: parseFloat(item.lon)
                        }));
                        const combined = [...matches];
                        formatted.forEach(f => {
                            if (!combined.some(m => m.name === f.name)) combined.push(f);
                        });
                        renderSuggestions(combined.slice(0, 10), input, dropdown, onSelect);
                    }
                }).catch(() => { });
        };

        autocompleteTimeout = setTimeout(() => {
            fetch(`/api/geocode?q=${encodeURIComponent(query)}`)
                .then(r => r.json())
                .then(data => {
                    const list = (data && data.results) ? data.results : (Array.isArray(data) ? data : []);
                    if (list.length > 0) {
                        const allResults = [...matches];
                        list.forEach(g => {
                            if (!allResults.some(m => m.name === g.name)) {
                                allResults.push(g);
                            }
                        });
                        renderSuggestions(allResults.slice(0, 10), input, dropdown, onSelect);
                    } else {
                        fallbackBrowserNominatim();
                    }
                }).catch(fallbackBrowserNominatim);
        }, 250);
    });

    document.addEventListener('click', (e) => {
        if (!input.contains(e.target) && !dropdown.contains(e.target)) {
            dropdown.style.display = 'none';
        }
    });
}

function renderSuggestions(list, input, dropdown, onSelect) {
    dropdown.innerHTML = '';
    list.forEach(loc => {
        const item = document.createElement('div');
        item.className = 'suggestion-item';
        const displayName = loc.name.split(',')[0];
        item.innerHTML = `<span class="suggestion-icon">📍</span> <div><strong>${displayName}</strong><div style="font-size:11px;color:#6b7280;line-height:1.2;">${loc.name}</div></div>`;
        item.addEventListener('click', () => {
            input.value = loc.name;
            dropdown.style.display = 'none';
            onSelect(loc);
            fetchRoutes(); // Auto-start navigation immediately
        });
        dropdown.appendChild(item);
    });
    dropdown.style.display = 'block';
}

// ============ ROUTE GENERATION & AUTO-SELECTION ============
function fetchRoutes() {
    if (!originCoords) originCoords = PRESET_LOCATIONS[0];
    if (!destCoords) destCoords = PRESET_LOCATIONS[3];

    // Ensure input fields reflect current active locations
    const oInput = document.getElementById('originInput');
    const dInput = document.getElementById('destInput');
    if (oInput && !oInput.value) oInput.value = originCoords.name;
    if (dInput && !dInput.value) dInput.value = destCoords.name;

    // Check if origin & destination match exact default Kamareddy Bus Station <-> Hyderabad Central corridor
    const isNear = (c, lat, lng) => Math.abs(c.lat - lat) < 0.005 && Math.abs(c.lng - lng) < 0.005;
    const isDefaultForward = isNear(originCoords, 18.3225, 78.3412) && isNear(destCoords, 17.4018, 78.4682);
    const isDefaultReverse = isNear(originCoords, 17.4018, 78.4682) && isNear(destCoords, 18.3225, 78.3412);
    const isKamareddyToHyd = isDefaultForward || isDefaultReverse;

    clearRoutes();

    // 1. Full-resolution cached corridor for exact Kamareddy <-> Hyderabad preset (100% OSRM geometry + real steps)
    if (isKamareddyToHyd && typeof EMBEDDED_TARMAC_BYPASS !== 'undefined' && typeof EMBEDDED_TARMAC_CENTRAL !== 'undefined') {
        const bypassCoords = isDefaultReverse ? EMBEDDED_TARMAC_BYPASS.slice().reverse() : EMBEDDED_TARMAC_BYPASS;
        const centralCoords = isDefaultReverse ? EMBEDDED_TARMAC_CENTRAL.slice().reverse() : EMBEDDED_TARMAC_CENTRAL;
        const bypassSteps = isDefaultReverse
            ? (typeof EMBEDDED_TARMAC_BYPASS_REV_STEPS !== 'undefined' ? EMBEDDED_TARMAC_BYPASS_REV_STEPS : [])
            : (typeof EMBEDDED_TARMAC_BYPASS_STEPS !== 'undefined' ? EMBEDDED_TARMAC_BYPASS_STEPS : []);
        const centralSteps = isDefaultReverse
            ? (typeof EMBEDDED_TARMAC_CENTRAL_REV_STEPS !== 'undefined' ? EMBEDDED_TARMAC_CENTRAL_REV_STEPS : [])
            : (typeof EMBEDDED_TARMAC_CENTRAL_STEPS !== 'undefined' ? EMBEDDED_TARMAC_CENTRAL_STEPS : []);
        const d1 = calcPathDist(bypassCoords);
        const d2 = calcPathDist(centralCoords);

        currentRoutes = [
            {
                index: 0,
                distance_km: Math.round(d1 * 10) / 10,
                duration_min: Math.round(d1 / 68 * 60),
                duration_text: formatTime(Math.round(d1 / 68 * 60)),
                coordinates: bypassCoords,
                steps: bypassSteps,
                recommended: true,
                congestion_level: 'low',
                label: 'Recommended Alternate Route (Fastest ORR Bypass)',
                traffic_delay_min: 0
            },
            {
                index: 1,
                distance_km: Math.round(d2 * 10) / 10,
                duration_min: Math.round(d2 / 42 * 60) + 30,
                duration_text: formatTime(Math.round(d2 / 42 * 60) + 30),
                coordinates: centralCoords,
                steps: centralSteps,
                recommended: false,
                congestion_level: 'high',
                label: 'Central NH44 Corridor (Necklace Rd / Tank Bund)',
                traffic_delay_min: 30
            }
        ];

        displayRoutes(currentRoutes);
        return;
    }

    // 2. All-India Live Dynamic Routing via OSRM Backend (100% full road geometry + steps)
    showToast('🛣️ Calculating real road route & reviewing turns...');
    fetch('/api/route', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
            origin: { lat: originCoords.lat, lng: originCoords.lng },
            destination: { lat: destCoords.lat, lng: destCoords.lng }
        })
    })
        .then(res => res.json())
        .then(data => {
            if (data.routes && data.routes.length > 0) {
                currentRoutes = data.routes;
                displayRoutes(currentRoutes);
            } else {
                throw new Error('No backend routes');
            }
        })
        .catch(() => {
            // Direct browser fallback to OSRM with overview=full&steps=true
            const osrmUrl = `https://router.project-osrm.org/route/v1/driving/${originCoords.lng},${originCoords.lat};${destCoords.lng},${destCoords.lat}?alternatives=true&overview=full&geometries=geojson&steps=true`;
            fetch(osrmUrl)
                .then(r => r.json())
                .then(osrm => {
                    if (osrm.code === 'Ok' && osrm.routes && osrm.routes.length > 0) {
                        currentRoutes = osrm.routes.slice(0, 2).map((rt, idx) => ({
                            index: idx,
                            distance_km: Math.round((rt.distance / 1000) * 10) / 10,
                            duration_min: Math.max(1, Math.round(rt.duration / 60)),
                            duration_text: formatTime(Math.max(1, Math.round(rt.duration / 60))),
                            coordinates: rt.geometry.coordinates.map(([lng, lat]) => [Math.round(lat * 100000) / 100000, Math.round(lng * 100000) / 100000]),
                            steps: extractOsrmStepsClient(rt),
                            recommended: idx === 0,
                            congestion_level: idx === 0 ? 'low' : 'high',
                            label: idx === 0 ? 'Recommended Route (Full OSRM Road Geometry)' : 'Alternate Corridor',
                            traffic_delay_min: idx === 0 ? 0 : 20
                        }));
                        displayRoutes(currentRoutes);
                    } else {
                        showToast('⚠️ Could not calculate road route for this pair.');
                    }
                })
                .catch(() => showToast('⚠️ Could not calculate road route for this pair.'));
        });
}

function displayRoutes(routes) {
    routeLayers = [];

    // Draw both routes on genuine tarmac: Green for fastest recommended, red dashed for congested
    routes.forEach((route, idx) => {
        const isRecommended = idx === 0;
        const color = isRecommended ? '#10B981' : '#EF4444';
        const dashArray = isRecommended ? null : '8, 8';
        const weight = isRecommended ? 6 : 4;
        const opacity = isRecommended ? 0.95 : 0.45;

        const polyline = L.polyline(route.coordinates, {
            color: color,
            weight: weight,
            opacity: opacity,
            dashArray: dashArray,
            lineCap: 'round',
            lineJoin: 'round',
            interactive: false
        }).addTo(map);

        routeLayers.push(polyline);
    });

    const allCoords = routes.flatMap(r => r.coordinates);
    if (allCoords.length > 0) {
        map.fitBounds(L.latLngBounds(allCoords), { padding: [70, 70] });
    }

    // Markers for Origin and Destination
    if (routes[0] && routes[0].coordinates.length > 0) {
        const start = routes[0].coordinates[0];
        const end = routes[0].coordinates[routes[0].coordinates.length - 1];

        if (originMarker) map.removeLayer(originMarker);
        if (destMarker) map.removeLayer(destMarker);

        originMarker = L.circleMarker(start, {
            radius: 8, fillColor: '#10B981', fillOpacity: 1, color: 'white', weight: 3
        }).addTo(map).bindPopup(`<b>Origin:</b><br>${originCoords.name}`).openPopup();

        destMarker = L.circleMarker(end, {
            radius: 8, fillColor: '#EF4444', fillOpacity: 1, color: 'white', weight: 3
        }).addTo(map).bindPopup(`<b>Destination:</b><br>${destCoords.name}`);
    }

    // Update Top Pill (Fastest Route Auto-Selected)
    const pill = document.getElementById('fastestRoutePill');
    if (pill) {
        pill.style.display = 'flex';
        const pTitle = document.getElementById('pillTitle');
        const pETA = document.getElementById('pillETA');
        if (pTitle) pTitle.textContent = 'Fastest Highway Route Auto-Selected';
        if (pETA) pETA.textContent = `${routes[0].distance_km} km · ${routes[0].duration_text}`;
    }

    // Review entire active route & prepare live Google Maps turn-by-turn directions
    selectedRouteIndex = 0;
    activeRoutePlan = prepareRoutePlan(routes[0]);
    renderDirectionsDrawer(activeRoutePlan);
    updateLiveTurnInstruction(0, 0);

    // Dynamically speak route review briefing (never hardcoded strings)
    if (suppressNextRouteSpeech) {
        suppressNextRouteSpeech = false;
    } else if (routes[0] && activeRoutePlan) {
        const spokenBrief = buildDynamicRouteSummarySpeech(routes[0], activeRoutePlan);
        routeSummarySpokenAt = Date.now();
        speakAI(spokenBrief, {
            key: `route-${activeRoutePlan.totalKm}-${activeRoutePlan.turns.length}`,
            cooldownMs: 3000
        });
    }

    setTimeout(() => {
        startNavigation();
    }, 600);
}

function clearRoutes() {
    routeLayers.forEach(l => map.removeLayer(l));
    routeLayers = [];
    if (originMarker) { map.removeLayer(originMarker); originMarker = null; }
    if (destMarker) { map.removeLayer(destMarker); destMarker = null; }
    stopNavigation();
}

// ============ GOOGLE MAPS STYLE LIVE VEHICLE SIMULATION & HUD ============
function startNavigation() {
    if (currentRoutes.length === 0) return;
    const route = currentRoutes[selectedRouteIndex] || currentRoutes[0];
    if (!route || !route.coordinates || route.coordinates.length < 2) return;

    if (navInterval) clearInterval(navInterval);

    navActive = true;
    navPaused = false;
    navCoordIndex = 0;
    navSpeed = 1;
    inFlightAlertTriggered = false;
    lastTurnSpoken = '';
    stepVoiceStages = {};
    if (!activeRoutePlan || activeRoutePlan.coords !== route.coordinates) {
        activeRoutePlan = prepareRoutePlan(route);
        renderDirectionsDrawer(activeRoutePlan);
    }

    const coords = route.coordinates;

    const vehicleIcon = L.divIcon({
        html: createVehicleSVG(),
        className: 'vehicle-marker',
        iconSize: [38, 58],
        iconAnchor: [19, 29]
    });

    if (vehicleMarker) map.removeLayer(vehicleMarker);
    vehicleMarker = L.marker(coords[0], { icon: vehicleIcon, zIndexOffset: 1000 }).addTo(map);

    if (traversedLayer) map.removeLayer(traversedLayer);
    traversedLayer = L.polyline([], {
        color: '#9CA3AF',
        weight: 6,
        opacity: 0.7,
        interactive: false
    }).addTo(map);

    // Show HUD
    const hud = document.getElementById('navHud');
    if (hud) hud.style.display = 'block';

    const startBtn = document.getElementById('startGoBtn');
    if (startBtn) startBtn.style.display = 'none';

    streetView = true;
    map.setView(coords[0], 15);

    // Run dynamic HUD telemetry updates at realistic car speed (interpolated along segments)
    let segIdx = 0;
    let segProgress = 0;

    navInterval = setInterval(() => {
        if (navPaused) return;

        // Realistic highway car speed: ~90 km/h at 1x (0.0025 km per 100ms)
        let distBudget = 0.0025 * navSpeed;
        while (distBudget > 0 && segIdx < coords.length - 1) {
            const p1 = coords[segIdx];
            const p2 = coords[segIdx + 1];
            const segDist = Math.max(0.0001, calcDist(p1[0], p1[1], p2[0], p2[1]));
            const remainingOnSeg = segDist * (1 - segProgress);

            if (distBudget >= remainingOnSeg) {
                distBudget -= remainingOnSeg;
                segIdx++;
                segProgress = 0;
            } else {
                segProgress += distBudget / segDist;
                distBudget = 0;
            }
        }

        navCoordIndex = segIdx;
        if (segIdx >= coords.length - 1) {
            const arrivedLabel = formatSpokenDest(destCoords);
            stopNavigation();
            showToast(`🏁 Arrived at ${arrivedLabel}`);
            speakAI(`Arrived at ${arrivedLabel}.`, { priority: 'urgent', key: 'arrived', cooldownMs: 5000 });
            return;
        }

        const p1 = coords[segIdx];
        const p2 = coords[segIdx + 1];
        const pos = [
            p1[0] + (p2[0] - p1[0]) * segProgress,
            p1[1] + (p2[1] - p1[1]) * segProgress
        ];

        vehicleMarker.setLatLng(pos);

        // Heading rotation
        const bearing = calcBearing(p1[0], p1[1], p2[0], p2[1]);
        const markerEl = vehicleMarker.getElement();
        if (markerEl) {
            markerEl.style.transform = markerEl.style.transform.replace(/rotate\([^)]*\)/, '') + ` rotate(${bearing}deg)`;
            markerEl.style.transformOrigin = 'center center';
        }

        traversedLayer.addLatLng(pos);

        if (streetView) {
            map.panTo(pos, { animate: true, duration: 0.1 });
        }

        // Live Speed, Remaining Distance & ETA calculations
        const remainingCoords = [pos, ...coords.slice(segIdx + 1)];
        const remainingDist = calcPathDist(remainingCoords);
        const currentSpeed = Math.round(52 + Math.sin(segIdx / 3 + segProgress) * 14);
        const remainingMinutes = Math.max(1, Math.round((remainingDist / (currentSpeed || 50)) * 60));

        const hudSpeed = document.getElementById('hudSpeed');
        const hudDist = document.getElementById('hudDistance');
        const hudETA = document.getElementById('hudETA');

        if (hudSpeed) hudSpeed.textContent = currentSpeed;
        if (hudDist) hudDist.textContent = `${Math.round(remainingDist * 10) / 10} km`;
        if (hudETA) hudETA.textContent = formatTime(remainingMinutes);

        // Live Turn-by-Turn Google Maps Countdown & Dynamic Route-Reviewed Voice
        updateLiveTurnInstruction(segIdx, segProgress);
    }, 100);
}

function stopNavigation() {
    navActive = false;
    if (navInterval) { clearInterval(navInterval); navInterval = null; }
    if (vehicleMarker) { map.removeLayer(vehicleMarker); vehicleMarker = null; }
    if (traversedLayer) { map.removeLayer(traversedLayer); traversedLayer = null; }
    const hud = document.getElementById('navHud');
    if (hud) hud.style.display = 'none';
}

// ============ DYNAMIC ROUTE REVIEW & GOOGLE MAPS DIRECTIONS ENGINE ============
function extractOsrmStepsClient(osrmRoute) {
    const steps = [];
    (osrmRoute.legs || []).forEach(leg => {
        (leg.steps || []).forEach(s => {
            const m = s.maneuver || {};
            const loc = m.location;
            steps.push({
                type: m.type || 'turn',
                modifier: m.modifier || '',
                exit: m.exit || null,
                name: (s.name || s.ref || '').trim(),
                ref: (s.ref || '').trim(),
                distance: Math.round((s.distance || 0) * 10) / 10,
                duration: Math.round((s.duration || 0) * 10) / 10,
                loc: (loc && loc.length >= 2) ? [Math.round(loc[1] * 100000) / 100000, Math.round(loc[0] * 100000) / 100000] : null
            });
        });
    });
    return steps;
}

function buildGeometryFallbackSteps(coords, cumDist) {
    const steps = [{
        type: 'depart',
        modifier: '',
        name: originCoords ? formatSpokenDest(originCoords) : '',
        distance: 0,
        coordIdx: 0,
        atKm: 0
    }];
    let lastTurnIdx = 0;
    const look = Math.max(1, Math.min(4, Math.floor(coords.length / 20)));
    for (let i = look; i < coords.length - look; i += look) {
        const b1 = calcBearing(coords[i - look][0], coords[i - look][1], coords[i][0], coords[i][1]);
        const b2 = calcBearing(coords[i][0], coords[i][1], coords[i + look][0], coords[i + look][1]);
        let diff = (b2 - b1 + 360) % 360;
        if (diff > 180) diff -= 360;
        if (Math.abs(diff) >= 24 && (cumDist[i] - cumDist[lastTurnIdx]) >= 0.12) {
            const mod = diff > 65 ? 'sharp right' : diff > 24 ? 'right' : diff < -65 ? 'sharp left' : 'left';
            steps.push({
                type: 'turn',
                modifier: mod,
                name: '',
                distance: Math.round((cumDist[i] - cumDist[lastTurnIdx]) * 1000),
                coordIdx: i,
                atKm: cumDist[i]
            });
            lastTurnIdx = i;
        }
    }
    const endIdx = coords.length - 1;
    steps.push({
        type: 'arrive',
        modifier: '',
        name: destCoords ? formatSpokenDest(destCoords) : '',
        distance: Math.round((cumDist[endIdx] - cumDist[lastTurnIdx]) * 1000),
        coordIdx: endIdx,
        atKm: cumDist[endIdx]
    });
    return steps;
}

function describeManeuver(step) {
    const type = (step.type || 'turn').toLowerCase();
    const mod = (step.modifier || '').toLowerCase();
    const road = (step.name || step.ref || '').trim();
    const destLabel = formatSpokenDest(destCoords);

    if (type === 'arrive') {
        const label = `Arrive at ${road || destLabel}`;
        return { icon: '🏁', action: 'Arrive', road: road || destLabel, fullLabel: label, spoken: `arrive at ${road || destLabel}`, isTurn: true };
    }
    if (type === 'depart') {
        const dirWord = mod ? `${mod} ` : '';
        const act = road ? `Head ${dirWord}on ${road}`.trim() : 'Start route';
        return { icon: '↑', action: 'Head', road, fullLabel: act, spoken: act.toLowerCase(), isTurn: false };
    }
    if (type === 'rotary' || type === 'roundabout' || type === 'exit rotary') {
        const exitNum = step.exit ? `exit ${step.exit}` : 'the exit';
        const act = `At roundabout, take ${exitNum}`;
        return {
            icon: '🔄',
            action: act,
            road,
            fullLabel: road ? `${act} onto ${road}` : act,
            spoken: road ? `at the roundabout, take ${exitNum} onto ${road}` : `at the roundabout, take ${exitNum}`,
            isTurn: true
        };
    }

    let icon = '↑';
    let verb = 'Continue';
    if (mod === 'sharp right') { icon = '⮫'; verb = 'Take sharp right'; }
    else if (mod === 'right') { icon = '↱'; verb = 'Turn right'; }
    else if (mod === 'slight right') { icon = '↗'; verb = type === 'fork' ? 'Keep right at fork' : 'Keep right'; }
    else if (mod === 'sharp left') { icon = '⮪'; verb = 'Take sharp left'; }
    else if (mod === 'left') { icon = '↰'; verb = 'Turn left'; }
    else if (mod === 'slight left') { icon = '↖'; verb = type === 'fork' ? 'Keep left at fork' : 'Keep left'; }
    else if (mod === 'uturn') { icon = '↺'; verb = 'Make a U-turn'; }
    else if (type === 'off ramp') { icon = '↗'; verb = 'Take exit ramp'; }
    else if (type === 'on ramp' || type === 'merge') { icon = '↗'; verb = 'Merge onto highway'; }
    else if (type === 'fork') { icon = '⑂'; verb = 'Take fork'; }

    const isActionableTurn = ['right', 'sharp right', 'slight right', 'left', 'sharp left', 'slight left', 'uturn'].includes(mod) ||
        ['off ramp', 'on ramp', 'merge', 'fork', 'end of road'].includes(type);
    const fullLabel = road ? `${verb} onto ${road}` : verb;
    const spoken = road ? `${verb.toLowerCase()} onto ${road}` : verb.toLowerCase();
    return { icon, action: verb, road, fullLabel, spoken, isTurn: isActionableTurn };
}

function formatDistBadge(km) {
    if (km <= 0.035) return 'Now';
    if (km < 1.0) return `${Math.max(10, Math.round(km * 100) * 10)} m`;
    if (km < 10) return `${km.toFixed(1)} km`;
    return `${Math.round(km)} km`;
}

function formatDistSpoken(km) {
    if (km <= 0.05) return 'right now';
    if (km < 1.0) {
        const m = Math.max(20, Math.round(km * 100) * 10);
        return `${m} meters`;
    }
    const val = Math.round(km * 10) / 10;
    return val === 1 ? '1 kilometer' : `${val} kilometers`;
}

function prepareRoutePlan(route) {
    if (!route || !route.coordinates || route.coordinates.length < 2) return null;
    const coords = route.coordinates;
    const cumDist = new Array(coords.length).fill(0);
    for (let i = 1; i < coords.length; i++) {
        cumDist[i] = cumDist[i - 1] + calcDist(coords[i - 1][0], coords[i - 1][1], coords[i][0], coords[i][1]);
    }
    const totalKm = cumDist[coords.length - 1];

    const rawSteps = (Array.isArray(route.steps) && route.steps.length >= 2)
        ? route.steps
        : buildGeometryFallbackSteps(coords, cumDist);

    let searchStart = 0;
    const mapped = rawSteps.map((s, idx) => {
        let cIdx = typeof s.coordIdx === 'number' ? s.coordIdx : searchStart;
        if (s.loc && s.loc.length >= 2 && typeof s.coordIdx !== 'number') {
            let bestDist = Infinity;
            let bestIdx = searchStart;
            for (let i = searchStart; i < coords.length; i++) {
                const d = calcDist(s.loc[0], s.loc[1], coords[i][0], coords[i][1]);
                if (d < bestDist) {
                    bestDist = d;
                    bestIdx = i;
                } else if (bestDist < 0.08 && d > bestDist + 0.25) {
                    break;
                }
            }
            cIdx = bestIdx;
            searchStart = bestIdx;
        } else if (idx === rawSteps.length - 1) {
            cIdx = coords.length - 1;
        }

        const desc = describeManeuver(s);
        return {
            ...s,
            ...desc,
            coordIdx: cIdx,
            atKm: cumDist[cIdx] || 0
        };
    });

    // Build reviewed actionable turns list (plus depart road context)
    const turns = [];
    const roadDistMap = {};
    mapped.forEach((st, i) => {
        const nextKm = (i + 1 < mapped.length) ? mapped[i + 1].atKm : totalKm;
        const legKm = Math.max(0, nextKm - st.atKm);
        st.legKm = legKm;
        if (st.road) {
            roadDistMap[st.road] = (roadDistMap[st.road] || 0) + (st.distance ? st.distance / 1000 : legKm);
        }
        if (st.type !== 'depart' && (st.isTurn || (st.type === 'new name' && st.road && legKm > 0.25))) {
            turns.push(st);
        }
    });

    if (turns.length === 0 && mapped.length > 0) {
        turns.push(mapped[mapped.length - 1]);
    }

    const topRoads = Object.entries(roadDistMap)
        .filter(([rName]) => Boolean(rName))
        .sort((a, b) => b[1] - a[1])
        .map(([rName]) => rName);

    return {
        coords,
        cumDist,
        totalKm,
        allSteps: mapped,
        turns,
        topRoads
    };
}

function formatDurationSpoken(durText) {
    return String(durText || '')
        .replace(/(\d+)\s*hr\b/gi, (_, n) => `${n} ${n === '1' ? 'hour' : 'hours'}`)
        .replace(/(\d+)\s*min\b/gi, (_, n) => `${n} ${n === '1' ? 'minute' : 'minutes'}`);
}

function buildDynamicRouteSummarySpeech(route, plan) {
    const destLabel = formatSpokenDest(destCoords);
    const viaRoads = plan.topRoads.slice(0, 2);
    const viaClause = viaRoads.length > 0 ? ` via ${viaRoads.join(' and ')}` : '';
    const firstTurn = plan.turns.find(t => t.atKm >= 0.03) || plan.turns[0];
    const nextClause = firstTurn
        ? ` Next, ${firstTurn.spoken} in ${formatDistSpoken(firstTurn.atKm)}.`
        : '';
    return `Reviewed route to ${destLabel}: ${route.distance_km} kilometers, ${formatDurationSpoken(route.duration_text)}${viaClause}, with ${plan.turns.length} turns.${nextClause}`;
}

function renderDirectionsDrawer(plan) {
    const listEl = document.getElementById('routeDirectionsList');
    const metaEl = document.getElementById('routeReviewMeta');
    if (!listEl || !plan) return;

    const viaText = plan.topRoads.length > 0 ? ` · via ${plan.topRoads.slice(0, 2).join(', ')}` : '';
    if (metaEl) {
        metaEl.textContent = `Route Review · ${plan.turns.length} turns · ${Math.round(plan.totalKm * 10) / 10} km${viaText}`;
    }

    listEl.innerHTML = '';
    plan.turns.forEach((step, idx) => {
        const row = document.createElement('div');
        row.className = 'direction-step-item';
        row.dataset.stepIndex = String(idx);

        const iconSpan = document.createElement('span');
        iconSpan.className = 'direction-step-icon';
        iconSpan.textContent = step.icon;

        const textSpan = document.createElement('span');
        textSpan.className = 'direction-step-text';
        textSpan.textContent = step.fullLabel;

        const distSpan = document.createElement('span');
        distSpan.className = 'direction-step-dist';
        distSpan.textContent = formatDistBadge(step.atKm);

        row.appendChild(iconSpan);
        row.appendChild(textSpan);
        row.appendChild(distSpan);
        listEl.appendChild(row);
    });
}

function maybeSpeakDynamicManeuver(step, distKm, stepIdx, currentRoad) {
    if (!step) return;
    if (!stepVoiceStages[stepIdx]) stepVoiceStages[stepIdx] = {};
    const stages = stepVoiceStages[stepIdx];
    const legKm = Math.max(step.legKm || 0, distKm);

    if (distKm <= 0.075 && !stages.near) {
        stages.near = true;
        speakAI(`Now, ${step.spoken}.`, { key: `step-near-${stepIdx}`, cooldownMs: 4000 });
        return;
    }

    const midThreshold = Math.min(0.65, Math.max(0.25, legKm * 0.45));
    if (distKm > 0.08 && distKm <= midThreshold && !stages.mid) {
        stages.mid = true;
        speakAI(`In ${formatDistSpoken(distKm)}, ${step.spoken}.`, { key: `step-mid-${stepIdx}`, cooldownMs: 4000 });
        return;
    }

    // Highway / long straight leg cue once well past initial route review speech
    if (distKm >= 1.2 && !stages.far && (Date.now() - routeSummarySpokenAt) > 5500) {
        stages.far = true;
        const onRoad = currentRoad ? `Continue on ${currentRoad} for ` : 'Follow route for ';
        speakAI(`${onRoad}${formatDistSpoken(distKm)}, then ${step.spoken}.`, { key: `step-far-${stepIdx}`, cooldownMs: 6000 });
    }
}

function updateLiveTurnInstruction(segIdx, segProgress = 0) {
    const textEl = document.getElementById('hudTurnText');
    const distEl = document.getElementById('hudTurnDist');
    const iconEl = document.getElementById('hudTurnIcon');
    const roadEl = document.getElementById('hudRoad');
    const thenEl = document.getElementById('hudThenStrip');
    if (!textEl || !iconEl || !roadEl || !activeRoutePlan) return;

    const { coords, cumDist, allSteps, turns } = activeRoutePlan;
    const safeIdx = Math.min(Math.max(0, segIdx), coords.length - 1);
    const segLen = (safeIdx + 1 < coords.length) ? Math.max(0, cumDist[safeIdx + 1] - cumDist[safeIdx]) : 0;
    const traveledKm = (cumDist[safeIdx] || 0) + segLen * (segProgress || 0);

    // Find current active road name from allSteps
    let currentRoad = '';
    for (let i = allSteps.length - 1; i >= 0; i--) {
        if (allSteps[i].atKm <= traveledKm + 0.01 && allSteps[i].road) {
            currentRoad = allSteps[i].road;
            break;
        }
    }

    // Find next upcoming turn ahead of the vehicle
    let upcomingIdx = turns.findIndex(t => t.atKm > traveledKm + 0.015);
    if (upcomingIdx === -1) upcomingIdx = turns.length - 1;
    const nextTurn = turns[upcomingIdx];
    const distToTurnKm = Math.max(0, nextTurn.atKm - traveledKm);

    iconEl.textContent = nextTurn.icon;
    if (distEl) distEl.textContent = formatDistBadge(distToTurnKm);
    textEl.textContent = nextTurn.fullLabel;
    roadEl.textContent = currentRoad
        ? `On ${currentRoad} · Step ${upcomingIdx + 1} of ${turns.length}`
        : `${getActiveCorridor()} · Step ${upcomingIdx + 1} of ${turns.length}`;

    if (thenEl) {
        const afterTurn = turns[upcomingIdx + 1];
        if (afterTurn) {
            const afterGap = Math.max(0, afterTurn.atKm - nextTurn.atKm);
            thenEl.textContent = `Then ${afterTurn.icon} ${afterTurn.fullLabel} (${formatDistBadge(afterGap)})`;
            thenEl.style.display = 'block';
        } else {
            thenEl.style.display = 'none';
        }
    }

    // Highlight active step in expandable Route Directions drawer
    const rows = document.querySelectorAll('#routeDirectionsList .direction-step-item');
    rows.forEach((row, idx) => {
        row.classList.toggle('active', idx === upcomingIdx);
        row.classList.toggle('passed', idx < upcomingIdx);
    });

    if (navActive && !navPaused) {
        maybeSpeakDynamicManeuver(nextTurn, distToTurnKm, upcomingIdx, currentRoad);
    }
}

// ============ SEARCH ALONG ROUTE (GENUINE LIVE OPENSTREETMAP POIS) ============
function renderAmenityMarkers(items, type) {
    items.forEach(item => {
        const icon = L.divIcon({
            html: `<div style="font-size:19px; background:white; border-radius:50%; box-shadow:0 3px 8px rgba(0,0,0,0.3); width:32px; height:32px; display:flex; align-items:center; justify-content:center; border:2px solid #10B981;">${item.icon}</div>`,
            className: '',
            iconSize: [32, 32],
            iconAnchor: [16, 16]
        });

        const container = document.createElement('div');
        container.style.cssText = "min-width:205px; font-family:'Inter',sans-serif;";

        const titleDiv = document.createElement('div');
        titleDiv.style.cssText = 'font-weight:700; font-size:13px; color:#0f172a; margin-bottom:4px;';
        titleDiv.textContent = `${item.icon} ${item.name}`;

        const descDiv = document.createElement('div');
        descDiv.style.cssText = 'font-size:11.5px; color:#475569; margin-bottom:6px;';
        descDiv.textContent = item.desc;

        const badge = document.createElement('div');
        badge.style.cssText = 'display:inline-block; background:#ecfdf5; color:#065f46; font-size:10.5px; font-weight:700; padding:2px 7px; border-radius:4px; margin-bottom:8px;';
        badge.textContent = item.dist_km !== undefined ? `${item.dist_km} km off route · OpenStreetMap` : 'Verified OpenStreetMap Stop';

        const navBtn = document.createElement('button');
        navBtn.type = 'button';
        navBtn.style.cssText = 'display:block; width:100%; background:#10B981; color:white; border:none; border-radius:7px; padding:6px 10px; font-size:12px; font-weight:700; cursor:pointer;';
        navBtn.textContent = '🧭 Navigate Here';
        navBtn.addEventListener('click', (ev) => {
            L.DomEvent.stopPropagation(ev);
            ev.preventDefault();
            destCoords = { name: item.name, lat: item.lat, lng: item.lng, city: item.name.split(',')[0] };
            const dInput = document.getElementById('destInput');
            if (dInput) dInput.value = item.name;
            map.closePopup();
            fetchRoutes();
        });

        container.appendChild(titleDiv);
        container.appendChild(descDiv);
        container.appendChild(badge);
        container.appendChild(navBtn);

        const marker = L.marker([item.lat, item.lng], { icon: icon }).addTo(map).bindPopup(container);
        amenityMarkers.push(marker);
    });

    const labelMap = { food: 'Food & Dhabas', washroom: 'Washrooms', fuel: 'Fuel & EV', stay: 'Hotels & Stay' };
    if (items.length > 0) {
        showToast(`📍 Found ${items.length} real ${labelMap[type] || type} stops on OpenStreetMap along your route!`);
    } else {
        showToast(`ℹ️ No mapped ${labelMap[type] || type} POIs found within 3 km of this route on OpenStreetMap.`);
    }
}

function fetchDirectNominatimAmenities(type, routeCoords) {
    const tagMap = {
        food: { q: '[amenity=restaurant]', icon: '🍔', label: 'Restaurant / Dhaba' },
        washroom: { q: '[amenity=toilets]', icon: '🚻', label: 'Public Washroom' },
        fuel: { q: '[amenity=fuel]', icon: '⛽', label: 'Petrol / Fuel Station' },
        stay: { q: '[tourism=hotel]', icon: '🏨', label: 'Hotel / Lodge' }
    };
    const cfg = tagMap[type] || tagMap.food;
    const step = Math.max(1, Math.floor(routeCoords.length / 60));
    const sampled = routeCoords.filter((_, idx) => idx % step === 0);
    const chunks = [sampled.slice(0, Math.ceil(sampled.length / 2) + 1), sampled.slice(Math.floor(sampled.length / 2))];

    return Promise.all(chunks.map(ch => {
        const lats = ch.map(p => p[0]);
        const lngs = ch.map(p => p[1]);
        const pad = 0.03;
        const vb = `${Math.min(...lngs) - pad},${Math.max(...lats) + pad},${Math.max(...lngs) + pad},${Math.min(...lats) - pad}`;
        return fetch(`https://nominatim.openstreetmap.org/search?format=json&q=${encodeURIComponent(cfg.q)}&viewbox=${vb}&bounded=1&limit=20&addressdetails=1`)
            .then(r => r.json())
            .then(d => Array.isArray(d) ? d : [])
            .catch(() => []);
    })).then(lists => {
        const seen = new Set();
        const out = [];
        lists.flat().forEach(item => {
            const lat = parseFloat(item.lat);
            const lng = parseFloat(item.lon);
            const key = `${lat.toFixed(4)},${lng.toFixed(4)}`;
            if (seen.has(key)) return;
            const minDist = Math.min(...sampled.map(p => calcDist(lat, lng, p[0], p[1])));
            if (minDist > 3.0) return;
            seen.add(key);
            const rawName = (item.name || '').trim();
            const addr = item.address || {};
            const area = addr.road || addr.suburb || addr.village || addr.town || addr.city || '';
            const title = rawName || (area ? `${cfg.label} · ${area}` : cfg.label);
            out.push({
                type: type,
                name: title,
                desc: (item.display_name || area || 'OpenStreetMap POI').split(',').slice(0, 3).join(', '),
                lat: lat,
                lng: lng,
                icon: cfg.icon,
                dist_km: Math.round(minDist * 100) / 100
            });
        });
        return out.slice(0, 25);
    });
}

function filterAlongRoute(type) {
    clearAmenities();
    if (window.event && window.event.currentTarget) {
        document.querySelectorAll('.amenity-btn').forEach(btn => btn.classList.remove('active'));
        window.event.currentTarget.classList.add('active');
    }

    const reqId = ++amenityRequestId;
    const activeRoute = currentRoutes[selectedRouteIndex] || currentRoutes[0];
    const coords = (activeRoute && activeRoute.coordinates && activeRoute.coordinates.length >= 2)
        ? activeRoute.coordinates
        : [[originCoords.lat, originCoords.lng], [destCoords.lat, destCoords.lng]];

    showToast(`🔍 Loading real OpenStreetMap ${type} stops along your route...`);

    fetch('/api/amenities', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ type: type, coordinates: coords })
    })
        .then(r => r.json())
        .then(data => {
            if (reqId !== amenityRequestId) return;
            if (data && data.success && Array.isArray(data.amenities)) {
                if (data.amenities.length > 0) {
                    renderAmenityMarkers(data.amenities, type);
                } else {
                    fetchDirectNominatimAmenities(type, coords).then(fallbackItems => {
                        if (reqId === amenityRequestId) renderAmenityMarkers(fallbackItems, type);
                    });
                }
            } else {
                throw new Error('Amenity backend unavailable');
            }
        })
        .catch(() => {
            fetchDirectNominatimAmenities(type, coords).then(fallbackItems => {
                if (reqId === amenityRequestId) renderAmenityMarkers(fallbackItems, type);
            });
        });
}

function clearAmenities() {
    amenityRequestId++;
    amenityMarkers.forEach(m => map.removeLayer(m));
    amenityMarkers = [];
    document.querySelectorAll('.amenity-btn').forEach(btn => btn.classList.remove('active'));
}

// ============ WHATSAPP SURGE NOTIFICATION & CORRIDOR BROADCAST ============
// ============ DRIVER REGISTRATION & REAL-TIME WHATSAPP DISPATCH ============
function getActiveCorridor() {
    const oName = (originCoords && originCoords.name ? originCoords.name : '').toLowerCase();
    const dName = (destCoords && destCoords.name ? destCoords.name : '').toLowerCase();
    const combined = `${oName} ${dName}`;
    if (combined.includes('warangal') || combined.includes('ghanpur')) return 'NH163';
    if (combined.includes('kamareddy') || combined.includes('hyderabad') || combined.includes('medchal') || combined.includes('secunderabad') || combined.includes('kurnool') || combined.includes('bengaluru')) return 'NH44';
    const oCity = (originCoords && (originCoords.city || originCoords.name.split(',')[0]) || 'ORIGIN').trim();
    const dCity = (destCoords && (destCoords.city || destCoords.name.split(',')[0]) || 'DEST').trim();
    return `${oCity}->${dCity}`;
}

function getRegisteredPhone() {
    const input = document.getElementById('registeredPhoneInput');
    return input ? input.value.trim() : '';
}

function editDriverPhone() {
    const input = document.getElementById('registeredPhoneInput');
    const saveBtn = document.getElementById('savePhoneBtn');
    if (input) {
        input.removeAttribute('readonly');
        input.focus();
        input.select();
    }
    if (saveBtn) {
        saveBtn.textContent = 'Save';
        saveBtn.style.background = '#10b981';
    }
}

function registerDriverPhone() {
    const phone = getRegisteredPhone();
    const corridor = getActiveCorridor();
    const btn = document.getElementById('savePhoneBtn');
    if (!phone) {
        showToast('⚠️ Please enter a valid phone number with country code (e.g. +91...)');
        return;
    }
    try { localStorage.setItem('intelliroute_driver_phone', phone); } catch (e) { }
    if (btn) {
        btn.textContent = 'Saving...';
        btn.style.background = '#059669';
    }

    // Register phone with backend gateway for ONLY this active route corridor
    fetch('/api/drivers/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ phone: phone, corridor: corridor, name: 'Web Registered Driver' })
    }).then(r => r.json()).then(res => {
        if (res && res.success) {
            if (btn) btn.textContent = 'Registered ✅';
            showToast(`📲 Driver phone registered: ${phone} on ${corridor}. Alerts will only go to drivers on this route!`);
        } else {
            if (btn) btn.textContent = 'Saved';
            showToast(`⚠️ Could not register phone: ${(res && res.error) || 'Unknown error'}`);
        }
    }).catch(() => {
        if (btn) btn.textContent = 'Saved';
        showToast(`📲 Driver phone saved locally: ${phone}`);
    });
}

function showWhatsAppSurgePopup(data) {
    const banner = document.getElementById('whatsappBanner');
    if (!banner) return;

    const locEl = document.getElementById('waLocationText');
    const densEl = document.getElementById('waDensityText');
    const delayEl = document.getElementById('waDelayText');
    const altEl = document.getElementById('waAlternateText');
    const timeEl = document.getElementById('waTimeSavedText');

    if (locEl) locEl.textContent = data.location;
    if (densEl) densEl.textContent = data.density;
    if (delayEl) delayEl.textContent = `+${data.delay_min} mins`;
    if (altEl) altEl.textContent = data.alternate_route;
    if (timeEl) timeEl.textContent = data.time_saved || '28 mins';

    banner.style.display = 'block';

    const locDesc = (data.location || getActiveCorridor()).replace(/·/g, 'on');
    const densityDesc = String(data.density || 'traffic congestion').toLowerCase();
    const delayPhrase = data.delay_min ? ` Delay is ${data.delay_min} minutes.` : '';
    const altDesc = data.alternate_route ? ` Switching to ${data.alternate_route}.` : ' Recalculating alternate route.';
    speakAI(`Alert near ${locDesc}: ${densityDesc}.${delayPhrase}${altDesc}`, {
        priority: 'urgent',
        key: `surge-${data.location}-${data.density}`,
        cooldownMs: 3000
    });

    // Automatically switch to the real-time alternate route (no button click needed)
    if (!data._alreadyDiverted) {
        data._alreadyDiverted = true;
        applyDetour(true);
    }

    const registeredPhone = getRegisteredPhone();

    // Local simulation alert - WhatsApp external dispatch completely stopped
    console.log('Incident simulated locally. External WhatsApp dispatch is OFF.');
}

function closeWhatsAppPopup() {
    const banner = document.getElementById('whatsappBanner');
    if (banner) banner.style.display = 'none';
}

function applyDetour(keepBannerOpen = false) {
    if (!keepBannerOpen) closeWhatsAppPopup();
    showToast('🔄 Traffic detected — automatically switching to alternate route...');
    const startPos = vehicleMarker ? vehicleMarker.getLatLng() : originCoords;
    const endPos = destCoords || PRESET_LOCATIONS[3];

    fetch('/api/route/alternate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
            origin: { lat: startPos.lat, lng: startPos.lng },
            destination: { lat: endPos.lat, lng: endPos.lng }
        })
    })
        .then(r => r.json())
        .then(data => {
            if (data && data.success && data.route) {
                applyAlternateRouteResult(data.route);
            } else {
                throw new Error('No backend alternate');
            }
        })
        .catch(() => {
            const altOsrmUrl = `https://router.project-osrm.org/route/v1/driving/${startPos.lng},${startPos.lat};${endPos.lng},${endPos.lat}?overview=full&geometries=geojson&alternatives=true&steps=true`;
            fetch(altOsrmUrl)
                .then(r => r.json())
                .then(osrm => {
                    const list = osrm.routes || [];
                    const chosen = list.length > 1 ? list[1] : list[0];
                    if (chosen) {
                        const distKm = Math.round((chosen.distance / 1000) * 10) / 10;
                        const durText = formatTime(Math.max(1, Math.round(chosen.duration / 60)));
                        applyAlternateRouteResult({
                            index: 0,
                            distance_km: distKm,
                            duration_min: Math.max(1, Math.round(chosen.duration / 60)),
                            duration_text: durText,
                            coordinates: chosen.geometry.coordinates.map(([lng, lat]) => [Math.round(lat * 100000) / 100000, Math.round(lng * 100000) / 100000]),
                            steps: extractOsrmStepsClient(chosen),
                            recommended: true,
                            congestion_level: 'low',
                            label: `Real-Time Alternate Bypass (${distKm} km · ${durText})`
                        });
                    } else {
                        selectedRouteIndex = 0;
                        startNavigation();
                    }
                })
                .catch(() => {
                    selectedRouteIndex = 0;
                    startNavigation();
                });
        });
}

function applyAlternateRouteResult(altRoute) {
    suppressNextRouteSpeech = true;
    clearRoutes();
    currentRoutes = [altRoute];
    displayRoutes(currentRoutes);
    showToast(`✅ Diverted to real-time alternate route (${altRoute.distance_km} km · ${altRoute.duration_text})!`);
    const plan = activeRoutePlan || prepareRoutePlan(altRoute);
    const viaRoads = (plan && plan.topRoads.length > 0) ? ` via ${plan.topRoads.slice(0, 2).join(' and ')}` : '';
    const firstTurn = (plan && plan.turns && plan.turns[0]) ? ` First, ${plan.turns[0].spoken} in ${formatDistSpoken(plan.turns[0].atKm)}.` : '';
    routeSummarySpokenAt = Date.now();
    speakAI(`Alternate route active${viaRoads}: ${altRoute.distance_km} kilometers, ${formatDurationSpoken(altRoute.duration_text)}.${firstTurn}`, {
        queueAfterUrgent: true,
        key: `detour-${altRoute.distance_km}`,
        cooldownMs: 3000
    });
}

// ============ INCIDENT MODAL ============
function openIncidentModal(type) {
    const modal = document.getElementById('incidentModal');
    const title = document.getElementById('modalTitle');
    const locInput = document.getElementById('incidentLocation');

    const titles = {
        blockage: 'Report Road Blockage (NH44)',
        accident: 'Report Collision / Accident',
        congestion: 'Report Traffic Congestion Surge',
        queue: 'Report Highway Toll Queue'
    };

    if (title) title.textContent = titles[type] || 'Report Highway Incident';
    if (locInput) locInput.value = 'NH44 Corridor near Medchal / Kamareddy';
    if (modal) modal.style.display = 'flex';
}

function submitIncident() {
    const modal = document.getElementById('incidentModal');
    if (modal) modal.style.display = 'none';

    const loc = document.getElementById('incidentLocation').value || "Active Highway";
    const userPhone = getRegisteredPhone();
    const corridor = getActiveCorridor();
    const destName = destCoords ? destCoords.name.split(',')[0] : 'Destination';
    const altLabel = `Fastest Alternate Bypass to ${destName}`;

    // 1. Immediately present the alert card with "CHOOSE ALTERNATE ROUTE" on screen
    showWhatsAppSurgePopup({
        location: `${corridor} · ${loc}`,
        density: "INCIDENT REPORTED ON THIS ROAD",
        delay_min: 40,
        alternate_route: altLabel,
        time_saved: "Real-time detour ready"
    });

    // 2. Dispatch the real WhatsApp message ONLY to the reporting driver and drivers on the same corridor
    lastSeenAlertId = Date.now() + 5000;
    fetch('/api/alerts/broadcast', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
            corridor: corridor,
            phone: userPhone,
            incident: {
                location: loc,
                density: 'SEVERE',
                delay_min: 40,
                alternate_route: altLabel,
                time_saved: 'Real-time detour ready'
            }
        })
    }).then(r => r.json()).then(res => {
        console.log('WhatsApp Incident Broadcast response:', res);
    }).catch(err => console.log('Broadcast error:', err));

    showToast(`✅ Incident logged on ${corridor}! Alert sent ONLY to drivers on this route (${userPhone} & corridor peers).`);
}

// ============ UTILITY FUNCTIONS ============
function calcBearing(lat1, lng1, lat2, lng2) {
    const dLng = (lng2 - lng1) * Math.PI / 180;
    const phi1 = lat1 * Math.PI / 180;
    const phi2 = lat2 * Math.PI / 180;
    const y = Math.sin(dLng) * Math.cos(phi2);
    const x = Math.cos(phi1) * Math.sin(phi2) - Math.sin(phi1) * Math.cos(phi2) * Math.cos(dLng);
    return ((Math.atan2(y, x) * 180 / Math.PI) + 360) % 360;
}

function calcPathDist(coords) {
    let total = 0;
    for (let i = 0; i < coords.length - 1; i++) {
        total += calcDist(coords[i][0], coords[i][1], coords[i + 1][0], coords[i + 1][1]);
    }
    return total;
}

function calcDist(lat1, lon1, lat2, lon2) {
    const R = 6371;
    const dLat = (lat2 - lat1) * Math.PI / 180;
    const dLon = (lon2 - lon1) * Math.PI / 180;
    const a = Math.sin(dLat / 2) * Math.sin(dLat / 2) +
        Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) *
        Math.sin(dLon / 2) * Math.sin(dLon / 2);
    return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function formatTime(minutes) {
    const hrs = Math.floor(minutes / 60);
    const mins = minutes % 60;
    if (hrs === 0) return `${mins} min`;
    return `${hrs} hr ${mins} min`;
}

function showToast(message) {
    const toast = document.getElementById('toast');
    const toastMessage = document.getElementById('toastMessage');
    if (!toast || !toastMessage) return;
    toastMessage.textContent = message;
    toast.style.display = 'block';
    setTimeout(() => { toast.style.display = 'none'; }, 3500);
}

function createVehicleSVG() {
    return `
    <svg viewBox="0 0 40 60" width="38" height="58" style="filter: drop-shadow(0 4px 8px rgba(0,0,0,0.45));">
        <!-- Car Body -->
        <rect x="6" y="4" width="28" height="52" rx="10" ry="10" fill="#2563EB" stroke="#1E40AF" stroke-width="2"/>
        <!-- Windshield -->
        <path d="M10 16 L30 16 L28 26 L12 26 Z" fill="#93C5FD" opacity="0.9"/>
        <!-- Rear Windshield -->
        <path d="M12 42 L28 42 L26 48 L14 48 Z" fill="#93C5FD" opacity="0.8"/>
        <!-- Headlights -->
        <ellipse cx="11" cy="7" rx="3" ry="2" fill="#FEF08A"/>
        <ellipse cx="29" cy="7" rx="3" ry="2" fill="#FEF08A"/>
        <!-- Taillights -->
        <rect x="9" y="52" width="5" height="2" rx="1" fill="#EF4444"/>
        <rect x="26" y="52" width="5" height="2" rx="1" fill="#EF4444"/>
        <!-- Direction Arrow -->
        <path d="M20 18 L20 36 M15 24 L20 18 L25 24" stroke="white" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" fill="none"/>
    </svg>`;
}

// Make functions accessible globally for HTML onclick attributes
window.filterAlongRoute = filterAlongRoute;
window.clearAmenities = clearAmenities;
window.closeWhatsAppPopup = closeWhatsAppPopup;
window.applyDetour = applyDetour;
window.registerDriverPhone = registerDriverPhone;
window.editDriverPhone = editDriverPhone;

// ============ EVENT LISTENERS ============
document.addEventListener('DOMContentLoaded', () => {
    initMap();

    setupAutocomplete('originInput', 'originSuggestions', (loc) => { originCoords = loc; });
    setupAutocomplete('destInput', 'destSuggestions', (loc) => { destCoords = loc; });

    // Navigate button
    const navBtn = document.getElementById('navigateBtn');
    if (navBtn) {
        navBtn.addEventListener('click', () => {
            fetchRoutes();
        });
    }

    // Swap button
    const swapBtn = document.getElementById('swapBtn');
    if (swapBtn) {
        swapBtn.addEventListener('click', () => {
            const oInput = document.getElementById('originInput');
            const dInput = document.getElementById('destInput');
            if (oInput && dInput) {
                [oInput.value, dInput.value] = [dInput.value, oInput.value];
            }
            [originCoords, destCoords] = [destCoords, originCoords];
            fetchRoutes();
        });
    }

    // Start GO button
    const startGoBtn = document.getElementById('startGoBtn');
    if (startGoBtn) {
        startGoBtn.addEventListener('click', startNavigation);
    }

    // HUD Play/Pause
    const hudPlayPause = document.getElementById('hudPlayPause');
    if (hudPlayPause) {
        hudPlayPause.addEventListener('click', () => {
            navPaused = !navPaused;
            hudPlayPause.textContent = navPaused ? '▶️' : '⏸️';
            if (navPaused) cancelSpeech();
        });
    }

    // HUD Stop
    const hudStop = document.getElementById('hudStop');
    if (hudStop) {
        hudStop.addEventListener('click', () => {
            stopNavigation();
            cancelSpeech();
        });
    }

    // Spoken AI Voice Toggle (Top Nav + HUD) & Expandable Directions Steps Drawer
    updateVoiceToggleUI();
    const voiceToggleBtn = document.getElementById('voiceToggleBtn');
    if (voiceToggleBtn) voiceToggleBtn.addEventListener('click', toggleVoiceCoPilot);
    const hudVoiceToggle = document.getElementById('hudVoiceToggle');
    if (hudVoiceToggle) hudVoiceToggle.addEventListener('click', toggleVoiceCoPilot);

    const hudStepsToggle = document.getElementById('hudStepsToggle');
    const drawerEl = document.getElementById('routeDirectionsDrawer');
    if (hudStepsToggle && drawerEl) {
        hudStepsToggle.addEventListener('click', () => {
            const isOpen = drawerEl.style.display === 'block';
            drawerEl.style.display = isOpen ? 'none' : 'block';
            hudStepsToggle.classList.toggle('active', !isOpen);
        });
    }

    // HUD View Toggle (Street View / Route Overview)
    const hudViewToggle = document.getElementById('hudViewToggle');
    if (hudViewToggle) {
        hudViewToggle.addEventListener('click', () => {
            streetView = !streetView;
            if (streetView && vehicleMarker) {
                map.setView(vehicleMarker.getLatLng(), 15);
                showToast('📷 Camera locked to vehicle');
            } else if (currentRoutes[selectedRouteIndex]) {
                map.fitBounds(L.latLngBounds(currentRoutes[selectedRouteIndex].coordinates), { padding: [60, 60] });
                showToast('🗺️ Route overview mode');
            }
        });
    }

    // Speed multiplier buttons (1x, 3x, 8x)
    document.querySelectorAll('.speed-btn').forEach(btn => {
        btn.addEventListener('click', () => {
            navSpeed = parseInt(btn.dataset.speed);
            document.querySelectorAll('.speed-btn').forEach(b => b.classList.remove('active'));
            btn.classList.add('active');
        });
    });

    // Incident Sidebar Buttons
    const btnBlockage = document.getElementById('btnBlockage');
    if (btnBlockage) btnBlockage.addEventListener('click', () => openIncidentModal('blockage'));

    const btnAccident = document.getElementById('btnAccident');
    if (btnAccident) btnAccident.addEventListener('click', () => openIncidentModal('accident'));

    const btnCongestion = document.getElementById('btnCongestion');
    if (btnCongestion) btnCongestion.addEventListener('click', () => openIncidentModal('congestion'));

    const btnQueue = document.getElementById('btnQueue');
    if (btnQueue) btnQueue.addEventListener('click', () => openIncidentModal('queue'));

    // Test WhatsApp Button
    const btnSmsAlert = document.getElementById('btnSmsAlert');
    if (btnSmsAlert) {
        btnSmsAlert.addEventListener('click', () => {
            const userPhone = getRegisteredPhone();
            const corridor = getActiveCorridor();
            showWhatsAppSurgePopup({
                location: `${corridor} · Active Route Corridor`,
                density: "HIGH CONGESTION DETECTED",
                delay_min: 30,
                alternate_route: "Divert via Recommended Alternate Bypass",
                time_saved: "25 mins"
            });
            fetch('/api/alerts/broadcast', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    corridor: corridor,
                    phone: userPhone,
                    incident: {
                        location: `${corridor} Highway`,
                        density: "HIGH CONGESTION DETECTED",
                        delay_min: 30,
                        alternate_route: "Recommended Alternate Bypass",
                        time_saved: "25 mins"
                    }
                })
            }).catch(e => console.log(e));
        });
    }

    const btnGpsCrowd = document.getElementById('btnGpsCrowd');
    if (btnGpsCrowd) {
        btnGpsCrowd.addEventListener('click', triggerGpsCrowdDetection);
    }

    // Modal close and submit
    const modalClose = document.getElementById('modalClose');
    if (modalClose) {
        modalClose.addEventListener('click', () => {
            const modal = document.getElementById('incidentModal');
            if (modal) modal.style.display = 'none';
        });
    }

    const submitIncidentBtn = document.getElementById('submitIncident');
    if (submitIncidentBtn) {
        submitIncidentBtn.addEventListener('click', submitIncident);
    }

    // Restore saved driver phone number from this device automatically
    try {
        const savedPhone = localStorage.getItem('intelliroute_driver_phone');
        const phoneInput = document.getElementById('registeredPhoneInput');
        if (savedPhone && phoneInput) {
            phoneInput.value = savedPhone;
            const saveBtn = document.getElementById('savePhoneBtn');
            if (saveBtn) saveBtn.textContent = 'Registered ✅';
            fetch('/api/drivers/register', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ phone: savedPhone, corridor: getActiveCorridor(), name: 'Web Registered Driver' })
            }).catch(() => { });
        }
    } catch (e) { }

    // Automatically trigger initial route load & live vehicle tracking
    setTimeout(() => {
        fetchRoutes();
    }, 400);

    // Poll for real-time website notifications from other drivers on the same corridor
    startAlertPolling();
});

let gpsClusterMarkers = [];
function triggerGpsCrowdDetection() {
    gpsClusterMarkers.forEach(m => map.removeLayer(m));
    gpsClusterMarkers = [];

    const route = currentRoutes[selectedRouteIndex] || currentRoutes[0];
    const coords = route && route.coordinates ? route.coordinates : [[17.6297, 78.4814]];
    const targetIdx = Math.min(coords.length - 1, Math.max(0, navCoordIndex + Math.floor(coords.length * 0.15)));
    const center = coords[targetIdx];

    // Spawn 18 slow-moving mobile GPS pings clustered in one spot on the road
    const deviceCount = 18;
    for (let i = 0; i < deviceCount; i++) {
        const lat = center[0] + (Math.random() - 0.5) * 0.004;
        const lng = center[1] + (Math.random() - 0.5) * 0.004;
        const dot = L.circleMarker([lat, lng], {
            radius: 5, fillColor: '#EF4444', fillOpacity: 0.85, color: '#ffffff', weight: 1.5
        }).addTo(map);
        gpsClusterMarkers.push(dot);
    }

    const ring = L.circle(center, {
        radius: 350, color: '#EF4444', fillColor: '#EF4444', fillOpacity: 0.15, weight: 2
    }).addTo(map).bindPopup(`<b>📡 Auto GPS Crowd Detection</b><br>${deviceCount} mobile GPS signals < 8 km/h`).openPopup();
    gpsClusterMarkers.push(ring);

    const corridor = getActiveCorridor();
    const userPhone = getRegisteredPhone();
    const destName = destCoords ? destCoords.name.split(',')[0] : 'Destination';
    const altLabel = `Fastest Alternate Bypass to ${destName}`;

    showToast(`📡 Detected ${deviceCount} stationary mobile GPS signals ahead! Auto-alerting ${corridor} drivers...`);

    lastSeenAlertId = Date.now() + 5000;
    showWhatsAppSurgePopup({
        location: `${corridor} · Auto GPS Cluster (${deviceCount} phones < 8 km/h)`,
        density: `AUTO-DETECTED CONGESTION (${deviceCount} MOBILE GPS PINGS)`,
        delay_min: 32,
        alternate_route: altLabel,
        time_saved: 'Real-time detour ready'
    });

    fetch('/api/alerts/broadcast', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
            corridor: corridor,
            phone: userPhone,
            incident: {
                location: `Auto GPS Cluster (${deviceCount} phones < 8 km/h)`,
                density: `AUTO-DETECTED (${deviceCount} MOBILE GPS)`,
                delay_min: 32,
                alternate_route: altLabel,
                time_saved: 'Real-time detour ready'
            }
        })
    }).catch(() => { });
}

let lastSeenAlertId = Date.now();
function startAlertPolling() {
    setInterval(() => {
        const corridor = getActiveCorridor();
        fetch(`/api/alerts/latest?corridor=${encodeURIComponent(corridor)}`)
            .then(r => r.json())
            .then(data => {
                if (data && data.success && data.alert && data.alert.id > lastSeenAlertId) {
                    lastSeenAlertId = data.alert.id;
                    showWhatsAppSurgePopup(data.alert);
                    showToast(`🚨 Live Corridor Alert (${corridor}): ${data.alert.location}`);
                }
            }).catch(() => { });
    }, 2500);
}
// render  link                         