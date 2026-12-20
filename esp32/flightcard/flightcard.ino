#include <WiFi.h>
#include <WiFiMulti.h>   // knows several networks, joins whichever one is in range
#include <time.h>
#include <WiFiClientSecure.h>
#include <HTTPClient.h>
#include <ArduinoJson.h>
#include "secrets.h"
#include "root_cas.h"
#include <Arduino_GFX_Library.h>
#include <Preferences.h>     // saves the chosen colour theme in flash, so it survives a restart

const char *TZ_LONDON    = "GMT0BST,M3.5.0/1,M10.5.0";
const char *TZ_SINGAPORE = "SGT-8";   // same time as Hong Kong (both UTC+8), so one clock covers both

#ifndef CARD_URL
#error "Add CARD_URL to secrets.h (see secrets.example.h)"
#endif

// Display pins (Waveshare ESP32-S3 2-inch LCD)
#define LCD_DC    42
#define LCD_CS    45
#define LCD_SCK   39
#define LCD_MOSI  38
#define LCD_MISO  40
#define LCD_RST   -1   // -1 = no reset pin
#define LCD_BL     1   // backlight: HIGH = on

// Colour themes (RGB565). Hold BOOT 3 s to try the next one; the choice is remembered.
// amber only ever means "estimated"; accent = LIVE, the live bar and the traveller's clock label.
struct Theme {
  const char *name;
  uint16_t bg, text, grey, amber, accent;
  uint16_t london, sg, here;   // the three clocks between flights, one colour each
};
const Theme THEMES[] = {
  // Same clock colours (rose, mint, sky blue) on four backgrounds. White uses deeper shades of them,
  // because the light ones would fade into a white background.
  // name        background  text    labels  amber   accent  | London  SG      Here
  { "Navy",      0x08C6,     0xF77C, 0x8D17, 0xFD20, 0x5E5F,   0xFD57, 0x8F58, 0x5E5F },
  { "Black",     0x0000,     0xFFFF, 0x8410, 0xFD20, 0x5E5F,   0xFD57, 0x8F58, 0x5E5F },
  { "Grey",      0x39E8,     0xFFFF, 0xB596, 0xFD20, 0x5E5F,   0xFD57, 0x8F58, 0x5E5F },
  { "White",     0xFFFF,     0x18C3, 0x6B4D, 0xC340, 0x1B76,   0xD18D, 0x148D, 0x1BD9 },
};
const int THEME_COUNT = sizeof(THEMES) / sizeof(THEMES[0]);
const unsigned long THEME_PRESS_MS = 3000;   // hold BOOT 3 s = next theme
const int DEFAULT_THEME = 1;                 // Black, until BOOT chooses another

// The colours in use now: our own names, so they don't clash with the library's BLACK/WHITE.
// Not const any more: applyTheme() changes them.
uint16_t C_BG, C_TEXT, C_GREY, C_AMBER, C_ACCENT, C_LONDON, C_SG, C_HERE;
int themeIndex = 0;
Preferences prefs;
WiFiMulti wifiMulti;         // home Wi-Fi + (if set in secrets.h) a phone hotspot


Arduino_DataBus *bus = new Arduino_ESP32SPI(LCD_DC, LCD_CS, LCD_SCK, LCD_MOSI, LCD_MISO);
Arduino_GFX *gfx = new Arduino_ST7789(bus, LCD_RST, 1 , true , 240, 320);

const int NO_OFFSET = -10000;   // offsets can be negative (Anchorage is -540), so "missing" needs a value no place has

// One screen's worth of data. Same fields as /api/card; filled from the JSON, or from the fake cards in test mode.
struct Card {
  String state;          // "flying", "next" or "none"
  String mode;           // "live", "estimated", "schedule", "lost"; "" = no position
  String flightNo;
  String from;
  String to;
  String depLocal;       // airport local time, "23:55"
  String arrLocal;
  float  progress = -1;  // 0..1; -1 = not sent
  int    kmLeft   = -1;
  String landsIn;
  int    altFt    = -1;  // only when live
  int    speedKmh = -1;
  String phase;
  String seenAgo;        // only when estimated or lost
  String startsIn;       // before departure
  // where he is between flights (state "next" or "none" only)
  String here;           // airport code, "LHR"; "" = not sent
  String hereCity;       // "London"
  int    hereUtcOffsetMin = NO_OFFSET;   // his clock = UTC + this many minutes
  String hereSource;     // "manual", "flight" or "default"
  String hereSetAgo;     // only when set by hand: "3 h"
  String hereSetOn;      // only when set by hand: "3 Jan"
  String name = "Pilot";  // who is travelling (PERSON_NAME on the server)
};


