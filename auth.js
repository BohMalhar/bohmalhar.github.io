export const ACCOUNT_STORAGE = 'bohmalhar.accounts.v2';
export const LEGACY_ACCOUNT_STORAGE = 'bohmalhar.accounts.v1';

const ITERATIONS = 600000;
const hex = bytes => Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('');
const unhex = value => Uint8Array.from(value.match(/../g), pair => parseInt(pair, 16));

export const validLogin = value => typeof value === 'string' && /^[a-z0-9_.-]{3,32}$/.test(value);

const validAccount = account => account && validLogin(account.login)
  && typeof account.salt === 'string' && /^[0-9a-f]{32}$/.test(account.salt)
  && typeof account.verifier === 'string' && /^[0-9a-f]{64}$/.test(account.verifier);

export function emptyAccess() {
  return { accounts: [null, null], remembered: [], shared: [false, false] };
}

export function readAccess(storage = localStorage) {
  try {
    const data = JSON.parse(storage.getItem(ACCOUNT_STORAGE) ?? storage.getItem(LEGACY_ACCOUNT_STORAGE));
    if (!Array.isArray(data?.accounts) || data.accounts.length !== 2
      || !data.accounts.every(account => account === null || validAccount(account))) return null;
    const accounts = data.accounts.map(account => {
      if (!account) return null;
      const { login, salt, verifier } = account;
      return { login, salt, verifier };
    });
    if (!accounts.some(Boolean) || accounts[0]?.login === accounts[1]?.login) return null;
    const remembered = Array.isArray(data.remembered)
      ? [0, 1].filter(index => accounts[index] && data.remembered.includes(index)) : [];
    return { accounts, remembered, shared: [0, 1].map(index => Boolean(accounts[index] && data.shared?.[index] === true)) };
  } catch { /* The browser may restrict local storage. */ }
  return null;
}

async function deriveVerifier(password, salt) {
  const material = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveBits']);
  const key = await crypto.subtle.deriveBits({
    name: 'PBKDF2', hash: 'SHA-256', iterations: ITERATIONS, salt
  }, material, 256);
  return hex(new Uint8Array(key));
}

export async function createAccount(login, password) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  return { login, salt: hex(salt), verifier: await deriveVerifier(password, salt) };
}

export async function checkPassword(account, password) {
  if (!account || password.length > 256 || !globalThis.crypto?.subtle) return false;
  const result = await deriveVerifier(password, unhex(account.salt));
  let difference = 0;
  for (let i = 0; i < result.length; i++) difference |= result.charCodeAt(i) ^ account.verifier.charCodeAt(i);
  return difference === 0;
}

