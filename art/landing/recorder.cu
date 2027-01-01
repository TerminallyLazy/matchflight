// MatchFlight • exploded flight recorder. GPU ray tracer with the MatchFlight falcon inlay.
#include <cuda_runtime.h>
#include <cmath>
#include <cstdio>
#include <cstdlib>
#include <vector>

using V = float3;
constexpr int loop = 240;
constexpr float tau = 6.28318530718f;
#define D __device__ inline
__host__ D V v(float x, float y, float z) { return {x, y, z}; }
D V operator+(V a, V b) { return v(a.x+b.x, a.y+b.y, a.z+b.z); }
D V operator-(V a, V b) { return v(a.x-b.x, a.y-b.y, a.z-b.z); }
D V operator*(V a, V b) { return v(a.x*b.x, a.y*b.y, a.z*b.z); }
D V operator*(V a, float s) { return v(a.x*s, a.y*s, a.z*s); }
D V gray(float x) { return v(x, x, x); }
D float dot(V a, V b) { return a.x*b.x+a.y*b.y+a.z*b.z; }
D V unit(V a) { return a*rsqrtf(dot(a,a)); }
D float sat(float a) { return __saturatef(a); }
D V mix(V a, V b, float t) { return a+(b-a)*sat(t); }
D float smooth(float a, float b, float t) { t = sat((t-a)/(b-a)); return t*t*(3-2*t); }
D float len(float x, float y) { return sqrtf(x*x+y*y); }
D float periodic(float x, float period) { return x-period*floorf(x/period+.5f); }
D float rect(float x, float y, float w, float h, float r=0) {
    x = fabsf(x)-w+r; y = fabsf(y)-h+r;
    return fminf(fmaxf(x,y),0)+len(fmaxf(x,0),fmaxf(y,0))-r;
}
D float grain(int x, int y) {
    unsigned h = unsigned(x)*0x8da6b343u + unsigned(y)*0xd8163841u;
    h ^= h>>16; h *= 0x7feb352du; h ^= h>>15;
    return (h & 65535)/65535.f-.5f;
}

enum Material { Shell, Foot, Rim, Plate, Core, Cable, Ferrule, Washer, Fastener };
struct Part { V center, halfSize; float radius, bevel; Material material; int layer; };
struct Scene {
    V eye, right, up;
    float phase, gap;
    int count;
    Part parts[48];
};
__constant__ Scene scene;
constexpr int badgeSize = 1024;
__device__ unsigned char badge[badgeSize * badgeSize];

Scene assemble(int frame) {
    Scene s{};
    float phase = s.phase = tau*(frame % loop)/loop;
    float az = .55f+.14f*sinf(phase), el = .385f+.044f*cosf(phase+.14f);
    s.eye = v(22*sinf(az)*cosf(el),22*sinf(el),22*cosf(az)*cosf(el));
    s.right = v(cosf(az),0,-sinf(az));
    s.up = v(-sinf(az)*sinf(el),cosf(el),-cosf(az)*sinf(el));
    float gap = s.gap = .393f+.079f*cosf(phase-.55f);
    float lid = 1.78f*gap+.145f;
    auto add = [&](Material m, V center, V halfSize, float r, float b, int layer=0) {
        s.parts[s.count++] = {center,halfSize,r,b,m,layer};
    };
    for (int side : {-1,1}) {
        add(Shell, v(0,side*lid,0), v(2.12,.177,1.27), .245,.058,side);
        add(Rim, v(0,side*(lid-.211f),0), v(2.04,.034,1.19), .2,.019,side);
    }
    add(Foot, v(0,-lid-.21f,0), v(1.94,.04,1.11), .2,.025);
    for (int layer : {-1,0,1}) {
        float y = gap*layer;
        add(Plate, v(0,y,0), v(1.968,.080,1.125), .184,.025,layer);
        add(Core, v(0,y,0), v(1.883,.035,1.041), .145,.015,layer);
    }
    // Three through-connections anchor the three dependent evidence layers.
    for (V pin : {v(-1.50,0,.85),v(1.50,0,.85),v(1.50,0,-.85)}) {
        add(Cable, pin, v(.043,lid-.24,.043), .043,.001);
        for (int layer : {-1,0,1}) {
            add(Ferrule, v(pin.x,gap*layer,pin.z), v(.094,.107,.094), .094,.01,layer);
        }
    }
    for (int x : {-1,1}) for (int z : {-1,1}) {
        V p = v(x*1.82f,lid+.18f,z*.974f);
        add(Washer, p, v(.116,.011,.116), .116,.009);
        p.y += .016f;
        add(Fastener, p, v(.076,.01,.076), .076,.009);
    }
    return s;
}

