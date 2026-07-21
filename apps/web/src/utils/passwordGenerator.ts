export type PasswordGeneratorOptions = {
  length: number;
  lowercase: boolean;
  uppercase: boolean;
  numbers: boolean;
  symbols: boolean;
};

const CHARACTER_SETS = {
  lowercase: 'abcdefghijklmnopqrstuvwxyz',
  uppercase: 'ABCDEFGHIJKLMNOPQRSTUVWXYZ',
  numbers: '0123456789',
  symbols: '!@#$%^&*()-_=+[]{};:,.?',
} as const;

function secureRandomIndex(max: number): number {
  if (!Number.isInteger(max) || max <= 0 || max > 256) {
    throw new Error('Invalid random range');
  }
  const rejectionLimit = Math.floor(256 / max) * max;
  const bytes = new Uint8Array(1);
  do {
    crypto.getRandomValues(bytes);
  } while (bytes[0] >= rejectionLimit);
  return bytes[0] % max;
}

function randomCharacter(characters: string): string {
  return characters[secureRandomIndex(characters.length)];
}

function secureShuffle(values: string[]): string[] {
  const result = [...values];
  for (let index = result.length - 1; index > 0; index -= 1) {
    const swapIndex = secureRandomIndex(index + 1);
    [result[index], result[swapIndex]] = [result[swapIndex], result[index]];
  }
  return result;
}

export function generatePassword(options: PasswordGeneratorOptions): string {
  const enabledSets = (Object.keys(CHARACTER_SETS) as Array<keyof typeof CHARACTER_SETS>)
    .filter((key) => options[key]);

  if (enabledSets.length === 0) {
    throw new Error('Select at least one character type');
  }

  const length = Math.max(enabledSets.length, Math.min(64, options.length));
  const combinedCharacters = enabledSets.map((key) => CHARACTER_SETS[key]).join('');
  const password = enabledSets.map((key) => randomCharacter(CHARACTER_SETS[key]));

  while (password.length < length) {
    password.push(randomCharacter(combinedCharacters));
  }
  return secureShuffle(password).join('');
}

export function getPasswordStrength(password: string): {
  score: number;
  label: 'Empty' | 'Weak' | 'Fair' | 'Strong' | 'Excellent';
} {
  if (!password) return { score: 0, label: 'Empty' };

  let score = 0;
  if (password.length >= 12) score += 1;
  if (password.length >= 16) score += 1;
  if (/[a-z]/.test(password) && /[A-Z]/.test(password)) score += 1;
  if (/\d/.test(password)) score += 1;
  if (/[^A-Za-z0-9]/.test(password)) score += 1;

  if (score <= 1) return { score, label: 'Weak' };
  if (score === 2) return { score, label: 'Fair' };
  if (score <= 4) return { score, label: 'Strong' };
  return { score, label: 'Excellent' };
}
