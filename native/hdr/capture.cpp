// Windows preview. One selected monitor, one HDR image, no polling, files or network.
// Run build.cmd from an x64 Visual Studio developer prompt. stdout is a JPEG or empty.
#define NOMINMAX
#include <Windows.h>
#include <d3d11.h>
#include <dxgi1_6.h>
#include <wincodec.h>
#include <wrl/client.h>
#include <directxpackedvector.h>
#include <algorithm>
#include <vector>
#include <cstdio>
#include <io.h>
#include <fcntl.h>
#include <chrono>
#include "tri.h"
#include "convert.h"
using Microsoft::WRL::ComPtr;
using Clock = std::chrono::steady_clock;
static void check(HRESULT h) { if (FAILED(h)) throw h; }
#define require(ok) do { if(!(ok)) { fprintf(stderr,"check line %d\n",__LINE__);throw E_FAIL; } } while(0)
static double ms(Clock::time_point t) {return std::chrono::duration<double,std::milli>(Clock::now()-t).count();}

// Only ask Windows about the path driving this monitor. No D3D device for SDR.
struct Display { bool hdr=false; float white=203; };
static Display displayInfo(const wchar_t* name) {
    UINT32 n=0,m=0;
    if(GetDisplayConfigBufferSizes(QDC_ONLY_ACTIVE_PATHS,&n,&m)) return {};
    std::vector<DISPLAYCONFIG_PATH_INFO> paths(n);
    std::vector<DISPLAYCONFIG_MODE_INFO> modes(m);
    if(QueryDisplayConfig(QDC_ONLY_ACTIVE_PATHS,&n,paths.data(),&m,modes.data(),nullptr)) return {};
    for(UINT i=0;i<n;++i) {
        const auto &p=paths[i];
        DISPLAYCONFIG_SOURCE_DEVICE_NAME s{};
        s.header={DISPLAYCONFIG_DEVICE_INFO_GET_SOURCE_NAME,sizeof(s),p.sourceInfo.adapterId,p.sourceInfo.id};
        if(DisplayConfigGetDeviceInfo(&s.header)||_wcsicmp(s.viewGdiDeviceName,name))continue;
        DISPLAYCONFIG_GET_ADVANCED_COLOR_INFO c{};
        c.header={DISPLAYCONFIG_DEVICE_INFO_GET_ADVANCED_COLOR_INFO,sizeof(c),p.targetInfo.adapterId,p.targetInfo.id};
        if(DisplayConfigGetDeviceInfo(&c.header)||!c.advancedColorEnabled)continue;
        Display d{true,203};
        DISPLAYCONFIG_SDR_WHITE_LEVEL w{};
        w.header={DISPLAYCONFIG_DEVICE_INFO_GET_SDR_WHITE_LEVEL,sizeof(w),p.targetInfo.adapterId,p.targetInfo.id};
        if(!DisplayConfigGetDeviceInfo(&w.header)&&w.SDRWhiteLevel)
            d.white=std::clamp(.08f*w.SDRWhiteLevel,160.f,320.f);
        return d;
    }
    return {};
}

static std::vector<BYTE> jpeg(UINT w,UINT h,BYTE *data,UINT pitch) {
    ComPtr<IWICImagingFactory> f;
    check(CoCreateInstance(CLSID_WICImagingFactory,nullptr,CLSCTX_INPROC_SERVER,IID_PPV_ARGS(&f)));
    ComPtr<IWICBitmap> image;
    check(f->CreateBitmapFromMemory(w,h,GUID_WICPixelFormat32bppBGRA,pitch,pitch*h,data,&image));
    ComPtr<IWICBitmapSource> bgr;
    check(WICConvertBitmapSource(GUID_WICPixelFormat24bppBGR,image.Get(),&bgr));
    ComPtr<IStream> stream; check(CreateStreamOnHGlobal(nullptr,TRUE,&stream));
    ComPtr<IWICBitmapEncoder> enc;
    check(f->CreateEncoder(GUID_ContainerFormatJpeg,nullptr,&enc));
    check(enc->Initialize(stream.Get(),WICBitmapEncoderNoCache));
    ComPtr<IWICBitmapFrameEncode> dst;
    ComPtr<IPropertyBag2> settings;
    check(enc->CreateNewFrame(&dst,&settings));
    PROPBAG2 opt{}; wchar_t key[]=L"ImageQuality"; opt.pstrName=key;
    VARIANT value{}; value.vt=VT_R4; value.fltVal=.80f;
    check(settings->Write(1,&opt,&value));
    check(dst->Initialize(settings.Get())); check(dst->SetSize(w,h));
    WICPixelFormatGUID fmt=GUID_WICPixelFormat24bppBGR;
    check(dst->SetPixelFormat(&fmt)); check(dst->WriteSource(bgr.Get(),nullptr));
    check(dst->Commit()); check(enc->Commit());
    STATSTG st{}; check(stream->Stat(&st,STATFLAG_NONAME));
    require(st.cbSize.QuadPart>100&&st.cbSize.QuadPart<=2097152);
    std::vector<BYTE> bytes(st.cbSize.LowPart);
    check(stream->Seek({},STREAM_SEEK_SET,nullptr));
    ULONG len=0;check(stream->Read(bytes.data(),st.cbSize.LowPart,&len));require(len==bytes.size());
    return bytes;
}

