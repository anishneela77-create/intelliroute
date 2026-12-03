"""
IntelliRoute - IoT Edge Device & Camera Stream Simulator
Runs a local demonstration of 3 roadside ESP32-CAM nodes:
- Simulates real-time vehicle counting and speed estimation
- Detects High/Severe congestion and sudden accident impacts
- Posts live telemetry to the IntelliRoute backend (/api/edge/telemetry)
- Triggers automated WhatsApp and SMS alternate-route alerts!
""" 

import time
import json
import random
import urllib.request

SERVER_ENDPOINT = "http://127.0.0.1:5500/api/edge/telemetry"

NODES = [
    {"device_id": "ESP32_CAM_NODE_01", "name": "NH44 - Medchal Corridor", "lat": 17.6297, "lng": 78.4814},
    {"device_id": "ESP32_CAM_NODE_02", "name": "ORR Exit 6 - Shamirpet Bypass", "lat": 17.5833, "lng": 78.5667},
    {"device_id": "ESP32_CAM_NODE_03", "name": "Kurnool NH44 Junction", "lat": 15.8281, "lng": 78.0373}
]

def simulate_device_tick():
    print("==================================================================")
    print("  IntelliRoute - Roadside ESP32-CAM IoT Telemetry Simulator")
    print("  Streaming live camera vehicle counts and motion sensor feeds...")
    print("==================================================================")

    step = 0
    while True:
        step += 1
        for node in NODES:
            # Inject an accident on step 3 for demonstration
            is_accident = (step == 3 and node["device_id"] == "ESP32_CAM_NODE_01")
            vehicle_count = random.randint(45, 75) if is_accident or step % 2 == 1 else random.randint(10, 30)

            payload = {
                "device_id": node["device_id"],
                "corridor_name": node["name"],
                "latitude": node["lat"],
                "longitude": node["lng"],
                "vehicle_count": vehicle_count,
                "accident_detected": is_accident,
                "timestamp": time.time()
            }

            try:
                data_bytes = json.dumps(payload).encode('utf-8')
                req = urllib.request.Request(
                    SERVER_ENDPOINT,
                    data=data_bytes,
                    headers={"Content-Type": "application/json"}
                )
                with urllib.request.urlopen(req, timeout=4) as response:
                    res = json.loads(response.read().decode('utf-8'))
                    analysis = res.get("analysis", {})
                    print(f"[{node['device_id']}] {analysis.get('corridor')} | "
                          f"Vehicles: {analysis.get('vehicle_count')} | "
                          f"Density: {analysis.get('traffic_density').upper()} | "
                          f"Speed: {analysis.get('avg_speed_kmh')} km/h" +
                          (" 🚨 ACCIDENT DETECTED!" if analysis.get('accident_detected') else ""))

                    if res.get("whatsapp_alert"):
                        print(f"  👉 [WHATSAPP AUTO-DISPATCHED] Recipient notified with alternate detour!")

            except Exception as e:
                print(f"Connection to server at {SERVER_ENDPOINT} failed: {e}. (Ensure python server.py is running)")

            time.sleep(1)
        time.sleep(3)

if __name__ == "__main__": 
    simulate_device_tick()