// Slab rejection followed by sphere tracing only inside the candidate's AABB.
D float distance(V p, Part a) {
    V h = a.halfSize;
    float x = rect(p.x,p.z,h.x,h.z,a.radius)+a.bevel;
    float y = fabsf(p.y)-h.y+a.bevel;
    return fminf(fmaxf(x,y),0)+len(fmaxf(x,0),fmaxf(y,0))-a.bevel;
}
D V normal(V p, Part a) {
    V x=v(.0002,0,0), y=v(0,.0002,0), z=v(0,0,.0002);
    return unit(v(distance(p+x,a)-distance(p-x,a), distance(p+y,a)-distance(p-y,a),
                  distance(p+z,a)-distance(p-z,a)));
}
D int intersect(V o, V d, float &nearest) {
    int id=-1;
    V inv=v(1/d.x,1/d.y,1/d.z), scale=v(fabsf(inv.x),fabsf(inv.y),fabsf(inv.z));
    for (int i=0; i<scene.count; i++) {
        Part a = scene.parts[i];
        V q = o-a.center, center = q*(inv*-1), extent = a.halfSize*scale;
        V lo = center-extent, hi = center+extent;
        float t = fmaxf(0,fmaxf(lo.x,fmaxf(lo.y,lo.z)));
        float end = fminf(nearest,fminf(hi.x,fminf(hi.y,hi.z)));
        if (t>=end) continue;
        // Interior rays walk to the exit of the glass, not its entry.
        for (int j=0; j<30; j++) {
            float delta = fabsf(distance(q+d*t,a));
            if (delta<.00004f) { id=i; nearest=t; break; }
            t += delta;
            if (t>end+.00004f) break;
        }
    }
    return id;
}

// Studio reflections: high softbox, vertical kickers and a cool horizon strip.
D V studio(V p, V d, float blur) {
    V q = unit(d+p*.13f);
    V light = v(.004,.008,.012)+v(.03,.049,.071)*smooth(.15f,.54f,q.y);
    float soft = .24f*blur;
    light = light+v(1.8,2.14,2.60)*powf(smooth(.33f,.78f,q.y),3);
    light = light+v(3.6,4.3,4.9)*smooth(.132f+soft,.012f,fabsf(q.y+.075f*q.x-.025f));
    light = light+v(1.2,1.5,1.9)*smooth(.35f+soft,.06f,fabsf(q.x+.85f-.11f*q.y));
    light = light+v(1.7,2.2,2.8)*smooth(.1f+soft,.02f,fabsf(q.z+.88f+.18f*q.y));
    return light;
}
D V orange() { return v(1,.142,.011); }
D V ice() { return v(.097,.56,1); }
D float signal(float layer) {
    float t = periodic(scene.phase/tau-.215f-.181f*layer,1);
    return smooth(.204f,.13f,fabsf(t));
}
D V conduit(float pulse) {
    return ice()*(.82f*(1-smooth(0,.6f,pulse)))+orange()*(1.77f*smooth(.4f,1,pulse));
}