// Synthetic 4K ramp for testing clipping, gamma and the actual GPU/JPEG path.
static ComPtr<ID3D11Texture2D> pattern(ID3D11Device* dev,bool pq) {
    using namespace DirectX::PackedVector;
    const float levels[]={0,.01f,.25f,1,2,4,8,16};
    const UINT pitch=pq?15360u:30720u;
    std::vector<BYTE> pixels(pitch*2160);
    for(unsigned i=0;i<3840;++i){
        float v=levels[i/480];
        if(pq){
            float p=powf(v*80.f/10000.f,2610.f/16384.f);
            UINT a=UINT(1023*powf((3424.f/4096.f+2413.f/128.f*p)/(1+2392.f/128.f*p),2523.f/32.f)+.5f);
            UINT packed=a|(a<<10)|(a<<20)|(3u<<30);
            memcpy(pixels.data()+4*i,&packed,4);
        }else{
            unsigned long long a=XMConvertFloatToHalf(v);
            const auto packed=a|(a<<16)|(a<<32)|(0x3c00ull<<48);
            memcpy(pixels.data()+8*i,&packed,8);
        }
    }
    for(int y=1;y<2160;++y)memcpy(pixels.data()+y*pitch,pixels.data(),pitch);
    D3D11_TEXTURE2D_DESC tex{3840,2160,1,1,pq?DXGI_FORMAT_R10G10B10A2_UNORM:DXGI_FORMAT_R16G16B16A16_FLOAT,{1,0},D3D11_USAGE_DEFAULT,D3D11_BIND_SHADER_RESOURCE,0,0};
    D3D11_SUBRESOURCE_DATA sub{pixels.data(),pitch,0};
    ComPtr<ID3D11Texture2D> t;check(dev->CreateTexture2D(&tex,&sub,&t));return t;
}