const Card FAKE_LIVE = {
  .state = "flying", .mode = "live",
  .flightNo = "CX251", .from = "HKG", .to = "LHR",
  .depLocal = "23:55", .arrLocal = "06:25",
  .progress = 0.62, .kmLeft = 3090, .landsIn = "3 h 42 min",
  .altFt = 37000, .speedKmh = 905, .phase = "cruise",
};

const Card FAKE_EST = {
  .state = "flying", .mode = "estimated",
  .flightNo = "CX251", .from = "HKG", .to = "LHR",
  .depLocal = "23:55", .arrLocal = "06:25",
  .progress = 0.55, .kmLeft = 4400, .landsIn = "5 h 10 min",
  .seenAgo = "42 min",};
const Card FAKE_NEXT = {
  .state = "next",
  .flightNo = "CX238", .from = "LHR", .to = "HKG",
  .depLocal = "21:25", .startsIn = "2 days",
  .here = "LHR", .hereCity = "London", .hereUtcOffsetMin = 0, .hereSource = "manual", .hereSetAgo = "3 h", .hereSetOn = "3 Jan",
};
const Card FAKE_NONE = {
  .state = "none",
  .here = "SGN", .hereCity = "Ho Chi Minh City", .hereUtcOffsetMin = 420, .hereSource = "flight",
};

// Test mode: the BOOT button cycles through these. sizeof(all) / sizeof(one) = how many (Python: len()).
const Card FAKE_CARDS[] = { FAKE_LIVE, FAKE_EST, FAKE_NEXT, FAKE_NONE };
const int FAKE_COUNT = sizeof(FAKE_CARDS) / sizeof(FAKE_CARDS[0]);

const int BOOT_BUTTON = 0;   // GPIO0; reads LOW while pressed
const unsigned long LONG_PRESS_MS = 1000;   // hold BOOT 1 s = switch test mode on/off
const uint16_t C_TEST = 0xF81F;             // magenta frame = fake data on screen (never mistaken for real)

// Switch to theme `index`. Down here, below struct Card, because the Arduino IDE writes a declaration for
// every function above the FIRST function in the file, and those declarations need Card to exist already.
void applyTheme(int index) {
  themeIndex = index;
  const Theme &t = THEMES[index];
  C_BG = t.bg; C_TEXT = t.text; C_GREY = t.grey; C_AMBER = t.amber; C_ACCENT = t.accent;
  C_LONDON = t.london; C_SG = t.sg; C_HERE = t.here;
}

// The real card and polling
Card current;                // last good card from /api/card
bool haveCard = false;       // false until the first fetch works
String lastError = "No card yet";   // shown when there is no card at all (a kept card gets a grey line instead)
String lastBody;             // raw JSON of the last fetch: a different body = something changed = redraw
unsigned long lastPoll = 0;  // millis() of the last fetch
bool lastFetchOk = true;     // false = the last fetch failed -> grey line under the kept card
unsigned long lastGoodFetch = 0;   // millis() of the last fetch that worked
String lastGoodClock;        // London time of the last fetch that worked, "14:05" (for "Offline since 14:05")
const unsigned long POLL_FLYING_MS = 60UL * 1000;        // 60 s while he is flying
const unsigned long POLL_GROUND_MS = 10UL * 60 * 1000;   // 10 min otherwise

bool testMode = false;       // true = BOOT cycles the fake cards
int shown = 0;               // which fake card is on screen in test mode
String lastMinute;           // "15:03" when we last drew; a change = redraw so the clocks stay right

String clockIn(const char *tz) {
  setenv("TZ", tz, 1);
  tzset();
  time_t t = time(nullptr);
  struct tm local;
  localtime_r(&t, &local);
  char text[6];
  strftime(text, sizeof text, "%H:%M", &local);
  return String(text);
}

