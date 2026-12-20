// Lives only for a single static target. No input hooks, disk or network.
using System;
using System.Diagnostics;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Imaging;
using System.IO;
using System.Runtime.InteropServices;
using System.Windows.Forms;

class PrecisionRing : Form {
    [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
    [DllImport("user32.dll")] static extern bool SetProcessDPIAware();
    [DllImport("user32.dll")] static extern bool SetProcessDpiAwarenessContext(IntPtr context);
    [DllImport("user32.dll")] static extern bool GetWindowRect(IntPtr hwnd, out Box rect);
    [StructLayout(LayoutKind.Sequential)] struct Box { public int l,t,r,b; }
    protected override bool ShowWithoutActivation { get { return true; } }
    protected override CreateParams CreateParams { get { var p=base.CreateParams; p.ExStyle|=0x080800A0;return p; } }
    readonly IntPtr game;
    readonly Rectangle patch;
    readonly Bitmap sample=new Bitmap(24,16,PixelFormat.Format24bppRgb);
    readonly Bitmap frame;
    Color[] reference;
    bool hdr;
    int result=0;
    readonly Timer timer=new Timer();
    readonly SamplingPace pace=new SamplingPace();
    const int LifetimeMs=30000;
    // CopyFromScreen can wait a frame or two for the Windows compositor.
    // That is elapsed time, not evidence that the game has moved. Space the
    // next check out on busy displays. Stop on a stall or repeated long reads.
    sealed class SamplingPace {
        int slow;
        internal int Next(long elapsed,long age){
            if(elapsed>=100)return 0;
            slow=elapsed>=50?slow+1:0;
            if(slow>=2)return 0;
            // A stationary map only needs about three small checks per second.
            return Math.Max(age>=2000?300:160,Math.Min(320,(int)elapsed*10));
        }
    }
    readonly Stopwatch life=new Stopwatch();
    readonly int cy;
    readonly string label;
    static Color[] Grid(Bitmap input,RectangleF rect,Bitmap tiny){
        using(var g=Graphics.FromImage(tiny)){
            g.InterpolationMode=InterpolationMode.HighQualityBilinear;
            g.DrawImage(input,new RectangleF(0,0,24,16),rect,GraphicsUnit.Pixel);
        }
        Color[] a=new Color[384];
        for(int y=0;y<16;y++)for(int x=0;x<24;x++)a[y*24+x]=tiny.GetPixel(x,y);
        return a;
    }
    static bool Stable(Color[] a,Color[] b,bool visible,bool captionAbove=false){
        int change=0,bad=0,n=0,min=255,max=0,center=0;
        for(int i=0;i<384;i++){
            double u=i%24-11.5,v=i/24-7.5;
            double d=u*u+v*v;
            // Each grid cell covers 8 px. Include a margin for bilinear filtering
            // at the caption edge (36 px below or 37 px above the target).
            // Keep the opposite side of the scene available for motion checks.
            if(visible && ((d>1 && d<17) || (captionAbove?-v:v)>=3.5))continue;
            var c=a[i];var e=b[i];
            int delta=(Math.Abs(c.R-e.R)+Math.Abs(c.G-e.G)+Math.Abs(c.B-e.B))/3;
            if(d<1.1)center+=delta;
            int l=(c.R+c.G+c.B)/3;
            min=Math.Min(min,l);max=Math.Max(max,l);
            change+=delta;n++;if(delta>33)bad++;
        }
        // Contrast qualifies the full patch when matching the screenshot.
        // Requiring it again on a smaller, masked part of an already verified
        // reference can reject even two identical frames (Stormveil: range 19).
        return (visible||max-min>27) && change<n*10 && bad*16<n && center<90;
    }
    // The JPEG is tone mapped, whereas CopyFromScreen can clip bright pixels.
    // Compare spatial contrast for this first HDR check only, then use the raw
    // local sample as the baseline for all subsequent strict movement checks.
    static int Light(Color c){return (54*c.R+183*c.G+19*c.B)>>8;}
    // Invert the shoulder in native/hdr/convert.hlsl for comparison only.
    // Estimate exposure from unsaturated samples, then predict the clipped GDI
    // colors. Require spatial agreement as well as a small absolute difference.
    static double Linear(int byteValue){
        double v=byteValue/255.0;
        return v<=.04045?v/12.92:Math.Pow((v+.055)/1.055,2.4);
    }
    static int Encoded(double v){
        if(v>=1)return 255;
        return (int)Math.Round(255*(v<=.0031308?v*12.92:1.055*Math.Pow(v,1/2.4)-.055));
    }
    static int Peak(Color c){return Math.Max(c.R,Math.Max(c.G,c.B));}
    static bool SameExposureAdjusted(Color[] a,Color[] b){
        var samples=new double[a.Length];
        var correction=new double[a.Length];
        int n=0;
        for(int i=0;i<a.Length;i++){
            double peak=Linear(Peak(a[i]));
            double scale=peak<=.4?1:(.4+.6*(peak-.4)/Math.Max(.001,1-peak))/peak;
            correction[i]=scale;
            // A clipped red channel can still leave green or blue usable.
            int other=0,src=0;
            if(b[i].R<246){other=b[i].R;src=a[i].R;}
            if(b[i].G<246&&b[i].G>other){other=b[i].G;src=a[i].G;}
            if(b[i].B<246&&b[i].B>other){other=b[i].B;src=a[i].B;}
            if(src>30&&other>25)samples[n++]=Linear(other)/(Linear(src)*scale);
        }
        if(n<a.Length/10)return false;
        Array.Sort(samples,0,n);
        double gain=samples[n/2];
        if(gain<.8||gain>4.2)return false;
        var estimated=new Color[a.Length];
        for(int i=0;i<a.Length;i++){
            double s=correction[i]*gain;
            estimated[i]=Color.FromArgb(Encoded(Linear(a[i].R)*s),Encoded(Linear(a[i].G)*s),Encoded(Linear(a[i].B)*s));
        }
        return Stable(estimated,b,false)&&SameShape(estimated,b);
    }
    static bool SameShape(Color[] a,Color[] b){
        int n=a.Length;
        double sa=0,sb=0,aa=0,bb=0,ab=0;
        for(int i=0;i<n;i++){
            int x=Light(a[i]),y=Light(b[i]);
            sa+=x;sb+=y;aa+=x*x;bb+=y*y;ab+=x*y;
        }
        double va=aa-sa*sa/n,vb=bb-sb*sb/n,cov=ab-sa*sb/n;
        if(va<n*100 || vb<n*100 || cov<=0 || cov*cov<.87*va*vb)return false;
        double gain=cov/va,offset=(sb-gain*sa)/n;
        if(gain<.4 || gain>3.2)return false;
        int bad=0;
        for(int i=0;i<n;i++){
            double expected=Math.Min(255,Math.Max(0,gain*Light(a[i])+offset));
            double diff=Math.Abs(expected-Light(b[i]));
            int x=i%24,y=i/24;
            if(x>=11&&x<=12&&y>=7&&y<=8&&diff>30)return false;
            if(diff>30)bad++;
        }
        return bad<n/12;
    }
    PrecisionRing(IntPtr hwnd,Rectangle screen,Point p,Bitmap original,string text){
        game=hwnd;label=text;
        patch=new Rectangle(p.X-96,p.Y-64,192,128);
        frame=new Bitmap(192,128,PixelFormat.Format24bppRgb);
        float sx=(float)original.Width/screen.Width, sy=(float)original.Height/screen.Height;
        reference=Grid(original,new RectangleF((patch.X-screen.Left)*sx,(patch.Y-screen.Top)*sy,192*sx,128*sy),sample);
        FormBorderStyle=FormBorderStyle.None;ShowInTaskbar=false;StartPosition=FormStartPosition.Manual;
        TopMost=true;AutoScaleMode=AutoScaleMode.None;BackColor=TransparencyKey=Color.Magenta;
        cy=p.Y+85>screen.Bottom?64:24;
        Bounds=new Rectangle(p.X-128,p.Y-cy,256,90);
        timer.Tick+=(s,e)=>{
            timer.Stop();
            try{
                if(life.ElapsedMilliseconds>=LifetimeMs||!Matches(true)){Close();return;}
                timer.Start();
            }catch{result=25;Close();}
        };
        Shown+=(s,e)=>{life.Start();timer.Start();};
    }
    bool Matches(bool visible){
        int phase=visible?20:10;
        if(game!=GetForegroundWindow()){result=phase+1;return false;}
        Box b;
        if(!GetWindowRect(game,out b)||!Rectangle.FromLTRB(b.l,b.t,b.r,b.b).Contains(patch)){result=phase+2;return false;}
        var watch=Stopwatch.StartNew();
        using(var g=Graphics.FromImage(frame))g.CopyFromScreen(patch.Location,Point.Empty,patch.Size);
        var now=Grid(frame,new RectangleF(0,0,192,128),sample);
        bool same=Stable(reference,now,visible,cy>30);
        if(!visible&&hdr&&!same)same=SameShape(reference,now)||SameExposureAdjusted(reference,now);
        if(!visible&&same)reference=now;
        if(!same){result=phase+3;return false;}
        if(game!=GetForegroundWindow()){result=phase+1;return false;}
        int wait=pace.Next(watch.ElapsedMilliseconds,life.ElapsedMilliseconds);
        if(wait==0){result=phase+4;return false;}
        timer.Interval=Math.Max(1,Math.Min(wait,LifetimeMs-(int)life.ElapsedMilliseconds));
        return true;
    }
    protected override void OnPaint(PaintEventArgs e){
        var g=e.Graphics;
        using(var dark=new Pen(Color.FromArgb(29,22,15),5))
        using(var gold=new Pen(Color.FromArgb(255,216,123),3)){
            g.DrawEllipse(dark,109,cy-19,38,38);g.DrawEllipse(gold,109,cy-19,38,38);
        }
        var box=new Rectangle(12,cy>30?2:60,232,25);
        using(var bg=new SolidBrush(Color.FromArgb(28,26,37)))g.FillRectangle(bg,box);
        using(var f=new Font("Segoe UI",10,FontStyle.Bold))
            TextRenderer.DrawText(g,label,f,box,Color.FromArgb(255,224,155),TextFormatFlags.HorizontalCenter|TextFormatFlags.VerticalCenter|TextFormatFlags.EndEllipsis|TextFormatFlags.SingleLine|TextFormatFlags.NoPrefix);
    }
    protected override void Dispose(bool disposing){
        if(disposing){timer.Dispose();sample.Dispose();frame.Dispose();}
        base.Dispose(disposing);
    }
    static int Test(){
        if(SnapshotSize(3440,1440)!=new Size(1280,536) ||
           SnapshotSize(1080,1920)!=new Size(405,720) ||
           SnapshotSize(800,600)!=new Size(800,600))return 12;
        // Timings from a 3440x1440 HDR map. Every patch was a match, including
        // the first 32 ms sample and two later ones that used to close the ring.
        var pace=new SamplingPace();
        foreach(int elapsed in new[]{32,11,18,8,15,22,13,23}){
            int wait=pace.Next(elapsed,0);
            if(wait<160||wait>320||(elapsed>=22&&wait<=160))return 9;
        }
        if(pace.Next(52,0)!=320||pace.Next(8,0)!=160||pace.Next(55,0)!=320||
           pace.Next(55,0)!=0||new SamplingPace().Next(100,0)!=0)return 10;
        if(LifetimeMs!=30000||pace.Next(8,2500)!=300)return 11;
        // A detailed landmark with muted surroundings. The part covered by
        // the ring supplies the contrast that verified the initial capture.
        foreach(bool above in new[]{false,true}){
            var scene=new Color[384];
            for(int i=0;i<scene.Length;i++){
                int level=120+i%20;
                scene[i]=Color.FromArgb(level,level,level);
            }
            if(Stable(scene,scene,false))return 13;
            scene[7*24+9]=Color.White;
            if(!Stable(scene,scene,false)||!Stable(scene,scene,true,above))return 14;
            var view=(Color[])scene.Clone();
            view[7*24+9]=Color.Gold;
            for(int i=0;i<view.Length;i++)if(above?i/24<=3:i/24>=12)view[i]=Color.Black;
            if(!Stable(scene,view,true,above))return 15;
            var pan=(Color[])view.Clone();
            for(int i=0;i<pan.Length;i++)if(i%24<8)pan[i]=Color.DarkGray;
            if(Stable(scene,pan,true,above))return 16;
            view[7*24+11]=Color.Black;
            if(Stable(scene,view,true,above))return 17;
        }
        var a=new Color[384];var b=new Color[384];
        for(int i=0;i<a.Length;i++){int v=i%200;a[i]=Color.FromArgb(v,v,v);b[i]=Color.FromArgb(v+3,v+3,v+3);}
        if(!Stable(a,b,false)||!Stable(a,b,true))return 1;
        b[179]=b[180]=Color.Black;
        if(Stable(a,b,true))return 2;
        if(Stable(a,new Color[384],false)||Stable(new Color[384],new Color[384],false))return 3;
        for(int i=0;i<a.Length;i++){
            int v=Light(a[i]);int shifted=Math.Min(255,25+v*13/10);
            b[i]=Color.FromArgb(shifted,shifted,shifted);
        }
        if(Stable(a,b,false)||!SameShape(a,b)||SameShape(a,new Color[384]))return 6;
        var moved=new Color[384];
        for(int i=0;i<moved.Length;i++)moved[i]=b[(i+24)%384];
        if(SameShape(a,moved))return 7;
        b[179]=Color.Black;if(SameShape(a,b))return 8;
        using(var img=new Bitmap(192,128))using(var small=new Bitmap(24,16)){
            var t=Stopwatch.StartNew();
            for(int n=0;n<140;n++)Grid(img,new RectangleF(0,0,192,128),small);
            return t.ElapsedMilliseconds>700?4:0;
        }
    }
    // One-shot backup when HDR duplication fails. Use the same desktop pixels
    // as Matches(), so two different HDR conversions can't look like a map pan.
    static Size SnapshotSize(int width,int height){
        double scale=Math.Min(1,Math.Min(1280.0/width,720.0/height));
        return new Size((int)(width*scale+.5),(int)(height*scale+.5));
    }
    static int Snapshot(Point center){
        var bounds=Screen.FromPoint(center).Bounds;
        if(!bounds.Contains(center)||bounds.Width<1||bounds.Height<1)return 12;
        var size=SnapshotSize(bounds.Width,bounds.Height);
        using(var full=new Bitmap(bounds.Width,bounds.Height,PixelFormat.Format32bppRgb))
        using(var small=new Bitmap(size.Width,size.Height,PixelFormat.Format24bppRgb)){
            using(var g=Graphics.FromImage(full))g.CopyFromScreen(bounds.Location,Point.Empty,bounds.Size);
            using(var g=Graphics.FromImage(small)){
                g.InterpolationMode=InterpolationMode.HighQualityBilinear;
                g.DrawImage(full,new Rectangle(Point.Empty,size));
            }
            using(var stream=Console.OpenStandardOutput())small.Save(stream,ImageFormat.Jpeg);
        }
        return 0;
    }
    [STAThread] static int Main(string[] args){
        try{
            if(args.Length==1 && args[0]=="test")return Test();
            try{SetProcessDpiAwarenessContext(new IntPtr(-4));}catch{SetProcessDPIAware();}
            if(args.Length==3&&args[0]=="snapshot")
                return Snapshot(new Point(int.Parse(args[1]),int.Parse(args[2])));
            var hwnd=new IntPtr(long.Parse(args[0]));
            if(GetForegroundWindow()!=hwnd)return 11;
            var screen=Screen.FromHandle(hwnd).Bounds;
            var p=new Point(screen.X+int.Parse(args[1])*screen.Width/1000,screen.Y+int.Parse(args[2])*screen.Height/1000);
            if(!screen.Contains(new Rectangle(p.X-128,p.Y-64,256,128)))return 15;
            using(var stream=Console.OpenStandardInput())using(var ms=new MemoryStream()){
                stream.CopyTo(ms);ms.Position=0;
                using(var img=new Bitmap(ms)){
                    if(Math.Abs((double)img.Width*screen.Height/(screen.Width*img.Height)-1)>.01)return 16;
                    string label=System.Text.Encoding.UTF8.GetString(Convert.FromBase64String(args[3]));
                    using(var f=new PrecisionRing(hwnd,screen,p,img,label)){
                        f.hdr=args.Length>4&&args[4]=="hdr";
                        if(!f.Matches(false))return f.result;
                        Application.Run(f);
                        return f.result;
                    }
                }
            }
        }catch{return 5;}
    }
}
