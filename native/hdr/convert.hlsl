// One pass over the small destination, with no full-resolution CPU readback.
Texture2D<float4> frame : register(t0);
SamplerState linearClamp : register(s0);
cbuffer Format : register(b0) {
    float2 quarterPixel;
    float paperWhite;
    uint isPQ;
};

struct Vertex { float4 pos : SV_Position; float2 uv : TEXCOORD; };
Vertex fullScreen(uint id : SV_VertexID) {
    Vertex v;
    v.uv = float2((id << 1) & 2, id & 2);
    v.pos = float4(v.uv * float2(2,-2) + float2(-1,1), 0, 1);
    return v;
}

float3 toNits(float3 rgb) {
    if (!isPQ) return rgb * 80.0; // Windows linear scRGB
    // ST.2084 inverse EOTF and Rec.2020 to linear sRGB for exclusive HDR10.
    float3 p = pow(saturate(rgb), 32.0/2523.0);
    float3 wide = 10000 * pow(max(p - 3424.0/4096.0, 0) /
                   (2413.0/128.0 - 2392.0/128.0*p), 16384.0/2610.0);
    return mul(float3x3(1.66049,-.58764,-.07285, -.12455,1.13290,-.00835, -.01815,-.10058,1.11873),wide);
}

float4 convertFrame(Vertex v) : SV_Target {
    float2 d = quarterPixel;
    float3 signal = (frame.Sample(linearClamp, v.uv+d).rgb + frame.Sample(linearClamp, v.uv-d).rgb +
                     frame.Sample(linearClamp, v.uv+float2(-d.x,d.y)).rgb +
                     frame.Sample(linearClamp, v.uv+float2(d.x,-d.y)).rgb) * .25;
    float3 rgb = max(0, toNits(signal) / paperWhite);
    // Compress the peak smoothly, scaling all channels together to preserve hue.
    float peak = max(rgb.r,max(rgb.g,rgb.b));
    if (peak > .4) rgb *= (.4 + .6*(peak-.4)/(peak+.2))/peak;
    // The render target applies the sRGB transfer function.
    return float4(rgb, 1);
}