// The time where he is. The server sends his offset from UTC, so no time zone list is needed here.
String clockAtOffset(int offsetMin) {
  time_t t = time(nullptr) + (time_t)offsetMin * 60;
  struct tm shifted;
  gmtime_r(&t, &shifted);       // gmtime = read it as UTC, which is now shifted to his clock
  char text[6];
  strftime(text, sizeof text, "%H:%M", &shifted);
  return String(text);
}

void showStatus(const char *text) {
  gfx->fillScreen(C_BG);
  gfx->setTextColor(C_GREY);
  gfx->setTextSize(2);
  gfx->setCursor(12, 112);      // middle of the 240 px height
  gfx->print(text);
}

// Built-in font: each letter is 6*size px wide, 8*size px tall.
void drawText(int x, int y, int size, uint16_t colour, const String &text) {
  gfx->setTextColor(colour);
  gfx->setTextSize(size);
  gfx->setCursor(x, y);
  gfx->print(text);
}

// Same, but xEnd is where the text should END (for the right-hand column).
void drawTextRight(int xEnd, int y, int size, uint16_t colour, const String &text) {
  int width = text.length() * 6 * size;
  drawText(xEnd - width, y, size, colour, text);
}

// Same, but centred on xMid (for the middle column).
void drawTextCentre(int xMid, int y, int size, uint16_t colour, const String &text) {
  int width = text.length() * 6 * size;
  drawText(xMid - width / 2, y, size, colour, text);
}

// Landscape 320 x 240. Margins 12 px: text runs from x 12 to x 308.
void drawFlying(const Card &card) {
  gfx->fillScreen(C_BG);
  bool live = (card.mode == "live");

  // 1. top line: flight number + LIVE / EST tag
  drawText(12, 10, 3, C_TEXT, card.flightNo);
  if (live) {
    drawTextRight(308, 14, 2, C_ACCENT, "LIVE");
  } else if (card.mode != "") {
    drawTextRight(308, 14, 2, C_AMBER, "EST");
  }

  // 2. airports (big) + airport local times
  drawText(12, 46, 4, C_TEXT, card.from);
  drawTextRight(308, 46, 4, C_TEXT, card.to);
  drawText(12, 82, 2, C_GREY, card.depLocal);
  drawTextRight(308, 82, 2, C_GREY, card.arrLocal);

  // 3. progress bar: 296 px wide; teal = live, amber = estimated
  uint16_t barColour = live ? C_ACCENT : C_AMBER;
  gfx->fillRoundRect(12, 108, 296, 10, 5, C_GREY);
  if (card.progress > 0) {
    gfx->fillRoundRect(12, 108, 296 * min(card.progress, 1.0f), 10, 5, barColour);
  }
  if (card.kmLeft >= 0) drawText(12, 126, 2, C_GREY, String(card.kmLeft) + " km left");

  // 4. left column: lands in / Landed
  if (card.progress >= 1) {
    drawText(12, 166, 3, C_TEXT, "Landed");
  } else {
    drawText(12, 152, 2, C_GREY, "lands in");
    drawText(12, 172, 3, C_TEXT, card.landsIn);
  }

  // 5. right column: what we know about the plane (never make an estimate look live)
  if (live) {
    drawTextRight(308, 152, 2, C_TEXT, String(card.altFt) + " ft");
    drawTextRight(308, 172, 2, C_TEXT, String(card.speedKmh) + " km/h");
    drawTextRight(308, 192, 2, C_GREY, card.phase);
  } else if (card.seenAgo != "") {
    drawTextRight(308, 152, 2, C_AMBER, "last seen");
    drawTextRight(308, 172, 2, C_AMBER, card.seenAgo);
  } else if (card.mode == "schedule") {
    drawTextRight(308, 152, 2, C_AMBER, "from his");
    drawTextRight(308, 172, 2, C_AMBER, "schedule");
  } else if (card.mode == "") {
    drawTextRight(308, 152, 2, C_GREY, "No signal");
  }

  // 6. footer: both clocks
  drawText(12, 218, 2, C_GREY, "LON " + clockIn(TZ_LONDON) + "   SG " + clockIn(TZ_SINGAPORE));
}

// Three columns, each about 96 px: 0 = left (x 12), 1 = middle (centre 160), 2 = right (ends x 308)
void drawInColumn(int column, int y, int size, uint16_t colour, const String &text) {
  if (column == 0) drawText(12, y, size, colour, text);
  else if (column == 1) drawTextCentre(160, y, size, colour, text);
  else drawTextRight(308, y, size, colour, text);
}

