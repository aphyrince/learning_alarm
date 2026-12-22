/** @type {import('tailwindcss').Config} */

// 글자 크기 설정에 따라 바뀌도록 값은 src/constants/theme.ts의 CSS 변수로 넣는다.
const fontSizes = ['xs', 'sm', 'base', 'lg', 'xl', '2xl', '3xl', '4xl', '5xl', '6xl', '7xl'];

module.exports = {
    // NOTE: Update this to include the paths to all files that contain Nativewind classes.
    content: ['./src/**/*.{js,jsx,ts,tsx}'],
    presets: [require('nativewind/preset')],
    theme: {
        fontSize: Object.fromEntries(
            fontSizes.map((size) => [
                size,
                [`var(--text-${size})`, { lineHeight: `var(--leading-${size})` }],
            ]),
        ),
        extend: {
            colors: {
                primary: {
                    DEFAULT: 'var(--color-primary)',
                    foreground: 'var(--color-primary-foreground)',
                },
                secondary: 'var(--color-secondary)',
                surface: 'var(--color-surface)',
                background: 'var(--color-background)',
                foreground: {
                    DEFAULT: 'var(--color-foreground)',
                    secondary: 'var(--color-foreground-secondary)',
                },
                border: 'var(--color-border)',
                success: 'var(--color-success)',
                warning: 'var(--color-warning)',
                danger: 'var(--color-danger)',
                info: 'var(--color-info)',
            },
        },
    },
    plugins: [],
    darkMode: 'class',
};
