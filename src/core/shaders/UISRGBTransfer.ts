/**
 * sRGB transfer functions.
 *
 * laymurLinearToSRGB(c) is 12.92 * c up to 0.0031308, 1.055 * c^(1 / 2.4) - 0.055 above.
 * laymurSRGBToLinear(c) is its inverse: c / 12.92 up to 0.04045, ((c + 0.055) / 1.055)^2.4
 * above.
 */
const source: string = /* glsl */ `
vec3 laymurLinearToSRGB(vec3 color) {
    color = max(color, vec3(0.0));
    vec3 low = color * 12.92;
    vec3 high = pow(color, vec3(1.0 / 2.4)) * 1.055 - 0.055;
    return mix(low, high, step(vec3(0.0031308), color));
}

vec3 laymurSRGBToLinear(vec3 color) {
    vec3 low = color / 12.92;
    vec3 high = pow((color + 0.055) / 1.055, vec3(2.4));
    return mix(low, high, step(vec3(0.04045), color));
}
`;

export default source;
