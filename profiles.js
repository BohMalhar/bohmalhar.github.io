export const PERSONS = {
  su: { name: 'Su', portrait: './avatar-suelen.png' },
  gui: { name: 'Guilherme', portrait: './avatar-guilherme.png' }
};

const legacyIdentifiers = new Map([
  ['f2047cce8b94296694f72b170efe4eee1b8e7304b64ffc94519cb92a6ad2c5d5', 'gui'],
  ['7ad1c75970b7ce3c44a2d3e6e7dce4e7202411de0ef6fa03e3ac283c630dd950', 'su']
]);

export function profileCode(input) {
  const code = String(input ?? '').trim().toLowerCase();
  return Object.hasOwn(PERSONS, code) ? code : null;
}

function codeFromName(name) {
  const first = name.trim().split(/\s+/, 1)[0].toLowerCase();
  if (first === 'suelen') return 'su';
  if (first === 'guilherme') return 'gui';
  return profileCode(first);
}

export async function codeFromLegacyLogin(login) {
  if (!login) return null;
  const code = codeFromName(login);
  if (code || !globalThis.crypto?.subtle) return code;
  const input = new TextEncoder().encode('bohmalhar:avatar:' + login.trim().toLowerCase());
  const digest = await crypto.subtle.digest('SHA-256', input);
  const hex = Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('');
  return legacyIdentifiers.get(hex) || null;
}

export function inferProfileCodes(profiles, known = []) {
  const [first, second] = profiles.map((person, index) => known[index] || codeFromName(person.name));
  const forward = Number(first === 'su') + Number(second === 'gui');
  const reversed = Number(first === 'gui') + Number(second === 'su');
  return reversed > forward ? ['gui', 'su'] : ['su', 'gui'];
}

export async function migrateProfileAccess(profiles, storage = localStorage) {
  let old;
  try {
    old = JSON.parse(storage.getItem('bohmalhar.accounts.v2') ?? storage.getItem('bohmalhar.accounts.v1'));
  } catch { /* Start with the available profile names. */ }
  const legacyLogins = [0, 1].map(index => {
    const login = old?.accounts?.[index]?.login;
    return typeof login === 'string' ? login : null;
  });
  const known = await Promise.all(legacyLogins.map(login => codeFromLegacyLogin(login).catch(() => null)));
  return {
    codes: inferProfileCodes(profiles, known),
    remembered: [0, 1].filter(index => legacyLogins[index] && Array.isArray(old.remembered) && old.remembered.includes(index)),
    shared: [0, 1].map(index => Boolean(legacyLogins[index] && old.shared?.[index] === true)),
    legacyLogins
  };
}

export function validProfileAccess(access) {
  return access && Array.isArray(access.codes) && access.codes.length === 2
    && access.codes.includes('su') && access.codes.includes('gui')
    && Array.isArray(access.remembered) && access.remembered.every(index => index === 0 || index === 1)
    && Array.isArray(access.shared) && access.shared.length === 2 && access.shared.every(value => typeof value === 'boolean')
    && Array.isArray(access.legacyLogins) && access.legacyLogins.length === 2
    && access.legacyLogins.every(value => value === null || typeof value === 'string');
}
