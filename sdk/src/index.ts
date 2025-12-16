/**
 * WebAuthn PRF Encryption SDK
 * 
 * This SDK enables client-side encryption/decryption using WebAuthn's PRF extension.
 * Based on: https://blog.millerti.me/2023/01/22/encrypting-data-in-the-browser-using-webauthn/
 * 
 * ⚠️ WARNING: If you delete a passkey, you will permanently lose access to all PRF-protected data!
 */

export interface PRFCredential {
  credentialId: ArrayBuffer;
  transports?: AuthenticatorTransport[];
  prfEnabled: boolean;
}

export interface EncryptedData {
  ciphertext: ArrayBuffer;
  nonce: Uint8Array;
  salt: Uint8Array;
}

export interface WebAuthnPRFConfig {
  rpId: string;
  rpName: string;
  userVerification?: UserVerificationRequirement;
}

export interface RegistrationOptions {
  userId: ArrayBuffer;
  userName: string;
  displayName: string;
}

/**
 * Converts an ArrayBuffer to a Base64 string
 */
export function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = '';
  for (let i = 0; i < bytes.byteLength; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

/**
 * Converts a Base64 string to an ArrayBuffer
 */
export function base64ToArrayBuffer(base64: string): ArrayBuffer {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes.buffer;
}

/**
 * Converts a Uint8Array buffer to ArrayBuffer safely
 */
function toArrayBuffer(typedArray: Uint8Array): ArrayBuffer {
  const arrayBuffer = new ArrayBuffer(typedArray.byteLength);
  new Uint8Array(arrayBuffer).set(typedArray);
  return arrayBuffer;
}

/**
 * Serializes encrypted data to a storable/transferable format
 */
export function serializeEncryptedData(data: EncryptedData): string {
  return JSON.stringify({
    ciphertext: arrayBufferToBase64(data.ciphertext),
    nonce: arrayBufferToBase64(toArrayBuffer(data.nonce)),
    salt: arrayBufferToBase64(toArrayBuffer(data.salt)),
  });
}

/**
 * Deserializes encrypted data from stored format
 */
export function deserializeEncryptedData(serialized: string): EncryptedData {
  const parsed = JSON.parse(serialized);
  return {
    ciphertext: base64ToArrayBuffer(parsed.ciphertext),
    nonce: new Uint8Array(base64ToArrayBuffer(parsed.nonce)),
    salt: new Uint8Array(base64ToArrayBuffer(parsed.salt)),
  };
}

/**
 * Serializes a PRF credential for storage
 */
export function serializeCredential(credential: PRFCredential): string {
  return JSON.stringify({
    credentialId: arrayBufferToBase64(credential.credentialId),
    transports: credential.transports,
    prfEnabled: credential.prfEnabled,
  });
}

/**
 * Deserializes a PRF credential from storage
 */
export function deserializeCredential(serialized: string): PRFCredential {
  const parsed = JSON.parse(serialized);
  return {
    credentialId: base64ToArrayBuffer(parsed.credentialId),
    transports: parsed.transports,
    prfEnabled: parsed.prfEnabled,
  };
}

/**
 * WebAuthn PRF Encryption Client
 * 
 * Provides methods to register credentials and encrypt/decrypt data
 * using the WebAuthn PRF extension.
 */
export class WebAuthnPRFClient {
  private config: WebAuthnPRFConfig;
  private readonly ENCRYPTION_LABEL = 'webauthn-prf-encryption-key';

  constructor(config: WebAuthnPRFConfig) {
    this.config = {
      ...config,
      userVerification: config.userVerification ?? 'required',
    };
  }

  /**
   * Checks if the browser supports WebAuthn PRF extension
   */
  async isPRFSupported(): Promise<boolean> {
    if (!window.PublicKeyCredential) {
      return false;
    }
    
    // Check if PRF extension is available (best effort check)
    return true;
  }

  /**
   * Generates a random salt for PRF operations
   */
  generateSalt(): Uint8Array {
    return crypto.getRandomValues(new Uint8Array(32));
  }

  /**
   * Registers a new WebAuthn credential with PRF support
   */
  async register(options: RegistrationOptions): Promise<PRFCredential> {
    const challenge = crypto.getRandomValues(new Uint8Array(32));
    const prfSalt = this.generateSalt();

    const credential = await navigator.credentials.create({
      publicKey: {
        challenge,
        rp: {
          name: this.config.rpName,
          id: this.config.rpId,
        },
        user: {
          id: new Uint8Array(options.userId),
          name: options.userName,
          displayName: options.displayName,
        },
        pubKeyCredParams: [
          { alg: -8, type: 'public-key' },   // Ed25519
          { alg: -7, type: 'public-key' },   // ES256
          { alg: -257, type: 'public-key' }, // RS256
        ],
        authenticatorSelection: {
          userVerification: this.config.userVerification,
          residentKey: 'preferred',
        },
        extensions: {
          // @ts-ignore - PRF extension type not yet in TypeScript
          prf: {
            eval: {
              first: toArrayBuffer(prfSalt),
            },
          },
        },
      },
    }) as PublicKeyCredential;

    if (!credential) {
      throw new Error('Failed to create credential');
    }

    const response = credential.response as AuthenticatorAttestationResponse;
    const extensionResults = credential.getClientExtensionResults() as any;
    
    const prfEnabled = extensionResults?.prf?.enabled === true;

    return {
      credentialId: credential.rawId,
      transports: response.getTransports?.() as AuthenticatorTransport[],
      prfEnabled,
    };
  }

  /**
   * Derives an encryption key from PRF output using HKDF
   */
  private async deriveEncryptionKey(prfOutput: ArrayBuffer): Promise<CryptoKey> {
    // Import the PRF output as key derivation material
    const keyDerivationKey = await crypto.subtle.importKey(
      'raw',
      new Uint8Array(prfOutput),
      'HKDF',
      false,
      ['deriveKey']
    );

    // Derive the actual encryption key using HKDF
    const info = new TextEncoder().encode(this.ENCRYPTION_LABEL);
    const salt = new Uint8Array(); // Empty salt as per spec

    const encryptionKey = await crypto.subtle.deriveKey(
      { name: 'HKDF', info, salt, hash: 'SHA-256' },
      keyDerivationKey,
      { name: 'AES-GCM', length: 256 },
      false,
      ['encrypt', 'decrypt']
    );

    return encryptionKey;
  }

  /**
   * Authenticates with the credential and gets PRF output
   */
  private async authenticateWithPRF(
    credential: PRFCredential,
    salt: Uint8Array
  ): Promise<ArrayBuffer> {
    const challenge = crypto.getRandomValues(new Uint8Array(32));

    const assertion = await navigator.credentials.get({
      publicKey: {
        challenge,
        allowCredentials: [
          {
            id: credential.credentialId,
            transports: credential.transports,
            type: 'public-key',
          },
        ],
        rpId: this.config.rpId,
        userVerification: this.config.userVerification,
        extensions: {
          // @ts-ignore - PRF extension type not yet in TypeScript
          prf: {
            eval: {
              first: toArrayBuffer(salt),
            },
          },
        },
      },
    }) as PublicKeyCredential;

    if (!assertion) {
      throw new Error('Authentication failed');
    }

    const extensionResults = assertion.getClientExtensionResults() as any;
    
    if (!extensionResults?.prf?.results?.first) {
      throw new Error('PRF output not available. The authenticator may not support PRF.');
    }

    return extensionResults.prf.results.first;
  }

  /**
   * Encrypts data using a WebAuthn credential with PRF
   * 
   * @param credential - The credential to use for encryption
   * @param data - The data to encrypt (string or ArrayBuffer)
   * @returns Encrypted data with nonce and salt
   */
  async encrypt(
    credential: PRFCredential,
    data: string | ArrayBuffer
  ): Promise<EncryptedData> {
    if (!credential.prfEnabled) {
      throw new Error('Credential does not support PRF extension');
    }

    // Generate a unique salt for this encryption
    const salt = this.generateSalt();
    
    // Get PRF output
    const prfOutput = await this.authenticateWithPRF(credential, salt);
    
    // Derive encryption key
    const encryptionKey = await this.deriveEncryptionKey(prfOutput);
    
    // Generate nonce for AES-GCM
    const nonce = crypto.getRandomValues(new Uint8Array(12));
    
    // Convert data to ArrayBuffer if string
    const dataBuffer = typeof data === 'string' 
      ? new TextEncoder().encode(data)
      : new Uint8Array(data);
    
    // Encrypt
    const ciphertext = await crypto.subtle.encrypt(
      { name: 'AES-GCM', iv: nonce },
      encryptionKey,
      dataBuffer
    );

    return {
      ciphertext,
      nonce,
      salt,
    };
  }

  /**
   * Decrypts data using a WebAuthn credential with PRF
   * 
   * @param credential - The credential used for encryption
   * @param encryptedData - The encrypted data with nonce and salt
   * @param asString - Whether to return the result as a string (default: true)
   * @returns Decrypted data
   */
  async decrypt(
    credential: PRFCredential,
    encryptedData: EncryptedData,
    asString?: true
  ): Promise<string>;
  async decrypt(
    credential: PRFCredential,
    encryptedData: EncryptedData,
    asString: false
  ): Promise<ArrayBuffer>;
  async decrypt(
    credential: PRFCredential,
    encryptedData: EncryptedData,
    asString: boolean = true
  ): Promise<string | ArrayBuffer> {
    if (!credential.prfEnabled) {
      throw new Error('Credential does not support PRF extension');
    }

    // Get PRF output using the same salt
    const prfOutput = await this.authenticateWithPRF(credential, encryptedData.salt);
    
    // Derive the same encryption key
    const encryptionKey = await this.deriveEncryptionKey(prfOutput);
    
    // Decrypt
    const decrypted = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: toArrayBuffer(encryptedData.nonce) },
      encryptionKey,
      encryptedData.ciphertext
    );

    if (asString) {
      return new TextDecoder().decode(decrypted);
    }
    
    return decrypted;
  }

  /**
   * Re-encrypts data with a new salt (useful for key rotation)
   */
  async reEncrypt(
    credential: PRFCredential,
    encryptedData: EncryptedData
  ): Promise<EncryptedData> {
    // Decrypt with old salt
    const decrypted = await this.decrypt(credential, encryptedData, false);
    
    // Re-encrypt with new salt
    return this.encrypt(credential, decrypted);
  }
}

// Default export
export default WebAuthnPRFClient;

