// For font sizes set in JS: the CSS scaling plugin only rewrites stylesheets, so inline sizes opt in here.
export const scaledText = (size) => `calc(${size} + var(--fs-text-offset, 0px))`;
