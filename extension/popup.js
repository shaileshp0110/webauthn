/**
 * WebAuthn PRF Encryption Extension - Popup Script
 */

// Initialize the SDK client
// Note: In a real extension, you'd use the current origin as rpId
// For demo purposes, we use localhost
const client = new WebAuthnPRFSDK.WebAuthnPRFClient({
  rpId: window.location.hostname || 'localhost',
  rpName: 'WebAuthn PRF Demo',
  userVerification: 'required',
});

// State
let currentCredential = null;

// DOM Elements
const statusBar = document.getElementById('statusBar');
const statusText = document.getElementById('statusText');
const tabs = document.querySelectorAll('.tab');
const panels = document.querySelectorAll('.panel');

// Register elements
const userNameInput = document.getElementById('userName');
const registerBtn = document.getElementById('registerBtn');
const credentialInfo = document.getElementById('credentialInfo');
const credentialIdEl = document.getElementById('credentialId');
const prfStatusEl = document.getElementById('prfStatus');

// Encrypt elements
const plaintextInput = document.getElementById('plaintext');
const encryptBtn = document.getElementById('encryptBtn');
const encryptResult = document.getElementById('encryptResult');
const encryptedOutput = document.getElementById('encryptedOutput');
const copyEncryptedBtn = document.getElementById('copyEncrypted');

// Decrypt elements
const ciphertextInput = document.getElementById('ciphertext');
const decryptBtn = document.getElementById('decryptBtn');
const decryptResult = document.getElementById('decryptResult');
const decryptedOutput = document.getElementById('decryptedOutput');
const messagesList = document.getElementById('messagesList');
const refreshStoredBtn = document.getElementById('refreshStoredBtn');

// Helper Functions
function setStatus(message, type = 'normal') {
  statusText.textContent = message;
  statusBar.className = 'status-bar';
  if (type === 'error') statusBar.classList.add('error');
  if (type === 'warning') statusBar.classList.add('warning');
}

function setLoading(button, loading) {
  if (loading) {
    button.classList.add('loading');
    button.disabled = true;
  } else {
    button.classList.remove('loading');
    button.disabled = false;
  }
}

function updateButtonStates() {
  const hasCredential = currentCredential !== null;
  encryptBtn.disabled = !hasCredential || !plaintextInput.value.trim();
  decryptBtn.disabled = !hasCredential || !ciphertextInput.value.trim();
}

function truncateString(str, maxLen = 20) {
  if (str.length <= maxLen) return str;
  return str.substring(0, maxLen) + '...';
}

// Tab Navigation
tabs.forEach(tab => {
  tab.addEventListener('click', () => {
    const targetTab = tab.dataset.tab;
    
    tabs.forEach(t => t.classList.remove('active'));
    tab.classList.add('active');
    
    panels.forEach(panel => {
      panel.classList.remove('active');
      if (panel.id === `${targetTab}Panel`) {
        panel.classList.add('active');
      }
    });
  });
});

// Load saved credential from storage
async function loadSavedCredential() {
  try {
    const result = await chrome.storage.local.get(['prfCredential']);
    if (result.prfCredential) {
      currentCredential = WebAuthnPRFSDK.deserializeCredential(result.prfCredential);
      showCredentialInfo(currentCredential);
      setStatus('Passkey loaded from storage', 'normal');
    }
  } catch (error) {
    console.log('No saved credential found');
  }
}

// Save credential to storage
async function saveCredential(credential) {
  try {
    const serialized = WebAuthnPRFSDK.serializeCredential(credential);
    await chrome.storage.local.set({ prfCredential: serialized });
  } catch (error) {
    console.error('Failed to save credential:', error);
  }
}

// Show credential info
function showCredentialInfo(credential) {
  credentialInfo.style.display = 'block';
  credentialIdEl.textContent = truncateString(
    WebAuthnPRFSDK.arrayBufferToBase64(credential.credentialId),
    40
  );
  
  if (credential.prfEnabled) {
    prfStatusEl.textContent = 'Enabled';
    prfStatusEl.className = 'badge success';
  } else {
    prfStatusEl.textContent = 'Not Supported';
    prfStatusEl.className = 'badge warning';
  }
  
  updateButtonStates();
}

