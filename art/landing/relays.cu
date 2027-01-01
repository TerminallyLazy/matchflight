// Orthographic product plates. The compositor places the same lens at both ends of a trace.
#include <cuda_runtime.h>
#include <cmath>
#include <cstdio>
#include <vector>

namespace {
constexpr int w = 512, h = 448, maskSize = 1024;
constexpr float tau = 6.28318530718f;
using V = float3;
#define D __device__ inline
D V v(float x, float y, float z) { return {x,y,z}; }
D V gray(float x) { return v(x,x,x); }
D V operator+(V a, V b) { return v(a.x+b.x,a.y+b.y,a.z+b.z); }
D V operator-(V a, V b) { return v(a.x-b.x,a.y-b.y,a.z-b.z); }
D V operator*(V a, float b) { return v(a.x*b,a.y*b,a.z*b); }
D float dot(V a, V b) { return a.x*b.x+a.y*b.y+a.z*b.z; }
D V mix(V a,V b,float t) { return a+(b-a)*__saturatef(t); }
D float len(float x,float y) { return sqrtf(x*x+y*y); }
D float band(float x,float width) { return expf(-x*x/(width*width)); }
D float cycle(float x,float n) { return fabsf(x*n-roundf(x*n)); }
D float grain(int x,int y) {
    unsigned u=x*0x8da6b343u+y*0xd8163841u;
    u^=u>>16; u*=0x7feb352du; u^=u>>15;
    return (u&65535)/65535.f-.5f;
}

// A lathed stack, ordered from the ground up. All dimensions are in lid radii.
struct Layer { float radius, mid, halfHeight, bevel; };
__constant__ Layer stack[] = {
    {.855,-.222,.033,.016}, {.898,-.176,.014,.009}, {.969,-.123,.040,.016},
    {.915,-.033,.051,.009}, {.973,.040,.023,.011}, {1,.126,.064,.017},
    {.989,.205,.016,.005}, {.985,.242,.023,.016},
};
D float profile(float r,float y,int &index) {
    float nearest=9;
    #pragma unroll
    for (int i=0;i<8;i++) {
        Layer s=stack[i];
        float u=r-s.radius+s.bevel, v=fabsf(y-s.mid)-s.halfHeight+s.bevel;
        float d=(u>0 && v>0 ? len(u,v) : fmaxf(u,v))-s.bevel;
        if (d<nearest) { index=i; nearest=d; }
    }
    return nearest;
}
D V metal(float a,V n,V eye,float r) {
    V ray=n*(2*dot(n,eye))-eye;
    float x=ray.x+.17f*cosf(a*tau), y=ray.y, z=ray.z;
    float cut=band(x+.54f,.19f)+.7f*band(x-.73f,.14f);
    float strip=band(y-.13f,.10f)+.58f*band(y+.5f,.22f);
    float ceiling=band(y-.76f,.29f)+band(z+.69f,.14f)*.5f;
    V room=v(.042,.066,.115)+v(.50,.61,.78)*(ceiling+.7f*strip);
    room=room+v(.95,1,1.1)*(cut*(1.45f+strip)+strip*.48f+band(x+.15f,.027f)*.37f);
    return room*(1+.19f*grain(int(a*11),int(r*1380)));
}
D float mask(const unsigned char *m,float x,float z,int id) {
    int u=int((.5f+x)*maskSize), v=int((.5f+z)*maskSize);
    if (unsigned(u)>=maskSize || unsigned(v)>=maskSize) return 0;
    int offset=id==0 ? v*maskSize : (maskSize+v*4+id-1)*maskSize;
    return m[offset+u]/255.f;
}
D V finish(V p,V n,V eye,int id,int layer,const unsigned char *m) {
    float r=len(p.x,p.z), a=atan2f(p.x,p.z)/tau;
    V steel=metal(a,n,eye,r);
    V color=id==0 ? v(1,.112,.006) : id<5 ? v(.023,.52,1) : v(1,.027,.013);
    V light=color*2.55f+gray(.09f);
    float key=band(a+.14f,.102f)+.75f*band(a-.174f,.09f);
    if (layer==0) return steel*.10f+color*.22f;
    if (layer==1 || layer==4) return light*(.84f+.78f*key)+steel*.11f;
    if (layer==2) return steel*(fabsf(n.y)>.05f ? .82f : .11f)+color*(.03f+.28f*band(p.y+.16f,.014f));
    if (layer==3) {
        float groove=cycle(a,104);
        return groove<.29f ? steel*.09f+color*.06f : color*(.31f+.72f*key);
    }
    if (layer==5) {
        V wall=id==0 ? color*(.63f+.49f*key) : steel*.25f;
        if (cycle(a,8)<.038f || (cycle(a+.0625f,8)<.215f && fabsf(p.y-.126f)<.031f)) {
            return cycle(a+.003f,104)<.22f ? steel*.108f : gray(.005f);
        }
        return mix(wall,steel,.7f*fabsf(n.y))+color*(.24f*band(p.y-.068f,.019f));
    }
    if (layer==6) return gray(.004f)+steel*.025f;
    if (r>.935f) return steel*(r<.949f ? .19f : .92f);
    if (r>.793f) {
        // Recessed hex sockets, engraved witness marks and a brushed black chapter ring.
        float da=cycle(a+.0625f,8)*tau/8;
        float u=.862f-r*cosf(da), z=r*sinf(da), screw=len(u,z);
        if (screw<.043f) {
            if (screw>.036f || screw<.016f+.002f*cosf(6*atan2f(z,u))) return gray(.002f);
            return steel*(.25f+.49f*band(u+.02f,.013f));
        }
        if (cycle(a,112)<.102f && r<(cycle(a,16)<.04f ? .917f : .866f) && r>.82f) return v(.5,.6,.66);
        return steel*(r>.925f || r<.808f ? .4f : .063f)+color*.02f;
    }
    if (r>.749f) return r<.777f && r>.756f ? light : gray(.008f);
    // The top lens is dark glass over a satin insert. Compensate for foreshortening.
    V face=v(.004,.009,.017)+steel*(.005f+.051f*band(p.z+.62f+.28f*p.x,.32f))
          +color*(.028f+.24f*band(r-.745f,.059f)+.048f*band(r,.52f));
    int glyph=id>4 ? id-3 : id;
    float x=p.x/(id==0 ? .98f : .94f), z=p.z/(id==0 ? 1.21f : 1.18f);
    float ink=mask(m,x,z,glyph), bevel=mask(m,x+.006f,z+.013f,glyph);
    V mark=id==0 ? v(1.4,.16,.008) : v(.82,.95,1)+color*.38f;
    return mix(mix(face,gray(.002f),bevel),mark+gray(.45f*(1-bevel)),ink);
}
D unsigned char display(float c) {
    if (c>.72f) c=1-.28f*expf(-3.57f*(c-.72f));
    return (unsigned char)(255*sqrtf(__saturatef(c))+.5f);
}
__global__ void render(uchar4 *pixels,const unsigned char *m) {
    int X=blockIdx.x*blockDim.x+threadIdx.x, Y=blockIdx.y*blockDim.y+threadIdx.y;
    int id=(Y/h)*4+X/w;
    V eye=v(0,.68f,.7332121f), up=v(0,.7332121f,-.68f), rgb=gray(0);
    int hits=0;
    constexpr int samples=5;
    for (int i=0;i<samples;i++) for (int j=0;j<samples;j++) {
        float x=(X%w-w*.5f+(i+.5f)/samples)/250;
        float y=(h*.5f-Y%h-(j+.5f)/samples)/250;
        V p=v(x,0,0)+up*y+eye*1.12f;
        int layer=0;
        for (int step=0;step<76;step++) {
            float r=len(p.x,p.z), d=profile(r,p.y,layer);
            if (d<.00007f) {
                int dummy;
                float dr=profile(r+.0003f,p.y,dummy)-d, dy=profile(r,p.y+.0003f,dummy)-d;
                V n=v(dr*p.x/r,dy,dr*p.z/r)*(1/len(dr,dy));
                rgb=rgb+finish(p,n,eye,id,layer,m);
                hits++;
                break;
            }
            p=p-eye*d;
            if (p.y<-.26f || p.z<-1) break;
        }
    }
    if (hits) rgb=rgb*(1.f/hits);
    pixels[Y*w*4+X]=make_uchar4(display(rgb.x),display(rgb.y),display(rgb.z),255*hits/(samples*samples));
}
void check(cudaError_t status) {
    if (status!=cudaSuccess) { fprintf(stderr,"%s\n",cudaGetErrorString(status)); exit(1); }
}
}
int main() {
    std::vector<unsigned char> masks(5*maskSize*maskSize);
    if (fread(masks.data(),1,masks.size(),stdin)!=masks.size()) return 2;
    unsigned char *m;
    uchar4 *pixels;
    std::vector<uchar4> atlas(8*w*h);
    check(cudaMalloc(&m,masks.size()));
    check(cudaMemcpy(m,masks.data(),masks.size(),cudaMemcpyHostToDevice));
    check(cudaMalloc(&pixels,atlas.size()*sizeof(uchar4)));
    render<<<dim3(4*w/16,2*h/16),dim3(16,16)>>>(pixels,m);
    check(cudaMemcpy(atlas.data(),pixels,atlas.size()*sizeof(uchar4),cudaMemcpyDeviceToHost));
    check(cudaFree(m)); check(cudaFree(pixels));
    return fwrite(atlas.data(),sizeof(uchar4),atlas.size(),stdout)==atlas.size() ? 0 : 1;
}
