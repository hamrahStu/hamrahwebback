import { folderLabel, isOwnPath } from './files.js';

const S = '95940c5a-1a31-4332-ab5f-3aabc35ec69d';
const A = '29f2f1fc-86d7-4b70-a7e0-8557c48709f5';

describe('folderLabel', () => {
  it('makes a safe latin label', () => {
    expect(folderLabel('Shiva Sadeghi')).toBe('shiva-sadeghi');
    expect(folderLabel('  José  O\'Neil-Smith!! ')).toBe('jose-o-neil-smith');
    expect(folderLabel('a'.repeat(80)).length).toBe(30);
  });
  it('gives an empty label for names without latin letters', () => {
    expect(folderLabel('شیوا صادقی')).toBe('');
    expect(folderLabel('')).toBe('');
  });
});

describe('isOwnPath', () => {
  it('accepts the old and the readable folder shapes', () => {
    expect(isOwnPath(`${S}/${A}/passport-x.pdf`, S, A)).toBe(true);
    expect(isOwnPath(`shiva-sadeghi__${S}/${A}/passport-x.pdf`, S, A)).toBe(true);
  });
  it('refuses another student, another application or tricks', () => {
    const other = 'c6ac717c-d6a6-4d55-99db-5b2b35ec69d0';
    expect(isOwnPath(`${other}/${A}/x.pdf`, S, A)).toBe(false);
    expect(isOwnPath(`${S}/${other}/x.pdf`, S, A)).toBe(false);
    expect(isOwnPath(`bob__${other}/${A}/x.pdf`, S, A)).toBe(false);
    expect(isOwnPath(`x__${S}/${other}/x.pdf`, S, A)).toBe(false);
    expect(isOwnPath(`../bob__${S}/${A}/x.pdf`, S, A)).toBe(false);
    expect(isOwnPath(`bob__${S}/${A}/sub/x.pdf`, S, A)).toBe(false);
    expect(isOwnPath(`BOB__${S}/${A}/x.pdf`, S, A)).toBe(false);
    expect(isOwnPath(`bob__${S}/${A}/`, S, A)).toBe(false);
  });
});