// One clock: a label on top, the time under it (size 3: 5 letters x 18 px = 90 px, so three fit side by side).
// A label longer than 8 letters ("Los Angeles") won't fit at size 2, so it drops to size 1 (max 16 letters).
void drawClock(int column, int y, uint16_t colour, String label, const String &time) {
  // the city and its time in the same colour, so each clock reads as one thing
  if (label.length() * 12 <= 96) {
    drawInColumn(column, y, 2, colour, label);
  } else {
    if (label.length() > 16) label = label.substring(0, 16);
    drawInColumn(column, y + 6, 1, colour, label);   // +6: sits on the same line as the big labels
  }
  drawInColumn(column, y + 20, 3, colour, time);
}

// Why we think he is there, in brackets under his city
String hereNote(const Card &card) {
  if (card.hereSource == "manual") {
    return card.hereSetOn != "" ? "(set on " + card.hereSetOn + ")" : "(set by hand)";   // older server: no date
  }
  if (card.hereSource == "flight") return "(where he landed)";
  return "(home base)";
}

// London | SG | where he is. y = top of the labels; ends at y + 78 (with his city and the note).
// Without his place (old server, or no time zone for that airport) just London and SG.
void drawClocks(int y, const Card &card) {
  drawClock(0, y, C_LONDON, "London", clockIn(TZ_LONDON));
  if (card.here == "" || card.hereUtcOffsetMin == NO_OFFSET) {
    drawClock(2, y, C_SG, "SG", clockIn(TZ_SINGAPORE));
    return;
  }
  drawClock(1, y, C_SG, "SG", clockIn(TZ_SINGAPORE));
  drawClock(2, y, C_HERE, card.name, clockAtOffset(card.hereUtcOffsetMin));
  // his city under his time, same size as the labels. Nothing else is drawn on this line, so it may run
  // left past his column: 24 letters x 12 px = 288 px still fits the screen.
  String city = card.hereCity.length() > 24 ? card.hereCity.substring(0, 24) : card.hereCity;
  drawTextRight(308, y + 50, 2, C_HERE, city);
  drawTextRight(308, y + 70, 1, C_GREY, hereNote(card));     // "(set on 3 Jan)"
}

// Between flights: his next flight + the three clocks
void drawNext(const Card &card) {
  gfx->fillScreen(C_BG);
  drawText(12, 10, 2, C_GREY, "NEXT");                    // short, so "in 23 h 59 min" fits beside it
  drawTextRight(308, 10, 2, C_TEXT, "in " + card.startsIn);
  drawText(12, 34, 4, C_TEXT, card.flightNo);
  drawText(12, 76, 3, C_TEXT, card.from + " -> " + card.to);
  drawText(12, 112, 2, C_GREY, "departs " + card.depLocal + " " + card.from + " time");
  drawClocks(136, card);      // ends at y 214: leaves y 216 free for the grey offline line
}

// No flight known: where he is (big), then the clocks
void drawNone(const Card &card) {
  gfx->fillScreen(C_BG);
  drawText(12, 10, 2, C_GREY, "No flights planned");
  if (card.here != "") {
    drawText(12, 48, 2, C_GREY, card.name.substring(0, 16) + " is in");
    drawText(12, 70, 3, C_TEXT, card.hereCity);    // 16 letters x 18 px = 288 px: fits
  }
  drawClocks(120, card);
}

// Pick the screen from card.state.
void drawCard(const Card &card) {
  if (card.state == "flying") {
    drawFlying(card);
  } else if (card.state == "next") {
    drawNext(card);
  } else {
    drawNone(card);
  }
}

void printCard(const Card &card) {
  Serial.printf("card: %s %s %s %s->%s progress=%.2f\n",
                card.state.c_str(), card.mode.c_str(), card.flightNo.c_str(), card.from.c_str(), card.to.c_str(), card.progress);
}

