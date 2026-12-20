// Copy this file to secrets.h (same folder) and fill in your own values.
// secrets.h is in .gitignore: it never goes to GitHub. This example file does, so keep it free of real values.
#pragma once

// Wi-Fi: the ESP32-S3 only sees 2.4 GHz networks
#define WIFI_SSID      "your-wifi-name"
#define WIFI_PASSWORD  "your-wifi-password"

// Optional second network: a phone hotspot, for showing the card when out. Delete both lines if not needed.
// iPhone: Settings > Personal Hotspot > turn on "Maximise Compatibility" (2.4 GHz), and keep that screen open
// the first time so the board can find it.
#define HOTSPOT_SSID      "your-hotspot-name"
#define HOTSPOT_PASSWORD  "your-hotspot-password"

// Your Worker's card address
#define CARD_URL  "https://flightshare.your-subdomain.workers.dev/api/card"

// Cloudflare Access service token flightshare-esp32 (from the password manager). Needed to fetch /api/card.
#define CF_CLIENT_ID      "xxxx.access"
#define CF_CLIENT_SECRET  "xxxx"
