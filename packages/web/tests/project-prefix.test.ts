import { describe, expect, it } from 'vitest';
import { parseProjectPrefix } from '../src/app/projectPrefix';

const PROJECTS = [
  { id: 'acc', name: 'Accenture', matchKeywords: ['Accenture', 'SLB'], isSystem: false, status: 'active' },
  { id: 'acc-sub', name: 'Accenture Ops', matchKeywords: [], isSystem: false, status: 'active' },
  { id: 'other', name: 'Other', matchKeywords: [], isSystem: true, status: 'active' },
  { id: 'old', name: 'Legacy', matchKeywords: [], isSystem: false, status: 'archived' },
];

describe('parseProjectPrefix', () => {
  it('assigns the project and strips the prefix for common separators', () => {
    for (const input of [
      'Accenture - Strategic Sourcing',
      'accenture – Strategic Sourcing',
      'Accenture — Strategic Sourcing',
      'Accenture: Strategic Sourcing',
      'Accenture | Strategic Sourcing',
      'Accenture / Strategic Sourcing',
      '  Accenture -   Strategic Sourcing  ',
    ]) {
      expect(parseProjectPrefix(input, PROJECTS)).toEqual({
        projectId: 'acc',
        title: 'Strategic Sourcing',
      });
    }
  });

  it('matches project keywords and prefers the longest prefix', () => {
    expect(parseProjectPrefix('SLB - Weekly sync', PROJECTS)).toEqual({
      projectId: 'acc',
      title: 'Weekly sync',
    });
    expect(parseProjectPrefix('Accenture Ops - Invoice run', PROJECTS)).toEqual({
      projectId: 'acc-sub',
      title: 'Invoice run',
    });
  });

  it('leaves titles alone without a separator, without a remainder, or for system and archived projects', () => {
    expect(parseProjectPrefix('Accenture call prep', PROJECTS)).toBeNull();
    expect(parseProjectPrefix('Accenture-Strategic', PROJECTS)).toBeNull();
    expect(parseProjectPrefix('Accenture -', PROJECTS)).toBeNull();
    expect(parseProjectPrefix('Other - Admin', PROJECTS)).toBeNull();
    expect(parseProjectPrefix('Legacy - Cleanup', PROJECTS)).toBeNull();
    expect(parseProjectPrefix('Strategic Sourcing - Bugfixes', PROJECTS)).toBeNull();
  });
});
