"""
IntelliRoute - AI Vision & Vehicle Density Analyzer
Simulates edge frame analysis from ESP32-CAM:
1. Detects vehicles (cars, buses, trucks, motorcycles)
2. Estimates traffic density: Low / Moderate / High / Severe
3. Detects stopped vehicles & road obstacles
4. Determines alternate routes & triggers WhatsApp alerts
"""

import time
import math
import random
from datetime import datetime

class EdgeTrafficAnalyzer:
    def __init__(self):
        self.device_nodes = {
            "ESP32_CAM_NODE_01": {
                "name": "NH44 - Medchal Corridor",
                "lat": 17.6297,
                "lng": 78.4814,
                "current_density": "High",
                "vehicle_count": 48,
                "avg_speed_kmh": 18.5,
                "accident_detected": False,
                "last_seen": time.time()
            },
            "ESP32_CAM_NODE_02": {
                "name": "ORR Exit 6 - Shamirpet Bypass",
                "lat": 17.5833,
                "lng": 78.5667,
                "current_density": "Low",
                "vehicle_count": 12,
                "avg_speed_kmh": 78.0,
                "accident_detected": False,
                "last_seen": time.time()
            },
            "ESP32_CAM_NODE_03": {
                "name": "Kurnool NH44 Junction",
                "lat": 15.8281,
                "lng": 78.0373,
                "current_density": "Moderate",
                "vehicle_count": 26,
                "avg_speed_kmh": 46.2,
                "accident_detected": False,
                "last_seen": time.time()
            }
        }

    def process_incoming_frame(self, device_id: str, sensor_data: dict) -> dict:
        """
        Processes real or simulated camera frame telemetry.
        """
        node = self.device_nodes.get(device_id, {
            "name": f"Roadside Node {device_id}",
            "lat": sensor_data.get("latitude", 17.3850),
            "lng": sensor_data.get("longitude", 78.4867),
            "current_density": "Moderate",
            "vehicle_count": 20,
            "avg_speed_kmh": 45.0,
            "accident_detected": False
        })

        accident = sensor_data.get("accident_detected", False)
        # Random fluctuations for simulation realism
        vehicles = sensor_data.get("vehicle_count", random.randint(15, 65))
        avg_speed = max(5.0, 90.0 - (vehicles * 1.3))

        # Density classification logic
        if vehicles < 15:
            density = "Low"
        elif vehicles < 32:
            density = "Moderate"
        elif vehicles < 50:
            density = "High"
        else:
            density = "Severe"

        if accident:
            density = "Severe"
            avg_speed = 0.0

        node["vehicle_count"] = vehicles
        node["avg_speed_kmh"] = round(avg_speed, 1)
        node["current_density"] = density
        node["accident_detected"] = accident
        node["last_seen"] = time.time()
        self.device_nodes[device_id] = node

        # Suggest alternate route based on density & accident
        alternate_suggestion = None
        if density in ("High", "Severe") or accident:
            alternate_suggestion = {
                "congested_corridor": node["name"],
                "alternate_route": "Nehru Outer Ring Road (ORR) 8-Lane Expressway Bypass",
                "estimated_time_saved": "35 mins",
                "distance_diff_km": "+6.0 km",
                "reason": "Accident Reported" if accident else f"Heavy Congestion ({density} Density - {vehicles} vehicles, {round(avg_speed)} km/h)"
            }

        return {
            "device_id": device_id,
            "corridor": node["name"],
            "coordinates": {"lat": node["lat"], "lng": node["lng"]},
            "vehicle_count": vehicles,
            "traffic_density": density,
            "avg_speed_kmh": round(avg_speed, 1),
            "accident_detected": accident,
            "alternate_suggestion": alternate_suggestion,
            "timestamp": datetime.now().strftime("%Y-%m-%d %H:%M:%S")
        }

    def get_all_nodes_status(self) -> list:
        results = []
        for dev_id, data in self.device_nodes.items():
            results.append({
                "device_id": dev_id,
                **data
            })
        return results
