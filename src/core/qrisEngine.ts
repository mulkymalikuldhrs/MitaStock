/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import QRCode from 'qrcode';

export interface BankAccountConfig {
  id: string;
  bankName: string; // e.g. BCA, Mandiri, BRI, BNI, BSI, CIMB, Jago
  accountNumber: string;
  accountHolder: string;
  isDefault: boolean;
}

export interface EWalletConfig {
  id: string;
  walletType: 'DANA' | 'GOPAY' | 'OVO' | 'SHOPEEPAY' | 'LINKAJA';
  phoneNumber: string;
  accountHolder: string;
  isDefault: boolean;
}

export interface QRISConfig {
  enabled: boolean;
  nmid: string; // National Merchant ID, e.g. "ID1020030040050"
  merchantName: string; // e.g. "UD. MITA KEUNA"
  city: string; // e.g. "JAKARTA"
  postalCode: string; // e.g. "12340"
  merchantCategoryCode: string; // e.g. "5411" (Grocery stores, supermarkets)
  bankAccounts: BankAccountConfig[];
  eWallets: EWalletConfig[];
}

export const DEFAULT_QRIS_CONFIG: QRISConfig = {
  enabled: true,
  nmid: 'ID1020261108001',
  merchantName: 'UD. MITA KEUNA',
  city: 'JAKARTA',
  postalCode: '10110',
  merchantCategoryCode: '5411',
  bankAccounts: [
    {
      id: 'bank-bca',
      bankName: 'BCA',
      accountNumber: '8820-1492-33',
      accountHolder: 'UD. MITA KEUNA',
      isDefault: true,
    },
    {
      id: 'bank-mandiri',
      bankName: 'Mandiri',
      accountNumber: '137-00-1928374-1',
      accountHolder: 'UD. MITA KEUNA',
      isDefault: false,
    },
  ],
  eWallets: [
    {
      id: 'ewallet-dana',
      walletType: 'DANA',
      phoneNumber: '0812-3456-7890',
      accountHolder: 'UD. MITA KEUNA STORE',
      isDefault: true,
    },
    {
      id: 'ewallet-gopay',
      walletType: 'GOPAY',
      phoneNumber: '0812-3456-7890',
      accountHolder: 'UD. MITA KEUNA',
      isDefault: false,
    },
  ],
};

/**
 * Standard CRC-16/CCITT-FALSE calculation for EMVCo QRIS specification
 * Polynomial: x^16 + x^12 + x^5 + 1 (0x1021), Initial: 0xFFFF
 */
export function calculateCRC16(data: string): string {
  let crc = 0xffff;
  for (let i = 0; i < data.length; i++) {
    crc ^= data.charCodeAt(i) << 8;
    for (let j = 0; j < 8; j++) {
      if ((crc & 0x8000) !== 0) {
        crc = ((crc << 1) ^ 0x1021) & 0xffff;
      } else {
        crc = (crc << 1) & 0xffff;
      }
    }
  }
  let hex = crc.toString(16).toUpperCase();
  while (hex.length < 4) {
    hex = '0' + hex;
  }
  return hex;
}

/**
 * Helper to build EMV TLV (Tag-Length-Value) field
 */
function tlv(tag: string, value: string): string {
  const len = value.length.toString().padStart(2, '0');
  return `${tag}${len}${value}`;
}

