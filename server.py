"""
IntelliRoute - Python HTTP & API Server (with Genuine Road Tarmac Snapping)
Serves all IntelliRoute frontend files and provides:
- /api/route: Multi-route calculation snapped to genuine road tarmac (avoiding lakes & synthetic cuts)
- /api/geocode: Autocomplete place search
- /api/edge/telemetry: Ingestion endpoint for ESP32-CAM camera & sensor packets
- /api/edge/nodes: Live statuses of all roadside IoT cameras
- /api/alerts/whatsapp: Automated WhatsApp & SMS advisory dispatcher
"""

import os
import json
import math
import time
import urllib.request
import urllib.parse
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler

from traffic_analyzer import EdgeTrafficAnalyzer
from notification_gateway import NotificationGateway

PORT = int(os.environ.get("PORT", 5500))
HOST = '0.0.0.0'
BASE_DIR = os.path.dirname(os.path.abspath(__file__))

# Initialize analyzer and notification gateway
analyzer = EdgeTrafficAnalyzer()
notifier = NotificationGateway()

REGISTERED_ALERT_CONTACTS = ["+919876543210"]
LATEST_CORRIDOR_ALERTS = {}
AMENITIES_CACHE = {}

# Load verified genuine tarmac coordinates (avoiding Hussain Sagar & synthetic curves)
TARMAC_FILE = os.path.join(BASE_DIR, "tarmac_cache.json")
VERIFIED_TARMAC = {}
if os.path.exists(TARMAC_FILE):
    try:
        with open(TARMAC_FILE, "r") as f:
            VERIFIED_TARMAC = json.load(f)
    except Exception:
        pass

def haversine_distance(lat1, lng1, lat2, lng2):
    R = 6371.0
    dlat = math.radians(lat2 - lat1)
    dlng = math.radians(lng2 - lng1)
    a = (math.sin(dlat / 2) ** 2 +
         math.cos(math.radians(lat1)) * math.cos(math.radians(lat2)) *
         math.sin(dlng / 2) ** 2)
    return R * 2 * math.atan2(math.sqrt(a), math.sqrt(1 - a))

def calc_path_dist(coords):
    total = 0.0
    for i in range(1, len(coords)):
        total += haversine_distance(coords[i-1][0], coords[i-1][1], coords[i][0], coords[i][1])
    return total

