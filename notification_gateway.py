"""
IntelliRoute - Notification Gateway & WhatsApp Corridor Dispatcher
Tracks active drivers along shared highway corridors (e.g. NH44, ORR)
and automatically pushes WhatsApp messages ONLY to drivers on the same road!
"""

import os
import json
import urllib.request
import urllib.parse
from datetime import datetime

CONFIG_PATH = os.path.join(os.path.dirname(__file__), "whatsapp_config.env")

def load_env_config():
    config = {}
    if os.path.exists(CONFIG_PATH):
        with open(CONFIG_PATH, "r", encoding="utf-8") as f:
            for line in f:
                line = line.strip()
                if line and not line.startswith("#") and "=" in line:
                    key, val = line.split("=", 1)
                    config[key.strip()] = val.strip()
    return config

class NotificationGateway:
    def __init__(self):
        file_config = load_env_config()

        # Green-API Credentials (QR-linked WhatsApp for any number)
        self.green_id_instance = os.environ.get("GREEN_API_ID_INSTANCE") or file_config.get("GREEN_API_ID_INSTANCE", "")
        self.green_api_token = os.environ.get("GREEN_API_TOKEN_INSTANCE") or file_config.get("GREEN_API_TOKEN_INSTANCE", "")

        # Meta WhatsApp Cloud API Credentials
        self.meta_access_token = os.environ.get("META_ACCESS_TOKEN") or file_config.get("META_ACCESS_TOKEN", "")
        self.meta_phone_number_id = os.environ.get("META_PHONE_NUMBER_ID") or file_config.get("META_PHONE_NUMBER_ID", "")

        # Twilio WhatsApp API Credentials (optional fallback)
        self.twilio_account_sid = os.environ.get("TWILIO_ACCOUNT_SID") or file_config.get("TWILIO_ACCOUNT_SID", "")
        self.twilio_auth_token = os.environ.get("TWILIO_AUTH_TOKEN") or file_config.get("TWILIO_AUTH_TOKEN", "")
        self.whatsapp_from = os.environ.get("TWILIO_WHATSAPP_FROM") or file_config.get("TWILIO_WHATSAPP_FROM", "whatsapp:+17372212163")
        self.content_sid = os.environ.get("TWILIO_CONTENT_SID") or file_config.get("TWILIO_CONTENT_SID", "HXfe5ab5f00277942d4d4200328b4d403c")
        self.last_sent_time = {}  # Rate-limiting cooldown to prevent duplicate spam
        
        user_phone = os.environ.get("USER_WHATSAPP_PHONE") or file_config.get("USER_WHATSAPP_PHONE", "+917386538415")

        # Active Drivers Registry: stores drivers currently driving on specific corridors
        # Only drivers sharing the same corridor receive the alert!
        self.active_drivers = [
            {
                "driver_id": "DRIVER_PRIMARY",
                "phone": user_phone,
                "name": "Registered Driver (Active Route)",
                "corridor": "NH44",
                "heading": "South",
                "current_location": "Kamareddy"
            },
            {
                "driver_id": "DRIVER_WGL_03",
                "phone": "+919123456789",
                "name": "Venkatesh (Warangal -> Hyderabad)",
                "corridor": "NH163",  # Different corridor - will NOT receive NH44 alerts!
                "heading": "West",
                "current_location": "Ghanpur"
            }
        ]

    def register_active_driver(self, phone: str, corridor: str = "NH44", name: str = "Active Driver"):
        clean_phone = phone.strip()
        for d in self.active_drivers:
            if d["phone"] == clean_phone:
                d["corridor"] = corridor
                d["active_since"] = datetime.now().isoformat()
                return d
        
        driver = {
            "driver_id": f"DRIVER_{len(self.active_drivers)+1:02d}",
            "phone": clean_phone,
            "name": name,
            "corridor": corridor,
            "heading": "South",
            "active_since": datetime.now().isoformat()
        }
        self.active_drivers.append(driver)
        return driver

    def broadcast_to_corridor_drivers(self, corridor: str, incident_data: dict) -> list:
        # Load fresh credentials from config
        file_config = load_env_config()
        green_id = os.environ.get("GREEN_API_ID_INSTANCE") or file_config.get("GREEN_API_ID_INSTANCE", "")
        green_token = os.environ.get("GREEN_API_TOKEN_INSTANCE") or file_config.get("GREEN_API_TOKEN_INSTANCE", "")
        meta_token = os.environ.get("META_ACCESS_TOKEN") or file_config.get("META_ACCESS_TOKEN", "")
        meta_phone_id = os.environ.get("META_PHONE_NUMBER_ID") or file_config.get("META_PHONE_NUMBER_ID", "")

        sid = os.environ.get("TWILIO_ACCOUNT_SID") or file_config.get("TWILIO_ACCOUNT_SID", "")
        token = os.environ.get("TWILIO_AUTH_TOKEN") or file_config.get("TWILIO_AUTH_TOKEN", "")
        wa_from = os.environ.get("TWILIO_WHATSAPP_FROM") or file_config.get("TWILIO_WHATSAPP_FROM", "whatsapp:+17372212163")
        content_sid = os.environ.get("TWILIO_CONTENT_SID") or file_config.get("TWILIO_CONTENT_SID", "HXfe5ab5f00277942d4d4200328b4d403c")

        target_drivers = [d for d in self.active_drivers if d.get("corridor") == corridor]
        dispatch_logs = []

        location = incident_data.get('location', f'{corridor} Corridor')
        delay = incident_data.get('delay_min', 35)
        alternate = incident_data.get('alternate_route', 'Take Nehru ORR 8-Lane Expressway Bypass')
        time_saved = incident_data.get('time_saved', '28 mins')

        custom_text = (
            f"🚨 *INTELLI-ROUTE LIVE TRAFFIC ALERT* 🚨\n\n"
            f"⚠️ *Corridor:* {corridor} ({location})\n"
            f"⏱️ *Estimated Delay:* +{delay} mins\n\n"
            f"🔄 *RECOMMENDED ALTERNATE ROUTE:*\n"
            f"👉 {alternate}\n"
            f"🕐 *Time Saved:* ~{time_saved}\n\n"
            f"Open IntelliRoute and tap *CHOOSE ALTERNATE ROUTE* to divert now."
        )

        print("\n" + "="*65)
        print(f"  [DISPATCH] Incident on {corridor} ({location}). Sending to registered drivers.")
        print("="*65)

        for driver in target_drivers:
            phone = driver["phone"].strip()
            if not phone:
                continue
            now_ts = datetime.now().timestamp()
            # 1s safety cooldown per number (prevents double-clicks while allowing rapid demos)
            if phone in self.last_sent_time and (now_ts - self.last_sent_time[phone]) < 1:
                print(f"  ⏳ [COOLDOWN] Skipping duplicate push to {phone}")
                continue

            self.last_sent_time[phone] = now_ts
            log = {
                "driver": driver["name"],
                "phone": phone,
                "corridor": corridor,
                "status": "SENT_AUTOMATICALLY",
                "timestamp": datetime.now().strftime('%H:%M:%S')
            }

            if green_id and green_token:
                clean_digits = "".join(c for c in phone if c.isdigit())
                green_hosts = [
                    "https://api.greenapi.com",
                    "https://api.green-api.com",
                    f"https://{green_id[:4]}.api.greenapi.com",
                ]
                for g_host in green_hosts:
                    try:
                        url = f"{g_host}/waInstance{green_id}/sendMessage/{green_token}"
                        body_json = json.dumps({
                            "chatId": f"{clean_digits}@c.us",
                            "message": custom_text
                        }).encode("utf-8")
                        req = urllib.request.Request(url, data=body_json, method="POST")
                        req.add_header("Content-Type", "application/json")
                        req.add_header("User-Agent", "IntelliRoute/1.0")
                        with urllib.request.urlopen(req, timeout=8) as res:
                            log["green_status"] = res.status
                            log["green_host"] = g_host
                            log.pop("green_error", None)
                            print(f"  ✅ Sent Green-API WhatsApp alert to {phone} via {g_host} (HTTP {res.status})")
                            break
                    except urllib.error.HTTPError as e:
                        err_body = e.read().decode("utf-8", errors="ignore")
                        log["green_error"] = f"{e.code} {err_body}"
                        print(f"  ⚠️ Green-API Error for {phone} ({g_host}): {e.code} {err_body}")
                        if 400 <= e.code < 500 and e.code != 429:
                            break
                    except Exception as e:
                        log["green_error"] = str(e)
                        print(f"  ⚠️ Green-API Error for {phone} ({g_host}): {e}")
            elif meta_token and meta_phone_id:
                try:
                    clean_digits = "".join(c for c in phone if c.isdigit())
                    url = f"https://graph.facebook.com/v21.0/{meta_phone_id}/messages"
                    body_json = json.dumps({
                        "messaging_product": "whatsapp",
                        "to": clean_digits,
                        "type": "text",
                        "text": {"preview_url": False, "body": custom_text}
                    }).encode("utf-8")
                    req = urllib.request.Request(url, data=body_json, method="POST")
                    req.add_header("Authorization", f"Bearer {meta_token}")
                    req.add_header("Content-Type", "application/json")
                    with urllib.request.urlopen(req, timeout=8) as res:
                        log["meta_status"] = res.status
                        print(f"  ✅ Sent Meta WhatsApp alert to {phone} (HTTP {res.status})")
                except urllib.error.HTTPError as e:
                    err_body = e.read().decode("utf-8", errors="ignore")
                    log["meta_error"] = err_body
                    print(f"  ⚠️ Meta Cloud API Error for {phone}: {e.code} {err_body}")
                except Exception as e:
                    log["meta_error"] = str(e)
                    print(f"  ⚠️ Meta Cloud API Error for {phone}: {e}")
            elif sid and token:
                try:
                    to_wa = phone if phone.startswith("whatsapp:") else f"whatsapp:{phone}"
                    url = f"https://api.twilio.com/2010-04-01/Accounts/{sid}/Messages.json"
                    data_params = {
                        "From": wa_from,
                        "To": to_wa,
                        "ContentSid": content_sid,
                        "ContentVariables": json.dumps({
                            "1": f"🚨 TRAFFIC SURGE ({corridor} near {location}) Delay +{delay}m",
                            "2": f"👉 Divert via {alternate}"
                        })
                    }
                    payload = urllib.parse.urlencode(data_params).encode('utf-8')
                    req = urllib.request.Request(url, data=payload, method="POST")
                    import base64
                    auth = base64.b64encode(f"{sid}:{token}".encode()).decode()
                    req.add_header("Authorization", f"Basic {auth}")
                    req.add_header("Content-Type", "application/x-www-form-urlencoded")
                    with urllib.request.urlopen(req, timeout=8) as res:
                        log["twilio_status"] = res.status
                        print(f"  ✅ Sent WhatsApp alert to {phone} (HTTP {res.status})")
                except Exception as e:
                    log["twilio_error"] = str(e)
                    print(f"  ⚠️ Twilio Error for {phone}: {e}")
            else:
                print(f"  ℹ️ [SIMULATION] Sent alert to {phone}")

            dispatch_logs.append(log)

        return dispatch_logs

if __name__ == "__main__":
    gw = NotificationGateway()
    gw.broadcast_to_corridor_drivers("NH44", {
        "location": "NH44 Corridor near Medchal",
        "density": "SEVERE",
        "delay_min": 35,
        "alternate_route": "Nehru ORR Bypass",
        "time_saved": "28 mins"
    })
