/**
 * IntelliRoute - Route Handler Module
 * Server-side routing service supporting OSRM road queries and fallback road corridors.
 * Provides multi-route evaluation with congestion simulation.
 */

const https = require('https');
const http = require('http');

/**
 * Fetch JSON from a URL (supports http and https)
 */
function fetchJSON(urlStr) {
    return new Promise((resolve, reject) => {
        const lib = urlStr.startsWith('https') ? https : http;
        const req = lib.get(urlStr, { timeout: 15000 }, (res) => {
            if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
                return fetchJSON(res.headers.location).then(resolve).catch(reject);
            }
            let data = '';
            res.on('data', chunk => data += chunk);
            res.on('end', () => {
                try { resolve(JSON.parse(data)); }
                catch (e) { reject(new Error('Invalid JSON response')); }
            });
        });
        req.on('error', reject);
        req.on('timeout', () => { req.destroy(); reject(new Error('Request timed out')); });
    });
}

/**
 * Decode Google-encoded polyline string into array of [lat, lng]
 */
function decodePolyline(encoded) {
    const points = [];
    let index = 0, lat = 0, lng = 0;
    while (index < encoded.length) {
        let shift = 0, result = 0, byte;
        do {
            byte = encoded.charCodeAt(index++) - 63;
            result |= (byte & 0x1f) << shift;
            shift += 5;
        } while (byte >= 0x20);
        lat += (result & 1) ? ~(result >> 1) : (result >> 1);

        shift = 0; result = 0;
        do {
            byte = encoded.charCodeAt(index++) - 63;
            result |= (byte & 0x1f) << shift;
            shift += 5;
        } while (byte >= 0x20);
        lng += (result & 1) ? ~(result >> 1) : (result >> 1);

        points.push([lat / 1e5, lng / 1e5]);
    }
    return points;
}

/**
 * Query OSRM for road-based route between two points
 * Returns multiple route alternatives
 */
async function queryOSRM(originLat, originLng, destLat, destLng) {
    const url = `https://router.project-osrm.org/route/v1/driving/${originLng},${originLat};${destLng},${destLat}?alternatives=true&overview=full&geometries=polyline&steps=true`;
    
    try {
        const data = await fetchJSON(url);
        if (data.code !== 'Ok' || !data.routes || data.routes.length === 0) {
            return null;
        }

        return data.routes.map((route, idx) => {
            const coords = decodePolyline(route.geometry);
            const steps = [];

            if (route.legs) {
                route.legs.forEach(leg => {
                    if (leg.steps) {
                        leg.steps.forEach(step => {
                            steps.push({
                                instruction: step.maneuver ? 
                                    `${step.maneuver.type} ${step.maneuver.modifier || ''}`.trim() : 'Continue',
                                road: step.name || 'Unknown Road',
                                distance: step.distance,
                                duration: step.duration,
                                coordinates: decodePolyline(step.geometry)
                            });
                        });
                    }
                });
            }

            return {
                index: idx,
                distance_km: Math.round(route.distance / 1000 * 10) / 10,
                duration_min: Math.round(route.duration / 60),
                duration_text: formatDuration(route.duration),
                coordinates: coords,
                steps: steps,
                source: 'OSRM'
            };
        });
    } catch (err) {
        console.error('OSRM query failed:', err.message);
        return null;
    }
}

/**
 * Generate fallback road corridor routes when OSRM is unavailable.
 * Creates realistic highway corridors using intermediate waypoints.
 */
function generateFallbackRoutes(originLat, originLng, destLat, destLng) {
    const directDist = haversineDistance(originLat, originLng, destLat, destLng);
    
    // Generate primary route (slight curve to simulate highway)
    const primaryCoords = generateRoadCorridor(originLat, originLng, destLat, destLng, 0.15);
    const primaryDist = calculatePathDistance(primaryCoords);
    const primaryDuration = Math.round(primaryDist / 65 * 60); // ~65 km/h avg

    // Generate alternate route (wider curve for alternate highway)
    const altCoords = generateRoadCorridor(originLat, originLng, destLat, destLng, -0.25);
    const altDist = calculatePathDistance(altCoords);
    const altDuration = Math.round(altDist / 50 * 60); // ~50 km/h avg (more congested)

    const routes = [
        {
            index: 0,
            distance_km: Math.round(primaryDist * 10) / 10,
            duration_min: primaryDuration,
            duration_text: formatDuration(primaryDuration * 60),
            coordinates: primaryCoords,
            steps: generateSteps(primaryCoords),
            source: 'Fallback',
            recommended: true,
            congestion_level: 'low',
            label: 'Recommended Alternate Route'
        },
        {
            index: 1,
            distance_km: Math.round(altDist * 10) / 10,
            duration_min: altDuration,
            duration_text: formatDuration(altDuration * 60),
            coordinates: altCoords,
            steps: generateSteps(altCoords),
            source: 'Fallback',
            recommended: false,
            congestion_level: 'high',
            label: 'High Congestion Route'
        }
    ];

    return routes;
}

/**
 * Generate a curved road corridor between two points
 */
