// Sample shop codes for the buttons on the scan screen (design: "Alttaki buton demo için").
// Built like real ones, so they go through the same checks and the same Gaian quote as a
// scanned code. The shops are made up.

import { crc16 } from "./emv";

const tlv = (id: string, value: string) => id + String(value.length).padStart(2, "0") + value;

function withCrc(body: string): string {
  const payload = body + "6304";
  return payload + crc16(payload);
}

/** A dynamic VietQR for 65,000 VND. */
export const VIETNAM_SAMPLE = withCrc(
  tlv("00", "01") +
    tlv("01", "12") +
    tlv("38", tlv("00", "A000000727")) +
    tlv("53", "704") +
    tlv("54", "65000") +
    tlv("58", "VN") +
    tlv("59", "THE CAKE SHOP") +
    tlv("60", "HA NOI"),
);

/** A PIX code for R$ 27. Reflector lists BRL, so this one also shows the market rate. */
export const BRAZIL_SAMPLE = withCrc(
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
