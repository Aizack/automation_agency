import crypto from 'crypto';
import { pool } from '../database/postgres';
import { decryptToken, encryptToken } from './cryptoService';
import { fetchWithTimeout } from '../utils/withTimeout';

const PLATFORM_KEY_ID = 'meta_flows_rsa_v1';

export class FlowDecryptionError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'FlowDecryptionError';
  }
}

export interface FlowKeyPair {
  publicKeyPem: string;
  privateKeyPem: string;
  publicKeySha256: string;
}

let cachedKeyPair: FlowKeyPair | null = null;
let flowCryptoTablesReady = false;

async function ensureFlowCryptoTables(): Promise<void> {
  if (flowCryptoTablesReady) return;
  await pool.query(`
    CREATE TABLE IF NOT EXISTS wa_flow_keypairs (
      key_id VARCHAR(80) PRIMARY KEY,
      public_pem TEXT NOT NULL,
      private_pem_enc TEXT NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
  `);
  await pool.query(`
    CREATE TABLE IF NOT EXISTS wa_flow_phone_keys (
      phone_number_id VARCHAR(80) PRIMARY KEY,
      public_key_sha256 VARCHAR(128) NOT NULL,
      registered_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
  `);
  flowCryptoTablesReady = true;
}

function sha256Hex(value: string): string {
  return crypto.createHash('sha256').update(value, 'utf8').digest('hex');
}

/**
 * Obtiene (o genera y persiste cifrado) el par RSA-2048 oficial de la plataforma para WhatsApp Flows.
 */
export async function ensurePlatformFlowKeyPair(): Promise<FlowKeyPair> {
  if (cachedKeyPair) return cachedKeyPair;

  const envPriv = process.env.WA_FLOW_PRIVATE_KEY_PEM?.replace(/\\n/g, '\n').trim();
  const envPub = process.env.WA_FLOW_PUBLIC_KEY_PEM?.replace(/\\n/g, '\n').trim();
  if (envPriv && envPub) {
    cachedKeyPair = {
      publicKeyPem: envPub,
      privateKeyPem: envPriv,
      publicKeySha256: sha256Hex(envPub),
    };
    return cachedKeyPair;
  }

  await ensureFlowCryptoTables();
  const existing = await pool.query(
    `SELECT public_pem, private_pem_enc FROM wa_flow_keypairs WHERE key_id = $1 LIMIT 1`,
    [PLATFORM_KEY_ID]
  );

  if (existing.rows.length > 0) {
    const publicKeyPem = String(existing.rows[0].public_pem);
    const privateKeyPem = decryptToken(String(existing.rows[0].private_pem_enc));
    cachedKeyPair = {
      publicKeyPem,
      privateKeyPem,
      publicKeySha256: sha256Hex(publicKeyPem),
    };
    return cachedKeyPair;
  }

  const { publicKey, privateKey } = crypto.generateKeyPairSync('rsa', {
    modulusLength: 2048,
    publicKeyEncoding: { type: 'spki', format: 'pem' },
    privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
  });

  const publicKeyPem = publicKey.trim();
  const privateKeyPem = privateKey.trim();
  const privateEnc = encryptToken(privateKeyPem);

  await pool.query(
    `INSERT INTO wa_flow_keypairs (key_id, public_pem, private_pem_enc)
     VALUES ($1, $2, $3)
     ON CONFLICT (key_id) DO NOTHING`,
    [PLATFORM_KEY_ID, publicKeyPem, privateEnc]
  );

  // Releer para evitar carrera en arranque concurrente
  const finalRow = await pool.query(
    `SELECT public_pem, private_pem_enc FROM wa_flow_keypairs WHERE key_id = $1 LIMIT 1`,
    [PLATFORM_KEY_ID]
  );
  const pub = String(finalRow.rows[0]?.public_pem || publicKeyPem);
  const priv = finalRow.rows[0]?.private_pem_enc
    ? decryptToken(String(finalRow.rows[0].private_pem_enc))
    : privateKeyPem;

  cachedKeyPair = {
    publicKeyPem: pub,
    privateKeyPem: priv,
    publicKeySha256: sha256Hex(pub),
  };
  return cachedKeyPair;
}

/**
 * Registra la llave pública RSA-2048 en Meta Cloud API para ese Phone Number ID (`whatsapp_business_encryption`).
 */
