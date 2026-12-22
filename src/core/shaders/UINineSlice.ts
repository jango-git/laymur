/**
 * Required properties:
 * - p_uv: vec2 (builtin)
 * - p_texture: sampler2D
 * - p_textureTransform: mat3
 * - p_color: vec4
 * - p_sliceBorders: vec4
 * - p_sliceRegions: vec4
 */
const source: string = /* glsl */ `
float sliceCoordinate(
    float position,
    float startRegion,
    float endRegion,
    float startBorder,
    float endBorder
) {
    float middleEnd = 1.0 - endRegion;
    if (position < startRegion) {
        return position / startRegion * startBorder;
    }
    if (position > middleEnd) {
        return 1.0 - (1.0 - position) / endRegion * endBorder;
    }
    float middle = (position - startRegion) / max(middleEnd - startRegion, 0.0001);
    return mix(startBorder, 1.0 - endBorder, middle);
}

vec4 draw() {
    vec2 localUV = vec2(
        sliceCoordinate(
            p_uv.x, p_sliceRegions.x, p_sliceRegions.y, p_sliceBorders.x, p_sliceBorders.y
        ),
        sliceCoordinate(
            p_uv.y, p_sliceRegions.w, p_sliceRegions.z, p_sliceBorders.w, p_sliceBorders.z
        )
    );

    vec2 transformedUV = (p_textureTransform * vec3(localUV, 1.0)).xy;
    return srgbTexture2D(p_texture, transformedUV) * p_color;
}
`;

export default source;
