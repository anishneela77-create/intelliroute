/*
 * IntelliRoute - ESP32-CAM Roadside Edge Device Firmware
 * 
 * Hardware Modules:
 * 1. AI-Thinker ESP32-CAM (Camera OV2640 for vehicle frame capture)
 * 2. GPS NEO-6M (Hardware Serial Pins 12/13 or SoftwareSerial)
 * 3. MPU6050 Motion/Accelerometer (I2C SDA: 14, SCL: 15) for collision/tilt detection
 * 4. SIM800L GSM / Wi-Fi fallback for cloud telemetry & direct SMS
 * 5. Local Red LED & Buzzer for emergency accident alert
 */

#include "esp_camera.h"
#include <WiFi.h>
#include <HTTPClient.h>
#include <Wire.h>

// ================= WIFI CREDENTIALS =================
const char* ssid = "YOUR_WIFI_SSID";
const char* password = "YOUR_WIFI_PASSWORD";

// Server Telemetry Endpoint
const char* serverTelemetryUrl = "http://192.168.1.100:5500/api/edge/telemetry";

// ================= AI-THINKER CAMERA PIN MAP =================
#define PWDN_GPIO_NUM     32
#define RESET_GPIO_NUM    -1
#define XCLK_GPIO_NUM      0
#define SIOD_GPIO_NUM     26
#define SIOC_GPIO_NUM     27
#define Y9_GPIO_NUM       35
#define Y8_GPIO_NUM       34
#define Y7_GPIO_NUM       39
#define Y6_GPIO_NUM       36
#define Y5_GPIO_NUM       21
#define Y4_GPIO_NUM       19
#define Y3_GPIO_NUM       18
#define Y2_GPIO_NUM        5
#define VSYNC_GPIO_NUM    25
#define HREF_GPIO_NUM     23
#define PCLK_GPIO_NUM     22

// Hardware Indicator Pins
#define LED_ALERT_PIN     4   // Flash LED / External Red Glow LED
#define BUZZER_PIN        12  // Audio Buzzer for accident alarm

// MPU6050 I2C Address
#define MPU_ADDR 0x68

// State Variables
float latitude = 17.385044;
float longitude = 78.486671;
unsigned long lastTelemetryTime = 0;
const unsigned long telemetryInterval = 3000; // transmit every 3s

void initCamera() {
  camera_config_t config;
  config.ledc_channel = LEDC_CHANNEL_0;
  config.ledc_timer = LEDC_TIMER_0;
  config.pin_d0 = Y2_GPIO_NUM;
  config.pin_d1 = Y3_GPIO_NUM;
  config.pin_d2 = Y4_GPIO_NUM;
  config.pin_d3 = Y5_GPIO_NUM;
  config.pin_d4 = Y6_GPIO_NUM;
  config.pin_d5 = Y7_GPIO_NUM;
  config.pin_d6 = Y8_GPIO_NUM;
  config.pin_d7 = Y9_GPIO_NUM;
  config.pin_xclk = XCLK_GPIO_NUM;
  config.pin_pclk = PCLK_GPIO_NUM;
  config.pin_vsync = VSYNC_GPIO_NUM;
  config.pin_href = HREF_GPIO_NUM;
  config.pin_sscb_sda = SIOD_GPIO_NUM;
  config.pin_sscb_scl = SIOC_GPIO_NUM;
  config.pin_pwdn = PWDN_GPIO_NUM;
  config.pin_reset = RESET_GPIO_NUM;
  config.xclk_freq_hz = 20000000;
  config.pixel_format = PIXFORMAT_JPEG;

  if(psramFound()){
    config.frame_size = FRAMESIZE_VGA; // 640x480
    config.jpeg_quality = 12;
    config.fb_count = 2;
  } else {
    config.frame_size = FRAMESIZE_QVGA; // 320x240
    config.jpeg_quality = 14;
    config.fb_count = 1;
  }

  esp_err_t err = esp_camera_init(&config);
  if (err != ESP_OK) {
    Serial.printf("Camera initialization failed with error 0x%x\n", err);
  } else {
    Serial.println("OV2640 Camera module initialized successfully.");
  }
}