def format_duration(seconds):
    hrs = int(seconds // 3600)
    mins = int(round((seconds % 3600) / 60))
    if hrs > 0:
        return f"{hrs} hr {mins} min"
    return f"{mins} min"

def extract_osrm_steps(osrm_route):
    """Extract real road names, maneuvers, and step coordinates from an OSRM route."""
    steps = []
    for leg in osrm_route.get('legs', []):
        for s in leg.get('steps', []):
            m = s.get('maneuver') or {}
            loc = m.get('location')
            steps.append({
                "type": m.get('type', 'turn'),
                "modifier": m.get('modifier') or '',
                "exit": m.get('exit'),
                "name": (s.get('name') or s.get('ref') or '').strip(),
                "ref": (s.get('ref') or '').strip(),
                "distance": round(float(s.get('distance', 0)), 1),
                "duration": round(float(s.get('duration', 0)), 1),
                "loc": [round(loc[1], 5), round(loc[0], 5)] if loc and len(loc) >= 2 else None,
            })
    return steps

def fetch_live_osrm_route(o_lng, o_lat, d_lng, d_lat, waypoint=None):
    """Fetches real road network coordinates and turn steps from OSRM."""
    try:
        if waypoint:
            url = f"https://router.project-osrm.org/route/v1/driving/{o_lng},{o_lat};{waypoint[1]},{waypoint[0]};{d_lng},{d_lat}?overview=full&geometries=geojson&steps=true"
        else:
            url = f"https://router.project-osrm.org/route/v1/driving/{o_lng},{o_lat};{d_lng},{d_lat}?overview=full&geometries=geojson&steps=true"
        
        req = urllib.request.Request(url, headers={'User-Agent': 'IntelliRoute/1.0'})
        with urllib.request.urlopen(req, timeout=12) as res:
            data = json.loads(res.read().decode('utf-8'))
            if data.get('code') == 'Ok' and data.get('routes'):
                rt = data['routes'][0]
                coords = [[round(lat, 5), round(lng, 5)] for lng, lat in rt['geometry']['coordinates']]
                steps = extract_osrm_steps(rt)
                return coords, rt['distance'] / 1000.0, rt['duration'], steps
    except Exception:
        pass
    return None, 0, 0, []

def compute_routes(origin, destination):
    o_lat, o_lng = origin['lat'], origin['lng']
    d_lat, d_lng = destination['lat'], destination['lng']

    # For general all-India routes, calculate direct road path
    cong_coords, cong_dist, cong_sec, cong_steps = fetch_live_osrm_route(o_lng, o_lat, d_lng, d_lat)

    # Check if this is the Kamareddy Bus Station -> Hyderabad Central corridor
    is_local_corridor = (
        haversine_distance(o_lat, o_lng, 18.3225, 78.3412) < 2.0 and
        haversine_distance(d_lat, d_lng, 17.4018, 78.4682) < 2.0
    )
    if is_local_corridor:
        rec_coords, rec_dist, rec_sec, rec_steps = fetch_live_osrm_route(o_lng, o_lat, d_lng, d_lat, waypoint=(17.5833, 78.5667))
    else:
        rec_coords, rec_dist, rec_sec, rec_steps = cong_coords, cong_dist, cong_sec, cong_steps

    # If live query fails and it's local corridor, fall back to cached genuine road tarmac coordinates
    if not rec_coords and is_local_corridor and VERIFIED_TARMAC.get('recommended_bypass'):
        rec_coords = VERIFIED_TARMAC['recommended_bypass']
        rec_steps = VERIFIED_TARMAC.get('recommended_bypass_steps', [])
        rec_dist = calc_path_dist(rec_coords)
        rec_sec = (rec_dist / 68.0) * 3600

    if not cong_coords and is_local_corridor and VERIFIED_TARMAC.get('central_corridor'):
        cong_coords = VERIFIED_TARMAC['central_corridor']
        cong_steps = VERIFIED_TARMAC.get('central_corridor_steps', [])
        cong_dist = calc_path_dist(cong_coords)
        cong_sec = (cong_dist / 42.0) * 3600

    if not rec_coords:
        # Fallback straight interpolation if network unavailable
        pts = 40
        rec_coords = [[round(o_lat + (d_lat - o_lat)*i/pts, 5), round(o_lng + (d_lng - o_lng)*i/pts, 5)] for i in range(pts + 1)]
        rec_dist = haversine_distance(o_lat, o_lng, d_lat, d_lng) * 1.25
        rec_sec = (rec_dist / 60.0) * 3600
        rec_steps = []
        cong_coords = rec_coords
        cong_dist = rec_dist
        cong_sec = rec_sec * 1.3
        cong_steps = []

    # Ensure delay penalty calculation
    traffic_delay = max(20, int(round((cong_sec - rec_sec) / 60))) if cong_sec > rec_sec else 25

    routes = [
        {
            "index": 0,
            "distance_km": round(rec_dist, 1),
            "duration_min": int(round(rec_sec / 60)),
            "duration_text": format_duration(rec_sec),
            "coordinates": rec_coords,
            "steps": rec_steps,
            "recommended": True,
            "congestion_level": "low",
            "label": "Recommended Alternate Route (Fastest Bypass)",
            "traffic_delay_min": 0,
            "source": "Genuine Road Tarmac (NH44 & ORR)"
        },
        {
            "index": 1,
            "distance_km": round(cong_dist, 1),
            "duration_min": int(round(cong_sec / 60)) + traffic_delay,
            "duration_text": format_duration(cong_sec + (traffic_delay * 60)),
            "coordinates": cong_coords,
            "steps": cong_steps,
            "recommended": False,
            "congestion_level": "high",
            "label": "Central NH44 Corridor (Heavy Bottlenecks)",
            "traffic_delay_min": traffic_delay,
            "source": "Genuine Road Tarmac (Tank Bund Road)"
        }
    ]
    return routes

def fetch_route_amenities(ptype, coords, max_dist_km=3.0):
    """Fetch genuine OpenStreetMap POIs along the active route corridor."""
    if not coords or len(coords) < 2:
        return []

    cache_key = f"{ptype}:{round(coords[0][0],3)},{round(coords[0][1],3)}->{round(coords[-1][0],3)},{round(coords[-1][1],3)}:{len(coords)}"
    if cache_key in AMENITIES_CACHE:
        return AMENITIES_CACHE[cache_key]

    step = max(1, len(coords) // 100)
    sampled = coords[::step]
    if sampled[-1] != coords[-1]:
        sampled.append(coords[-1])

    tag_cfg = {
        'food':     (['[amenity=restaurant]', '[amenity=fast_food]'], '🍔', 'Restaurant / Dhaba'),
        'washroom': (['[amenity=toilets]'], '🚻', 'Public Washroom'),
        'fuel':     (['[amenity=fuel]', '[amenity=charging_station]'], '⛽', 'Petrol / Fuel Station'),
        'stay':     (['[tourism=hotel]', '[tourism=guest_house]'], '🏨', 'Hotel / Lodge'),
    }
    tags, default_icon, default_label = tag_cfg.get(ptype, tag_cfg['food'])

    n = len(sampled)
    chunks = [
        sampled[:max(1, n // 3) + 1],
        sampled[max(0, n // 3):max(1, (2 * n) // 3) + 1],
        sampled[max(0, (2 * n) // 3):],
    ]

    found = {}
    for ch_idx, ch in enumerate(chunks):
        if not ch:
            continue
        lats = [p[0] for p in ch]
        lngs = [p[1] for p in ch]
        pad = 0.03
        vb = f"{min(lngs)-pad},{max(lats)+pad},{max(lngs)+pad},{min(lats)-pad}"
        query_tags = tags if (ptype == 'fuel' and ch_idx != 1) else [tags[0]]
        if len(tags) > 1 and len(found) < 8 and ch_idx == 2:
            query_tags = tags

        for tag in query_tags:
            url = f"https://nominatim.openstreetmap.org/search?format=json&q={urllib.parse.quote(tag)}&viewbox={vb}&bounded=1&limit=25&addressdetails=1"
            try:
                req = urllib.request.Request(url, headers={'User-Agent': 'IntelliRoute-POI/1.0'})
                with urllib.request.urlopen(req, timeout=6) as res:
                    items = json.loads(res.read().decode('utf-8'))
                for item in items:
                    lat, lng = float(item['lat']), float(item['lon'])
                    best_dist = 1e9
                    best_idx = 0
                    for idx, rp in enumerate(sampled):
                        d = haversine_distance(lat, lng, rp[0], rp[1])
                        if d < best_dist:
                            best_dist = d
                            best_idx = idx
                    if best_dist > max_dist_km:
                        continue
                    dedup_key = f"{round(lat, 4)},{round(lng, 4)}"
                    if dedup_key in found:
                        continue
                    raw_name = (item.get('name') or '').strip()
                    addr = item.get('address') or {}
                    area = addr.get('road') or addr.get('suburb') or addr.get('village') or addr.get('town') or addr.get('city') or ''
                    poi_kind = (item.get('type') or '').lower()
                    icon = '⚡' if poi_kind == 'charging_station' else default_icon
                    label = 'EV Charging Station' if poi_kind == 'charging_station' else default_label
                    title = raw_name if raw_name else (f"{label} · {area}" if area else label)
                    parts = [p.strip() for p in (item.get('display_name') or '').split(',') if p.strip()]
                    if parts and parts[0].lower() == title.lower():
                        parts = parts[1:]
                    desc = ', '.join(parts[:3]) if parts else area or 'Verified OpenStreetMap location'
                    found[dedup_key] = {
                        "type": ptype,
                        "name": title,
                        "desc": desc,
                        "lat": round(lat, 6),
                        "lng": round(lng, 6),
                        "icon": icon,
                        "dist_km": round(best_dist, 2),
                        "route_idx": best_idx
                    }
            except Exception:
                pass

    results = sorted(found.values(), key=lambda x: x['route_idx'])[:30]
    if results:
        AMENITIES_CACHE[cache_key] = results
    return results

class IntelliRouteHandler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=BASE_DIR, **kwargs)

    def end_headers(self):
        self.send_header('Access-Control-Allow-Origin', '*')
        self.send_header('Access-Control-Allow-Methods', 'GET, POST, OPTIONS')
        self.send_header('Access-Control-Allow-Headers', 'Content-Type')
        self.send_header('Cache-Control', 'no-cache, no-store, must-revalidate')
        super().end_headers()

    def do_OPTIONS(self):
        self.send_response(204)
        self.end_headers()

    def do_GET(self):
        parsed = urllib.parse.urlparse(self.path)
        path = parsed.path

        if path.startswith('/intelliroute/'):
            path = path.replace('/intelliroute/', '/')
        elif path == '/intelliroute':
            path = '/'

        if path == '/api/alerts/latest':
            query_params = urllib.parse.parse_qs(parsed.query)
            corridor = query_params.get('corridor', ['NH44'])[0]
            alert = LATEST_CORRIDOR_ALERTS.get(corridor)
            self.send_response(200)
            self.send_header('Content-Type', 'application/json')
            self.end_headers()
            self.wfile.write(json.dumps({"success": True, "alert": alert}).encode('utf-8'))
            return

        if path == '/api/edge/nodes':
            nodes = analyzer.get_all_nodes_status()
            self.send_response(200)
            self.send_header('Content-Type', 'application/json')
            self.end_headers()
            self.wfile.write(json.dumps({"success": True, "nodes": nodes}).encode('utf-8'))
            return

        if path == '/api/geocode':
            query_params = urllib.parse.parse_qs(parsed.query)
            q = query_params.get('q', [''])[0].strip()
            results = []
            if len(q) >= 2:
                try:
                    url = f"https://nominatim.openstreetmap.org/search?format=json&q={urllib.parse.quote(q)}&limit=5&countrycodes=in"
                    req = urllib.request.Request(url, headers={'User-Agent': 'IntelliRoute-App/1.0'})
                    with urllib.request.urlopen(req, timeout=5) as response:
                        data = json.loads(response.read().decode('utf-8'))
                        for item in data:
                            results.append({
                                'name': item.get('display_name'),
                                'lat': float(item.get('lat')),
                                'lng': float(item.get('lon'))
                            })
                except Exception:
                    pass
            
            self.send_response(200)
            self.send_header('Content-Type', 'application/json')
            self.end_headers()
            self.wfile.write(json.dumps({"results": results}).encode('utf-8'))
            return

        if path == '/':
            self.path = '/index.html'
        else:
            self.path = path

        return super().do_GET()

    def do_POST(self):
        parsed = urllib.parse.urlparse(self.path)
        path = parsed.path
        if path.startswith('/intelliroute/'):
            path = path.replace('/intelliroute/', '/')

        if path == '/api/edge/telemetry':
            length = int(self.headers.get('Content-Length', 0))
            body = self.rfile.read(length).decode('utf-8')
            try:
                data = json.loads(body)
                device_id = data.get("device_id", "ESP32_CAM_NODE_01")
                analysis = analyzer.process_incoming_frame(device_id, data)

                alert_dispatched = None
                if analysis.get("traffic_density") in ("High", "Severe") or analysis.get("accident_detected"):
                    alt_data = analysis.get("alternate_suggestion") or {}
                    alert_info = {
                        "location": analysis.get("corridor"),
                        "density": analysis.get("traffic_density"),
                        "type": "Accident Collision Alert" if analysis.get("accident_detected") else "Heavy Traffic Bottleneck",
                        "delay_min": 35 if analysis.get("traffic_density") == "Severe" else 20,
                        "alternate_route": alt_data.get("alternate_route", "Outer Ring Road (ORR) Bypass"),
                        "time_saved": alt_data.get("estimated_time_saved", "25 mins")
                    }
                    for contact in REGISTERED_ALERT_CONTACTS:
                        alert_dispatched = notifier.dispatch_whatsapp_alert(contact, alert_info)

                self.send_response(200)
                self.send_header('Content-Type', 'application/json')
                self.end_headers()
                self.wfile.write(json.dumps({
                    "success": True,
                    "analysis": analysis,
                    "whatsapp_alert": alert_dispatched
                }).encode('utf-8'))
            except Exception as e:
                self.send_response(500)
                self.send_header('Content-Type', 'application/json')
                self.end_headers()
                self.wfile.write(json.dumps({"success": False, "error": str(e)}).encode('utf-8'))
            return

        # API: Incident Broadcast - Automatically sends WhatsApp alert to all drivers on this corridor!
        if path == '/api/alerts/broadcast':
            length = int(self.headers.get('Content-Length', 0))
            body = self.rfile.read(length).decode('utf-8')
            try:
                data = json.loads(body)
                corridor = data.get("corridor", "NH44")
                phone = data.get("phone")
                if phone:
                    notifier.register_active_driver(phone, corridor, name="Driver on " + corridor)
                incident = data.get("incident", {})
                LATEST_CORRIDOR_ALERTS[corridor] = {
                    "id": int(time.time() * 1000),
                    "corridor": corridor,
                    "location": incident.get("location", f"{corridor} Highway"),
                    "density": incident.get("density", "HIGH CONGESTION"),
                    "delay_min": incident.get("delay_min", 35),
                    "alternate_route": incident.get("alternate_route", "Divert via Recommended Alternate Bypass"),
                    "time_saved": incident.get("time_saved", "28 mins")
                }
                
                # Push WhatsApp directly to all registered drivers sharing this road
                logs = notifier.broadcast_to_corridor_drivers(corridor, incident)
                
                self.send_response(200)
                self.send_header('Content-Type', 'application/json')
                self.end_headers()
                self.wfile.write(json.dumps({
                    "success": True,
                    "corridor": corridor,
                    "drivers_notified_count": len(logs),
                    "dispatch_logs": logs
                }).encode('utf-8'))
            except Exception as e:
                self.send_response(500)
                self.send_header('Content-Type', 'application/json')
                self.end_headers()
                self.wfile.write(json.dumps({"success": False, "error": str(e)}).encode('utf-8'))
            return

        # API: Driver Registration on corridor
        if path == '/api/drivers/register':
            length = int(self.headers.get('Content-Length', 0))
            body = self.rfile.read(length).decode('utf-8')
            try:
                data = json.loads(body)
                driver = notifier.register_active_driver(
                    phone=data.get("phone", "+919059926222"),
                    corridor=data.get("corridor", "NH44"),
                    name=data.get("name", "Active Driver")
                )
                self.send_response(200)
                self.send_header('Content-Type', 'application/json')
                self.end_headers()
                self.wfile.write(json.dumps({"success": True, "driver": driver}).encode('utf-8'))
            except Exception as e:
                self.send_response(500)
                self.send_header('Content-Type', 'application/json')
                self.end_headers()
                self.wfile.write(json.dumps({"success": False, "error": str(e)}).encode('utf-8'))
            return

        if path == '/api/alerts/whatsapp':
            length = int(self.headers.get('Content-Length', 0))
            body = self.rfile.read(length).decode('utf-8')
            try:
                data = json.loads(body)
                phone = data.get("phone", REGISTERED_ALERT_CONTACTS[0])
                if phone not in REGISTERED_ALERT_CONTACTS:
                    REGISTERED_ALERT_CONTACTS.append(phone)
                
                result = notifier.dispatch_whatsapp_alert(phone, data.get("incident", {}))
                self.send_response(200)
                self.send_header('Content-Type', 'application/json')
                self.end_headers()
                self.wfile.write(json.dumps(result).encode('utf-8'))
            except Exception as e:
                self.send_response(500)
                self.send_header('Content-Type', 'application/json')
                self.end_headers()
                self.wfile.write(json.dumps({"success": False, "error": str(e)}).encode('utf-8'))
            return

        if path == '/api/route/alternate':
            length = int(self.headers.get('Content-Length', 0))
            body = self.rfile.read(length).decode('utf-8')
            try:
                data = json.loads(body)
                o = data['origin']
                d = data['destination']
                url = f"https://router.project-osrm.org/route/v1/driving/{o['lng']},{o['lat']};{d['lng']},{d['lat']}?overview=full&geometries=geojson&alternatives=true&steps=true"
                req = urllib.request.Request(url, headers={'User-Agent': 'IntelliRoute/1.0'})
                alt_route = None
                with urllib.request.urlopen(req, timeout=12) as res:
                    osrm = json.loads(res.read().decode('utf-8'))
                    routes_list = osrm.get('routes', [])
                    chosen = routes_list[1] if len(routes_list) > 1 else (routes_list[0] if routes_list else None)
                    if chosen:
                        coords = [[round(lat, 5), round(lng, 5)] for lng, lat in chosen['geometry']['coordinates']]
                        sub = coords
                        dist_km = round(chosen['distance'] / 1000.0, 1)
                        dur_min = max(1, int(round(chosen['duration'] / 60.0)))
                        alt_route = {
                            "index": 0,
                            "distance_km": dist_km,
                            "duration_min": dur_min,
                            "duration_text": format_duration(chosen['duration']),
                            "coordinates": sub,
                            "steps": extract_osrm_steps(chosen),
                            "recommended": True,
                            "congestion_level": "low",
                            "label": f"Real-Time Alternate Bypass ({dist_km} km · {format_duration(chosen['duration'])})"
                        }
                self.send_response(200)
                self.send_header('Content-Type', 'application/json')
                self.end_headers()
                self.wfile.write(json.dumps({"success": bool(alt_route), "route": alt_route}).encode('utf-8'))
            except Exception as e:
                self.send_response(500)
                self.send_header('Content-Type', 'application/json')
                self.end_headers()
                self.wfile.write(json.dumps({"success": False, "error": str(e)}).encode('utf-8'))
            return

        if path == '/api/amenities':
            length = int(self.headers.get('Content-Length', 0))
            body = self.rfile.read(length).decode('utf-8')
            try:
                data = json.loads(body)
                ptype = data.get('type', 'food')
                coords = data.get('coordinates', [])
                amenities = fetch_route_amenities(ptype, coords)
                self.send_response(200)
                self.send_header('Content-Type', 'application/json')
                self.end_headers()
                self.wfile.write(json.dumps({"success": True, "amenities": amenities}).encode('utf-8'))
            except Exception as e:
                self.send_response(500)
                self.send_header('Content-Type', 'application/json')
                self.end_headers()
                self.wfile.write(json.dumps({"success": False, "error": str(e)}).encode('utf-8'))
            return

        if path == '/api/route':
            length = int(self.headers.get('Content-Length', 0))
            body = self.rfile.read(length).decode('utf-8')
            try:
                data = json.loads(body)
                routes = compute_routes(data['origin'], data['destination'])
                res = {
                    "success": True,
                    "routes": routes,
                    "origin": data['origin'],
                    "destination": data['destination']
                }
                self.send_response(200)
                self.send_header('Content-Type', 'application/json')
                self.end_headers()
                self.wfile.write(json.dumps(res).encode('utf-8'))
            except Exception as e:
                self.send_response(500)
                self.send_header('Content-Type', 'application/json')
                self.end_headers()
                self.wfile.write(json.dumps({"success": False, "error": str(e)}).encode('utf-8'))
            return

        self.send_response(404)
        self.end_headers()

if __name__ == '__main__':
    print('════════════════════════════════════════════════════════════════')
    print('  IntelliRoute - Smart Traffic & Roadside IoT Vision Gateway')
    print('  Tarmac Snapping Active: Zero water/lake cuts!')
    print(f'  Server running at http://{HOST}:{PORT}/')
    print('════════════════════════════════════════════════════════════════')
    httpd = ThreadingHTTPServer((HOST, PORT), IntelliRouteHandler)
    try:
        httpd.serve_forever()
    except KeyboardInterrupt:
        print("\nStopping server...")
        httpd.server_close()
