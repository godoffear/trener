const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const app = fs.readFileSync(path.join(root, 'js/app.js'), 'utf8');
const gradle = fs.readFileSync(path.join(root, 'app/android/app/build.gradle'), 'utf8');
const webVersion = app.match(/const APP_VERSION = '([0-9]+)\.([0-9]+)'/);
const androidCode = gradle.match(/\bversionCode\s+(\d+)/);
const androidName = gradle.match(/\bversionName\s+"([^"]+)"/);
assert.ok(webVersion && androidCode && androidName, 'release versions must be explicit');
assert.equal(androidName[1], `${webVersion[1]}.${webVersion[2]}`, 'Android versionName must match web app version');
assert.equal(Number(androidCode[1]), Number(webVersion[1]), 'Android versionCode must advance with each major web release');
console.log(`Android/web release version: ${androidName[1]} (${androidCode[1]}) OK`);