void initSensors() {
  Wire.begin(14, 15); // SDA, SCL
  Wire.beginTransmission(MPU_ADDR);
  Wire.write(0x6B); // PWR_MGMT_1 register
  Wire.write(0);    // Wake up MPU6050
  Wire.endTransmission(true);

  pinMode(LED_ALERT_PIN, OUTPUT);
  pinMode(BUZZER_PIN, OUTPUT);
  digitalWrite(LED_ALERT_PIN, LOW);
  digitalWrite(BUZZER_PIN, LOW);
}

bool checkCollisionImpact() {
  Wire.beginTransmission(MPU_ADDR);
  Wire.write(0x3B); // starting with register 0x3B (ACCEL_XOUT_H)
  Wire.endTransmission(false);
  Wire.requestFrom(MPU_ADDR, 6, true);

  if (Wire.available() >= 6) {
    int16_t AcX = Wire.read() << 8 | Wire.read();
    int16_t AcY = Wire.read() << 8 | Wire.read();
    int16_t AcZ = Wire.read() << 8 | Wire.read();

    float gX = AcX / 16384.0;
    float gY = AcY / 16384.0;
    float gZ = AcZ / 16384.0;
    float totalG = sqrt(gX*gX + gY*gY + gZ*gZ);

    // Sudden impact/tilt threshold (> 2.5G or rollover < 0.3G)
    if (totalG > 2.5 || totalG < 0.3) {
      return true;
    }
  }
  return false;
}

void triggerLocalEmergencyAlarm(bool state) {
  digitalWrite(LED_ALERT_PIN, state ? HIGH : LOW);
  digitalWrite(BUZZER_PIN, state ? HIGH : LOW);
}

void sendTelemetryPayload(bool accidentDetected) {
  if (WiFi.status() != WL_CONNECTED) return;

  camera_fb_t * fb = esp_camera_fb_get();
  HTTPClient http;
  http.begin(serverTelemetryUrl);
  http.addHeader("Content-Type", "application/json");

  // Create telemetry JSON payload
  String jsonPayload = "{";
  jsonPayload += "\"device_id\":\"ESP32_CAM_NODE_01\",";
  jsonPayload += "\"latitude\":" + String(latitude, 6) + ",";
  jsonPayload += "\"longitude\":" + String(longitude, 6) + ",";
  jsonPayload += "\"accident_detected\":" + String(accidentDetected ? "true" : "false") + ",";
  jsonPayload += "\"timestamp\":\"" + String(millis()) + "\"";
  jsonPayload += "}";

  int httpResponseCode = http.POST(jsonPayload);
  if (httpResponseCode > 0) {
    String response = http.getString();
    Serial.println("Server Response: " + response);
  } else {
    Serial.printf("Error in sending HTTP POST: %d\n", httpResponseCode);
  }
  http.end();

  if (fb) {
    esp_camera_fb_return(fb);
  }
}

void setup() {
  Serial.begin(115200);
  Serial.println("Booting Roadside Intelligent Sensor Node...");

  initSensors();
  initCamera();

  WiFi.begin(ssid, password);
  Serial.print("Connecting to Wi-Fi");
  int attempts = 0;
  while (WiFi.status() != WL_CONNECTED && attempts < 20) {
    delay(500);
    Serial.print(".");
    attempts++;
  }
  Serial.println("\nWi-Fi Connected! IP: " + WiFi.localIP().toString());
}

void loop() {
  bool accident = checkCollisionImpact();

  if (accident) {
    Serial.println("CRITICAL: Sudden Impact / Abnormal Tilt detected!");
    triggerLocalEmergencyAlarm(true);
    sendTelemetryPayload(true);
    delay(1000);
  } else {
    triggerLocalEmergencyAlarm(false);
  }

  if (millis() - lastTelemetryTime > telemetryInterval) {
    sendTelemetryPayload(accident);
    lastTelemetryTime = millis();
  }

  delay(50);
}