struct Finish { V paint, emission; float shine, blur; };
D Finish body(V p, V n, int top) {
    float x=p.x, y=p.y, z=p.z;
    float grainLine = grain(int(x*11),int((z-y)*950));
    Finish m{v(.092,.117,.15),gray(0),.21,.14};
    bool cap = fabsf(x)>1.54f;
    if (cap) m={v(1.02,.133,.008),gray(0),.023,.18};
    if (fabsf(fabsf(x)-1.54f)<.012f) m={gray(.009),gray(0),.08,.12};
    if (n.y>.97f && top>0) {
        float edge=rect(x,z,1.39,1.06,.13);
        if (edge<.014f) m={gray(.009),gray(0),.05,.1};
        if (edge<-.012f) m={v(.009,.013,.019),gray(0),.056,.17};
        if (fabsf(edge+.028f)<.007f) m={v(.21,.28,.35),gray(0),.46,.08};
        if (cap && fabsf(z)<.62f && fabsf(x)<1.98f && fabsf(x)>1.65f) {
            float cut=periodic(z+.64f*fabsf(x),.224f);
            if (fabsf(cut)<.055f) m={v(.018,.012,.008),gray(0),.025,.15};
        }
        if (fabsf(z)<.736f && fabsf(periodic(z,.117f))<.009f) {
            float tick=fabsf(periodic(z,.351f))<.01f ? .153f : .083f;
            if (fabsf(x)>1.21f-tick && fabsf(x)<1.21f) m.paint=v(.31,.39,.45);
        }
        // Orient the falcon toward the front of the recorder, fixed in lid space.
        int u = int((.5f + (.95f*x-.31f*z)/1.36f) * badgeSize);
        int vRow = int((.5f + (.31f*x+.95f*z)/1.78f) * badgeSize);
        if (unsigned(u)<badgeSize && unsigned(vRow)<badgeSize) {
            float ink = badge[vRow*badgeSize+u]/255.f;
            if (ink>0) m={mix(m.paint,v(1,.102,.004),ink),orange()*(.31f*ink),.023,.16};
        }
    }
    if (fabsf(n.z)>.99f && !cap) {
        float groove = rect(x,y,1.414,.103,.055);
        if (groove<.01f) m={v(.006,.008,.012),gray(0),.009,.14};
        if (groove<-.01f) {
            float pitch = periodic(x+.55f*y,.09f);
            if (x<.32f && fabsf(pitch)<.018f) m={v(.052,.067,.078),gray(0),.1,.18};
            float led = rect(periodic(x-.91f,.239f),y,.084,.026,.012);
            if (x>.51f && x<1.29f && led<0) {
                float pulse=signal(roundf((x-.91f)/.239f));
                m.emission=mix(ice(),orange(),top>0 ? pulse : 1.f)*(1.9f+pulse);
            }
        }
    }
    if (fabsf(n.x)>.99f) {
        float slot=rect(z,y,.82,.094,.046);
        if (slot<0) m={gray(.013),gray(0),.025,.22};
        if (slot<-.012f && fabsf(periodic(z,.121f))<.027f)
            m={v(.085,.098,.11),gray(0),.31,.19};
    }
    if (!cap && fabsf(n.y)>.04f && fabsf(n.y)<.97f) m.shine=.57f;
    m.paint=m.paint*(1+.12f*grainLine);
    return m;
}
D Finish surface(Part a, V p, V n) {
    float x=p.x,z=p.z;
    // The traveling correction reaches the three plates in sequence.
    float offset=.24f*x-.19f*z;
    float pulse=signal(a.layer+offset);
    Finish m{v(.16,.20,.24),gray(0),.32,.08};
    switch (a.material) {
        case Shell: return body(p,n,a.layer);
        case Washer: case Foot: return {gray(.018),gray(0),.1,.21};
        case Rim:
            if (fabsf(p.y)<.008f) m.paint=gray(.012);
            break;
        case Fastener:
            if (len(x,z)<.037f+.008f*cosf(6*atan2f(z,x))) return {gray(.005),gray(0),.017,.21};
            break;
        case Core: {
            float edge=rect(x,z,1.883,1.041,.145);
            float line=fabsf(periodic(edge,.197f));
            m={v(.009,.018,.032),gray(0),.081,.11};
            V fiber=conduit(pulse);
            if (fabsf(p.y)<.017f && edge>-.01f) {
                float flare=expf(-144*fabsf(p.y));
                m.emission=fiber*(1.08f+1.6f*flare);
            } else if (line<.009f || fabsf(edge+.036f)<.004f) {
                m.emission=fiber*.81f;
            }
            break;
        }
        case Cable: m.emission=orange()*(.61f+4*signal(p.y/scene.gap+.24f*a.center.x-.19f*a.center.z)); break;
        case Ferrule:
            pulse=signal(a.layer+.24f*a.center.x-.19f*a.center.z);
            if (fabsf(p.y)<.072f) m.emission=conduit(pulse)*2.1f;
            break;
    }
    return m;
}

