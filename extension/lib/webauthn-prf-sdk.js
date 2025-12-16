"use strict";
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};
var __copyProps = (to, from, except, desc) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key) && key !== except)
        __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
  }
  return to;
};
var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);

// src/index.ts
var index_exports = {};
__export(index_exports, {
  WebAuthnPRFClient: () => WebAuthnPRFClient,
  arrayBufferToBase64: () => arrayBufferToBase64,
  base64ToArrayBuffer: () => base64ToArrayBuffer,
  default: () => index_default,
  deserializeCredential: () => deserializeCredential,
  deserializeEncryptedData: () => deserializeEncryptedData,
  serializeCredential: () => serializeCredential,
  serializeEncryptedData: () => serializeEncryptedData
});
module.exports = __toCommonJS(index_exports);
function arrayBufferToBase64(buffer) {
  const bytes = new Uint8Array(buffer);
  let binary = "";
  for (let i = 0; i < bytes.byteLength; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}
function base64ToArrayBuffer(base64) {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes.buffer;
}
function toArrayBuffer(typedArray) {
  const arrayBuffer = new ArrayBuffer(typedArray.byteLength);
  new Uint8Array(arrayBuffer).set(typedArray);
  return arrayBuffer;
}
function serializeEncryptedData(data) {
  return JSON.stringify({
    ciphertext: arrayBufferToBase64(data.ciphertext),
    nonce: arrayBufferToBase64(toArrayBuffer(data.nonce)),
    salt: arrayBufferToBase64(toArrayBuffer(data.salt))
  });
}
function deserializeEncryptedData(serialized) {
  const parsed = JSON.parse(serialized);
  return {
    ciphertext: base64ToArrayBuffer(parsed.ciphertext),
    nonce: new Uint8Array(base64ToArrayBuffer(parsed.nonce)),
    salt: new Uint8Array(base64ToArrayBuffer(parsed.salt))
  };
}
function serializeCredential(credential) {
  return JSON.stringify({
    credentialId: arrayBufferToBase64(credential.credentialId),
    transports: credential.transports,
    prfEnabled: credential.prfEnabled
  });
}
function deserializeCredential(serialized) {
  const parsed = JSON.parse(serialized);
  return {
    credentialId: base64ToArrayBuffer(parsed.credentialId),
    transports: parsed.transports,
    prfEnabled: parsed.prfEnabled
  };
}
var WebAuthnPRFClient = class {
  constructor(config) {
    this.ENCRYPTION_LABEL = "webauthn-prf-encryption-key";
    this.config = {
      ...config,
      userVerification: config.userVerification ?? "required"
    };
  }
  /**
   * Checks if the browser supports WebAuthn PRF extension
   */
  async isPRFSupported() {
    if (!window.PublicKeyCredential) {
      return false;
    }
    return true;
  }
  /**
   * Generates a random salt for PRF operations
   */
  generateSalt() {
    return crypto.getRandomValues(new Uint8Array(32));
  }
  /**
   * Registers a new WebAuthn credential with PRF support
   */
  async register(options) {
    const challenge = crypto.getRandomValues(new Uint8Array(32));
    const prfSalt = this.generateSalt();
    const credential = await navigator.credentials.create({
      publicKey: {
        challenge,
        rp: {
          name: this.config.rpName,
          id: this.config.rpId
        },
        user: {
          id: new Uint8Array(options.userId),
          name: options.userName,
          displayName: options.displayName
        },
        pubKeyCredParams: [
          { alg: -8, type: "public-key" },
          // Ed25519
          { alg: -7, type: "public-key" },
          // ES256
          { alg: -257, type: "public-key" }
          // RS256
        ],
        authenticatorSelection: {
          userVerification: this.config.userVerification,
          residentKey: "preferred"
        },
        extensions: {
          // @ts-ignore - PRF extension type not yet in TypeScript
          prf: {
            eval: {
              first: toArrayBuffer(prfSalt)
            }
          }
        }
      }
    });
    if (!credential) {
      throw new Error("Failed to create credential");
    }
    const response = credential.response;
    const extensionResults = credential.getClientExtensionResults();
    const prfEnabled = extensionResults?.prf?.enabled === true;
    return {
      credentialId: credential.rawId,
      transports: response.getTransports?.(),
      prfEnabled
    };
  }
  /**
   * Derives an encryption key from PRF output using HKDF
   */
  async deriveEncryptionKey(prfOutput) {
    const keyDerivationKey = await crypto.subtle.importKey(
      "raw",
      new Uint8Array(prfOutput),
      "HKDF",
      false,
      ["deriveKey"]
    );
    const info = new TextEncoder().encode(this.ENCRYPTION_LABEL);
    const salt = new Uint8Array();
    const encryptionKey = await crypto.subtle.deriveKey(
      { name: "HKDF", info, salt, hash: "SHA-256" },
      keyDerivationKey,
      { name: "AES-GCM", length: 256 },
      false,
      ["encrypt", "decrypt"]
    );
    return encryptionKey;
  }
  /**
   * Authenticates with the credential and gets PRF output
   */
  async authenticateWithPRF(credential, salt) {
    const challenge = crypto.getRandomValues(new Uint8Array(32));
    const assertion = await navigator.credentials.get({
      publicKey: {
        challenge,
        allowCredentials: [
          {
            id: credential.credentialId,
            transports: credential.transports,
            type: "public-key"
          }
        ],
        rpId: this.config.rpId,
        userVerification: this.config.userVerification,
        extensions: {
          // @ts-ignore - PRF extension type not yet in TypeScript
          prf: {
            eval: {
              first: toArrayBuffer(salt)
            }
          }
        }
      }
    });
    if (!assertion) {
      throw new Error("Authentication failed");
    }
    const extensionResults = assertion.getClientExtensionResults();
    if (!extensionResults?.prf?.results?.first) {
      throw new Error("PRF output not available. The authenticator may not support PRF.");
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
  async encrypt(credential, data) {
    if (!credential.prfEnabled) {
      throw new Error("Credential does not support PRF extension");
    }
    const salt = this.generateSalt();
    const prfOutput = await this.authenticateWithPRF(credential, salt);
    const encryptionKey = await this.deriveEncryptionKey(prfOutput);
    const nonce = crypto.getRandomValues(new Uint8Array(12));
    const dataBuffer = typeof data === "string" ? new TextEncoder().encode(data) : new Uint8Array(data);
    const ciphertext = await crypto.subtle.encrypt(
      { name: "AES-GCM", iv: nonce },
      encryptionKey,
      dataBuffer
    );
    return {
      ciphertext,
      nonce,
      salt
    };
  }
  async decrypt(credential, encryptedData, asString = true) {
    if (!credential.prfEnabled) {
      throw new Error("Credential does not support PRF extension");
    }
    const prfOutput = await this.authenticateWithPRF(credential, encryptedData.salt);
    const encryptionKey = await this.deriveEncryptionKey(prfOutput);
    const decrypted = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv: toArrayBuffer(encryptedData.nonce) },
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
  async reEncrypt(credential, encryptedData) {
    const decrypted = await this.decrypt(credential, encryptedData, false);
    return this.encrypt(credential, decrypted);
  }
};
var index_default = WebAuthnPRFClient;
// Annotate the CommonJS export names for ESM import in node:
0 && (module.exports = {
  WebAuthnPRFClient,
  arrayBufferToBase64,
  base64ToArrayBuffer,
  deserializeCredential,
  deserializeEncryptedData,
  serializeCredential,
  serializeEncryptedData
});
