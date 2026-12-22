// 앱이 직접 쓰는 오픈소스의 라이선스를 모아 src/constants/licenses.json을 만든다.
// 의존성을 바꾼 뒤 `npm run licenses`로 expo_app에서 다시 실행한다.
const fs = require('node:fs');
const path = require('node:path');

const root = process.cwd();
const { dependencies } = require(path.join(root, 'package.json'));

function readLicense(name) {
    const dir = path.join(root, 'node_modules', name);
    const file = fs.readdirSync(dir).find((entry) => /^(licen[sc]e|copying)(\.|$)/i.test(entry));
    return file && fs.readFileSync(path.join(dir, file), 'utf8').replace(/\r\n/g, '\n').trim();
}

const texts = [];
const packages = Object.keys(dependencies)
    .sort()
    .map((name) => {
        const manifest = require(path.join(root, 'node_modules', name, 'package.json'));
        // expo 저장소의 일부 패키지는 라이선스 파일 없이 배포된다. 같은 저장소의 expo 것을 쓴다.
        const isExpo = JSON.stringify(manifest.repository ?? '').includes('expo/expo');
        const text = readLicense(name) ?? (isExpo ? readLicense('expo') : undefined);
        if (!text) throw new Error(`${name}: 라이선스 파일을 찾을 수 없습니다.`);
        if (!texts.includes(text)) texts.push(text);
        return {
            name,
            version: manifest.version,
            license: manifest.license,
            text: texts.indexOf(text),
        };
    });

const output = path.join(root, 'src/constants/licenses.json');
fs.writeFileSync(output, `${JSON.stringify({ packages, texts }, null, 2)}\n`);
console.log(`${packages.length} packages, ${texts.length} license texts`);
