#include <Wire.h>
#include <LiquidCrystal_I2C.h>
#include <Servo.h>

LiquidCrystal_I2C lcd(0x27, 16, 2);

// 순서는 어깨, 팔꿈치, 손목, 회전, 집게입니다.
Servo motor[5];
const byte pins[] = {5, 6, 7, 4, 8};
const int upper[] = {150, 150, 120, 150, 180};
int positionDeg[] = {90, 90, 90, 90, 90};
int goal[] = {90, 90, 90, 90, 90};

const unsigned long STEP_MS = 15;
const unsigned long TIMEOUT_MS = 500;
unsigned long lastStep, lastPacket, lastDisplay;
bool movingEnabled = false;
char line[32];
byte used = 0;
bool invalid = false;

void holdPosition() {
  for (byte i = 0; i < 5; i++) goal[i] = positionDeg[i];
  movingEnabled = false;
}

// 숫자 5개가 모두 정상일 때만 새 명령을 적용합니다.
void receiveLine() {
  // 센서 측정값이 아니라 마지막으로 모터에 쓴 각도를 돌려줍니다.
  if (!strcmp(line, "HOLD?")) {
    holdPosition();
    Serial.print("V3,");
    for (byte i = 0; i < 5; i++) {
      Serial.print(positionDeg[i]);
      if (i < 4) Serial.print(',');
    }
    Serial.println();
    return;
  }
  if (!strcmp(line, "STOP")) {
    holdPosition();
    return;
  }
  // 보정 명령 T5,105는 다른 축을 현재 위치에 고정합니다.
  if (line[0] == 'T') {
    if (line[1] < '5' || line[1] > '7' || line[2] != ',') return;
    byte axis = line[1] - '5';
    int n = 0;
    for (char *digit = line + 3; *digit; digit++) {
      if (*digit < '0' || *digit > '9') return;
      n = n * 10 + (*digit - '0');
      if (n > upper[axis]) return;
    }
    if (n < 90) return;
    holdPosition();
    goal[axis] = n;
    lastPacket = millis();
    movingEnabled = true;
    return;
  }
  char *p = line;
  int value[5];
  for (byte i = 0; i < 5; i++) {
    // 가려진 관절은 이전 목표로 계속 움직이지 않게 합니다.
    if (*p == '-') {
      p++;
      if (*p != (i == 4 ? '\0' : ',')) return;
      value[i] = positionDeg[i];
      p++;
      continue;
    }
    if (*p < '0' || *p > '9') return;
    int n = 0;
    while (*p >= '0' && *p <= '9') {
      n = n * 10 + (*p++ - '0');
      if (n > 180) return;
    }
    if (*p != (i == 4 ? '\0' : ',')) return;
    if (i < 4 && (n < 90 || n > upper[i])) return;
    value[i] = n;
    p++;
  }
  for (byte i = 0; i < 4; i++) goal[i] = value[i];
  goal[4] = value[4] > 135 ? 180 : 90;
  lastPacket = millis();
  movingEnabled = true;
}

void readSerial() {
  while (Serial.available()) {
    char c = Serial.read();
    if (c == '\n') {
      line[used] = '\0';
      if (!invalid) receiveLine();
      used = 0;
      invalid = false;
    } else if (c == '\0' || used >= sizeof(line) - 1) {
      invalid = true;
    } else {
      line[used++] = c;
    }
  }
}

void setup() {
  Serial.begin(9600);
  for (byte i = 0; i < 5; i++) {
    motor[i].attach(pins[i]);
    motor[i].write(positionDeg[i]);
  }
  lcd.init();
  lcd.backlight();
  lcd.print("Robot Arm V3");
}

void loop() {
  readSerial();
  unsigned long now = millis();
  if (movingEnabled && now - lastPacket >= TIMEOUT_MS) holdPosition();

  // 한 번에 1도씩 이동합니다. 집게는 기존처럼 바로 열고 닫습니다.
  if (movingEnabled && now - lastStep >= STEP_MS) {
    lastStep = now;
    for (byte i = 0; i < 5; i++) {
      if (positionDeg[i] == goal[i]) continue;
      if (i == 4) positionDeg[i] = goal[i];
      else positionDeg[i] += goal[i] > positionDeg[i] ? 1 : -1;
      motor[i].write(positionDeg[i]);
    }
  }
  if (now - lastDisplay >= 300) {
    lastDisplay = now;
    char row[17];
    snprintf(row, sizeof(row), "S%3d E%3d W%3d  ", positionDeg[0], positionDeg[1], positionDeg[2]);
    lcd.setCursor(0, 0);
    lcd.print(row);
    snprintf(row, sizeof(row), "R%3d %-5s %-4s ", positionDeg[3],
             positionDeg[4] == 90 ? "OPEN" : "CLOSE", movingEnabled ? "RUN" : "HOLD");
    lcd.setCursor(0, 1);
    lcd.print(row);
  }
}
