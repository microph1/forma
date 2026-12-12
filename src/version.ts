declare const __FORMA_VERSION__: string | undefined;

/** The package version, set by the build. */
export const VERSION: string = typeof __FORMA_VERSION__ === 'string' ? __FORMA_VERSION__ : '0.0.0-dev';
