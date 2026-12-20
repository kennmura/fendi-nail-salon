// Fendi local film renderer. Coordinates are in millimetres for the room and
// table, switching to calibrated close-lens units for the manicure.
using System;
using System.Diagnostics;
using System.Drawing;
using System.Drawing.Imaging;
using System.Globalization;
using System.Runtime.InteropServices;
using System.IO;
using System.Threading.Tasks;

partial class Studio {
    static readonly ParallelOptions workers = new ParallelOptions {MaxDegreeOfParallelism=Math.Min(13, Environment.ProcessorCount)};
    static int width, height;
    static bool portrait;
    static byte[] buffer;
    static int blend(int c, int d, int a) {
        int b=256-a;
        return ((((c&0xff00ff)*b+(d&0xff00ff)*a)>>8)&0xff00ff)
              | ((((c&0xff00)*b+(d&0xff00)*a)>>8)&0xff00);
    }
    static double smooth(double a, double b, double t) {
        t=(t-a)/(b-a);
        return t<=0?0:t>=1?1:t*t*(3-2*t);
    }
    static double sq(double t) { return t*t; }
    static double clip(double t) { return t<=0?0:t>=1?1:t; }
    static byte sat(double t) { return t<=0?(byte)0:t>=255?(byte)255:(byte)t; }
    static int rgb(double r,double g,double b) {return (sat(r)<<16)|(sat(g)<<8)|sat(b);}
    static int shade(int c, double k) {return rgb((c>>16)*k,((c>>8)&255)*k,(c&255)*k);}
    static int light(int c,double k) {return rgb((c>>16)+k,((c>>8)&255)+k*.96,(c&255)+k*.84);}
    static int lerp(int c,int d,double a){return a<=0?c:a>=1?d:blend(c,d,(int)(256*a));}

    class Texture {
        public int w,h; public int[] pixels;
        public Texture(string name):this(new Bitmap(Path.Combine("source",name+".png"))){}
        public Texture(Bitmap im, bool mask=false){
            w=im.Width;h=im.Height;pixels=new int[w*h];
            BitmapData d=im.LockBits(new Rectangle(0,0,w,h),ImageLockMode.ReadOnly,PixelFormat.Format32bppArgb);
            Marshal.Copy(d.Scan0,pixels,0,pixels.Length);im.UnlockBits(d);im.Dispose();
            for(int i=0;i<pixels.Length;i++)pixels[i]=mask?(int)((uint)pixels[i]>>24):pixels[i]&0xffffff;
        }
        public Texture blur(int radius) {
            var m=(Texture)MemberwiseClone();
            for(int j=0;j<4;j++){
                int[] result=new int[w*h]; bool horizontal=(j&1)==0;
                Parallel.For(0,horizontal?h:w, workers, i=>{
                    int count=horizontal?w:h,step=horizontal?1:w,start=horizontal?i*w:i;
                    int r=0,g=0,b=0,s=radius*2+1;
                    for(int x=-radius;x<count+radius;x++){
                        int c=m.pixels[start+step*Math.Min(count-1,Math.Max(0,x))];
                        r+=c>>16;g+=(c>>8)&255;b+=c&255;
                        if(x<radius)continue;
                        result[start+(x-radius)*step]=((r/s)<<16)|((g/s)<<8)|(b/s);
                        c=m.pixels[start+Math.Max(0,x-2*radius)*step];
                        r-=c>>16;g-=(c>>8)&255;b-=c&255;
                    }
                });
                m.pixels=result;
            }
            return m;
        }
        public int sample(double u,double v) {
            u=u<0?0:u>=w-1?w-1.001:u;
            v=v<0?0:v>=h-1?h-1.001:v;
            int x=(int)u,y=(int)v,j=y*w+x,s=(int)((u-x)*256),t=(int)((v-y)*256);
            return blend(blend(pixels[j],pixels[j+1],s),blend(pixels[j+w],pixels[j+w+1],s),t);
        }
    }
    static void render(double seconds) {
        var camera = new Lens(seconds);
        double scale = 941.0 / height;
        // The 16:9 and 9:16 cameras have separate principal points and focal lengths.
        Parallel.For(0,height,workers, y=>{
            int k=y*width*3;
            double sy=(y+.5-height*.5)*scale, yn=sy/470.5;
            for(int x=0;x<width;x++){
                double sx=(x+.5-width*.5)*scale;
                int color=camera.pixel(sx,sy);
                double vignette=1-.065*sq(sx/(.5*width*scale))-.045*sq(yn);
                double r=color>>16,g=color>>8&255,b=color&255;
                buffer[k++]=sat((b*.97+g*.03)*vignette+1.5);
                buffer[k++]=sat((g*.98+r*.02)*vignette+1.5);
                buffer[k++]=sat((r*.98+g*.02)*vignette+1.8);
            }
        });
    }
    static void Main(string[] args) {
        CultureInfo.DefaultThreadCurrentCulture=CultureInfo.InvariantCulture;
        portrait=args[0]=="portrait";
        bool proof=args.Length>1;
        width=portrait?2160:3840; height=portrait?3840:2160;
        if(proof){width/=4;height/=4;}
        buffer=new byte[width*height*3];
        load();
        if(proof) {
            foreach(string s in args[1].Split(',')){
                render(double.Parse(s));
                using(var im=new Bitmap(width,height,PixelFormat.Format24bppRgb)){
                    BitmapData d=im.LockBits(new Rectangle(0,0,width,height),ImageLockMode.WriteOnly,im.PixelFormat);
                    Marshal.Copy(buffer,0,d.Scan0,buffer.Length); im.UnlockBits(d);
                    im.Save(Path.Combine("work",args[0]+"-"+s+".png"),ImageFormat.Png);
                }
            }
            return;
        }
        string file="work/fendi-"+args[0]+".mp4";
        string argsFF="-nostdin -y -loglevel error -f rawvideo -pix_fmt bgr24 -s "+width+"x"+height+
            " -r 24 -i pipe:0 -an -c:v libx264 -pix_fmt yuv420p -crf 14 -preset veryfast -threads 6 -movflags +faststart "+file;
        var si=new ProcessStartInfo(Environment.GetEnvironmentVariable("FFMPEG")??"ffmpeg",argsFF);
        si.UseShellExecute=false;si.CreateNoWindow=true;si.RedirectStandardInput=true;
        using(var ffmpeg=Process.Start(si)){
            for(int i=0;i<240;i++){
                render(i/24.0);
                ffmpeg.StandardInput.BaseStream.Write(buffer,0,buffer.Length);
                if(i%24==0)Console.WriteLine("{0:T} {1} {2} / 240",DateTime.Now,args[0],i);
            }
            ffmpeg.StandardInput.Close(); ffmpeg.WaitForExit();
            Environment.ExitCode=ffmpeg.ExitCode;
        }
    }
}