export class QRISEngine {
  /**
   * Generates a fully valid, standards-compliant EMVCo QRIS payload
   * Supports dynamic amount (nominal langsung terisi saat pembeli scan di BCA/Mandiri/DANA/dll)
   */
  public static generateQRISPayload(
    config: QRISConfig,
    amount?: number,
    transactionId?: string
  ): string {
    const isDynamic = typeof amount === 'number' && amount > 0;

    // 00: Payload Format Indicator ("01")
    let payload = tlv('00', '01');

    // 01: Point of Initiation Method ("11" = Static, "12" = Dynamic with nominal)
    payload += tlv('01', isDynamic ? '12' : '11');

    // 26: Merchant Account Information - QRIS National System
    const nmid = config.nmid || 'ID1020261108001';
    const sub26_00 = tlv('00', 'ID.LINKAJA.WWW');
    const sub26_01 = tlv('01', nmid);
    const sub26_02 = tlv('02', '01');
    const sub26_03 = tlv('03', 'UMI'); // Usaha Mikro / Retail
    const tag26 = sub26_00 + sub26_01 + sub26_02 + sub26_03;
    payload += tlv('26', tag26);

    // 51: Merchant Account Information (Additional QRIS identifier)
    const sub51_00 = tlv('00', 'IDS.QRIS.WWW');
    const sub51_01 = tlv('01', nmid);
    const tag51 = sub51_00 + sub51_01;
    payload += tlv('51', tag51);

    // 52: Merchant Category Code
    payload += tlv('52', config.merchantCategoryCode || '5411');

    // 53: Transaction Currency (IDR = "360")
    payload += tlv('53', '360');

    // 54: Transaction Amount (Dynamic if provided)
    if (isDynamic) {
      payload += tlv('54', Math.round(amount).toString());
    }

    // 58: Country Code ("ID")
    payload += tlv('58', 'ID');

    // 59: Merchant Name (Max 25 chars)
    const cleanName = (config.merchantName || 'UD. MITA KEUNA').trim().slice(0, 25).toUpperCase();
    payload += tlv('59', cleanName);

    // 60: Merchant City (Max 15 chars)
    const cleanCity = (config.city || 'JAKARTA').trim().slice(0, 15).toUpperCase();
    payload += tlv('60', cleanCity);

    // 61: Postal Code
    payload += tlv('61', (config.postalCode || '10110').trim().slice(0, 10));

    // 62: Additional Data Field (Invoice / Receipt reference)
    if (transactionId) {
      const sub62_01 = tlv('01', transactionId.trim().slice(0, 25));
      payload += tlv('62', sub62_01);
    }

    // 63: CRC16 Checksum Placeholder (Tag 63, Length 04)
    const payloadForCRC = payload + '6304';
    const checksum = calculateCRC16(payloadForCRC);

    return `${payloadForCRC}${checksum}`;
  }

  /**
   * Render QR Code to Data URL image (PNG base64) for display or printing
   */
  public static async generateQRCodeDataURL(
    text: string,
    options?: { width?: number; margin?: number; color?: { dark: string; light: string } }
  ): Promise<string> {
    try {
      return await QRCode.toDataURL(text, {
        width: options?.width || 320,
        margin: options?.margin ?? 2,
        color: {
          dark: options?.color?.dark || '#000000',
          light: options?.color?.light || '#ffffff',
        },
        errorCorrectionLevel: 'M',
      });
    } catch (err) {
      console.error('Error generating QR code data URL:', err);
      // Fallback SVG data URL
      return `data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" width="300" height="300" viewBox="0 0 300 300"><rect width="100%" height="100%" fill="white"/><text x="50%" y="50%" font-size="14" text-anchor="middle" fill="black">QRIS: ${encodeURIComponent(text.slice(0, 20))}</text></svg>`;
    }
  }

  /**
   * Render QR Code directly into HTML Canvas element
   */
  public static async renderToCanvas(canvas: HTMLCanvasElement, text: string): Promise<void> {
    try {
      await QRCode.toCanvas(canvas, text, {
        width: 260,
        margin: 2,
        errorCorrectionLevel: 'M',
        color: {
          dark: '#0f172a',
          light: '#ffffff',
        },
      });
    } catch (err) {
      console.error('Failed to render QR to canvas:', err);
    }
  }

  /**
   * Generate DANA direct transfer format string
   */
  public static getDanaTransferInfo(phone: string, amount?: number): string {
    const cleanPhone = phone.replace(/[^0-9]/g, '');
    return `https://link.dana.id/minta?phone=${cleanPhone}${amount ? `&amount=${amount}` : ''}`;
  }
}
