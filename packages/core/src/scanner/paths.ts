/** Classify a path (relative to the scan root, forward slashes) as test / fixture / example / vendored code. */

const DIR_SEGMENTS = new Set([
  "test", "tests", "__tests__", "__test__", "spec", "specs", "__mocks__", "mocks", "mock",
  "fixture", "fixtures", "__fixtures__", "testdata", "test-data", "test_data",
  "example", "examples", "sample", "samples", "demo", "demos",
  "vendor", "vendors", "third_party", "third-party", "thirdparty",
  "node_modules", "bower_components", "site-packages", "benchmark", "benchmarks", "bench",
  "e2e", "cypress", "playwright",
]);

const FILE_PATTERNS: RegExp[] = [
  /\.(test|spec|e2e|bench)\.[cm]?[jt]sx?$/i,
  /_test\.go$/,
  /(^|\/)test_[^/]*\.py$/,
  /_test\.py$/,
  /(^|\/)conftest\.py$/,
  /Tests?\.(java|kt|cs|swift|scala)$/,
  /_spec\.rb$/,
  /_test\.rb$/,
  /Test\.php$/,
  /_test\.(c|cc|cpp|rs)$/,
  // API example payloads and sample configs: `examples-1.json`, `example.nginx.conf`, `sample_config.yaml`.
  /(^|\/)(?:examples?|samples?)[-_.][^/]*\.(?:json|ya?ml|conf|cfg|ini|toml|env|properties)$/i,
];

export function isTestOrVendor(relPath: string): boolean {
  const parts = relPath.split("/");
  for (let i = 0; i < parts.length - 1; i++) {
    if (DIR_SEGMENTS.has(parts[i]!.toLowerCase())) return true;
  }
  return FILE_PATTERNS.some((re) => re.test(relPath));
}
