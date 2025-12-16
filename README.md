# WebAuthn PRF Encryption SDK & Browser Extension

A TypeScript SDK and Chrome extension for client-side encryption using WebAuthn's PRF (Pseudo-Random Function) extension. This enables hardware-backed encryption where your security key (or platform authenticator) is used to derive encryption keys.

> ⚠️ **Important Warning**: If you delete a passkey, you will **permanently lose access** to all PRF-protected data! There is no way to recover the data without the original passkey.

Based on the excellent article: [Encrypting Data in the Browser Using WebAuthn](https://blog.millerti.me/2023/01/22/encrypting-data-in-the-browser-using-webauthn/)

## Features

- 🔐 **Hardware-backed encryption** - Uses WebAuthn security keys or platform authenticators
- 🌐 **Browser-only** - No server required, everything runs client-side
- 🔑 **PRF Extension** - Leverages the WebAuthn PRF extension for key derivation
- 🛡️ **AES-256-GCM** - Industry standard encryption algorithm
- 📦 **TypeScript SDK** - Fully typed, easy to integrate
- 🧩 **Browser Extension** - Demo extension to test the functionality

## Project Structure

```
webauthn/
├── sdk/                    # TypeScript SDK
│   ├── src/
│   │   └── index.ts       # Main SDK source
│   ├── package.json
│   └── tsconfig.json
├── extension/              # Chrome Extension
│   ├── manifest.json
│   ├── popup.html
│   ├── popup.js
│   ├── styles.css
│   ├── lib/
│   │   └── webauthn-prf-sdk.js
│   └── icons/
├── scripts/
│   └── generate-icons.js
├── package.json
└── README.md
```

## Requirements

- **Browser**: Chrome 111+ with PRF support enabled, or Chrome Canary
- **Authenticator**: A FIDO2 security key with `hmac-secret` support (most keys from 2018+)
- **Node.js**: 18+ for building the SDK

### Enabling PRF in Chrome

If PRF is not working in stable Chrome, try:

1. Navigate to `chrome://flags/#enable-experimental-web-platform-features`
2. Enable the flag
3. Restart Chrome

## Installation

### Quick Start

```bash
# Clone the repository
cd webauthn

# Install dependencies
npm run install:all

# Build everything
npm run build
```

### SDK Only

```bash
cd sdk
npm install
npm run build
```

## Usage

### SDK Usage

```typescript
import {
  WebAuthnPRFClient,
  serializeEncryptedData,
  deserializeEncryptedData,
} from "webauthn-prf-sdk";

// Initialize the client
const client = new WebAuthnPRFClient({
  rpId: "your-domain.com",
  rpName: "Your App Name",
  userVerification: "required",
});

// Register a new credential with PRF support
const credential = await client.register({
  userId: crypto.getRandomValues(new Uint8Array(16)).buffer,
  userName: "user@example.com",
  displayName: "User Name",
});

if (!credential.prfEnabled) {
  console.warn("Authenticator does not support PRF");
}

// Encrypt data
const encrypted = await client.encrypt(credential, "Secret message!");

// Serialize for storage/transfer
const serialized = serializeEncryptedData(encrypted);

// Later: deserialize and decrypt
const encryptedData = deserializeEncryptedData(serialized);
const decrypted = await client.decrypt(credential, encryptedData);

console.log(decrypted); // 'Secret message!'
```

### Browser Extension

1. Build the project:

   ```bash
   npm run build
   ```

2. Load the extension in Chrome:

   - Navigate to `chrome://extensions/`
   - Enable "Developer mode"
   - Click "Load unpacked"
   - Select the `extension/` folder

3. Click the extension icon to open the popup

4. Register a passkey, then use it to encrypt/decrypt messages

## API Reference

### `WebAuthnPRFClient`

#### Constructor

```typescript
new WebAuthnPRFClient(config: WebAuthnPRFConfig)
```

| Property           | Type                                         | Description                                           |
| ------------------ | -------------------------------------------- | ----------------------------------------------------- |
| `rpId`             | `string`                                     | The Relying Party ID (your domain)                    |
| `rpName`           | `string`                                     | Display name for your application                     |
| `userVerification` | `'required' \| 'preferred' \| 'discouraged'` | User verification requirement (default: `'required'`) |

#### Methods

##### `register(options: RegistrationOptions): Promise<PRFCredential>`

Registers a new WebAuthn credential with PRF support.

##### `encrypt(credential: PRFCredential, data: string | ArrayBuffer): Promise<EncryptedData>`

Encrypts data using the specified credential. Requires user interaction (tap security key).

##### `decrypt(credential: PRFCredential, encryptedData: EncryptedData, asString?: boolean): Promise<string | ArrayBuffer>`

Decrypts data using the specified credential. Requires user interaction (tap security key).

### Helper Functions

- `serializeEncryptedData(data: EncryptedData): string` - Serialize encrypted data to JSON
- `deserializeEncryptedData(serialized: string): EncryptedData` - Deserialize encrypted data
- `serializeCredential(credential: PRFCredential): string` - Serialize credential for storage
- `deserializeCredential(serialized: string): PRFCredential` - Deserialize credential

## How It Works

1. **Registration**: A WebAuthn credential is created with the `prf` extension, which tells the authenticator to enable HMAC-secret support.

2. **Encryption**:

   - A random 32-byte salt is generated
   - The salt is passed to the authenticator via the PRF extension during authentication
   - The authenticator returns HMAC output (PRF result)
   - HKDF is used to derive an AES-256-GCM key from the PRF output
   - Data is encrypted with a random nonce

3. **Decryption**:
   - The same salt is passed to the authenticator
   - The same PRF output is returned (deterministic)
   - The same encryption key is derived
   - Data is decrypted using the stored nonce

## Technical Flow Diagrams

### High-Level Architecture

```mermaid
flowchart TB
    subgraph Browser["🌐 Browser"]
        subgraph Extension["Chrome Extension"]
            UI["Popup UI"]
            SDK["WebAuthn PRF SDK"]
            Storage["chrome.storage.local"]
        end
        WebAuthn["WebAuthn API"]
        WebCrypto["Web Crypto API"]
    end

    subgraph Authenticator["🔐 Security Key / Platform Authenticator"]
        CredStore["Credential Storage"]
        HMAC["HMAC-Secret Engine"]
        UV["User Verification (PIN/Biometric)"]
    end

    UI --> SDK
    SDK --> WebAuthn
    SDK --> WebCrypto
    SDK --> Storage
    WebAuthn <--> Authenticator

    style Authenticator fill:#1a1a2e,stroke:#00d4aa,color:#fff
    style Browser fill:#16161f,stroke:#555,color:#fff
    style Extension fill:#0a0a0f,stroke:#00d4aa,color:#fff
```

### Registration Flow

```mermaid
sequenceDiagram
    autonumber
    participant U as 👤 User
    participant B as 🌐 Browser/SDK
    participant W as WebAuthn API
    participant A as 🔐 Authenticator

    U->>B: Click "Register Passkey"
    B->>B: Generate random challenge (32 bytes)
    B->>B: Generate PRF salt (32 bytes)

    B->>W: navigator.credentials.create({<br/>publicKey: {<br/>  challenge,<br/>  rp: { id, name },<br/>  user: { id, name },<br/>  extensions: { prf: { eval: { first: salt } } }<br/>}})

    W->>A: Create credential request
    A->>U: Request user verification (PIN/Touch)
    U->>A: Provide PIN / Touch sensor

    A->>A: Generate key pair (P-256/Ed25519)
    A->>A: Store credential with hmac-secret
    A->>A: Generate CredRandomWithUV (32 bytes)<br/>for HMAC-secret operations

    A-->>W: Return attestation + extensions
    W-->>B: PublicKeyCredential {<br/>  rawId: credentialId,<br/>  response: attestation,<br/>  getClientExtensionResults(): { prf: { enabled: true } }<br/>}

    B->>B: Store credential info locally
    B-->>U: ✅ Registration complete<br/>PRF enabled: true/false
```

### Encryption Flow

```mermaid
sequenceDiagram
    autonumber
    participant U as 👤 User
    participant B as 🌐 Browser/SDK
    participant W as WebAuthn API
    participant A as 🔐 Authenticator
    participant C as 🔒 Web Crypto API

    U->>B: Enter plaintext + Click "Encrypt"

    Note over B: Step 1: Generate Salt
    B->>B: salt = crypto.getRandomValues(32 bytes)

    Note over B,A: Step 2: Get PRF Output from Authenticator
    B->>W: navigator.credentials.get({<br/>  publicKey: {<br/>    challenge: random,<br/>    allowCredentials: [credentialId],<br/>    extensions: { prf: { eval: { first: salt } } }<br/>  }})

    W->>A: Authentication request with PRF
    A->>U: Request user verification
    U->>A: Touch security key / Enter PIN

    A->>A: Retrieve CredRandomWithUV for credential
    A->>A: prfOutput = HMAC-SHA256(<br/>  key: CredRandomWithUV,<br/>  data: salt || rpIdHash<br/>)

    A-->>W: Assertion + PRF result
    W-->>B: { prf: { results: { first: prfOutput (32 bytes) } } }

    Note over B,C: Step 3: Derive Encryption Key (HKDF)
    B->>C: importKey("raw", prfOutput, "HKDF")
    C-->>B: keyDerivationKey

    B->>C: deriveKey({<br/>  name: "HKDF",<br/>  hash: "SHA-256",<br/>  info: "webauthn-prf-encryption-key",<br/>  salt: empty<br/>}, keyDerivationKey, { name: "AES-GCM", length: 256 })
    C-->>B: encryptionKey (AES-256-GCM)

    Note over B,C: Step 4: Encrypt Data
    B->>B: nonce = crypto.getRandomValues(12 bytes)
    B->>C: encrypt({ name: "AES-GCM", iv: nonce }, encryptionKey, plaintext)
    C-->>B: ciphertext

    B->>B: Store { ciphertext, nonce, salt }
    B-->>U: ✅ Encryption complete
```

### Decryption Flow

```mermaid
sequenceDiagram
    autonumber
    participant U as 👤 User
    participant B as 🌐 Browser/SDK
    participant W as WebAuthn API
    participant A as 🔐 Authenticator
    participant C as 🔒 Web Crypto API

    U->>B: Select encrypted message + Click "Decrypt"
    B->>B: Parse { ciphertext, nonce, salt }

    Note over B,A: Step 1: Get SAME PRF Output (using stored salt)
    B->>W: navigator.credentials.get({<br/>  extensions: { prf: { eval: { first: salt } } }<br/>})

    W->>A: Authentication request with PRF
    A->>U: Request user verification
    U->>A: Touch security key / Enter PIN

    A->>A: HMAC-SHA256(CredRandomWithUV, salt || rpIdHash)
    Note over A: Same salt → Same PRF output

    A-->>W: Assertion + PRF result
    W-->>B: { prf: { results: { first: prfOutput } } }

    Note over B,C: Step 2: Derive SAME Encryption Key
    B->>C: importKey + deriveKey (HKDF)
    Note over C: Same prfOutput → Same key
    C-->>B: encryptionKey (identical to encryption)

    Note over B,C: Step 3: Decrypt Data
    B->>C: decrypt({ name: "AES-GCM", iv: nonce }, encryptionKey, ciphertext)
    C-->>B: plaintext

    B-->>U: ✅ "Your secret message"
```

### Key Derivation Detail

```mermaid
flowchart LR
    subgraph Authenticator["🔐 Authenticator (Hardware)"]
        CR["CredRandomWithUV<br/>(Secret, never leaves device)"]
    end

    subgraph Inputs["Inputs"]
        S["Salt<br/>(Random 32 bytes)"]
        RP["rpIdHash<br/>(SHA-256 of origin)"]
    end

    subgraph HMAC["HMAC-SHA256"]
        H["HMAC(key=CredRandom,<br/>data=salt||rpIdHash)"]
    end

    subgraph HKDF["HKDF-SHA256"]
        IKM["Input Key Material<br/>(PRF Output)"]
        INFO["Info: 'webauthn-prf-encryption-key'"]
        DK["Derived Key"]
    end

    subgraph AES["AES-256-GCM"]
        KEY["Encryption Key<br/>(256 bits)"]
        NONCE["Nonce<br/>(96 bits, random)"]
        ENC["Encrypt/Decrypt"]
    end

    CR --> H
    S --> H
    RP --> H
    H --> IKM
    IKM --> DK
    INFO --> DK
    DK --> KEY
    KEY --> ENC
    NONCE --> ENC

    style CR fill:#00d4aa,stroke:#fff,color:#000
    style KEY fill:#00d4aa,stroke:#fff,color:#000
```

### Data Storage Structure

```mermaid
erDiagram
    CHROME_STORAGE {
        string prfCredential "Serialized PRFCredential"
        string lastEncrypted "Most recent encrypted data"
    }

    PRF_CREDENTIAL {
        ArrayBuffer credentialId "WebAuthn credential ID"
        string[] transports "usb, nfc, ble, internal"
        boolean prfEnabled "true if PRF supported"
    }

    ENCRYPTED_MESSAGE {
        string key "encrypted_{timestamp}"
        string encrypted "JSON serialized EncryptedData"
        string timestamp "ISO 8601 datetime"
    }

    ENCRYPTED_DATA {
        ArrayBuffer ciphertext "AES-GCM encrypted bytes"
        Uint8Array nonce "12 bytes, unique per encryption"
        Uint8Array salt "32 bytes, for PRF derivation"
    }

    CHROME_STORAGE ||--|| PRF_CREDENTIAL : contains
    CHROME_STORAGE ||--o{ ENCRYPTED_MESSAGE : stores
    ENCRYPTED_MESSAGE ||--|| ENCRYPTED_DATA : wraps
```

### Security Model

```mermaid
flowchart TB
    subgraph Threats["🚨 Threat Vectors"]
        XSS["XSS Attack"]
        MITM["Man-in-the-Middle"]
        PHISH["Phishing"]
        THEFT["Key Theft"]
        BRUTE["Brute Force"]
    end

    subgraph Protections["🛡️ Protections"]
        ORIGIN["Origin Binding<br/>(Credential bound to domain)"]
        UV["User Verification<br/>(PIN/Biometric required)"]
        HW["Hardware Security<br/>(Secret never leaves device)"]
        AESGCM["AES-256-GCM<br/>(Authenticated encryption)"]
        NONCE["Unique Nonce<br/>(Prevents replay)"]
    end

    XSS -.->|"❌ Can't extract CredRandom"| HW
    MITM -.->|"❌ Origin-bound credential"| ORIGIN
    PHISH -.->|"❌ Wrong origin = wrong key"| ORIGIN
    THEFT -.->|"❌ Requires physical access + PIN"| UV
    BRUTE -.->|"❌ 256-bit key space"| AESGCM

    subgraph Remaining_Risk["⚠️ Remaining Risks"]
        DELETE["Passkey Deletion<br/>= Permanent Data Loss"]
        MALWARE["Local Malware<br/>(Can intercept PRF output)"]
    end

    style Threats fill:#ff4466,stroke:#fff,color:#fff
    style Protections fill:#00d4aa,stroke:#fff,color:#000
    style Remaining_Risk fill:#ffaa00,stroke:#fff,color:#000
```

## Security Considerations

- **PRF output is deterministic**: The same credential + salt always produces the same key
- **Origin-bound**: The credential and PRF secrets are bound to your origin
- **User verification**: Always require user verification (PIN/biometric) for sensitive operations
- **Nonce uniqueness**: Each encryption uses a unique nonce
- **No key export**: Encryption keys are non-exportable
- **CSP**: Implement strict Content Security Policy to prevent XSS attacks that could steal PRF output

## Browser Support

| Browser       | Support                      |
| ------------- | ---------------------------- |
| Chrome 111+   | ✅ Supported (may need flag) |
| Chrome Canary | ✅ Supported                 |
| Edge 111+     | ✅ Supported                 |
| Safari        | ❌ Not yet supported         |
| Firefox       | ❌ Not yet supported         |

## Authenticator Support

Most FIDO2 security keys manufactured after 2018 support the `hmac-secret` extension:

- ✅ YubiKey 5 series
- ✅ YubiKey Security Key series
- ✅ SoloKeys
- ✅ Feitian keys
- ✅ Google Titan Security Keys (newer models)
- ⚠️ Platform authenticators (Windows Hello, Touch ID) - support varies

## License

MIT

## Credits

- [Matt Miller's Blog Post](https://blog.millerti.me/2023/01/22/encrypting-data-in-the-browser-using-webauthn/) - Original concept and implementation guide
- [WebAuthn Level 3 Draft Spec](https://w3c.github.io/webauthn/) - PRF extension specification
- [CTAP 2.1 Spec](https://fidoalliance.org/specs/fido-v2.1-ps-20210615/fido-client-to-authenticator-protocol-v2.1-ps-20210615.html) - `hmac-secret` extension