static int run(int argc,wchar_t **argv) {
    const auto start=Clock::now();
    const bool probe=argc==2&&!wcscmp(argv[1],L"--probe");
    const bool synthetic=argc==2&&(!wcscmp(argv[1],L"--test")||!wcscmp(argv[1],L"--test-pq"));
    const bool verify=argc==2&&!wcscmp(argv[1],L"--verify");
    if(!probe&&!verify&&!synthetic&&argc!=3)return 1;
    SetPriorityClass(GetCurrentProcess(),BELOW_NORMAL_PRIORITY_CLASS);
    SetProcessDpiAwarenessContext(DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2);
    POINT point{};
    if(argc==3)point={_wtol(argv[1]),_wtol(argv[2])};
    HMONITOR monitor=MonitorFromPoint(point,MONITOR_DEFAULTTONULL);
    MONITORINFOEXW mi{}; mi.cbSize=sizeof(mi);
    require(monitor&&GetMonitorInfoW(monitor,&mi));
    Display info=displayInfo(mi.szDevice);
    if(!info.hdr&&!synthetic&&!probe)return 2;
    ComPtr<IDXGIFactory1> factory;check(CreateDXGIFactory1(IID_PPV_ARGS(&factory)));
    ComPtr<IDXGIAdapter1> selected;ComPtr<IDXGIOutput6> output;
    DXGI_OUTPUT_DESC1 desc{};
    for(UINT i=0;probe||!selected;++i){
        ComPtr<IDXGIAdapter1> a;HRESULT status=factory->EnumAdapters1(i,&a); if(probe&&status==DXGI_ERROR_NOT_FOUND)break;check(status);
        for(UINT j=0;;++j){
            ComPtr<IDXGIOutput> o;
            HRESULT hr=a->EnumOutputs(j,&o);
            if(hr==DXGI_ERROR_NOT_FOUND)break;
            check(hr);
            ComPtr<IDXGIOutput6> candidate;if(FAILED(o.As(&candidate)))continue;
            DXGI_OUTPUT_DESC1 d{};check(candidate->GetDesc1(&d));
            if(probe)printf("output %u:%u primary=%d advanced=%d space=%d bpc=%u white=%.0f\n",i,j,d.Monitor==monitor,displayInfo(d.DeviceName).hdr,d.ColorSpace,d.BitsPerColor,displayInfo(d.DeviceName).white);
            if(d.Monitor==monitor&&d.AttachedToDesktop){selected=a;output=candidate;desc=d;if(!probe)break;}
        }

    }
    if(probe)return 0;
    if(!synthetic&&desc.ColorSpace!=DXGI_COLOR_SPACE_RGB_FULL_G2084_NONE_P2020)return 2;
    if(!synthetic&&desc.Rotation!=DXGI_MODE_ROTATION_IDENTITY)return 3;
    check(CoInitializeEx(nullptr,COINIT_MULTITHREADED));
    ComPtr<ID3D11Device> dev;ComPtr<ID3D11DeviceContext> ctx;
    check(D3D11CreateDevice(selected.Get(),D3D_DRIVER_TYPE_UNKNOWN,nullptr,D3D11_CREATE_DEVICE_BGRA_SUPPORT,
                             nullptr,0,D3D11_SDK_VERSION,&dev,nullptr,&ctx));
    ComPtr<IDXGIDevice> gpu;if(SUCCEEDED(dev.As(&gpu)))gpu->SetGPUThreadPriority(-2);
    ComPtr<ID3D11Texture2D> src;ComPtr<IDXGIOutputDuplication> dup;
    const double init=ms(start);
    if(synthetic){info.white=203;src=pattern(dev.Get(),!wcscmp(argv[1],L"--test-pq"));}
    else{
        const DXGI_FORMAT formats[]={DXGI_FORMAT_R16G16B16A16_FLOAT,DXGI_FORMAT_R10G10B10A2_UNORM,DXGI_FORMAT_B8G8R8A8_UNORM};
        check(output->DuplicateOutput1(dev.Get(),0,3,formats,&dup));
        // The first notification can be cursor shape only. Never encode it as the screen.
        auto waitStart=Clock::now();
        for(int attempt=0;attempt<32;++attempt){
            double remaining=160-ms(waitStart);
            if(remaining<1)break;
            DXGI_OUTDUPL_FRAME_INFO frame{}; ComPtr<IDXGIResource> resource;
            check(dup->AcquireNextFrame(UINT(remaining),&frame,&resource));
            if(frame.LastPresentTime.QuadPart!=0){check(resource.As(&src));break;}
            check(dup->ReleaseFrame());
        }
        require(src);
    }
    D3D11_TEXTURE2D_DESC in{};src->GetDesc(&in);
    if(verify)printf("input %ux%u format=%d\n",in.Width,in.Height,in.Format);
    require(in.Format==DXGI_FORMAT_R16G16B16A16_FLOAT||in.Format==DXGI_FORMAT_R10G10B10A2_UNORM);
    require(in.Width>0&&in.Height>0);
    if(!synthetic)require(in.Width==UINT(mi.rcMonitor.right-mi.rcMonitor.left)&&in.Height==UINT(mi.rcMonitor.bottom-mi.rcMonitor.top));
    const float ratio=std::min({1.f,1280.f/in.Width,720.f/in.Height});
    const UINT w=UINT(in.Width*ratio+.5f),h=UINT(in.Height*ratio+.5f);
    const double acquired=ms(start);
    ComPtr<ID3D11ShaderResourceView> view;
    if(!(in.BindFlags&D3D11_BIND_SHADER_RESOURCE)){
        auto d=in;d.BindFlags=D3D11_BIND_SHADER_RESOURCE;d.MiscFlags=0;d.Usage=D3D11_USAGE_DEFAULT;d.CPUAccessFlags=0;
        ComPtr<ID3D11Texture2D> copy;check(dev->CreateTexture2D(&d,nullptr,&copy));
        ctx->CopyResource(copy.Get(),src.Get());src=copy;
    }
    check(dev->CreateShaderResourceView(src.Get(),nullptr,&view));
    D3D11_TEXTURE2D_DESC tex{w,h,1,1,DXGI_FORMAT_B8G8R8A8_UNORM_SRGB,{1,0},D3D11_USAGE_DEFAULT,D3D11_BIND_RENDER_TARGET,0,0};
    ComPtr<ID3D11Texture2D> target,staging;check(dev->CreateTexture2D(&tex,nullptr,&target));
    ComPtr<ID3D11RenderTargetView> rt;check(dev->CreateRenderTargetView(target.Get(),nullptr,&rt));
    tex.BindFlags=0;tex.Usage=D3D11_USAGE_STAGING;tex.CPUAccessFlags=D3D11_CPU_ACCESS_READ;
    check(dev->CreateTexture2D(&tex,nullptr,&staging));
    ComPtr<ID3D11PixelShader> ps;ComPtr<ID3D11VertexShader> vs;
    check(dev->CreateVertexShader(vert,sizeof(vert),nullptr,&vs));
    check(dev->CreatePixelShader(pixel,sizeof(pixel),nullptr,&ps));
    struct Params {float x,y,white; UINT pq;} params{.25f/w,.25f/h,info.white,UINT(in.Format==DXGI_FORMAT_R10G10B10A2_UNORM)};
    D3D11_BUFFER_DESC bd{sizeof(params),D3D11_USAGE_IMMUTABLE,D3D11_BIND_CONSTANT_BUFFER,0,0,0};
    D3D11_SUBRESOURCE_DATA initial{&params,0,0};
    ComPtr<ID3D11Buffer> constants;check(dev->CreateBuffer(&bd,&initial,&constants));
    D3D11_SAMPLER_DESC sampler{};sampler.Filter=D3D11_FILTER_MIN_MAG_MIP_LINEAR;
    sampler.AddressU=sampler.AddressV=sampler.AddressW=D3D11_TEXTURE_ADDRESS_CLAMP;
    sampler.ComparisonFunc=D3D11_COMPARISON_NEVER;sampler.MaxAnisotropy=1;
    ComPtr<ID3D11SamplerState> ss;check(dev->CreateSamplerState(&sampler,&ss));
    D3D11_VIEWPORT vp{0,0,float(w),float(h),0,1};ctx->RSSetViewports(1,&vp);
    ctx->IASetPrimitiveTopology(D3D11_PRIMITIVE_TOPOLOGY_TRIANGLELIST);
    ctx->VSSetShader(vs.Get(),nullptr,0);ctx->PSSetShader(ps.Get(),nullptr,0);
    ctx->PSSetConstantBuffers(0,1,constants.GetAddressOf());ctx->PSSetSamplers(0,1,ss.GetAddressOf());
    ctx->PSSetShaderResources(0,1,view.GetAddressOf());ctx->OMSetRenderTargets(1,rt.GetAddressOf(),nullptr);
    ctx->Draw(3,0);ctx->CopyResource(staging.Get(),target.Get());
    ctx->ClearState();
    if(dup){check(dup->ReleaseFrame());dup.Reset();}
    src.Reset();view.Reset();
    D3D11_MAPPED_SUBRESOURCE map{};check(ctx->Map(staging.Get(),0,D3D11_MAP_READ,0,&map));
    const double rendered=ms(start);
    if(synthetic){
        printf("gray ramp:");
        int last=-1;
        for(int i=0;i<8;++i){
            auto p=static_cast<BYTE*>(map.pData)+map.RowPitch*(h/2)+4*((2*i+1)*w/16);
            printf(" %u",*p);require(p[0]>last&&abs(p[0]-p[1])<=1&&abs(p[0]-p[2])<=1);last=*p;
        }
        require(last<255);
    }
    auto data=jpeg(w,h,static_cast<BYTE*>(map.pData),map.RowPitch);ctx->Unmap(staging.Get(),0);
    if(verify||synthetic){
        printf(" output=%ux%u init=%.2f acquire=%.2f draw+read=%.2f jpeg=%.2f total=%.2f ms\n",w,h,init,acquired-init,rendered-acquired,ms(start)-rendered,ms(start));
        return 0; // Diagnostic mode never emits, saves or uploads the image.
    }
    _setmode(_fileno(stdout),_O_BINARY);
    return fwrite(data.data(),1,data.size(),stdout)==data.size()?0:5;
}

int wmain(int argc,wchar_t**argv){
    try{return run(argc,argv);}
    catch(HRESULT h){fprintf(stderr,"graphics error %08lx\n",h);return 4;}
    catch(...){return 5;}
}
