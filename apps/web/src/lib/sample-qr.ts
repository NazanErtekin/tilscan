// Sample shop code for "Use this sample code" on the scan screen (design: "Alttaki buton
// demo için"). A dynamic VietQR for 65,000 VND, built like a real one so it goes through
// the same checks and the same Gaian quote as a scanned code.

import { crc16 } from "./emv";

const tlv = (id: string, value: string) => id + String(value.length).padStart(2, "0") + value;

function withCrc(body: string): string {
  const payload = body + "6304";
  return payload + crc16(payload);
}

export const SAMPLE_QR = withCrc(
  tlv("00", "01") +
    tlv("01", "12") +
    tlv("38", tlv("00", "A000000727")) +
    tlv("53", "704") +
    tlv("54", "65000") +
    tlv("58", "VN") +
    tlv("59", "THE CAKE SHOP") +
    tlv("60", "HA NOI"),
);