function generateRoadCorridor(lat1, lng1, lat2, lng2, curveFactor) {
    const points = [];
    const segments = 80;

    for (let i = 0; i <= segments; i++) {
        const t = i / segments;
        // Bezier-like curve with control point offset
        const midLat = (lat1 + lat2) / 2 + curveFactor * Math.abs(lat2 - lat1);
        const midLng = (lng1 + lng2) / 2 + curveFactor * Math.abs(lng2 - lng1) * 0.5;
        
        const lat = (1 - t) * (1 - t) * lat1 + 2 * (1 - t) * t * midLat + t * t * lat2;
        const lng = (1 - t) * (1 - t) * lng1 + 2 * (1 - t) * t * midLng + t * t * lng2;
        
        // Add slight road-like jitter
        const jitter = (Math.sin(t * 20) * 0.002 + Math.cos(t * 15) * 0.001) * (1 - Math.abs(2 * t - 1));
        points.push([lat + jitter, lng + jitter * 0.7]);
    }
    return points;
}

/**
 * Generate turn-by-turn steps from coordinate array
 */
function generateSteps(coords) {
    const steps = [];
    const stepInterval = Math.max(1, Math.floor(coords.length / 10));
    
    const directions = ['north', 'northeast', 'east', 'southeast', 'south', 'southwest', 'west', 'northwest'];
    
    for (let i = 0; i < coords.length - 1; i += stepInterval) {
        const end = Math.min(i + stepInterval, coords.length - 1);
        const segCoords = coords.slice(i, end + 1);
        const dist = calculatePathDistance(segCoords);
        
        const bearing = calculateBearing(coords[i][0], coords[i][1], coords[end][0], coords[end][1]);
        const dirIdx = Math.round(bearing / 45) % 8;
        
        steps.push({
            instruction: i === 0 ? 'Head ' + directions[dirIdx] : 'Continue ' + directions[dirIdx],
            road: `Highway Segment ${Math.floor(i / stepInterval) + 1}`,
            distance: dist * 1000,
            duration: dist / 60 * 3600,
            coordinates: segCoords
        });
    }
    return steps;
}

/**
 * Haversine distance between two lat/lng points (in km)
 */
function haversineDistance(lat1, lng1, lat2, lng2) {
    const R = 6371;
    const dLat = (lat2 - lat1) * Math.PI / 180;
    const dLng = (lng2 - lng1) * Math.PI / 180;
    const a = Math.sin(dLat / 2) ** 2 + Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) * Math.sin(dLng / 2) ** 2;
    return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

/**
 * Calculate total path distance from coordinate array
 */
function calculatePathDistance(coords) {
    let total = 0;
    for (let i = 1; i < coords.length; i++) {
        total += haversineDistance(coords[i - 1][0], coords[i - 1][1], coords[i][0], coords[i][1]);
    }
    return total;
}

/**
 * Calculate bearing between two points
 */
function calculateBearing(lat1, lng1, lat2, lng2) {
    const dLng = (lng2 - lng1) * Math.PI / 180;
    const y = Math.sin(dLng) * Math.cos(lat2 * Math.PI / 180);
    const x = Math.cos(lat1 * Math.PI / 180) * Math.sin(lat2 * Math.PI / 180) -
              Math.sin(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) * Math.cos(dLng);
    return ((Math.atan2(y, x) * 180 / Math.PI) + 360) % 360;
}

/**
 * Format seconds into human-readable duration
 */
function formatDuration(seconds) {
    const hrs = Math.floor(seconds / 3600);
    const mins = Math.round((seconds % 3600) / 60);
    if (hrs > 0) return `${hrs} hr ${mins} min`;
    return `${mins} min`;
}

/**
 * Handle route request - tries OSRM first, then fallback corridors
 */
async function handleRouteRequest(data) {
    const { origin, destination } = data;
    
    if (!origin || !destination) {
        throw new Error('Origin and destination are required');
    }

    // Try OSRM first
    const osrmRoutes = await queryOSRM(origin.lat, origin.lng, destination.lat, destination.lng);
    
    if (osrmRoutes && osrmRoutes.length > 0) {
        // Add congestion simulation to OSRM routes
        const enrichedRoutes = osrmRoutes.map((route, idx) => ({
            ...route,
            recommended: idx === 0,
            congestion_level: idx === 0 ? 'low' : 'high',
            label: idx === 0 ? 'Recommended Route' : `Alternate Route ${idx}`,
            traffic_delay_min: idx === 0 ? 0 : Math.round(route.duration_min * 0.3)
        }));

        return {
            success: true,
            routes: enrichedRoutes,
            origin: origin,
            destination: destination,
            source: 'OSRM'
        };
    }

    // Fallback to generated corridors
    const fallbackRoutes = generateFallbackRoutes(origin.lat, origin.lng, destination.lat, destination.lng);
    
    return {
        success: true,
        routes: fallbackRoutes,
        origin: origin,
        destination: destination,
        source: 'Fallback'
    };
}

/**
 * Handle geocode request using Nominatim (OpenStreetMap)
 */
async function handleGeocodeRequest(query) {
    if (!query || query.trim().length < 2) {
        return { results: [] };
    }

    const encoded = encodeURIComponent(query.trim());
    const url = `https://nominatim.openstreetmap.org/search?format=json&q=${encoded}&limit=5&countrycodes=in`;

    try {
        const data = await fetchJSON(url);
        const results = data.map(item => ({
            name: item.display_name,
            lat: parseFloat(item.lat),
            lng: parseFloat(item.lon),
            type: item.type
        }));
        return { results };
    } catch (err) {
        console.error('Geocode failed:', err.message);
        return { results: [] };
    }
}

module.exports = { handleRouteRequest, handleGeocodeRequest };