// Fetch /api/card. On success: fill `current`, return true if the JSON changed. On failure: set lastError, return false.
bool fetchCard() {
  if (WiFi.status() != WL_CONNECTED) {
    // try every known network that is in range (home or hotspot)
    Serial.println("No Wi-Fi, looking for a known network");
    WiFi.disconnect();         // stop it retrying the lost network: while it retries, the chip refuses to scan
    delay(100);
    if (wifiMulti.run(5000) != WL_CONNECTED) {
      Serial.printf("Still no Wi-Fi (status %d)\n", WiFi.status());
      lastError = "No Wi-Fi";
      lastFetchOk = false;
      return false;              // the next poll tries again
    }
    Serial.print("Joined "); Serial.println(WiFi.SSID());
  }

  WiFiClientSecure client;
  client.setCACert(ROOT_CAS);
  HTTPClient http;
  http.begin(client, CARD_URL);
  http.addHeader("CF-Access-Client-Id", CF_CLIENT_ID);
  http.addHeader("CF-Access-Client-Secret", CF_CLIENT_SECRET);

  int code = http.GET();
  if (code < 0) {
    Serial.print("Network error: "); Serial.println(http.errorToString(code));
    lastError = "Offline";         // also what a failed certificate check looks like
    lastFetchOk = false;
    http.end();
    return false;
  }
  if (code != 200) {
    Serial.print("HTTP: "); Serial.println(code);   // 302 = token rejected
    if (code == 302) lastError = "Bad token";     // Access redirect: token wrong, revoked or expired
    else lastError = "Server " + String(code);
    lastFetchOk = false;
    http.end();
    return false;
  }
  String body = http.getString();
  http.end();

  JsonDocument doc;
  DeserializationError err = deserializeJson(doc, body);
  if (err) {
    Serial.print("JSON error: "); Serial.println(err.c_str());
    lastError = "Bad data";
    lastFetchOk = false;
    return false;
  }

  // Copy every field into a Card. String makes its own copy, so `c` stays valid after `doc` is gone.
  Card c;
  c.state    = doc["state"]    | "none";
  c.mode     = doc["mode"]     | "";
  c.flightNo = doc["flightNo"] | "";
  c.from     = doc["from"]     | "";
  c.to       = doc["to"]       | "";
  c.depLocal = doc["depLocal"] | "";
  c.arrLocal = doc["arrLocal"] | "";
  c.progress = doc["progress"] | -1.0f;
  c.kmLeft   = doc["kmLeft"]   | -1;
  c.landsIn  = doc["landsIn"]  | "";
  c.altFt    = doc["altFt"]    | -1;
  c.speedKmh = doc["speedKmh"] | -1;
  c.phase    = doc["phase"]    | "";
  c.seenAgo  = doc["seenAgo"]  | "";
  c.startsIn = doc["startsIn"] | "";
  c.here       = doc["here"]       | "";
  c.hereCity   = doc["hereCity"]   | "";
  c.hereUtcOffsetMin = doc["hereUtcOffsetMin"] | NO_OFFSET;
  c.hereSource = doc["hereSource"] | "";
  c.hereSetAgo = doc["hereSetAgo"] | "";
  c.hereSetOn  = doc["hereSetOn"]  | "";
  c.name       = doc["name"]       | "Pilot";   // older server: no name

  current = c;
  haveCard = true;
  lastFetchOk = true;
  lastGoodFetch = millis();
  lastGoodClock = clockIn(TZ_LONDON);
  printCard(current);
  bool changed = (body != lastBody);
  lastBody = body;
  return changed;
}

// 3 hours -> "3h", 2 days -> "2d" (used once the card is too old for "since 14:05")
String ageText(unsigned long ms) {
  unsigned long minutes = ms / 60000;
  if (minutes < 60) return String(minutes) + "m";
  if (minutes < 48 * 60) return String(minutes / 60) + "h";
  return String(minutes / (60 * 24)) + "d";
}

// One grey line at the bottom when the card on screen is stale. Covers the flying screen's footer clocks.
// "Offline since 14:05" (London time of the last good update); after 20 h "Offline for 2d", so a day-old time can't mislead.
void drawStaleLine() {
  unsigned long age = millis() - lastGoodFetch;
  String text;
  if (age < 20UL * 60 * 60 * 1000) text = lastError + " since " + lastGoodClock;
  else text = lastError + " for " + ageText(age);
  gfx->fillRect(0, 216, 320, 24, C_BG);   // wipe the bottom strip first
  drawText(12, 222, 2, C_GREY, text);
}

