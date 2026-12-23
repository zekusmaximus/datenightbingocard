// Only the test reads font files itself, and only this much of the library.
declare module 'fontkit' {
  export function create(data: Uint8Array): unknown;
}
