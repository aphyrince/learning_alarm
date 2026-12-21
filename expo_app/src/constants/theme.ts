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

export const themes = {
    light: vars(lightColors),
    dark: vars(darkColors),
};
