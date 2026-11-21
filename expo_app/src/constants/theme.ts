import { vars } from 'nativewind';

const lightColors = {
    '--color-primary': '#ff6500',
    '--color-secondary': '#f2bed1',
    '--color-surface': '#f8e8ee',

    '--color-background': '#f9f5f6',
    '--color-foreground': '#181818',
    '--color-primary-foreground': '#181818',
    '--color-foreground-secondary': '#475569',

    '--color-border': '#ead9df',

    '--color-success': '#16a34a',
    '--color-warning': '#f59e0b',
    '--color-danger': '#dc2626',
    '--color-info': '#0ea5e9',
};

const darkColors = {
    '--color-primary': '#ff854d',
    '--color-secondary': '#62404f',
    '--color-surface': '#30252c',

    '--color-background': '#211b20',
    '--color-foreground': '#fff5f8',
    '--color-primary-foreground': '#211b20',
    '--color-foreground-secondary': 'rgba(192 174 183 / 0.3)',

    '--color-border': '#51404a',

    '--color-success': '#4ade80',
    '--color-warning': '#fbbf24',
    // '--color-danger': '#fb7185',
    '--color-danger': '#E11D48',
    '--color-info': '#38bdf8',
};

export const themes = {
    light: vars(lightColors),
    dark: vars(darkColors),
};