// Register Passkey
registerBtn.addEventListener('click', async () => {
  const userName = userNameInput.value.trim() || 'demo-user';
  
  setLoading(registerBtn, true);
  setStatus('Waiting for authenticator...', 'normal');
  
  try {
    // Generate a random user ID
    const userId = crypto.getRandomValues(new Uint8Array(16));
    
    const credential = await client.register({
      userId: userId.buffer,
      userName: userName,
      displayName: userName,
    });
    
    currentCredential = credential;
    await saveCredential(credential);
    showCredentialInfo(credential);
    
    if (credential.prfEnabled) {
      setStatus('Passkey registered with PRF support!', 'normal');
    } else {
      setStatus('Passkey registered (PRF not supported)', 'warning');
    }
  } catch (error) {
    console.error('Registration error:', error);
    setStatus(`Error: ${error.message}`, 'error');
  } finally {
    setLoading(registerBtn, false);
  }
});

// Encrypt
encryptBtn.addEventListener('click', async () => {
  if (!currentCredential || !currentCredential.prfEnabled) {
    setStatus('No PRF-enabled passkey available', 'error');
    return;
  }
  
  const plaintext = plaintextInput.value.trim();
  if (!plaintext) {
    setStatus('Please enter a message to encrypt', 'warning');
    return;
  }
  
  setLoading(encryptBtn, true);
  setStatus('Tap your security key to encrypt...', 'normal');
  
  try {
    const encryptedData = await client.encrypt(currentCredential, plaintext);
    const serialized = WebAuthnPRFSDK.serializeEncryptedData(encryptedData);
    
    encryptedOutput.textContent = serialized;
    encryptResult.style.display = 'block';
    
    // Store encrypted message in chrome.storage.local for inspection
    const timestamp = new Date().toISOString();
    const storageKey = `encrypted_${Date.now()}`;
    try {
      await chrome.storage.local.set({ 
        [storageKey]: {
          encrypted: serialized,
          timestamp: timestamp
        },
        lastEncrypted: serialized 
      });
      console.log('✅ Encrypted data stored with key:', storageKey);
      // Verify it was stored
      chrome.storage.local.get(null, (data) => {
        console.log('📦 All stored data:', data);
      });
    } catch (storageError) {
      console.error('❌ Storage error:', storageError);
    }
    
    setStatus('Message encrypted successfully!', 'normal');
  } catch (error) {
    console.error('Encryption error:', error);
    setStatus(`Encryption failed: ${error.message}`, 'error');
  } finally {
    setLoading(encryptBtn, false);
  }
});

// Copy encrypted data
copyEncryptedBtn.addEventListener('click', async () => {
  const text = encryptedOutput.textContent;
  try {
    await navigator.clipboard.writeText(text);
    copyEncryptedBtn.innerHTML = `
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
        <polyline points="20 6 9 17 4 12"/>
      </svg>
    `;
    setTimeout(() => {
      copyEncryptedBtn.innerHTML = `
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
          <rect x="9" y="9" width="13" height="13" rx="2" ry="2"/>
          <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>
        </svg>
      `;
    }, 2000);
  } catch (error) {
    setStatus('Failed to copy to clipboard', 'error');
  }
});

// Decrypt
decryptBtn.addEventListener('click', async () => {
  if (!currentCredential || !currentCredential.prfEnabled) {
    setStatus('No PRF-enabled passkey available', 'error');
    return;
  }
  
  const ciphertext = ciphertextInput.value.trim();
  if (!ciphertext) {
    setStatus('Please enter encrypted data', 'warning');
    return;
  }
  
  setLoading(decryptBtn, true);
  setStatus('Tap your security key to decrypt...', 'normal');
  
  try {
    const encryptedData = WebAuthnPRFSDK.deserializeEncryptedData(ciphertext);
    const decrypted = await client.decrypt(currentCredential, encryptedData);
    
    decryptedOutput.textContent = decrypted;
    decryptResult.style.display = 'block';
    
    setStatus('Message decrypted successfully!', 'normal');
  } catch (error) {
    console.error('Decryption error:', error);
    setStatus(`Decryption failed: ${error.message}`, 'error');
  } finally {
    setLoading(decryptBtn, false);
  }
});

