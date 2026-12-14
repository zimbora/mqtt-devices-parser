const parser = require('../../src/aux/parser');

describe('aux parser', () => {
  it('builds nested objects and ignores empty path segments', () => {
    expect(parser.pathIntoObject('/a//b/c/', 'value')).toEqual({
      a: { b: { c: 'value' } }
    });
  });

  it('returns an empty object for an empty path', () => {
    expect(parser.pathIntoObject('', 'value')).toEqual({});
  });

  it('extracts words around slashes', () => {
    expect(parser.getFirstWord('project/device/status')).toBe('project');
    expect(parser.getFirstWord('status')).toBe('status');
    expect(parser.getTopicAfterSlash('project/device/status')).toBe('device/status');
    expect(parser.getTopicAfterSlash('status')).toBe('');
    expect(parser.getWordAfterLastSlash('project/device/status')).toBe('status');
    expect(parser.getWordAfterLastSlash('status')).toBe('status');
    expect(parser.getWordBeforeLastSlash('project/device/status')).toBe('project/device');
    expect(parser.getWordBeforeLastSlash('status')).toBe('status');
  });
});
