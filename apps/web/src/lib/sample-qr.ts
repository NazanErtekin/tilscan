// Sample shop code for "Use this sample code" on the scan screen (design: "Alttaki buton
// demo için"). A dynamic PIX code for R$ 27, built like a real one so it goes through the
// same checks and the same Gaian quote as a scanned code. The shop is made up. It is from
// Brazil because Reflector lists BRL, so the confirm screen also shows the market rate.

import { crc16 } from "./emv";

const tlv = (id: string, value: string) => id + String(value.length).padStart(2, "0") + value;

function withCrc(body: string): string {
  const payload = body + "6304";
  return payload + crc16(payload);
}

export const SAMPLE_QR = withCrc(
  tlv("00", "01") +
    tlv("01", "12") +
    tlv("26", tlv("00", "br.gov.bcb.pix") + tlv("01", "padaria@example.com")) +
    tlv("52", "0000") +
    tlv("53", "986") +
    tlv("54", "27.00") +
    tlv("58", "BR") +
    tlv("59", "PADARIA SOL") +
    tlv("60", "SAO PAULO"),
);