D V trace(V origin, V ray, V background) {
    V out=gray(0), weight=gray(1);
    bool glass=false;
    float blur=0;
    for (int bounce=0; bounce<6; bounce++) {
        float t=60;
        int id=intersect(origin,ray,t);
        if (id<0) {
            V world=blur>0 ? studio(origin,ray,blur) : background;
            out=out+weight*world;
            break;
        }
        Part part=scene.parts[id];
        V hit=origin+ray*t, local=hit-part.center;
        V n=normal(local,part);
        float cosI=-dot(n,ray);
        if (cosI<0) { n=n*-1; cosI=-cosI; }
        float grazing=powf(1-sat(cosI),5);
        V reflected=ray+n*(2*cosI);
        if (glass) weight=weight*v(expf(-4*t),expf(-1.5f*t),expf(-.7f*t));
        if (part.material==Plate) {
            float eta=glass ? 1.47f : 1/1.47f;
            float k=1-eta*eta*(1-cosI*cosI);
            float f=.048f+.952f*grazing;
            if (k>0) {
                out=out+weight*studio(hit,reflected,.02f)*f;
                weight=weight*(1-f);
                ray=ray*eta+n*(eta*cosI-sqrtf(k));
                glass=!glass;
            } else ray=reflected;
        } else {
            Finish m=surface(part,local,n);
            V lamp=v(-.694,.600,.405);
            float key=sat(dot(n,lamp));
            if (key>0 && bounce==0) {
                float limit=6;
                int blocker=intersect(hit+n*.0007f,lamp,limit);
                if (blocker>=0) key*=scene.parts[blocker].material==Plate ? .64f : .23f;
            }
            float fill=sat(dot(n,v(.92,.23,-.315)));
            float ao=1;
            if (fabsf(hit.y)<scene.gap*1.78f-.086f) {
                ao=.29f+.52f*smooth(.91f,1.13f,fmaxf(fabsf(hit.z),fabsf(hit.x)-.81f));
            }
            V diffuse = (v(.17,.19,.22)+v(1.04,1.02,.97)*key+v(.3,.43,.62)*fill)*ao;
            // Local spill is strongest at the nearest glass edge and pin sockets.
            if (part.material==Rim || part.material==Core) {
                float layer=part.layer;
                float pin=fminf(len(local.x+1.5f,local.z-.85f),len(local.x-1.5f,fabsf(local.z)-.85f));
                diffuse=diffuse+conduit(signal(layer))*.32f+orange()*(2.2f*expf(-7*pin));
            }
            float f=m.shine+(.68f-m.shine)*grazing;
            out=out+weight*(m.paint*diffuse+m.emission);
            weight=weight*f;
            ray=reflected;
            blur+=m.blur;
            if (fmaxf(weight.x,fmaxf(weight.y,weight.z))<.012f) break;
        }
        origin=hit+ray*.00022f+n*copysignf(.00016f,dot(n,ray));
    }
    return out;
}

