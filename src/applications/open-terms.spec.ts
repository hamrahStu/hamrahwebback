import { ApplicationsService } from './applications.service.js';

describe('ApplicationsService.openTerms', () => {
  it('returns only terms whose availability is "Available"', () => {
    const program = {
      pricing: [
        { academicTerm: '2026 Full Semester', availability: 'Closed' },
        { academicTerm: '2027 Spring', availability: 'Available' },
        { academicTerm: '2027 Fall', availability: 'Quota Full' },
      ],
    };
    expect(ApplicationsService.openTerms(program)).toEqual(['2027 Spring']);
  });
  it('copes with missing pricing', () => {
    expect(ApplicationsService.openTerms({ pricing: null })).toEqual([]);
    expect(ApplicationsService.openTerms({})).toEqual([]);
  });
});
