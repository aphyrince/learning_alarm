const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const root = path.join(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');
const quoted = (text) => [...text.matchAll(/["']([a-z]+)["']/g)].map((match) => match[1]);
const listIn = (file, pattern) => quoted(read(file).match(pattern)[1]);

const types = listIn('modules/alarm-module/src/index.ts', /nativeSoundTypes = \[([^\]]+)\]/);
const android = 'modules/alarm-module/android/src/main/java/expo/modules/alarm';

test('every platform supports the same alarm sounds', () => {
    assert.deepEqual(listIn('modules/alarm-module/ios/AlarmTone.swift', /static let types = \[([^\]]+)\]/), types);
    assert.deepEqual(
        [
            ...listIn(`${android}/AlarmSound.kt`, /val types = setOf\(([^)]+)\)/),
            ...listIn(`${android}/SynthTone.kt`, /val types = setOf\(([^)]+)\)/),
        ],
        types,
    );
});

test('every alarm sound has a distinct name in every language', () => {
    for (const locale of ['ko', 'en', 'ja']) {
        const source = read(`src/lib/i18n/locales/${locale}.ts`);
        const names = types.map((type) => source.match(new RegExp(`'sound\\.${type}': '([^']+)'`))?.[1]);
        assert.ok(names.every(Boolean), `${locale} is missing a sound name`);
        assert.equal(new Set(names).size, types.length);
    }
});