__global__ void render(V *image,V *bright,int w,int h,int samples) {
    int x=blockIdx.x*blockDim.x+threadIdx.x, y=blockIdx.y*blockDim.y+threadIdx.y;
    if (x>=w || y>=h) return;
    // Broad, low-intensity backlight with exact site graphite at the edges.
    float dx=float(x)/w-.5f, dy=float(y)/h-.5f;
    V halo=mix(v(.012,.003,.0004),v(.002,.009,.019),.49f+dx-dy);
    V background=v(.000984,.001538,.002215)+halo*smooth(.49f,.245f,len(dx,dy));
    V color=gray(0);
    for (int a=0;a<samples;a++) for (int b=0;b<samples;b++) {
        float u=(x+(a+.5f)/samples-w*.5f)*4.63f/h;
        float t=(h*.5f-y-(b+.5f)/samples)*4.63f/h-.116f;
        V ray=unit(scene.right*u+scene.up*t-scene.eye);
        color=color+trace(scene.eye,ray,background);
    }
    color=color*(1.f/(samples*samples));
    float peak=fmaxf(color.x,fmaxf(color.y,color.z));
    bright[y*w+x]=color*smooth(.69f,1.28f,peak);
    image[y*w+x]=color;
}
// Successive separable diffusions model lens bloom from the emissive edges.
__global__ void scatter(V *src,V *dst,V *image,int w,int h,int stride,bool vertical,float gain) {
    int x=blockIdx.x*blockDim.x+threadIdx.x, y=blockIdx.y*blockDim.y+threadIdx.y;
    if (x>=w || y>=h) return;
    V light=gray(0);
    for (int i=-9;i<=9;i++) {
        int a=x+(vertical?0:i*stride), b=y+(vertical?i*stride:0);
        if (a>=0 && a<w && b>=0 && b<h) light=light+src[b*w+a]*(.1332f*expf(-i*i/18.f));
    }
    dst[y*w+x]=light;
    if (vertical) image[y*w+x]=image[y*w+x]+light*gain;
}
D unsigned char channel(float c,float noise) {
    if (c>.74f) c=1-.26f*expf(-3.846f*(c-.74f));
    return (unsigned char)(255*sat(sqrtf(c)+noise/255)+.5f);
}
__global__ void transfer(V *image,uchar3 *pixels,int w,int h) {
    int x=blockIdx.x*blockDim.x+threadIdx.x, y=blockIdx.y*blockDim.y+threadIdx.y;
    if (x>=w || y>=h) return;
    V c=image[y*w+x];
    float noise=grain(x,y)*smooth(.025f,.12f,c.x+c.y+c.z);
    pixels[y*w+x]=make_uchar3(channel(c.x,noise),channel(c.y,noise),channel(c.z,noise));
}

void check(cudaError_t e) {
    if (e==cudaSuccess) return;
    fprintf(stderr,"CUDA: %s\n",cudaGetErrorString(e));
    exit(1);
}
int main(int argc,char **argv) {
    int width=argc>1?atoi(argv[1]):1440, height=width*3/4;
    int start=argc>2?atoi(argv[2]):0, count=argc>3?atoi(argv[3]):1;
    int samples=argc>4?atoi(argv[4]):2;
    if (width<8 || width%8 || width>4096 || samples<1 || samples>8) return 2;
    std::vector<unsigned char> mask(badgeSize*badgeSize);
    if (fread(mask.data(),1,mask.size(),stdin)!=mask.size()) {
        fprintf(stderr,"Expected the 1024px falcon alpha mask on stdin.\n");
        return 2;
    }
    check(cudaMemcpyToSymbol(badge,mask.data(),mask.size()));
    V *image, *glow, *temp; uchar3 *pixels;
    size_t n=width*height;
    check(cudaMalloc(&image,n*sizeof(V)));
    check(cudaMalloc(&glow,n*sizeof(V)));
    check(cudaMalloc(&temp,n*sizeof(V)));
    check(cudaMalloc(&pixels,n*sizeof(uchar3)));
    std::vector<uchar3> frame(n);
    dim3 threads(16,8), blocks((width+15)/16,(height+7)/8);
    for (int i=start;i<start+count;i++) {
        Scene s=assemble(i);
        check(cudaMemcpyToSymbol(scene,&s,sizeof(s)));
        render<<<blocks,threads>>>(image,glow,width,height,samples);
        for (int stride : {1,4,14}) {
            float gain = stride==1 ? .31f : stride==4 ? .18f : .084f;
            scatter<<<blocks,threads>>>(glow,temp,image,width,height,stride,false,gain);
            scatter<<<blocks,threads>>>(temp,glow,image,width,height,stride,true,gain);
        }
        transfer<<<blocks,threads>>>(image,pixels,width,height);
        check(cudaMemcpy(frame.data(),pixels,n*sizeof(uchar3),cudaMemcpyDeviceToHost));
        if (fwrite(frame.data(),sizeof(uchar3),n,stdout)!=n) return 1;
    }
    check(cudaFree(pixels)); check(cudaFree(image)); check(cudaFree(glow)); check(cudaFree(temp));
}
