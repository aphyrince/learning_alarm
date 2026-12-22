import { Platform } from 'react-native';
import { vars } from 'nativewind';

// const lightColors = {
//     '--color-primary': '#ff6500',
//     '--color-secondary': '#f2bed1',
//     '--color-surface': '#f8e8ee',

//     '--color-background': '#e7d7dc',
//     '--color-foreground': '#181818',
//     '--color-primary-foreground': '#181818',
//     '--color-foreground-secondary': '#87929e',

//     '--color-border': '#ead9df',

//     '--color-success': '#16a34a',
//     '--color-warning': '#f59e0b',
//     '--color-danger': '#dc2626',
//     '--color-info': '#0ea5e9',
// };

const lightColors = {
    '--color-primary': '#7E88C7',
    '--color-secondary': '#9AA0E1',
    '--color-surface': '#E7E9F5',

    '--color-background': '#F8F8FC',
    '--color-foreground': '#25283A',
    '--color-primary-foreground': '#FFFFFF',
    '--color-foreground-secondary': '#777B94',

    '--color-border': '#D0D3E5',

    '--color-success': '#16a34a',
    '--color-warning': '#f59e0b',
    '--color-danger': '#dc2626',
    '--color-info': '#0ea5e9',
};

// const darkColors = {
//     '--color-primary': '#ff854d',
//     '--color-secondary': '#62404f',
//     '--color-surface': '#30252c',

//     '--color-background': '#211b20',
//     '--color-foreground': '#fff5f8',
//     '--color-primary-foreground': '#211b20',
//     '--color-foreground-secondary': 'rgb(140, 126, 133)',

//     '--color-border': '#51404a',

//     '--color-success': '#4ade80',
//     '--color-warning': '#fbbf24',
//     // '--color-danger': '#fb7185',
//     '--color-danger': '#E11D48',
//     '--color-info': '#38bdf8',
// };

const darkColors = {
    '--color-primary': '#A5ACEB',
    '--color-secondary': '#7E88C7',
    '--color-surface': '#141523',

    '--color-background': '#0a0a0a',
    '--color-foreground': '#F0F0FA',
    '--color-primary-foreground': '#171827',
    '--color-foreground-secondary': '#A0A3BB',

    '--color-border': '#373950',

    '--color-success': '#4ADE80',
    '--color-warning': '#FBBF24',
    '--color-danger': '#E11D48',
    '--color-info': '#38BDF8',
};

// 네이티브 헤더와 탭처럼 CSS 변수를 쓸 수 없는 곳에서 쓴다.
export const palettes = { light: lightColors, dark: darkColors };

// [글자 크기, 줄 높이]. 단위는 rem이고, large는 큰 글씨 설정에서의 배율이다.
// 화면을 넘치지 않도록 원래 큰 글자일수록 덜 키운다.
const textSizes = {
    xs: [0.75, 1, 1.2],
    sm: [0.875, 1.25, 1.2],
    base: [1, 1.5, 1.2],
    lg: [1.125, 1.75, 1.2],
    xl: [1.25, 1.75, 1.2],
    '2xl': [1.5, 2, 1.15],
    '3xl': [1.875, 2.25, 1.15],
    '4xl': [2.25, 2.5, 1.1],
    '5xl': [3, 3, 1.1],
    '6xl': [3.75, 3.75, 1.05],
    '7xl': [4.5, 4.5, 1.05],
} as const;

// 크기 클래스가 없는 글자의 기본 크기(px).
const BODY_SIZE = 14;
// NativeWind가 네이티브에서 쓰는 1rem 크기에 맞춘다.
const REM = Platform.OS === 'web' ? 16 : 14;

// 웹의 CSS 변수에는 단위가 필요하고, 네이티브에는 숫자를 그대로 넘긴다.
function toLength(value: number) {
    const rounded = Math.round(value * 100) / 100;
    return Platform.OS === 'web' ? `${rounded}px` : rounded;
}

function createTextVars(isLarge: boolean) {
    const result: Record<string, string | number> = {
        '--text-body': toLength(BODY_SIZE * (isLarge ? textSizes.base[2] : 1)),
    };
    for (const [name, [size, lineHeight, large]] of Object.entries(textSizes)) {
        const scale = REM * (isLarge ? large : 1);
        result[`--text-${name}`] = toLength(size * scale);
        result[`--leading-${name}`] = toLength(lineHeight * scale);
    }
    return result;
}

const textVars = { medium: createTextVars(false), large: createTextVars(true) };

// 색상 모드와 글자 크기 조합마다 미리 만들어 둔다.
export const themes = {
    light: {
        medium: vars({ ...lightColors, ...textVars.medium }),
        large: vars({ ...lightColors, ...textVars.large }),
    },
    dark: {
        medium: vars({ ...darkColors, ...textVars.medium }),
        large: vars({ ...darkColors, ...textVars.large }),
    },
};