export async function ensurePhoneFlowEncryptionKeyRegistered(
  phoneNumberId: string,
  accessToken: string,
  force: boolean = false
): Promise<boolean> {
  if (!phoneNumberId || !accessToken) return false;
  try {
    const keyPair = await ensurePlatformFlowKeyPair();
    await ensureFlowCryptoTables();

    if (!force) {
      const regRes = await pool.query(
        `SELECT public_key_sha256 FROM wa_flow_phone_keys WHERE phone_number_id = $1 LIMIT 1`,
        [phoneNumberId]
      );
      if (regRes.rows[0]?.public_key_sha256 === keyPair.publicKeySha256) {
        return true;
      }
    }

    const params = new URLSearchParams();
    params.set('business_public_key', keyPair.publicKeyPem);

    const res = await fetchWithTimeout(
      `https://graph.facebook.com/v20.0/${phoneNumberId}/whatsapp_business_encryption`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/x-www-form-urlencoded',
        },
        body: params.toString(),
      },
      10000
    );

    const resJson: any = await res.json().catch(() => ({}));
    if (!res.ok || resJson?.success === false) {
      console.warn(
        `[WA Flow Crypto] Error registrando llave pública en Meta (${phoneNumberId}):`,
        resJson?.error?.message || resJson
      );
      return false;
    }

    await pool.query(
      `INSERT INTO wa_flow_phone_keys (phone_number_id, public_key_sha256, registered_at)
       VALUES ($1, $2, NOW())
       ON CONFLICT (phone_number_id) DO UPDATE
       SET public_key_sha256 = EXCLUDED.public_key_sha256,
           registered_at = NOW()`,
      [phoneNumberId, keyPair.publicKeySha256]
    );
    console.log(`[WA Flow Crypto] 🔐 Llave pública RSA registrada en Meta para PhoneID ${phoneNumberId}.`);
    return true;
  } catch (err: any) {
    console.warn('[WA Flow Crypto] Excepción registrando llave pública en Meta:', err?.message);
    return false;
  }
}

/**
 * Verifica la firma `x-hub-signature-256` emitida por Meta sobre el cuerpo raw JSON.
 */
export function verifyMetaFlowSignature(
  rawBody: Buffer | undefined,
  signatureHeader: string | undefined,
  appSecret: string | undefined = process.env.META_APP_SECRET
): boolean {
  if (!appSecret) return true; // Si no hay META_APP_SECRET configurado en entorno local
  if (!rawBody || !signatureHeader) return false;
  const sigStr = String(signatureHeader).trim();
  if (!sigStr.startsWith('sha256=')) return false;

  const receivedHex = sigStr.slice('sha256='.length);
  const expectedHex = crypto.createHmac('sha256', appSecret).update(rawBody).digest('hex');

  const recBuf = Buffer.from(receivedHex, 'utf8');
  const expBuf = Buffer.from(expectedHex, 'utf8');
  if (recBuf.length !== expBuf.length) return false;
  return crypto.timingSafeEqual(recBuf, expBuf);
}

export interface DecryptedFlowEnvelope {
  decryptedBody: Record<string, any>;
  aesKeyBuffer: Buffer;
  initialVectorBuffer: Buffer;
}

/**
 * Descifra el sobre RSA-OAEP + AES-128-GCM enviado por WhatsApp Flows Data Channel.
 */
export function decryptWhatsAppFlowRequest(
  requestBody: {
    encrypted_aes_key?: string;
    encrypted_flow_data?: string;
    initial_vector?: string;
  },
  privateKeyPem: string
): DecryptedFlowEnvelope {
  const { encrypted_aes_key, encrypted_flow_data, initial_vector } = requestBody || {};
  if (!encrypted_aes_key || !encrypted_flow_data || !initial_vector) {
    throw new FlowDecryptionError('Faltan campos cifrados obligatorios de WhatsApp Flow.');
  }

  try {
    const aesKeyBuffer = crypto.privateDecrypt(
      {
        key: crypto.createPrivateKey(privateKeyPem),
        padding: crypto.constants.RSA_PKCS1_OAEP_PADDING,
        oaepHash: 'sha256',
      },
      Buffer.from(encrypted_aes_key, 'base64')
    );

    const flowDataBuffer = Buffer.from(encrypted_flow_data, 'base64');
    const initialVectorBuffer = Buffer.from(initial_vector, 'base64');

    const TAG_LENGTH = 16;
    if (flowDataBuffer.length <= TAG_LENGTH) {
      throw new FlowDecryptionError('Payload cifrado de Flow demasiado corto.');
    }
    const encryptedFlowDataBody = flowDataBuffer.subarray(0, -TAG_LENGTH);
    const encryptedFlowDataTag = flowDataBuffer.subarray(-TAG_LENGTH);

    const decipher = crypto.createDecipheriv('aes-128-gcm', aesKeyBuffer, initialVectorBuffer);
    decipher.setAuthTag(encryptedFlowDataTag);

    const decryptedJSONString = Buffer.concat([
      decipher.update(encryptedFlowDataBody),
      decipher.final(),
    ]).toString('utf8');

    return {
      decryptedBody: JSON.parse(decryptedJSONString),
      aesKeyBuffer,
      initialVectorBuffer,
    };
  } catch (err: any) {
    if (err instanceof FlowDecryptionError) throw err;
    throw new FlowDecryptionError(err?.message || 'Error descifrando payload de WhatsApp Flow.');
  }
}

/**
 * Cifra la respuesta JSON usando la llave AES de sesión y el IV invertido bit a bit (~byte), formato oficial Meta.
 */
export function encryptWhatsAppFlowResponse(
  responseData: Record<string, any>,
  aesKeyBuffer: Buffer,
  initialVectorBuffer: Buffer
): string {
  const flippedIv = Buffer.from(initialVectorBuffer.map((byte) => ~byte & 0xff));
  const cipher = crypto.createCipheriv('aes-128-gcm', aesKeyBuffer, flippedIv);
  const encryptedBody = Buffer.concat([
    cipher.update(Buffer.from(JSON.stringify(responseData), 'utf8')),
    cipher.final(),
  ]);
  const authTag = cipher.getAuthTag();
  return Buffer.concat([encryptedBody, authTag]).toString('base64');
}
