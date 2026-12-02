export const ACCOUNT_STORAGE = 'bohmalhar.accounts.v1';

const ITERATIONS = 600000;
const hex = bytes => Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('');
const unhex = value => Uint8Array.from(value.match(/../g), pair => parseInt(pair, 16));

export function validSetup(data) {
  return data?.kind === 'bohmalhar-accounts' && data.version === 1
    && Array.isArray(data.accounts) && data.accounts.length === 2
    && data.accounts.every(account => account && typeof account.name === 'string' && account.name.trim()
      && account.name.length <= 64 && typeof account.login === 'string' && /^[a-z0-9_.-]{3,32}$/.test(account.login)
      && typeof account.salt === 'string' && /^[0-9a-f]{32}$/.test(account.salt)
      && typeof account.verifier === 'string' && /^[0-9a-f]{64}$/.test(account.verifier))
    && data.accounts[0].login !== data.accounts[1].login;
}

export function readAccess() {
  try {
    const data = JSON.parse(localStorage.getItem(ACCOUNT_STORAGE));
    if (validSetup(data) && Array.isArray(data.remembered) && data.remembered.every(index => [0, 1].includes(index))) return data;
  } catch { /* The browser may restrict local storage. */ }
  return null;
}

export async function checkPassword(account, password) {
  if (!account || password.length > 256 || !globalThis.crypto?.subtle) return false;
  const material = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveBits']);
  const key = await crypto.subtle.deriveBits({
    name: 'PBKDF2', hash: 'SHA-256', iterations: ITERATIONS, salt: unhex(account.salt)
  }, material, 256);
  const result = hex(new Uint8Array(key));
  let difference = 0;
  for (let i = 0; i < result.length; i++) difference |= result.charCodeAt(i) ^ account.verifier.charCodeAt(i);
  return difference === 0;
}