// Input event listeners
plaintextInput.addEventListener('input', updateButtonStates);
ciphertextInput.addEventListener('input', updateButtonStates);

// Load stored encrypted messages
async function loadStoredMessages() {
  try {
    const data = await chrome.storage.local.get(null);
    const messages = [];
    
    // Find all encrypted messages (keys starting with 'encrypted_')
    for (const [key, value] of Object.entries(data)) {
      if (key.startsWith('encrypted_') && value.encrypted) {
        messages.push({
          key,
          encrypted: value.encrypted,
          timestamp: value.timestamp || 'Unknown time'
        });
      }
    }
    
    // Sort by timestamp (newest first)
    messages.sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp));
    
    renderMessages(messages);
  } catch (error) {
    console.error('Failed to load stored messages:', error);
  }
}

// Render messages list
function renderMessages(messages) {
  if (messages.length === 0) {
    messagesList.innerHTML = '<div class="empty-state">No encrypted messages stored</div>';
    return;
  }
  
  messagesList.innerHTML = messages.map(msg => {
    const time = new Date(msg.timestamp).toLocaleString();
    const preview = msg.encrypted.substring(0, 50) + '...';
    
    return `
      <div class="message-item" data-key="${msg.key}">
        <div class="message-info">
          <div class="message-time">${time}</div>
          <div class="message-preview">${preview}</div>
        </div>
        <button class="decrypt-item-btn" data-encrypted='${msg.encrypted.replace(/'/g, "&#39;")}'>
          Decrypt
        </button>
        <button class="delete-item-btn" data-key="${msg.key}" title="Delete">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <path d="M3 6h18M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/>
          </svg>
        </button>
      </div>
    `;
  }).join('');
  
  // Add event listeners to decrypt buttons
  messagesList.querySelectorAll('.decrypt-item-btn').forEach(btn => {
    btn.addEventListener('click', async (e) => {
      const encrypted = e.target.dataset.encrypted;
      await decryptMessage(encrypted, e.target);
    });
  });
  
  // Add event listeners to delete buttons
  messagesList.querySelectorAll('.delete-item-btn').forEach(btn => {
    btn.addEventListener('click', async (e) => {
      const key = e.target.closest('.delete-item-btn').dataset.key;
      await deleteMessage(key);
    });
  });
}

// Decrypt a specific message
async function decryptMessage(encryptedJson, buttonEl) {
  if (!currentCredential || !currentCredential.prfEnabled) {
    setStatus('No PRF-enabled passkey available', 'error');
    return;
  }
  
  const originalText = buttonEl.textContent;
  buttonEl.textContent = 'Decrypting...';
  buttonEl.disabled = true;
  setStatus('Tap your security key to decrypt...', 'normal');
  
  try {
    const encryptedData = WebAuthnPRFSDK.deserializeEncryptedData(encryptedJson);
    const decrypted = await client.decrypt(currentCredential, encryptedData);
    
    decryptedOutput.textContent = decrypted;
    decryptResult.style.display = 'block';
    
    // Scroll to result
    decryptResult.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    
    setStatus('Message decrypted successfully!', 'normal');
  } catch (error) {
    console.error('Decryption error:', error);
    setStatus(`Decryption failed: ${error.message}`, 'error');
  } finally {
    buttonEl.textContent = originalText;
    buttonEl.disabled = false;
  }
}

// Delete a stored message
async function deleteMessage(key) {
  try {
    await chrome.storage.local.remove(key);
    loadStoredMessages();
    setStatus('Message deleted', 'normal');
  } catch (error) {
    console.error('Delete error:', error);
    setStatus('Failed to delete message', 'error');
  }
}

// Refresh button
refreshStoredBtn.addEventListener('click', () => {
  loadStoredMessages();
  setStatus('Messages refreshed', 'normal');
});

// Initialize
document.addEventListener('DOMContentLoaded', () => {
  loadSavedCredential();
  loadStoredMessages();
  updateButtonStates();
});

