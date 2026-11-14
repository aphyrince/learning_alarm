/** @type {import('tailwindcss').Config} */

module.exports = {
    // NOTE: Update this to include the paths to all files that contain Nativewind classes.
    content: ['./src/**/*.{js,jsx,ts,tsx}'],
    presets: [require('nativewind/preset')],
    theme: {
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
