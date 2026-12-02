import { isProbeRequest } from '../../utils/sentry';

describe('isProbeRequest', () => {
  it('ignores the Kubernetes health probe path', () => {
    expect(isProbeRequest('/health')).toBe(true);
  });

  it('ignores the health path with a query string or sub-path', () => {
    expect(isProbeRequest('/health?verbose=1')).toBe(true);
    expect(isProbeRequest('/health/ready')).toBe(true);
  });

  it('ignores the Prometheus scrape path', () => {
    expect(isProbeRequest('/metrics')).toBe(true);
  });

  it('keeps real application requests', () => {
    expect(isProbeRequest('/graphql')).toBe(false);
    expect(isProbeRequest('/')).toBe(false);
  });

  it('does not match paths that merely start with the same letters', () => {
    expect(isProbeRequest('/healthcare')).toBe(false);
    expect(isProbeRequest('/metricsdata')).toBe(false);
  });

  it('treats a missing path as a real request', () => {
    expect(isProbeRequest(undefined)).toBe(false);
  });
});
