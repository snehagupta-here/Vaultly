import { describe, expect, it } from 'vitest';
import { generatePassword, getPasswordStrength } from './passwordGenerator';
describe('password generator',()=>{
  it('respects length and selected sets',()=>{const value=generatePassword({length:32,lowercase:true,uppercase:true,numbers:true,symbols:true});expect(value).toHaveLength(32);expect(/[a-z]/.test(value)).toBe(true);expect(/[A-Z]/.test(value)).toBe(true);expect(/[0-9]/.test(value)).toBe(true);});
  it('scores long mixed passwords higher',()=>{expect(getPasswordStrength('correct horse').score).toBeLessThan(getPasswordStrength('Z9!very-long-password-value').score);});
});
