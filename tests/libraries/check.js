// Checks that tests/libraries/package.json lists the same library versions
// that index.html loads. Run: node tests/libraries/check.js
const fs = require('fs');
const path = require('path');

// CDN folder name -> npm package name, where they differ.
const NPM_NAMES = { 'Chart.js': 'chart.js', 'pdf.js': 'pdfjs-dist', 'firebasejs': 'firebase' };

const PATTERNS = [
  /https:\/\/cdnjs\.cloudflare\.com\/ajax\/libs\/([^\/"'\s]+)\/([^\/"'\s]+)\//g,
  /https:\/\/www\.gstatic\.com\/(firebasejs)\/([^\/"'\s]+)\//g,
  /https:\/\/cdn\.jsdelivr\.net\/npm\/((?:@[^\/"'\s]+\/)?[^@\/"'\s]+)@([^\/"'\s]+)/g
];
const SCRIPT_URL = /https:\/\/[^"'\s<>]+\.js(?=["'\s?])/g;

function findLibraries(html) {
  const found = [];
  PATTERNS.forEach(function (re) {
    for (const m of html.matchAll(re)) {
      found.push({ name: NPM_NAMES[m[1]] || m[1], version: m[2], url: m[0] });
    }
  });
  return found;
}

function compare(html, listed) {
  const problems = [];
  const found = findLibraries(html);
  found.forEach(function (lib) {
    if (!listed[lib.name]) problems.push(lib.name + ' ' + lib.version + ' is loaded but not listed');
    else if (listed[lib.name] !== lib.version) {
      problems.push(lib.name + ': index.html loads ' + lib.version + ', list says ' + listed[lib.name]);
    }
  });
  Object.keys(listed).forEach(function (name) {
    if (!found.some(function (lib) { return lib.name === name; })) problems.push(name + ' is listed but not loaded');
  });
  (html.match(SCRIPT_URL) || []).forEach(function (url) {
    if (!found.some(function (lib) { return url.indexOf(lib.url) === 0; })) {
      problems.push('script from an address this check does not know: ' + url);
    }
  });
  return Array.from(new Set(problems));
}

module.exports = { compare: compare };

if (require.main === module) {
  const html = fs.readFileSync(path.join(__dirname, '../../index.html'), 'utf8');
  const listed = JSON.parse(fs.readFileSync(path.join(__dirname, 'package.json'), 'utf8')).dependencies;
  const problems = compare(html, listed);
  if (problems.length) {
    console.error('Library list does not match index.html:\n- ' + problems.join('\n- '));
    process.exit(1);
  }
  console.log('Library list matches index.html (' + Object.keys(listed).length + ' libraries).');
}
