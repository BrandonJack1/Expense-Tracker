// CSS module declarations for typechecking before `expo start` generates
// expo-env.d.ts (which includes equivalent declarations).
declare module '*.module.css' {
  const styles: { [className: string]: string };
  export default styles;
}

declare module '*.css';