// Draw whatever should be on screen now: a fake card in test mode, else the real card, else the error.
void redraw() {
  if (testMode) {
    drawCard(FAKE_CARDS[shown]);
    gfx->drawRect(0, 0, 320, 240, C_TEST);   // 2 px magenta frame = fake data
    gfx->drawRect(1, 1, 318, 238, C_TEST);
  } else if (haveCard) {
    drawCard(current);
    if (!lastFetchOk) drawStaleLine();
  } else {
    showStatus(lastError.c_str());
  }
  lastMinute = clockIn(TZ_LONDON);
}

void setup() {
  Serial.begin(115200);
  delay(1000);

  prefs.begin("flightcard");                  // our own small storage area in flash
  int saved = prefs.getInt("theme", DEFAULT_THEME);   // Black the first time
  applyTheme(saved < THEME_COUNT ? saved : DEFAULT_THEME);

  pinMode(LCD_BL, OUTPUT);
  digitalWrite(LCD_BL, HIGH);   // backlight on
  if (!gfx->begin()) Serial.println("Display init failed");
  showStatus("Connecting Wi-Fi...");

  WiFi.mode(WIFI_STA);
  WiFi.setAutoReconnect(false);           // WiFiMulti chooses the network; the chip's own retry would block its scan
  wifiMulti.addAP(WIFI_SSID, WIFI_PASSWORD);
#ifdef HOTSPOT_SSID                       // only if secrets.h has the hotspot lines
  wifiMulti.addAP(HOTSPOT_SSID, HOTSPOT_PASSWORD);
#endif
  unsigned long wifiStart = millis();
  while (wifiMulti.run(5000) != WL_CONNECTED && millis() - wifiStart < 20000) { Serial.print("."); }
  // after 20 s we carry on anyway: loop() keeps trying, and the screen says "No Wi-Fi" instead of hanging
  Serial.println();
  Serial.print("Network "); Serial.println(WiFi.SSID());
  Serial.print("Connected, IP "); Serial.println(WiFi.localIP());
  Serial.print("MAC "); Serial.println(WiFi.macAddress());
  configTzTime(TZ_LONDON, "pool.ntp.org", "time.google.com");
  struct tm first;
  if (!getLocalTime(&first, 10000)) Serial.println("No time yet");

  pinMode(BOOT_BUTTON, INPUT_PULLUP);
  fetchCard();
  lastPoll = millis();
  redraw();
}

void loop() {
  // 1. BOOT: measure how long it is held. 3 s = next colour theme. 1 s = test mode on/off. Short = next fake card, or fetch now.
  if (digitalRead(BOOT_BUTTON) == LOW) {
    unsigned long pressStart = millis();
    while (digitalRead(BOOT_BUTTON) == LOW) delay(10);   // wait until released
    unsigned long held = millis() - pressStart;
    delay(50);                                           // ignore the contact bouncing

    if (held >= THEME_PRESS_MS) {
      applyTheme((themeIndex + 1) % THEME_COUNT);
      prefs.putInt("theme", themeIndex);
      Serial.printf("Theme %d: %s\n", themeIndex, THEMES[themeIndex].name);
      showStatus(THEMES[themeIndex].name);   // its name for a second, in its own colours
      delay(1000);
    } else if (held >= LONG_PRESS_MS) {
      testMode = !testMode;
      shown = 0;
      Serial.println(testMode ? "Test mode ON (fake cards)" : "Test mode OFF (real card)");
    } else if (testMode) {
      shown = (shown + 1) % FAKE_COUNT;
      Serial.printf("Fake card %d\n", shown);
    } else {
      Serial.println("Fetch now");
      fetchCard();
      lastPoll = millis();
    }
    redraw();
  }

  // 2. time to poll? 60 s while flying, 10 min otherwise. Subtracting millis() values works even when they wrap.
  unsigned long interval = (haveCard && current.state == "flying") ? POLL_FLYING_MS : POLL_GROUND_MS;
  if (millis() - lastPoll >= interval) {
    lastPoll = millis();
    bool wasOk = lastFetchOk;
    bool changed = fetchCard();
    if (!testMode && (changed || lastFetchOk != wasOk)) redraw();   // new card, or it just broke / recovered
  }

  // 3. the minute changed: redraw so the clocks on screen stay right
  if (clockIn(TZ_LONDON) != lastMinute) redraw();

  delay(20);
}
