import { API_BASE_URL } from '../src/lib/api/client';
import { imgSource } from '../src/lib/images';

describe('imgSource', () => {
  it('returns undefined for empty, null, or undefined values', () => {
    expect(imgSource()).toBeUndefined();
    expect(imgSource(null)).toBeUndefined();
    expect(imgSource('')).toBeUndefined();
    expect(imgSource('   ')).toBeUndefined();
  });

  it('keeps absolute http and https URLs unchanged', () => {
    expect(imgSource('https://example.com/poster.jpg')).toEqual({
      uri: 'https://example.com/poster.jpg',
    });
    expect(imgSource('http://example.com/poster.jpg')).toEqual({
      uri: 'http://example.com/poster.jpg',
    });
  });

  it('prepends API_BASE_URL to root-relative paths', () => {
    expect(imgSource('/uploads/events/abc.jpg')).toEqual({
      uri: `${API_BASE_URL}/uploads/events/abc.jpg`,
    });
  });
});
